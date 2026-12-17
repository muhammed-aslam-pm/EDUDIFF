import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Layers, Sparkles } from 'lucide-react';
import { ClusterEvaluation } from '../types';

interface EvaluationViewProps {
  evaluation: ClusterEvaluation | null;
  onRunClustering: () => void;
  running: boolean;
}

export const EvaluationView: React.FC<EvaluationViewProps> = ({
  evaluation,
  onRunClustering,
  running,
}) => {
  if (!evaluation) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
        <Sparkles className="w-10 h-10 text-indigo-500 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-900">
          No Clustering Evaluation Yet
        </h2>
        <p className="text-sm text-slate-600 mt-1 mb-5 max-w-md mx-auto">
          Run Hybrid K-Means + Top-k HUPM to group students and benchmark cluster quality against Traditional K-Means.
        </p>
        <button
          onClick={onRunClustering}
          disabled={running}
          className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition"
        >
          {running ? 'Running Pipeline...' : 'Run Hybrid Clustering & HUPM'}
        </button>
      </div>
    );
  }

  const chartData = [
    {
      metric: 'Silhouette (Higher = Better)',
      Hybrid: evaluation.hybrid_metrics.silhouette,
      Traditional: evaluation.traditional_metrics.silhouette,
    },
    {
      metric: 'Davies-Bouldin (Lower = Better)',
      Hybrid: evaluation.hybrid_metrics.davies_bouldin,
      Traditional: evaluation.traditional_metrics.davies_bouldin,
    },
    {
      metric: 'Calinski-Harabasz (Higher = Better)',
      Hybrid: evaluation.hybrid_metrics.calinski_harabasz,
      Traditional: evaluation.traditional_metrics.calinski_harabasz,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white rounded-xl border border-slate-200 p-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-5 h-5 text-indigo-600" />
            Hybrid K-Means vs. Traditional K-Means Evaluation
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Mode: <span className="font-semibold text-slate-700">{evaluation.mode}</span> •{' '}
            Students: <span className="font-semibold text-slate-700">{evaluation.n_students}</span> •{' '}
            Clusters (k): <span className="font-semibold text-slate-700">{evaluation.best_k}</span> •{' '}
            Last Run: {new Date(evaluation.run_date).toLocaleString()}
          </p>
        </div>
        <button
          onClick={onRunClustering}
          disabled={running}
          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition"
        >
          {running ? 'Recomputing...' : 'Recompute Clusters'}
        </button>
      </div>

      {/* Metrics Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-semibold uppercase text-slate-500">Silhouette Score</p>
          <p className="text-xs text-slate-400 mb-3">Higher is better (cohesion + separation)</p>
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-2xl font-bold text-indigo-600">
                {evaluation.hybrid_metrics.silhouette}
              </span>
              <span className="ml-1.5 text-xs font-medium text-indigo-700">Hybrid</span>
            </div>
            <div>
              <span className="text-lg font-semibold text-slate-600">
                {evaluation.traditional_metrics.silhouette}
              </span>
              <span className="ml-1 text-xs text-slate-500">Traditional</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-semibold uppercase text-slate-500">Davies–Bouldin Index</p>
          <p className="text-xs text-slate-400 mb-3">Lower is better (cluster separation)</p>
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-2xl font-bold text-indigo-600">
                {evaluation.hybrid_metrics.davies_bouldin}
              </span>
              <span className="ml-1.5 text-xs font-medium text-indigo-700">Hybrid</span>
            </div>
            <div>
              <span className="text-lg font-semibold text-slate-600">
                {evaluation.traditional_metrics.davies_bouldin}
              </span>
              <span className="ml-1 text-xs text-slate-500">Traditional</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-semibold uppercase text-slate-500">Calinski–Harabasz Index</p>
          <p className="text-xs text-slate-400 mb-3">Higher is better (compactness)</p>
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-2xl font-bold text-indigo-600">
                {evaluation.hybrid_metrics.calinski_harabasz}
              </span>
              <span className="ml-1.5 text-xs font-medium text-indigo-700">Hybrid</span>
            </div>
            <div>
              <span className="text-lg font-semibold text-slate-600">
                {evaluation.traditional_metrics.calinski_harabasz}
              </span>
              <span className="ml-1 text-xs text-slate-500">Traditional</span>
            </div>
          </div>
        </div>
      </div>

      {/* Benchmark Bar Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h3 className="text-sm font-semibold text-slate-800 mb-4">
          Clustering Metric Comparison Chart
        </h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="metric" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="Hybrid" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Traditional" fill="#94a3b8" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-cluster Top-k HUPM Patterns */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h3 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <Layers className="w-4 h-4 text-indigo-600" />
          Discovered Top-k High-Utility Patterns (HUPM) per Cluster
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries(evaluation.cluster_hupm).map(([clusterName, patterns]) => (
            <div key={clusterName} className="border border-slate-200 rounded-lg p-4 bg-slate-50">
              <h4 className="text-sm font-semibold text-indigo-800 mb-2">{clusterName}</h4>
              <div className="space-y-1.5">
                {patterns.map((pat, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded border border-slate-200"
                  >
                    <span className="font-medium text-slate-700">
                      {pat.items.join(' + ')}
                    </span>
                    <span className="text-slate-500 shrink-0 ml-2">
                      Utility: <strong className="text-indigo-600">{pat.total_utility}</strong> (n={pat.support})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
