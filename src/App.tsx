import React, { useEffect, useState } from 'react';
import { Routes, Route, useNavigate } from 'react-router-dom';

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.authenticated) {
          setUser(data.user);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const csrfRes = await fetch('/api/auth/csrf');
      const csrfData = await csrfRes.json();
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': csrfData.csrfToken,
        },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (data.success) {
        setUser(data.user);
        navigate('/');
      } else {
        setError(data.error || 'خطا در ورود');
      }
    } catch {
      setError('خطای ارتباط با سرور');
    }
  };

  const handleLogout = async () => {
    const csrfRes = await fetch('/api/auth/csrf');
    const csrfData = await csrfRes.json();
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'x-csrf-token': csrfData.csrfToken },
    });
    setUser(null);
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white font-sans">در حال بارگذاری سامانه...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans" dir="rtl">
      <header className="border-b border-slate-800 bg-slate-900/80 px-6 py-4 flex items-center justify-between backdrop-blur">
        <h1 className="text-lg font-bold text-emerald-400">سامانه جامع مشاورین املاک فراز</h1>
        {user ? (
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-300">خوش آمدید، {user.displayName || user.username} ({user.role})</span>
            <button onClick={handleLogout} className="px-3 py-1.5 bg-rose-600/80 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-all">خروج</button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">لطفاً وارد شوید</span>
        )}
      </header>

      <main className="p-6 max-w-5xl mx-auto">
        <Routes>
          <Route path="/" element={
            user ? (
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl">
                <h2 className="text-xl font-bold mb-4 text-emerald-300">داشبورد مدیریت املاک و معاملات</h2>
                <p className="text-sm text-slate-300">سیستم در وضعیت امن (Production Secured) فعال است.</p>
              </div>
            ) : (
              <div className="max-w-md mx-auto bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-2xl mt-10">
                <h2 className="text-lg font-bold mb-4 text-white">ورود به سامانه مدیریت</h2>
                {error && <div className="mb-4 p-3 bg-rose-900/50 border border-rose-700 text-rose-200 text-xs rounded-xl">{error}</div>}
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">نام کاربری</label>
                    <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500" required />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">رمز عبور</label>
                    <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500" required />
                  </div>
                  <button type="submit" className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-all shadow-lg">ورود به سیستم</button>
                </form>
              </div>
            )
          } />
        </Routes>
      </main>
    </div>
  );
}
