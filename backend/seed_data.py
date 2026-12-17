"""
Phase 0: Mock Data Generator for EDUDIFF (Dyslexia Support System).

Generates 45 realistic, anonymized student records across 4 distinct learning
profiles, complete with:
- Demographics (age, grade, language_background)
- Pre- and post-assessment scores (0-100) for the 5 core dyslexia indicators:
  1. phonological_awareness
  2. rapid_naming_speed
  3. decoding_accuracy
  4. reading_fluency
  5. spelling_performance
- Structured teacher observations (1-5 scales + behavioural flags + optional note)
- Learning activity logs with session counts & teacher feedback (for HUPM testing)

Run:
    python3 backend/seed_data.py
"""

import json
import random
from datetime import date, timedelta
from pathlib import Path

RANDOM_SEED = 42
NUM_STUDENTS = 45

LANGUAGES = ["English", "Malayalam-English", "Hindi-English", "Tamil-English"]

# Four realistic dyslexia difficulty archetypes so clustering & HUPM have clear signal
ARCHETYPES = [
    {
        "name": "Phonological Deficit",
        "scores": {
            "phonological_awareness": (22, 45),
            "rapid_naming_speed": (50, 75),
            "decoding_accuracy": (30, 52),
            "reading_fluency": (40, 62),
            "spelling_performance": (35, 58),
        },
        "activities": [
            ("Phonics_Sound_Games", 8, "accepted"),
            ("Multisensory_Letter_Tracing", 6, "accepted"),
            ("TTS_Guided_Reading", 4, "modified"),
        ],
        "obs_flags": ["sound_blending_difficulty", "needs_audio_support"],
    },
    {
        "name": "Fluency & Decoding Gap",
        "scores": {
            "phonological_awareness": (58, 78),
            "rapid_naming_speed": (48, 70),
            "decoding_accuracy": (62, 82),
            "reading_fluency": (25, 45),
            "spelling_performance": (50, 72),
        },
        "activities": [
            ("Guided_Paired_Reading", 9, "accepted"),
            ("Fluency_Repeated_Reading", 7, "accepted"),
            ("TTS_Pace_Modeling", 5, "accepted"),
        ],
        "obs_flags": ["skips_lines", "slow_reading_pace"],
    },
    {
        "name": "Rapid Naming & Processing",
        "scores": {
            "phonological_awareness": (52, 74),
            "rapid_naming_speed": (20, 42),
            "decoding_accuracy": (45, 68),
            "reading_fluency": (35, 55),
            "spelling_performance": (45, 65),
        },
        "activities": [
            ("Timed_Rapid_Naming_Drills", 8, "accepted"),
            ("Flashcard_Word_Recognition", 6, "accepted"),
            ("Chunked_Text_Reading", 4, "rejected"),
        ],
        "obs_flags": ["word_retrieval_hesitation", "visual_fatigue"],
    },
    {
        "name": "Spelling & Orthographic Focus",
        "scores": {
            "phonological_awareness": (55, 76),
            "rapid_naming_speed": (55, 78),
            "decoding_accuracy": (55, 75),
            "reading_fluency": (52, 74),
            "spelling_performance": (20, 42),
        },
        "activities": [
            ("Structured_Spelling_Practice", 9, "accepted"),
            ("TTS_Spellcheck_Assist", 7, "accepted"),
            ("Word_Family_Sorting", 5, "modified"),
        ],
        "obs_flags": ["letter_reversal", "inconsistent_spelling"],
    },
]


def clamp(val: float, low: float = 0.0, high: float = 100.0) -> float:
    return round(max(low, min(high, val)), 1)


def generate_dataset(num_students: int = NUM_STUDENTS) -> dict:
    rng = random.Random(RANDOM_SEED)
    base_date = date(2026, 11, 10)
    students = []

    for idx in range(1, num_students + 1):
        archetype = ARCHETYPES[(idx - 1) % len(ARCHETYPES)]
        age = rng.randint(7, 13)
        grade = max(2, min(8, age - 5))

        # Baseline (Period 1) assessment scores
        pre_scores = {
            k: clamp(rng.uniform(lo, hi) + rng.gauss(0, 2.5))
            for k, (lo, hi) in archetype["scores"].items()
        }

        # Follow-up (Period 2) assessment scores after interventions
        post_scores = {}
        for k, val in pre_scores.items():
            # Targeted weak areas improve more when activities are accepted
            gain = rng.uniform(4.0, 12.0) if val < 50 else rng.uniform(1.0, 6.0)
            post_scores[k] = clamp(val + gain)

        # Structured teacher observations (1-5 scales)
        observations = {
            "attention_level": rng.randint(2, 5),
            "classroom_participation": rng.randint(2, 5),
            "task_completion": rng.randint(2, 5),
            "engagement": rng.randint(2, 5),
            "flags": archetype["obs_flags"],
            "note": f"Observed pattern consistent with {archetype['name'].lower()}.",
        }

        # Activity logs for HUPM
        activity_logs = []
        for act_name, base_sessions, feedback in archetype["activities"]:
            sessions = max(1, base_sessions + rng.randint(-2, 2))
            activity_logs.append(
                {
                    "activity": act_name,
                    "sessions_completed": sessions,
                    "teacher_feedback": feedback,
                }
            )

        students.append(
            {
                "student_code": f"STU-{idx:03d}",
                "age": age,
                "grade": grade,
                "language_background": rng.choice(LANGUAGES),
                "archetype_hint": archetype["name"],  # For dev validation only; not used by clustering
                "assessments": [
                    {
                        "period": 1,
                        "date": str(base_date),
                        "scores": pre_scores,
                    },
                    {
                        "period": 2,
                        "date": str(base_date + timedelta(days=28)),
                        "scores": post_scores,
                    },
                ],
                "observation": observations,
                "activity_logs": activity_logs,
            }
        )

    return {
        "metadata": {
            "generated_on": str(date.today()),
            "total_students": len(students),
            "seed": RANDOM_SEED,
            "note": "Synthetic anonymized dataset for EDUDIFF development and testing.",
        },
        "students": students,
    }


def main() -> None:
    out_dir = Path(__file__).resolve().parent / "data"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / "mock_students.json"

    dataset = generate_dataset()
    out_file.write_text(json.dumps(dataset, indent=2), encoding="utf-8")
    print(f"Generated {dataset['metadata']['total_students']} mock student records -> {out_file}")


if __name__ == "__main__":
    main()
