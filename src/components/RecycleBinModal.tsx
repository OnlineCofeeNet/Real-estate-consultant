import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { restoreFromTrash, permanentlyDeleteFromTrash, emptyAllTrash } from '../utils/trashService';
import { Trash2, RotateCcw, AlertTriangle, X, FileText, Users, Building2, CreditCard, DollarSign, Clock, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useSubmitLock } from '../hooks/useSubmitLock';

interface RecycleBinModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultFilter?: string;
}

export const RecycleBinModal: React.FC<RecycleBinModalProps> = ({ isOpen, onClose, defaultFilter = 'all' }) => {
  const [filterType, setFilterType] = useState<string>(defaultFilter);
  const deletedItems = useLiveQuery(() => db.deletedItems.orderBy('deletedAt').reverse().toArray()) || [];
  const { isLocked, runWithLock } = useSubmitLock();

  if (!isOpen) return null;

  const filtered = filterType === 'all' 
    ? deletedItems 
    : deletedItems.filter(item => item.itemType === filterType);

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'contract': return { label: 'قرارداد / فاکتور', icon: <FileText size={14} className="text-emerald-500" />, bg: 'bg-emerald-50 text-emerald-700' };
      case 'customer': return { label: 'مشتری', icon: <Users size={14} className="text-blue-500" />, bg: 'bg-blue-50 text-blue-700' };
      case 'property': return { label: 'ملک / فایل', icon: <Building2 size={14} className="text-purple-500" />, bg: 'bg-purple-50 text-purple-700' };
      case 'request': return { label: 'درخواست ملک', icon: <Building2 size={14} className="text-amber-500" />, bg: 'bg-amber-50 text-amber-700' };
      case 'cheque': return { label: 'چک صیادی', icon: <CreditCard size={14} className="text-amber-500" />, bg: 'bg-amber-50 text-amber-700' };
      case 'expense': return { label: 'هزینه جاری', icon: <DollarSign size={14} className="text-rose-500" />, bg: 'bg-rose-50 text-rose-700' };
      default: return { label: 'داده عمومی', icon: <Trash2 size={14} className="text-slate-500" />, bg: 'bg-slate-50 text-slate-700' };
    }
  };

  const handleEmptyTrash = () => runWithLock('empty-trash', async () => {
    if (deletedItems.length === 0) return;
    if (window.confirm('آیا از تخلیه کامل سطل زباله و حذف دائمی تمام اقلام اطمینان دارید؟ این عملیات غیرقابل بازگشت است.')) {
      await emptyAllTrash();
    }
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in" dir="rtl">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-slate-800 text-amber-400">
              <Trash2 size={20} />
            </span>
            <div>
              <h2 className="text-base font-bold">سطل بازیافت و بازیابی اطلاعات</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                امکان بازیابی یا حذف دائمی قراردادها، مشتریان، املاک و اسناد مالی حذف شده ({deletedItems.length} مورد)
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Filter Pills & Actions */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 text-xs font-medium">
            <button
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${filterType === 'all' ? 'bg-slate-900 text-white font-bold' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}
            >
              همه ({deletedItems.length})
            </button>
            <button
              onClick={() => setFilterType('contract')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${filterType === 'contract' ? 'bg-emerald-600 text-white font-bold' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}
            >
              قراردادها ({deletedItems.filter(i => i.itemType === 'contract').length})
            </button>
            <button
              onClick={() => setFilterType('customer')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${filterType === 'customer' ? 'bg-blue-600 text-white font-bold' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}
            >
              مشتریان ({deletedItems.filter(i => i.itemType === 'customer').length})
            </button>
            <button
              onClick={() => setFilterType('property')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${filterType === 'property' ? 'bg-purple-600 text-white font-bold' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}
            >
              فایل‌های ملک ({deletedItems.filter(i => i.itemType === 'property').length})
            </button>
            <button
              onClick={() => setFilterType('cheque')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${filterType === 'cheque' ? 'bg-amber-600 text-white font-bold' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}
            >
              چک‌ها ({deletedItems.filter(i => i.itemType === 'cheque').length})
            </button>
            <button
              onClick={() => setFilterType('expense')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${filterType === 'expense' ? 'bg-rose-600 text-white font-bold' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}
            >
              هزینه‌ها ({deletedItems.filter(i => i.itemType === 'expense').length})
            </button>
          </div>

          {deletedItems.length > 0 && (
            <button
              onClick={handleEmptyTrash}
              disabled={isLocked('empty-trash')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold transition-colors disabled:opacity-50"
            >
              <Trash2 size={13} />
              {isLocked('empty-trash') ? 'در حال تخلیه...' : 'تخلیه کامل سطل زباله'}
            </button>
          )}
        </div>

        {/* Content list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 text-emerald-500 flex items-center justify-center">
                <ShieldCheck size={28} />
              </div>
              <h3 className="font-bold text-slate-700 text-sm">سطل بازیافت خالی است</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                هیچ موردی در این دسته‌بندی حذف نشده است. هر زمان قراردادی، ملکی یا مشتری‌ای را حذف کنید، ابتدا به اینجا منتقل می‌شود تا در صورت نیاز به آسانی قابل بازیابی باشد.
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const meta = getTypeLabel(item.itemType);
              const dateStr = new Date(item.deletedAt).toLocaleString('fa-IR');

              return (
                <div 
                  key={item.id}
                  className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-shadow shadow-2xs"
                >
                  <div className="flex items-start gap-3">
                    <span className={`p-2 rounded-xl shrink-0 mt-0.5 ${meta.bg}`}>
                      {meta.icon}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-800">{item.itemTitle}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${meta.bg}`}>
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
                        <span className="flex items-center gap-1">
                          <Clock size={12} />
                          زمان حذف: {dateStr}
                        </span>
                        {item.itemId && (
                          <span>شناسه اصلی: #{item.itemId}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      disabled={isLocked(`restore-${item.id}`) || isLocked(`delete-${item.id}`)}
                      onClick={() => runWithLock(`restore-${item.id}`, () => restoreFromTrash(item.id!))}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs disabled:opacity-50"
                      title="بازیابی و برگرداندن به سامانه"
                    >
                      <RotateCcw size={14} />
                      {isLocked(`restore-${item.id}`) ? 'در حال بازیابی...' : 'بازیابی'}
                    </button>
                    <button
                      disabled={isLocked(`restore-${item.id}`) || isLocked(`delete-${item.id}`)}
                      onClick={() => runWithLock(`delete-${item.id}`, async () => {
                        if (window.confirm(`آیا از حذف دائمی «${item.itemTitle}» مطمئن هستید؟`)) {
                          await permanentlyDeleteFromTrash(item.id!);
                        }
                      })}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-50"
                      title="حذف دائمی"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>نکته: بازیابی اطلاعات، اقلام را مستقیماً به جدول مربوطه بازمی‌گرداند.</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-bold hover:bg-white transition-colors"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
