"""
Database initializer and seeder for EDUDIFF.

Creates all SQLite/PostgreSQL tables, seeds demo teacher/student/caregiver
accounts, and imports `backend/data/mock_students.json` owned by `teacher1`.
"""

import json
import os
from datetime import date
from pathlib import Path
from sqlalchemy.orm import Session

from .auth import hash_password
from .database import Base, SessionLocal, engine
from .models import (
    ActivityLog,
    Assessment,
    Observation,
    ProgressRecord,
    Student,
    User,
)

INDICATOR_FIELDS = [
    "phonological_awareness",
    "rapid_naming_speed",
    "decoding_accuracy",
    "reading_fluency",
    "spelling_performance",
]


def init_db_and_seed() -> None:
    Base.metadata.create_all(bind=engine)
    db: Session = SessionLocal()
    try:
        if os.getenv("SEED_MOCK_DATA", "true").lower() == "true":
            teacher = seed_demo_teacher_if_missing(db)
            seed_students_if_empty(db, teacher.id)
            seed_demo_student_and_caregiver(db)
    finally:
        db.close()


def seed_demo_teacher_if_missing(db: Session) -> User:
    teacher = db.query(User).filter(User.username == "teacher1").first()
    if teacher:
        return teacher
    teacher = User(
        username="teacher1",
        hashed_password=hash_password("teacher123"),
        full_name="Prof. Demo Teacher",
        role="teacher",
        linked_student_id=None,
    )
    db.add(teacher)
    db.commit()
    db.refresh(teacher)
    return teacher


def seed_students_if_empty(db: Session, teacher_id: int) -> None:
    if db.query(Student).count() > 0:
        return

    mock_path = Path(__file__).resolve().parent.parent / "data" / "mock_students.json"
    if not mock_path.exists():
        return

    raw = json.loads(mock_path.read_text(encoding="utf-8"))
    for idx, item in enumerate(raw.get("students", []), start=1):
        student = Student(
            teacher_id=teacher_id,
            student_code=item["student_code"],
            invite_code=f"EDU-{idx:04d}DEMO",
            class_name=f"Grade {item['grade']} - Section {'A' if idx % 2 == 1 else 'B'}",
            age=item["age"],
            grade=item["grade"],
            language_background=item["language_background"],
        )
        db.add(student)
        db.flush()

        assessments = item.get("assessments", [])
        prev_scores = None
        for a_idx, a in enumerate(assessments):
            scores = a["scores"]
            a_date = date.fromisoformat(a["date"])
            db.add(
                Assessment(
                    student_id=student.id,
                    period=a.get("period", a_idx + 1),
                    assessment_date=a_date,
                    **scores,
                )
            )
            if prev_scores is not None:
                deltas = {
                    field: round(scores[field] - prev_scores[field], 2)
                    for field in INDICATOR_FIELDS
                }
                db.add(
                    ProgressRecord(
                        student_id=student.id,
                        recorded_date=a_date,
                        score_deltas=deltas,
                        summary=f"Period {a.get('period', a_idx + 1)} progress update",
                    )
                )
            prev_scores = scores

        obs = item.get("observation")
        if obs:
            db.add(
                Observation(
                    student_id=student.id,
                    teacher_id=teacher_id,
                    attention_level=obs["attention_level"],
                    classroom_participation=obs["classroom_participation"],
                    task_completion=obs["task_completion"],
                    engagement=obs["engagement"],
                    flags=obs.get("flags", []),
                    note=obs.get("note"),
                )
            )

        for act in item.get("activity_logs", []):
            db.add(
                ActivityLog(
                    student_id=student.id,
                    activity_name=act["activity"],
                    sessions_completed=act["sessions_completed"],
                    teacher_feedback=act.get("teacher_feedback", "pending"),
                )
            )

    db.commit()


def seed_demo_student_and_caregiver(db: Session) -> None:
    first_student = db.query(Student).order_by(Student.id).first()
    first_student_id = first_student.id if first_student else None

    if not db.query(User).filter(User.username == "student1").first():
        db.add(
            User(
                username="student1",
                hashed_password=hash_password("student123"),
                full_name="Demo Student (STU-001)",
                role="student",
                linked_student_id=first_student_id,
            )
        )
    if not db.query(User).filter(User.username == "caregiver1").first():
        db.add(
            User(
                username="caregiver1",
                hashed_password=hash_password("caregiver123"),
                full_name="Demo Caregiver (STU-001)",
                role="caregiver",
                linked_student_id=first_student_id,
            )
        )
    db.commit()
