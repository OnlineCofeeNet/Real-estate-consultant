import React, { useState, useRef } from 'react';
import { 
  X, 
  Type, 
  Upload, 
  Plus, 
  Trash2, 
  Check, 
  RotateCcw, 
  Sparkles, 
  Sliders, 
  Link as LinkIcon,
  Globe,
  FileCode,
  CheckCircle2,
  HelpCircle
} from 'lucide-react';
import { SYSTEM_FONTS, PREVIEW_TEXTS, readFontFile, applyAppFont, type SystemFont } from '../utils/fontManager';
import type { CustomFont } from '../types';
import { db } from '../db/db';
import toast from 'react-hot-toast';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentFont?: string;
  currentFontSize?: 'small' | 'normal' | 'large';
  customFonts?: CustomFont[];
}

export const FontManagerModal: React.FC<Props> = ({
  isOpen,
  onClose,
  currentFont = 'vazirmatn',
  currentFontSize = 'normal',
  customFonts = []
}) => {
  const [selectedFont, setSelectedFont] = useState(currentFont);
  const [selectedFontSize, setSelectedFontSize] = useState<'small' | 'normal' | 'large'>(currentFontSize);
  const [userFonts, setUserFonts] = useState<CustomFont[]>(customFonts);
  const [previewText, setPreviewText] = useState(PREVIEW_TEXTS.sample1);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [isUploading, setIsUploading] = useState(false);
  const [showUrlAdd, setShowUrlAdd] = useState(false);
  const [webFontName, setWebFontName] = useState('');
  const [webFontUrl, setWebFontUrl] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleSelectFont = async (fontId: string) => {
    setSelectedFont(fontId);
    applyAppFont(fontId, userFonts, selectedFontSize);
    try {
      await db.settings.update(1, { font: fontId });
      toast.success('فونت سامانه تغییر یافت', { id: 'font-change-toast' });
    } catch {
      toast.error('خطا در ذخیره فونت');
    }
  };

  const handleSelectFontSize = async (size: 'small' | 'normal' | 'large') => {
    setSelectedFontSize(size);
    applyAppFont(selectedFont, userFonts, size);
    try {
      await db.settings.update(1, { fontSize: size });
      toast.success('اندازه قلم تغییر یافت');
    } catch {
      toast.error('خطا در ذخیره اندازه قلم');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check extension
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['woff', 'woff2', 'ttf', 'otf'].includes(ext || '')) {
      toast.error('لطفاً یک فایل فونت با پسوند woff, woff2, ttf یا otf انتخاب کنید');
      return;
    }

    // Check file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast.error('حجم فایل فونت نباید بیشتر از ۵ مگابایت باشد');
      return;
    }

    setIsUploading(true);
    try {
      const customFont = await readFontFile(file);
      const updated = [...userFonts, customFont];
      setUserFonts(updated);
      setSelectedFont(customFont.id);

      // Save to DB
      await db.settings.update(1, { 
        customFonts: updated,
        font: customFont.id 
      });

      applyAppFont(customFont.id, updated, selectedFontSize);
      toast.success(`فونت اختصاصی «${customFont.name}» با موفقیت نصب و اعمال شد`);
    } catch (err: any) {
      toast.error('خطا در بارگذاری فونت: ' + err.message);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddWebFont = async () => {
    if (!webFontName.trim() || !webFontUrl.trim()) {
      toast.error('نام فونت و آدرس اینترنتی الزامی است');
      return;
    }

    const newFont: CustomFont = {
      id: `web_font_${Date.now()}`,
      name: webFontName.trim(),
      url: webFontUrl.trim(),
      createdAt: Date.now()
    };

    const updated = [...userFonts, newFont];
    setUserFonts(updated);
    setSelectedFont(newFont.id);

    try {
      await db.settings.update(1, {
        customFonts: updated,
        font: newFont.id
      });
      applyAppFont(newFont.id, updated, selectedFontSize);
      toast.success(`وب‌فونت «${newFont.name}» با موفقیت افزوده و فعال شد`);
      setWebFontName('');
      setWebFontUrl('');
      setShowUrlAdd(false);
    } catch {
      toast.error('خطا در افزودن وب‌فونت');
    }
  };

  const handleDeleteCustomFont = async (fontId: string) => {
    if (!window.confirm('آیا از حذف این فونت اطمینان دارید؟')) return;

    const updated = userFonts.filter(f => f.id !== fontId);
    setUserFonts(updated);

    const fallbackFont = selectedFont === fontId ? 'vazirmatn' : selectedFont;
    setSelectedFont(fallbackFont);

    try {
      await db.settings.update(1, {
        customFonts: updated,
        font: fallbackFont
      });
      applyAppFont(fallbackFont, updated, selectedFontSize);
      toast.success('فونت حذف شد');
    } catch {
      toast.error('خطا در حذف فونت');
    }
  };

  const filteredSystemFonts = SYSTEM_FONTS.filter(f => {
    if (categoryFilter === 'all') return true;
    return f.category === categoryFilter;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shadow-xs">
              <Type size={22} />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                مدیریت و انتخاب فونت‌های سامانه
                <span className="text-xs font-normal bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full">
                  {SYSTEM_FONTS.length + userFonts.length} فونت در دسترس
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">امکان انتخاب از فونت‌های حرفه‌ای فارسی یا آپلود و افزودن فونت‌های دلخواه</p>
            </div>
          </div>
          <button 
            type="button" 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Live Interactive Preview Bar */}
        <div className="p-4 bg-purple-50/70 border-b border-purple-200 flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="font-bold text-purple-900 flex items-center gap-1.5">
              <Sparkles size={14} className="text-purple-600" />
              پیش‌نمایش زنده قلم انتخابی:
            </span>
            {/* Font scale buttons */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-purple-200 shadow-2xs">
              <span className="text-[11px] text-slate-500 px-2">اندازه قلم:</span>
              <button
                type="button"
                onClick={() => handleSelectFontSize('small')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedFontSize === 'small' 
                    ? 'bg-purple-600 text-white shadow-xs' 
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                ریز
              </button>
              <button
                type="button"
                onClick={() => handleSelectFontSize('normal')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedFontSize === 'normal' 
                    ? 'bg-purple-600 text-white shadow-xs' 
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                استاندارد
              </button>
              <button
                type="button"
                onClick={() => handleSelectFontSize('large')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                  selectedFontSize === 'large' 
                    ? 'bg-purple-600 text-white shadow-xs' 
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                درشت
              </button>
            </div>
          </div>

          <input
            type="text"
            value={previewText}
            onChange={(e) => setPreviewText(e.target.value)}
            className="w-full bg-white border border-purple-200 rounded-xl p-3 text-slate-900 shadow-inner outline-none focus:ring-2 focus:ring-purple-500 text-sm font-medium"
            placeholder="متن دلخواه برای تست فونت..."
          />
          <div className="flex flex-wrap gap-2 text-[11px] text-purple-800">
            <button
              type="button"
              onClick={() => setPreviewText(PREVIEW_TEXTS.sample1)}
              className="hover:underline text-purple-700 font-medium"
            >
              [نمونه ملکی]
            </button>
            <button
              type="button"
              onClick={() => setPreviewText(PREVIEW_TEXTS.sample2)}
              className="hover:underline text-purple-700 font-medium"
            >
              [قیمت و اعداد]
            </button>
            <button
              type="button"
              onClick={() => setPreviewText(PREVIEW_TEXTS.numbers)}
              className="hover:underline text-purple-700 font-medium"
            >
              [اعداد فارسی و انگلیسی]
            </button>
            <button
              type="button"
              onClick={() => setPreviewText(PREVIEW_TEXTS.contract)}
              className="hover:underline text-purple-700 font-medium"
            >
              [متن قرارداد]
            </button>
          </div>
        </div>

        {/* Category Filter & Add Font Buttons */}
        <div className="p-3 border-b border-slate-200 bg-white flex flex-col sm:flex-row gap-2.5 items-center justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 text-xs">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors ${
                categoryFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              همه ({SYSTEM_FONTS.length})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('standard')}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors ${
                categoryFilter === 'standard' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              استاندارد
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('business')}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors ${
                categoryFilter === 'business' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              تجاری و سازمانی
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('classic')}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors ${
                categoryFilter === 'classic' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              رسمی و حقوقی
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('modern')}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors ${
                categoryFilter === 'modern' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              مدرن و خوانا
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('display')}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors ${
                categoryFilter === 'display' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              تیتری و خاص
            </button>
          </div>

          {/* Upload and URL Buttons */}
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
              title="بارگذاری فایل فونت از سیستم (ttf, woff, woff2, otf)"
            >
              <Upload size={14} />
              {isUploading ? 'درحال نصب...' : 'آپلود فونت از رایانه'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".woff,.woff2,.ttf,.otf"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => setShowUrlAdd(!showUrlAdd)}
              className="text-xs border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <LinkIcon size={14} />
              افزودن با لینک
            </button>
          </div>
        </div>

        {/* Expandable Web Font URL input */}
        {showUrlAdd && (
          <div className="p-4 bg-slate-50 border-b border-slate-200 animate-in slide-in-from-top-2">
            <div className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <label className="block text-xs font-bold text-slate-600 mb-1">نام نمایشی فونت</label>
                <input
                  type="text"
                  placeholder="مثال: فونت سفارشی آژانس"
                  value={webFontName}
                  onChange={(e) => setWebFontName(e.target.value)}
                  className="w-full text-xs p-2.5 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div className="flex-[2] w-full">
                <label className="block text-xs font-bold text-slate-600 mb-1">لینک مستقیم فایل یا استایل CSS فونت</label>
                <input
                  type="url"
                  dir="ltr"
                  placeholder="https://example.com/font.woff2 یا https://fonts.googleapis.com/..."
                  value={webFontUrl}
                  onChange={(e) => setWebFontUrl(e.target.value)}
                  className="w-full text-xs p-2.5 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-mono text-left"
                />
              </div>
              <button
                type="button"
                onClick={handleAddWebFont}
                className="w-full sm:w-auto px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer shadow-xs"
              >
                ثبت و نصب وب‌فونت
              </button>
            </div>
          </div>
        )}

        {/* Content / Fonts Grid */}
        <div className="p-4 overflow-y-auto space-y-5 flex-1 max-h-[50vh]">
          
          {/* User Added Custom Fonts Section */}
          {userFonts.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                <h4 className="text-xs font-bold text-slate-700">فونت‌های سفارشی افزوده شده توسط شما ({userFonts.length})</h4>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {userFonts.map((uf) => {
                  const isSelected = selectedFont === uf.id;
                  return (
                    <div
                      key={uf.id}
                      onClick={() => handleSelectFont(uf.id)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected 
                          ? 'bg-purple-50/80 border-purple-500 ring-2 ring-purple-500/20 shadow-xs' 
                          : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <h5 className="font-bold text-sm text-slate-800">{uf.name}</h5>
                            <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold">
                              اختصاصی
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {uf.fileName ? `فایل: ${uf.fileName}` : 'افزوده شده از لینک وب'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isSelected && (
                            <span className="p-1 bg-purple-600 text-white rounded-full">
                              <Check size={13} />
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomFont(uf.id);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                            title="حذف این فونت"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      <div 
                        className="mt-3 p-2 bg-slate-50 rounded-lg border border-slate-100 text-slate-700 text-xs truncate"
                        style={{ fontFamily: `'${uf.name}', sans-serif` }}
                      >
                        {previewText}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Built-in System Fonts Section */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
              <h4 className="text-xs font-bold text-slate-700">فونت‌های پیش‌فرض و استاندارد سامانه ({filteredSystemFonts.length})</h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredSystemFonts.map((font) => {
                const isSelected = selectedFont === font.id;
                return (
                  <div
                    key={font.id}
                    onClick={() => handleSelectFont(font.id)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected 
                        ? 'bg-purple-50/80 border-purple-500 ring-2 ring-purple-500/20 shadow-xs' 
                        : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <h5 className="font-bold text-sm text-slate-800">{font.name}</h5>
                          {font.badge && (
                            <span className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-bold">
                              {font.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                          {font.description}
                        </p>
                      </div>

                      {isSelected && (
                        <span className="p-1 bg-purple-600 text-white rounded-full shrink-0">
                          <Check size={13} />
                        </span>
                      )}
                    </div>

                    <div 
                      className="mt-3 p-2.5 bg-slate-50 rounded-lg border border-slate-100 text-slate-800 text-xs truncate"
                      style={{ fontFamily: font.family }}
                    >
                      {previewText}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-600" />
            <span>فونت انتخاب‌شده بلافاصله در تمام پنجره‌ها، گزارش‌ها، قراردادها و فاکتورها اعمال می‌شود.</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl transition-colors cursor-pointer shadow-xs"
          >
            تأیید و ذخیره
          </button>
        </div>

      </div>
    </div>
  );
};
