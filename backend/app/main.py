"""
EDUDIFF FastAPI Backend (Multi-Tenant Auth, RBAC, CRUD, ML & Recommendations).

Run locally:
    cd backend
    .venv/bin/uvicorn app.main:app --reload
Then open http://localhost:8000/docs to test endpoints interactively.
"""

import os
from contextlib import asynccontextmanager
from typing import List
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from .auth import (
    create_access_token,
    generate_invite_code,
    get_authorized_student,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)
from .database import get_db
from .db_seed import INDICATOR_FIELDS, init_db_and_seed
from .ml_engine import (
    assign_nearest_cluster,
    recommend_for_student,
    run_clustering_and_hupm,
)
from .models import (
    ActivityLog,
    Assessment,
    ClusterRun,
    Observation,
    ProgressRecord,
    Student,
    User,
)
from .schemas import (
    ActivityLogCreate,
    ActivityLogOut,
    AssessmentCreate,
    AssessmentOut,
    ClusterEvaluationOut,
    LoginRequest,
    ObservationCreate,
    ObservationOut,
    ProgressRecordOut,
    RecommendationFeedbackCreate,
    RecommendationOut,
    RegisterRequest,
    StudentCreate,
    StudentDetailOut,
    StudentOut,
    TokenResponse,
    UserOut,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db_and_seed()
    yield


app = FastAPI(
    title="EDUDIFF API",
    description="Intelligent Personalized Education for Students with Learning Disability (Dyslexia Support System)",
    version="0.2.0",
    lifespan=lifespan,
)

_cors_raw = os.getenv("CORS_ORIGINS", "*")
_cors_origins = [o.strip() for o in _cors_raw.split(",") if o.strip()] if _cors_raw != "*" else ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["System"])
def health_check():
    return {"status": "ok", "service": "edudiff-api"}


# --- Auth Endpoints ---
@app.post("/auth/login", response_model=TokenResponse, tags=["Auth"])
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username.strip()).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )
    token = create_access_token(user)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@app.post(
    "/auth/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Auth"],
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    """
    Register a new teacher, student, or caregiver account.
    Students and caregivers must provide the unique `invite_code` generated
    when their teacher created their student profile.
    """
    clean_username = payload.username.strip()
    existing = db.query(User).filter(User.username == clean_username).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username is already taken.",
        )

    linked_student_id = None
    if payload.role in ("student", "caregiver"):
        code = (payload.invite_code or "").strip().upper()
        if not code:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Invite code is required for student and caregiver registration.",
            )
        student = db.query(Student).filter(Student.invite_code == code).first()
        if not student:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Invite code '{code}' is invalid. Ask your teacher for your student invite code.",
            )

        # Standard EdTech safeguard: max 1 student account & max 2 caregiver accounts per student
        if payload.role == "student":
            claimed = (
                db.query(User)
                .filter(User.linked_student_id == student.id, User.role == "student")
                .first()
            )
            if claimed:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A student account is already registered for this invite code. Please sign in instead.",
                )
        else:
            caregiver_count = (
                db.query(User)
                .filter(User.linked_student_id == student.id, User.role == "caregiver")
                .count()
            )
            if caregiver_count >= 2:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Maximum caregiver accounts (2) already linked to this student.",
                )

        linked_student_id = student.id

    user = User(
        username=clean_username,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        linked_student_id=linked_student_id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@app.get("/auth/me", response_model=UserOut, tags=["Auth"])
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


# --- Student Endpoints (Multi-Tenant Scoped) ---
@app.get("/students", response_model=List[StudentOut], tags=["Students"])
def list_students(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Teachers see only their own students; students & caregivers see only their linked record."""
    if current_user.role == "teacher":
        return (
            db.query(Student)
            .filter(Student.teacher_id == current_user.id)
            .order_by(Student.id)
            .all()
        )
    if current_user.linked_student_id is None:
        return []
    return db.query(Student).filter(Student.id == current_user.linked_student_id).all()


@app.post(
    "/students",
    response_model=StudentOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Students"],
)
def create_student(
    payload: StudentCreate,
    current_user: User = Depends(require_roles(["teacher"])),
    db: Session = Depends(get_db),
):
    clean_code = payload.student_code.strip().upper()
    existing = (
        db.query(Student)
        .filter(Student.teacher_id == current_user.id, Student.student_code == clean_code)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"You already have a student with code '{clean_code}'.",
        )

    # Generate a unique non-guessable invite code for student/parent self-registration
    invite = generate_invite_code()
    while db.query(Student).filter(Student.invite_code == invite).first():
        invite = generate_invite_code()

    student = Student(
        teacher_id=current_user.id,
        student_code=clean_code,
        invite_code=invite,
        class_name=payload.class_name.strip(),
        age=payload.age,
        grade=payload.grade,
        language_background=payload.language_background.strip(),
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


@app.get("/students/{student_id}", response_model=StudentDetailOut, tags=["Students"])
def get_student_detail(
    student_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_authorized_student(db, current_user, student_id)


# --- Assessment Endpoints (Teacher-only formal score entry) ---
@app.post(
    "/students/{student_id}/assessments",
    response_model=AssessmentOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Assessments"],
)
def add_assessment(
    student_id: int,
    payload: AssessmentCreate,
    current_user: User = Depends(require_roles(["teacher"])),
    db: Session = Depends(get_db),
):
    student = get_authorized_student(db, current_user, student_id)

    previous = (
        db.query(Assessment)
        .filter(Assessment.student_id == student_id)
        .order_by(Assessment.period.desc())
        .first()
    )
    next_period = (previous.period + 1) if previous else 1

    assessment = Assessment(
        student_id=student_id,
        period=next_period,
        **payload.model_dump(),
    )
    db.add(assessment)
    db.flush()

    if previous is not None:
        deltas = {
            field: round(getattr(payload, field) - getattr(previous, field), 2)
            for field in INDICATOR_FIELDS
        }
        db.add(
            ProgressRecord(
                student_id=student_id,
                recorded_date=payload.assessment_date,
                score_deltas=deltas,
                summary=f"Period {next_period} assessment update",
            )
        )

    db.refresh(student)
    latest_run = (
        db.query(ClusterRun)
        .filter(ClusterRun.teacher_id == student.teacher_id)
        .order_by(ClusterRun.id.desc())
        .first()
    )
    if latest_run and latest_run.centroids:
        ml_student = _serialize_student_for_ml(student)
        student.cluster_label = assign_nearest_cluster(
            ml_student, latest_run.centroids, latest_run.cluster_names
        )

    db.commit()
    db.refresh(assessment)
    return assessment


@app.get(
    "/students/{student_id}/assessments",
    response_model=List[AssessmentOut],
    tags=["Assessments"],
)
def list_assessments(
    student_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_student(db, current_user, student_id)
    return (
        db.query(Assessment)
        .filter(Assessment.student_id == student_id)
        .order_by(Assessment.period)
        .all()
    )


# --- Observation Endpoints (Teacher-only) ---
@app.post(
    "/students/{student_id}/observations",
    response_model=ObservationOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Observations"],
)
def add_observation(
    student_id: int,
    payload: ObservationCreate,
    current_user: User = Depends(require_roles(["teacher"])),
    db: Session = Depends(get_db),
):
    get_authorized_student(db, current_user, student_id)
    obs = Observation(
        student_id=student_id,
        teacher_id=current_user.id,
        **payload.model_dump(),
    )
    db.add(obs)
    db.commit()
    db.refresh(obs)
    return obs


# --- Activity & Progress Endpoints ---
@app.post(
    "/students/{student_id}/activities",
    response_model=ActivityLogOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Activities"],
)
def log_activity(
    student_id: int,
    payload: ActivityLogCreate,
    current_user: User = Depends(require_roles(["teacher", "student"])),
    db: Session = Depends(get_db),
):
    get_authorized_student(db, current_user, student_id)
    feedback = payload.teacher_feedback if current_user.role == "teacher" else "pending"
    log = ActivityLog(
        student_id=student_id,
        activity_name=payload.activity_name,
        sessions_completed=payload.sessions_completed,
        teacher_feedback=feedback,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


@app.get(
    "/students/{student_id}/progress",
    response_model=List[ProgressRecordOut],
    tags=["Progress"],
)
def get_progress(
    student_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_student(db, current_user, student_id)
    return (
        db.query(ProgressRecord)
        .filter(ProgressRecord.student_id == student_id)
        .order_by(ProgressRecord.recorded_date)
        .all()
    )


def _serialize_student_for_ml(student: Student) -> dict:
    """Convert ORM Student with relations into the dict expected by ml_engine."""
    latest_scores = None
    avg_gain = 2.0
    if student.assessments:
        last_a = student.assessments[-1]
        latest_scores = {f: getattr(last_a, f) for f in INDICATOR_FIELDS}
        if len(student.assessments) >= 2:
            prev_a = student.assessments[-2]
            avg_gain = sum(
                getattr(last_a, f) - getattr(prev_a, f) for f in INDICATOR_FIELDS
            ) / len(INDICATOR_FIELDS)

    latest_obs = None
    if student.observations:
        obs = student.observations[0]
        latest_obs = {
            "attention_level": obs.attention_level,
            "classroom_participation": obs.classroom_participation,
            "task_completion": obs.task_completion,
            "engagement": obs.engagement,
            "flags": obs.flags or [],
        }

    return {
        "id": student.id,
        "student_code": student.student_code,
        "age": student.age,
        "grade": student.grade,
        "language_background": student.language_background,
        "cluster_label": student.cluster_label,
        "latest_scores": latest_scores,
        "avg_score_gain": avg_gain,
        "latest_observation": latest_obs,
        "activity_logs": [
            {
                "activity_name": a.activity_name,
                "sessions_completed": a.sessions_completed,
                "teacher_feedback": a.teacher_feedback,
            }
            for a in student.activity_logs
        ],
    }


# --- ML Clustering & Recommendation Endpoints (Scoped per Teacher) ---
@app.post("/ml/run-clustering", response_model=ClusterEvaluationOut, tags=["ML & Recommendations"])
def trigger_clustering(
    current_user: User = Depends(require_roles(["teacher"])),
    db: Session = Depends(get_db),
):
    """Run Hybrid K-Means vs. Traditional K-Means + per-cluster Top-k HUPM for this teacher's students."""
    students = (
        db.query(Student)
        .filter(Student.teacher_id == current_user.id)
        .order_by(Student.id)
        .all()
    )
    ml_inputs = [_serialize_student_for_ml(s) for s in students]
    result = run_clustering_and_hupm(ml_inputs)

    for s in students:
        s.cluster_label = result["assignments"].get(s.id)

    run = ClusterRun(
        teacher_id=current_user.id,
        mode=result["mode"],
        n_students=result["n_students"],
        best_k=result["best_k"],
        cluster_names=result["cluster_names"],
        centroids=result["centroids"],
        hybrid_metrics=result["hybrid_metrics"],
        traditional_metrics=result["traditional_metrics"],
        cluster_hupm=result["cluster_hupm"],
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


@app.get("/ml/evaluation", response_model=ClusterEvaluationOut, tags=["ML & Recommendations"])
def get_latest_evaluation(
    current_user: User = Depends(require_roles(["teacher"])),
    db: Session = Depends(get_db),
):
    """Return the latest Hybrid K-Means vs. Traditional K-Means benchmark for this teacher."""
    run = (
        db.query(ClusterRun)
        .filter(ClusterRun.teacher_id == current_user.id)
        .order_by(ClusterRun.id.desc())
        .first()
    )
    if not run:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No clustering run found yet. Trigger POST /ml/run-clustering first.",
        )
    return run


@app.get(
    "/students/{student_id}/recommendations",
    response_model=List[RecommendationOut],
    tags=["ML & Recommendations"],
)
def get_recommendations(
    student_id: int,
    current_user: User = Depends(require_roles(["teacher", "student"])),
    db: Session = Depends(get_db),
):
    """Return 2-tier personalized recommendations with 1-line explainability reasons."""
    student = get_authorized_student(db, current_user, student_id)
    ml_student = _serialize_student_for_ml(student)

    latest_run = (
        db.query(ClusterRun)
        .filter(ClusterRun.teacher_id == student.teacher_id)
        .order_by(ClusterRun.id.desc())
        .first()
    )
    if latest_run and not student.cluster_label and latest_run.centroids:
        student.cluster_label = assign_nearest_cluster(
            ml_student, latest_run.centroids, latest_run.cluster_names
        )
        ml_student["cluster_label"] = student.cluster_label
        db.commit()

    cluster_patterns = []
    if latest_run and student.cluster_label:
        cluster_patterns = latest_run.cluster_hupm.get(student.cluster_label, [])

    return recommend_for_student(ml_student, cluster_patterns)


@app.post(
    "/students/{student_id}/recommendations/feedback",
    response_model=ActivityLogOut,
    status_code=status.HTTP_201_CREATED,
    tags=["ML & Recommendations"],
)
def submit_recommendation_feedback(
    student_id: int,
    payload: RecommendationFeedbackCreate,
    current_user: User = Depends(require_roles(["teacher"])),
    db: Session = Depends(get_db),
):
    """Teacher accepts, modifies, or rejects a recommended activity (feedback loop)."""
    get_authorized_student(db, current_user, student_id)
    target_activity = (
        payload.replacement_activity
        if payload.decision == "modified" and payload.replacement_activity
        else payload.activity_name
    )
    log = ActivityLog(
        student_id=student_id,
        activity_name=target_activity,
        sessions_completed=payload.sessions_completed,
        teacher_feedback=payload.decision,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log
