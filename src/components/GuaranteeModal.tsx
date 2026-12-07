import React, { useState, useEffect } from 'react';
import { db, useLiveQuery } from '../db/db';
import { 
  ShieldCheck, X, Save, FileText, CheckCircle2, 
  Calendar, AlertCircle, Building2, User 
} from 'lucide-react';
import type { GuaranteeDocument, GuaranteeDocType, GuaranteePurpose, GuaranteeStatus } from '../types';
import { PersianDatePicker } from './PersianDatePicker';
import { toPersianDigits, formatCurrency } from '../utils/format';
import toast from 'react-hot-toast';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { useStaticReferenceData } from '../utils/staticCache';
import { compactPayload, normalizeOptionalPhone, normalizeOptionalString, normalizeRequiredNumber, normalizeRequiredString } from '../utils/payloadNormalizer';

interface GuaranteeModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingGuarantee?: GuaranteeDocument | null;
  onSaved?: (id: number) => void;
}

export const GuaranteeModal: React.FC<GuaranteeModalProps> = ({
  isOpen,
  onClose,
  editingGuarantee,
  onSaved
}) => {
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];
  const { isLocked, runWithLock } = useSubmitLock();
  const { banks } = useStaticReferenceData();

  const [documentType, setDocumentType] = useState<GuaranteeDocType>('cheque');
  const [purpose, setPurpose] = useState<GuaranteePurpose>('eviction');
  const [serialNumber, setSerialNumber] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [dueDate, setDueDate] = useState('');
  const [delivererName, setDelivererName] = useState('');
  const [delivererPhone, setDelivererPhone] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [receiverPhone, setReceiverPhone] = useState('');
  const [signers, setSigners] = useState('');
  const [status, setStatus] = useState<GuaranteeStatus>('with_agency');
  const [bankName, setBankName] = useState('بانک ملت');
  const [contractNumber, setContractNumber] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editingGuarantee) {
      setDocumentType(editingGuarantee.documentType || 'cheque');
      setPurpose(editingGuarantee.purpose || 'eviction');
      setSerialNumber(editingGuarantee.serialNumber || '');
      setAmount(editingGuarantee.amount || 0);
      setDueDate(editingGuarantee.dueDate || '');
      setDelivererName(editingGuarantee.delivererName || '');
      setDelivererPhone(editingGuarantee.delivererPhone || '');
      setReceiverName(editingGuarantee.receiverName || '');
      setReceiverPhone(editingGuarantee.receiverPhone || '');
      setSigners(editingGuarantee.signers || '');
      setStatus(editingGuarantee.status || 'with_agency');
      setBankName(editingGuarantee.bankName || 'بانک ملت');
      setContractNumber(editingGuarantee.contractNumber || '');
      setDescription(editingGuarantee.description || '');
    } else {
      setDocumentType('cheque');
      setPurpose('eviction');
      setSerialNumber('');
      setAmount(0);
      setDueDate('');
      setDelivererName('');
      setDelivererPhone('');
      setReceiverName('');
      setReceiverPhone('');
      setSigners('');
      setStatus('with_agency');
      setBankName('بانک ملت');
      setContractNumber('');
      setDescription('');
    }
  }, [editingGuarantee, isOpen]);

  // When a contract is selected, autofill tenant & landlord
  const handleContractSelect = (cNumber: string) => {
    setContractNumber(cNumber);
    const selected = contracts.find(c => c.contractNumber === cNumber || String(c.id) === cNumber);
    if (selected) {
      if (selected.party2?.fullName) {
        setDelivererName(selected.party2.fullName);
        setDelivererPhone(selected.party2.phone || '');
        setSigners(selected.party2.fullName);
      }
      if (selected.party1?.fullName) {
        setReceiverName(selected.party1.fullName);
        setReceiverPhone(selected.party1.phone || '');
      }
    }
  };

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runWithLock('save-guarantee', async () => {
      const cleanSerial = normalizeRequiredString(serialNumber);
      const cleanDeliverer = normalizeRequiredString(delivererName);
      const cleanReceiver = normalizeRequiredString(receiverName);
      const cleanAmount = normalizeRequiredNumber(amount, 0);

      if (!cleanSerial) {
        toast.error('شماره سریال یا شناسه صیادی الزامی است');
        return;
      }
      if (!cleanDeliverer) {
        toast.error('نام تحویل‌دهنده (مستأجر/ضامن) الزامی است');
        return;
      }
      if (!cleanReceiver) {
        toast.error('نام تحویل‌گیرنده (موجر/مالک) الزامی است');
        return;
      }
      if (cleanAmount <= 0) {
        toast.error('مبلغ ضمانت باید بزرگتر از صفر باشد');
        return;
      }

      setSaving(true);
      try {
        const payload: GuaranteeDocument = compactPayload({
          documentType,
          purpose,
          serialNumber: cleanSerial,
          amount: cleanAmount,
          dueDate: normalizeOptionalString(dueDate),
          delivererName: cleanDeliverer,
          delivererPhone: normalizeOptionalPhone(delivererPhone),
          receiverName: cleanReceiver,
          receiverPhone: normalizeOptionalPhone(receiverPhone),
          signers: normalizeRequiredString(signers, cleanDeliverer),
          status,
          bankName: normalizeOptionalString(bankName),
          contractNumber: normalizeOptionalString(contractNumber),
          description: normalizeOptionalString(description),
          createdAt: editingGuarantee?.createdAt || Date.now(),
          updatedAt: Date.now()
        }) as GuaranteeDocument;

        let savedId: number;
        if (editingGuarantee?.id) {
          await db.guarantees.update(editingGuarantee.id, payload);
          savedId = editingGuarantee.id;
          toast.success('سند ضمانت با موفقیت ویرایش شد');
        } else {
          savedId = await db.guarantees.add(payload);
          toast.success('سند ضمانت جدید با موفقیت ثبت شد');
        }

        if (onSaved) onSaved(savedId);
        onClose();
      } catch (err) {
        console.error(err);
        toast.error('خطا در ذخیره‌سازی سند ضمانت');
      } finally {
        setSaving(false);
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-gradient-to-l from-amber-600 to-amber-800 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h2 className="font-black text-base">
                {editingGuarantee ? 'ویرایش سند ضمانت' : 'ثبت چک یا سفته ضمانت اجاره و تخلیه'}
              </h2>
              <p className="text-xs text-amber-100">
                ثبت تضمین پرداخت اجاره‌بها و تضمین تخلیه واحد تحویلی از مستأجر به مالک
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Top Options: Type & Purpose */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 font-bold mb-1">نوع سند ضمانت:</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDocumentType('cheque')}
                  className={`py-2 px-3 rounded-xl border text-center font-bold transition-all ${
                    documentType === 'cheque'
                      ? 'bg-amber-50 border-amber-500 text-amber-900 ring-2 ring-amber-500/20'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  چک صیادی
                </button>
                <button
                  type="button"
                  onClick={() => setDocumentType('promissory_note')}
                  className={`py-2 px-3 rounded-xl border text-center font-bold transition-all ${
                    documentType === 'promissory_note'
                      ? 'bg-amber-50 border-amber-500 text-amber-900 ring-2 ring-amber-500/20'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  سفته بانکی
                </button>
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">بابت ضمانت و تعهد:</label>
              <select
                value={purpose}
                onChange={(e) => setPurpose(e.target.value as GuaranteePurpose)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="eviction">تضمین تخلیه واحد مسکونی/تجاری</option>
                <option value="rent_payment">ضمانت پرداخت به موقع اجاره‌بها</option>
                <option value="both">تضمین توأمان تخلیه و پرداخت اجاره</option>
                <option value="other">سایر تعهدات قراردادی</option>
              </select>
            </div>
          </div>

          {/* Contract Selector */}
          {contracts.length > 0 && (
            <div>
              <label className="block text-slate-700 font-bold mb-1">ارتباط با قرارداد ثبت‌شده (اختیاری جهت تکمیل خودکار طرفین):</label>
              <select
                value={contractNumber}
                onChange={(e) => handleContractSelect(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-bold focus:outline-none"
              >
                <option value="">-- بدون ارتباط مستقیم یا انتخاب قرارداد --</option>
                {contracts.map(c => (
                  <option key={c.id} value={c.contractNumber || String(c.id)}>
                    قرارداد {c.contractNumber || c.id} - {c.party1?.fullName || 'طرف ۱'} و {c.party2?.fullName || 'طرف ۲'} ({c.type === 'rent' ? 'رهن و اجاره' : 'فروش'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Serial Number & Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 font-bold mb-1">
                {documentType === 'cheque' ? 'شناسه صیادی ۱۶ رقمی / شماره چک:' : 'شماره سریال سفته:'} <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder={documentType === 'cheque' ? 'مثلاً: 1234567890123456' : 'مثلاً: 987654/الف'}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                required
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">مبلغ ضمانت (تومان): <span className="text-rose-500">*</span></label>
              <input
                type="number"
                value={amount || ''}
                onChange={(e) => setAmount(Number(e.target.value) || 0)}
                placeholder="مثلاً: ۵۰,۰۰۰,۰۰۰"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                required
                min={0}
              />
              {amount > 0 && (
                <div className="text-[10px] text-amber-700 font-bold mt-1">
                  معادل: {formatCurrency(amount)}
                </div>
              )}
            </div>
          </div>

          {/* Due Date & Bank */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <PersianDatePicker
                label="تاریخ سررسید یا صدور سند ضمانت:"
                value={dueDate}
                onChange={setDueDate}
                placeholder="۱۴۰۴/۰۱/۱۵"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">بانک و شعبه صادرکننده:</label>
              <input
                type="text"
                list="guarantee-banks-list"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="بانک ملت - شعبه مرکزی"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none"
              />
              <datalist id="guarantee-banks-list">
                {banks.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Parties: Deliverer & Receiver */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/70 p-3 rounded-2xl border border-slate-200">
            {/* Deliverer */}
            <div className="space-y-2">
              <div className="font-bold text-slate-800 flex items-center gap-1">
                <User size={13} className="text-indigo-600" />
                <span>تحویل‌دهنده (مستأجر / صادرکننده):</span>
              </div>
              <input
                type="text"
                value={delivererName}
                onChange={(e) => setDelivererName(e.target.value)}
                placeholder="نام و نام خانوادگی مستأجر"
                className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs text-slate-800 focus:outline-none"
                required
              />
              <input
                type="text"
                value={delivererPhone}
                onChange={(e) => setDelivererPhone(e.target.value)}
                placeholder="شماره تماس تحویل‌دهنده"
                className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs text-slate-800 font-mono focus:outline-none"
              />
            </div>

            {/* Receiver */}
            <div className="space-y-2">
              <div className="font-bold text-slate-800 flex items-center gap-1">
                <Building2 size={13} className="text-emerald-600" />
                <span>تحویل‌گیرنده (موجر / مالک):</span>
              </div>
              <input
                type="text"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                placeholder="نام و نام خانوادگی موجر/مالک"
                className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs text-slate-800 focus:outline-none"
                required
              />
              <input
                type="text"
                value={receiverPhone}
                onChange={(e) => setReceiverPhone(e.target.value)}
                placeholder="شماره تماس تحویل‌گیرنده"
                className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs text-slate-800 font-mono focus:outline-none"
              />
            </div>
          </div>

          {/* Signers & Endorsers */}
          <div>
            <label className="block text-slate-700 font-bold mb-1">
              شخصی که چک یا پشت سفته را امضا نموده است (ظهرنویس / ضامن):
            </label>
            <input
              type="text"
              value={signers}
              onChange={(e) => setSigners(e.target.value)}
              placeholder="مثلاً: علی رضایی (پشت‌نویس و ضامن معتبر)"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {/* Status & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 font-bold mb-1">وضعیت فیزیکی سند:</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as GuaranteeStatus)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-bold focus:outline-none"
              >
                <option value="with_agency">نزد املاک (امانت در گاوصندوق دفتر)</option>
                <option value="delivered_to_landlord">تحویل داده شده به مالک / موجر</option>
                <option value="returned_to_tenant">عودت داده شده به مستأجر (پایان قرارداد)</option>
                <option value="executed">به اجرا گذاشته شده (عدم تخلیه / بدهی)</option>
                <option value="cancelled">باطل شده / ابطال لاشه سند</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">توضیحات و شروط تحویل:</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="مثلاً: تحویل پس از تسویه کامل شارژ و قبوض و تخلیه نهایی"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="bg-slate-50 p-4 -mx-5 -mb-5 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs"
            >
              انصراف
            </button>

            <button
              type="submit"
              disabled={saving || isLocked('save-guarantee')}
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-200 disabled:opacity-60 cursor-pointer"
            >
              <Save size={16} />
              <span>{saving || isLocked('save-guarantee') ? 'در حال ذخیره...' : editingGuarantee ? 'ذخیره تغییرات' : 'ثبت سند ضمانت'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
