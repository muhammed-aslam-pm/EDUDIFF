import React, { useState } from 'react';
import { BookOpen, LogOut } from 'lucide-react';
import { CaregiverView } from './components/CaregiverView';
import { LoginView } from './components/LoginView';
import { StudentView } from './components/StudentView';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TokenResponse, User } from './types';

function App() {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem('edudiff_token')
  );
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem('edudiff_user');
    return raw ? (JSON.parse(raw) as User) : null;
  });

  const handleLogin = (auth: TokenResponse) => {
    localStorage.setItem('edudiff_token', auth.access_token);
    localStorage.setItem('edudiff_user', JSON.stringify(auth.user));
    setToken(auth.access_token);
    setUser(auth.user);
  };

  const handleLogout = () => {
    localStorage.removeItem('edudiff_token');
    localStorage.removeItem('edudiff_user');
    setToken(null);
    setUser(null);
  };

  if (!token || !user) {
    return <LoginView onLogin={handleLogin} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/80">
      <header className="bg-white/90 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-tight text-slate-900">EDUDIFF</span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 font-semibold capitalize">
                  {user.role}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Personalized Dyslexia Support Framework
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-700 hidden sm:inline">
              {user.full_name}
            </span>
            <button
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition"
            >
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {user.role === 'teacher' && <TeacherDashboard token={token} />}
        {user.role === 'student' && <StudentView token={token} user={user} />}
        {user.role === 'caregiver' && <CaregiverView token={token} user={user} />}
      </main>

      <footer className="border-t border-slate-200/80 bg-white/70 py-3 px-4 text-center text-[11px] text-slate-500">
        EDUDIFF is a teacher decision-support system and is not a clinical diagnostic tool. Recommendations are suggestions reviewed by educators.
      </footer>
    </div>
  );
}

export default App;
