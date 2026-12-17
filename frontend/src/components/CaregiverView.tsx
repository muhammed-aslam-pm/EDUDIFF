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
import { FileText, Printer, TrendingUp } from 'lucide-react';
import { api } from '../api';
import { StudentDetail, User } from '../types';

interface CaregiverViewProps {
  token: string;
  user: User;
}

export const CaregiverView: React.FC<CaregiverViewProps> = ({ token, user }) => {
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const studentId = user.linked_student_id;

  useEffect(() => {
    if (!studentId) return;
    api
      .getStudentDetail(token, studentId)
      .then(setDetail)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load child progress report')
      );
  }, [studentId, token]);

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

  const latestProgress = detail?.progress_records[detail.progress_records.length - 1];

  if (!studentId) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-600">
        No child record is linked to this caregiver account.
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
        {error}
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Loading your child&apos;s learning support report...
      </div>
    );
  }

  const activeSupport = detail.activity_logs.filter(
    (a) => a.teacher_feedback === 'accepted' || a.teacher_feedback === 'modified'
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <h1 className="text-xl font-bold text-slate-900">
              Caregiver Progress Report — {detail.student_code}
            </h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Read-only summary • Age {detail.age} • Grade {detail.grade} • Language:{' '}
            {detail.language_background}
          </p>
        </div>
        <button
          onClick={() => window.print()}
          className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5"
        >
          <Printer className="w-4 h-4" /> Print / Save PDF
        </button>
      </div>

      {/* Latest Score Deltas */}
      {latestProgress && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            Latest Period Score Changes ({latestProgress.recorded_date})
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {Object.entries(latestProgress.score_deltas).map(([key, delta]) => (
              <div key={key} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] font-medium text-slate-500 capitalize">
                  {key.replace(/_/g, ' ')}
                </p>
                <p
                  className={`text-lg font-bold mt-1 ${
                    delta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {delta >= 0 ? `+${delta}` : delta}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Progress Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-sm font-semibold text-slate-800 mb-3">
          Learning Indicator Trends
        </h2>
        {chartData.length > 0 ? (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="Phonological" stroke="#4f46e5" strokeWidth={2} />
                <Line type="monotone" dataKey="RapidNaming" stroke="#0ea5e9" strokeWidth={2} />
                <Line type="monotone" dataKey="Decoding" stroke="#10b981" strokeWidth={2} />
                <Line type="monotone" dataKey="Fluency" stroke="#f59e0b" strokeWidth={2} />
                <Line type="monotone" dataKey="Spelling" stroke="#ef4444" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No assessment records yet.</p>
        )}
      </div>

      {/* Active Support Plan & Teacher Notes */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-3">
            Approved Support Activities
          </h2>
          {activeSupport.length > 0 ? (
            <ul className="space-y-2">
              {activeSupport.map((act) => (
                <li
                  key={act.id}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-slate-800">
                    {act.activity_name.replace(/_/g, ' ')}
                  </span>
                  <span className="text-slate-500">
                    {act.sessions_completed} sessions
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No approved activities logged yet.</p>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-3">
            Teacher Notes
          </h2>
          {detail.observations.length > 0 ? (
            <ul className="space-y-2">
              {detail.observations.slice(0, 4).map((obs) => (
                <li
                  key={obs.id}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                >
                  <p>{obs.note || 'Structured classroom observation recorded.'}</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {new Date(obs.created_at).toLocaleDateString()}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No teacher notes recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};
