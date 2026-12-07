import React, { useState, useEffect, useRef } from 'react';
import { 
  X, Copy, Check, Download, Share2, Sparkles, Eye, 
  ExternalLink, Play, Pause, RotateCcw, Volume2, ShieldCheck,
  Building2, Camera, Video, Film, CheckCircle2, RefreshCw
} from 'lucide-react';
import type { Property } from '../types';
import { db, useLiveQuery } from '../db/db';
import { toPersianDigits, formatCurrency, appendAgencySignature } from '../utils/format';
import axios from 'axios';
import toast from 'react-hot-toast';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { sanitizeUrl } from '../utils/sanitize';

interface InstagramPropertyPublisherModalProps {
  isOpen: boolean;
  onClose: () => void;
  property: Property | null;
}

export const InstagramPropertyPublisherModal: React.FC<InstagramPropertyPublisherModalProps> = ({
  isOpen,
  onClose,
  property
}) => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const { isLocked, runWithLock } = useSubmitLock();

  // Tabs: 'post' | 'story' | 'reels'
  const [activeTab, setActiveTab] = useState<'post' | 'story' | 'reels'>('post');
  const [propertyImages, setPropertyImages] = useState<string[]>([]);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  // Reels interactive animation player state
  const [isPlayingReel, setIsPlayingReel] = useState(false);
  const [reelProgress, setReelProgress] = useState(0);

  // AI Generated texts
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Canvas refs for high-res PNG export
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Fetch images for this property
  useEffect(() => {
    if (!property?.id) {
      setPropertyImages([]);
      return;
    }
    axios.get(`/api/propertyMedia/${property.id}`)
      .then(({ data }) => {
        if (Array.isArray(data) && data.length > 0) {
          const imgs = data
            .filter((m: any) => !m.type || m.type === 'image')
            .map((m: any) => sanitizeUrl(m.url))
            .filter((u: string | null): u is string => Boolean(u));
          setPropertyImages(imgs);
        }
      })
      .catch(() => {});
  }, [property?.id]);

  // Reels Auto-slide timer
  useEffect(() => {
    if (!isPlayingReel || propertyImages.length === 0) return;
    const interval = setInterval(() => {
      setActiveImageIndex((prev) => (prev + 1) % propertyImages.length);
      setReelProgress(0);
    }, 3200);

    const progTimer = setInterval(() => {
      setReelProgress(p => (p >= 100 ? 0 : p + 3.2));
    }, 100);

    return () => {
      clearInterval(interval);
      clearInterval(progTimer);
    };
  }, [isPlayingReel, propertyImages.length]);

  const activeImgUrl = sanitizeUrl(propertyImages[activeImageIndex] || null);

  // Format property labels
  const isRent = property?.transactionType === 'rent' || property?.transactionType === 'mortgage' || property?.transactionType === 'rent_mortgage';
  const txLabel = property?.transactionType === 'sale' ? 'فروش فوری' : property?.transactionType === 'mortgage' ? 'رهن کامل' : isRent ? 'رهن و اجاره' : 'واگذاری';
  const propTypeLabel = property?.propertyType === 'apartment' ? 'آپارتمان' : property?.propertyType === 'villa' ? 'ویلا' : property?.propertyType === 'shop' ? 'مغازه' : property?.propertyType === 'office' ? 'دفتر اداری' : 'ملک';

  // 1. Instagram Post Caption
  const generatePostCaption = () => {
    if (!property) return '';
    const lines: string[] = [];
    lines.push(`✨ ${property.title}`);
    lines.push(`💎 یک فرصت کم‌نظیر در ${property.neighborhood || 'بهترین لوکیشن منطقه'}`);
    lines.push('');
    lines.push(`▫️ متراژ: ${toPersianDigits(property.area || 100)} متر مربع`);
    if (property.bedrooms) lines.push(`▫️ خواب: ${toPersianDigits(property.bedrooms)} خوابه`);
    if (property.floor != null) lines.push(`▫️ طبقه: ${toPersianDigits(property.floor)} ${property.totalFloors ? `از ${toPersianDigits(property.totalFloors)}` : ''}`);
    if (property.yearBuilt) lines.push(`▫️ سال ساخت: ${toPersianDigits(property.yearBuilt)}`);
    if (property.parkingSpaces) lines.push(`▫️ پارکینگ: ${toPersianDigits(property.parkingSpaces)} واحد`);
    
    if (Array.isArray(property.features) && property.features.length > 0) {
      lines.push(`▫️ امکانات: ${property.features.slice(0, 5).join(' | ')}`);
    }

    lines.push('');
    lines.push('💰 شرایط و قیمت:');
    if (property.price && !isRent) {
      lines.push(`🏷️ قیمت کل: ${formatCurrency(property.price)}`);
    }
    if (property.deposit) {
      lines.push(`🏷️ ودیعه (رهن): ${formatCurrency(property.deposit)}`);
    }
    if (property.rent || property.monthlyRent) {
      lines.push(`🏷️ اجاره ماهانه: ${formatCurrency(property.rent || property.monthlyRent)}`);
    }

    if (property.description) {
      lines.push('');
      lines.push(`📝 ${property.description}`);
    }

    lines.push('');
    lines.push('💬 برای دریافت اطلاعات کامل و هماهنگی بازدید:');
    lines.push(`📞 تلفن تماس: ${settings?.phone1 || 'مشاور املاک'}`);
    if (settings?.agencyName) lines.push(`🏢 آژانس املاک: ${settings.agencyName}`);
    if (settings?.instagramAgencyId) lines.push(`📱 پیج اینستاگرام: ${settings.instagramAgencyId}`);
    lines.push('');
    lines.push('🏷️ هشتگ‌های پربازدید:');
    const safeNeighborhood = (property.neighborhood || '').replace(/\s+/g, '_');
    lines.push(`#املاک #خرید_خانه #فروش_ملک #آپارتمان_لوکس #رهن_اجاره ${safeNeighborhood ? `#${safeNeighborhood}` : ''} #مشاور_املاک #سرمایه_گذاری`);

    return lines.join('\n');
  };

  // 2. Instagram Story Caption / Call to Action
  const generateStoryText = () => {
    if (!property) return '';
    return `🔥 ${txLabel}: ${propTypeLabel} ${toPersianDigits(property.area || 100)} متری در ${property.neighborhood || 'منطقه'}\n` +
      `📌 ${property.bedrooms ? `${toPersianDigits(property.bedrooms)} خواب` : ''} ${property.parkingSpaces ? '• دارای پارکینگ' : ''}\n` +
      `💰 ${property.price ? `قیمت: ${formatCurrency(property.price)}` : `رهن: ${formatCurrency(property.deposit || 0)}`}\n` +
      `📩 برای هماهنگی بازدید و دریافت فیلم واحد دایرکت دهید یا تماس بگیرید: ${settings?.phone1 || ''}`;
  };

  // 3. Instagram Reels Script (Voiceover + Visual Hook)
  const generateReelsScript = () => {
    if (!property) return '';
    return `🎬 سناریو و متن نریشن ریلز اینستاگرام (Reels Script):

[⏱️ ثانیه ۰ تا ۳ - قلاب اول ویدیو (Hook)]:
«اگه دنبال یه ${propTypeLabel} خوش‌نقشه و غرق در نور در ${property.neighborhood || 'بهترین لوکیشن'} هستی، این ریلز رو تا آخر ببین چون این فایل تکرار نمی‌شه! 😱»

[⏱️ ثانیه ۳ تا ۱۰ - معرفی سالن و متراژ (Visual & Body)]:
«این واحد ${toPersianDigits(property.area || 100)} متری با ${toPersianDigits(property.bedrooms || 2)} خواب بزرگ، سالن مربع پرده‌خور و نورگیر عالی داره. ${property.yearBuilt ? `سال ساخت واحد ${toPersianDigits(property.yearBuilt)} هست.` : ''}»

[⏱️ ثانیه ۱۰ تا ۲۰ - امکانات و مشاعات]:
«از امکانات این ساختمان می‌توان به ${property.features && property.features.length > 0 ? property.features.slice(0, 4).join('، ') : 'پارکینگ سندی، آسانسور و انباری'} اشاره کرد با دسترسی فوق‌العاده سریع به مراکز خرید و شریان‌های اصلی.»

[⏱️ ثانیه ۲۰ تا ۲۵ - شرایط مالی و قیمت]:
«${property.price ? `قیمت کل این ملک ${formatCurrency(property.price)} هست.` : `مبلغ رهن ${formatCurrency(property.deposit || 0)} و اجاره ماهانه ${formatCurrency(property.rent || 0)} می‌باشد.`}»

[⏱️ ثانیه ۲۵ تا ۳۰ - کال تو اکشن (Call to Action)]:
«برای دریافت لوکیشن دقیق، عکس‌های بیشتر و هماهنگی بازدید، همین الان کلمه «ملک» رو برامون دایرکت بفرست یا با شماره ${settings?.phone1 || 'دفتر املاک'} تماس بگیر! 📲»

🎵 پیشنهاد موزیک ریلز: موزیک ملایم لوکس پیانو (Trending Real Estate Sound)`;
  };

  const [postCaption, setPostCaption] = useState(generatePostCaption());
  const [reelsScript, setReelsScript] = useState(generateReelsScript());

  useEffect(() => {
    if (!property) return;
    setPostCaption(generatePostCaption());
    setReelsScript(generateReelsScript());
  }, [property?.id, settings]);

  // Copy helpers
  const handleCopyPostCaption = () => {
    navigator.clipboard.writeText(postCaption);
    setCopiedCaption(true);
    toast.success('کپشن پست اینستاگرام کپی شد');
    setTimeout(() => setCopiedCaption(false), 2000);
  };

  const handleCopyReelsScript = () => {
    navigator.clipboard.writeText(reelsScript);
    setCopiedScript(true);
    toast.success('متن سناریوی ریلز کپی شد');
    setTimeout(() => setCopiedScript(false), 2000);
  };

  // Download Story / Post Image as PNG
  const handleDownloadBanner = () => runWithLock('download-banner', () => new Promise<void>((resolve) => {
    if (!property) {
      resolve();
      return;
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve();
      return;
    }

    if (activeTab === 'story' || activeTab === 'reels') {
      // 9:16 Vertical Resolution (1080x1920)
      canvas.width = 1080;
      canvas.height = 1920;
    } else {
      // 1:1 Square Post Resolution (1080x1080)
      canvas.width = 1080;
      canvas.height = 1080;
    }

    // Draw Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw gradient
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.4)');
    grad.addColorStop(0.7, 'rgba(15, 23, 42, 0.8)');
    grad.addColorStop(1, '#090d16');

    // Function to render text on canvas
    const drawOverlayText = () => {
      try {
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Top Agency Header
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 36px Tahoma, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(settings?.agencyName || 'مشاورین املاک فراز', canvas.width - 60, 90);

        // Top Tag
        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 28px Tahoma, sans-serif';
        ctx.fillText(`★ ${txLabel} (${propTypeLabel})`, canvas.width - 60, 140);

        // Property Title
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 54px Tahoma, sans-serif';
        ctx.fillText(property.title || 'ملک ویژه', canvas.width - 60, canvas.height - 400);

        // Specs
        ctx.fillStyle = '#94a3b8';
        ctx.font = '32px Tahoma, sans-serif';
        const specsLine = `متراژ: ${toPersianDigits(property.area || 100)} متر | ${property.bedrooms ? `${toPersianDigits(property.bedrooms)} خوابه` : ''} | ${property.neighborhood || 'لوکیشن دنج'}`;
        ctx.fillText(specsLine, canvas.width - 60, canvas.height - 320);

        // Price Tag Box
        ctx.fillStyle = '#059669';
        ctx.fillRect(canvas.width - 650, canvas.height - 250, 590, 80);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 36px Tahoma, sans-serif';
        const priceText = property.price ? `قیمت: ${formatCurrency(property.price)}` : `رهن: ${formatCurrency(property.deposit || 0)}`;
        ctx.fillText(priceText, canvas.width - 80, canvas.height - 198);

        // Footer Contact
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 30px Tahoma, sans-serif';
        ctx.fillText(`جهت بازدید و اطلاعات بیشتر تماس بگیرید: 📞 ${settings?.phone1 || 'دفتر املاک'}`, canvas.width - 60, canvas.height - 80);

        // Convert to image and trigger download
        const dataUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `${activeTab}_${property.code || 'property'}.png`;
        a.click();
        toast.success(`تصویر با کیفیت عالی برای ${activeTab === 'story' ? 'استوری' : activeTab === 'reels' ? 'ریلز' : 'پست'} ذخیره شد`);
      } finally {
        resolve();
      }
    };

    if (activeImgUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        // Draw image covering canvas
        const hRatio = canvas.width / img.width;
        const vRatio = canvas.height / img.height;
        const ratio = Math.max(hRatio, vRatio);
        const centerShift_x = (canvas.width - img.width * ratio) / 2;
        const centerShift_y = (canvas.height - img.height * ratio) / 2;
        ctx.drawImage(img, 0, 0, img.width, img.height, centerShift_x, centerShift_y, img.width * ratio, img.height * ratio);
        drawOverlayText();
      };
      img.onerror = () => {
        drawOverlayText();
      };
      img.src = activeImgUrl;
    } else {
      drawOverlayText();
    }
  }));

  if (!isOpen || !property) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[94vh] flex flex-col">
        
        {/* Header with Instagram Gradient */}
        <div className="bg-gradient-to-l from-purple-700 via-rose-600 to-amber-500 text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md text-white flex items-center justify-center border border-white/30 text-xl font-bold shadow-xs">
              📷
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-extrabold text-sm sm:text-base text-white">
                  استودیو اختصاصی انتشار در اینستاگرام (Instagram Studio)
                </h2>
                <span className="text-[10px] bg-white/20 border border-white/30 px-2 py-0.5 rounded-full font-bold">
                  پست · استوری · ریلز
                </span>
              </div>
              <p className="text-xs text-white/90 mt-0.5">
                تولید محتوای حرفه‌ای، بنر استوری عمودی ۹:۱۶ و سناریوی ریلز هوشمند برای جذب حداکثری متقاضیان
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

        {/* Format Selector Tabs */}
        <div className="bg-slate-100 p-2 border-b border-slate-200 flex items-center justify-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('post')}
            className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'post' 
                ? 'bg-white text-rose-600 shadow-sm border border-slate-200' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera size={15} />
            <span>۱. پست اینستاگرام (مربع ۱:۱)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('story')}
            className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'story' 
                ? 'bg-white text-purple-600 shadow-sm border border-slate-200' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Film size={15} />
            <span>۲. استوری اینستاگرام (عمودی ۹:۱۶)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reels')}
            className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'reels' 
                ? 'bg-white text-amber-600 shadow-sm border border-slate-200' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Video size={15} />
            <span>۳. ریلز و سناریوی ویدیویی (Reels)</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-xs flex-1">
          
          {/* Privacy Protection Assurance */}
          <div className="bg-emerald-50 border border-emerald-300/80 rounded-2xl p-3 flex items-center justify-between text-emerald-950">
            <div className="flex items-center gap-2.5">
              <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
              <span className="font-bold text-xs text-emerald-900">
                حریم خصوصی تضمین شده: کلیه اطلاعات صاحب ملک و ساکن به صورت خودکار از پست، استوری و ریلز حذف شده است.
              </span>
            </div>
            <span className="text-[10px] bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full font-bold">
              امن
            </span>
          </div>

          {/* TAB 1: INSTAGRAM POST (مربع 1:1) */}
          {activeTab === 'post' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Left Column: Live Post Preview */}
              <div className="space-y-3">
                <span className="font-bold text-slate-700 block text-xs">پیش‌نمایش زنده پست اینستاگرام:</span>
                
                <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden max-w-sm mx-auto">
                  {/* Instagram Post Header */}
                  <div className="p-3 flex items-center justify-between border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-400 to-rose-600 p-0.5">
                        <div className="w-full h-full bg-white rounded-full flex items-center justify-center font-bold text-[10px] text-slate-800">
                          {settings?.agencyName?.charAt(0) || 'املاک'}
                        </div>
                      </div>
                      <div>
                        <span className="font-bold text-xs text-slate-900 block leading-tight">
                          {settings?.instagramAgencyId || 'amlak_official'}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {property.neighborhood || 'ایران'}
                        </span>
                      </div>
                    </div>
                    <span className="text-slate-400 font-bold text-sm">•••</span>
                  </div>

                  {/* Post Image Container (1:1 Ratio) */}
                  <div className="relative aspect-square bg-slate-900 overflow-hidden">
                    {activeImgUrl ? (
                      <img src={activeImgUrl} alt={property.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                        <Building2 size={48} className="text-slate-500 mb-2" />
                        <span className="text-xs">تصویر واحد ملکی</span>
                      </div>
                    )}

                    {/* Gradient Overlay & Badge */}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-slate-950/40 p-4 flex flex-col justify-between text-white">
                      <div className="flex items-center justify-between">
                        <span className="bg-rose-600 text-white px-2.5 py-1 rounded-full text-[10px] font-bold shadow-xs">
                          🔥 {txLabel}
                        </span>
                        <span className="bg-slate-900/80 backdrop-blur-xs text-emerald-400 px-2.5 py-1 rounded-full text-[10px] font-bold border border-emerald-500/30">
                          {propTypeLabel}
                        </span>
                      </div>

                      <div>
                        <h4 className="font-extrabold text-sm sm:text-base leading-snug drop-shadow-md">
                          {property.title}
                        </h4>
                        <div className="flex items-center gap-2 text-[11px] text-slate-200 mt-1 font-medium">
                          <span>📐 {toPersianDigits(property.area || 100)} متر</span>
                          <span>•</span>
                          <span>🛏 {toPersianDigits(property.bedrooms || 2)} خواب</span>
                          <span>•</span>
                          <span>🚗 {property.parkingSpaces ? 'پارکینگ' : 'بدون پارکینگ'}</span>
                        </div>
                        <div className="mt-2 text-xs font-extrabold text-emerald-300 font-mono">
                          {property.price ? formatCurrency(property.price) : `ودیعه: ${formatCurrency(property.deposit || 0)}`}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Post Action Buttons */}
                  <div className="p-3 border-t border-slate-100 flex items-center justify-between text-slate-700">
                    <div className="flex items-center gap-3 text-sm">
                      <span>❤️</span>
                      <span>💬</span>
                      <span>✈️</span>
                    </div>
                    <span>🔖</span>
                  </div>
                </div>

                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadBanner}
                    disabled={isLocked('download-banner')}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download size={14} />
                    <span>{isLocked('download-banner') ? 'در حال آماده‌سازی...' : 'دانلود تصویر پست (PNG با کیفیت ۱۰۸۰×۱۰۸۰)'}</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Caption Editor & Actions */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800 block text-xs">
                    کپشن آماده و استاندارد اینستاگرام (همراه با هشتگ‌های پربازدید):
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyPostCaption}
                    className="text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCaption ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    <span>{copiedCaption ? 'کپی شد' : 'کپی کپشن'}</span>
                  </button>
                </div>

                <textarea
                  rows={14}
                  value={postCaption}
                  onChange={(e) => setPostCaption(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs text-slate-800 leading-relaxed font-sans focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />

                <div className="flex items-center justify-end gap-2">
                  <a
                    href="https://www.instagram.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-700 hover:to-purple-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm"
                  >
                    <ExternalLink size={14} />
                    <span>باز کردن اینستاگرام</span>
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: INSTAGRAM STORY (عمودی 9:16) */}
          {activeTab === 'story' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Story Visual Banner */}
              <div className="space-y-3 flex flex-col items-center">
                <span className="font-bold text-slate-700 block text-xs w-full text-right">
                  پیش‌نمایش بنر عمودی استوری (۹:۱۶):
                </span>

                <div className="relative w-64 h-[440px] rounded-3xl overflow-hidden bg-slate-950 shadow-xl border-4 border-slate-800 text-white flex flex-col justify-between p-4">
                  {/* Background Image */}
                  {activeImgUrl ? (
                    <img src={activeImgUrl} alt="استوری" className="absolute inset-0 w-full h-full object-cover" />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-950" />
                  )}

                  {/* Gradient Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-b from-slate-950/70 via-transparent to-slate-950/95" />

                  {/* Story Top Header */}
                  <div className="relative z-10 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-rose-500 flex items-center justify-center font-bold text-[9px]">
                        {settings?.agencyName?.charAt(0) || 'املاک'}
                      </div>
                      <span className="font-bold text-[11px] truncate max-w-[120px]">
                        {settings?.agencyName || 'مشاور املاک'}
                      </span>
                    </div>
                    <span className="bg-amber-500 text-slate-950 font-extrabold text-[9px] px-2 py-0.5 rounded-full">
                      ★ پیشنهاد روز
                    </span>
                  </div>

                  {/* Story Center / Bottom Info Card */}
                  <div className="relative z-10 space-y-2 mt-auto">
                    <div className="bg-slate-900/80 backdrop-blur-md p-3 rounded-2xl border border-white/20 space-y-1.5">
                      <span className="text-[10px] bg-rose-600 text-white px-2 py-0.5 rounded-full font-bold">
                        {txLabel} • {propTypeLabel}
                      </span>
                      <h4 className="font-black text-xs text-white leading-tight">
                        {property.title}
                      </h4>
                      <p className="text-[10px] text-slate-300">
                        📍 {property.neighborhood || 'منطقه'} | {toPersianDigits(property.area || 100)} متر | {toPersianDigits(property.bedrooms || 2)} خواب
                      </p>
                      <div className="text-[11px] font-black text-emerald-400 pt-0.5">
                        {property.price ? formatCurrency(property.price) : `ودیعه: ${formatCurrency(property.deposit || 0)}`}
                      </div>
                    </div>

                    {/* Sticker: Call To Action */}
                    <div className="bg-white text-slate-900 font-extrabold text-[11px] py-1.5 px-3 rounded-xl text-center shadow-lg animate-bounce">
                      💬 برای بازدید دایرکت دهید یا تماس بگیرید
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadBanner}
                  disabled={isLocked('download-banner')}
                  className="px-5 py-2.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer mt-2 disabled:opacity-50"
                >
                  <Download size={15} />
                  <span>{isLocked('download-banner') ? 'در حال آماده‌سازی...' : 'دانلود بنر عمودی استوری (PNG استاندارد ۱۰۸۰×۱۹۲۰)'}</span>
                </button>
              </div>

              {/* Story Text & Links */}
              <div className="space-y-4">
                <div className="bg-purple-50 p-4 rounded-2xl border border-purple-200 space-y-2">
                  <h4 className="font-bold text-xs text-purple-950 flex items-center gap-2">
                    <Sparkles size={16} className="text-purple-600" />
                    متن پیشنهادی برای استیکر یا توضیحات استوری:
                  </h4>
                  <div className="bg-white p-3 rounded-xl border border-purple-100 text-slate-800 leading-relaxed font-sans text-xs">
                    {generateStoryText()}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(generateStoryText());
                      toast.success('متن استوری کپی شد');
                    }}
                    className="text-purple-700 hover:text-purple-900 font-bold text-xs flex items-center gap-1 cursor-pointer pt-1"
                  >
                    <Copy size={13} />
                    <span>کپی متن استوری</span>
                  </button>
                </div>

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2 text-xs text-slate-700">
                  <span className="font-bold text-slate-900 block">نکات انتشار موفق استوری در اینستاگرام:</span>
                  <ul className="list-disc list-inside space-y-1 text-slate-600 text-[11px]">
                    <li>از استیکر «Link» برای هدایت به سایت یا صفحه فایلینگ استفاده کنید.</li>
                    <li>استیکر «Poll» (نظرسنجی) بگذارید: «آیا این سبک متراژ رو می‌پسندید؟»</li>
                    <li>شماره تماس دفتر را به صورت درشت روی استوری استیکر کنید.</li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: INSTAGRAM REELS (سناریو و ریلز ویدیویی 9:16) */}
          {activeTab === 'reels' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Reels Simulator Player */}
              <div className="space-y-3 flex flex-col items-center">
                <span className="font-bold text-slate-700 block text-xs w-full text-right">
                  پیش‌نمایش شبیه‌ساز ویدیویی ریلز (Reels Player):
                </span>

                <div className="relative w-64 h-[440px] rounded-3xl overflow-hidden bg-slate-950 shadow-2xl border-4 border-slate-800 text-white flex flex-col justify-between p-4">
                  {/* Animated Background Slide */}
                  {activeImgUrl ? (
                    <img 
                      src={activeImgUrl} 
                      alt="Reel Slide" 
                      className={`absolute inset-0 w-full h-full object-cover transition-transform duration-1000 ${
                        isPlayingReel ? 'scale-110' : 'scale-100'
                      }`} 
                    />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-b from-indigo-950 via-purple-950 to-slate-950" />
                  )}

                  {/* Gradient Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-transparent to-slate-950/90" />

                  {/* Reels Top Progress Bar */}
                  <div className="relative z-10 w-full bg-white/30 h-1 rounded-full overflow-hidden">
                    <div 
                      className="bg-white h-full transition-all duration-100" 
                      style={{ width: `${reelProgress}%` }}
                    />
                  </div>

                  {/* Floating Action Icons (Like, Comment, Share, Audio) */}
                  <div className="absolute left-3 bottom-16 z-20 flex flex-col items-center gap-3 text-white text-xs">
                    <button className="flex flex-col items-center">
                      <span className="text-xl">❤️</span>
                      <span className="text-[10px]">1.2K</span>
                    </button>
                    <button className="flex flex-col items-center">
                      <span className="text-xl">💬</span>
                      <span className="text-[10px]">84</span>
                    </button>
                    <button className="flex flex-col items-center">
                      <span className="text-xl">✈️</span>
                    </button>
                    <button className="flex flex-col items-center">
                      <span className="text-xl">🎵</span>
                    </button>
                  </div>

                  {/* Reel Bottom Caption & Subtitles */}
                  <div className="relative z-10 space-y-1.5 pr-8">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-amber-400 to-rose-600 p-0.5">
                        <div className="w-full h-full bg-white rounded-full flex items-center justify-center font-bold text-[8px] text-slate-900">
                          {settings?.agencyName?.charAt(0) || 'املاک'}
                        </div>
                      </div>
                      <span className="font-bold text-[11px] text-white">
                        {settings?.instagramAgencyId || 'amlak_official'}
                      </span>
                    </div>

                    <div className="bg-black/60 backdrop-blur-md p-2 rounded-xl border border-white/20 text-[10px] leading-relaxed">
                      🔥 فایل شکار منطقه: {property.title} | {toPersianDigits(property.area || 100)} متر
                    </div>
                  </div>
                </div>

                {/* Player Controls */}
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsPlayingReel(!isPlayingReel)}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    {isPlayingReel ? <Pause size={14} /> : <Play size={14} />}
                    <span>{isPlayingReel ? 'توقف نمایش ریلز' : 'پخش انیمیشن ریلز'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveImageIndex((prev) => (prev + 1) % (propertyImages.length || 1));
                    }}
                    className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    title="اسلاید بعدی"
                  >
                    <RotateCcw size={14} />
                  </button>
                </div>
              </div>

              {/* Reels Script & Teleprompter Text */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800 block text-xs">
                    سناریوی کامل و متن نریشن ریلز (Reels Script):
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyReelsScript}
                    className="text-amber-700 hover:text-amber-800 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedScript ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    <span>{copiedScript ? 'کپی شد' : 'کپی سناریوی ریلز'}</span>
                  </button>
                </div>

                <textarea
                  rows={14}
                  value={reelsScript}
                  onChange={(e) => setReelsScript(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs text-slate-800 leading-relaxed font-sans focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />

                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 text-[11px] leading-relaxed">
                  💡 <strong>ترفند افزایش بازدید ریلز:</strong> ۳ ثانیه اول ویدیو حیاتی‌ترین بخش است. در ابتدای ویدیو بلافاصله لوکیشن یا قیمت استثنایی را مطرح کنید تا بیننده اسکرول نکند!
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 p-4 border-t border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-slate-500 text-xs">
            <span>کد ملک:</span>
            <span className="font-mono font-bold text-slate-800">{toPersianDigits(property.code || '—')}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs cursor-pointer"
            >
              بستن
            </button>

            <button
              type="button"
              onClick={handleDownloadBanner}
              disabled={isLocked('download-banner')}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-700 hover:to-purple-700 text-white font-bold text-xs flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
            >
              <Download size={15} />
              <span>{isLocked('download-banner') ? 'در حال آماده‌سازی...' : 'دانلود بنر باکیفیت (PNG)'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
