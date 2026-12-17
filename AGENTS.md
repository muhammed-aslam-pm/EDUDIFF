# AGENTS.md — EDUDIFF Project Context

## 1. Project Overview
- **Name:** EDUDIFF — Intelligent Personalized Education for Students with Learning Disability (Dyslexia Support System).
- **Type:** B.Tech CSE Capstone Project (APJ Abdul Kalam Technological University, LBSITW, Thiruvananthapuram).
- **Goal:** A **non-diagnostic** web-based decision-support system for teachers. It profiles students with dyslexia, groups similar learners using **Hybrid K-Means Clustering**, discovers high-value learning/behavioural patterns using **High Utility Pattern Mining (HUPM)**, maps clusters + individual profiles to personalized interventions (phonics, reading, fluency, multisensory resources, Text-to-Speech), and refines recommendations via a teacher feedback loop.
- **Reference Document:** `PR REPORT.pdf` (proposal/design specification).

---

## 2. Tech Stack & Zero-Budget Hosting
Everything must run locally for free and deploy on **100% free cloud tiers** (no paid APIs, no GPUs, no LLMs):
- **Frontend:** React + TypeScript + Vite + Tailwind CSS, Recharts (for progress & evaluation charts), **Web Speech API** (`window.speechSynthesis`) for free browser-based Text-to-Speech.
  - *Free Hosting:* Vercel or Netlify.
- **Backend:** Python + **FastAPI** + Pydantic (REST API, validation, auto-generated `/docs`).
  - *Free Hosting:* Render (free web service tier).
- **ML / Data Mining:** `pandas`, `numpy`, `scikit-learn` (no external AI APIs).
- **Database:** **SQLite** (`backend/edudiff.db`) for local development via SQLAlchemy; **Neon** or **Supabase** (free PostgreSQL) for cloud deployment.
- **Auth / RBAC:** JWT-based auth with 3 roles: `teacher`, `student`, `caregiver`.

---

## 3. Resolved Architectural Decisions
These decisions resolve ambiguities in `PR REPORT.pdf`:
1. **Pipeline Order (HUPM + Clustering):**
   - Run **Hybrid K-Means** first to group students with similar profiles.
   - Run **Top-k HUPM** *within each cluster* on historical activity + structured behavioural logs to identify which interventions yield the highest utility for that group.
2. **Teacher Observations:**
   - Split into **structured inputs** (1–5 Likert scales / checkboxes for attention, participation, task completion, fatigue, audio-support need) that feed into ML, plus **optional free-text notes** displayed on the dashboard only.
3. **HUPM Formulation:**
   - *Transaction:* One student's assessment/learning period.
   - *Items:* Assigned activities + structured behavioural tags.
   - *Internal Utility (q):* Sessions completed / frequency.
   - *External Utility (u):* Normalized score gain ($\Delta$ score) + teacher feedback weight (`accepted=1.0`, `modified=0.6`, `rejected=0.1`).
   - Use **Top-k HUPM** (top 5–10 patterns per cluster) to handle small datasets gracefully.
4. **Hybrid K-Means vs. Traditional K-Means:**
   - Weighted distance on normalized numerical dyslexia indicators + structured behavioural scores (higher weights on phonological awareness, decoding, fluency, rapid naming, spelling; lower weight on age/grade).
   - Keep `language_background` as dashboard metadata/filter rather than one-hot encoding it into Euclidean distance.
   - Benchmark against standard unweighted K-Means using the same preprocessed data, candidate $k$ range, and fixed random seed via **Silhouette**, **Davies–Bouldin**, and **Calinski–Harabasz** scores.
5. **Cold-Start & Cluster Stability:**
   - If total students $< 15$, fall back to **rule-based threshold matching** (Table 4.6).
   - Adding/updating one student assigns them to the **nearest existing centroid**; full re-clustering runs only on explicit teacher/admin trigger (`POST /run-clustering`).
6. **Role Permissions (RBAC):**
   - Only `teacher` enters/updates formal dyslexia indicator scores and observations.
   - `student` views assigned activities, uses Text-to-Speech, and completes in-app practice quizzes (auto-logged).
   - `caregiver` has read-only access to their own child's progress reports.
7. **Two-Tier Personalization + Explainability:**
   - Tier 1: Cluster-level top interventions (from HUPM).
   - Tier 2: Re-rank by the individual student's lowest-scoring indicator(s) and display a 1-line human-readable reason (e.g., *"Prioritized because Spelling = 0.31"*).

---

## 4. Folder Structure
```text
sigha/
├── AGENTS.md                 # Project context & architectural decisions (this file)
├── PR REPORT.pdf             # Original B.Tech project proposal report
├── .gitignore
├── render.yaml               # Render free-tier Blueprint for FastAPI backend
├── backend/
│   ├── .env.example          # Environment variable template for Render + Neon/Supabase
│   ├── requirements.txt      # Python dependencies (incl. psycopg2-binary)
│   ├── seed_data.py          # Generates mock students, assessments, observations & activity logs
│   ├── test_phase1.py        # End-to-end verification for Phase 1 API & RBAC + ML endpoints
│   ├── test_phase2.py        # Standalone verification for Phase 2 ML engine
│   ├── data/                 # Generated mock datasets (JSON)
│   └── app/                  # FastAPI + SQLAlchemy backend
│       ├── __init__.py
│       ├── database.py       # SQLite (local) / PostgreSQL (cloud) connection
│       ├── models.py         # ORM tables (User, Student, Assessment, Observation, ActivityLog, ProgressRecord, ClusterRun)
│       ├── schemas.py        # Pydantic validation schemas
│       ├── auth.py           # JWT auth + RBAC (teacher, student, caregiver)
│       ├── db_seed.py        # Auto-seeds demo users & mock students on startup
│       ├── ml_engine.py      # Preprocessing, Hybrid K-Means, Top-k HUPM, 2-tier recommendations
│       └── main.py           # FastAPI routes (CRUD + ML + recommendations)
└── frontend/                 # React + TS + Vite + Tailwind app
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.js
    └── src/
        ├── types.ts          # TypeScript interfaces matching FastAPI schemas
        ├── api.ts            # Typed REST API client
        ├── App.tsx           # Auth session & role routing
        └── components/
            ├── LoginView.tsx         # Login + quick demo role buttons
            ├── TeacherDashboard.tsx  # Student list, Recharts progress, recommendations, forms
            ├── EvaluationView.tsx    # Hybrid vs Traditional K-Means & Top-k HUPM view
            ├── StudentView.tsx       # Student activities, Web Speech API TTS & interactive practice
            └── CaregiverView.tsx     # Read-only child progress report & printable summary
```

---

## 5. Phase-by-Phase Roadmap & Status
- [x] **Phase 0: Workspace & Mock Data** — `AGENTS.md`, `backend/requirements.txt`, `backend/seed_data.py`, and mock dataset (`backend/data/mock_students.json`).
- [x] **Phase 1: Backend API & Database** — FastAPI + SQLAlchemy (SQLite) models, JWT RBAC (`teacher`, `student`, `caregiver`), CRUD for students, assessments, observations, activities, and auto-computed progress deltas (`test_phase1.py` passing).
- [x] **Phase 2: ML Brain (`ml_engine.py`)** — Preprocessing, Hybrid K-Means vs. Traditional K-Means benchmark, Top-k HUPM, 2-tier recommendation engine, cold-start fallback, and FastAPI ML/feedback endpoints (`test_phase2.py` & `test_phase1.py` passing).
- [x] **Phase 3: Teacher Dashboard (Frontend)** — React + TypeScript + Tailwind + Recharts UI connected to FastAPI, including Accept/Modify/Reject feedback and Clustering Evaluation view (`npm run build` passing).
- [x] **Phase 4: Student & Caregiver Views + TTS** — Student activity/quiz view with Web Speech API Text-to-Speech; Caregiver read-only child progress report (`npm run build` passing).
- [x] **Phase 5: Free Deployment & Verification** — Neon/Supabase (PostgreSQL) + Render (FastAPI) + Vercel (React) configs (`render.yaml`, `vercel.json`, `.env.example`), plus verification of test cases T1–T6 (`test_phase1.py`, `test_phase2.py`, `npm run build` passing).

---

## 6. Working Rules for Agents
- Keep code modular, beginner-friendly, and well-commented.
- Never introduce paid APIs, heavy deep learning frameworks, or complex infrastructure.
- Verify each phase independently before moving to the next.
- Update the checklist in Section 5 of this file whenever a phase is completed.
