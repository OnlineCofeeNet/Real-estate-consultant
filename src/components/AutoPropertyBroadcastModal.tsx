import React, { useState, useEffect } from 'react';
import { 
  Send, X, Copy, Check, MessageSquare, Smartphone, 
  Building2, Sparkles, CheckCircle2, AlertTriangle, Eye, RefreshCw, 
  ShieldCheck, Image as ImageIcon, Volume2, Share2, Layers, Bot,
  Users, CheckSquare, Square
} from 'lucide-react';
import type { Property, Settings, PropertyMedia } from '../types';
import { toPersianDigits, formatCurrency, appendAgencySignature } from '../utils/format';
import { db, useLiveQuery } from '../db/db';
import axios from 'axios';
import toast from 'react-hot-toast';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { sanitizeUrl } from '../utils/sanitize';
import { compactPayload, normalizeOptionalNumber, normalizeOptionalString, normalizeRequiredString, normalizeStringArray } from '../utils/payloadNormalizer';

interface AutoPropertyBroadcastModalProps {
  isOpen: boolean;
  onClose: () => void;
  property: Property | null;
  onOpenInstagramModal?: (prop: Property) => void;
}

export const AutoPropertyBroadcastModal: React.FC<AutoPropertyBroadcastModalProps> = ({
  isOpen,
  onClose,
  property,
  onOpenInstagramModal
}) => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const { isLocked, runWithLock } = useSubmitLock();

  // Selected Channels & Groups (Telegram, Bale, Rubika)
  const [targetTelegram, setTargetTelegram] = useState<boolean>(true);
  const [targetBale, setTargetBale] = useState<boolean>(true);
  const [targetRubika, setTargetRubika] = useState<boolean>(Boolean(settings?.rubikaAgencyId || settings?.rubikaToken));

  const [telegramTarget, setTelegramTarget] = useState(settings?.telegramAgencyId || '@amlak_channel');
  const [baleTarget, setBaleTarget] = useState(settings?.baleAgencyId || '@amlak_bale_channel');
  const [rubikaTarget, setRubikaTarget] = useState(settings?.rubikaAgencyId || '');

  // Media (Images) of the property
  const [propertyImages, setPropertyImages] = useState<string[]>([]);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [attachImage, setAttachImage] = useState(true);

  // AI Generated Marketing Text
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiTone, setAiTone] = useState<'luxury' | 'friendly' | 'formal' | 'short'>('luxury');
  const [postText, setPostText] = useState('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [autoSendNextTime, setAutoSendNextTime] = useState(settings?.autoBroadcastOnCreate || false);

  // Fetch images associated with this property from API / Dexie
  useEffect(() => {
    if (!property?.id) return;
    axios.get(`/api/propertyMedia/${property.id}`)
      .then(({ data }) => {
        if (Array.isArray(data) && data.length > 0) {
          const imgs = data
            .filter((m: any) => !m.type || m.type === 'image')
            .map((m: any) => sanitizeUrl(m.url))
            .filter((u: string | null): u is string => Boolean(u));
          setPropertyImages(imgs);
          if (imgs.length > 0) setSelectedImage(imgs[0]);
        }
      })
      .catch(() => {
        // Fallback: check if primary image is cached
      });
  }, [property?.id]);

  // Generate marketing description with STRICT EXCLUSION of owner & resident info
  const generateCleanMarketingMessage = (customAiText?: string) => {
    if (!property) return '';
    const isRent = property.transactionType === 'rent' || property.transactionType === 'mortgage' || property.transactionType === 'rent_mortgage';
    const txLabel = property.transactionType === 'sale' ? 'فروش فوری' : property.transactionType === 'mortgage' ? 'رهن کامل' : isRent ? 'رهن و اجاره' : 'واگذاری ویژه';
    const propTypeLabel = property.propertyType === 'apartment' ? 'آپارتمان' : property.propertyType === 'villa' ? 'ویلا' : property.propertyType === 'shop' ? 'مغازه / تجاری' : property.propertyType === 'office' ? 'دفتر اداری' : 'ملک';

    let lines: string[] = [];
    lines.push(`🔥 فرصت استثنایی املاک: ${property.title}`);
    lines.push(`🏢 نوع ملک: ${propTypeLabel} (${txLabel})`);
    if (property.code) lines.push(`🔢 کد فایل: ${toPersianDigits(property.code)}`);
    if (property.area) lines.push(`📐 متراژ: ${toPersianDigits(property.area)} متر مربع`);
    if (property.bedrooms) lines.push(`🛏 تعداد اتاق خواب: ${toPersianDigits(property.bedrooms)} خواب`);
    if (property.floor != null) lines.push(`🏢 طبقه: ${toPersianDigits(property.floor)} ${property.totalFloors ? `از ${toPersianDigits(property.totalFloors)}` : ''}`);
    if (property.yearBuilt) lines.push(`📅 سال ساخت: ${toPersianDigits(property.yearBuilt)}`);
    if (property.parkingSpaces) lines.push(`🚗 پارکینگ: ${toPersianDigits(property.parkingSpaces)} واحد سندی`);
    if (property.neighborhood) lines.push(`📍 محدوده / لوکیشن: ${property.neighborhood}`);

    lines.push('');
    lines.push('💰 شرایط مالی:');
    if (property.price && !isRent) {
      lines.push(`• قیمت کل: ${formatCurrency(property.price)}`);
      if (property.area && property.price) {
        const perMeter = Math.round(property.price / property.area);
        lines.push(`• قیمت هر متر: ${formatCurrency(perMeter)}`);
      }
    }
    if (property.deposit) {
      lines.push(`• ودیعه (رهن): ${formatCurrency(property.deposit)}`);
    }
    if (property.rent || property.monthlyRent) {
      lines.push(`• اجاره ماهانه: ${formatCurrency(property.rent || property.monthlyRent)}`);
    }

    if (Array.isArray(property.features) && property.features.length > 0) {
      lines.push('');
      lines.push(`✨ امکانات: ${property.features.join(' • ')}`);
    }

    // AI generated text or description
    if (customAiText) {
      lines.push('');
      lines.push(`📝 معرفی توسط کارشناس هوش مصنوعی:\n${customAiText}`);
    } else if (property.description) {
      lines.push('');
      lines.push(`📝 توضیحات تکمیلی: ${property.description}`);
    }

    lines.push('');
    lines.push('📞 جهت مشاوره رایگان، هماهنگی و بازدید اختصاصی تماس بگیرید:');
    
    // CRITICAL: We strictly attach ONLY Agency and Agent info, NEVER owner/resident info!
    return appendAgencySignature(lines.join('\n'), settings);
  };

  // Initial text setup
  useEffect(() => {
    setPostText(generateCleanMarketingMessage());
  }, [property, settings]);

  // Call Gemini AI on backend to generate high-converting Persian copy
  const handleGenerateAiDescription = () => runWithLock('generate-ai-ad', async () => {
    if (!property) return;
    setGeneratingAi(true);
    try {
      const res = await axios.post('/api/ai/generate-property-ad', compactPayload({
        title: normalizeRequiredString(property.title, 'ملک'),
        dealType: normalizeRequiredString(property.dealType || property.transactionType, 'sale'),
        propertyType: normalizeRequiredString(property.propertyType, 'apartment'),
        area: normalizeOptionalNumber(property.area) || 100,
        rooms: normalizeOptionalNumber(property.bedrooms) || 2,
        floor: normalizeOptionalNumber(property.floor, true) ?? 1,
        neighborhood: normalizeOptionalString(property.neighborhood) || 'محدوده دنج منطقه',
        price: normalizeOptionalNumber(property.price),
        deposit: normalizeOptionalNumber(property.deposit),
        monthlyRent: normalizeOptionalNumber(property.rent || property.monthlyRent),
        features: normalizeStringArray(property.features).length > 0 ? normalizeStringArray(property.features) : ['پارکینگ', 'آسانسور', 'انباری'],
        tone: aiTone
      }));

      if (res.data?.description) {
        const fullMessage = generateCleanMarketingMessage(res.data.description);
        setPostText(fullMessage);
        toast.success('متن جذاب تبلیغاتی توسط هوش مصنوعی با موفقیت نگارش شد');
      }
    } catch (err: any) {
      toast.error('خطا در ارتباط با هوش مصنوعی. از متن هوشمند پیش‌فرض استفاده شد.');
    } finally {
      setGeneratingAi(false);
    }
  });

  const handleCopy = () => {
    navigator.clipboard.writeText(postText);
    setCopied(true);
    toast.success('متن آگهی در حافظه کپی شد');
    setTimeout(() => setCopied(false), 2000);
  };

  // Broadcast to selected groups and channels
  const handleBroadcast = () => runWithLock('broadcast-channels', async () => {
    const targets: { platform: 'telegram' | 'bale' | 'rubika'; chatId: string; name: string }[] = [];
    if (targetTelegram && telegramTarget.trim()) {
      targets.push({ platform: 'telegram', chatId: telegramTarget.trim(), name: 'کانال/گروه تلگرام' });
    }
    if (targetBale && baleTarget.trim()) {
      targets.push({ platform: 'bale', chatId: baleTarget.trim(), name: 'کانال/گروه بله' });
    }
    if (targetRubika && rubikaTarget.trim()) {
      targets.push({ platform: 'rubika', chatId: rubikaTarget.trim(), name: 'کانال روبیکا' });
    }

    if (targets.length === 0) {
      toast.error('لطفاً حداقل یک پلتفرم و شناسه کانال/گروه را انتخاب فرمایید');
      return;
    }

    setSending(true);
    let successCount = 0;
    const errors: string[] = [];
    const safeSelectedImg = attachImage ? sanitizeUrl(selectedImage) : null;

    try {
      // Save auto-broadcast preference
      if (settings) {
        await db.settings.update(1, { autoBroadcastOnCreate: autoSendNextTime });
      }

      for (const t of targets) {
        try {
          const res = await axios.post('/api/send-message', compactPayload({
            platform: t.platform,
            chatId: normalizeRequiredString(t.chatId),
            message: normalizeRequiredString(postText),
            imageBase64: safeSelectedImg || undefined
          }));

          if (res.data?.success || res.data?.ok) {
            successCount++;
          } else {
            errors.push(`${t.name}: ${res.data?.error || 'ارسال ناموفق'}`);
          }
        } catch (err: any) {
          errors.push(`${t.name}: ${err.message}`);
        }
      }

      if (successCount > 0) {
        toast.success(
          `ملک با موفقیت همراه با تصویر و مشخصات به ${toPersianDigits(successCount)} کانال/گروه بات ارسال گردید! 🎉`,
          { duration: 5000 }
        );
        onClose();
      } else {
        toast.error('ارسال به کانال‌ها ناموفق بود. عضویت بات در کانال یا دسترسی ادمین را بررسی فرمایید.');
      }
    } finally {
      setSending(false);
    }
  });

  if (!isOpen || !property) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] flex flex-col">
        
        {/* Header */}
        <div className="bg-gradient-to-l from-indigo-950 via-slate-900 to-indigo-900 text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center border border-indigo-400/30">
              <Send size={22} className="animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-extrabold text-sm sm:text-base text-white">
                  ارسال اتوماتیک ملک در گروه‌ها و کانال‌های بات
                </h2>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
                  اتوماسیون هوشمند
                </span>
              </div>
              <p className="text-xs text-indigo-200 mt-0.5">
                ارسال با تصویر ملک، مشخصات کامل، متن هوش مصنوعی و اطلاعات مشاور (بدون اطلاعات محرمانه مالک و ساکن)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs flex-1">
          
          {/* Privacy Guarantee Banner (CRITICAL REQUIREMENT) */}
          <div className="bg-emerald-50 border border-emerald-300/80 rounded-2xl p-3 sm:p-3.5 flex items-start gap-3 text-emerald-950">
            <ShieldCheck size={22} className="text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-xs sm:text-sm text-emerald-900 flex items-center gap-2">
                <span>تضمین امنیت حریم خصوصی و عدم افشای اطلاعات مالک</span>
                <span className="text-[10px] bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-md font-bold">محرمانه</span>
              </div>
              <p className="text-[11px] text-emerald-800 leading-relaxed mt-1">
                اطلاعات صاحب ملک {property.ownerName ? `(نام: ${property.ownerName})` : ''}، شماره تماس مالک {property.ownerPhone ? `(تلفن: ${property.ownerPhone})` : ''}، مشخصات ساکن فعلی و یادداشت‌های خصوصی <strong>به هیچ عنوان در متن و تصاویر ارسالی به کانال‌ها و گروه‌ها درج نخواهد شد</strong> و فقط اطلاعات عمومی مشاور املاک ارسال می‌گردد.
              </p>
            </div>
          </div>

          {/* Property Image Attachment Section */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachImage}
                  onChange={(e) => setAttachImage(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <ImageIcon size={15} className="text-indigo-600" />
                <span>ارسال همراه با تصویر ملک (پیوست تصویر به پست)</span>
              </label>

              {propertyImages.length > 0 && (
                <span className="text-[11px] text-slate-500 font-mono">
                  {toPersianDigits(propertyImages.length)} تصویر موجود
                </span>
              )}
            </div>

            {attachImage && (
              <div>
                {propertyImages.length > 0 ? (
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {propertyImages.map((imgUrl, idx) => {
                      const safeImg = sanitizeUrl(imgUrl);
                      if (!safeImg) return null;
                      return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedImage(safeImg)}
                        className={`relative w-20 h-16 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                          selectedImage === safeImg 
                            ? 'border-indigo-600 ring-2 ring-indigo-500/20 shadow-sm' 
                            : 'border-slate-200 hover:border-slate-300 opacity-75'
                        }`}
                      >
                        <img src={safeImg} alt={`عکس ${idx + 1}`} className="w-full h-full object-cover" />
                        {selectedImage === safeImg && (
                          <span className="absolute top-1 right-1 bg-indigo-600 text-white rounded-full p-0.5">
                            <Check size={10} />
                          </span>
                        )}
                      </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3 text-amber-800 text-xs flex items-center gap-2">
                    <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                    <span>هنوز تصویری برای این ملک در بخش گالری آپلود نشده است؛ پیام متنی بدون تصویر یا با لوگوی املاک ارسال می‌شود.</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* AI Generator Toolbar */}
          <div className="bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-purple-600 text-white shadow-xs">
                  <Sparkles size={16} />
                </span>
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-purple-950">
                    تولید متن تبلیغاتی فوق‌العاده با هوش مصنوعی (AI)
                  </h4>
                  <p className="text-[11px] text-purple-800/80">
                    هوش مصنوعی با در نظر گرفتن نقاط قوت ملک، متنی گیرا و حرفه‌ای تنظیم می‌کند
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={aiTone}
                  onChange={(e) => setAiTone(e.target.value as any)}
                  className="bg-white border border-purple-200 rounded-xl px-2.5 py-1.5 text-xs text-purple-950 font-bold focus:outline-none"
                >
                  <option value="luxury">لحن لوکس و فاخر ✨</option>
                  <option value="friendly">لحن صمیمی و دوستانه 🏡</option>
                  <option value="formal">لحن رسمی و اداری 🏢</option>
                  <option value="short">خلاصه و مناسب پیامک ⚡</option>
                </select>

                <button
                  type="button"
                  onClick={handleGenerateAiDescription}
                  disabled={generatingAi || isLocked('generate-ai-ad')}
                  className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {generatingAi || isLocked('generate-ai-ad') ? <RefreshCw size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>{generatingAi || isLocked('generate-ai-ad') ? 'در حال نگارش...' : 'تولید متن با AI'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Target Channels & Groups */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                <Bot size={15} className="text-sky-600" />
                <span>کانال‌ها و گروه‌های مقصد بات:</span>
              </span>
              <span className="text-[11px] text-slate-500">بات باید ادمین یا عضو این گروه‌ها باشد</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Telegram */}
              <div className="space-y-1.5 bg-white p-2.5 rounded-xl border border-slate-200">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={targetTelegram}
                    onChange={(e) => setTargetTelegram(e.target.checked)}
                    className="rounded text-sky-600"
                  />
                  <span>تلگرام (کانال/سوپرگروه)</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={telegramTarget}
                  onChange={(e) => setTelegramTarget(e.target.value)}
                  placeholder="@amlak_channel"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-mono focus:outline-none"
                />
              </div>

              {/* Bale */}
              <div className="space-y-1.5 bg-white p-2.5 rounded-xl border border-slate-200">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={targetBale}
                    onChange={(e) => setTargetBale(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <span>بله (کانال/گروه Bale)</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={baleTarget}
                  onChange={(e) => setBaleTarget(e.target.value)}
                  placeholder="@bale_channel"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-mono focus:outline-none"
                />
              </div>

              {/* Rubika */}
              <div className="space-y-1.5 bg-white p-2.5 rounded-xl border border-slate-200">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={targetRubika}
                    onChange={(e) => setTargetRubika(e.target.checked)}
                    className="rounded text-purple-600"
                  />
                  <span>روبیکا (کانال/گروه)</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={rubikaTarget}
                  onChange={(e) => setRubikaTarget(e.target.value)}
                  placeholder="شناسه کانال روبیکا"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-mono focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Post Message Editor */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <Eye size={14} className="text-indigo-600" />
                <span>متن نهایی ارسالی به کانال‌ها و گروه‌ها (قابل ویرایش):</span>
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                <span>{copied ? 'کپی شد' : 'کپی متن'}</span>
              </button>
            </div>

            <textarea
              rows={8}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs text-slate-800 leading-relaxed font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              placeholder="متن آگهی..."
            />
          </div>

          {/* Quick Instagram Studio Trigger (Requirement 7) */}
          {onOpenInstagramModal && (
            <div className="bg-gradient-to-r from-pink-50 via-rose-50 to-amber-50 border border-rose-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 text-white flex items-center justify-center font-bold text-xs shadow-xs">
                  📸
                </div>
                <div>
                  <span className="font-bold text-slate-800 block text-xs">
                    انتشار در اینستاگرام (پست، استوری، ریلز)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    ساخت خودکار بنر استوری ۹:۱۶ و سناریوی ریلز برای این ملک
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInstagramModal(property);
                }}
                className="px-3.5 py-1.5 bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-700 hover:to-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <span>استودیو اینستاگرام</span>
              </button>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="bg-slate-50 p-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSendNextTime}
              onChange={(e) => setAutoSendNextTime(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-indigo-500"
            />
            <span>ارسال اتوماتیک پس از هر بار ثبت ملک جدید در آینده</span>
          </label>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs cursor-pointer"
            >
              انصراف
            </button>

            <button
              type="button"
              onClick={handleBroadcast}
              disabled={sending || isLocked('broadcast-channels')}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-2 shadow-md shadow-indigo-200 disabled:opacity-60 cursor-pointer"
            >
              {sending || isLocked('broadcast-channels') ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
              <span>{sending || isLocked('broadcast-channels') ? 'در حال ارسال به کانال‌ها و گروه‌ها...' : 'ارسال به کانال‌ها و گروه‌های انتخابی'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
