"""
Phase 2: EDUDIFF Machine Learning & Data Mining Engine (`ml_engine.py`).

Implements:
1. Data preprocessing & student learning profile construction
2. Hybrid K-Means Clustering (weighted dyslexia indicators) vs. Traditional K-Means
   benchmarking (Silhouette, Davies-Bouldin, Calinski-Harabasz)
3. Cold-start rule-based fallback when total students < 15
4. Per-cluster Top-k High Utility Pattern Mining (HUPM)
5. Two-tier personalized intervention mapping with 1-line explainability (NFR4)
"""

from collections import defaultdict
from itertools import combinations
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import (
    calinski_harabasz_score,
    davies_bouldin_score,
    silhouette_score,
)

INDICATORS = [
    "phonological_awareness",
    "rapid_naming_speed",
    "decoding_accuracy",
    "reading_fluency",
    "spelling_performance",
]

OBSERVATION_SCALES = [
    "attention_level",
    "classroom_participation",
    "task_completion",
    "engagement",
]

# Domain-informed feature weights for Hybrid K-Means
# Core dyslexia indicators carry higher weight than behavioural scales or age/grade.
HYBRID_WEIGHTS = np.array(
    [
        1.5,  # phonological_awareness
        1.3,  # rapid_naming_speed
        1.4,  # decoding_accuracy
        1.4,  # reading_fluency
        1.3,  # spelling_performance
        0.7,  # attention_level
        0.7,  # classroom_participation
        0.7,  # task_completion
        0.7,  # engagement
        0.25, # age
        0.25, # grade
    ],
    dtype=float,
)

FEEDBACK_WEIGHTS = {
    "accepted": 1.0,
    "modified": 0.6,
    "pending": 0.5,
    "rejected": 0.1,
}

# Curated Dyslexia Intervention Catalog (aligned with Table 4.6 of PR REPORT.pdf)
INTERVENTION_CATALOG: Dict[str, List[Dict[str, Any]]] = {
    "phonological_awareness": [
        {
            "activity_name": "Phonics_Sound_Games",
            "title": "Phonics & Sound-Awareness Games",
            "category": "Phonics Activity",
            "strategy": "Phoneme segmentation, rhyming, and sound-blending drills",
            "multisensory_resource": "Audio-visual phoneme cards & tactile letter tiles",
            "assistive_tool": "Text-to-Speech (phoneme playback)",
        },
        {
            "activity_name": "Multisensory_Letter_Tracing",
            "title": "Multisensory Letter Tracing",
            "category": "Multisensory Resource",
            "strategy": "Trace graphemes while pronouncing corresponding phonemes",
            "multisensory_resource": "Sandpaper / textured letter templates",
            "assistive_tool": "Text-to-Speech (letter-sound prompt)",
        },
    ],
    "decoding_accuracy": [
        {
            "activity_name": "Syllable_Decoding_Workshop",
            "title": "Syllable & Word Decoding Practice",
            "category": "Decoding Activity",
            "strategy": "Break unfamiliar words into syllables and decode step-by-step",
            "multisensory_resource": "Color-coded syllable blocks",
            "assistive_tool": "Text-to-Speech (word verification)",
        },
        {
            "activity_name": "TTS_Guided_Reading",
            "title": "Text-to-Speech Assisted Decoding",
            "category": "Assistive Tool",
            "strategy": "Read aloud alongside synchronized TTS highlighting",
            "multisensory_resource": "Dyslexia-friendly font & line-focus ruler",
            "assistive_tool": "Text-to-Speech (Web Speech API)",
        },
    ],
    "reading_fluency": [
        {
            "activity_name": "Guided_Paired_Reading",
            "title": "Guided Paired Reading",
            "category": "Fluency Exercise",
            "strategy": "Alternating guided reading with gentle pace modeling",
            "multisensory_resource": "High-contrast chunked reading passages",
            "assistive_tool": "Text-to-Speech (pace modeling)",
        },
        {
            "activity_name": "Fluency_Repeated_Reading",
            "title": "Repeated Passage Reading",
            "category": "Fluency Exercise",
            "strategy": "Short, repeated reading of familiar texts to build smoothness",
            "multisensory_resource": "Audio-assisted story cards",
            "assistive_tool": "Text-to-Speech (adjustable speed)",
        },
    ],
    "rapid_naming_speed": [
        {
            "activity_name": "Timed_Rapid_Naming_Drills",
            "title": "Timed Rapid Naming Drills",
            "category": "Processing Speed",
            "strategy": "Short, low-stress timed naming of letters, colors, and objects",
            "multisensory_resource": "Visual grid naming cards",
            "assistive_tool": "Audio cue timer",
        },
        {
            "activity_name": "Flashcard_Word_Recognition",
            "title": "Sight-Word Flashcard Recognition",
            "category": "Processing Speed",
            "strategy": "Build automaticity with high-frequency sight words",
            "multisensory_resource": "Color-coded sight-word flashcards",
            "assistive_tool": "Text-to-Speech (instant word audio)",
        },
    ],
    "spelling_performance": [
        {
            "activity_name": "Structured_Spelling_Practice",
            "title": "Structured Spelling & Rule Practice",
            "category": "Spelling Activity",
            "strategy": "Explicitly practice spelling patterns and vowel teams",
            "multisensory_resource": "Magnetic letter boards & word-building mats",
            "assistive_tool": "Text-to-Speech (dictation playback)",
        },
        {
            "activity_name": "TTS_Spellcheck_Assist",
            "title": "TTS Auditory Spellcheck & Word Families",
            "category": "Assistive Tool",
            "strategy": "Hear typed words read aloud to self-correct spelling",
            "multisensory_resource": "Word-family sorting charts",
            "assistive_tool": "Text-to-Speech (auditory proofreading)",
        },
    ],
}


def _extract_feature_matrix(students_data: List[Dict[str, Any]]) -> Tuple[np.ndarray, List[Dict[str, float]]]:
    """
    Build normalized feature matrix (N x 11) and raw indicator dicts.
    Missing numeric values are imputed using column medians (or neutral defaults).
    """
    raw_rows: List[List[Optional[float]]] = []
    latest_indicators: List[Dict[str, float]] = []

    for s in students_data:
        scores = s.get("latest_scores") or {}
        obs = s.get("latest_observation") or {}

        ind_vals = [scores.get(k) for k in INDICATORS]
        obs_vals = [obs.get(k, 3) for k in OBSERVATION_SCALES]
        age = s.get("age", 10)
        grade = s.get("grade", 5)

        raw_rows.append(ind_vals + obs_vals + [age, grade])
        latest_indicators.append(
            {k: float(scores.get(k) if scores.get(k) is not None else 50.0) for k in INDICATORS}
        )

    arr = np.array(raw_rows, dtype=float)  # None -> np.nan

    # Median imputation per column
    for col in range(arr.shape[1]):
        col_data = arr[:, col]
        nan_mask = np.isnan(col_data)
        if nan_mask.any():
            valid = col_data[~nan_mask]
            fill_val = float(np.median(valid)) if len(valid) > 0 else 50.0
            arr[nan_mask, col] = fill_val

    # Normalize to [0, 1] using fixed domain bounds for stability
    norm = np.zeros_like(arr, dtype=float)
    norm[:, 0:5] = np.clip(arr[:, 0:5] / 100.0, 0.0, 1.0)
    norm[:, 5:9] = np.clip((arr[:, 5:9] - 1.0) / 4.0, 0.0, 1.0)
    norm[:, 9] = np.clip((arr[:, 9] - 5.0) / 15.0, 0.0, 1.0)
    norm[:, 10] = np.clip((arr[:, 10] - 1.0) / 11.0, 0.0, 1.0)

    return norm, latest_indicators


def _name_cluster(centroid_norm: np.ndarray) -> str:
    """Create a human-readable cluster name from the centroid's lowest dyslexia indicators."""
    ind_scores = centroid_norm[0:5]
    sorted_idx = np.argsort(ind_scores)
    weakest = INDICATORS[sorted_idx[0]].replace("_", " ").title()
    second = INDICATORS[sorted_idx[1]].replace("_", " ").title()
    if ind_scores[sorted_idx[1]] < 0.55:
        return f"{weakest} & {second} Support"
    return f"{weakest} Support"


def _compute_metrics(X: np.ndarray, labels: np.ndarray) -> Dict[str, float]:
    unique_labels = set(labels.tolist())
    if len(unique_labels) < 2 or len(unique_labels) >= len(X):
        return {"silhouette": 0.0, "davies_bouldin": 0.0, "calinski_harabasz": 0.0}
    return {
        "silhouette": round(float(silhouette_score(X, labels)), 4),
        "davies_bouldin": round(float(davies_bouldin_score(X, labels)), 4),
        "calinski_harabasz": round(float(calinski_harabasz_score(X, labels)), 2),
    }


def cold_start_cluster_label(scores: Dict[str, float]) -> str:
    """Rule-based fallback (Table 4.6) when total students < 15."""
    if not scores:
        return "General Support"
    weakest = min(INDICATORS, key=lambda k: scores.get(k, 50.0))
    if scores.get(weakest, 50.0) >= 65.0:
        return "Balanced Progress"
    return f"Rule: {weakest.replace('_', ' ').title()} Support"


def assign_nearest_cluster(student_data: Dict[str, Any], centroids: List[List[float]], cluster_names: List[str]) -> str:
    """Assign a single new/updated student to the nearest existing Hybrid K-Means centroid."""
    if not centroids or not cluster_names:
        return cold_start_cluster_label(student_data.get("latest_scores") or {})
    X_norm, _ = _extract_feature_matrix([student_data])
    X_weighted = X_norm[0] * HYBRID_WEIGHTS
    dists = [float(np.linalg.norm(X_weighted - np.array(c))) for c in centroids]
    best_idx = int(np.argmin(dists))
    return cluster_names[best_idx]


def mine_top_k_hupm(
    cluster_students: List[Dict[str, Any]],
    k: int = 6,
) -> List[Dict[str, Any]]:
    """
    Top-k High Utility Pattern Mining within a single cluster.
    - Transaction: one student's learning period
    - Items: activities + structured observation flags
    - Internal utility (q): sessions_completed (or 1 for flags)
    - External utility (u): normalized avg score gain * teacher feedback weight
    """
    pattern_stats: Dict[Tuple[str, ...], Dict[str, float]] = defaultdict(
        lambda: {"total_utility": 0.0, "support": 0}
    )

    for s in cluster_students:
        avg_gain = max(0.0, float(s.get("avg_score_gain", 2.0)))
        gain_factor = min(2.0, (avg_gain / 15.0) + 0.25)

        item_utilities: Dict[str, float] = {}
        for act in s.get("activity_logs", []):
            name = act["activity_name"]
            q = float(act.get("sessions_completed", 1))
            fb_weight = FEEDBACK_WEIGHTS.get(act.get("teacher_feedback", "pending"), 0.5)
            item_utilities[name] = item_utilities.get(name, 0.0) + (q * gain_factor * fb_weight)

        obs = s.get("latest_observation") or {}
        for flag in obs.get("flags", []):
            item_utilities[f"obs:{flag}"] = 1.0 * gain_factor

        items = sorted(item_utilities.keys())
        # 1-item and 2-item patterns
        for r in (1, 2):
            for combo in combinations(items, r):
                combo_util = sum(item_utilities[it] for it in combo)
                pattern_stats[combo]["total_utility"] += combo_util
                pattern_stats[combo]["support"] += 1

    ranked = sorted(
        pattern_stats.items(),
        key=lambda kv: (kv[1]["total_utility"], kv[1]["support"]),
        reverse=True,
    )

    results = []
    for pattern, stats in ranked[:k]:
        results.append(
            {
                "items": list(pattern),
                "total_utility": round(stats["total_utility"], 2),
                "support": int(stats["support"]),
            }
        )
    return results


def run_clustering_and_hupm(
    students_data: List[Dict[str, Any]],
    k_min: int = 2,
    k_max: int = 6,
    random_state: int = 42,
) -> Dict[str, Any]:
    """
    Run Hybrid K-Means vs. Traditional K-Means benchmark and per-cluster Top-k HUPM.
    Falls back to rule-based grouping if total students < 15.
    """
    n_students = len(students_data)
    if n_students < 15:
        assignments = {}
        for s in students_data:
            assignments[s["id"]] = cold_start_cluster_label(s.get("latest_scores") or {})
        return {
            "mode": "cold_start_rules",
            "n_students": n_students,
            "best_k": 0,
            "assignments": assignments,
            "cluster_names": sorted(set(assignments.values())),
            "centroids": [],
            "hybrid_metrics": {"silhouette": 0.0, "davies_bouldin": 0.0, "calinski_harabasz": 0.0},
            "traditional_metrics": {"silhouette": 0.0, "davies_bouldin": 0.0, "calinski_harabasz": 0.0},
            "cluster_hupm": {},
        }

    X_norm, _ = _extract_feature_matrix(students_data)
    X_hybrid = X_norm * HYBRID_WEIGHTS

    max_k = min(k_max, n_students - 1)
    best_k = k_min
    best_sil = -1.0
    best_hybrid_model: Optional[KMeans] = None

    for k in range(k_min, max_k + 1):
        km = KMeans(n_clusters=k, random_state=random_state, n_init=10)
        labels = km.fit_predict(X_hybrid)
        sil = silhouette_score(X_hybrid, labels)
        if sil > best_sil:
            best_sil = sil
            best_k = k
            best_hybrid_model = km

    hybrid_labels = best_hybrid_model.labels_
    trad_model = KMeans(n_clusters=best_k, random_state=random_state, n_init=10)
    trad_labels = trad_model.fit_predict(X_norm)

    # Evaluate both clusterings on their respective feature spaces AND fair comparison
    hybrid_metrics = _compute_metrics(X_hybrid, hybrid_labels)
    traditional_metrics = _compute_metrics(X_norm, trad_labels)

    # Name each cluster based on unweighted centroid profile
    cluster_names: List[str] = []
    for cid in range(best_k):
        member_mask = hybrid_labels == cid
        mean_norm = X_norm[member_mask].mean(axis=0)
        cluster_names.append(f"Cluster {cid}: {_name_cluster(mean_norm)}")

    assignments: Dict[int, str] = {}
    grouped_students: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for idx, s in enumerate(students_data):
        cname = cluster_names[int(hybrid_labels[idx])]
        assignments[s["id"]] = cname
        grouped_students[cname].append(s)

    cluster_hupm = {
        cname: mine_top_k_hupm(members, k=6)
        for cname, members in grouped_students.items()
    }

    return {
        "mode": "hybrid_kmeans",
        "n_students": n_students,
        "best_k": best_k,
        "assignments": assignments,
        "cluster_names": cluster_names,
        "centroids": best_hybrid_model.cluster_centers_.tolist(),
        "hybrid_metrics": hybrid_metrics,
        "traditional_metrics": traditional_metrics,
        "cluster_hupm": cluster_hupm,
    }


def recommend_for_student(
    student_data: Dict[str, Any],
    cluster_hupm_patterns: Optional[List[Dict[str, Any]]] = None,
    top_n: int = 5,
) -> List[Dict[str, Any]]:
    """
    Two-tier personalized recommendation + 1-line explainability (NFR4):
    - Tier 1: Boost activities appearing in the cluster's Top-k HUPM patterns.
    - Tier 2: Re-rank by the individual student's lowest-scoring dyslexia indicator(s).
    """
    scores = student_data.get("latest_scores") or {k: 50.0 for k in INDICATORS}
    cluster_label = student_data.get("cluster_label") or cold_start_cluster_label(scores)

    # Map activity_name -> HUPM utility score from the student's cluster
    hupm_utility_map: Dict[str, float] = {}
    for pat in cluster_hupm_patterns or []:
        for item in pat.get("items", []):
            if not item.startswith("obs:"):
                hupm_utility_map[item] = max(hupm_utility_map.get(item, 0.0), pat["total_utility"])

    # Respect teacher rejections on this student
    rejected_set = {
        act["activity_name"]
        for act in student_data.get("activity_logs", [])
        if act.get("teacher_feedback") == "rejected"
    }

    candidates = []
    for indicator, items in INTERVENTION_CATALOG.items():
        ind_score = float(scores.get(indicator, 50.0))
        # Lower indicator score -> higher personal need
        need_score = max(0.0, 100.0 - ind_score)

        for item in items:
            act_name = item["activity_name"]
            if act_name in rejected_set:
                continue
            hupm_util = hupm_utility_map.get(act_name, 0.0)
            priority_score = round(need_score + (hupm_util * 1.5), 2)

            ind_label = indicator.replace("_", " ").title()
            reason_parts = [f"Assigned to {cluster_label}"]
            if ind_score < 60.0:
                reason_parts.append(f"prioritized because {ind_label} is {ind_score:.1f}/100")
            else:
                reason_parts.append(f"reinforces {ind_label} ({ind_score:.1f}/100)")
            if hupm_util > 0:
                reason_parts.append(f"high cluster utility ({hupm_util:.1f})")

            candidates.append(
                {
                    **item,
                    "target_indicator": indicator,
                    "indicator_score": round(ind_score, 1),
                    "cluster_utility": round(hupm_util, 2),
                    "priority_score": priority_score,
                    "reason": " • ".join(reason_parts),
                }
            )

    candidates.sort(key=lambda x: x["priority_score"], reverse=True)
    return candidates[:top_n]
