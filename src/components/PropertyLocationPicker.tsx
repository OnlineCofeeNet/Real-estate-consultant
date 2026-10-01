import React, { useState } from 'react';
import { MapPin, Navigation, Crosshair, Check, Globe } from 'lucide-react';
import toast from 'react-hot-toast';

interface Props {
  latitude?: number;
  longitude?: number;
  locationArea?: string;
  postalCode?: string;
  onChange: (data: {
    latitude?: number;
    longitude?: number;
    locationArea?: string;
    postalCode?: string;
  }) => void;
}

const PRESET_LOCATIONS = [
  { name: 'تهران - منطقه ۱ (نیاوران / الهیه)', lat: 35.8152, lng: 51.4628 },
  { name: 'تهران - منطقه ۲ (سعادت‌آباد / شهرک غرب)', lat: 35.7764, lng: 51.3712 },
  { name: 'تهران - منطقه ۳ (ونک / میرداماد / جردن)', lat: 35.7589, lng: 51.4187 },
  { name: 'تهران - منطقه ۵ (پونک / صادقیه)', lat: 35.7483, lng: 51.3325 },
  { name: 'مشهد - احمدآباد / سجاد', lat: 36.3156, lng: 59.5482 },
  { name: 'مشهد - وکیل‌آباد', lat: 36.3312, lng: 59.4891 },
  { name: 'اصفهان - چهارباغ / مرداویج', lat: 32.6546, lng: 51.6680 },
  { name: 'شیراز - قصرالدشت / عفیف‌آباد', lat: 29.6293, lng: 52.5029 },
  { name: 'تبریز - ولیعصر / ائل‌گلی', lat: 38.0722, lng: 46.3456 },
  { name: 'کرج - عظیمیه / گوهردشت', lat: 35.8355, lng: 50.9915 },
  { name: 'مازندران - متل‌قو / نوشهر', lat: 36.6514, lng: 51.4983 },
  { name: 'کیش - شهرک صدف / ساحل', lat: 26.5325, lng: 54.0194 },
];

export const PropertyLocationPicker: React.FC<Props> = ({
  latitude,
  longitude,
  locationArea,
  postalCode,
  onChange,
}) => {
  const [gettingGps, setGettingGps] = useState(false);

  const handleGetGps = () => {
    if (!navigator.geolocation) {
      toast.error('مرورگر شما از موقعیت مکانی (GPS) پشتیبانی نمی‌کند');
      return;
    }

    setGettingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGettingGps(false);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onChange({
          latitude: lat,
          longitude: lng,
          locationArea,
          postalCode,
        });
        toast.success(`موقعیت مکانی ثبت شد (${lat}, ${lng})`);
      },
      (err) => {
        setGettingGps(false);
        toast.error('امکان دریافت موقعیت از GPS وجود نداشت (مجوز دسترسی داده نشد)');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSelectPreset = (preset: typeof PRESET_LOCATIONS[0]) => {
    onChange({
      latitude: preset.lat,
      longitude: preset.lng,
      locationArea: locationArea || preset.name,
      postalCode,
    });
    toast.success(`مختصات «${preset.name}» اعمال شد`);
  };

  return (
    <div className="space-y-4">
      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
        <div className="flex items-center gap-2">
          <MapPin size={18} className="text-rose-600 shrink-0" />
          <span className="text-xs font-bold text-slate-700">
            ثبت موقعیت جغرافیایی و مختصات (جهت نقشه و جلوگیری از ثبت تکراری)
          </span>
        </div>

        <button
          type="button"
          onClick={handleGetGps}
          disabled={gettingGps}
          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
        >
          <Crosshair size={14} className={gettingGps ? 'animate-spin' : ''} />
          <span>{gettingGps ? 'دریافت GPS...' : 'موقعیت فعلی من (GPS)'}</span>
        </button>
      </div>

      {/* Preset locations quick chips */}
      <div>
        <label className="block text-[11px] font-bold text-slate-500 mb-1.5">
          انتخاب سریع مناطق متداول:
        </label>
        <div className="flex flex-wrap gap-1.5">
          {PRESET_LOCATIONS.map((preset) => {
            const isSelected =
              latitude &&
              longitude &&
              Math.abs(latitude - preset.lat) < 0.001 &&
              Math.abs(longitude - preset.lng) < 0.001;

            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`text-[11px] px-2.5 py-1 rounded-lg border transition flex items-center gap-1 ${
                  isSelected
                    ? 'bg-sky-600 text-white border-sky-600 font-bold shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {isSelected && <Check size={11} />}
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inputs: Lat, Lng, PostalCode, LocationArea */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            عرض جغرافیایی (Latitude):
          </label>
          <input
            type="number"
            step="any"
            className="input font-mono text-xs"
            dir="ltr"
            placeholder="مثال: 35.7589"
            value={latitude ?? ''}
            onChange={(e) =>
              onChange({
                latitude: e.target.value ? Number(e.target.value) : undefined,
                longitude,
                locationArea,
                postalCode,
              })
            }
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            طول جغرافیایی (Longitude):
          </label>
          <input
            type="number"
            step="any"
            className="input font-mono text-xs"
            dir="ltr"
            placeholder="مثال: 51.4187"
            value={longitude ?? ''}
            onChange={(e) =>
              onChange({
                latitude,
                longitude: e.target.value ? Number(e.target.value) : undefined,
                locationArea,
                postalCode,
              })
            }
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            نام محدوده / منطقه ملکی:
          </label>
          <input
            type="text"
            className="input text-xs"
            placeholder="مثال: منطقه ۲، فاز ۴..."
            value={locationArea || ''}
            onChange={(e) =>
              onChange({
                latitude,
                longitude,
                locationArea: e.target.value,
                postalCode,
              })
            }
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            کد پستی ۱۰ رقمی ملک:
          </label>
          <input
            type="text"
            maxLength={10}
            className="input font-mono text-xs"
            dir="ltr"
            placeholder="1234567890"
            value={postalCode || ''}
            onChange={(e) =>
              onChange({
                latitude,
                longitude,
                locationArea,
                postalCode: e.target.value,
              })
            }
          />
        </div>
      </div>

      {/* Visual GPS status chip */}
      {latitude && longitude ? (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 flex items-center justify-between text-xs text-sky-800">
          <div className="flex items-center gap-2">
            <Globe size={16} className="text-sky-600 shrink-0" />
            <span>
              مختصات روی نقشه مشخص شد: <strong>{latitude}</strong> , <strong>{longitude}</strong>
            </span>
          </div>
          <a
            href={`https://www.google.com/maps?q=${latitude},${longitude}`}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-bold text-sky-700 hover:underline flex items-center gap-1"
          >
            <span>مشاهده روی گوگل مپ</span>
            <Navigation size={12} />
          </a>
        </div>
      ) : (
        <p className="text-[11px] text-slate-400">
          💡 ثبت مختصات موقعیت ملک، خطاهای احتمالی ثبت مجدد ملک توسط سایر مشاوران را تا ۹۹٪ کاهش می‌دهد.
        </p>
      )}
    </div>
  );
};
