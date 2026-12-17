"""
Standalone Phase 2 ML Verification Script.

Tests `ml_engine.py` directly against `backend/data/mock_students.json`:
1. Cold-start fallback (< 15 students)
2. Full Hybrid K-Means vs. Traditional K-Means benchmark (45 students)
3. Per-cluster Top-k HUPM patterns
4. Two-tier personalized recommendations with explainability

Run:
    backend/.venv/bin/python backend/test_phase2.py
"""

import json
from pathlib import Path
from app.ml_engine import (
    INDICATORS,
    recommend_for_student,
    run_clustering_and_hupm,
)


def load_mock_students() -> list:
    data_path = Path(__file__).resolve().parent / "data" / "mock_students.json"
    raw = json.loads(data_path.read_text(encoding="utf-8"))
    formatted = []
    for idx, s in enumerate(raw["students"], start=1):
        assessments = s["assessments"]
        latest = assessments[-1]["scores"]
        if len(assessments) >= 2:
            prev = assessments[-2]["scores"]
            avg_gain = sum(latest[k] - prev[k] for k in INDICATORS) / len(INDICATORS)
        else:
            avg_gain = 2.0

        formatted.append(
            {
                "id": idx,
                "student_code": s["student_code"],
                "age": s["age"],
                "grade": s["grade"],
                "language_background": s["language_background"],
                "latest_scores": latest,
                "avg_score_gain": avg_gain,
                "latest_observation": s["observation"],
                "activity_logs": [
                    {
                        "activity_name": a["activity"],
                        "sessions_completed": a["sessions_completed"],
                        "teacher_feedback": a["teacher_feedback"],
                    }
                    for a in s["activity_logs"]
                ],
            }
        )
    return formatted


def main() -> None:
    students = load_mock_students()

    # 1. Cold-start test (< 15 students)
    cold = run_clustering_and_hupm(students[:8])
    assert cold["mode"] == "cold_start_rules", f"Expected cold_start_rules, got {cold['mode']}"
    print(f"[PASS] Cold-start fallback (<15 students): {len(cold['cluster_names'])} rule groups")

    # 2. Full Hybrid K-Means vs. Traditional K-Means benchmark (45 students)
    res = run_clustering_and_hupm(students)
    assert res["mode"] == "hybrid_kmeans"
    assert res["best_k"] >= 2
    assert len(res["assignments"]) == 45
    print(f"[PASS] Hybrid K-Means selected k={res['best_k']} clusters")
    print(f"       Hybrid Metrics     : {res['hybrid_metrics']}")
    print(f"       Traditional Metrics: {res['traditional_metrics']}")

    # 3. Top-k HUPM per cluster
    assert len(res["cluster_hupm"]) == res["best_k"]
    for cname, patterns in res["cluster_hupm"].items():
        assert len(patterns) > 0, f"No HUPM patterns found for {cname}"
    print(f"[PASS] Top-k HUPM discovered patterns across all {res['best_k']} clusters")

    # 4. Two-tier personalized recommendation with explainability
    sample_student = dict(students[0])
    sample_cluster = res["assignments"][sample_student["id"]]
    sample_student["cluster_label"] = sample_cluster
    recs = recommend_for_student(sample_student, res["cluster_hupm"][sample_cluster])
    assert len(recs) == 5
    assert all("reason" in r and len(r["reason"]) > 10 for r in recs)
    print(f"[PASS] 2-tier recommendations for {sample_student['student_code']} ({sample_cluster}):")
    for r in recs[:3]:
        print(f"       - {r['title']} | {r['reason']}")

    print("\nALL PHASE 2 ML TESTS PASSED!")


if __name__ == "__main__":
    main()
