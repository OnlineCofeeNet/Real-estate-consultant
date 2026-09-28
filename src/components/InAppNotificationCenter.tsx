import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { 
  Bell, 
  AlertTriangle, 
  Clock, 
  CheckCircle2, 
  ExternalLink, 
  CreditCard, 
  FileText, 
  X,
  ShieldAlert
} from 'lucide-react';
import { toPersianDigits, formatCurrency } from '../utils/format';
import moment from 'moment-jalaali';

export const InAppNotificationCenter: React.FC = () => {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const cheques = useLiveQuery(() => db.cheques.toArray()) || [];
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter due/bounced cheques
  const dueCheques = cheques.filter(ch => {
    if (ch.status === 'collected' || ch.status === 'returned') return false;
    if (!ch.dueDate) return false;
    const norm = ch.dueDate.replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]).trim();
    try {
      const diff = moment(norm, 'jYYYY/jMM/jDD').diff(moment().startOf('day'), 'days');
      return diff <= 7;
    } catch {
      return false;
    }
  });

  const bouncedCheques = cheques.filter(ch => ch.status === 'bounced');

  // Filter expiring contracts (endDate within 15 days)
  const expiringContracts = contracts.filter(c => {
    if (c.status !== 'completed' && c.status !== 'party1_paid') return false;
    if (!c.endDate) return false;
    const norm = c.endDate.replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]).trim();
    try {
      const diff = moment(norm, 'jYYYY/jMM/jDD').diff(moment().startOf('day'), 'days');
      return diff >= 0 && diff <= 15;
    } catch {
      return false;
    }
  });

  const totalAlertsCount = dueCheques.length + bouncedCheques.length + expiringContracts.length;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`relative p-2 rounded-xl border transition-all flex items-center justify-center ${
          totalAlertsCount > 0
            ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100 shadow-2xs'
            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
        }`}
        title="مرکز اعلان‌ها و هشدارهای سررسید چک و قراردادها"
      >
        <Bell size={16} className={totalAlertsCount > 0 ? 'text-rose-600 animate-pulse' : 'text-slate-600'} />
        {totalAlertsCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-rose-600 text-white font-bold text-[10px] w-4 h-4 rounded-full flex items-center justify-center shadow-xs">
            {toPersianDigits(totalAlertsCount)}
          </span>
        )}
      </button>

      {isOpen && (
        <div 
          className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden flex flex-col max-h-[80vh] animate-in fade-in zoom-in-95 duration-150"
          dir="rtl"
        >
          {/* Header */}
          <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert size={16} className="text-rose-400" />
              <span className="font-bold text-xs">مرکز اعلان‌های درون‌برنامه‌ای</span>
            </div>
            <span className="text-[11px] bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded-full font-bold">
              {toPersianDigits(totalAlertsCount)} مورد
            </span>
          </div>

          {/* Alerts List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-2 divide-y divide-slate-100">
            {totalAlertsCount === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <CheckCircle2 size={32} className="text-emerald-500" />
                <span>هیچ هشدار مالی یا سررسید چکی وجود ندارد.</span>
              </div>
            ) : (
              <>
                {/* Cheques */}
                {dueCheques.map(ch => (
                  <div 
                    key={`ch-${ch.id}`}
                    onClick={() => {
                      setIsOpen(false);
                      navigate('/accounting?tab=cheques');
                    }}
                    className="p-2.5 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                      <CreditCard size={15} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-xs">
                        <strong className="text-slate-800 truncate">{ch.bankName} - {ch.issuerName}</strong>
                        <span className="text-rose-600 font-bold font-mono">{formatCurrency(ch.amount)} ت</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center justify-between">
                        <span>سررسید: {toPersianDigits(ch.dueDate)}</span>
                        <span className="text-rose-700 font-bold">در انتظار وصول</span>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Expiring Contracts */}
                {expiringContracts.map(c => (
                  <div 
                    key={`c-${c.id}`}
                    onClick={() => {
                      setIsOpen(false);
                      navigate('/contracts');
                    }}
                    className="p-2.5 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                      <FileText size={15} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-xs">
                        <strong className="text-slate-800 truncate">قرارداد {toPersianDigits(c.contractNumber)}</strong>
                        <span className="text-amber-600 font-bold text-[10px]">انقضای موعد</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        <span>پایان: {toPersianDigits(c.endDate || '')}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>

          {/* Footer */}
          <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-center">
            <Link
              to="/accounting?tab=cheques"
              onClick={() => setIsOpen(false)}
              className="text-xs text-rose-600 hover:text-rose-800 font-bold inline-flex items-center gap-1"
            >
              <span>مشاهده و مدیریت کامل چک‌ها در حسابداری</span>
              <ExternalLink size={12} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};
