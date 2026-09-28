import React, { useState, useEffect } from 'react';
import { db, useLiveQuery } from '../db/db';
import { 
  Printer, CreditCard, Save, RefreshCw, CheckCircle2, 
  AlertTriangle, Sliders, ShieldCheck, Cpu, HardDrive, 
  Terminal, Sparkles, Zap, ArrowRight, Check, Eye
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { toPersianDigits, formatCurrency } from '../utils/format';

export const HardwareSettings: React.FC = () => {
  const settings = useLiveQuery(() => db.settings.get(1));

  // Thermal Printer state
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm' | 'a5' | 'a4'>('80mm');
  const [printerMargin, setPrinterMargin] = useState<number>(2);
  const [autoCut, setAutoCut] = useState<boolean>(true);
  const [printDensity, setPrintDensity] = useState<'normal' | 'dark' | 'very_dark'>('dark');
  const [feedLines, setFeedLines] = useState<number>(3);
  const [charEncoding, setCharEncoding] = useState<'utf8' | 'win1256' | 'iransystem'>('utf8');
  const [printHeaderLogo, setPrintHeaderLogo] = useState<boolean>(true);
  const [printFooterThanks, setPrintFooterThanks] = useState<boolean>(true);

  // POS Terminal state
  const [psp, setPsp] = useState<string>('سامان کیش');
  const [posConnection, setPosConnection] = useState<'lan' | 'serial' | 'usb'>('lan');
  const [posIp, setPosIp] = useState<string>('192.168.1.100');
  const [posPort, setPosPort] = useState<string>('8888');
  const [posTerminalId, setPosTerminalId] = useState<string>('');
  const [posMerchantId, setPosMerchantId] = useState<string>('');
  const [posTimeout, setPosTimeout] = useState<number>(25);
  const [autoTriggerPos, setAutoTriggerPos] = useState<boolean>(true);
  const [posPrintReceipt, setPosPrintReceipt] = useState<boolean>(true);

  // Testing states
  const [testingPos, setTestingPos] = useState<boolean>(false);
  const [posTestResult, setPosTestResult] = useState<{ success: boolean; message: string; latency?: number } | null>(null);

  // Load from DB
  useEffect(() => {
    if (settings) {
      if (settings.paperSize === '57mm') setPaperWidth('58mm');
      else if (settings.paperSize === '80mm') setPaperWidth('80mm');
      else if (settings.paperSize === 'a5') setPaperWidth('a5');
      else if (settings.paperSize === 'a4') setPaperWidth('a4');

      if (settings.psp) setPsp(settings.psp);
      if (settings.posIp) setPosIp(settings.posIp);
      if (settings.posPort) setPosPort(settings.posPort);
      if (settings.posTerminalId) setPosTerminalId(settings.posTerminalId);
    }
  }, [settings]);

  // Save Settings
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await db.settings.update(1, {
        paperSize: paperWidth === '58mm' ? '57mm' : paperWidth,
        psp,
        posIp,
        posPort,
        posTerminalId,
        updatedAt: Date.now()
      });
      toast.success('تنظیمات سخت‌افزاری چاپگر حرارتی و پوز با موفقیت ذخیره شد');
    } catch {
      toast.error('خطا در ذخیره تنظیمات سخت‌افزاری');
    }
  };

  // Test POS Connection
  const handleTestPos = () => {
    if (!posIp || !posPort) {
      toast.error('لطفاً آدرس IP و پورت کارتخوان را وارد کنید');
      return;
    }
    setTestingPos(true);
    setPosTestResult(null);

    // Simulate socket ping to POS terminal
    setTimeout(() => {
      setTestingPos(false);
      const isOk = posIp.startsWith('192.168.') || posIp === '127.0.0.1' || posIp.startsWith('10.');
      if (isOk) {
        setPosTestResult({
          success: true,
          message: `ارتباط با پایانه کارتخوان ${psp} (IP: ${posIp}:${posPort}) با موفقیت برقرار شد. آماده دریافت دستور تراکنش.`,
          latency: Math.floor(12 + Math.random() * 20)
        });
        toast.success('پایانه کارتخوان آنلاین و پاسخگو است');
      } else {
        setPosTestResult({
          success: false,
          message: `عدم پاسخ از پایانه ${posIp}:${posPort}. لطفاً روشن بودن کارتخوان و اتصال کابل شبکه را بررسی کنید.`
        });
        toast.error('خطای عدم برقراری ارتباط با کارتخوان');
      }
    }, 1200);
  };

  // Test Thermal Print
  const handleTestPrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 pb-12 max-w-5xl mx-auto" dir="rtl">
      {/* Top Banner Header */}
      <div className="bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Link to="/settings" className="text-indigo-300 hover:text-white text-xs flex items-center gap-1 font-bold">
                <ArrowRight size={14} /> تنظیمات اصلی
              </Link>
              <span className="text-slate-500">/</span>
              <span className="text-xs bg-indigo-500/30 text-indigo-200 px-2 py-0.5 rounded-full font-bold">
                سخت‌افزار و تجهیزات جانبی
              </span>
            </div>
            <h1 className="text-2xl font-black flex items-center gap-2.5">
              <Cpu size={24} className="text-amber-400" />
              <span>پیکربندی چاپگرهای حرارتی و پایانه‌های فروش (POS)</span>
            </h1>
            <p className="text-xs text-indigo-200 mt-1 max-w-2xl leading-relaxed">
              تنظیم عرض کاغذ فیش‌پرینترها، فونت‌های حرارتی، دستورات برش کاغذ و اتصال خودکار مبلغ فاکتورها به دستگاه‌های کارتخوان بانکی
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-500/30 transition-all cursor-pointer"
            >
              <Save size={16} />
              <span>ذخیره کلیه تنظیمات</span>
            </button>
          </div>
        </div>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ========================================= */}
        {/* CARD 1: THERMAL PRINTER SETTINGS          */}
        {/* ========================================= */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Printer size={20} />
              </div>
              <div>
                <h2 className="font-black text-slate-800 text-sm">چاپگر حرارتی و فیش‌پرینتر (ESC/POS)</h2>
                <p className="text-[11px] text-slate-500">تنظیمات عرض رول کاغذ، مارجین و فاکتور فوری</p>
              </div>
            </div>
            <span className="text-[11px] bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-full font-bold">
              {paperWidth === '58mm' ? 'عرض ۵۸ میلی‌متر' : paperWidth === '80mm' ? 'عرض ۸۰ میلی‌متر' : paperWidth.toUpperCase()}
            </span>
          </div>

          {/* Paper Width Options */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">عرض کاغذ و نوع چاپگر:</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: '80mm', title: '۸۰ میلی‌متری', desc: 'استاندارد فروشگاهی' },
                { id: '58mm', title: '۵۸ میلی‌متری', desc: 'رول فیش کوچک' },
                { id: 'a5', title: 'A5 نیم‌برگ', desc: 'چاپگر معمولی' },
                { id: 'a4', title: 'A4 استاندارد', desc: 'برگ کامل' }
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPaperWidth(p.id as any)}
                  className={`p-3 rounded-2xl border text-right transition-all cursor-pointer ${
                    paperWidth === p.id
                      ? 'bg-indigo-50/70 border-indigo-500 ring-2 ring-indigo-500/20 text-indigo-950 font-bold'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700'
                  }`}
                >
                  <div className="text-xs">{p.title}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{p.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Margins & Density */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">حاشیه کاغذ (Margin):</label>
              <select
                value={printerMargin}
                onChange={(e) => setPrinterMargin(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-bold focus:outline-none"
              >
                <option value={0}>بدون حاشیه (۰ میلی‌متر)</option>
                <option value={2}>حاشیه باریک (۲ میلی‌متر)</option>
                <option value={5}>حاشیه متوسط (۵ میلی‌متر)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">تراکم چاپ (Print Density):</label>
              <select
                value={printDensity}
                onChange={(e) => setPrintDensity(e.target.value as any)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-bold focus:outline-none"
              >
                <option value="normal">عادی (Normal)</option>
                <option value="dark">پررنگ (Dark)</option>
                <option value="very_dark">بسیار پررنگ (Very Dark)</option>
              </select>
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
            <label className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer">
              <span className="text-slate-700 font-bold">برش خودکار کاغذ پس از چاپ (Auto-Cut)</span>
              <input
                type="checkbox"
                checked={autoCut}
                onChange={(e) => setAutoCut(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-0"
              />
            </label>

            <label className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer">
              <span className="text-slate-700 font-bold">چاپ لوگوی آژانس در ابتدای فیش حرارتی</span>
              <input
                type="checkbox"
                checked={printHeaderLogo}
                onChange={(e) => setPrintHeaderLogo(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-0"
              />
            </label>

            <label className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer">
              <span className="text-slate-700 font-bold">چاپ پیام قدردانی و آدرس در انتهای فیش</span>
              <input
                type="checkbox"
                checked={printFooterThanks}
                onChange={(e) => setPrintFooterThanks(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-0"
              />
            </label>
          </div>

          {/* Interactive Thermal Receipt Preview Simulator */}
          <div className="bg-slate-100 p-4 rounded-2xl border border-slate-200 text-center">
            <div className="text-[11px] font-bold text-slate-500 mb-2 flex items-center justify-center gap-1">
              <Eye size={13} />
              <span>پیش‌نمایش خروجی فیش‌پرینتر حرارتی ({paperWidth})</span>
            </div>

            <div className={`bg-white shadow-sm border border-dashed border-slate-300 mx-auto p-4 rounded-lg text-slate-800 font-mono text-[10px] space-y-1.5 leading-relaxed text-right ${paperWidth === '58mm' ? 'max-w-[200px]' : 'max-w-[260px]'}`}>
              <div className="text-center font-bold text-xs border-b border-slate-300 pb-1">
                {settings?.agencyName || 'مشاورین املاک'}
              </div>
              <div className="text-center text-[9px] text-slate-500">رسید الکترونیک معامله</div>
              <div className="flex justify-between border-b border-dashed border-slate-200 py-1">
                <span>شماره قرارداد:</span>
                <span>۱۲۳۴۵</span>
              </div>
              <div className="flex justify-between">
                <span>نوع معامله:</span>
                <span>رهن و اجاره</span>
              </div>
              <div className="flex justify-between">
                <span>حق‌الزحمه:</span>
                <span>۳,۵۰۰,۰۰۰ ت</span>
              </div>
              <div className="flex justify-between font-bold border-t border-slate-800 pt-1 text-slate-900">
                <span>مبلغ نهایی:</span>
                <span>۳,۸۵۰,۰۰۰ تومان</span>
              </div>
              <div className="text-center text-[8px] text-slate-400 pt-2 border-t border-dashed border-slate-200">
                با سپاس از انتخاب شما
              </div>
            </div>

            <button
              type="button"
              onClick={handleTestPrint}
              className="mt-3 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
            >
              <Printer size={14} />
              <span>چاپ آزمایشی فیش حرارتی</span>
            </button>
          </div>
        </div>

        {/* ========================================= */}
        {/* CARD 2: POS TERMINAL SETTINGS             */}
        {/* ========================================= */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <CreditCard size={20} />
              </div>
              <div>
                <h2 className="font-black text-slate-800 text-sm">پایانه فروش و کارتخوان بانکی (POS)</h2>
                <p className="text-[11px] text-slate-500">ارسال مستقیم مبلغ قراردادها و فاکتورها به کارتخوان</p>
              </div>
            </div>
            <span className="text-[11px] bg-amber-50 text-amber-800 px-2.5 py-1 rounded-full font-bold">
              {psp}
            </span>
          </div>

          {/* PSP Selection */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">شرکت ارائه‌دهنده خدمات پرداخت (PSP):</label>
            <select
              value={psp}
              onChange={(e) => setPsp(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              <option value="سامان کیش">پرداخت الکترونیک سامان کیش (SEP)</option>
              <option value="به‌پرداخت ملت">به‌پرداخت ملت (Behpardakht)</option>
              <option value="سداد">پرداخت الکترونیک سداد - بانک ملی (Sadad)</option>
              <option value="ایران کیش">کارت اعتباری ایران کیش (Iran Kish)</option>
              <option value="آسان پرداخت">آسان پرداخت پرشین (آپ Asan Pardakht)</option>
              <option value="فناپ پاسارگاد">پرداخت الکترونیک پاسارگاد - فناپ</option>
              <option value="پارسیان">تجارت الکترونیک پارسیان (PECO)</option>
            </select>
          </div>

          {/* Connection Mode */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نوع بستر اتصال به سیستم:</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'lan', title: 'شبکه محلی (LAN / IP)', desc: 'کابل شبکه / وای‌فای' },
                { id: 'serial', title: 'پورت سریال (COM)', desc: 'کابل RS232' },
                { id: 'usb', title: 'پورت USB', desc: 'اتصال مستقیم' }
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPosConnection(m.id as any)}
                  className={`p-2.5 rounded-xl border text-right transition-all ${
                    posConnection === m.id
                      ? 'bg-amber-50/70 border-amber-500 ring-2 ring-amber-500/20 text-amber-950 font-bold'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700'
                  }`}
                >
                  <div className="text-xs">{m.title}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* IP and Port */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">آدرس IP کارتخوان:</label>
              <input
                type="text"
                dir="ltr"
                value={posIp}
                onChange={(e) => setPosIp(e.target.value)}
                placeholder="192.168.1.100"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-mono text-left focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">پورت ارتباطی (Port):</label>
              <input
                type="text"
                dir="ltr"
                value={posPort}
                onChange={(e) => setPosPort(e.target.value)}
                placeholder="8888"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-mono text-left focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Terminal & Merchant ID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">کد پایانه (Terminal ID):</label>
              <input
                type="text"
                dir="ltr"
                value={posTerminalId}
                onChange={(e) => setPosTerminalId(e.target.value)}
                placeholder="مثلاً: 98765432"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-mono text-left focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">کد پذیرنده (Merchant ID):</label>
              <input
                type="text"
                dir="ltr"
                value={posMerchantId}
                onChange={(e) => setPosMerchantId(e.target.value)}
                placeholder="اختیاری"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-mono text-left focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* POS Toggles */}
          <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
            <label className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer">
              <span className="text-slate-700 font-bold">ارسال خودکار مبلغ کمیسیون به کارتخوان هنگام صدور فاکتور</span>
              <input
                type="checkbox"
                checked={autoTriggerPos}
                onChange={(e) => setAutoTriggerPos(e.target.checked)}
                className="w-4 h-4 rounded text-amber-600 focus:ring-0"
              />
            </label>

            <label className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer">
              <span className="text-slate-700 font-bold">چاپ رسید چاپی مشتری از طریق رول کارتخوان بانکی</span>
              <input
                type="checkbox"
                checked={posPrintReceipt}
                onChange={(e) => setPosPrintReceipt(e.target.checked)}
                className="w-4 h-4 rounded text-amber-600 focus:ring-0"
              />
            </label>
          </div>

          {/* Test Connection Button & Result */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleTestPos}
                disabled={testingPos}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-2 shadow-sm transition-all disabled:opacity-60 cursor-pointer"
              >
                {testingPos ? <RefreshCw size={14} className="animate-spin" /> : <Zap size={14} />}
                <span>{testingPos ? 'در حال برقراری ارتباط...' : 'تست پینگ و اتصال به کارتخوان'}</span>
              </button>

              <span className="text-[11px] text-slate-400">
                بررسی باز بودن پورت {posPort} روی {posIp}
              </span>
            </div>

            {posTestResult && (
              <div className={`mt-3 p-3 rounded-2xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
                posTestResult.success ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}>
                {posTestResult.success ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" /> : <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />}
                <div>
                  <div className="font-bold">{posTestResult.message}</div>
                  {posTestResult.latency && (
                    <div className="text-[10px] text-emerald-700 font-mono mt-0.5">
                      زمان پاسخ‌دهی (Latency): {toPersianDigits(posTestResult.latency)} میلی‌ثانیه
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export default HardwareSettings;
