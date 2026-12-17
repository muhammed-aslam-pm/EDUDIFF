"""
Pydantic schemas for request validation and API responses (NFR2: Data validation).
"""

from datetime import date, datetime
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field


# --- Auth ---
class LoginRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=120)
    role: Literal["teacher", "student", "caregiver"]
    invite_code: Optional[str] = Field(default=None, max_length=16)


class UserOut(BaseModel):
    id: int
    username: str
    full_name: str
    role: Literal["teacher", "student", "caregiver"]
    linked_student_id: Optional[int] = None

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Assessments ---
class AssessmentCreate(BaseModel):
    assessment_date: date = Field(default_factory=date.today)
    phonological_awareness: float = Field(..., ge=0.0, le=100.0)
    rapid_naming_speed: float = Field(..., ge=0.0, le=100.0)
    decoding_accuracy: float = Field(..., ge=0.0, le=100.0)
    reading_fluency: float = Field(..., ge=0.0, le=100.0)
    spelling_performance: float = Field(..., ge=0.0, le=100.0)


class AssessmentOut(AssessmentCreate):
    id: int
    student_id: int
    period: int
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Observations ---
class ObservationCreate(BaseModel):
    attention_level: int = Field(..., ge=1, le=5)
    classroom_participation: int = Field(..., ge=1, le=5)
    task_completion: int = Field(..., ge=1, le=5)
    engagement: int = Field(..., ge=1, le=5)
    flags: List[str] = Field(default_factory=list)
    note: Optional[str] = Field(default=None, max_length=1000)


class ObservationOut(ObservationCreate):
    id: int
    student_id: int
    teacher_id: Optional[int] = None
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Activity Logs ---
class ActivityLogCreate(BaseModel):
    activity_name: str = Field(..., min_length=2, max_length=120)
    sessions_completed: int = Field(default=1, ge=1, le=100)
    teacher_feedback: Literal["accepted", "modified", "rejected", "pending"] = "pending"


class ActivityLogOut(ActivityLogCreate):
    id: int
    student_id: int
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Progress Records ---
class ProgressRecordOut(BaseModel):
    id: int
    student_id: int
    recorded_date: date
    score_deltas: Dict[str, float]
    summary: Optional[str] = None

    model_config = {"from_attributes": True}


# --- Students ---
class StudentCreate(BaseModel):
    student_code: str = Field(..., min_length=3, max_length=32, examples=["STU-046"])
    class_name: str = Field(default="Class A", min_length=1, max_length=64, examples=["Grade 4 - A"])
    age: int = Field(..., ge=5, le=20)
    grade: int = Field(..., ge=1, le=12)
    language_background: str = Field(default="English", min_length=2, max_length=64)


class StudentOut(BaseModel):
    id: int
    teacher_id: int
    student_code: str
    invite_code: str
    class_name: str
    age: int
    grade: int
    language_background: str
    cluster_label: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class StudentDetailOut(StudentOut):
    assessments: List[AssessmentOut] = []
    observations: List[ObservationOut] = []
    activity_logs: List[ActivityLogOut] = []
    progress_records: List[ProgressRecordOut] = []


# --- ML Clustering & Recommendations ---
class ClusterEvaluationOut(BaseModel):
    id: int
    run_date: datetime
    mode: str
    n_students: int
    best_k: int
    cluster_names: List[str]
    hybrid_metrics: Dict[str, float]
    traditional_metrics: Dict[str, float]
    cluster_hupm: Dict[str, list]

    model_config = {"from_attributes": True}


class RecommendationOut(BaseModel):
    activity_name: str
    title: str
    category: str
    strategy: str
    multisensory_resource: str
    assistive_tool: str
    target_indicator: str
    indicator_score: float
    cluster_utility: float
    priority_score: float
    reason: str


class RecommendationFeedbackCreate(BaseModel):
    activity_name: str = Field(..., min_length=2, max_length=120)
    decision: Literal["accepted", "modified", "rejected"]
    replacement_activity: Optional[str] = Field(default=None, max_length=120)
    sessions_completed: int = Field(default=1, ge=1, le=50)

