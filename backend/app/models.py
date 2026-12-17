"""
SQLAlchemy ORM models for EDUDIFF (based on Table 4.8 + RBAC).
"""

from datetime import datetime, date
from sqlalchemy import (
    Column,
    Integer,
    Float,
    String,
    Text,
    Date,
    DateTime,
    ForeignKey,
    JSON,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from .database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(120), nullable=False)
    role = Column(String(20), nullable=False)  # 'teacher', 'student', 'caregiver'
    linked_student_id = Column(Integer, ForeignKey("students.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    linked_student = relationship("Student", foreign_keys=[linked_student_id])


class Student(Base):
    __tablename__ = "students"
    __table_args__ = (
        UniqueConstraint("teacher_id", "student_code", name="uq_teacher_student_code"),
    )

    id = Column(Integer, primary_key=True, index=True)
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    student_code = Column(String(32), index=True, nullable=False)
    invite_code = Column(String(16), unique=True, index=True, nullable=False)
    class_name = Column(String(64), nullable=False, default="Class A")
    age = Column(Integer, nullable=False)
    grade = Column(Integer, nullable=False)
    language_background = Column(String(64), nullable=False, default="English")
    cluster_label = Column(String(64), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    assessments = relationship(
        "Assessment", back_populates="student", cascade="all, delete-orphan", order_by="Assessment.period"
    )
    observations = relationship(
        "Observation", back_populates="student", cascade="all, delete-orphan", order_by="Observation.created_at.desc()"
    )
    activity_logs = relationship(
        "ActivityLog", back_populates="student", cascade="all, delete-orphan", order_by="ActivityLog.created_at.desc()"
    )
    progress_records = relationship(
        "ProgressRecord", back_populates="student", cascade="all, delete-orphan", order_by="ProgressRecord.recorded_date"
    )


class Assessment(Base):
    __tablename__ = "assessments"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False, index=True)
    period = Column(Integer, nullable=False, default=1)
    assessment_date = Column(Date, nullable=False, default=date.today)

    # 5 Core Dyslexia Indicators (0 - 100)
    phonological_awareness = Column(Float, nullable=False)
    rapid_naming_speed = Column(Float, nullable=False)
    decoding_accuracy = Column(Float, nullable=False)
    reading_fluency = Column(Float, nullable=False)
    spelling_performance = Column(Float, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow)

    student = relationship("Student", back_populates="assessments")


class Observation(Base):
    __tablename__ = "observations"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False, index=True)
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    # Structured 1-5 Likert scales for ML pipeline
    attention_level = Column(Integer, nullable=False)
    classroom_participation = Column(Integer, nullable=False)
    task_completion = Column(Integer, nullable=False)
    engagement = Column(Integer, nullable=False)

    # Behavioural tags for HUPM & dashboard
    flags = Column(JSON, nullable=False, default=list)
    # Optional human-readable note (displayed on dashboard only)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    student = relationship("Student", back_populates="observations")


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False, index=True)
    activity_name = Column(String(120), nullable=False)
    sessions_completed = Column(Integer, nullable=False, default=1)
    # 'accepted', 'modified', 'rejected', 'pending'
    teacher_feedback = Column(String(20), nullable=False, default="pending")
    created_at = Column(DateTime, default=datetime.utcnow)

    student = relationship("Student", back_populates="activity_logs")


class ProgressRecord(Base):
    __tablename__ = "progress_records"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False, index=True)
    recorded_date = Column(Date, nullable=False, default=date.today)
    score_deltas = Column(JSON, nullable=False, default=dict)
    summary = Column(String(255), nullable=True)

    student = relationship("Student", back_populates="progress_records")


class ClusterRun(Base):
    __tablename__ = "cluster_runs"

    id = Column(Integer, primary_key=True, index=True)
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    run_date = Column(DateTime, default=datetime.utcnow)
    mode = Column(String(32), nullable=False)  # 'hybrid_kmeans' or 'cold_start_rules'
    n_students = Column(Integer, nullable=False)
    best_k = Column(Integer, nullable=False)
    cluster_names = Column(JSON, nullable=False, default=list)
    centroids = Column(JSON, nullable=False, default=list)
    hybrid_metrics = Column(JSON, nullable=False, default=dict)
    traditional_metrics = Column(JSON, nullable=False, default=dict)
    cluster_hupm = Column(JSON, nullable=False, default=dict)

