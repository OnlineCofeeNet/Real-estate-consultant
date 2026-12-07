import React, { useState, useRef } from 'react';
import { 
  Camera, 
  Upload, 
  Image as ImageIcon, 
  Trash2, 
  Eye, 
  Printer, 
  Download, 
  X, 
  CheckCircle2, 
  Plus, 
  FileText, 
  Maximize2,
  ZoomIn,
  ZoomOut,
  Tag
} from 'lucide-react';
import toast from 'react-hot-toast';
import { db } from '../db/db';
import { Contract, ScannedDocumentRecord } from '../types';
import { toPersianDigits } from '../utils/format';
import { sanitizeUrl } from '../utils/sanitize';
import { useSubmitLock } from '../hooks/useSubmitLock';

interface ContractDocumentScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  contract: Contract;
  onUpdated?: (updatedContract: Contract) => void;
}

export const ContractDocumentScannerModal: React.FC<ContractDocumentScannerModalProps> = ({
  isOpen,
  onClose,
  contract,
  onUpdated
}) => {
  const [scans, setScans] = useState<ScannedDocumentRecord[]>(contract.scannedDocuments || []);
  const [docType, setDocType] = useState<ScannedDocumentRecord['documentType']>('contract');
  const [docTitle, setDocTitle] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [viewingScan, setViewingScan] = useState<ScannedDocumentRecord | null>(null);
  const [printingScan, setPrintingScan] = useState<ScannedDocumentRecord | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const { runWithLock, isLocked } = useSubmitLock();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Compress image to Base64 using HTML5 Canvas
  const processImageFile = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          const maxDim = 1600;

          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(e.target?.result as string);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          // Compress to JPEG 0.82
          const compressed = canvas.toDataURL('image/jpeg', 0.82);
          resolve(compressed);
        };
        img.onerror = reject;
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);
    const toastId = toast.loading('در حال پردازش و بهینه‌سازی تصاویر اسکن شده...');

    try {
      const newItems: ScannedDocumentRecord[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/')) continue;

        const base64 = await processImageFile(file);
        const defaultTitle = docTitle.trim() || 
          (docType === 'contract' ? 'تصویر صفحه قولنامه / قرارداد' :
           docType === 'invoice' ? 'تصویر فاکتور کمیسیون' :
           docType === 'deed' ? 'تصویر سند / بنچاق' :
           docType === 'cheque' ? 'تصویر چک یا رسید' :
           docType === 'national_card' ? 'تصویر کارت ملی طرفین' : 'پیوست اسکن‌شده');

        newItems.push({
          id: `scan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          title: files.length > 1 ? `${defaultTitle} (${i + 1})` : defaultTitle,
          imageBase64: base64,
          documentType: docType,
          createdAt: Date.now()
        });
      }

      if (newItems.length === 0) {
        toast.error('هیچ تصویری معتبر یافت نشد', { id: toastId });
        return;
      }

      const updatedScans = [...scans, ...newItems];
      setScans(updatedScans);

      // Save directly to Dexie DB
      if (contract.id) {
        await db.contracts.update(contract.id, {
          scannedDocuments: updatedScans,
          updatedAt: Date.now()
        });
      }

      setDocTitle('');
      toast.success(`${newItems.length} تصویر با موفقیت به پرونده قرارداد پیوست شد`, { id: toastId });

      if (onUpdated) {
        onUpdated({ ...contract, scannedDocuments: updatedScans });
      }
    } catch (err: any) {
      toast.error('خطا در پردازش تصویر: ' + err.message, { id: toastId });
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleDeleteScan = async (scanId: string) => {
    if (!window.confirm('آیا از حذف این تصویر اسکن‌شده اطمینان دارید؟')) return;
    await runWithLock(`delete-scan-${scanId}`, async () => {
      const updatedScans = scans.filter(s => s.id !== scanId);
      setScans(updatedScans);

      if (contract.id) {
        await db.contracts.update(contract.id, {
          scannedDocuments: updatedScans,
          updatedAt: Date.now()
        });
      }

      if (viewingScan?.id === scanId) {
        setViewingScan(null);
      }

      toast.success('تصویر اسکن‌شده از قرارداد حذف گردید');
      if (onUpdated) {
        onUpdated({ ...contract, scannedDocuments: updatedScans });
      }
    });
  };

  const handlePrintScan = (scan: ScannedDocumentRecord) => {
    const safeSrc = sanitizeUrl(scan.imageBase64);
    if (!safeSrc) {
      toast.error('تصویر سند معتبر نیست.');
      return;
    }
    setPrintingScan(scan);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => setPrintingScan(null), 500);
    }, 120);
  };

  const handleDownloadScan = (scan: ScannedDocumentRecord) => {
    const safeSrc = sanitizeUrl(scan.imageBase64);
    if (!safeSrc) {
      toast.error('تصویر سند معتبر نیست.');
      return;
    }
    const a = document.createElement('a');
    a.href = safeSrc;
    a.download = `${scan.title || 'contract-scan'}-${contract.contractNumber}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success('تصویر با کیفیت کامل دانلود شد');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center justify-center">
              <Camera size={24} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-white">
                تصاویر و اسناد اسکن‌شده قرارداد (عکسبرداری با دوربین و بایگانی فاکتورها)
              </h3>
              <p className="text-xs text-emerald-200/80 mt-0.5">
                قرارداد شماره {contract.contractNumber} · طرفین: {contract.party1?.fullName || 'طرف اول'} و {contract.party2?.fullName || 'طرف دوم'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Upload & Camera Capture Control Bar */}
        <div className="p-4 border-b border-slate-100 bg-emerald-50/40 shrink-0 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Document Type Selector */}
            <div className="sm:w-56 shrink-0">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">نوع سند:</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as any)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-emerald-500"
              >
                <option value="contract">📜 برگه قولنامه / قرارداد</option>
                <option value="invoice">🧾 فاکتور کمیسیون و رسید</option>
                <option value="deed">📑 سند مالکیت / بنچاق</option>
                <option value="cheque">💳 تصویر چک یا سفته بیعانه</option>
                <option value="national_card">🪪 کارت ملی و شناسنامه</option>
                <option value="other">📎 سایر مدارک و پیوست‌ها</option>
              </select>
            </div>

            {/* Document Title */}
            <div className="flex-1">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">عنوان / یادداشت سند (اختیاری):</label>
              <input
                type="text"
                placeholder="مثلاً: صفحه اول مبایعه‌نامه، فاکتور نهایی کمیسیون، تصویر چک صیادی..."
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-500"
              />
            </div>

            {/* Capture Buttons */}
            <div className="flex items-center gap-2 pt-5 sm:pt-4">
              {/* Native Camera Capture (Mobile & Tablet) */}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                ref={cameraInputRef}
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => cameraInputRef.current?.click()}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="عکسبرداری مستقیم با دوربین تبلت یا موبایل"
              >
                <Camera size={16} />
                <span>عکاسی با دوربین</span>
              </button>

              {/* Gallery / File Picker */}
              <input
                type="file"
                accept="image/*"
                multiple
                ref={fileInputRef}
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="بارگذاری تصویر از حافظه دستگاه یا گالری"
              >
                <Upload size={16} />
                <span>بارگذاری فایل</span>
              </button>
            </div>
          </div>
        </div>

        {/* Scanned Gallery Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {scans.length === 0 ? (
            <div className="p-12 text-center text-slate-400 space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <ImageIcon size={36} />
              </div>
              <h4 className="font-bold text-sm text-slate-700">هنوز تصویری برای این قرارداد اسکن یا بارگذاری نشده است.</h4>
              <p className="text-xs max-w-md mx-auto text-slate-500">
                با دکمه «عکاسی با دوربین» مستقیماً از قولنامه کاغذی، چک یا فاکتور عکس بگیرید یا فایل تصاویر آن را بارگذاری کنید. تصاویر به طور ایمن در بانک اطلاعاتی برنامه نگهداری می‌شوند.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {scans.map((scan) => {
                const typeLabel = 
                  scan.documentType === 'contract' ? 'قولنامه' :
                  scan.documentType === 'invoice' ? 'فاکتور' :
                  scan.documentType === 'deed' ? 'سند' :
                  scan.documentType === 'cheque' ? 'چک' :
                  scan.documentType === 'national_card' ? 'کارت ملی' : 'پیوست';

                return (
                  <div
                    key={scan.id}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col group relative"
                  >
                    {/* Thumbnail */}
                    <div 
                      className="aspect-[4/3] bg-slate-100 relative overflow-hidden cursor-pointer"
                      onClick={() => {
                        setViewingScan(scan);
                        setZoomLevel(1);
                      }}
                    >
                      <img
                        src={scan.imageBase64}
                        alt={scan.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        loading="lazy"
                      />
                      
                      {/* Document Type Badge */}
                      <span className="absolute top-2 right-2 bg-slate-900/80 backdrop-blur-xs text-white text-[10px] font-bold px-2 py-0.5 rounded-md shadow-2xs">
                        {typeLabel}
                      </span>

                      {/* Hover Overlay */}
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 text-white">
                        <span className="p-2 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-xs transition">
                          <Eye size={18} />
                        </span>
                      </div>
                    </div>

                    {/* Meta & Actions */}
                    <div className="p-2.5 flex-1 flex flex-col justify-between space-y-2">
                      <div>
                        <h5 className="font-bold text-xs text-slate-800 line-clamp-1" title={scan.title}>
                          {scan.title}
                        </h5>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {new Date(scan.createdAt).toLocaleDateString('fa-IR')}
                        </span>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 pt-1.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handlePrintScan(scan)}
                            className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                            title="چاپ سند"
                          >
                            <Printer size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadScan(scan)}
                            className="p-1 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                            title="دانلود تصویر"
                          >
                            <Download size={13} />
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={isLocked(`delete-scan-${scan.id}`)}
                          onClick={() => handleDeleteScan(scan.id)}
                          className="p-1 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition disabled:opacity-40"
                          title="حذف این سند"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span className="font-bold">
            مجموع اسناد ذخیره‌شده: {toPersianDigits(scans.length)} تصویر
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition cursor-pointer shadow-xs"
          >
            تکمیل و بازگشت
          </button>
        </div>

      </div>

      {/* Fullscreen Lightbox Modal */}
      {viewingScan && (
        <div className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex flex-col p-3 sm:p-5 animate-fade-in" dir="rtl">
          {/* Lightbox Header */}
          <div className="flex items-center justify-between text-white pb-3 shrink-0">
            <div className="flex items-center gap-3">
              <h4 className="font-bold text-sm sm:text-base">{viewingScan.title}</h4>
              <span className="text-xs text-slate-400 font-mono">قرارداد {contract.contractNumber}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomLevel(prev => Math.min(prev + 0.25, 3))}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="بزرگ‌نمایی"
              >
                <ZoomIn size={18} />
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel(prev => Math.max(prev - 0.25, 0.5))}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="کوچک‌نمایی"
              >
                <ZoomOut size={18} />
              </button>
              <button
                type="button"
                onClick={() => handlePrintScan(viewingScan)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="چاپ"
              >
                <Printer size={18} />
              </button>
              <button
                type="button"
                onClick={() => handleDownloadScan(viewingScan)}
                className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition"
                title="دانلود تصویر"
              >
                <Download size={18} />
              </button>
              <button
                type="button"
                onClick={() => setViewingScan(null)}
                className="p-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white transition mr-2"
                title="بستن پیش‌نمایش"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Lightbox Body with Zoom */}
          <div className="flex-1 overflow-auto flex items-center justify-center p-2">
            <img
              src={viewingScan.imageBase64}
              alt={viewingScan.title}
              style={{ transform: `scale(${zoomLevel})`, transition: 'transform 0.15s ease-out' }}
              className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl"
            />
          </div>
        </div>
      )}

      {/* Safe React Print-Only View */}
      {printingScan && (
        <div className="hidden print:block fixed inset-0 z-[9999] bg-white p-6 text-center" dir="rtl">
          <h2 className="text-lg font-bold text-slate-900 mb-1">{printingScan.title}</h2>
          <p className="text-xs text-slate-500 mb-4">
            قرارداد شماره: {contract.contractNumber} | تاریخ چاپ: {new Date().toLocaleDateString('fa-IR')}
          </p>
          {sanitizeUrl(printingScan.imageBase64) && (
            <img
              src={sanitizeUrl(printingScan.imageBase64) || ''}
              alt={printingScan.title}
              className="max-w-full max-h-[85vh] mx-auto object-contain"
            />
          )}
        </div>
      )}

    </div>
  );
};
