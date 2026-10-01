import React, { useState } from 'react';
import { 
  Eye, 
  EyeOff, 
  X, 
  Check, 
  ShieldCheck, 
  Share2, 
  Building2, 
  MapPin, 
  Phone, 
  Banknote, 
  Camera, 
  ListChecks 
} from 'lucide-react';
import toast from 'react-hot-toast';
import { db } from '../db/db';
import type { Property, PropertyPublicVisibilitySettings } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  property: Property | null;
  onUpdated?: (updated: Property) => void;
}

export const PropertyVisibilitySettingsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  property,
  onUpdated,
}) => {
  if (!isOpen || !property) return null;

  const currentSettings: PropertyPublicVisibilitySettings = property.publicVisibilitySettings || {
    showPrice: true,
    showExactAddress: false,
    showMapLocation: true,
    showPhotos: true,
    showFeatures: true,
    showAgentContact: true,
  };

  const [visibility, setVisibility] = useState<PropertyPublicVisibilitySettings>(currentSettings);
  const [isSharedOnBoard, setIsSharedOnBoard] = useState<boolean>(property.isSharedOnBoard !== false);
  const [saving, setSaving] = useState(false);

  const toggle = (key: keyof PropertyPublicVisibilitySettings) => {
    setVisibility((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSave = async () => {
    if (!property.id) return;
    setSaving(true);
    try {
      const updateData = {
        isSharedOnBoard,
        boardSharedAt: isSharedOnBoard ? (property.boardSharedAt || Date.now()) : undefined,
        publicVisibilitySettings: visibility,
      };

      await db.properties.update(property.id, updateData);
      toast.success('تنظیمات سطح نمایش و اشتراک‌گذاری ذخیره شد');
      if (onUpdated) {
        onUpdated({
          ...property,
          ...updateData,
        });
      }
      onClose();
    } catch (e) {
      console.error(e);
      toast.error('خطا در ذخیره تنظیمات');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in" dir="rtl">
      <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full border border-slate-200 overflow-hidden flex flex-col">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-700 to-indigo-800 p-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <ShieldCheck size={22} className="text-white" />
            </div>
            <div>
              <h3 className="font-bold text-sm">تنظیمات سطح نمایش اطلاعات برای دیگران</h3>
              <p className="text-[11px] text-sky-100 truncate w-72">
                ملک: {property.title} ({property.code})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          
          {/* Main Board Sharing Switch */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-amber-200/70 text-amber-800 flex items-center justify-center shrink-0">
                <Share2 size={18} />
              </div>
              <div>
                <div className="font-bold text-slate-800">اشتراک‌گذاری در تابلوی اعلانات املاک</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  نمایش این ملک برای سایر مباشران، همکاران و متقاضیان در منوی تابلو
                </div>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isSharedOnBoard}
                onChange={(e) => setIsSharedOnBoard(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
            </label>
          </div>

          <p className="text-slate-500 font-medium">
            مشخص کنید چه اطلاعاتی از این ملک در تابلوی عمومی و برای دیگران نمایش داده شود:
          </p>

          {/* Visibility Options List */}
          <div className="space-y-2">
            
            {/* 1. قیمت و ارقام مالی */}
            <OptionRow
              icon={<Banknote size={16} className="text-emerald-600" />}
              title="نمایش قیمت دقیق / ودیعه و اجاره"
              desc="در صورت خاموش بودن، «قیمت توافقی / تماس بگیرید» درج خواهد شد"
              active={visibility.showPrice !== false}
              onToggle={() => toggle('showPrice')}
            />

            {/* 2. آدرس دقیق و پلاک */}
            <OptionRow
              icon={<MapPin size={16} className="text-rose-600" />}
              title="نمایش آدرس دقیق، کوچه و پلاک"
              desc="برای حفظ حریم خصوصی، توصیه می‌شود فقط نام محله و منطقه نمایش یابد"
              active={Boolean(visibility.showExactAddress)}
              onToggle={() => toggle('showExactAddress')}
            />

            {/* 3. موقعیت روی نقشه */}
            <OptionRow
              icon={<Building2 size={16} className="text-sky-600" />}
              title="نمایش موقعیت تقریبی روی نقشه"
              desc="نمایش پین محدوده ملک در صفحه نمایش جزئیات"
              active={visibility.showMapLocation !== false}
              onToggle={() => toggle('showMapLocation')}
            />

            {/* 4. عکس و فیلم */}
            <OptionRow
              icon={<Camera size={16} className="text-indigo-600" />}
              title="نمایش عکس‌ها و آلبوم تصاویر"
              desc="گالری تصاویر آپلود شده برای مشاهده در تابلو"
              active={visibility.showPhotos !== false}
              onToggle={() => toggle('showPhotos')}
            />

            {/* 5. لیست امکانات */}
            <OptionRow
              icon={<ListChecks size={16} className="text-teal-600" />}
              title="نمایش امکانات رفاهی و تجهیزات"
              desc="آسانسور، پارکینگ، انباری، استخر و سایر ویژگی‌ها"
              active={visibility.showFeatures !== false}
              onToggle={() => toggle('showFeatures')}
            />

            {/* 6. اطلاعات تماس مباشر */}
            <OptionRow
              icon={<Phone size={16} className="text-purple-600" />}
              title="نمایش نام و شماره تماس مستقیم مباشر"
              desc="جهت تماس مستقیم سایر متقاضیان و همکاران با مشاور ثبت‌کننده"
              active={visibility.showAgentContact !== false}
              onToggle={() => toggle('showAgentContact')}
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-500 leading-relaxed">
            🛡️ <strong>حفاظت خودکار از اطلاعات محرمانه:</strong> مشخصات هویتی و شماره تلفن مستقیم مالک و ساکن تحت هیچ شرایطی در تابلوی اعلانات نمایش داده نمی‌شود و ارتباطات همواره از طریق مشاور ثبت‌کننده برقرار خواهد شد.
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100 font-bold transition text-xs"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold transition text-xs shadow-md flex items-center gap-1.5"
          >
            <Check size={16} />
            <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات نمایش'}</span>
          </button>
        </div>

      </div>
    </div>
  );
};

function OptionRow({
  icon,
  title,
  desc,
  active,
  onToggle,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      onClick={onToggle}
      className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
        active
          ? 'bg-sky-50/60 border-sky-300 shadow-2xs'
          : 'bg-white border-slate-200 hover:bg-slate-50'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs">
          {icon}
        </div>
        <div>
          <div className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
            <span>{title}</span>
            {active ? (
              <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full font-bold">نمایش</span>
            ) : (
              <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.2 rounded-full font-bold">مخفی</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{desc}</div>
        </div>
      </div>

      <div className="shrink-0 mr-2">
        {active ? (
          <div className="w-6 h-6 rounded-full bg-sky-600 text-white flex items-center justify-center shadow-xs">
            <Eye size={13} />
          </div>
        ) : (
          <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center">
            <EyeOff size={13} />
          </div>
        )}
      </div>
    </div>
  );
}
