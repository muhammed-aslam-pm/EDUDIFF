import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Edit3,
  History,
  Layers,
  Plus,
  Search,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { ClusterEvaluation, Recommendation, Student, StudentDetail } from '../types';
import { EvaluationView } from './EvaluationView';

interface TeacherDashboardProps {
  token: string;
}

const INDICATOR_LABELS: Record<string, string> = {
  phonological_awareness: 'Phonological',
  rapid_naming_speed: 'Rapid Naming',
  decoding_accuracy: 'Decoding',
  reading_fluency: 'Fluency',
  spelling_performance: 'Spelling',
};

const OBSERVATION_FLAGS = [
  'needs_audio_support',
  'sound_blending_difficulty',
  'skips_lines',
  'slow_reading_pace',
  'word_retrieval_hesitation',
  'visual_fatigue',
  'letter_reversal',
];

function scoreBadgeStyle(score: number): string {
  if (score >= 70) return 'bg-emerald-50 border-emerald-200 text-emerald-700';
  if (score >= 50) return 'bg-amber-50 border-amber-200 text-amber-700';
  return 'bg-rose-50 border-rose-200 text-rose-700';
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({ token }) => {
  const [activeTab, setActiveTab] = useState<'students' | 'evaluation'>('students');
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [evaluation, setEvaluation] = useState<ClusterEvaluation | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [clusterFilter, setClusterFilter] = useState('ALL');
  const [runningCluster, setRunningCluster] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add Student form state
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newClassName, setNewClassName] = useState('Grade 4 - Section A');
  const [newAge, setNewAge] = useState(9);
  const [newGrade, setNewGrade] = useState(4);
  const [newLang, setNewLang] = useState('English');

  // Add Assessment form state
  const [assessScores, setAssessScores] = useState({
    phonological_awareness: 50,
    rapid_naming_speed: 50,
    decoding_accuracy: 50,
    reading_fluency: 50,
    spelling_performance: 50,
  });

  // Add Observation form state
  const [obsForm, setObsForm] = useState({
    attention_level: 3,
    classroom_participation: 3,
    task_completion: 3,
    engagement: 3,
    flags: [] as string[],
    note: '',
  });

  // Modify feedback inline input
  const [modifyingAct, setModifyingAct] = useState<string | null>(null);
  const [replacementAct, setReplacementAct] = useState('');

  const loadStudents = async () => {
    try {
      const list = await api.listStudents(token);
      setStudents(list);
      if (list.length > 0 && selectedId === null) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load students');
    }
  };

  const loadEvaluation = async () => {
    try {
      const ev = await api.getEvaluation(token);
      setEvaluation(ev);
    } catch {
      // No clustering run yet
    }
  };

  const loadStudentWorkspace = async (id: number) => {
    try {
      const [det, recs] = await Promise.all([
        api.getStudentDetail(token, id),
        api.getRecommendations(token, id),
      ]);
      setDetail(det);
      setRecommendations(recs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student details');
    }
  };

  useEffect(() => {
    loadStudents();
    loadEvaluation();
  }, [token]);

  useEffect(() => {
    if (selectedId !== null) {
      loadStudentWorkspace(selectedId);
    }
  }, [selectedId, token]);

  const classNames = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.class_name) set.add(s.class_name);
    });
    return Array.from(set).sort();
  }, [students]);

  const clusters = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.cluster_label) set.add(s.cluster_label);
    });
    return Array.from(set).sort();
  }, [students]);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const matchesSearch =
        s.student_code.toLowerCase().includes(search.toLowerCase()) ||
        s.class_name.toLowerCase().includes(search.toLowerCase()) ||
        s.language_background.toLowerCase().includes(search.toLowerCase());
      const matchesClass =
        classFilter === 'ALL' || s.class_name === classFilter;
      const matchesCluster =
        clusterFilter === 'ALL' || s.cluster_label === clusterFilter;
      return matchesSearch && matchesClass && matchesCluster;
    });
  }, [students, search, classFilter, clusterFilter]);

  const handleRunClustering = async () => {
    setRunningCluster(true);
    setError(null);
    try {
      const res = await api.runClustering(token);
      setEvaluation(res);
      await loadStudents();
      if (selectedId !== null) {
        await loadStudentWorkspace(selectedId);
      }
      setBanner(
        `Clustering complete (${res.mode}): ${res.best_k} clusters, Hybrid Silhouette = ${res.hybrid_metrics.silhouette}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clustering failed');
    } finally {
      setRunningCluster(false);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await api.createStudent(token, {
        student_code: newCode.trim().toUpperCase(),
        class_name: newClassName.trim() || 'Class A',
        age: newAge,
        grade: newGrade,
        language_background: newLang,
      });
      setShowAddStudent(false);
      setNewCode('');
      await loadStudents();
      setSelectedId(created.id);
      setBanner(`Added student ${created.student_code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add student');
    }
  };

  const handleAddAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedId === null) return;
    setError(null);
    try {
      await api.addAssessment(token, selectedId, {
        assessment_date: new Date().toISOString().slice(0, 10),
        ...assessScores,
      });
      await Promise.all([loadStudents(), loadStudentWorkspace(selectedId)]);
      setBanner('Assessment saved, progress deltas updated, and cluster assignment refreshed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save assessment');
    }
  };

  const handleAddObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedId === null) return;
    setError(null);
    try {
      await api.addObservation(token, selectedId, {
        ...obsForm,
        note: obsForm.note.trim() || undefined,
      });
      setObsForm({ ...obsForm, flags: [], note: '' });
      await loadStudentWorkspace(selectedId);
      setBanner('Observation recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save observation');
    }
  };

  const handleFeedback = async (
    activityName: string,
    decision: 'accepted' | 'modified' | 'rejected',
    replacement?: string
  ) => {
    if (selectedId === null) return;
    setError(null);
    try {
      await api.submitFeedback(token, selectedId, {
        activity_name: activityName,
        decision,
        replacement_activity: replacement,
        sessions_completed: 1,
      });
      setModifyingAct(null);
      setReplacementAct('');
      await loadStudentWorkspace(selectedId);
      setBanner(`Recorded "${decision}" feedback for ${activityName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Feedback failed');
    }
  };

  const chartData = useMemo(() => {
    if (!detail) return [];
    return detail.assessments.map((a) => ({
      period: `Period ${a.period}`,
      Phonological: a.phonological_awareness,
      RapidNaming: a.rapid_naming_speed,
      Decoding: a.decoding_accuracy,
      Fluency: a.reading_fluency,
      Spelling: a.spelling_performance,
    }));
  }, [detail]);

  const latestAssessment =
    detail && detail.assessments.length > 0
      ? detail.assessments[detail.assessments.length - 1]
      : null;

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-indigo-500" /> Total Students
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{students.length}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-violet-500" /> Active Clusters
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {evaluation ? evaluation.best_k : clusters.length || '—'}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Hybrid Silhouette</p>
          <p className="text-2xl font-bold text-indigo-600 mt-1">
            {evaluation ? evaluation.hybrid_metrics.silhouette : '—'}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Pipeline Mode</p>
          <p className="text-sm font-semibold text-slate-800 mt-2">
            {evaluation
              ? evaluation.mode === 'hybrid_kmeans'
                ? 'Hybrid K-Means + HUPM'
                : 'Cold-Start Rules'
              : 'Ready to Cluster'}
          </p>
        </div>
      </div>

      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('students')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition ${
              activeTab === 'students'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="w-4 h-4" /> Students &amp; Support Plans
          </button>
          <button
            onClick={() => setActiveTab('evaluation')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition ${
              activeTab === 'evaluation'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <BarChart3 className="w-4 h-4" /> ML Evaluation
          </button>
        </div>

        <button
          onClick={handleRunClustering}
          disabled={runningCluster}
          className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-2 shadow-sm transition"
        >
          <Sparkles className="w-4 h-4" />
          {runningCluster ? 'Running ML Pipeline...' : 'Run Hybrid Clustering & HUPM'}
        </button>
      </div>

      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex justify-between items-center">
          <span>{banner}</span>
          <button onClick={() => setBanner(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex justify-between items-center">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'evaluation' ? (
        <EvaluationView
          evaluation={evaluation}
          onRunClustering={handleRunClustering}
          running={runningCluster}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Sidebar: Student List */}
          <div className="lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-slate-800 text-sm">
                Students ({filteredStudents.length})
              </h2>
              <button
                onClick={() => setShowAddStudent((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold flex items-center gap-1 transition"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {showAddStudent && (
              <form
                onSubmit={handleAddStudent}
                className="mb-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
              >
                <p className="text-xs font-bold text-slate-800">Add New Student</p>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Student Code (Anonymized ID)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. STU-046"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    required
                    minLength={3}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Age (5–20 yrs)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={20}
                      value={newAge}
                      onChange={(e) => setNewAge(Number(e.target.value))}
                      required
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Grade (1–12)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={newGrade}
                      onChange={(e) => setNewGrade(Number(e.target.value))}
                      required
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Class / Section
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Grade 4 - Section A"
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    required
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Language Background
                  </label>
                  <input
                    type="text"
                    value={newLang}
                    onChange={(e) => setNewLang(e.target.value)}
                    placeholder="e.g. Malayalam-English"
                    required
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    className="flex-1 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    Save Student
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddStudent(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 text-xs font-medium"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="relative mb-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, class, or language..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {classNames.length > 1 && (
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="mb-2 px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50"
              >
                <option value="ALL">All Classes ({students.length})</option>
                {classNames.map((cn) => (
                  <option key={cn} value={cn}>
                    {cn}
                  </option>
                ))}
              </select>
            )}

            {clusters.length > 0 && (
              <select
                value={clusterFilter}
                onChange={(e) => setClusterFilter(e.target.value)}
                className="mb-3 px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50"
              >
                <option value="ALL">All Clusters</option>
                {clusters.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}

            <div className="overflow-y-auto space-y-1.5 flex-1 pr-1">
              {filteredStudents.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className={`w-full text-left p-3 rounded-xl border transition ${
                    selectedId === s.id
                      ? 'bg-indigo-50/90 border-indigo-300 shadow-sm'
                      : 'bg-white border-slate-200/80 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-slate-900">
                      {s.student_code}
                    </span>
                    <span className="text-xs text-slate-500">
                      Age {s.age} • Gr {s.grade}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {s.class_name} • {s.language_background}
                  </p>
                  {s.cluster_label && (
                    <span className="inline-block mt-1.5 px-2 py-0.5 text-[11px] font-medium rounded-full bg-indigo-100 text-indigo-700">
                      {s.cluster_label}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Main Student Workspace */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-5">
            {detail ? (
              <>
                {/* Profile Header + Snapshot Score Pills */}
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-xl font-bold text-slate-900">
                          {detail.student_code}
                        </h2>
                        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {detail.cluster_label || 'Not clustered yet'}
                        </span>
                      </div>
                      <p className="text-sm text-slate-500 mt-1">
                        {detail.class_name} • Age {detail.age} • Grade {detail.grade} • Language:{' '}
                        {detail.language_background}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(detail.invite_code);
                          setBanner(`Copied invite code ${detail.invite_code} for ${detail.student_code}`);
                        }}
                        title="Share this invite code with the student or parent to register"
                        className="text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-3 py-2 rounded-xl border border-indigo-200 font-medium transition"
                      >
                        Invite Code: <strong className="font-mono">{detail.invite_code}</strong> (Copy)
                      </button>
                      <div className="text-xs text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/70">
                        Assessments: <strong>{detail.assessments.length}</strong> • Observations:{' '}
                        <strong>{detail.observations.length}</strong>
                      </div>
                    </div>
                  </div>

                  {latestAssessment && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
                      {Object.entries(INDICATOR_LABELS).map(([key, label]) => {
                        const val = Number(
                          latestAssessment[key as keyof typeof latestAssessment]
                        );
                        return (
                          <div
                            key={key}
                            className={`px-3 py-2 rounded-xl border ${scoreBadgeStyle(val)}`}
                          >
                            <p className="text-[11px] font-medium opacity-80">{label}</p>
                            <p className="text-lg font-bold">{val.toFixed(1)}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Progress Chart */}
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-indigo-600" />
                    Dyslexia Indicator Progress Over Time
                  </h3>
                  {chartData.length > 0 ? (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="Phonological" stroke="#4f46e5" strokeWidth={2.5} />
                          <Line type="monotone" dataKey="RapidNaming" stroke="#0ea5e9" strokeWidth={2.5} />
                          <Line type="monotone" dataKey="Decoding" stroke="#10b981" strokeWidth={2.5} />
                          <Line type="monotone" dataKey="Fluency" stroke="#f59e0b" strokeWidth={2.5} />
                          <Line type="monotone" dataKey="Spelling" stroke="#ef4444" strokeWidth={2.5} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">No assessments recorded yet.</p>
                  )}
                </div>

                {/* Personalized Recommendations + Feedback Loop */}
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    Personalized Intervention Recommendations (Teacher Review)
                  </h3>
                  <div className="space-y-3">
                    {recommendations.map((rec) => (
                      <div
                        key={rec.activity_name}
                        className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1.5 max-w-2xl">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 text-sm">
                                {rec.title}
                              </span>
                              <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-white border border-slate-200 text-slate-600">
                                {rec.category}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">{rec.strategy}</p>
                            <p className="text-xs text-slate-500">
                              <strong>Multisensory:</strong> {rec.multisensory_resource} •{' '}
                              <strong>Assistive:</strong> {rec.assistive_tool}
                            </p>
                            <p className="text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-lg inline-block">
                              Why: {rec.reason}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => handleFeedback(rec.activity_name, 'accepted')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 transition"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Accept
                            </button>
                            <button
                              onClick={() => setModifyingAct(rec.activity_name)}
                              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1 transition"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Modify
                            </button>
                            <button
                              onClick={() => handleFeedback(rec.activity_name, 'rejected')}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1 transition"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </div>
                        </div>

                        {modifyingAct === rec.activity_name && (
                          <div className="mt-3 pt-3 border-t border-slate-200 flex gap-2">
                            <input
                              type="text"
                              value={replacementAct}
                              onChange={(e) => setReplacementAct(e.target.value)}
                              placeholder="Enter replacement activity name..."
                              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                            />
                            <button
                              onClick={() =>
                                handleFeedback(
                                  rec.activity_name,
                                  'modified',
                                  replacementAct || rec.activity_name
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                            >
                              Save Modification
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recent Observations & Activity History */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                    <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                      <History className="w-4 h-4 text-indigo-600" />
                      Recent Teacher Observations
                    </h3>
                    {detail.observations.length > 0 ? (
                      <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                        {detail.observations.slice(0, 5).map((obs) => (
                          <div
                            key={obs.id}
                            className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1.5"
                          >
                            <div className="flex flex-wrap gap-2 text-slate-600">
                              <span>Attn: <strong>{obs.attention_level}/5</strong></span>
                              <span>Part: <strong>{obs.classroom_participation}/5</strong></span>
                              <span>Task: <strong>{obs.task_completion}/5</strong></span>
                              <span>Eng: <strong>{obs.engagement}/5</strong></span>
                            </div>
                            {obs.flags.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {obs.flags.map((f) => (
                                  <span
                                    key={f}
                                    className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-medium"
                                  >
                                    {f.replace(/_/g, ' ')}
                                  </span>
                                ))}
                              </div>
                            )}
                            {obs.note && <p className="text-slate-700">{obs.note}</p>}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No observations recorded yet.</p>
                    )}
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                    <h3 className="text-sm font-bold text-slate-800 mb-3">
                      Activity &amp; Feedback Log
                    </h3>
                    {detail.activity_logs.length > 0 ? (
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {detail.activity_logs.slice(0, 6).map((act) => (
                          <div
                            key={act.id}
                            className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs"
                          >
                            <div>
                              <p className="font-semibold text-slate-800">
                                {act.activity_name.replace(/_/g, ' ')}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {act.sessions_completed} session(s)
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                                act.teacher_feedback === 'accepted'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : act.teacher_feedback === 'rejected'
                                  ? 'bg-rose-100 text-rose-700'
                                  : act.teacher_feedback === 'modified'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {act.teacher_feedback}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No activity logs yet.</p>
                    )}
                  </div>
                </div>

                {/* Add Assessment & Add Observation Forms */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <form
                    onSubmit={handleAddAssessment}
                    className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
                  >
                    <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-indigo-600" />
                      Record New Assessment (0–100)
                    </h3>
                    {Object.entries(INDICATOR_LABELS).map(([key, label]) => (
                      <div key={key} className="flex items-center justify-between gap-3">
                        <label className="text-xs font-medium text-slate-700">
                          {label}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={assessScores[key as keyof typeof assessScores]}
                          onChange={(e) =>
                            setAssessScores({
                              ...assessScores,
                              [key]: Number(e.target.value),
                            })
                          }
                          className="w-24 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300"
                        />
                      </div>
                    ))}
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition"
                    >
                      Save Assessment &amp; Update Progress
                    </button>
                  </form>

                  <form
                    onSubmit={handleAddObservation}
                    className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
                  >
                    <h3 className="text-sm font-bold text-slate-800">
                      Record Teacher Observation (1–5 Scale)
                    </h3>
                    {[
                      ['attention_level', 'Attention Level'],
                      ['classroom_participation', 'Classroom Participation'],
                      ['task_completion', 'Task Completion'],
                      ['engagement', 'Engagement'],
                    ].map(([key, label]) => (
                      <div key={key} className="flex items-center justify-between gap-3">
                        <label className="text-xs font-medium text-slate-700">
                          {label}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={obsForm[key as keyof typeof obsForm] as number}
                          onChange={(e) =>
                            setObsForm({ ...obsForm, [key]: Number(e.target.value) })
                          }
                          className="w-20 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300"
                        />
                      </div>
                    ))}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {OBSERVATION_FLAGS.map((flag) => {
                        const active = obsForm.flags.includes(flag);
                        return (
                          <button
                            type="button"
                            key={flag}
                            onClick={() =>
                              setObsForm({
                                ...obsForm,
                                flags: active
                                  ? obsForm.flags.filter((f) => f !== flag)
                                  : [...obsForm.flags, flag],
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                              active
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {flag.replace(/_/g, ' ')}
                          </button>
                        );
                      })}
                    </div>

                    <textarea
                      rows={2}
                      value={obsForm.note}
                      onChange={(e) => setObsForm({ ...obsForm, note: e.target.value })}
                      placeholder="Optional free-text note (dashboard display only)..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                    />
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition"
                    >
                      Save Observation
                    </button>
                  </form>
                </div>
              </>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-slate-500 text-sm">
                Select a student from the left list to view their profile and recommendations.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
