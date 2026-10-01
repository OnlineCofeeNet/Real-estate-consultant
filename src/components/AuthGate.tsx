import React, { useEffect, useState } from 'react';
import { UserProfileModal } from './UserProfileModal';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LockKeyhole, ShieldCheck, KeyRound, UserPlus, HelpCircle, ShieldAlert } from 'lucide-react';
import { 
  accountCount, 
  canAccess, 
  createFirstAdmin, 
  getSession, 
  login, 
  clearSession, 
  registerUser, 
  getUserSecurityQuestions, 
  recoverPassword, 
  recoverUsername,
  verifyServerAccess,
  verifyServerSession,
  type AppPermission
} from '../services/auth';
import type { UserRole } from '../types';
import toast from 'react-hot-toast';

export const AuthGate = () => {
  const [ready, setReady] = useState(false);
  const [hasAccount, setHasAccount] = useState(false);

  useEffect(() => {
    Promise.all([
      accountCount(),
      verifyServerSession()
    ]).then(([count, serverSession]) => {
      setHasAccount(count > 0);
      setReady(true);
    }).catch(() => {
      setReady(true);
    });
  }, []);

  if (!ready) return <AuthShell title="در حال بررسی امنیت و احراز هویت سرور..." />;
  if (!hasAccount) return <FirstRunSetup onCreated={() => setHasAccount(true)} />;
  if (!getSession()) return <AuthFlow />;

  return <Outlet />;
};

export const ProtectedRoute = ({ permission }: { permission: AppPermission }) => {
  const [checking, setChecking] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [deniedReason, setDeniedReason] = useState<string>('');
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const session = getSession();

  useEffect(() => {
    let isMounted = true;

    if (!session) {
      setChecking(false);
      setIsAuthorized(false);
      return;
    }

    setChecking(true);
    verifyServerAccess(permission)
      .then((res) => {
        if (!isMounted) return;
        setUserRole(res.role);
        if (res.allowed) {
          setIsAuthorized(true);
        } else {
          setIsAuthorized(false);
          setDeniedReason(res.error || 'دسترسی به این بخش از سمت سرور مجاز شناخته نشد.');
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        setIsAuthorized(false);
        setDeniedReason('خطا در ارزیابی مجوز با سرور.');
      })
      .finally(() => {
        if (isMounted) setChecking(false);
      });

    return () => {
      isMounted = false;
    };
  }, [permission, location.pathname]);

  if (!session) {
    return <Navigate to="/" replace state={{ from: location.pathname }} />;
  }

  if (checking) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center" dir="rtl">
        <div className="w-14 h-14 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-center justify-center mb-4 text-indigo-600 animate-pulse">
          <ShieldCheck size={28} />
        </div>
        <h3 className="text-base font-bold text-slate-800 mb-1">در حال بررسی و اعتبارسنجی مجوز با سرور...</h3>
        <p className="text-xs text-slate-500 max-w-sm">نقش کاربری و دسترسی شما به صورت سمت سرور (Server-Side RBAC) بررسی می‌شود.</p>
      </div>
    );
  }

  if (!isAuthorized) {
    const roleLabels: Record<string, string> = {
      admin: 'مدیر ارشد سیستم',
      manager: 'مدیر آژانس',
      agent: 'مشاور املاک',
      accountant: 'حسابدار',
      read_only: 'فقط مشاهده',
      pending: 'در انتظار تأیید'
    };
    const currentRoleName = userRole ? (roleLabels[userRole] || userRole) : (roleLabels[session.role] || session.role);

    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] p-6 text-center" dir="rtl">
        <div className="bg-white border border-red-200 shadow-xl rounded-3xl p-8 max-w-md w-full">
          <div className="w-16 h-16 bg-red-50 text-red-600 border border-red-200 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <LockKeyhole size={32} />
          </div>
          <div className="inline-block bg-red-100 text-red-800 text-xs px-2.5 py-1 rounded-full font-bold mb-2">
            خطای ۴۰۳ · دسترسی غیرمجاز
          </div>
          <h2 className="text-lg font-black text-slate-800 mb-2">عدم دسترسی به ماژول حساس</h2>
          <p className="text-xs text-slate-600 mb-4 leading-relaxed">
            {deniedReason || 'سرور مرکزی دسترسی نقش کاربری شما به این بخش را به دلیل عدم برخورداری از مجوزهای امنیتی کافی رد کرد.'}
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs mb-6 text-right space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500">کاربر:</span>
              <span className="font-bold text-slate-800">{session.username}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">نقش تایید شده سرور:</span>
              <span className="font-bold text-indigo-700">{currentRoleName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">ماژول درخواستی:</span>
              <span className="font-mono text-slate-700">{permission}</span>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <button
              onClick={() => navigate('/')}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
            >
              بازگشت به پیشخوان (داشبورد)
            </button>
            <button
              onClick={() => {
                clearSession();
                navigate('/');
                window.location.reload();
              }}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              خروج و ورود با حساب کاربری دیگر
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
};

export const UserMenu = () => {
  const session = getSession();
  const navigate = useNavigate();

  if (!session) return null;

  const roleLabel: Record<UserRole, string> = {
    admin: 'مدیر سیستم',
    manager: 'مدیر',
    agent: 'مشاور',
    accountant: 'حسابدار',
    read_only: 'فقط مشاهده',
    pending: 'در انتظار تایید',
  };

  const [showProfile, setShowProfile] = useState(false);
  const logout = () => {
    clearSession();
    navigate('/');
    window.location.reload();
  };

  return (
    <>
      <div className="flex items-center gap-2 text-xs">
        <span className="text-slate-400">{session.username} · {roleLabel[session.role]}</span>
        <button onClick={() => setShowProfile(true)} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700">پروفایل</button>
        <button onClick={logout} className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white">خروج</button>
      </div>
      {showProfile && <UserProfileModal onClose={() => setShowProfile(false)} />}
    </>
  );
};

const FirstRunSetup = ({ onCreated }: { onCreated: () => void }) => {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (password !== confirm) return setError('تکرار رمز عبور مطابقت ندارد.');
    setBusy(true);
    try {
      await createFirstAdmin(username, password);
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ایجاد حساب انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="راه‌اندازی امنیت سامانه" subtitle="این مرحله فقط یک‌بار انجام می‌شود و رمز عبور به‌صورت متن ساده ذخیره نمی‌شود.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="نام کاربری" value={username} onChange={setUsername} autoComplete="username" />
        <Field label="رمز عبور مدیر" value={password} onChange={setPassword} type="password" autoComplete="new-password" />
        <Field label="تکرار رمز عبور" value={confirm} onChange={setConfirm} type="password" autoComplete="new-password" />
        {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{error}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-bold">{busy ? 'در حال ایجاد...' : 'ایجاد حساب مدیر'}</button>
        <button
          type="button"
          onClick={() => {
            setUsername('admin');
            setPassword('Admin@1234');
            setConfirm('Admin@1234');
          }}
          className="w-full text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 py-2 rounded-lg border border-emerald-200 font-bold transition-all cursor-pointer"
        >
          پر کردن خودکار با اطلاعات پیشنهادی امن (admin / Admin@1234)
        </button>
      </form>
    </AuthShell>
  );
};

const AuthFlow = () => {
  const [mode, setMode] = useState<'login' | 'register' | 'recover-username' | 'recover-password'>('login');
  
  if (mode === 'register') return <Register onBack={() => setMode('login')} />;
  if (mode === 'recover-username') return <RecoverUsername onBack={() => setMode('login')} />;
  if (mode === 'recover-password') return <RecoverPassword onBack={() => setMode('login')} />;
  
  return <Login onSwitch={(newMode) => setMode(newMode as any)} />;
};

const Login = ({ onSwitch }: { onSwitch: (mode: string) => void }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username, password);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ورود انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="ورود به سامانه" subtitle="برای دسترسی به سیستم وارد شوید.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="نام کاربری" value={username} onChange={setUsername} autoComplete="username" />
        <Field label="رمز عبور" value={password} onChange={setPassword} type="password" autoComplete="current-password" />
        {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{error}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-bold">{busy ? 'در حال ورود...' : 'ورود'}</button>
      </form>
      <div className="mt-6 flex flex-col items-start gap-3 text-sm font-medium">
        <button type="button" onClick={() => onSwitch('register')} className="text-emerald-600 hover:text-emerald-700 transition-colors flex items-center gap-2"><UserPlus size={16}/> ثبت‌نام کاربر جدید</button>
        <button type="button" onClick={() => onSwitch('recover-password')} className="text-slate-500 hover:text-slate-800 transition-colors flex items-center gap-2"><KeyRound size={16}/> فراموشی رمز عبور</button>
        <button type="button" onClick={() => onSwitch('recover-username')} className="text-slate-500 hover:text-slate-800 transition-colors flex items-center gap-2"><HelpCircle size={16}/> فراموشی نام کاربری</button>
      </div>
    </AuthShell>
  );
};

const Register = ({ onBack }: { onBack: () => void }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [q1, setQ1] = useState('');
  const [a1, setA1] = useState('');
  const [q2, setQ2] = useState('');
  const [a2, setA2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await registerUser(username, password, email, phone, q1, a1, q2, a2);
      toast.success('ثبت‌نام با موفقیت انجام شد. پس از تایید مدیر، دسترسی شما باز خواهد شد.');
      onBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ثبت‌نام ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="ثبت‌نام کاربر جدید" subtitle="پس از ثبت‌نام، نیاز به تایید مدیر سیستم دارید.">
      <form onSubmit={submit} className="space-y-4 max-h-[60vh] overflow-y-auto px-1 -mx-1">
        <Field label="نام کاربری (انگلیسی، بدون فاصله)" value={username} onChange={setUsername} required />
        <Field label="رمز عبور (حداقل ۸ حرف و یک عدد)" value={password} onChange={setPassword} type="password" required />
        <Field label="ایمیل" value={email} onChange={setEmail} type="email" required />
        <Field label="شماره موبایل" value={phone} onChange={setPhone} required />
        <div className="border-t pt-4 border-slate-200 mt-4">
          <p className="text-xs text-slate-500 mb-4 font-semibold">پاسخ به سوالات امنیتی برای بازیابی رمز عبور الزامی است:</p>
          <Field label="سوال امنیتی اول (مثال: نام شهر تولد؟)" value={q1} onChange={setQ1} required />
          <Field label="پاسخ سوال اول" value={a1} onChange={setA1} required />
          <Field label="سوال امنیتی دوم (مثال: نام معلم کلاس اول؟)" value={q2} onChange={setQ2} required />
          <Field label="پاسخ سوال دوم" value={a2} onChange={setA2} required />
        </div>
        {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{error}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-bold">{busy ? 'در حال ثبت...' : 'ثبت‌نام'}</button>
      </form>
      <button onClick={onBack} className="w-full mt-4 text-sm font-medium text-slate-500 hover:text-slate-800">بازگشت به ورود</button>
    </AuthShell>
  );
};

const RecoverUsername = ({ onBack }: { onBack: () => void }) => {
  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [result, setResult] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const matches = await recoverUsername(emailOrPhone);
      setResult(matches);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطا در بازیابی.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="بازیابی نام کاربری" subtitle="ایمیل یا موبایل ثبت شده خود را وارد کنید.">
      {result.length > 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-emerald-700 bg-emerald-50 p-4 rounded-xl leading-relaxed">
            نام(های) کاربری یافت شده برای این مشخصات: <br/>
            {result.map(r => <strong key={r} className="block mt-2 text-lg text-emerald-900">{r}</strong>)}
          </p>
          <button onClick={onBack} className="w-full rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 py-3 font-bold">بازگشت به ورود</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="ایمیل یا شماره موبایل" value={emailOrPhone} onChange={setEmailOrPhone} required />
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{error}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-bold">{busy ? 'در حال بررسی...' : 'یافتن نام کاربری'}</button>
          <button type="button" onClick={onBack} className="w-full mt-2 text-sm font-medium text-slate-500 hover:text-slate-800">بازگشت</button>
        </form>
      )}
    </AuthShell>
  );
};


const RecoverPassword = ({ onBack }: { onBack: () => void }) => {
  const [step, setStep] = useState(1);
  const [method, setMethod] = useState<'none'|'sms'|'questions'>('none');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [a1, setA1] = useState('');
  const [a2, setA2] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const qs = await getUserSecurityQuestions(username);
      setQ1(qs.q1);
      setQ2(qs.q2);
      setStep(2);
      setMethod('questions');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'نام کاربری یافت نشد.');
    } finally {
      setBusy(false);
    }
  };
  
  const submitSmsRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { default: axios } = await import('axios');
      const res = await axios.post('/api/users/recover-sms', { username, phone });
      toast.success(res.data.message || 'رمز عبور جدید پیامک شد');
      onBack();
    } catch (e: any) {
      setError(e.response?.data?.error || e.message || 'خطا در ارسال پیامک');
    } finally {
      setBusy(false);
    }
  };

  const submitRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await recoverPassword(username, a1, a2, newPassword);
      toast.success('رمز عبور شما با موفقیت تغییر کرد.');
      onBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطا در تایید پاسخ‌ها.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="بازیابی رمز عبور" subtitle={step === 1 ? "نام کاربری خود را وارد کنید." : (method === 'sms' ? "تایید شماره موبایل" : "به سوالات امنیتی پاسخ دهید.")}>
      {step === 1 ? (
        <form onSubmit={(e) => { e.preventDefault(); setStep(1.5); }} className="space-y-4">
          <Field label="نام کاربری" value={username} onChange={setUsername} required />
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{error}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-bold">{busy ? 'در حال بررسی...' : 'ادامه'}</button>
          <button type="button" onClick={onBack} className="w-full mt-2 text-sm font-medium text-slate-500 hover:text-slate-800">بازگشت</button>
        </form>
      ) : step === 1.5 ? (
        <div className="space-y-4">
          <button onClick={() => { setStep(2); setMethod('sms'); }} className="w-full py-4 px-4 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-700 font-bold transition-colors">بازیابی با پیامک / بات</button>
          <button onClick={(e) => fetchQuestions(e as any)} className="w-full py-4 px-4 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-700 font-bold transition-colors">بازیابی با سوالات امنیتی</button>
          <button type="button" onClick={() => setStep(1)} className="w-full mt-2 text-sm font-medium text-slate-500 hover:text-slate-800">بازگشت</button>
        </div>
      ) : method === 'sms' ? (
        <form onSubmit={submitSmsRecovery} className="space-y-4">
           <div className="p-4 bg-slate-50 rounded-xl mb-4 text-sm font-medium text-slate-700 text-center">نام کاربری: {username}</div>
           <Field label="شماره موبایل ثبت شده" value={phone} onChange={setPhone} required />
           {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{error}</p>}
           <button disabled={busy} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-bold">{busy ? 'در حال ارسال پیامک...' : 'ارسال رمز جدید'}</button>
           <button type="button" onClick={() => setStep(1.5)} className="w-full mt-2 text-sm font-medium text-slate-500 hover:text-slate-800">تغییر روش بازیابی</button>
        </form>
      ) : (
        <form onSubmit={submitRecovery} className="space-y-4">
          <div className="p-4 bg-slate-50 rounded-xl mb-4 text-sm font-medium text-slate-700 text-center">نام کاربری: {username}</div>
          <Field label={`سوال اول: ${q1}`} value={a1} onChange={setA1} required />
          <Field label={`سوال دوم: ${q2}`} value={a2} onChange={setA2} required />
          <Field label="رمز عبور جدید" value={newPassword} onChange={setNewPassword} type="password" required />
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{error}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-bold">{busy ? 'در حال تغییر رمز...' : 'تغییر رمز عبور'}</button>
          <button type="button" onClick={() => setStep(1.5)} className="w-full mt-2 text-sm font-medium text-slate-500 hover:text-slate-800">تغییر روش بازیابی</button>
        </form>
      )}
    </AuthShell>
  );
};


const Field = ({ label, value, onChange, type = 'text', autoComplete, required = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; autoComplete?: string; required?: boolean; }) => (
  <label className="block text-sm font-medium text-slate-700">
    <span className="block mb-1.5">{label}</span>
    <input dir="ltr" type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required={required} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:ring-2 focus:ring-emerald-500" />
  </label>
);

const AuthShell = ({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) => (
  <div dir="rtl" className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
    <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-7">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center"><ShieldCheck size={26} /></div>
        <div><h1 className="text-xl font-black text-slate-900">{title}</h1>{subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}</div>
      </div>
      {!children && <div className="flex items-center gap-2 text-slate-500 text-sm"><LockKeyhole size={18} /> لطفاً چند لحظه صبر کنید.</div>}
      {children}
    </div>
  </div>
);
