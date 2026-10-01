import React from 'react';
import { 
  AlertTriangle, 
  ExternalLink, 
  X, 
  User, 
  Phone, 
  UserCheck, 
  MapPin, 
  Hash, 
  Building2, 
  ShieldAlert,
  ArrowRight
} from 'lucide-react';
import type { Property } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  matchedProperty: Property | null;
  reasons: string[];
  onViewExisting: (propertyId: number) => void;
  onForceSubmit?: () => void;
  canForceSubmit?: boolean;
}

export const DuplicatePropertyAlertModal: React.FC<Props> = ({
  isOpen,
  onClose,
  matchedProperty,
  reasons,
  onViewExisting,
  onForceSubmit,
  canForceSubmit = true
}) => {
  if (!isOpen || !matchedProperty) return null;

  const agentName = matchedProperty.registeredByAgentName || 'مدیریت سامانه / مشاور املاک';
  const agentPhone = matchedProperty.registeredByAgentPhone || '—';
  const ownerName = matchedProperty.ownerName || 'نامشخص';
  const ownerPhone = matchedProperty.ownerPhone || '—';
  const residentName = matchedProperty.residentName || 'ثبت‌نشده';
  const residentPhone = matchedProperty.residentPhone || '—';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full border-2 border-rose-400 overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        
        {/* Header with High-Visibility Duplicate Warning */}
        <div className="bg-gradient-to-r from-rose-600 via-rose-700 to-amber-700 p-5 text-white flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0 shadow-inner">
              <ShieldAlert size={28} className="text-white animate-pulse" />
            </div>
            <div>
              <h3 className="text-lg font-black tracking-tight flex items-center gap-2">
                <span>هشدار: ملک تکراری شناسایی شد!</span>
              </h3>
              <p className="text-xs text-rose-100 mt-1">
                از ثبت پرونده تکراری در سامانه به دلیل یکسانی پارامترهای شناسایی جلوگیری شد.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          
          {/* Reasons List */}
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 space-y-2">
            <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
              <AlertTriangle size={15} className="text-rose-600 shrink-0" />
              <span>دلایل تشخیص ملک تکراری بر اساس فیلترهای هوشمند:</span>
            </div>
            <ul className="space-y-1.5 pr-4 list-disc text-xs text-rose-800">
              {reasons.map((reason, idx) => (
                <li key={idx} className="font-semibold leading-relaxed">
                  {reason}
                </li>
              ))}
            </ul>
          </div>

          {/* Existing Registered Property Card (کادر خطای مشخصات ملک ثبت‌شده) */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                <Building2 size={16} className="text-sky-600" />
                <span>مشخصات ملک ثبت‌شده قبلی در سیستم</span>
              </span>
              <span className="text-[11px] font-mono font-bold bg-sky-100 text-sky-800 px-2 py-0.5 rounded-md border border-sky-200">
                شناسه: {matchedProperty.code || 'نامشخص'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              
              {/* کد ملک */}
              <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center gap-2">
                <Hash size={16} className="text-slate-400 shrink-0" />
                <div>
                  <div className="text-[10px] text-slate-500 font-bold">کد یکتای ملک:</div>
                  <div className="font-mono font-bold text-slate-800">{matchedProperty.code || '—'}</div>
                </div>
              </div>

              {/* عنوان ملک */}
              <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center gap-2">
                <Building2 size={16} className="text-slate-400 shrink-0" />
                <div className="truncate">
                  <div className="text-[10px] text-slate-500 font-bold">عنوان ملک ثبت‌شده:</div>
                  <div className="font-bold text-slate-800 truncate">{matchedProperty.title}</div>
                </div>
              </div>

              {/* شخص مالک */}
              <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center gap-2">
                <User size={16} className="text-indigo-500 shrink-0" />
                <div>
                  <div className="text-[10px] text-slate-500 font-bold">مالک ملک:</div>
                  <div className="font-bold text-slate-800">{ownerName}</div>
                  <div className="text-[10px] text-slate-500 font-mono" dir="ltr">{ownerPhone}</div>
                </div>
              </div>

              {/* شخص ساکن */}
              <div className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center gap-2">
                <UserCheck size={16} className="text-purple-500 shrink-0" />
                <div>
                  <div className="text-[10px] text-slate-500 font-bold">ساکن ملک:</div>
                  <div className="font-bold text-slate-800">{residentName}</div>
                  <div className="text-[10px] text-slate-500 font-mono" dir="ltr">{residentPhone}</div>
                </div>
              </div>

              {/* شخص و مباشر ثبت‌کننده */}
              <div className="sm:col-span-2 bg-emerald-50/80 p-2.5 rounded-lg border border-emerald-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserCheck size={18} className="text-emerald-700 shrink-0" />
                  <div>
                    <div className="text-[10px] text-emerald-800 font-bold">شخص / مباشر ثبت‌کننده در سیستم:</div>
                    <div className="font-bold text-emerald-950 text-xs mt-0.5">{agentName}</div>
                  </div>
                </div>
                {agentPhone && agentPhone !== '—' && (
                  <a
                    href={`tel:${agentPhone}`}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-1 rounded-md transition flex items-center gap-1 shadow-2xs"
                  >
                    <Phone size={12} />
                    <span>{agentPhone}</span>
                  </a>
                )}
              </div>

              {/* آدرس یا محله */}
              {matchedProperty.address && (
                <div className="sm:col-span-2 bg-white p-2.5 rounded-lg border border-slate-200 flex items-start gap-2">
                  <MapPin size={16} className="text-rose-500 shrink-0 mt-0.5" />
                  <div className="text-slate-600">
                    <span className="font-bold text-slate-700">موقعیت و آدرس: </span>
                    <span>{matchedProperty.address}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-500 text-center">
            جهت جلوگیری از بروز تداخل اطلاعات و دوباره‌کاری مشاوران، لطفاً روی لینک زیر کلیک کنید تا ملک اصلی را مشاهده و اطلاعات آن را تکمیل نمایید.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="p-4 bg-slate-100 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-200 text-xs font-bold transition flex items-center justify-center gap-1.5"
          >
            <ArrowRight size={15} />
            <span>انصراف و اصلاح مشخصات</span>
          </button>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {canForceSubmit && onForceSubmit && (
              <button
                type="button"
                onClick={onForceSubmit}
                className="px-3 py-2 rounded-xl text-rose-700 hover:bg-rose-100 border border-rose-300 text-xs font-bold transition"
                title="فقط برای موارد استثنایی مانند ثبت واحد مجزا در همان پلاک"
              >
                ثبت با مسئولیت مدیر
              </button>
            )}

            {matchedProperty.id && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewExisting(matchedProperty.id!);
                }}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-md transition flex items-center justify-center gap-2"
              >
                <ExternalLink size={15} />
                <span>مشاهده و ویرایش ملک ثبت‌شده</span>
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
