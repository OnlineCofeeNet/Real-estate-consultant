import React, { useEffect, useState } from 'react';
import { UserProfileModal, UserAvatarBadge } from './UserProfileModal';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { 
  LockKeyhole, 
  ShieldCheck, 
  KeyRound, 
  UserPlus, 
  HelpCircle, 
  ShieldAlert,
  User,
  Lock,
  Eye,
  EyeOff,
  Bot,
  MessageCircle,
  Smartphone,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Send,
  Building2,
  RefreshCw,
  Clock,
  Fingerprint,
  Grid3X3,
  Code2,
  UserCheck,
  LogOut
} from 'lucide-react';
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
  sendBotRecoveryOtp,
  verifyBotRecoveryAndResetPassword,
  recoverUsernameViaBot,
  verifyServerAccess,
  verifyServerSession,
  formatAuthError,
  fetchAvailableUsers,
  loginWithUserSelection,
  claimInitialPassword,
  loginWithPattern,
  loginWithBiometric,
  subscribeSessionChange,
  type AppPermission,
  type SelectableUser,
  type PublicAuthSettings,
  type StoredSession
} from '../services/auth';
import { PatternLock } from './PatternLock';
import { OtpVerificationInput, type OtpVerificationHandle } from './OtpVerificationInput';
import { verifyBiometric } from '../utils/biometricAuth';
import { useSubmitLock } from '../hooks/useSubmitLock';
import type { UserRole } from '../types';
import toast from 'react-hot-toast';
import { isGlassEnvironment } from '../utils/themeManager';

const PublicConfigContext = React.createContext<PublicAuthSettings | null>(null);

export const AuthGate = () => {
  const [ready, setReady] = useState(false);
  const [serverAuthEnabled, setServerAuthEnabled] = useState(true);
  const [publicSettings, setPublicSettings] = useState<PublicAuthSettings | null>(null);
  const [initialUsers, setInitialUsers] = useState<SelectableUser[]>([]);
  const [session, setSession] = useState<StoredSession | null>(() => getSession());

  useEffect(() => {
    const unsub = subscribeSessionChange(() => {
      setSession(getSession());
    });

    Promise.all([
      accountCount(),
      verifyServerSession(),
      fetchAvailableUsers().catch(() => ({ authEnabled: true, users: [], publicSettings: undefined }))
    ]).then(([_count, verifiedSession, available]) => {
      setServerAuthEnabled(available?.authEnabled !== false);
      if (available?.publicSettings) setPublicSettings(available.publicSettings);
      if (available?.users) setInitialUsers(available.users);
      setSession(verifiedSession);
      setReady(true);
    }).catch(() => {
      setReady(true);
    });

    return unsub;
  }, []);

  if (!ready) {
    return (
      <PublicConfigContext.Provider value={publicSettings}>
        <AuthShell title="در حال اعتبارسنجی سامانه...">
          <div className="flex flex-col items-center justify-center p-8 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center animate-pulse">
              <ShieldCheck size={28} />
            </div>
            <p className="text-xs font-bold text-slate-500">در حال برقراری ارتباط امن و بررسی نشست کاربری...</p>
          </div>
        </AuthShell>
      </PublicConfigContext.Provider>
    );
  }

  const isAuthEnabled =
    typeof publicSettings?.authEnabled === 'boolean'
      ? publicSettings.authEnabled
      : serverAuthEnabled;

  const canShowPasswordlessSelection =
    !isAuthEnabled && (publicSettings as any)?.allowPasswordlessSelection === true;

  // If no active user session, show AuthFlow by default unless passwordless selection is explicitly opted in
  if (!session) {
    return (
      <PublicConfigContext.Provider value={publicSettings}>
        {canShowPasswordlessSelection ? <UserSelectionGate initialUsers={initialUsers} /> : <AuthFlow />}
      </PublicConfigContext.Provider>
    );
  }

  return <Outlet />;
};

const UserSelectionGate = ({ initialUsers = [] }: { initialUsers?: SelectableUser[] }) => {
  const [users, setUsers] = useState<SelectableUser[]>(initialUsers);
  const [loading, setLoading] = useState(initialUsers.length === 0);
  const [selectingUsername, setSelectingUsername] = useState<string | null>(null);
  const [showOtpRecovery, setShowOtpRecovery] = useState(false);
  const [error, setError] = useState('');
  const { runWithLock, isLocked } = useSubmitLock();

  useEffect(() => {
    if (initialUsers.length > 0) {
      setUsers(initialUsers);
      setLoading(false);
      return;
    }
    fetchAvailableUsers()
      .then((res) => {
        setUsers(res.users);
      })
      .catch(() => {
        setError('خطا در دریافت لیست کاربران سامانه.');
      })
      .finally(() => setLoading(false));
  }, [initialUsers]);

  if (showOtpRecovery) {
    return <BotRecoveryCenter onBack={() => setShowOtpRecovery(false)} />;
  }

  const handleSelect = async (username: string) => {
    await runWithLock('select-user', async () => {
      setError('');
      setSelectingUsername(username);
      try {
        const session = await loginWithUserSelection(username);
        toast.success(`خوش آمدید · ورود به عنوان ${session.displayName || session.username}`);
      } catch (e: any) {
        setError(formatAuthError(e, 'ورود انجام نشد.'));
        setSelectingUsername(null);
      }
    });
  };

  const getCardStyle = (role: UserRole) => {
    if (role === 'developer') {
      return {
        border: 'border-indigo-200 hover:border-indigo-400 bg-indigo-50/40',
        iconBg: 'bg-indigo-600 text-white',
        badge: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        btn: 'bg-indigo-600 hover:bg-indigo-700 text-white',
        icon: <Code2 size={20} />
      };
    }
    if (role === 'admin') {
      return {
        border: 'border-emerald-200 hover:border-emerald-400 bg-emerald-50/40',
        iconBg: 'bg-emerald-600 text-white',
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        btn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
        icon: <ShieldCheck size={20} />
      };
    }
    return {
      border: 'border-slate-200 hover:border-sky-400 bg-slate-50/60',
      iconBg: 'bg-sky-600 text-white',
      badge: 'bg-sky-100 text-sky-800 border-sky-200',
      btn: 'bg-slate-800 hover:bg-slate-900 text-white',
      icon: <UserCheck size={20} />
    };
  };

  return (
    <AuthShell
      title="انتخاب کاربر جهت ورود به نرم‌افزار"
      subtitle="ورود در حالت فعلی بدون رمز عبور و بر اساس وظیفه هر کاربر انجام می‌شود"
      wide
    >
      {loading ? (
        <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-500 text-xs">
          <RefreshCw size={22} className="animate-spin text-emerald-600" />
          <span>در حال بارگذاری کاربران اولیه سامانه...</span>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {users.map((u, idx) => {
              const st = getCardStyle(u.role);
              const isBusy = selectingUsername === u.username;
              return (
                <div
                  key={u.id || u.username}
                  className={`rounded-2xl border p-4 flex flex-col justify-between transition-all ${st.border}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      {u.avatar ? (
                        <UserAvatarBadge avatar={u.avatar} name={u.displayName || u.username} size="md" />
                      ) : (
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${st.iconBg}`}>
                          {st.icon}
                        </div>
                      )}
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${st.badge}`}>
                        کاربر {idx + 1}
                      </span>
                    </div>

                    <div className="mb-2">
                      <h3 className="text-sm font-black text-slate-900 font-mono" dir="ltr">
                        {u.displayName || u.username}
                      </h3>
                      <p className="text-[11px] font-bold text-slate-600 mt-0.5">
                        {u.roleLabel}
                      </p>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed mb-4">
                      {u.description || 'ورود با دسترسی تعریف‌شده بر اساس وظیفه'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={selectingUsername !== null || isLocked('select-user')}
                    onClick={() => handleSelect(u.username)}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${st.btn}`}
                  >
                    {isBusy ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>در حال ورود...</span>
                      </>
                    ) : (
                      <>
                        <span>ورود بدون رمز</span>
                        <ArrowRight size={14} className="rotate-180" />
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {error && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs font-semibold">
              <AlertTriangle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>هر کاربر بر اساس وظیفه خود به بخش‌های مجاز دسترسی دارد.</span>
            <button
              type="button"
              onClick={() => setShowOtpRecovery(true)}
              className="text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Bot size={14} />
              <span>ورود / بازیابی با کد OTP پیام‌رسان</span>
            </button>
          </div>
        </div>
      )}
    </AuthShell>
  );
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
          setDeniedReason(res.error || 'دسترسی به این بخش بر اساس وظیفه کاربر فعلی مجاز نیست.');
        }
      })
      .catch(() => {
        if (!isMounted) return;
        if (session && canAccess(session.role, permission)) {
          setIsAuthorized(true);
        } else {
          setIsAuthorized(false);
          setDeniedReason('خطا در ارزیابی مجوز با سرور.');
        }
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
        <div className="w-14 h-14 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-center justify-center mb-4 text-indigo-600">
          <ShieldCheck size={28} />
        </div>
        <h3 className="text-base font-bold text-slate-800 mb-1">در حال بررسی مجوز دسترسی کاربر...</h3>
        <p className="text-xs text-slate-500 max-w-sm">سطح دسترسی شما بر اساس وظیفه تعریف‌شده در سرور بررسی می‌شود.</p>
      </div>
    );
  }

  if (!isAuthorized) {
    const roleLabels: Record<string, string> = {
      developer: 'توسعه‌دهنده سیستم (Development)',
      admin: 'مدیریت / ادمین (Management/Admin)',
      user: 'کاربر سیستم (User)',
      manager: 'مدیر آژانس',
      agent: 'مشاور املاک',
      accountant: 'حسابدار',
      read_only: 'فقط مشاهده',
      pending: 'در انتظار تأیید'
    };
    const currentRoleName = userRole ? (roleLabels[userRole] || userRole) : (roleLabels[session.role] || session.role);

    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] p-4 sm:p-6 text-center" dir="rtl">
        <div className="bg-white border border-red-200 shadow-xl rounded-3xl p-6 sm:p-8 max-w-md w-full">
          <div className="w-16 h-16 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-red-100 shadow-sm">
            <ShieldAlert size={32} />
          </div>
          <h2 className="text-lg font-black text-slate-900 mb-1.5">عدم دسترسی به این بخش</h2>
          <p className="text-xs text-red-600 font-semibold mb-4 leading-relaxed">
            {deniedReason || 'سطح دسترسی کاربر فعلی اجازه ورود به این ماژول را نمی‌دهد.'}
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs text-right space-y-1.5 mb-5 font-medium">
            <div className="flex justify-between">
              <span className="text-slate-500">کاربر فعال:</span>
              <span className="font-bold text-slate-800 font-mono">{session.displayName || session.username}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">نقش و وظیفه:</span>
              <span className="font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                {currentRoleName}
              </span>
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
              }}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              تغییر کاربر و انتخاب حساب دیگر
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
  const [showProfile, setShowProfile] = useState(false);

  if (!session) return null;

  const roleLabel: Record<UserRole, string> = {
    developer: 'توسعه‌دهنده',
    admin: 'مدیریت / ادمین',
    user: 'کاربر سیستم',
    manager: 'مدیر',
    agent: 'مشاور',
    accountant: 'حسابدار',
    read_only: 'فقط مشاهده',
    pending: 'در انتظار تایید',
  };

  const switchUser = () => {
    clearSession();
    navigate('/');
  };

  return (
    <>
      <div className="flex items-center gap-1.5 sm:gap-2 text-xs">
        <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-bold">
          <UserAvatarBadge avatar={session.avatar} name={session.displayName || session.username} size="xs" />
          <span className="text-slate-900">{session.displayName || session.username}</span>
          <span className="text-slate-400">·</span>
          <span className="text-slate-600">{roleLabel[session.role]}</span>
        </span>
        <button onClick={() => setShowProfile(true)} className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer transition-colors flex items-center gap-1.5">
          <UserAvatarBadge avatar={session.avatar} name={session.displayName || session.username} size="xs" className="sm:hidden" />
          <span>پروفایل</span>
        </button>
        <button onClick={switchUser} className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer transition-colors flex items-center gap-1" title="تغییر کاربر / خروج">
          <LogOut size={13} />
          <span>تغییر کاربر</span>
        </button>
      </div>
      {showProfile && <UserProfileModal onClose={() => setShowProfile(false)} />}
    </>
  );
};

export const AuthFlow = () => {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot-password' | 'forgot-username' | 'bot-recovery' | 'pattern'>('login');

  if (mode === 'pattern') {
    return (
      <AuthShell 
        title="ورود به سامانه با رسم الگو" 
        subtitle="الگوی امنیتی ۹ نقطه‌ای خود را رسم فرمایید"
      >
        <PatternLock
          mode="verify"
          onVerifyPattern={async (patternCode) => {
            await loginWithPattern(patternCode);
          }}
          onSuccess={() => {
            toast.success('ورود با الگوی امنیتی با موفقیت انجام شد ✨');
          }}
          onCancel={() => setMode('login')}
        />
        <div className="mt-4 pt-3 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => setMode('login')}
            className="text-xs text-blue-600 hover:text-blue-800 font-bold transition-colors cursor-pointer"
          >
            ← بازگشت به ورود با نام کاربری و رمز عبور
          </button>
        </div>
      </AuthShell>
    );
  }
  
  if (mode === 'register') return <Register onBack={() => setMode('login')} />;
  if (mode === 'forgot-username') return <RecoverUsername onBack={() => setMode('login')} onGoToBot={() => setMode('bot-recovery')} />;
  if (mode === 'forgot-password') return <RecoverPassword onBack={() => setMode('login')} onGoToBot={() => setMode('bot-recovery')} />;
  if (mode === 'bot-recovery') return <BotRecoveryCenter onBack={() => setMode('login')} />;
  
  return <LoginForm onSwitch={(newMode) => setMode(newMode as any)} />;
};

/**
 * Modern, Responsive Login Form for Mobile, Tablet, Laptop & Desktop PC
 */
const LoginForm = ({ onSwitch }: { onSwitch: (mode: string) => void }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [needsClaim, setNeedsClaim] = useState(false);
  const [error, setError] = useState('');
  const { runWithLock, isLocked } = useSubmitLock();
  const busy = isLocked('login');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    await runWithLock('login', async () => {
      setError('');
      if (!username.trim()) return setError('لطفاً نام کاربری را وارد نمایید.');
      if (!password) return setError('لطفاً رمز عبور را وارد نمایید.');

      try {
        if (needsClaim) {
          await claimInitialPassword(username.trim(), password);
          toast.success('رمز عبور اولیه ثبت و ورود با موفقیت انجام شد ✨');
          return;
        }
        await login(username.trim(), password);
        toast.success('ورود با موفقیت انجام شد ✨');
      } catch (e: any) {
        const code = e?.response?.data?.code;
        if (code === 'PASSWORD_SETUP_REQUIRED') {
          setNeedsClaim(true);
        }
        setError(formatAuthError(e, 'نام کاربری یا رمز عبور اشتباه است.'));
      }
    });
  };

  const handleBiometricLogin = async () => {
    await runWithLock('login', async () => {
      setError('');
      try {
        const bioRes = await verifyBiometric();
        if (!bioRes.success) {
          throw new Error(bioRes.error || 'احراز هویت بیومتریک انجام نشد.');
        }
        await loginWithBiometric(bioRes.credentialId);
        toast.success('ورود با اثر انگشت با موفقیت انجام شد ✨');
      } catch (e: any) {
        setError(formatAuthError(e, 'خطا در احراز هویت بیومتریک یا عدم پاسخ حسگر.'));
      }
    });
  };

  return (
    <AuthShell 
      title="ورود به سامانه مشاورین املاک" 
      subtitle="برای دسترسی به فایل‌ها، قراردادها و مدیریت سامانه وارد شوید"
    >
      <form onSubmit={submit} className="space-y-4">
        
        {/* Username Field */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <User size={14} className="text-slate-500" />
              <span>نام کاربری</span>
            </span>
            <button
              type="button"
              onClick={() => onSwitch('forgot-username')}
              className="text-[11px] text-blue-600 hover:text-blue-800 font-bold transition-colors cursor-pointer"
            >
              فراموشی نام کاربری؟
            </button>
          </label>
          <div className="relative">
            <input
              type="text"
              dir="ltr"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              placeholder="مثال: admin"
              value={username}
              onChange={e => setUsername(e.target.value)}
              className="w-full h-11 sm:h-12 bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100 rounded-xl px-3.5 font-sans text-sm text-slate-900 outline-none transition-all"
            />
          </div>
        </div>

        {/* Password Field */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Lock size={14} className="text-slate-500" />
              <span>رمز عبور</span>
            </span>
            <button
              type="button"
              onClick={() => onSwitch('forgot-password')}
              className="text-[11px] text-rose-600 hover:text-rose-800 font-bold transition-colors cursor-pointer"
            >
              فراموشی رمز عبور؟
            </button>
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              dir="ltr"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full h-11 sm:h-12 bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100 rounded-xl pr-3.5 pl-10 font-mono text-sm text-slate-900 outline-none transition-all text-left"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              title={showPassword ? 'مخفی‌سازی رمز' : 'نمایش رمز'}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {/* Remember Me */}
        <div className="flex items-center justify-between pt-1 text-xs">
          <label className="flex items-center gap-2 cursor-pointer select-none text-slate-600 font-medium">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={e => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
            />
            <span>مرا به خاطر بسپار</span>
          </label>

          <span className="text-[11px] text-slate-400">احراز هویت سرورمحور RBAC</span>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs animate-shake">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-500" />
            <span className="font-semibold leading-relaxed">{error}</span>
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={busy}
          className="w-full h-11 sm:h-12 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 disabled:opacity-50 text-white font-bold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          {busy ? (
            <>
              <RefreshCw size={18} className="animate-spin" />
              <span>در حال اعتبارسنجی ورود...</span>
            </>
          ) : (
            <>
              <LockKeyhole size={18} />
              <span>{needsClaim ? 'تنظیم رمز اولیه و ورود به سامانه' : 'ورود به سامانه'}</span>
            </>
          )}
        </button>

        {needsClaim && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3 rounded-xl text-xs font-medium">
            برای این حساب کاربری هنوز رمزی تنظیم نشده است. یک رمز عبور جدید (حداقل ۸ کاراکتر شامل حروف و عدد) وارد کرده و دکمه ورود را بزنید.
          </div>
        )}

        {/* Alternative Authentication: Biometric / Fingerprint & Pattern Lock */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={handleBiometricLogin}
            disabled={busy}
            className="py-2.5 px-2.5 rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 hover:from-emerald-100 hover:to-teal-100 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-95"
            title="ورود با حسگر اثر انگشت یا Touch ID"
          >
            <Fingerprint size={16} className="text-emerald-700" />
            <span>ورود با اثر انگشت</span>
          </button>

          <button
            type="button"
            onClick={() => onSwitch('pattern')}
            disabled={busy}
            className="py-2.5 px-2.5 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 hover:from-blue-100 hover:to-indigo-100 border border-blue-200 text-blue-900 text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-95"
            title="ورود با اتصال ۹ نقطه الگوی تصویری"
          >
            <Grid3X3 size={16} className="text-blue-700" />
            <span>ورود با رسم الگو</span>
          </button>
        </div>

      </form>

      {/* Alternative Options: Bot Recovery, Register */}
      <div className="mt-6 pt-5 border-t border-slate-100 space-y-3">
        
        {/* Messenger Bot Recovery Button (Prominent) */}
        <button
          type="button"
          onClick={() => onSwitch('bot-recovery')}
          className="w-full p-3 rounded-xl bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 hover:from-blue-100 hover:to-purple-100 border border-blue-200 text-blue-900 transition-all flex items-center justify-between group cursor-pointer shadow-2xs"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Bot size={18} />
            </div>
            <div className="text-right">
              <div className="text-xs font-extrabold text-blue-950 flex items-center gap-1.5">
                <span>بازیابی حساب از طریق بات‌ها</span>
                <span className="text-[10px] bg-blue-600 text-white px-1.5 py-0.2 rounded font-mono font-bold">Bale / Telegram</span>
              </div>
              <p className="text-[10px] text-blue-700/80">بازیابی فوری رمز و نام کاربری با بات بله، تلگرام و روبیکا</p>
            </div>
          </div>
          <ArrowRight size={16} className="text-blue-500 group-hover:-translate-x-1 transition-transform rotate-180" />
        </button>

        {/* Secondary Links: Register & Security Questions */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold pt-1">
          <button
            type="button"
            onClick={() => onSwitch('register')}
            className="text-emerald-700 hover:text-emerald-900 flex items-center gap-1.5 py-1 px-2 rounded-lg hover:bg-emerald-50 transition-colors cursor-pointer"
          >
            <UserPlus size={15} />
            <span>ثبت‌نام کاربر جدید</span>
          </button>

          <button
            type="button"
            onClick={() => onSwitch('forgot-password')}
            className="text-slate-600 hover:text-slate-900 flex items-center gap-1.5 py-1 px-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <KeyRound size={15} />
            <span>بازیابی با سوالات امنیتی</span>
          </button>
        </div>

      </div>
    </AuthShell>
  );
};

/**
 * Bot Recovery Center (Bale, Telegram, Rubika & SMS)
 */
const BotRecoveryCenter = ({ onBack }: { onBack: () => void }) => {
  const [platform, setPlatform] = useState<'all' | 'bale' | 'telegram' | 'rubika'>('all');
  const [step, setStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [sentInfo, setSentInfo] = useState<{ username: string; message: string; testCode?: string } | null>(null);
  const { runWithLock, isLocked } = useSubmitLock();
  const busy = isLocked('bot-recovery');
  const [error, setError] = useState('');
  const otpRef = React.useRef<OtpVerificationHandle | null>(null);
  const pendingAuthResultRef = React.useRef<{ message?: string; finalizeSession?: () => any } | null>(null);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await runWithLock('bot-recovery', async () => {
      setError('');
      setOtpCode('');
      pendingAuthResultRef.current = null;
      if (!identifier.trim()) {
        setError('لطفاً نام کاربری یا شماره موبایل ثبت شده را وارد نمایید.');
        return;
      }

      try {
        const res = await sendBotRecoveryOtp(identifier.trim(), platform);
        setSentInfo(res);
        setStep(2);
        toast.success(res.message || 'کد بازیابی ارسال گردید.');
      } catch (err: any) {
        setError(formatAuthError(err, 'خطا در ارسال کد بازیابی'));
      }
    });
  };

  const verifyOtpWithServer = async (codeToVerify: string) => {
    setError('');
    if (!codeToVerify.trim() || codeToVerify.trim().length < 5) {
      const msg = 'لطفاً کد تایید ۵ رقمی را کامل وارد نمایید.';
      setError(msg);
      throw new Error(msg);
    }

    try {
      const usernameToVerify = sentInfo?.username || identifier.trim();
      const res = await verifyBotRecoveryAndResetPassword(
        usernameToVerify,
        codeToVerify.trim(),
        newPassword || undefined,
        { deferSession: true }
      );
      pendingAuthResultRef.current = res;
      return true;
    } catch (err: any) {
      const msg = formatAuthError(err, 'کد تایید نامعتبر یا منقضی شده است.');
      setError(msg);
      throw new Error(msg);
    }
  };

  const handleOtpSealed = () => {
    const result = pendingAuthResultRef.current;
    pendingAuthResultRef.current = null;
    toast.success(result?.message || 'هویت تایید شد!');
    if (result?.finalizeSession) {
      result.finalizeSession();
    } else {
      window.location.reload();
    }
  };

  const handleVerifyAndReset = async (e: React.FormEvent) => {
    e.preventDefault();
    await runWithLock('bot-recovery', async () => {
      setError('');
      if (!otpCode.trim() || otpCode.trim().length < 5) {
        setError('لطفاً کد تایید ۵ رقمی را کامل وارد نمایید.');
        return;
      }
      await otpRef.current?.triggerVerify(otpCode.trim());
    });
  };

  return (
    <AuthShell
      title="بازیابی حساب از طریق بات‌ها"
      subtitle={step === 1 ? "انتخاب پیام‌رسان و ارسال کد تایید ۵ رقمی" : "ورود کد تایید دریافتی و تعیین رمز عبور جدید"}
    >
      {step === 1 ? (
        <form onSubmit={handleSendCode} className="space-y-4">
          
          {/* Platform Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              پیام‌رسان مورد نظر جهت دریافت کد بازیابی:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setPlatform('all')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  platform === 'all'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <Sparkles size={16} />
                <span>همه بات‌ها / SMS</span>
              </button>

              <button
                type="button"
                onClick={() => setPlatform('bale')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  platform === 'bale'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-emerald-50/50 hover:bg-emerald-100/60 text-emerald-900 border-emerald-200'
                }`}
              >
                <div className="w-5 h-5 rounded-full bg-white text-emerald-700 font-bold flex items-center justify-center text-[11px]">
                  B
                </div>
                <span>بات بله (Bale)</span>
              </button>

              <button
                type="button"
                onClick={() => setPlatform('telegram')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  platform === 'telegram'
                    ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                    : 'bg-sky-50/50 hover:bg-sky-100/60 text-sky-900 border-sky-200'
                }`}
              >
                <Send size={15} />
                <span>بات تلگرام</span>
              </button>

              <button
                type="button"
                onClick={() => setPlatform('rubika')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  platform === 'rubika'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                    : 'bg-purple-50/50 hover:bg-purple-100/60 text-purple-900 border-purple-200'
                }`}
              >
                <div className="w-5 h-5 rounded-full bg-white text-purple-700 font-bold flex items-center justify-center text-[11px]">
                  R
                </div>
                <span>بات روبیکا</span>
              </button>
            </div>
          </div>

          {/* Identifier Input */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              نام کاربری یا شماره موبایل ثبت‌شده:
            </label>
            <input
              type="text"
              placeholder="مثال: admin یا 09121234567"
              dir="ltr"
              value={identifier}
              onChange={e => setIdentifier(e.target.value)}
              className="w-full h-11 sm:h-12 bg-slate-50 border border-slate-300 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 rounded-xl px-3.5 text-sm text-slate-900 outline-none transition-all text-left"
            />
            <span className="text-[11px] text-slate-400 mt-1 block">
              کد امنیتی ۵ رقمی به پیام‌رسان متصل به حساب شما ارسال خواهد شد.
            </span>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 sm:h-12 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy ? <RefreshCw size={16} className="animate-spin" /> : <Send size={16} />}
            <span>ارسال کد تایید به بات پیام‌رسان</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="w-full py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors"
          >
            بازگشت به فرم ورود
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyAndReset} className="space-y-4">
          
          <div className="bg-blue-50 border border-blue-200 p-3.5 rounded-xl text-xs text-blue-900 space-y-1">
            <div className="flex items-center justify-between font-bold">
              <span>کد به کاربر: {sentInfo?.username}</span>
              <span className="text-[10px] bg-blue-200 text-blue-800 px-2 py-0.5 rounded-full flex items-center gap-1 font-mono">
                <Clock size={11} /> اعتبار: ۵ دقیقه
              </span>
            </div>
            <p className="text-[11px] text-blue-700">
              {sentInfo?.message || 'کد ۵ رقمی ارسال گردید.'}
            </p>
            {sentInfo?.testCode && (
              <div className="mt-2 pt-2 border-t border-blue-200/80 flex items-center justify-between text-[11px]">
                <span className="text-slate-600">کد تایید (پیش‌نمایش تست):</span>
                <span className="font-mono font-black text-blue-900 bg-white px-2 py-0.5 rounded border border-blue-300 tracking-widest text-sm">
                  {sentInfo.testCode}
                </span>
              </div>
            )}
          </div>

          {/* Optional New Password (set before completing 5th digit for automatic OTP check) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              رمز عبور جدید (اختیاری - پیش از تکمیل کد وارد کنید):
            </label>
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                dir="ltr"
                placeholder="حداقل ۸ کاراکتر..."
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                className="w-full h-11 bg-slate-50 border border-slate-300 focus:border-blue-500 focus:bg-white rounded-xl pr-3.5 pl-10 font-mono text-xs text-slate-900 outline-none transition-all text-left"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword(!showNewPassword)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 p-1 cursor-pointer"
              >
                {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {/* OTP Verification V2 Stage */}
          <OtpVerificationInput
            ref={otpRef}
            length={5}
            value={otpCode}
            onChange={(val) => {
              setOtpCode(val);
              if (error) setError('');
            }}
            onVerify={verifyOtpWithServer}
            onSealed={handleOtpSealed}
            disabled={busy}
            error={error}
            label="کد تایید ۵ رقمی دریافتی از بات:"
          />

          <button
            type="submit"
            disabled={busy || otpCode.length < 5}
            className="w-full h-11 sm:h-12 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy ? <RefreshCw size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            <span>تایید کد و ورود به سامانه</span>
          </button>

          <div className="flex items-center justify-between text-xs pt-1">
            <button
              type="button"
              onClick={() => {
                setOtpCode('');
                setError('');
                pendingAuthResultRef.current = null;
                otpRef.current?.resetPhase();
                setStep(1);
              }}
              className="text-blue-600 hover:text-blue-800 font-bold cursor-pointer"
            >
              ارسال مجدد کد
            </button>
            <button
              type="button"
              onClick={onBack}
              className="text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
            >
              بازگشت به صفحه ورود
            </button>
          </div>

        </form>
      )}
    </AuthShell>
  );
};

/**
 * Forgot Username Screen
 */
const RecoverUsername = ({ onBack, onGoToBot }: { onBack: () => void; onGoToBot: () => void }) => {
  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [result, setResult] = useState<string[]>([]);
  const [error, setError] = useState('');
  const { runWithLock, isLocked } = useSubmitLock();
  const busy = isLocked('recover-username');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    await runWithLock('recover-username', async () => {
      setError('');
      if (!emailOrPhone.trim()) {
        setError('لطفاً شماره موبایل یا ایمیل را وارد نمایید.');
        return;
      }

      try {
        const matches = await recoverUsername(emailOrPhone.trim());
        setResult(matches);
        toast.success('نام کاربری با موفقیت شناسایی شد.');
      } catch (e: any) {
        setError(formatAuthError(e, 'حسابی با این مشخصات یافت نشد.'));
      }
    });
  };

  return (
    <AuthShell 
      title="بازیابی نام کاربری" 
      subtitle="شماره موبایل یا ایمیل ثبت‌شده خود را وارد کنید"
    >
      {result.length > 0 ? (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl text-xs text-emerald-950 space-y-2">
            <span className="font-bold block text-emerald-800">
              نام(های) کاربری یافت شده برای این مشخصات:
            </span>
            <div className="space-y-1.5 pt-1">
              {result.map(username => (
                <div key={username} className="bg-white p-2.5 rounded-xl border border-emerald-300 font-mono text-sm font-bold text-emerald-900 flex items-center justify-between">
                  <span>{username}</span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md font-sans">
                    فعال در سامانه
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button 
            type="button" 
            onClick={onBack} 
            className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all"
          >
            ورود با این نام کاربری
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              شماره موبایل یا ایمیل ثبت‌شده:
            </label>
            <input
              type="text"
              placeholder="09121234567 یا user@example.com"
              dir="ltr"
              value={emailOrPhone}
              onChange={e => setEmailOrPhone(e.target.value)}
              className="w-full h-11 sm:h-12 bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-xl px-3.5 text-sm outline-none text-left"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 sm:h-12 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2"
          >
            {busy ? <RefreshCw size={16} className="animate-spin" /> : <HelpCircle size={16} />}
            <span>یافتن نام کاربری</span>
          </button>

          <div className="pt-2 flex items-center justify-between text-xs font-bold">
            <button
              type="button"
              onClick={onGoToBot}
              className="text-blue-600 hover:text-blue-800 flex items-center gap-1"
            >
              <Bot size={14} />
              <span>بازیابی از طریق بات‌ها</span>
            </button>

            <button
              type="button"
              onClick={onBack}
              className="text-slate-500 hover:text-slate-800"
            >
              بازگشت به ورود
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
};

/**
 * Forgot Password Screen (Bot Recovery or Security Questions)
 */
const RecoverPassword = ({ onBack, onGoToBot }: { onBack: () => void; onGoToBot: () => void }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [username, setUsername] = useState('');
  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [a1, setA1] = useState('');
  const [a2, setA2] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const { runWithLock, isLocked } = useSubmitLock();
  const busy = isLocked('recover-password');

  const handleFetchQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    await runWithLock('recover-password', async () => {
      setError('');
      if (!username.trim()) {
        setError('لطفاً نام کاربری را وارد نمایید.');
        return;
      }

      try {
        const qs = await getUserSecurityQuestions(username.trim());
        setQ1(qs.q1);
        setQ2(qs.q2);
        setStep(2);
      } catch (e: any) {
        setError(formatAuthError(e, 'نام کاربری یافت نشد.'));
      }
    });
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    await runWithLock('recover-password', async () => {
      setError('');
      if (!a1.trim() || !a2.trim()) {
        setError('لطفاً به هر دو سوال امنیتی پاسخ دهید.');
        return;
      }
      if (!newPassword || newPassword.length < 8) {
        setError('رمز عبور جدید باید حداقل ۸ کاراکتر و شامل حروف و ارقام باشد.');
        return;
      }

      try {
        await recoverPassword(username.trim(), a1.trim(), a2.trim(), newPassword);
        toast.success('رمز عبور شما با موفقیت تغییر کرد ✨ اکنون می‌توانید وارد شوید.');
        onBack();
      } catch (e: any) {
        setError(formatAuthError(e, 'پاسخ سوالات امنیتی نادرست است.'));
      }
    });
  };

  return (
    <AuthShell
      title="بازیابی رمز عبور"
      subtitle={step === 1 ? "نام کاربری خود را وارد کنید" : "به سوالات امنیتی پاسخ دهید و رمز جدید را تعیین کنید"}
    >
      {step === 1 ? (
        <form onSubmit={handleFetchQuestions} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">نام کاربری:</label>
            <input
              type="text"
              placeholder="مثال: admin"
              dir="ltr"
              value={username}
              onChange={e => setUsername(e.target.value)}
              className="w-full h-11 sm:h-12 bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-xl px-3.5 text-sm outline-none text-left"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 sm:h-12 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy ? <RefreshCw size={16} className="animate-spin" /> : <KeyRound size={16} />}
            <span>ادامه و پاسخ به سوالات امنیتی</span>
          </button>

          {/* Quick Switch to Bot Recovery */}
          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onGoToBot}
              className="w-full p-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Bot size={15} className="text-blue-600" />
              <span>بازیابی آسان‌تر از طریق بات‌های پیام‌رسان (بله / تلگرام)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-800 pt-1"
          >
            بازگشت به فرم ورود
          </button>
        </form>
      ) : (
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div className="p-2.5 bg-slate-100 rounded-xl text-xs font-bold text-slate-700 text-center">
            حساب کاربری: <span className="font-mono text-emerald-800">{username}</span>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">سوال ۱: {q1}</label>
            <input
              type="text"
              placeholder="پاسخ سوال اول..."
              value={a1}
              onChange={e => setA1(e.target.value)}
              className="w-full h-11 bg-slate-50 border border-slate-300 focus:border-emerald-500 rounded-xl px-3.5 text-xs outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">سوال ۲: {q2}</label>
            <input
              type="text"
              placeholder="پاسخ سوال دوم..."
              value={a2}
              onChange={e => setA2(e.target.value)}
              className="w-full h-11 bg-slate-50 border border-slate-300 focus:border-emerald-500 rounded-xl px-3.5 text-xs outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">رمز عبور جدید:</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                placeholder="حداقل ۸ حرف و رقم..."
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                className="w-full h-11 bg-slate-50 border border-slate-300 focus:border-emerald-500 rounded-xl pr-3.5 pl-10 font-mono text-xs text-left outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 p-1"
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 sm:h-12 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy ? <RefreshCw size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            <span>تغییر رمز عبور و بازگشت</span>
          </button>

          <button
            type="button"
            onClick={() => setStep(1)}
            className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-800"
          >
            تغییر نام کاربری
          </button>
        </form>
      )}
    </AuthShell>
  );
};

/**
 * Register New User Screen
 */
const Register = ({ onBack }: { onBack: () => void }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [q1, setQ1] = useState('شهر تولد شما چیست؟');
  const [a1, setA1] = useState('');
  const [q2, setQ2] = useState('نام اولین مشاور املاک شما چیست؟');
  const [a2, setA2] = useState('');
  const [error, setError] = useState('');
  const { runWithLock, isLocked } = useSubmitLock();
  const busy = isLocked('register');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    await runWithLock('register', async () => {
      setError('');
      if (!username.trim()) return setError('نام کاربری الزامی است.');
      if (!password || password.length < 8) return setError('رمز عبور باید حداقل ۸ کاراکتر باشد.');
      if (!phone.trim()) return setError('شماره موبایل الزامی است.');

      try {
        await registerUser(username.trim(), password, email.trim(), phone.trim(), q1, a1, q2, a2);
        toast.success('ثبت‌نام با موفقیت انجام شد. حساب شما پس از تأیید مدیر فعال خواهد شد.');
        onBack();
      } catch (e: any) {
        setError(formatAuthError(e, 'خطا در ثبت‌نام کاربر.'));
      }
    });
  };

  return (
    <AuthShell title="ثبت‌نام کاربر جدید" subtitle="پس از ثبت‌نام، حساب شما جهت فعال‌سازی در کارتابل مدیر قرار می‌گیرد">
      <form onSubmit={submit} className="space-y-3.5 max-h-[65vh] overflow-y-auto px-1 pr-2 scrollbar-thin">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">نام کاربری (حروف لاتین و عدد):</label>
          <input
            type="text"
            dir="ltr"
            placeholder="مثال: agent_ahmadi"
            value={username}
            onChange={e => setUsername(e.target.value)}
            className="w-full h-11 bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs outline-none text-left"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">رمز عبور (حداقل ۸ حرف و رقم):</label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              dir="ltr"
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full h-11 bg-slate-50 border border-slate-300 rounded-xl pr-3 pl-10 text-xs outline-none text-left"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 p-1"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">شماره موبایل:</label>
            <input
              type="tel"
              dir="ltr"
              placeholder="0912..."
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className="w-full h-11 bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs outline-none text-left"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ایمیل (اختیاری):</label>
            <input
              type="email"
              dir="ltr"
              placeholder="user@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full h-11 bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs outline-none text-left"
            />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-3 space-y-2.5">
          <span className="text-[11px] font-bold text-slate-600 block">سوالات امنیتی (جهت بازیابی رمز در آینده):</span>
          
          <div>
            <input
              type="text"
              value={q1}
              onChange={e => setQ1(e.target.value)}
              className="w-full h-10 bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs outline-none mb-1 font-medium text-slate-700"
              placeholder="سوال اول"
            />
            <input
              type="text"
              value={a1}
              onChange={e => setA1(e.target.value)}
              placeholder="پاسخ سوال اول..."
              className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs outline-none"
              required
            />
          </div>

          <div>
            <input
              type="text"
              value={q2}
              onChange={e => setQ2(e.target.value)}
              className="w-full h-10 bg-slate-50 border border-slate-300 rounded-xl px-3 text-xs outline-none mb-1 font-medium text-slate-700"
              placeholder="سوال دوم"
            />
            <input
              type="text"
              value={a2}
              onChange={e => setA2(e.target.value)}
              placeholder="پاسخ سوال دوم..."
              className="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs outline-none"
              required
            />
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full h-11 sm:h-12 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
        >
          {busy ? <RefreshCw size={16} className="animate-spin" /> : <UserPlus size={16} />}
          <span>ثبت اطلاعات و ارسال به مدیر</span>
        </button>

        <button
          type="button"
          onClick={onBack}
          className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-800 py-1"
        >
          انصراف و بازگشت به ورود
        </button>
      </form>
    </AuthShell>
  );
};

/**
 * Universal Responsive Shell for Mobile Phones, Tablets, Laptops & PCs
 */
const AuthShell = ({ 
  title, 
  subtitle, 
  wide = false,
  children 
}: { 
  title: string; 
  subtitle?: string; 
  wide?: boolean;
  children?: React.ReactNode 
}) => {
  const settings = React.useContext(PublicConfigContext);
  const isGlass = isGlassEnvironment(settings as any);

  return (
    <div 
      dir="rtl" 
      className={`min-h-screen min-h-[100dvh] ${
        isGlass
          ? 'bg-gradient-to-br from-sky-950 via-slate-900 to-indigo-950'
          : 'bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950'
      } flex flex-col justify-center items-center p-3 sm:p-6 lg:p-8 pb-[calc(1rem+env(safe-area-inset-bottom))] font-sans transition-all selection:bg-emerald-500 selection:text-white`}
    >
      <div className={`w-full ${wide ? 'max-w-[920px]' : 'max-w-[460px] sm:max-w-[490px] md:max-w-[520px]'} mx-auto animate-fade-in`}>
        
        {/* Brand Header */}
        <div className="text-center mb-5 sm:mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-3xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-white shadow-xl shadow-emerald-500/20 mb-3 border-2 border-white/20">
            {settings?.logoBase64 ? (
              <img src={settings.logoBase64} alt="لوگو" className="w-9 h-9 object-contain" />
            ) : (
              <Building2 className="w-8 h-8 sm:w-9 sm:h-9" />
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
            {settings?.agencyName || 'سامانه مدیریت مشاورین املاک فراز'}
          </h2>
          <p className="text-xs text-emerald-300/80 mt-1 font-medium">
            نرم‌افزار جامع مدیریت قراردادها، فایلینگ، مالی و فاکتورها
          </p>
        </div>

        {/* Card Box */}
        <div className={`${
          isGlass
            ? 'bg-white/80 backdrop-blur-2xl border-white/60 shadow-[0_20px_50px_rgba(8,15,40,0.45)]'
            : 'bg-white/95 backdrop-blur-xl border-white/40 shadow-2xl'
        } rounded-3xl border p-5 sm:p-8 transition-all`}>
          <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-100">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200/60 shadow-xs">
              <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight leading-snug">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {children}
        </div>

        {/* Footer info */}
        <div className="mt-4 text-center text-[11px] text-slate-400 space-y-1">
          <p className="flex items-center justify-center gap-1">
            <span>سامانه امنیتی مشاور املاک</span>
            <span>·</span>
            <span>سازگار با انواع مرورگر و دستگاه‌های همراه</span>
          </p>
        </div>

      </div>
    </div>
  );
};
