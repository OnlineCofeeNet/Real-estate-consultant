import React, { useState, useEffect, useRef } from 'react';
import { 
  Printer, X, Edit3, Check, Sliders, FileText, Download, 
  Building2, UserCheck, ShieldCheck, CreditCard, ChevronDown, 
  Eye, RefreshCw, Smartphone, Copy
} from 'lucide-react';
import type { Contract, Settings, GuaranteeDocument } from '../types';
import { toPersianDigits, formatCurrency, toEnglishDigits } from '../utils/format';
import num2persian from 'num2persian';
import toast from 'react-hot-toast';
import { exportElementToPdf } from '../utils/pdfExport';
import { RealEstateCalculatorWidget } from './RealEstateCalculatorWidget';
import { Calculator } from 'lucide-react';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { sanitizeUrl } from '../utils/sanitize';

interface InvoicePrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  contract: Contract | null;
  settings?: Settings | null;
  guarantees?: GuaranteeDocument[];
}

export const InvoicePrintPreviewModal: React.FC<InvoicePrintPreviewModalProps> = ({
  isOpen,
  onClose,
  contract,
  settings,
  guarantees = []
}) => {
  const { isLocked, runWithLock } = useSubmitLock();

  // Print mode states
  const [paperSize, setPaperSize] = useState<'a4' | 'a5' | '80mm'>(
    (settings?.paperSize === '80mm' || settings?.paperSize === '57mm') ? '80mm' : 'a4'
  );
  const [printTarget, setPrintTarget] = useState<'both' | 'party1' | 'party2'>('both');

  // Live editable fields
  const [invoiceTitle, setInvoiceTitle] = useState('صورتحساب رسمی خدمات و معاملات املاک');
  const [customNotes, setCustomNotes] = useState(
    'این صورتحساب بر اساس مفاد قرارداد و تعرفه قانونی اتحادیه صنف مشاورین املاک صادر گردیده و نسخه چاپی ممهور به مهر آژانس دارای اعتبار است.'
  );
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [showLogo, setShowLogo] = useState(settings?.printOptions?.showLogo !== false);
  const [showStamp, setShowStamp] = useState(true);
  const [showBankDetails, setShowBankDetails] = useState(true);
  const [showGuarantees, setShowGuarantees] = useState(true);
  const [showAgent, setShowAgent] = useState(Boolean(contract?.agentName));
  const [isEditMode, setIsEditMode] = useState(false);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);

  // Bank info overrides
  const [bankInfoText, setBankInfoText] = useState(
    settings?.bankDetails || (settings?.cardNumber ? `شماره کارت: ${settings.cardNumber} - به نام ${settings.accountHolderName || ''}` : '')
  );

  if (!isOpen || !contract) return null;

  const safeLogoUrl = sanitizeUrl(settings?.logoBase64);
  const safeStampUrl = sanitizeUrl(settings?.stampBase64);

  // Filter guarantees related to this contract or parties
  const relatedGuarantees = guarantees.filter(g => 
    (g.contractId && g.contractId === contract.id) ||
    (g.contractNumber && g.contractNumber === contract.contractNumber) ||
    (contract.party2?.fullName && g.delivererName?.includes(contract.party2.fullName)) ||
    (contract.party1?.fullName && g.receiverName?.includes(contract.party1.fullName))
  );

  const isRent = contract.type === 'rent';
  const dealTypeLabel = isRent ? 'قرارداد رهن و اجاره' : 'قرارداد خرید و فروش (مبایعه‌نامه)';

  const baseCommission = Number(contract.commission || 0);
  const baseTax = Number(contract.tax || 0);
  const totalBeforeDiscount = Number(contract.totalPayable || (baseCommission + baseTax));
  const boundedDiscount = Math.min(totalBeforeDiscount, Math.max(0, discountAmount));
  const finalPayable = Math.max(0, totalBeforeDiscount - boundedDiscount);

  // Trigger print
  const handlePrint = () => {
    window.print();
  };

  // Export directly as PDF
  const handleDownloadPdf = async () => {
    await runWithLock('pdf', async () => {
      const el = document.getElementById('invoice-print-area');
      if (!el) {
        toast.error('کادر فاکتور جهت خروجی یافت نشد');
        return;
      }
      const cleanNum = (contract.contractNumber || 'فاکتور').replace(/[\/\\?%*:|"<>]/g, '-');
      await exportElementToPdf(el, {
        fileName: `فاکتور_${cleanNum}.pdf`,
        paperSize: paperSize
      });
    });
  };

  const handleCopySummary = () => {
    const summary = `📄 ${invoiceTitle}\n` +
      `شماره قرارداد: ${contract.contractNumber}\n` +
      `نوع: ${dealTypeLabel}\n` +
      `طرف اول: ${contract.party1?.fullName || '-'}\n` +
      `طرف دوم: ${contract.party2?.fullName || '-'}\n` +
      `مبلغ قابل پرداخت: ${formatCurrency(finalPayable)}\n` +
      `مشاور املاک: ${settings?.agencyName || ''}`;
    navigator.clipboard.writeText(summary);
    toast.success('خلاصه فاکتور در کلیپ‌بورد کپی شد');
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:p-0 print:bg-white" dir="rtl">
      {/* Top Floating Control Bar (Hidden when printing) */}
      <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 bg-white/95 backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-2xl border border-slate-200 flex flex-wrap items-center gap-3 text-xs print:hidden max-w-[95vw]">
        <div className="flex items-center gap-1.5 font-bold text-slate-700">
          <Eye size={16} className="text-indigo-600" />
          <span>پیش‌نمایش چاپ فاکتور</span>
        </div>

        <div className="h-4 w-px bg-slate-200" />

        {/* Paper Size Selector */}
        <div className="flex items-center bg-slate-100 p-0.5 rounded-xl">
          <button
            type="button"
            onClick={() => setPaperSize('a4')}
            className={`px-2.5 py-1 rounded-lg font-bold transition-all ${paperSize === 'a4' ? 'bg-white shadow-xs text-indigo-700' : 'text-slate-600'}`}
          >
            A4 استاندارد
          </button>
          <button
            type="button"
            onClick={() => setPaperSize('a5')}
            className={`px-2.5 py-1 rounded-lg font-bold transition-all ${paperSize === 'a5' ? 'bg-white shadow-xs text-indigo-700' : 'text-slate-600'}`}
          >
            A5 نیم‌برگ
          </button>
          <button
            type="button"
            onClick={() => setPaperSize('80mm')}
            className={`px-2.5 py-1 rounded-lg font-bold transition-all ${paperSize === '80mm' ? 'bg-white shadow-xs text-indigo-700' : 'text-slate-600'}`}
          >
            ۸۰mm حرارتی
          </button>
        </div>

        {/* Party Filter */}
        <select
          value={printTarget}
          onChange={(e) => setPrintTarget(e.target.value as any)}
          className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-xs text-slate-700 font-bold focus:outline-none"
        >
          <option value="both">نسخه کامل (هر دو طرف)</option>
          <option value="party1">مخصوص {contract.party1Role || 'طرف اول'}</option>
          <option value="party2">مخصوص {contract.party2Role || 'طرف دوم'}</option>
        </select>

        {/* Edit Fields Toggle */}
        <button
          type="button"
          onClick={() => setIsEditMode(!isEditMode)}
          className={`px-2.5 py-1 rounded-xl flex items-center gap-1 font-bold transition-all ${isEditMode ? 'bg-amber-500 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}
        >
          <Edit3 size={14} />
          <span>{isEditMode ? 'بستن ویرایشگر' : 'ویرایش جزئیات فاکتور'}</span>
        </button>

        <button
          type="button"
          onClick={() => setIsCalculatorOpen(true)}
          className="px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1 font-bold text-xs"
          title="ماشین‌حساب تخصصی کمیسیون، ارزش افزوده و سود خالص"
        >
          <Calculator size={13} className="text-amber-700" />
          <span>ماشین‌حساب املاک</span>
        </button>

        <button
          type="button"
          onClick={handleCopySummary}
          className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1 font-bold"
          title="کپی خلاصه فاکتور"
        >
          <Copy size={13} />
          <span>کپی</span>
        </button>

        <div className="h-4 w-px bg-slate-200" />

        {/* PDF Export Action */}
        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={isLocked('pdf')}
          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold flex items-center gap-1.5 shadow-md shadow-emerald-200 transition-all cursor-pointer"
          title="دانلود فایل PDF فاکتور جهت ذخیره‌سازی در سیستم"
        >
          <Download size={15} />
          <span>{isLocked('pdf') ? 'در حال ساخت PDF...' : 'خروجی فایل PDF'}</span>
        </button>

        {/* Print Action */}
        <button
          type="button"
          onClick={handlePrint}
          className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 shadow-md shadow-indigo-200 transition-all cursor-pointer"
        >
          <Printer size={15} />
          <span>چاپ نهایی</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-xl hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-colors"
        >
          <X size={18} />
        </button>
      </div>

      {/* Main Container */}
      <div className="w-full max-w-4xl mt-16 mb-8 print:m-0 print:max-w-none flex flex-col gap-4">
        {/* Live Editing Drawer if Active */}
        {isEditMode && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-md text-xs print:hidden animate-in fade-in space-y-3">
            <div className="flex items-center justify-between font-bold text-amber-900 border-b border-amber-200/70 pb-2">
              <span className="flex items-center gap-1.5">
                <Sliders size={15} />
                <span>تنظیمات و شخصی‌سازی قبل از چاپ</span>
              </span>
              <span className="text-[10px] text-amber-700 font-normal">
                این تخفیف صرفاً نمایشی برای چاپ است و مبالغ رسمی توسط سرور محاسبه و ثبت می‌شوند.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-600 font-bold mb-1">عنوان سربرگ فاکتور:</label>
                <input
                  type="text"
                  value={invoiceTitle}
                  onChange={(e) => setInvoiceTitle(e.target.value)}
                  className="w-full bg-white border border-amber-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-bold mb-1">مبلغ تخفیف (تومان):</label>
                <input
                  type="number"
                  min={0}
                  max={totalBeforeDiscount}
                  value={discountAmount || ''}
                  onChange={(e) => setDiscountAmount(Math.min(totalBeforeDiscount, Math.max(0, Number(e.target.value) || 0)))}
                  placeholder="۰"
                  className="w-full bg-white border border-amber-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-bold mb-1">اطلاعات حساب بانکی:</label>
                <input
                  type="text"
                  value={bankInfoText}
                  onChange={(e) => setBankInfoText(e.target.value)}
                  placeholder="شماره کارت یا شبا..."
                  className="w-full bg-white border border-amber-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-600 font-bold mb-1">توضیحات و شروط انتهای فاکتور:</label>
              <textarea
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                rows={2}
                className="w-full bg-white border border-amber-300 rounded-xl p-2 text-xs text-slate-800 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-slate-700 pt-1">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLogo}
                  onChange={(e) => setShowLogo(e.target.checked)}
                  className="rounded text-amber-600"
                />
                <span>نمایش لوگوی آژانس</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showStamp}
                  onChange={(e) => setShowStamp(e.target.checked)}
                  className="rounded text-amber-600"
                />
                <span>نمایش جایگاه مهر و امضا</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showGuarantees}
                  onChange={(e) => setShowGuarantees(e.target.checked)}
                  className="rounded text-amber-600"
                />
                <span>نمایش جدول اسناد و چک‌های ضمانت ({toPersianDigits(relatedGuarantees.length)})</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBankDetails}
                  onChange={(e) => setShowBankDetails(e.target.checked)}
                  className="rounded text-amber-600"
                />
                <span>نمایش کادر واریز و کارتخوان</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAgent}
                  onChange={(e) => setShowAgent(e.target.checked)}
                  className="rounded text-amber-600"
                />
                <span>نمایش مشخصات مباشر/مشاور</span>
              </label>
            </div>
          </div>
        )}

        {/* PRINTABLE AREA */}
        <div 
          id="invoice-print-area"
          className={`bg-white rounded-3xl shadow-2xl print:shadow-none print:rounded-none border border-slate-200 print:border-none p-6 sm:p-10 transition-all ${
            paperSize === '80mm' ? 'max-w-[420px] mx-auto text-[11px]' : paperSize === 'a5' ? 'max-w-[620px] mx-auto text-xs' : 'w-full text-xs'
          }`}
        >
          {/* Header */}
          <div className="border-b-2 border-slate-800 pb-5 mb-5 flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {showLogo && safeLogoUrl && (
                <img
                  src={safeLogoUrl}
                  alt="لوگو"
                  className="w-16 h-16 object-contain rounded-xl border border-slate-100"
                />
              )}
              <div>
                <h1 className="text-lg sm:text-xl font-black text-slate-900">
                  {settings?.agencyName || 'مشاورین املاک'}
                </h1>
                {settings?.slogan && (
                  <p className="text-xs text-slate-500 font-medium">{settings.slogan}</p>
                )}
                <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap gap-x-3">
                  {settings?.licenseCode && <span>کد صنفی: {toPersianDigits(settings.licenseCode)}</span>}
                  {settings?.nationalId && <span>شناسه ملی: {toPersianDigits(settings.nationalId)}</span>}
                  {settings?.phone1 && <span>تلفن: {toPersianDigits(settings.phone1)}</span>}
                </div>
              </div>
            </div>

            <div className="text-left font-mono shrink-0">
              <div className="inline-block bg-slate-100 text-slate-800 px-3 py-1 rounded-lg font-bold text-xs sm:text-sm mb-1.5">
                {invoiceTitle}
              </div>
              <div className="text-[11px] text-slate-600 space-y-0.5">
                <div>شماره فاکتور: <strong className="text-slate-900">{toPersianDigits(contract.contractNumber || contract.id)}</strong></div>
                <div>تاریخ صدور: <strong>{toPersianDigits(contract.date)}</strong></div>
                {contract.endDate && <div>اتمام قرارداد: <strong>{toPersianDigits(contract.endDate)}</strong></div>}
              </div>
            </div>
          </div>

          {/* Parties Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
            {/* Party 1 */}
            {(printTarget === 'both' || printTarget === 'party1') && (
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between border-b border-slate-200/60 pb-1.5 mb-2 font-bold text-slate-800">
                  <span>{contract.party1Role || 'طرف اول (موجر/فروشنده)'}</span>
                  <span className="text-[10px] text-slate-500 font-normal">اطلاعات هویتی</span>
                </div>
                <div className="space-y-1 text-slate-700">
                  <div>نام و نام خانوادگی: <strong>{contract.party1?.fullName || '-'}</strong></div>
                  <div>کد ملی: <strong className="font-mono">{toPersianDigits(contract.party1?.nationalId || '-')}</strong></div>
                  <div>شماره تماس: <strong className="font-mono">{toPersianDigits(contract.party1?.phone || '-')}</strong></div>
                  {contract.party1?.address && <div className="text-[11px] text-slate-500">نشانی: {contract.party1.address}</div>}
                </div>
              </div>
            )}

            {/* Party 2 */}
            {(printTarget === 'both' || printTarget === 'party2') && (
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between border-b border-slate-200/60 pb-1.5 mb-2 font-bold text-slate-800">
                  <span>{contract.party2Role || 'طرف دوم (مستأجر/خریدار)'}</span>
                  <span className="text-[10px] text-slate-500 font-normal">اطلاعات هویتی</span>
                </div>
                <div className="space-y-1 text-slate-700">
                  <div>نام و نام خانوادگی: <strong>{contract.party2?.fullName || '-'}</strong></div>
                  <div>کد ملی: <strong className="font-mono">{toPersianDigits(contract.party2?.nationalId || '-')}</strong></div>
                  <div>شماره تماس: <strong className="font-mono">{toPersianDigits(contract.party2?.phone || '-')}</strong></div>
                  {contract.party2?.address && <div className="text-[11px] text-slate-500">نشانی: {contract.party2.address}</div>}
                </div>
              </div>
            )}
          </div>

          {/* Property Specifications */}
          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 mb-5">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-1.5 mb-2 font-bold text-slate-800">
              <span className="flex items-center gap-1.5">
                <Building2 size={15} className="text-slate-600" />
                <span>مشخصات مورد معامله و ملک ثبتی</span>
              </span>
              <span className="text-[10px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full font-bold">
                {dealTypeLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-700">
              <div>کد ملک: <strong className="font-mono">{toPersianDigits(contract.propertyCode || '-')}</strong></div>
              <div>نوع کاربری: <strong>{contract.propertyType || 'آپارتمان مسکونی'}</strong></div>
              <div>متراژ: <strong>{toPersianDigits(contract.propertyArea || '-')} متر مربع</strong></div>
              <div>تعداد اتاق: <strong>{toPersianDigits(contract.propertyRooms || '-')} خوابه</strong></div>
            </div>
            {contract.propertyAddress && (
              <div className="mt-2 text-slate-700 pt-2 border-t border-slate-200/60">
                نشانی دقیق ملک: <strong>{contract.propertyAddress}</strong>
              </div>
            )}
          </div>

          {/* Financial Breakdown Table */}
          <div className="mb-5 overflow-hidden rounded-2xl border border-slate-200">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-800 text-white font-bold">
                <tr>
                  <th className="p-3">شرح مبلغ / خدمت</th>
                  <th className="p-3 text-center">جزئیات</th>
                  <th className="p-3 text-left">مبلغ (تومان)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700">
                {isRent ? (
                  <>
                    <tr>
                      <td className="p-3 font-bold">مبلغ رهن / ودیعه قرض‌الحسنه</td>
                      <td className="p-3 text-center text-slate-500">مسترد در پایان قرارداد</td>
                      <td className="p-3 text-left font-mono font-bold">{toPersianDigits((contract.price || 0).toLocaleString())}</td>
                    </tr>
                    {contract.rent ? (
                      <tr>
                        <td className="p-3 font-bold">اجاره بهای ماهیانه</td>
                        <td className="p-3 text-center text-slate-500">
                          {contract.rentDueDay ? `موعد: روز ${toPersianDigits(contract.rentDueDay)} هر ماه` : 'ماهیانه'}
                        </td>
                        <td className="p-3 text-left font-mono font-bold">{toPersianDigits((contract.rent).toLocaleString())}</td>
                      </tr>
                    ) : null}
                  </>
                ) : (
                  <tr>
                    <td className="p-3 font-bold">ثمن کل معامله</td>
                    <td className="p-3 text-center text-slate-500">مبلغ قطعی مورد توافق</td>
                    <td className="p-3 text-left font-mono font-bold">{toPersianDigits((contract.price || 0).toLocaleString())}</td>
                  </tr>
                )}

                <tr className="bg-slate-50/70">
                  <td className="p-3 font-bold">حق‌الزحمه و کمیسیون مشاور املاک</td>
                  <td className="p-3 text-center text-slate-500">تعرفه مصوب اتحادیه</td>
                  <td className="p-3 text-left font-mono font-bold">{toPersianDigits((contract.commission || 0).toLocaleString())}</td>
                </tr>

                {Boolean(contract.tax) && (
                  <tr>
                    <td className="p-3">مالیات بر ارزش افزوده (VAT)</td>
                    <td className="p-3 text-center text-slate-500">قانون مالیات‌های مستقیم</td>
                    <td className="p-3 text-left font-mono">{toPersianDigits((contract.tax || 0).toLocaleString())}</td>
                  </tr>
                )}

                {boundedDiscount > 0 && (
                  <tr className="text-rose-600 bg-rose-50/50">
                    <td className="p-3 font-bold">تخفیف ویژه همکاری</td>
                    <td className="p-3 text-center">کسر از فاکتور</td>
                    <td className="p-3 text-left font-mono font-bold">-{toPersianDigits(boundedDiscount.toLocaleString())}</td>
                  </tr>
                )}

                <tr className="bg-slate-100 font-black text-slate-900 text-sm">
                  <td className="p-3.5" colSpan={2}>
                    <div>مبلغ نهایی قابل پرداخت:</div>
                    <div className="text-[11px] font-normal text-slate-600 mt-0.5">
                      معادل: {num2persian(finalPayable)} تومان
                    </div>
                  </td>
                  <td className="p-3.5 text-left font-mono text-base text-indigo-700">
                    {toPersianDigits(finalPayable.toLocaleString())} تومان
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Guarantees Section: Rental & Eviction Guarantees */}
          {showGuarantees && relatedGuarantees.length > 0 && (
            <div className="bg-amber-50/50 border border-amber-200 rounded-2xl p-3.5 mb-5">
              <div className="flex items-center justify-between border-b border-amber-200 pb-2 mb-2 font-bold text-amber-900">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={16} className="text-amber-700" />
                  <span>اسناد و چک/سفته‌های ضمانت پرداخت اجاره و تضمین تخلیه</span>
                </span>
                <span className="text-[10px] text-amber-700">
                  {toPersianDigits(relatedGuarantees.length)} فقره سند ضمانت ثبت‌شده
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right text-[11px]">
                  <thead>
                    <tr className="text-amber-800 border-b border-amber-200 font-bold">
                      <th className="py-1.5">نوع سند</th>
                      <th className="py-1.5">بابت ضمانت</th>
                      <th className="py-1.5">سریال / صیادی</th>
                      <th className="py-1.5">مبلغ ضمانت</th>
                      <th className="py-1.5">تحویل‌دهنده</th>
                      <th className="py-1.5">تحویل‌گیرنده</th>
                      <th className="py-1.5">پشت‌نویس / ضامن</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-200/60 text-slate-700">
                    {relatedGuarantees.map((g, idx) => (
                      <tr key={g.id || idx}>
                        <td className="py-1.5 font-bold">
                          {g.documentType === 'cheque' ? 'چک صیادی' : 'سفته بانکی'}
                        </td>
                        <td className="py-1.5">
                          {g.purpose === 'rent_payment' ? 'ضمانت پرداخت اجاره' : g.purpose === 'eviction' ? 'تضمین تخلیه واحد' : 'تضمین قرارداد'}
                        </td>
                        <td className="py-1.5 font-mono">{toPersianDigits(g.serialNumber)}</td>
                        <td className="py-1.5 font-mono font-bold">{toPersianDigits(g.amount.toLocaleString())} ت</td>
                        <td className="py-1.5">{g.delivererName}</td>
                        <td className="py-1.5">{g.receiverName}</td>
                        <td className="py-1.5 text-amber-900 font-medium">{g.signers || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Agent Information if present */}
          {showAgent && contract.agentName && (
            <div className="bg-purple-50/50 border border-purple-200 rounded-2xl p-3 mb-5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <UserCheck size={18} className="text-purple-700" />
                <div>
                  <span className="font-bold text-purple-900">مباشر و مشاور معامله: {contract.agentName}</span>
                  {contract.agentPhone && <span className="text-slate-500 mr-2 font-mono">({toPersianDigits(contract.agentPhone)})</span>}
                  {contract.agentLicenseCode && <span className="text-slate-500 mr-2">کد فعالیت: {toPersianDigits(contract.agentLicenseCode)}</span>}
                </div>
              </div>
              <div className="text-[10px] text-purple-800 font-bold border-r border-purple-200 pr-3">
                پیگیری و خدمات پس از انعقاد
              </div>
            </div>
          )}

          {/* Bank Account and Terms */}
          {showBankDetails && bankInfoText && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 mb-5 text-[11px] text-slate-700 flex items-center gap-2">
              <CreditCard size={16} className="text-slate-500 shrink-0" />
              <div>
                <strong>مشخصات واریز وجه و کارتخوان:</strong> {bankInfoText}
              </div>
            </div>
          )}

          {/* Custom Notes */}
          {customNotes && (
            <div className="text-[11px] text-slate-500 mb-6 leading-relaxed bg-slate-50/60 p-3 rounded-xl border border-slate-100">
              <strong>توضیحات و شروط:</strong> {customNotes}
            </div>
          )}

          {/* Signature & Seal Boxes */}
          {showStamp && (
            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-200 text-center text-xs">
              <div className="border border-slate-200 rounded-2xl p-3 h-28 flex flex-col justify-between">
                <div className="font-bold text-slate-800">امضا و اثر انگشت {contract.party1Role || 'طرف اول'}</div>
                <div className="text-[10px] text-slate-400">محل امضا</div>
              </div>

              <div className="border border-slate-200 rounded-2xl p-3 h-28 flex flex-col justify-between">
                <div className="font-bold text-slate-800">امضا و اثر انگشت {contract.party2Role || 'طرف دوم'}</div>
                <div className="text-[10px] text-slate-400">محل امضا</div>
              </div>

              <div className="border border-slate-200 rounded-2xl p-3 h-28 flex flex-col justify-between relative overflow-hidden">
                <div className="font-bold text-slate-800">مهر و امضای مشاور املاک</div>
                {safeStampUrl ? (
                  <img
                    src={safeStampUrl}
                    alt="مهر"
                    className="w-16 h-16 object-contain mx-auto opacity-80"
                  />
                ) : (
                  <div className="text-[10px] text-slate-400">محل مهر رسمی آژانس</div>
                )}
              </div>
            </div>
          )}

          {/* Footer Address */}
          <div className="mt-6 pt-3 border-t border-slate-100 text-center text-[10px] text-slate-400 flex flex-wrap items-center justify-center gap-x-4">
            {settings?.address && <span>📍 {settings.address}</span>}
            {settings?.phone1 && <span>📞 {toPersianDigits(settings.phone1)}</span>}
            {settings?.email && <span>✉️ {settings.email}</span>}
            <span>چاپ شده توسط سامانه هوشمند مدیریت املاک</span>
          </div>
        </div>
      </div>

      {/* Real Estate Calculator Widget */}
      <RealEstateCalculatorWidget
        isOpen={isCalculatorOpen}
        onClose={() => setIsCalculatorOpen(false)}
      />
    </div>
  );
};
