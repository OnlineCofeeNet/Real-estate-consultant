import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  User,
  Phone,
  Shield,
  Save,
  Upload,
  Trash2,
  ShieldCheck,
  Code2,
  Building2,
  Briefcase,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { getSession, getMyProfile, updateMyProfile, formatAuthError } from '../services/auth';
import toast from 'react-hot-toast';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { normalizeOptionalPhone, normalizeOptionalString, normalizeRequiredString } from '../utils/payloadNormalizer';

export const AVATAR_PRESETS = [
  { id: 'preset:emerald', label: 'سبز', bg: 'bg-emerald-600 text-white', Icon: User },
  { id: 'preset:indigo', label: 'نیلی', bg: 'bg-indigo-600 text-white', Icon: Code2 },
  { id: 'preset:sky', label: 'آبی', bg: 'bg-sky-600 text-white', Icon: Building2 },
  { id: 'preset:amber', label: 'طلایی', bg: 'bg-amber-600 text-white', Icon: Briefcase },
  { id: 'preset:rose', label: 'زرشکی', bg: 'bg-rose-600 text-white', Icon: ShieldCheck },
  { id: 'preset:slate', label: 'ذغالی', bg: 'bg-slate-700 text-white', Icon: Sparkles },
] as const;

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', { box: string; icon: number; text: string }> = {
  xs: { box: 'w-6 h-6', icon: 12, text: 'text-[10px]' },
  sm: { box: 'w-8 h-8', icon: 15, text: 'text-xs' },
  md: { box: 'w-10 h-10', icon: 18, text: 'text-sm' },
  lg: { box: 'w-16 h-16', icon: 28, text: 'text-xl' },
};

export const UserAvatarBadge: React.FC<{
  avatar?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ avatar, name = '', size = 'sm', className = '' }) => {
  const s = SIZE_CLASSES[size];
  const cleanAvatar = (avatar || '').trim();

  if (cleanAvatar.startsWith('data:image/') && !cleanAvatar.startsWith('data:image/svg+xml')) {
    return (
      <div className={`${s.box} rounded-full overflow-hidden border border-slate-200 bg-slate-100 shrink-0 shadow-2xs ${className}`}>
        <img src={cleanAvatar} alt={name || 'آواتار کاربر'} className="w-full h-full object-cover" />
      </div>
    );
  }

  const preset = AVATAR_PRESETS.find((p) => p.id === cleanAvatar);
  if (preset) {
    const PresetIcon = preset.Icon;
    return (
      <div className={`${s.box} rounded-full flex items-center justify-center shrink-0 shadow-2xs ${preset.bg} ${className}`}>
        <PresetIcon size={s.icon} />
      </div>
    );
  }

  const initial = (name.trim().charAt(0) || 'ک').toUpperCase();
  return (
    <div className={`${s.box} rounded-full bg-emerald-600 text-white flex items-center justify-center font-black shrink-0 shadow-2xs ${s.text} ${className}`}>
      {initial}
    </div>
  );
};

async function resizeAvatarImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('فقط فایل‌های تصویری مجاز (PNG، JPG، WebP) پشتیبانی می‌شوند.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('حجم تصویر انتخابی نباید بیش از ۵ مگابایت باشد.');
  }

  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خطا در خواندن فایل تصویر.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('فایل انتخاب‌شده یک تصویر معتبر نیست.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('مرورگر امکان پردازش تصویر را ندارد.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const UserProfileModal = ({ onClose }: { onClose: () => void }) => {
  const session = getSession();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState(session?.displayName || session?.username || '');
  const [avatar, setAvatar] = useState(session?.avatar || '');
  const [phone, setPhone] = useState('');
  const [q1, setQ1] = useState('');
  const [a1, setA1] = useState('');
  const [q2, setQ2] = useState('');
  const [a2, setA2] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { isLocked, runWithLock } = useSubmitLock();

  useEffect(() => {
    if (!session) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getMyProfile()
      .then((u) => {
        setDisplayName(u.displayName || session.displayName || u.username || '');
        setAvatar(u.avatar ?? session.avatar ?? '');
        setPhone(u.phone || '');
        setQ1(u.securityQuestion1 || '');
        setQ2(u.securityQuestion2 || '');
      })
      .catch(() => {
        toast.error('خطا در دریافت اطلاعات فعلی پروفایل');
      })
      .finally(() => setLoading(false));
  }, [session?.userId]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await resizeAvatarImage(file);
      setAvatar(dataUrl);
      toast.success('تصویر آواتار آماده ذخیره است');
    } catch (err: any) {
      toast.error(err?.message || 'خطا در بارگذاری تصویر آواتار');
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    void runWithLock('save-profile', async () => {
      const cleanName = normalizeRequiredString(displayName);
      const cleanPhone = normalizeOptionalPhone(phone);
      const cleanQ1 = normalizeRequiredString(q1);
      const cleanQ2 = normalizeRequiredString(q2);

      if (cleanName.length < 2) {
        toast.error('نام و نام خانوادگی باید حداقل ۲ کاراکتر باشد');
        return;
      }
      if (!cleanPhone) {
        toast.error('شماره تلفن همراه معتبر وارد نمایید');
        return;
      }
      if (cleanQ1.length < 3 || cleanQ2.length < 3) {
        toast.error('متن هر دو سوال امنیتی الزامی است');
        return;
      }

      setSaving(true);
      try {
        await updateMyProfile({
          displayName: cleanName,
          avatar,
          phone: cleanPhone,
          securityQuestion1: cleanQ1,
          securityAnswer1: normalizeOptionalString(a1) || undefined,
          securityQuestion2: cleanQ2,
          securityAnswer2: normalizeOptionalString(a2) || undefined,
        });
        toast.success('پروفایل و تنظیمات امنیتی با موفقیت ذخیره شد');
        onClose();
      } catch (err: any) {
        toast.error(formatAuthError(err, 'خطا در ذخیره پروفایل'));
      } finally {
        setSaving(false);
      }
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[120] flex items-center justify-center p-4" dir="rtl">
      <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
          <h3 className="font-black text-slate-800 text-base sm:text-lg flex items-center gap-2">
            <User className="text-emerald-600" size={20} />
            پروفایل کاربری و تنظیمات امنیتی
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 transition-colors p-1.5 rounded-xl hover:bg-slate-200/70 cursor-pointer"
            title="بستن"
          >
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <div className="p-10 flex flex-col items-center justify-center gap-3 text-slate-500 text-xs">
            <RefreshCw size={24} className="animate-spin text-emerald-600" />
            <span>در حال بارگذاری اطلاعات پروفایل...</span>
          </div>
        ) : (
          <form onSubmit={save} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
              {/* Avatar Selection Section */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <label className="block text-xs font-extrabold text-slate-700">آواتار پروفایل</label>
                <div className="flex flex-wrap items-center gap-4">
                  <UserAvatarBadge avatar={avatar} name={displayName || session?.username} size="lg" />

                  <div className="flex-1 min-w-[200px] space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                      >
                        <Upload size={14} />
                        <span>انتخاب تصویر</span>
                      </button>
                      {avatar && (
                        <button
                          type="button"
                          onClick={() => setAvatar('')}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Trash2 size={13} />
                          <span>حذف آواتار</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] text-slate-500 ml-1">یا آواتار آماده:</span>
                      {AVATAR_PRESETS.map((preset) => {
                        const Icon = preset.Icon;
                        const active = avatar === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setAvatar(preset.id)}
                            title={preset.label}
                            className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${preset.bg} ${
                              active ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : 'opacity-80 hover:opacity-100'
                            }`}
                          >
                            <Icon size={13} />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <User size={14} className="text-emerald-600" />
                  <span>نام و نام خانوادگی</span>
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="مثال: علی محمدی"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:bg-white transition-colors bg-slate-50"
                />
              </div>

              {/* Mobile Phone */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Phone size={14} className="text-emerald-600" />
                  <span>شماره تلفن همراه</span>
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09123456789"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:bg-white transition-colors bg-slate-50 font-mono"
                  dir="ltr"
                />
              </div>

              {/* Security Questions */}
              <div className="bg-blue-50/80 border border-blue-100 text-blue-800 text-[11px] p-3 rounded-xl leading-relaxed">
                از شماره تلفن همراه و سوالات امنیتی برای بازیابی حساب و احراز هویت استفاده می‌شود.
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                    <Shield size={14} className="text-indigo-600" />
                    <span>سوال امنیتی اول</span>
                  </label>
                  <input
                    required
                    value={q1}
                    onChange={(e) => setQ1(e.target.value)}
                    placeholder="مثال: نام شهر تولد شما؟"
                    className="w-full border border-slate-200 rounded-xl px-4 py-2 text-sm outline-none focus:border-emerald-500 focus:bg-white transition-colors bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    پاسخ سوال اول (برای عدم تغییر، خالی بگذارید)
                  </label>
                  <input
                    value={a1}
                    onChange={(e) => setA1(e.target.value)}
                    placeholder="پاسخ جدید..."
                    className="w-full border border-slate-200 rounded-xl px-4 py-2 text-sm outline-none focus:border-emerald-500 focus:bg-white transition-colors bg-slate-50"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                    <Shield size={14} className="text-indigo-600" />
                    <span>سوال امنیتی دوم</span>
                  </label>
                  <input
                    required
                    value={q2}
                    onChange={(e) => setQ2(e.target.value)}
                    placeholder="مثال: نام معلم کلاس اول؟"
                    className="w-full border border-slate-200 rounded-xl px-4 py-2 text-sm outline-none focus:border-emerald-500 focus:bg-white transition-colors bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    پاسخ سوال دوم (برای عدم تغییر، خالی بگذارید)
                  </label>
                  <input
                    value={a2}
                    onChange={(e) => setA2(e.target.value)}
                    placeholder="پاسخ جدید..."
                    className="w-full border border-slate-200 rounded-xl px-4 py-2 text-sm outline-none focus:border-emerald-500 focus:bg-white transition-colors bg-slate-50"
                  />
                </div>
              </div>
            </div>

            {/* Footer with Save & Close and Close */}
            <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/80 flex items-center gap-2.5 shrink-0">
              <button
                type="submit"
                disabled={saving || isLocked('save-profile')}
                className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm shadow-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save size={16} />
                <span>{saving || isLocked('save-profile') ? 'در حال ذخیره...' : 'ذخیره و بستن'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl font-bold text-sm transition-colors cursor-pointer"
              >
                بستن
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
