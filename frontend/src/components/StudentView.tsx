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
  CheckCircle2,
  Eye,
  Headphones,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { api } from '../api';
import { Recommendation, StudentDetail, User } from '../types';

interface StudentViewProps {
  token: string;
  user: User;
}

const PRACTICE_WORDS = [
  {
    prompt: 'Listen carefully and tap the word you hear:',
    target: 'bright',
    options: ['bright', 'blight', 'brought', 'bride'],
  },
  {
    prompt: 'Listen carefully and tap the word you hear:',
    target: 'stream',
    options: ['scream', 'stream', 'steam', 'dream'],
  },
  {
    prompt: 'Listen carefully and tap the word you hear:',
    target: 'phonics',
    options: ['phonics', 'photos', 'phones', 'phoenix'],
  },
];

export const StudentView: React.FC<StudentViewProps> = ({ token, user }) => {
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [speechRate, setSpeechRate] = useState(0.9);
  const [dyslexiaMode, setDyslexiaMode] = useState(false);
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Interactive audio-phonics mini-practice
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizResult, setQuizResult] = useState<'correct' | 'try_again' | null>(null);

  const studentId = user.linked_student_id;

  const loadData = async () => {
    if (!studentId) return;
    try {
      const [det, recs] = await Promise.all([
        api.getStudentDetail(token, studentId),
        api.getRecommendations(token, studentId),
      ]);
      setDetail(det);
      setRecommendations(recs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your learning plan');
    }
  };

  useEffect(() => {
    loadData();
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [studentId, token]);

  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) {
      setError('Text-to-Speech is not supported in this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = speechRate;
    utterance.lang = 'en-US';
    utterance.onstart = () => setSpeakingText(text);
    utterance.onend = () => setSpeakingText(null);
    utterance.onerror = () => setSpeakingText(null);
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeech = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingText(null);
  };

  const handleCompleteActivity = async (activityName: string, title: string) => {
    if (!studentId) return;
    setError(null);
    try {
      await api.logActivity(token, studentId, {
        activity_name: activityName,
        sessions_completed: 1,
      });
      setBanner(`Great job! Logged 1 completed session for "${title}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log activity');
    }
  };

  const currentQuestion = PRACTICE_WORDS[quizIdx];

  const handleQuizChoice = async (choice: string) => {
    if (choice === currentQuestion.target) {
      setQuizResult('correct');
      speak(`Correct! ${choice}`);
      if (studentId) {
        try {
          await api.logActivity(token, studentId, {
            activity_name: 'Phonics_Sound_Games',
            sessions_completed: 1,
          });
        } catch {
          // non-blocking
        }
      }
    } else {
      setQuizResult('try_again');
      speak(`That was ${choice}. Try again!`);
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

  if (!studentId) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-600">
        No student profile is linked to this account yet.
      </div>
    );
  }

  return (
    <div
      className={`space-y-6 rounded-2xl transition-colors ${
        dyslexiaMode ? 'bg-amber-50/70 p-4 tracking-wide text-base' : ''
      }`}
    >
      {/* Welcome & Assistive Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Welcome, {detail?.student_code || user.full_name}
          </h1>
          <p className="text-sm text-slate-600">
            Your personalized reading &amp; phonics activities with built-in Text-to-Speech.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs bg-slate-100 px-3 py-1.5 rounded-lg">
            <Headphones className="w-4 h-4 text-indigo-600" />
            <span>Speech Speed:</span>
            {[0.75, 0.9, 1.15].map((r) => (
              <button
                key={r}
                onClick={() => setSpeechRate(r)}
                className={`px-2 py-0.5 rounded font-medium ${
                  speechRate === r
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                {r}x
              </button>
            ))}
          </div>

          <button
            onClick={() => setDyslexiaMode((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition ${
              dyslexiaMode
                ? 'bg-amber-200 border-amber-400 text-amber-950'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            {dyslexiaMode ? 'Reading Comfort: ON' : 'Reading Comfort Mode'}
          </button>

          {speakingText && (
            <button
              onClick={stopSpeech}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium flex items-center gap-1"
            >
              <Square className="w-3 h-3" /> Stop Audio
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex justify-between">
          <span>{banner}</span>
          <button onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {/* Recommended Learning Activities (No cluster labels shown to student per RBAC) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-indigo-600" />
          Your Recommended Activities
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recommendations.map((rec) => (
            <div
              key={rec.activity_name}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{rec.title}</h3>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                    {rec.category}
                  </span>
                </div>
                <p className="text-sm text-slate-700 mt-1.5">{rec.strategy}</p>
                <p className="text-xs text-slate-500 mt-1">
                  <strong>Tool:</strong> {rec.multisensory_resource}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                <button
                  onClick={() => speak(`${rec.title}. ${rec.strategy}`)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Read Aloud (TTS)
                </button>
                <button
                  onClick={() => handleCompleteActivity(rec.activity_name, rec.title)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Mark Practice Done
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Audio-Phonics Practice */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-base font-bold text-slate-900">
            Interactive Audio-Word Practice
          </h2>
          <button
            onClick={() => speak(currentQuestion.target)}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Volume2 className="w-4 h-4" /> Hear Target Word
          </button>
        </div>

        <p className="text-sm text-slate-600 mb-3">{currentQuestion.prompt}</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {currentQuestion.options.map((opt) => (
            <button
              key={opt}
              onClick={() => handleQuizChoice(opt)}
              className="py-3 px-4 rounded-xl border border-slate-300 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 font-semibold text-slate-800 text-base transition"
            >
              {opt}
            </button>
          ))}
        </div>

        {quizResult && (
          <div className="mt-3 flex items-center justify-between">
            <span
              className={`text-sm font-medium ${
                quizResult === 'correct' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {quizResult === 'correct'
                ? 'Well done! Practice session logged.'
                : 'Not quite — listen again and try another word.'}
            </span>
            <button
              onClick={() => {
                setQuizResult(null);
                setQuizIdx((i) => (i + 1) % PRACTICE_WORDS.length);
              }}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Next Word →
            </button>
          </div>
        )}
      </div>

      {/* Own Progress Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-base font-bold text-slate-900 mb-3">My Learning Progress</h2>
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
          <p className="text-sm text-slate-500">No assessment records available yet.</p>
        )}
      </div>
    </div>
  );
};
