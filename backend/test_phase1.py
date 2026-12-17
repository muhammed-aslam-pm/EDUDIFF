"""
Phase 1 API & RBAC Verification Script.

Starts a temporary FastAPI server on port 8765 using a fresh test SQLite DB,
exercises auth, RBAC (teacher/student/caregiver), validation, and CRUD endpoints,
then shuts down cleanly.

Run:
    backend/.venv/bin/python backend/test_phase1.py
"""

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE_URL = "http://127.0.0.1:8765"
BACKEND_DIR = Path(__file__).resolve().parent
TEST_DB = BACKEND_DIR / "test_phase1.db"


def request(method: str, path: str, body: dict | None = None, token: str | None = None):
    url = f"{BASE_URL}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"detail": raw}


def wait_for_server(timeout_s: float = 10.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            status, data = request("GET", "/health")
            if status == 200 and data.get("status") == "ok":
                return
        except Exception:
            pass
        time.sleep(0.25)
    raise RuntimeError("Server did not start in time.")


def main() -> None:
    if TEST_DB.exists():
        TEST_DB.unlink()

    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{TEST_DB}"

    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8765"],
        cwd=str(BACKEND_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    try:
        wait_for_server()
        print("[PASS] /health")

        # 1. Login all 3 roles
        tokens = {}
        for user, pwd in [("teacher1", "teacher123"), ("student1", "student123"), ("caregiver1", "caregiver123")]:
            st, res = request("POST", "/auth/login", {"username": user, "password": pwd})
            assert st == 200, f"Login failed for {user}: {st} {res}"
            tokens[user] = res["access_token"]
        print("[PASS] /auth/login (teacher1, student1, caregiver1)")

        # 1b. Multi-teacher isolation + invite_code registration
        st, reg_t = request(
            "POST",
            "/auth/register",
            {"username": "new_teacher", "password": "pass1234", "full_name": "Teacher B", "role": "teacher"},
        )
        assert st == 201 and reg_t["user"]["role"] == "teacher"
        t2_token = reg_t["access_token"]

        # Teacher B sees 0 students initially, and can create STU-001 (same code as Teacher A)
        st, t2_students = request("GET", "/students", token=t2_token)
        assert st == 200 and len(t2_students) == 0
        st, t2_stu = request(
            "POST",
            "/students",
            {"student_code": "STU-001", "age": 9, "grade": 4, "language_background": "English"},
            token=t2_token,
        )
        assert st == 201 and t2_stu["invite_code"].startswith("EDU-")
        # Teacher A cannot access Teacher B's student
        st, _ = request("GET", f"/students/{t2_stu['id']}", token=tokens["teacher1"])
        assert st == 403

        # Student & Caregiver register using Teacher B's unique invite_code
        st, reg_s = request(
            "POST",
            "/auth/register",
            {
                "username": "t2_student",
                "password": "pass1234",
                "full_name": "Student of Teacher B",
                "role": "student",
                "invite_code": t2_stu["invite_code"],
            },
        )
        assert st == 201 and reg_s["user"]["linked_student_id"] == t2_stu["id"]
        # Second student account for same invite_code is blocked (409)
        st, _ = request(
            "POST",
            "/auth/register",
            {
                "username": "t2_student_dup",
                "password": "pass1234",
                "full_name": "Duplicate Student",
                "role": "student",
                "invite_code": t2_stu["invite_code"],
            },
        )
        assert st == 409
        # Caregiver registers with same invite_code (allowed)
        st, reg_p = request(
            "POST",
            "/auth/register",
            {
                "username": "t2_parent",
                "password": "pass1234",
                "full_name": "Parent of Teacher B Student",
                "role": "caregiver",
                "invite_code": t2_stu["invite_code"],
            },
        )
        assert st == 201 and reg_p["user"]["linked_student_id"] == t2_stu["id"]
        # Invalid invite code rejected (404)
        st, _ = request(
            "POST",
            "/auth/register",
            {
                "username": "bad_stu",
                "password": "pass1234",
                "full_name": "Unknown",
                "role": "student",
                "invite_code": "EDU-INVALID",
            },
        )
        assert st == 404
        print("[PASS] Multi-teacher isolation & invite_code registration")

        # 2. Teacher sees all 45 seeded students; student sees only 1
        st, all_students = request("GET", "/students", token=tokens["teacher1"])
        assert st == 200 and len(all_students) == 45, f"Expected 45 students, got {len(all_students)}"
        st, stu_list = request("GET", "/students", token=tokens["student1"])
        assert st == 200 and len(stu_list) == 1 and stu_list[0]["student_code"] == "STU-001"
        print("[PASS] /students role scoping (45 for teacher, 1 for student)")

        # 3. T6 Access control: caregiver1 cannot view student 2
        st, _ = request("GET", "/students/2", token=tokens["caregiver1"])
        assert st == 403, f"Expected 403 for caregiver accessing student 2, got {st}"
        # Student cannot submit formal assessment
        st, _ = request(
            "POST",
            "/students/1/assessments",
            {
                "phonological_awareness": 50,
                "rapid_naming_speed": 50,
                "decoding_accuracy": 50,
                "reading_fluency": 50,
                "spelling_performance": 50,
            },
            token=tokens["student1"],
        )
        assert st == 403, f"Expected 403 for student adding formal assessment, got {st}"
        print("[PASS] RBAC access control (T6)")

        # 4. T2 Data validation: out-of-range score rejected
        st, _ = request(
            "POST",
            "/students/1/assessments",
            {
                "phonological_awareness": 150.0,
                "rapid_naming_speed": 50.0,
                "decoding_accuracy": 50.0,
                "reading_fluency": 50.0,
                "spelling_performance": 50.0,
            },
            token=tokens["teacher1"],
        )
        assert st == 422, f"Expected 422 validation error, got {st}"
        print("[PASS] Input validation (T2)")

        # 5. T1 & T5: Teacher adds assessment -> auto-creates ProgressRecord
        st, a_res = request(
            "POST",
            "/students/1/assessments",
            {
                "phonological_awareness": 60.0,
                "rapid_naming_speed": 65.0,
                "decoding_accuracy": 62.0,
                "reading_fluency": 58.0,
                "spelling_performance": 55.0,
            },
            token=tokens["teacher1"],
        )
        assert st == 201 and a_res["period"] == 3, f"Expected period 3 assessment, got {st} {a_res}"
        st, prog = request("GET", "/students/1/progress", token=tokens["caregiver1"])
        assert st == 200 and len(prog) == 2, f"Expected 2 progress records for STU-001, got {len(prog)}"
        print("[PASS] Assessment creation + automatic progress delta + caregiver read-only view (T1, T5)")

        # 6. Teacher adds observation & student logs activity
        st, obs = request(
            "POST",
            "/students/1/observations",
            {
                "attention_level": 4,
                "classroom_participation": 4,
                "task_completion": 5,
                "engagement": 4,
                "flags": ["needs_audio_support"],
                "note": "Responded well to multisensory phonics.",
            },
            token=tokens["teacher1"],
        )
        assert st == 201
        st, act = request(
            "POST",
            "/students/1/activities",
            {"activity_name": "Phonics_Sound_Games", "sessions_completed": 2, "teacher_feedback": "accepted"},
            token=tokens["student1"],
        )
        assert st == 201 and act["teacher_feedback"] == "pending"
        print("[PASS] Observations & student activity logging")

        # 7. T3 & T4: ML clustering, evaluation, recommendations, and teacher feedback
        st, cl_res = request("POST", "/ml/run-clustering", token=tokens["teacher1"])
        assert st == 200 and cl_res["mode"] == "hybrid_kmeans" and cl_res["best_k"] >= 2
        st, eval_res = request("GET", "/ml/evaluation", token=tokens["teacher1"])
        assert st == 200 and "silhouette" in eval_res["hybrid_metrics"]
        st, recs = request("GET", "/students/1/recommendations", token=tokens["teacher1"])
        assert st == 200 and len(recs) >= 1 and "reason" in recs[0]
        st, fb = request(
            "POST",
            "/students/1/recommendations/feedback",
            {"activity_name": recs[0]["activity_name"], "decision": "accepted", "sessions_completed": 3},
            token=tokens["teacher1"],
        )
        assert st == 201 and fb["teacher_feedback"] == "accepted"
        print("[PASS] ML clustering, evaluation, recommendations & feedback API (T3, T4)")

        print("\nALL BACKEND API & ML TESTS PASSED!")
    finally:
        proc.terminate()
        proc.wait(timeout=5)
        if TEST_DB.exists():
            TEST_DB.unlink()


if __name__ == "__main__":
    main()
