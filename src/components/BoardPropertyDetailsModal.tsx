import React, { useState } from 'react';
import { 
  Building2, 
  X, 
  Phone, 
  MapPin, 
  Banknote, 
  Ruler, 
  Car, 
  Home, 
  Calendar, 
  FileText, 
  CheckSquare, 
  ExternalLink, 
  MessageSquare, 
  Send, 
  Share2, 
  Copy, 
  UserCheck, 
  Printer, 
  ShieldCheck,
  Award,
  Instagram
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { Property, PropertyPublicVisibilitySettings, Settings } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  property: Property | null;
  settings?: Settings | null;
  primaryThumb?: string;
}

export const BoardPropertyDetailsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  property,
  settings,
  primaryThumb,
}) => {
  if (!isOpen || !property) return null;

  const vis: PropertyPublicVisibilitySettings = property.publicVisibilitySettings || {
    showPrice: true,
    showExactAddress: false,
    showMapLocation: true,
    showPhotos: true,
    showFeatures: true,
    showAgentContact: true,
  };

  const agencyName = settings?.agencyName || 'سامانه املاک';
  const agencyPhone = settings?.phone1 || '';
  const agentName = property.registeredByAgentName || agencyName;
  const agentPhone = property.registeredByAgentPhone || agencyPhone;

  // Resolve agent messenger IDs (Requirement: پیام‌رسان‌های روبیکا، بله، تلگرام و اینستاگرام)
  const registeredAgent = settings?.agents?.find(a => a.id === property.registeredByAgentId);
  const agentRubika = registeredAgent?.rubikaId || (agentPhone ? agentPhone.replace(/^0/, '') : '') || settings?.rubikaAgencyId || '';
  const agentBale = registeredAgent?.baleId || agentPhone || settings?.baleAgencyId || '';
  const agentTelegram = registeredAgent?.telegramId || agentPhone || settings?.telegramAgencyId || '';
  const agentInstagram = registeredAgent?.instagramId || settings?.instagramAgencyId || settings?.instagramSettings?.username || '';

  const formatPrice = (n?: number) => {
    if (n == null || Number.isNaN(n)) return '—';
    return new Intl.NumberFormat('fa-IR').format(n);
  };

  const propertyTypeLabels: Record<string, string> = {
    apartment: 'آپارتمان / واحد مسکونی',
    villa: 'ویلا / خانه ویلایی',
    land: 'زمین / کلنگی',
    commercial: 'تجاری / پاساژ',
    shop: 'مغازه / تجاری',
    office: 'اداری / دفتر کار',
    factory: 'کارخانه / واحد صنعتی',
    workshop: 'کارگاه تولیدی',
    warehouse: 'انبار / سوله',
    other: 'سایر موارد',
  };

  const transactionTypeLabels: Record<string, string> = {
    sale: 'فروش نقدی',
    rent: 'اجاره',
    mortgage: 'رهن کامل',
    rent_mortgage: 'رهن و اجاره',
    exchange: 'معاوضه',
    pre_sale: 'پیش‌فروش',
    partnership: 'مشارکت در ساخت',
  };

  const handleCopySpecs = () => {
    let text = `🏠 ${property.title}\n`;
    text += `کد ملک: ${property.code || '—'}\n`;
    text += `نوع: ${propertyTypeLabels[property.propertyType] || property.propertyType}\n`;
    text += `نوع معامله: ${transactionTypeLabels[property.transactionType] || property.transactionType}\n`;
    if (property.area) text += `متراژ: ${property.area} متر\n`;
    if (property.bedrooms) text += `تعداد خواب: ${property.bedrooms}\n`;
    if (property.neighborhood) text += `محدوده: ${property.neighborhood}\n`;

    if (vis.showPrice !== false) {
      if (property.price) text += `قیمت فروش: ${formatPrice(property.price)} ریال\n`;
      if (property.deposit) text += `ودیعه: ${formatPrice(property.deposit)} ریال\n`;
      if (property.rent) text += `اجاره: ${formatPrice(property.rent)} ریال\n`;
    } else {
      text += `قیمت: توافقی (تماس بگیرید)\n`;
    }

    if (property.features && property.features.length > 0 && vis.showFeatures !== false) {
      text += `امکانات: ${property.features.join(' - ')}\n`;
    }

    text += `\n📞 مشاور و کارشناس پرونده: ${agentName}\nتلفن تماس: ${agentPhone}\n${agencyName}`;

    navigator.clipboard.writeText(text);
    toast.success('مشخصات ملک با اطلاعات مشاور در حافظه کپی شد');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl max-w-3xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 p-4 sm:p-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center shrink-0">
              <Building2 size={24} className="text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded-md">
                  کد: {property.code || '—'}
                </span>
                <span className="text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-md font-bold">
                  {transactionTypeLabels[property.transactionType] || property.transactionType}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-white mt-1 line-clamp-1">
                {property.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-slate-800 text-xs">
          
          {/* Main Visual & Key Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            
            {/* Thumbnail / Image */}
            <div className="md:col-span-1 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 aspect-[4/3] flex items-center justify-center relative">
              {primaryThumb && vis.showPhotos !== false ? (
                <img src={primaryThumb} alt={property.title} className="w-full h-full object-cover" />
              ) : (
                <div className="text-center p-4 text-slate-400">
                  <Building2 size={44} className="mx-auto text-slate-300 mb-2" />
                  <span className="text-[11px]">
                    {vis.showPhotos === false ? 'تصاویر به درخواست مباشر مخفی است' : 'تصویری ثبت نشده'}
                  </span>
                </div>
              )}
              <div className="absolute top-2 right-2 bg-slate-900/80 backdrop-blur-xs text-white px-2 py-0.5 rounded-lg text-[10px] font-bold">
                {propertyTypeLabels[property.propertyType] || property.propertyType}
              </div>
            </div>

            {/* Price & Summary Box */}
            <div className="md:col-span-2 bg-gradient-to-br from-slate-50 to-sky-50/50 rounded-2xl p-4 border border-slate-200 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-slate-500 text-[11px] mb-2">
                  <MapPin size={13} className="text-rose-500" />
                  <span>
                    {property.neighborhood || 'محدوده نامشخص'}
                    {vis.showExactAddress && property.address ? ` · ${property.address}` : ''}
                  </span>
                </div>

                {/* Price Display according to visibility settings */}
                <div className="space-y-1.5 py-2">
                  {vis.showPrice !== false ? (
                    <>
                      {property.transactionType === 'sale' && (
                        <div className="flex items-baseline justify-between">
                          <span className="text-slate-600 font-bold">قیمت کل فروش:</span>
                          <span className="text-base sm:text-lg font-black text-emerald-700">
                            {formatPrice(property.price)} <small className="text-xs font-normal">ریال</small>
                          </span>
                        </div>
                      )}
                      {(property.transactionType === 'rent' || property.transactionType === 'rent_mortgage' || property.transactionType === 'mortgage') && (
                        <>
                          <div className="flex items-baseline justify-between">
                            <span className="text-slate-600 font-bold">ودیعه / رهن:</span>
                            <span className="text-base sm:text-lg font-black text-sky-700">
                              {formatPrice(property.deposit)} <small className="text-xs font-normal">ریال</small>
                            </span>
                          </div>
                          {property.rent != null && (
                            <div className="flex items-baseline justify-between border-t border-slate-200/60 pt-1">
                              <span className="text-slate-600 font-bold">اجاره ماهانه:</span>
                              <span className="text-sm sm:text-base font-black text-indigo-700">
                                {formatPrice(property.rent)} <small className="text-xs font-normal">ریال</small>
                              </span>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  ) : (
                    <div className="bg-amber-100/70 border border-amber-200 p-2.5 rounded-xl text-amber-900 text-center font-bold">
                      قیمت: توافقی (جهت استعلام دقیق با مشاور تماس بگیرید)
                    </div>
                  )}
                </div>
              </div>

              {/* Quick Specs Grid */}
              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-center text-[11px]">
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <div className="text-slate-400 text-[10px]">متراژ</div>
                  <div className="font-bold text-slate-800 mt-0.5">{property.area ? `${property.area} م` : '—'}</div>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <div className="text-slate-400 text-[10px]">خواب</div>
                  <div className="font-bold text-slate-800 mt-0.5">{property.bedrooms ?? '—'}</div>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <div className="text-slate-400 text-[10px]">طبقه</div>
                  <div className="font-bold text-slate-800 mt-0.5">{property.floor ?? '—'}</div>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <div className="text-slate-400 text-[10px]">سال ساخت</div>
                  <div className="font-bold text-slate-800 mt-0.5">{property.yearBuilt ?? '—'}</div>
                </div>
              </div>

            </div>
          </div>

          {/* REGISTERING AGENT & AGENCY SHOWCASE CARD (Requirement 9) */}
          <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-sky-50 rounded-2xl p-4 sm:p-5 border-2 border-emerald-300 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-emerald-200/80 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold text-lg shadow-md shrink-0">
                  <UserCheck size={24} />
                </div>
                <div>
                  <div className="text-[10px] text-emerald-800 font-bold uppercase tracking-wide flex items-center gap-1">
                    <Award size={12} className="text-emerald-700" />
                    <span>مباشر و مشاور ثبت‌کننده ملک</span>
                  </div>
                  <div className="text-sm font-black text-slate-900 mt-0.5">
                    {agentName}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {agencyName} {settings?.slogan ? `· ${settings.slogan}` : ''}
                  </div>
                </div>
              </div>

              {/* Direct Call & Messengers (Requirement: پیام‌رسان‌های روبیکا، بله، تلگرام و اینستاگرام) */}
              <div className="flex items-center gap-2 flex-wrap">
                {agentPhone && (
                  <a
                    href={`tel:${agentPhone}`}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition flex items-center gap-1.5"
                  >
                    <Phone size={14} />
                    <span>تماس: {agentPhone}</span>
                  </a>
                )}

                {/* روبیکا */}
                {agentRubika && (
                  <a
                    href={`https://rubika.ir/${agentRubika.replace(/^@/, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs transition shadow-2xs flex items-center gap-1.5"
                    title={`گفتگو در روبیکا (@${agentRubika})`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                    <span>روبیکا</span>
                  </a>
                )}

                {/* بله */}
                {agentBale && (
                  <a
                    href={`https://ble.ir/${agentBale.replace(/^@/, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition shadow-2xs flex items-center gap-1.5"
                    title={`ارسال پیام در پیام‌رسان بله (@${agentBale})`}
                  >
                    <Send size={13} />
                    <span>بله</span>
                  </a>
                )}

                {/* تلگرام */}
                {agentTelegram && (
                  <a
                    href={`https://t.me/${agentTelegram.replace(/^@/, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs transition shadow-2xs flex items-center gap-1.5"
                    title={`چت در تلگرام (@${agentTelegram})`}
                  >
                    <Send size={13} />
                    <span>تلگرام</span>
                  </a>
                )}

                {/* اینستاگرام */}
                {agentInstagram && (
                  <a
                    href={`https://instagram.com/${agentInstagram.replace(/^@/, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-700 hover:to-rose-700 text-white font-bold text-xs transition shadow-2xs flex items-center gap-1.5"
                    title={`صفحه اینستاگرام (@${agentInstagram})`}
                  >
                    <Instagram size={13} />
                    <span>اینستاگرام</span>
                  </a>
                )}

                {/* واتساپ */}
                {agentPhone && (
                  <a
                    href={`https://wa.me/98${agentPhone.replace(/^0/, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white transition shadow-2xs"
                    title="ارسال پیام در واتساپ"
                  >
                    <MessageSquare size={15} />
                  </a>
                )}
              </div>
            </div>

            {/* Messenger ID Chips Bar with Click-to-Copy */}
            <div className="bg-white/80 p-3 rounded-xl border border-emerald-200/90 text-xs space-y-1.5">
              <div className="font-bold text-slate-700 text-[11px] flex items-center gap-1.5">
                <Share2 size={13} className="text-emerald-700" />
                <span>آیدی‌های اختصاصی مباشر جهت ارتباط مستقیم در پیام‌رسان‌ها:</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {agentRubika && (
                  <span 
                    onClick={() => {
                      navigator.clipboard.writeText(agentRubika);
                      toast.success(`آیدی روبیکا (${agentRubika}) کپی شد`);
                    }}
                    className="bg-purple-50 text-purple-800 border border-purple-200 px-2 py-1 rounded-lg font-mono font-bold flex items-center gap-1 cursor-pointer hover:bg-purple-100 transition"
                    title="کلیک برای کپی آیدی روبیکا"
                  >
                    <span>روبیکا:</span>
                    <span dir="ltr">@{agentRubika}</span>
                    <Copy size={11} className="text-purple-600" />
                  </span>
                )}

                {agentBale && (
                  <span 
                    onClick={() => {
                      navigator.clipboard.writeText(agentBale);
                      toast.success(`آیدی بله (${agentBale}) کپی شد`);
                    }}
                    className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1 rounded-lg font-mono font-bold flex items-center gap-1 cursor-pointer hover:bg-emerald-100 transition"
                    title="کلیک برای کپی آیدی بله"
                  >
                    <span>بله:</span>
                    <span dir="ltr">@{agentBale}</span>
                    <Copy size={11} className="text-emerald-600" />
                  </span>
                )}

                {agentTelegram && (
                  <span 
                    onClick={() => {
                      navigator.clipboard.writeText(agentTelegram);
                      toast.success(`آیدی تلگرام (${agentTelegram}) کپی شد`);
                    }}
                    className="bg-sky-50 text-sky-800 border border-sky-200 px-2 py-1 rounded-lg font-mono font-bold flex items-center gap-1 cursor-pointer hover:bg-sky-100 transition"
                    title="کلیک برای کپی آیدی تلگرام"
                  >
                    <span>تلگرام:</span>
                    <span dir="ltr">@{agentTelegram}</span>
                    <Copy size={11} className="text-sky-600" />
                  </span>
                )}

                {agentInstagram && (
                  <span 
                    onClick={() => {
                      navigator.clipboard.writeText(agentInstagram);
                      toast.success(`آیدی اینستاگرام (${agentInstagram}) کپی شد`);
                    }}
                    className="bg-pink-50 text-pink-800 border border-pink-200 px-2 py-1 rounded-lg font-mono font-bold flex items-center gap-1 cursor-pointer hover:bg-pink-100 transition"
                    title="کلیک برای کپی آیدی اینستاگرام"
                  >
                    <span>اینستاگرام:</span>
                    <span dir="ltr">@{agentInstagram}</span>
                    <Copy size={11} className="text-pink-600" />
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600">
              {settings?.address && (
                <div className="flex items-center gap-1.5">
                  <MapPin size={13} className="text-emerald-700 shrink-0" />
                  <span>دفتر آژانس: {settings.address}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-emerald-700 shrink-0" />
                <span>فایل تایید شده و معتبر در سامانه رسمی املاک</span>
              </div>
            </div>
          </div>

          {/* Full Specifications Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5 border-b border-slate-100 pb-2">
              <FileText size={15} className="text-sky-600" />
              <span>مشخصات تفصیلی و فنی ملک</span>
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px]">نوع سند:</span>
                <span className="font-bold text-slate-700">{property.documentType || 'نامشخص'}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px]">تعداد پارکینگ:</span>
                <span className="font-bold text-slate-700">{property.parkingSpaces ? `${property.parkingSpaces} خودرو` : 'فاقد پارکینگ'}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px]">تعداد سرویس بهداشتی:</span>
                <span className="font-bold text-slate-700">{property.bathrooms ?? '—'}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px]">تعداد کل طبقات:</span>
                <span className="font-bold text-slate-700">{property.totalFloors ?? '—'}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px]">منطقه / محله:</span>
                <span className="font-bold text-slate-700">{property.neighborhood || '—'}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px]">وضعیت دسترسی:</span>
                <span className="font-bold text-emerald-700">موجود جهت بازدید</span>
              </div>
            </div>
          </div>

          {/* Amenities & Features */}
          {vis.showFeatures !== false && property.features && property.features.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                <CheckSquare size={15} className="text-emerald-600" />
                <span>امکانات رفاهی و تجهیزات واحد</span>
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {property.features.map((feat, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium flex items-center gap-1"
                  >
                    <span>✓</span>
                    <span>{feat}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          {property.description && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
              <h4 className="font-bold text-slate-800 text-xs">توضیحات و نکات تکمیلی:</h4>
              <p className="text-slate-600 text-xs leading-relaxed whitespace-pre-line bg-slate-50 p-3 rounded-xl border border-slate-100">
                {property.description}
              </p>
            </div>
          )}

          {/* Location on Map Link */}
          {vis.showMapLocation !== false && property.latitude && property.longitude && (
            <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin size={18} className="text-sky-600" />
                <span className="font-bold text-sky-900">موقعیت جغرافیایی روی نقشه:</span>
                <span className="text-slate-600 font-mono text-xs">
                  {property.latitude} , {property.longitude}
                </span>
              </div>
              <a
                href={`https://www.google.com/maps?q=${property.latitude},${property.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-1 shadow-2xs transition"
              >
                <span>مسیریابی روی نقشه</span>
                <ExternalLink size={13} />
              </a>
            </div>
          )}

        </div>

        {/* Footer Action Buttons */}
        <div className="p-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-200 font-bold transition text-xs"
          >
            بستن
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Printer size={15} />
              <span>چاپ برگه ملک</span>
            </button>

            <button
              type="button"
              onClick={handleCopySpecs}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Copy size={15} />
              <span>کپی متن جهت ارسال به متقاضی</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
