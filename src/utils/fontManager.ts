import type { CustomFont } from '../types';
import { sanitizeCssIdentifier, sanitizeUrl } from './sanitize';

export interface SystemFont {
  id: string;
  name: string;
  family: string;
  category: 'standard' | 'business' | 'classic' | 'modern' | 'display';
  description: string;
  badge?: string;
  cssUrl?: string;
}

export const SYSTEM_FONTS: SystemFont[] = [
  {
    id: 'vazirmatn',
    name: 'وزیرمتن (Vazirmatn)',
    family: "'Vazirmatn', 'Vazir', system-ui, sans-serif",
    category: 'standard',
    description: 'فونت استاندارد، مدرن و خوانا؛ مناسب‌ترین انتخاب برای کاربری روزمره و اداری',
    badge: 'پیش‌فرض پیشنهادی',
    cssUrl: 'https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css'
  },
  {
    id: 'iransans',
    name: 'ایران سنس (IRANSans)',
    family: "'IRANSans', system-ui, sans-serif",
    category: 'business',
    description: 'فونت تجاری، پرطرفدار و شکیل در سامانه‌های ایرانی و اسناد مالی',
    badge: 'تجاری محبوب',
    cssUrl: 'https://cdn.fontcdn.ir/Font/Persian/IRANSans/IRANSans.css'
  },
  {
    id: 'shabnam',
    name: 'شبنم (Shabnam)',
    family: "'Shabnam', system-ui, sans-serif",
    category: 'modern',
    description: 'قلم بسیار چشم‌نواز و گرد با خوانایی بالا در ابعاد کوچک و کارت‌ها',
    badge: 'بسیار خوانا',
    cssUrl: 'https://cdn.jsdelivr.net/gh/rastikerdar/shabnam-font@v5.0.1/dist/font-face.css'
  },
  {
    id: 'sahel',
    name: 'ساحل (Sahel)',
    family: "'Sahel', system-ui, sans-serif",
    category: 'classic',
    description: 'فونت باوقار، متین و مناسب متون حقوقی، بندهای قرارداد و مبایعه‌نامه',
    badge: 'رسمی و حقوقی',
    cssUrl: 'https://cdn.jsdelivr.net/gh/rastikerdar/sahel-font@v3.4.0/dist/font-face.css'
  },
  {
    id: 'samim',
    name: 'صمیم (Samim)',
    family: "'Samim', system-ui, sans-serif",
    category: 'modern',
    description: 'قلم روان، دلنشین و صمیمی؛ ایده‌آل برای پیام‌ها و داشبورد مدیریتی',
    badge: 'روان و مدرن',
    cssUrl: 'https://cdn.jsdelivr.net/gh/rastikerdar/samim-font@v4.0.5/dist/font-face.css'
  },
  {
    id: 'tanha',
    name: 'تنها (Tanha)',
    family: "'Tanha', system-ui, sans-serif",
    category: 'modern',
    description: 'فونت ساده، سبک، مینی‌مال با ظاهر تمیز و فواصل بهینه‌شده',
    badge: 'مینی‌مال',
    cssUrl: 'https://cdn.jsdelivr.net/gh/rastikerdar/tanha-font@v0.9.2/dist/font-face.css'
  },
  {
    id: 'parastoo',
    name: 'پرستو (Parastoo)',
    family: "'Parastoo', system-ui, sans-serif",
    category: 'classic',
    description: 'قلم کلاسیک مطبوعاتی و چشم‌نواز با خطوط کشیده و سنتی',
    badge: 'کلاسیک ایرانی',
    cssUrl: 'https://cdn.jsdelivr.net/gh/rastikerdar/parastoo-font@v1.0.0-alpha5/dist/font-face.css'
  },
  {
    id: 'yekanbakh',
    name: 'یکان بخ (Yekan Bakh)',
    family: "'Yekan Bakh', 'Yekan', 'Tahoma', system-ui, sans-serif",
    category: 'business',
    description: 'قلم هندسی، مدرن و تکنولوژیک با جلوه رسمی و سازمانی',
    badge: 'سازمانی مدرن'
  },
  {
    id: 'vazircode',
    name: 'وزیر کد (Vazir Code)',
    family: "'Vazir Code', monospace, sans-serif",
    category: 'display',
    description: 'فونت مونو و متوازن؛ ایده‌آل جهت تراز دقیق ارقام قیمت، شماره شبا و کد ملی',
    badge: 'تراز ارقام مالی',
    cssUrl: 'https://cdn.jsdelivr.net/gh/rastikerdar/vazir-code-font@v1.1.2/dist/font-face.css'
  },
  {
    id: 'lalezar',
    name: 'لاله‌زار (Lalezar)',
    family: "'Lalezar', cursive, system-ui, sans-serif",
    category: 'display',
    description: 'قلم برجسته و نوستالژیک تیتری، مناسب عناوین بزرگ و پوسترهای ملکی',
    badge: 'عناوین و پوستر',
    cssUrl: 'https://fonts.googleapis.com/css2?family=Lalezar&display=swap'
  },
  {
    id: 'bnazanin',
    name: 'بی نازنین (B Nazanin)',
    family: "'B Nazanin', 'Nazanin', 'Vazirmatn', sans-serif",
    category: 'classic',
    description: 'فونت استاندارد اداری و نامه‌نگاری‌های رسمی دولتی در ایران',
    badge: 'اداری مرسوم'
  },
  {
    id: 'byekan',
    name: 'بی یکان (B Yekan)',
    family: "'B Yekan', 'Yekan', 'Vazirmatn', sans-serif",
    category: 'business',
    description: 'فونت تیتری و شناخته‌شده برای گزارش‌های حسابداری و فاکتورها',
    badge: 'شناخته‌شده'
  },
  {
    id: 'btitr',
    name: 'بی تیتر (B Titr)',
    family: "'B Titr', 'Titr', 'Lalezar', sans-serif",
    category: 'display',
    description: 'قلم توپر و محکم؛ مناسب برای سربرگ‌های قراردادها و عناوین اصلی',
    badge: 'ضخیم و تیتری'
  },
  {
    id: 'btraffic',
    name: 'بی ترافیک (B Traffic)',
    family: "'B Traffic', 'Traffic', 'Vazirmatn', sans-serif",
    category: 'modern',
    description: 'فونت پرانرژی و جذاب مناسب تابلوهای اعلانات و معرفی فایل‌های ویژه',
    badge: 'پویا و فانتزی'
  }
];

export const PREVIEW_TEXTS = {
  sample1: 'مشاورین املاک نمونه: رهن و اجاره آپارتمان ۱۸۵ متری تک‌واحدی در فرمانیه',
  sample2: 'قیمت فروش: ۱۲,۵۰۰,۰۰۰,۰۰۰ تومان | ودیعه: ۵۰۰,۰۰۰,۰۰۰ تومان - اجاره: ۳۵,۰۰۰,۰۰۰ تومان',
  numbers: '۰ ۱ ۲ ۳ ۴ ۵ ۶ ۷ ۸ ۹ - 0 1 2 3 4 5 6 7 8 9',
  contract: 'ماده ۴: مستأجر موظف است مال‌الاجاره را در مواعد مقرر به حساب موجر واریز نماید.'
};

/**
 * Apply the selected font, custom fonts, and font size globally to the document
 */
export function applyAppFont(
  fontId: string = 'vazirmatn',
  customFonts: CustomFont[] = [],
  fontSize: 'small' | 'normal' | 'large' = 'normal'
) {
  // 1. Inject or update custom fonts @font-face style sheet
  let customStyleTag = document.getElementById('app-custom-fonts-style') as HTMLStyleElement | null;
  if (!customStyleTag) {
    customStyleTag = document.createElement('style');
    customStyleTag.id = 'app-custom-fonts-style';
    document.head.appendChild(customStyleTag);
  }

  let cssRules = '';

  // Load any external stylesheet needed for system fonts
  const sysFont = SYSTEM_FONTS.find(f => f.id === fontId);
  if (sysFont?.cssUrl) {
    const safeCssUrl = sanitizeUrl(sysFont.cssUrl);
    const linkId = `sys-font-link-${sanitizeCssIdentifier(sysFont.id)}`;
    if (safeCssUrl && !document.getElementById(linkId)) {
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      link.href = safeCssUrl;
      document.head.appendChild(link);
    }
  }

  // Register user uploaded custom fonts cleanly without raw HTML/CSS injection
  const allowedFormats = new Set(['truetype', 'opentype', 'woff', 'woff2']);
  customFonts.forEach(cf => {
    const safeName = sanitizeCssIdentifier(cf.name);
    if (cf.base64) {
      const safeBase64 = sanitizeUrl(cf.base64, true);
      const format = allowedFormats.has(cf.format || '') ? cf.format : 'truetype';
      if (safeBase64) {
        cssRules += `
@font-face {
  font-family: '${safeName}';
  src: url('${safeBase64}') format('${format}');
  font-weight: normal;
  font-style: normal;
  font-display: swap;
}
`;
      }
    } else if (cf.url) {
      const safeUrl = sanitizeUrl(cf.url, true);
      const linkId = `custom-font-url-${sanitizeCssIdentifier(String(cf.id))}`;
      if (safeUrl && !document.getElementById(linkId)) {
        const link = document.createElement('link');
        link.id = linkId;
        link.rel = 'stylesheet';
        link.href = safeUrl;
        document.head.appendChild(link);
      }
    }
  });

  customStyleTag.textContent = cssRules;

  // Determine active font family string
  let targetFamily = "'Vazirmatn', 'Vazir', system-ui, sans-serif";
  const matchedCustom = customFonts.find(cf => cf.id === fontId);
  if (matchedCustom) {
    targetFamily = `'${sanitizeCssIdentifier(matchedCustom.name)}', 'Vazirmatn', 'Vazir', system-ui, sans-serif`;
  } else if (sysFont) {
    targetFamily = sysFont.family;
  }

  // Set CSS Custom Property & direct body styles
  document.documentElement.style.setProperty('--app-font-family', targetFamily);
  document.body.style.fontFamily = targetFamily;

  // Font size classes
  document.body.classList.remove('font-size-small', 'font-size-normal', 'font-size-large');
  document.body.classList.add(`font-size-${fontSize}`);

  // Also remove old font classes and add new one
  SYSTEM_FONTS.forEach(f => {
    document.body.classList.remove(`${f.id}-font`);
  });
  document.body.classList.add(`${fontId}-font`);
}

/**
 * Read a local font file and return a CustomFont object
 */
export async function readFontFile(file: File, customName?: string): Promise<CustomFont> {
  const extension = file.name.split('.').pop()?.toLowerCase() || 'ttf';
  let format = 'truetype';
  if (extension === 'woff') format = 'woff';
  else if (extension === 'woff2') format = 'woff2';
  else if (extension === 'otf') format = 'opentype';

  const baseName = customName?.trim() || file.name.replace(/\.[^/.]+$/, '');
  const id = `user_font_${Date.now()}`;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        id,
        name: baseName,
        fileName: file.name,
        base64: reader.result as string,
        format,
        createdAt: Date.now()
      });
    };
    reader.onerror = () => reject(new Error('خطا در خواندن فایل فونت'));
    reader.readAsDataURL(file);
  });
}
