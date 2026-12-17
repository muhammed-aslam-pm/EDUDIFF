export type UserRole = 'teacher' | 'student' | 'caregiver';

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  linked_student_id: number | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Student {
  id: number;
  teacher_id: number;
  student_code: string;
  invite_code: string;
  class_name: string;
  age: number;
  grade: number;
  language_background: string;
  cluster_label: string | null;
  created_at: string;
}

export interface Assessment {
  id: number;
  student_id: number;
  period: number;
  assessment_date: string;
  phonological_awareness: number;
  rapid_naming_speed: number;
  decoding_accuracy: number;
  reading_fluency: number;
  spelling_performance: number;
  created_at: string;
}

export interface Observation {
  id: number;
  student_id: number;
  teacher_id: number | null;
  attention_level: number;
  classroom_participation: number;
  task_completion: number;
  engagement: number;
  flags: string[];
  note: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: number;
  student_id: number;
  activity_name: string;
  sessions_completed: number;
  teacher_feedback: 'accepted' | 'modified' | 'rejected' | 'pending';
  created_at: string;
}

export interface ProgressRecord {
  id: number;
  student_id: number;
  recorded_date: string;
  score_deltas: Record<string, number>;
  summary: string | null;
}

export interface StudentDetail extends Student {
  assessments: Assessment[];
  observations: Observation[];
  activity_logs: ActivityLog[];
  progress_records: ProgressRecord[];
}

export interface Recommendation {
  activity_name: string;
  title: string;
  category: string;
  strategy: string;
  multisensory_resource: string;
  assistive_tool: string;
  target_indicator: string;
  indicator_score: number;
  cluster_utility: number;
  priority_score: number;
  reason: string;
}

export interface HupmPattern {
  items: string[];
  total_utility: number;
  support: number;
}

export interface ClusterEvaluation {
  id: number;
  run_date: string;
  mode: string;
  n_students: number;
  best_k: number;
  cluster_names: string[];
  hybrid_metrics: {
    silhouette: number;
    davies_bouldin: number;
    calinski_harabasz: number;
  };
  traditional_metrics: {
    silhouette: number;
    davies_bouldin: number;
    calinski_harabasz: number;
  };
  cluster_hupm: Record<string, HupmPattern[]>;
}
