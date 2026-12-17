import {
  ActivityLog,
  Assessment,
  ClusterEvaluation,
  Observation,
  Recommendation,
  Student,
  StudentDetail,
  TokenResponse,
} from './types';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '');

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (typeof err.detail === 'string') {
        detail = err.detail;
      } else if (Array.isArray(err.detail)) {
        detail = err.detail.map((e: { msg: string }) => e.msg).join(', ');
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }

  return res.json() as Promise<T>;
}

export const api = {
  login: (username: string, password: string) =>
    request<TokenResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  register: (payload: {
    username: string;
    password: string;
    full_name: string;
    role: 'teacher' | 'student' | 'caregiver';
    invite_code?: string;
  }) =>
    request<TokenResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listStudents: (token: string) => request<Student[]>('/students', {}, token),

  createStudent: (
    token: string,
    payload: {
      student_code: string;
      class_name: string;
      age: number;
      grade: number;
      language_background: string;
    }
  ) =>
    request<Student>(
      '/students',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getStudentDetail: (token: string, studentId: number) =>
    request<StudentDetail>(`/students/${studentId}`, {}, token),

  addAssessment: (
    token: string,
    studentId: number,
    payload: {
      assessment_date: string;
      phonological_awareness: number;
      rapid_naming_speed: number;
      decoding_accuracy: number;
      reading_fluency: number;
      spelling_performance: number;
    }
  ) =>
    request<Assessment>(
      `/students/${studentId}/assessments`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  addObservation: (
    token: string,
    studentId: number,
    payload: {
      attention_level: number;
      classroom_participation: number;
      task_completion: number;
      engagement: number;
      flags: string[];
      note?: string;
    }
  ) =>
    request<Observation>(
      `/students/${studentId}/observations`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  runClustering: (token: string) =>
    request<ClusterEvaluation>('/ml/run-clustering', { method: 'POST' }, token),

  getEvaluation: (token: string) =>
    request<ClusterEvaluation>('/ml/evaluation', {}, token),

  getRecommendations: (token: string, studentId: number) =>
    request<Recommendation[]>(`/students/${studentId}/recommendations`, {}, token),

  submitFeedback: (
    token: string,
    studentId: number,
    payload: {
      activity_name: string;
      decision: 'accepted' | 'modified' | 'rejected';
      replacement_activity?: string;
      sessions_completed?: number;
    }
  ) =>
    request<ActivityLog>(
      `/students/${studentId}/recommendations/feedback`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  logActivity: (
    token: string,
    studentId: number,
    payload: {
      activity_name: string;
      sessions_completed: number;
    }
  ) =>
    request<ActivityLog>(
      `/students/${studentId}/activities`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
};
