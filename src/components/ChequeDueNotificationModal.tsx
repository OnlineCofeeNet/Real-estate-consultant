import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { ChequeRecord } from '../types';
import { toPersianDigits, formatCurrency } from '../utils/format';
import { 
  BellRing, 
  AlertTriangle, 
  Calendar, 
  CreditCard, 
  Clock, 
  CheckCircle2, 
  X, 
  ArrowLeft, 
  ExternalLink,
  ShieldAlert,
  ChevronLeft
} from 'lucide-react';
import moment from 'moment-jalaali';

export const ChequeDueNotificationModal: React.FC = () => {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const cheques = useLiveQuery(() => db.cheques.toArray()) || [];

  // Parse today in Jalali
  const todayJalali = moment().format('jYYYY/jMM/jDD');

  // Filter cheques that are in collection or bounced, and due today or within next 7 days, or overdue
  const dueCheques = useMemo(() => {
    return cheques.filter(ch => {
      if (ch.status === 'collected' || ch.status === 'returned') return false;
      if (!ch.dueDate) return false;

      // Clean digits
      const normDueDate = ch.dueDate
        .replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
        .trim();

      try {
        const dueMoment = moment(normDueDate, 'jYYYY/jMM/jDD');
        const nowMoment = moment();
        const diffDays = dueMoment.diff(nowMoment, 'days');

        // Check if overdue (diffDays < 0) or due within 7 days (0 <= diffDays <= 7)
        return diffDays <= 7;
      } catch (e) {
        return normDueDate <= todayJalali;
      }
    });
  }, [cheques, todayJalali]);

  useEffect(() => {
    // Show only once per browser session if due cheques exist
    const hasShownThisSession = sessionStorage.getItem('cheque_notification_shown');
    if (!hasShownThisSession && dueCheques.length > 0) {
      const timer = setTimeout(() => {
        setIsOpen(true);
        sessionStorage.setItem('cheque_notification_shown', 'true');
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [dueCheques.length]);

  if (!isOpen || dueCheques.length === 0) return null;

  const totalAmount = dueCheques.reduce((sum, ch) => sum + (Number(ch.amount) || 0), 0);
  const overdueCount = dueCheques.filter(ch => {
    try {
      return moment(ch.dueDate, 'jYYYY/jMM/jDD').isBefore(moment(), 'day');
    } catch {
      return false;
    }
  }).length;

  const handleGoToAccounting = () => {
    setIsOpen(false);
    navigate('/accounting?tab=cheques');
  };

  const getChequeDueBadge = (dueDate: string) => {
    try {
      const normDueDate = dueDate.replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]).trim();
      const dueMoment = moment(normDueDate, 'jYYYY/jMM/jDD');
      const nowMoment = moment().startOf('day');
      const diff = dueMoment.diff(nowMoment, 'days');

      if (diff < 0) {
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-200">
            <AlertTriangle size={12} />
            {toPersianDigits(Math.abs(diff))} روز گذشته (معوق)
          </span>
        );
      } else if (diff === 0) {
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300 animate-pulse">
            <Clock size={12} />
            سررسید امروز
          </span>
        );
      } else if (diff === 1) {
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full border border-blue-200">
            سررسید فردا
          </span>
        );
      } else {
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200">
            {toPersianDigits(diff)} روز مانده
          </span>
        );
      }
    } catch {
      return <span className="text-[11px] text-slate-500">{dueDate}</span>;
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200" 
      dir="rtl"
    >
      <div 
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-600 via-rose-500 to-amber-600 p-5 text-white flex items-start justify-between relative overflow-hidden">
          <div className="absolute -left-10 -bottom-10 w-36 h-36 bg-white/10 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center gap-3.5 relative z-10">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center border border-white/30 shadow-inner shrink-0">
              <BellRing size={26} className="text-white animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold">هشدار سررسید چک‌های حسابداری</h2>
                <span className="bg-white/25 text-white text-xs px-2.5 py-0.5 rounded-full font-bold">
                  {toPersianDigits(dueCheques.length)} فقره چک
                </span>
              </div>
              <p className="text-xs text-rose-100 mt-1">
                اطلاع‌رسانی لحظه ورود به برنامه جهت جلوگیری از تأخیر در وصول یا برگشت چک‌ها
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors relative z-10"
            title="بستن پنجره اعلان"
          >
            <X size={19} />
          </button>
        </div>

        {/* Overview Stats Bar */}
        <div className="bg-rose-50/80 border-b border-rose-100 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-rose-900 font-medium">
            <ShieldAlert size={16} className="text-rose-600" />
            <span>مجموع مبلغ چک‌های در آستانه سررسید:</span>
            <span className="font-bold text-rose-700 font-mono text-sm">
              {formatCurrency(totalAmount)} تومان
            </span>
          </div>
          {overdueCount > 0 && (
            <div className="text-rose-700 bg-rose-200/70 border border-rose-300 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5">
              <AlertTriangle size={13} />
              <span>{toPersianDigits(overdueCount)} چک موعد گذشته</span>
            </div>
          )}
        </div>

        {/* Cheques List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {dueCheques.map(cheque => (
            <div 
              key={cheque.id} 
              className="p-3.5 rounded-2xl border border-slate-200 hover:border-rose-300 bg-white hover:bg-slate-50/60 shadow-2xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  cheque.type === 'receivable' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                }`}>
                  <CreditCard size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-800 text-sm">{cheque.bankName}</span>
                    <span className="text-xs text-slate-500 font-mono">
                      شماره: {toPersianDigits(cheque.chequeNumber || '---')}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                      cheque.type === 'receivable' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}>
                      {cheque.type === 'receivable' ? 'چک دریافتی' : 'چک پرداختی'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                    {cheque.sayadNumber && (
                      <span className="text-[11px] text-slate-500 font-mono">
                        صیادی: {toPersianDigits(cheque.sayadNumber)}
                      </span>
                    )}
                    <span>صادرکننده: <strong className="text-slate-700">{cheque.issuerName || '---'}</strong></span>
                    <span>گیرنده: <strong className="text-slate-700">{cheque.recipientName || 'املاک'}</strong></span>
                  </div>
                </div>
              </div>

              <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100">
                <div className="font-bold font-mono text-sm text-slate-900">
                  {formatCurrency(cheque.amount)} تومان
                </div>
                <div className="mt-1">
                  {getChequeDueBadge(cheque.dueDate)}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-200 font-medium text-xs transition-colors"
          >
            متوجه شدم، بستن اعلان
          </button>
          
          <button
            type="button"
            onClick={handleGoToAccounting}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-600/20 flex items-center justify-center gap-2 transition-all"
          >
            <span>مدیریت چک‌ها در بخش حسابداری</span>
            <ChevronLeft size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};
