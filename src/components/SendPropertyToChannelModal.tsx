import React, { useState, useEffect } from 'react';
import { 
  Send, X, Copy, Check, MessageSquare, Smartphone, 
  Building2, Sparkles, CheckCircle2, AlertTriangle, Eye, RefreshCw 
} from 'lucide-react';
import type { Property, Settings } from '../types';
import { toPersianDigits, formatCurrency, appendAgencySignature } from '../utils/format';
import axios from 'axios';
import toast from 'react-hot-toast';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { compactPayload, normalizeRequiredString } from '../utils/payloadNormalizer';

interface SendPropertyToChannelModalProps {
  isOpen: boolean;
  onClose: () => void;
  property: Property | null;
  settings?: Settings | null;
}

export const SendPropertyToChannelModal: React.FC<SendPropertyToChannelModalProps> = ({
  isOpen,
  onClose,
  property,
  settings
}) => {
  const { isLocked, runWithLock } = useSubmitLock();
  const [targetTelegram, setTargetTelegram] = useState<boolean>(Boolean(settings?.telegramAgencyId || settings?.telegramToken));
  const [targetBale, setTargetBale] = useState<boolean>(Boolean(settings?.baleAgencyId || settings?.baleToken));
  const [targetRubika, setTargetRubika] = useState<boolean>(Boolean(settings?.rubikaAgencyId || settings?.rubikaToken));

  const [telegramChannel, setTelegramChannel] = useState(settings?.telegramAgencyId || '');
  const [baleChannel, setBaleChannel] = useState(settings?.baleAgencyId || '');
  const [rubikaChannel, setRubikaChannel] = useState(settings?.rubikaAgencyId || '');

  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);

  // Generate formatted real estate listing text
  const generateMessage = () => {
    if (!property) return '';
    const isRent = property.transactionType === 'rent' || property.transactionType === 'mortgage' || property.transactionType === 'rent_mortgage';
    const txLabel = property.transactionType === 'sale' ? 'فروش فوری' : property.transactionType === 'mortgage' ? 'رهن کامل' : isRent ? 'رهن و اجاره' : 'واگذاری';
    const propTypeLabel = property.propertyType === 'apartment' ? 'آپارتمان' : property.propertyType === 'villa' ? 'ویلا' : property.propertyType === 'shop' ? 'مغازه/تجاری' : property.propertyType === 'office' ? 'دفتر اداری' : 'ملک';

    let lines: string[] = [];
    lines.push(`✨ آگهی جدید املاک: ${property.title}`);
    lines.push(`🏢 نوع ملک: ${propTypeLabel} (${txLabel})`);
    if (property.code) lines.push(`🔢 کد فایل: ${toPersianDigits(property.code)}`);
    if (property.area) lines.push(`📐 متراژ: ${toPersianDigits(property.area)} متر مربع`);
    if (property.bedrooms) lines.push(`🛏 تعداد اتاق: ${toPersianDigits(property.bedrooms)} خوابه`);
    if (property.floor != null) lines.push(`🏢 طبقه: ${toPersianDigits(property.floor)} ${property.totalFloors ? `از ${toPersianDigits(property.totalFloors)}` : ''}`);
    if (property.yearBuilt) lines.push(`📅 سال ساخت: ${toPersianDigits(property.yearBuilt)}`);
    if (property.parkingSpaces) lines.push(`🚗 پارکینگ: ${toPersianDigits(property.parkingSpaces)} واحد`);
    if (property.neighborhood) lines.push(`📍 محدوده / محله: ${property.neighborhood}`);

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
      lines.push(`• مبلغ ودیعه (رهن): ${formatCurrency(property.deposit)}`);
    }
    if (property.rent || property.monthlyRent) {
      lines.push(`• اجاره بها ماهیانه: ${formatCurrency(property.rent || property.monthlyRent)}`);
    }

    if (Array.isArray(property.features) && property.features.length > 0) {
      lines.push('');
      lines.push(`✨ امکانات: ${property.features.join(' • ')}`);
    }

    if (property.description) {
      lines.push('');
      lines.push(`📝 توضیحات: ${property.description}`);
    }

    lines.push('');
    lines.push('📞 جهت هماهنگی و بازدید با ما در تماس باشید.');
    return appendAgencySignature(lines.join('\n'), settings);
  };

  const [postText, setPostText] = useState(generateMessage());

  useEffect(() => {
    setPostText(generateMessage());
  }, [property, settings]);

  const handleCopy = () => {
    navigator.clipboard.writeText(postText);
    setCopied(true);
    toast.success('متن آگهی برای ارسال به شبکه‌های اجتماعی کپی شد');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendToChannels = () => runWithLock('send-channels', async () => {
    const targets: { platform: string; chatId: string; name: string }[] = [];
    if (targetTelegram && telegramChannel.trim()) {
      targets.push({ platform: 'telegram', chatId: telegramChannel.trim(), name: 'کانال تلگرام' });
    }
    if (targetBale && baleChannel.trim()) {
      targets.push({ platform: 'bale', chatId: baleChannel.trim(), name: 'کانال بله' });
    }
    if (targetRubika && rubikaChannel.trim()) {
      targets.push({ platform: 'rubika', chatId: rubikaChannel.trim(), name: 'کانال روبیکا' });
    }

    if (targets.length === 0) {
      toast.error('لطفاً حداقل یک پلتفرم و شناسه کانال را انتخاب نمایید');
      return;
    }

    setSending(true);
    let successCount = 0;

    try {
      for (const t of targets) {
        try {
          const res = await axios.post('/api/send-message', compactPayload({
            platform: t.platform,
            chatId: normalizeRequiredString(t.chatId),
            message: normalizeRequiredString(postText)
          }));
          if (res.data?.success || res.data?.ok) {
            successCount++;
          }
        } catch (err) {
          console.error(`Error sending to ${t.name}`, err);
        }
      }

      if (successCount > 0) {
        toast.success(`ملک با موفقیت به ${successCount} کانال/گروه ارسال گردید`);
        onClose();
      } else {
        toast.error('ارسال پیام به کانال‌ها ناموفق بود. اتصال بات و عضویت در کانال را بررسی کنید.');
      }
    } finally {
      setSending(false);
    }
  });

  if (!isOpen || !property) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-gradient-to-l from-indigo-900 to-slate-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center">
              <Send size={20} />
            </div>
            <div>
              <h2 className="font-black text-sm sm:text-base">ارسال ملک به کانال و گروه‌های پیام‌رسان</h2>
              <p className="text-xs text-indigo-200">انتشار خودکار در کانال‌های تلگرام، بله، روبیکا و ایتا</p>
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

        {/* Content */}
        <div className="p-5 space-y-4 text-xs">
          {/* Channel Selectors */}
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
            <div className="font-bold text-slate-800 text-xs">مقاصد انتشار (کانال‌ها و گروه‌های متصل):</div>
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Telegram */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={targetTelegram}
                    onChange={(e) => setTargetTelegram(e.target.checked)}
                    className="rounded text-sky-600"
                  />
                  <span>کانال تلگرام</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={telegramChannel}
                  onChange={(e) => setTelegramChannel(e.target.value)}
                  placeholder="@my_channel"
                  className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 font-mono focus:outline-none"
                />
              </div>

              {/* Bale */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={targetBale}
                    onChange={(e) => setTargetBale(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <span>کانال بله (Bale)</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={baleChannel}
                  onChange={(e) => setBaleChannel(e.target.value)}
                  placeholder="@my_bale_channel"
                  className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 font-mono focus:outline-none"
                />
              </div>

              {/* Rubika */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={targetRubika}
                    onChange={(e) => setTargetRubika(e.target.checked)}
                    className="rounded text-purple-600"
                  />
                  <span>کانال روبیکا</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={rubikaChannel}
                  onChange={(e) => setRubikaChannel(e.target.value)}
                  placeholder="شناسه کانال"
                  className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 font-mono focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Post Content Preview / Edit */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <Eye size={14} className="text-indigo-600" />
                <span>متن و محتوای آگهی (قابل ویرایش قبل از ارسال):</span>
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1"
              >
                {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                <span>{copied ? 'کپی شد' : 'کپی متن'}</span>
              </button>
            </div>

            <textarea
              rows={8}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs text-slate-800 leading-relaxed font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 p-4 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs"
          >
            انصراف
          </button>

          <button
            type="button"
            onClick={handleSendToChannels}
            disabled={sending || isLocked('send-channels')}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-2 shadow-md shadow-indigo-200 disabled:opacity-60 cursor-pointer"
          >
            {sending || isLocked('send-channels') ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
            <span>{sending || isLocked('send-channels') ? 'در حال ارسال به کانال‌ها...' : 'انتشار در کانال‌های انتخابی'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
