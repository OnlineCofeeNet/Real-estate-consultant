export interface NavMenuItemConfig {
  id: string;
  label: string;
  path: string;
  iconName: string;
  description: string;
  category: 'core' | 'operations' | 'system';
  parentGroup?: 'dashboard_group' | 'deals_properties' | 'accounting_finance' | 'correspondence';
  defaultVisible: boolean;
  canHide: boolean;
  color?: string;
}

export const ALL_MENU_ITEMS: NavMenuItemConfig[] = [
  {
    id: 'dashboard',
    label: 'داشبورد',
    path: '/',
    iconName: 'LayoutDashboard',
    description: 'نمای کلی آمار املاک، مشتریان، قراردادها و شاخص‌های مالی',
    category: 'core',
    defaultVisible: true,
    canHide: true,
    color: 'text-emerald-500'
  },
  {
    id: 'properties',
    label: 'املاک و فایل‌ها',
    path: '/properties',
    iconName: 'Building2',
    description: 'مدیریت و ثبت نامحدود املاک، جستجو، ورود و خروجی اکسل',
    category: 'core',
    parentGroup: 'deals_properties',
    defaultVisible: true,
    canHide: true,
    color: 'text-sky-500'
  },
  {
    id: 'board',
    label: 'تابلوی اعلانات املاک',
    path: '/board',
    iconName: 'LayoutGrid',
    description: 'اشتراک‌گذاری املاک، واحد، زمین، تجاری، اداری، کارخانه و جستجوی چند فیلتری',
    category: 'core',
    parentGroup: 'deals_properties',
    defaultVisible: true,
    canHide: true,
    color: 'text-amber-500'
  },
  {
    id: 'customers',
    label: 'مشتریان و متقاضیان',
    path: '/customers',
    iconName: 'Users',
    description: 'بانک جامع متقاضیان، مالکان، خریداران و مستأجرین',
    category: 'core',
    parentGroup: 'deals_properties',
    defaultVisible: true,
    canHide: true,
    color: 'text-indigo-500'
  },
  {
    id: 'contracts',
    label: 'قرارداد و فاکتور',
    path: '/contracts',
    iconName: 'FileText',
    description: 'ثبت، ویرایش و چاپ قراردادهای فروش، رهن و اجاره با فاکتور رسمی',
    category: 'core',
    parentGroup: 'deals_properties',
    defaultVisible: true,
    canHide: true,
    color: 'text-blue-500'
  },
  {
    id: 'smartMatching',
    label: 'تطبیق هوشمند املاک',
    path: '/smart-matching',
    iconName: 'Sparkles',
    description: 'تطبیق خودکار نیاز خریداران با فایل‌های موجود و اطلاع‌رسانی',
    category: 'operations',
    parentGroup: 'deals_properties',
    defaultVisible: true,
    canHide: true,
    color: 'text-purple-500'
  },
  {
    id: 'accounting',
    label: 'حسابداری و چک‌ها',
    path: '/accounting',
    iconName: 'Landmark',
    description: 'دفاتر مالی، یادآوری و وضعیت چک‌های صیادی و هزینه‌های آژانس',
    category: 'operations',
    parentGroup: 'accounting_finance',
    defaultVisible: true,
    canHide: true,
    color: 'text-emerald-500'
  },
  {
    id: 'reports',
    label: 'گزارش‌ها و آمار معاملات',
    path: '/reports',
    iconName: 'BarChart3',
    description: 'تحلیل آماری و نمودارهای تفکیکی معاملات فروش، رهن و اجاره زیر مجموعه داشبورد',
    category: 'operations',
    parentGroup: 'dashboard_group',
    defaultVisible: true,
    canHide: true,
    color: 'text-rose-500'
  },
  {
    id: 'correspondence',
    label: 'مکاتبات و نامه‌نگاری',
    path: '/correspondence',
    iconName: 'Mail',
    description: 'صدور نامه‌های رسمی با سربرگ و لوگو، اسکن هوشمند با AI و ارسال با ربات',
    category: 'operations',
    defaultVisible: true,
    canHide: true,
    color: 'text-violet-500'
  },
  {
    id: 'agents',
    label: 'مباشرین و مشاوران',
    path: '/agents',
    iconName: 'UserCheck',
    description: 'مدیریت کادر مشاوران، درصد کمیسیون و ارجاع پرونده‌ها',
    category: 'operations',
    defaultVisible: true,
    canHide: true,
    color: 'text-amber-500'
  },
  {
    id: 'backup',
    label: 'پشتیبان‌گیری و بازیابی',
    path: '/backup',
    iconName: 'Database',
    description: 'پشتیبان‌گیری ابری و محلی (مستقر در تنظیمات، با امکان نمایش مجزا)',
    category: 'system',
    defaultVisible: false,
    canHide: true,
    color: 'text-blue-400'
  },
  {
    id: 'about',
    label: 'درباره و تماس با ما',
    path: '/about',
    iconName: 'Info',
    description: 'مشخصات آژانس، مجوزها، ارتباط با ما و مشخصات فنی سامانه',
    category: 'system',
    defaultVisible: true,
    canHide: true,
    color: 'text-teal-500'
  },
  {
    id: 'settings',
    label: 'تنظیمات',
    path: '/settings',
    iconName: 'Settings',
    description: 'پیکربندی کامل سیستم، پشتیبان‌گیری، فونت‌ها، کارتخوان و پیام‌رسان‌ها',
    category: 'system',
    defaultVisible: true,
    canHide: false,
    color: 'text-slate-400'
  },
  {
    id: 'devAi',
    label: 'کنسول هوشمند توسعه‌دهنده',
    path: '/dev-ai',
    iconName: 'Terminal',
    description: 'تعریف کلیدهای API هوش مصنوعی، عیب‌یابی کد و رفع خطا (ویژه کاربر ۱)',
    category: 'system',
    defaultVisible: true,
    canHide: true,
    color: 'text-indigo-400'
  },
  {
    id: 'help',
    label: 'راهنما و پشتیبانی',
    path: '/help',
    iconName: 'HelpCircle',
    description: 'راهنمای کاربری، سوالات متداول و خطوط پشتیبانی فنی',
    category: 'system',
    defaultVisible: true,
    canHide: true,
    color: 'text-rose-400'
  }
];

export const DEFAULT_MENU_VISIBILITY: Record<string, boolean> = ALL_MENU_ITEMS.reduce((acc, item) => {
  acc[item.id] = item.defaultVisible;
  return acc;
}, {} as Record<string, boolean>);

export function isMenuVisible(menuId: string, customVisibility?: Record<string, boolean>): boolean {
  if (menuId === 'settings') return true; // Settings is always accessible
  if (!customVisibility) {
    return DEFAULT_MENU_VISIBILITY[menuId] ?? true;
  }
  if (customVisibility[menuId] !== undefined) {
    return customVisibility[menuId];
  }
  return DEFAULT_MENU_VISIBILITY[menuId] ?? true;
}
