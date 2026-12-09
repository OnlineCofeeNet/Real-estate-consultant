export enum CurrencyUnit {
  TOMAN = 'تومان',
  RIAL = 'ریال',
  MILLION_TOMAN = 'میلیون تومان',
}

export interface NoteItem {
  id: string;
  text: string;
  createdAt: number;
  authorName?: string;
}

export interface Customer {
  id?: number;
  fullName: string;
  nationalId: string;
  phone: string;
  phone2?: string;
  birthDate?: string;
  contractEndDate?: string;
  contractStartDate?: string;
  rentPaymentDate?: string;
  rentDueDay?: number; // روز موعد پرداخت اجاره در ماه (۱ الی ۳۱)
  autoSendMessages?: boolean;
  description?: string;
  roles?: string[]; // Made optional, as it's no longer required in creation
  customerType?: 'landlord' | 'tenant' | 'buyer' | 'seller' | 'other';
  hasUncollectedCheque?: boolean; // دارای چک وصول نشده
  hasDebt?: boolean; // دارای بدهی
  debtAmount?: number; // مبلغ بدهی به تومان
  messengerId?: string;
  telegramId?: string;
  rubikaId?: string;
  baleId?: string;
  agencyId?: string; // Multi-tenancy support
  updatedAt?: number; // Timestamp-based sync support
  syncStatus?: 'synced' | 'pending' | 'conflict';
  createdAt: number;
  isStarred?: boolean; // مشتری ستاره‌دار / برگزیده
  tags?: string[]; // برچسب‌های مشتری (مانند: خریدار نقد، سرمایه‌گذار، ...)
  notes?: NoteItem[]; // یادداشت‌های مشتری
}

export interface Contract {
  id?: number;
  agencyId?: string; // Multi-tenancy support
  updatedAt?: number; // Timestamp-based sync support
  syncStatus?: 'synced' | 'pending' | 'conflict';
  contractNumber: string;
  date: string;
  endDate?: string;
  party1Role: string;
  party2Role: string;
  party1: Customer | null;
  party2: Customer | null;
  type: 'sale' | 'rent';
  price: number;
  rent: number;
  commission: number;
  tax: number;
  totalPayable: number;
  
  // Dual payment fields
  party1PaymentMethod: 'cash' | 'transfer' | 'cheque' | 'pos' | 'credit' | '';
  party2PaymentMethod: 'cash' | 'transfer' | 'cheque' | 'pos' | 'credit' | '';
  party1SharePercent?: number;
  party1PosStatus?: 'pending' | 'success' | 'failed';
  party2PosStatus?: 'pending' | 'success' | 'failed';
  party1PosReceipt?: string;
  party2PosReceipt?: string;
  party1ChequeDate?: string;
  party2ChequeDate?: string;
  rentDueDay?: number; // روز موعد پرداخت اجاره در ماه (۱ الی ۳۱)
  renewalDate?: string; // تاریخ تمدید قرارداد
  renewedCount?: number; // تعداد دفعات تمدید
  discountPercent?: number;
  discountCode?: string;
  discountAmount?: number;
  quoteId?: string;
  calculationSignature?: string;
  party1PosVerificationSignature?: string;
  party2PosVerificationSignature?: string;

  // اطلاعات مباشر / مشاور معامله
  agentName?: string; // نام و نام خانوادگی مباشر / مشاور
  agentPhone?: string; // شماره تماس مباشر
  agentLicenseCode?: string; // کد صنفی / مجوز مباشر
  agentCommissionPercent?: number; // درصد سهم مباشر از کمیسیون (مثلاً ۳۰ درصد)
  agentShareAmount?: number; // مبلغ سهم مباشر به تومان
  showAgentOnInvoice?: boolean; // نمایش مشخصات و امضای مباشر در فاکتور نهایی

  // اطلاعات ملک در قرارداد
  propertyAddress?: string;
  propertyType?: string;
  propertyArea?: number;
  propertyRooms?: number;
  propertyCode?: string;
  description?: string;

  // تصاویر و اسناد اسکن‌شده قرارداد (عکسبرداری با دوربین / بارگذاری فاکتور و قولنامه)
  scannedDocuments?: ScannedDocumentRecord[];

  status: 'draft' | 'party1_paid' | 'completed' | 'cancelled' | 'renewed';
  createdAt: number;
}

export interface ScannedDocumentRecord {
  id: string;
  title: string;
  imageBase64: string;
  documentType: 'contract' | 'invoice' | 'deed' | 'cheque' | 'national_card' | 'other';
  createdAt: number;
  notes?: string;
}

export interface CustomFont {
  id: string;
  name: string;
  fileName?: string;
  url?: string;
  base64?: string;
  format?: 'woff' | 'woff2' | 'truetype' | 'opentype' | string;
  createdAt: number;
}

export interface Settings {
  id?: number;
  agencyId?: string; // Multi-tenancy support
  updatedAt?: number;
  agencyName: string;
  slogan: string;
  phone1: string;
  phone2: string;
  fax: string;
  email: string;
  address: string;
  licenseCode?: string;
  currency: 'ریال' | 'تومان' | 'میلیون تومان' | string;
  commissionRate: number;
  taxRate: number;
  rentDepositConversionRate?: number;
  rentCommissionPercent?: number;
  defaultParty1SharePercent?: number;
  economicCode?: string;
  nationalId?: string;
  posIp: string;
  posPort: string;
  posTerminalId: string;
  psp: string;
  bankDetails: string;
  accountHolderName?: string;
  accountNumber?: string;
  cardNumber?: string;
  shebaNumber?: string;
  
  // Extended Agency Info
  additionalPhones?: string[];
  telegramAgencyId?: string;
  instagramAgencyId?: string;
  baleAgencyId?: string;
  rubikaAgencyId?: string;
  socialLinks?: { platform: string; id: string }[];
  logoBase64?: string;
  stampBase64?: string;
  
  // Customization
  theme: string;
  themeEffect?: 'none' | 'glass' | 'gradient' | string;
  buttonStyle?: 'default' | 'glass' | 'soft';
  glassIntensity?: 'subtle' | 'medium' | 'strong';
  pageTransitionEffect?: 'fade' | 'slide' | 'slide-up' | 'zoom' | 'flip' | 'blur' | 'none';
  menuPosition?: 'right' | 'left' | 'top' | 'bottom';
  mobileNavPosition?: 'bottom' | 'top';
  navLayout?: 'bottom' | 'drawer_left' | 'drawer_right' | 'top'; // تغییر منو پایین به منوی کشویی چپ، منوی کشویی راست، منوی بالا یا پایین
  showTopHeader?: boolean; // قابلیت نمایش و عدم نمایش منوی بالایی
  showBottomNav?: boolean; // قابلیت نمایش و عدم نمایش منوی پایینی
  seasonalEffectEnabled?: boolean; // قابلیت خاموش/روشن کردن افکت برگ‌ریزان و فصلی
  seasonalEffectDuration?: number; // مدت زمان اجرای افکت (پیش‌فرض ۱۰ ثانیه)
  autoBroadcastOnCreate?: boolean; // ارسال اتوماتیک ملک در گروه‌ها و کانال‌های بات پس از ایجاد فایل
  broadcastChannels?: { platform: string; targetId: string; name: string; enabled: boolean }[];
  instagramSettings?: { username?: string; autoGenerateStory?: boolean; defaultHashtags?: string };
  seasonTheme?: 'auto' | 'spring' | 'summer' | 'autumn' | 'winter' | 'none';
  customShortcuts?: Record<string, string>;
  font?: string;
  fontSize?: 'small' | 'normal' | 'large';
  customFonts?: CustomFont[];
  menuVisibility?: Record<string, boolean>;
  backupSettings?: {
    enabled?: boolean;
    intervalMinutes?: number;
    backupOnExit?: boolean;
    retentionCount?: number;
  };
  // Authentication & Security Settings
  authEnabled?: boolean; // فعال‌سازی الزام ورود با نام کاربری و رمز عبور (پیش‌فرض: فعال)
  allowPasswordlessSelection?: boolean; // فعال‌سازی ورود بدون رمز فقط با انتخاب صریح
  biometricLoginEnabled?: boolean; // فعال‌سازی ورود با اثر انگشت (بیومتریک)
  biometricCredentialId?: string; // شناسه اعتبارسنجی اثر انگشت
  patternLockEnabled?: boolean; // فعال‌سازی ورود با رسم الگو (Pattern Lock)
  patternLockCode?: string; // کد الگوی ذخیره شده (هش‌شده در سرور)

  darkMode: boolean;
  invoiceLayout?: 'standard' | 'modern' | 'compact';
  paperSize?: '57mm' | '80mm' | 'a4' | 'a5';
  printOptions?: {
    showLogo?: boolean;
    showAddress?: boolean;
    showPhones?: boolean;
    showBank?: boolean;
    showNationalId?: boolean;
    showEconomicCode?: boolean;
  };
  
  // Custom Messages
  invoiceMessageBuyer?: string;
  invoiceMessageSeller?: string;
  invoiceMessageTenant?: string;
  invoiceMessageLandlord?: string;
  invoiceDescription?: string;

  // Automation & Defaults
  autoSendInvoices: boolean;
  smsProvider?: 'none' | 'farazsms' | 'smsir';
  smsToken?: string;
  smsLineNumber?: string;
  autoSendSmsInvoice?: boolean;
  smsTemplateText?: string;
  autoSendChequeReminder?: boolean;
  autoSendRentReminder?: boolean;
  baleToken: string;
  rubikaToken: string;
  telegramToken: string;
  adminTelegramId?: string;
  adminBaleId?: string;
  adminRubikaId?: string;
  agents?: AgentProfile[]; // فهرست مباشرین املاک (تنظیم شده در تنظیمات)

  // AI Configuration (API Keys & Manager-First Approval)
  aiProvider?: 'gemini' | 'deepseek' | 'openai' | 'claude' | 'custom';
  geminiApiKey?: string;
  deepseekApiKey?: string;
  deepseekModel?: 'deepseek-chat' | 'deepseek-reasoner' | string;
  deepseekApiUrl?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  claudeApiKey?: string;
  claudeModel?: string;
  customAiEndpoint?: string;
  customAiToken?: string;
  customAiModel?: string;
  aiManagerApprovalOnly?: boolean;

  defaultMessages?: {
    welcome?: string;
    birthday: string;
    contractExpiry: string;
    rentPayment: string;
    chequeDue: string;
    businessCard: string;
  };
}

export interface MessageLog {
  id?: number;
  agencyId?: string; // Multi-tenancy support
  updatedAt?: number;
  syncStatus?: 'synced' | 'pending' | 'conflict';
  date: number | string;
  customerName: string;
  phone: string;
  messenger?: string;
  platform?: string;
  message: string;
  status: 'sent' | 'failed' | 'pending';
  chatId?: string;
  createdAt?: number;
}

export interface AgentProfile {
  id: string; // شناسه یکتا
  firstName?: string; // نام
  lastName?: string; // نام خانوادگی
  fullName: string; // نام و نام خانوادگی کامل
  phone: string; // تلفن همراه / موبایل
  guildCode?: string; // کد صنفی
  licenseCode?: string; // کد صنفی / مجوز فعالیت اتحادیه
  description?: string; // توضیحات و یادداشت‌ها
  commissionPercent?: number; // درصد سهم کمیسیون پیش‌فرض (مثلاً ۳۰٪)
  telegramId?: string; // Chat ID تلگرام (اختیاری)
  baleId?: string; // Chat ID بله (اختیاری)
  rubikaId?: string; // شناسه روبیکا (اختیاری)
  instagramId?: string; // شناسه اینستاگرام (اختیاری)
  status?: 'active' | 'inactive'; // وضعیت فعالیت
  notes?: NoteItem[]; // یادداشت‌های مباشر
  createdAt: number;
  updatedAt?: number;
}

export type PropertyType = 
  | 'apartment' 
  | 'villa' 
  | 'land' 
  | 'commercial' 
  | 'office' 
  | 'shop' 
  | 'factory' 
  | 'workshop' 
  | 'warehouse' 
  | 'other';
export type TransactionType = 'sale' | 'rent' | 'mortgage' | 'rent_mortgage' | 'exchange' | 'pre_sale' | 'partnership';
export type PropertyStatus = 'available' | 'reserved' | 'sold' | 'rented' | 'archived';
export type PropertyFeature = string;
export type RequestStatus = 'open' | 'matched' | 'closed' | 'archived';
export type ListingSource = 'agency' | 'website' | 'bot' | 'user';

export interface PropertyMedia {
  id?: number;
  propertyId?: number;
  type: 'image' | 'video';
  url: string;
  thumbnailUrl?: string | null;
  originalName?: string | null;
  mimeType?: string;
  sizeBytes?: number;
  isPrimary?: boolean;
  orderIndex?: number;
  createdAt?: number;
}

export interface PropertyPublicVisibilitySettings {
  showPrice?: boolean; // نمایش قیمت / ودیعه / اجاره (پیش‌فرض: true)
  showExactAddress?: boolean; // نمایش آدرس کامل (پیش‌فرض: false - فقط محله)
  showMapLocation?: boolean; // نمایش مکان روی نقشه (پیش‌فرض: true)
  showPhotos?: boolean; // نمایش تصاویر و گالری (پیش‌فرض: true)
  showFeatures?: boolean; // نمایش امکانات (پیش‌فرض: true)
  showAgentContact?: boolean; // نمایش تلفن و اطلاعات مباشر (پیش‌فرض: true)
}

export interface Property {
  id?: number;
  code?: string;
  title?: string;
  dealType?: 'sale' | 'rent' | 'presale' | string;
  propertyType: PropertyType | string;
  transactionType: TransactionType | string;
  status: PropertyStatus | string;
  price?: number;
  deposit?: number;
  rent?: number;
  monthlyRent?: number;
  area?: number;
  rooms?: number;
  bedrooms?: number;
  bathrooms?: number;
  floor?: number;
  totalFloors?: number;
  yearBuilt?: number;
  parkingSpaces?: number;
  neighborhood?: string;
  documentType?: string;
  address?: string;
  
  // موقعیت مکانی جهت تشخیص هوشمند ملک تکراری و نمایش روی نقشه
  latitude?: number;
  longitude?: number;
  postalCode?: string;
  locationArea?: string;

  // اطلاعات مباشر ثبت‌کننده (دسترسی اختصاصی مباشر / مدیریت)
  registeredByAgentId?: string; // شناسه یکتای مباشر یا مدیر ثبت‌کننده
  registeredByAgentName?: string; // نام و نام خانوادگی مباشر ثبت‌کننده
  registeredByAgentPhone?: string;

  // تنظیمات منوی تابلو و سطح نمایش اطلاعات برای دیگران
  isSharedOnBoard?: boolean; // اشتراک‌گذاری در منوی تابلو برای سایرین
  boardSharedAt?: number;
  publicVisibilitySettings?: PropertyPublicVisibilitySettings;

  features?: PropertyFeature[] | string[];
  description?: string;
  notes?: string;
  ownerId?: number;
  ownerName?: string;
  ownerPhone?: string;
  residentName?: string;
  residentPhone?: string;
  areaId?: string;
  source?: ListingSource | string;
  listedAt?: number;
  generatedDescription?: string;
  createdAt: number;
  updatedAt?: number;
  agencyId?: string;
}

export interface PropertyListing {
  id?: number;
  agencyId?: string;
  code?: string;
  title?: string;
  dealType?: 'sale' | 'rent' | 'presale' | string;
  transactionType?: TransactionType | string;
  propertyType?: PropertyType | string;
  status?: PropertyStatus | string;
  area?: number; // متراژ متر مربع
  rooms?: number;
  bedrooms?: number;
  bathrooms?: number;
  floor?: number;
  totalFloors?: number;
  yearBuilt?: number;
  parkingSpaces?: number;
  documentType?: string;
  neighborhood?: string;
  address?: string;
  
  // موقعیت مکانی
  latitude?: number;
  longitude?: number;
  postalCode?: string;
  locationArea?: string;

  // مباشر ثبت‌کننده
  registeredByAgentId?: string;
  registeredByAgentName?: string;
  registeredByAgentPhone?: string;

  // تنظیمات تابلو
  isSharedOnBoard?: boolean;
  boardSharedAt?: number;
  publicVisibilitySettings?: PropertyPublicVisibilitySettings;

  price?: number; // قیمت کل به تومان
  deposit?: number; // ودیعه (رهن)
  rent?: number;
  monthlyRent?: number; // اجاره ماهانه
  features?: string[]; // ['پارکینگ', 'آسانسور', 'انباری', 'بالکن', ...]
  description?: string;
  notes?: string;
  ownerId?: number;
  areaId?: string;
  
  // اطلاعات خصوصی تماس - فقط برای مشاور املاک قابل نمایش است و به مشتریان ارسال نمی‌شود
  ownerName?: string; // نام صاحب ملک
  ownerPhone?: string; // شماره تلفن صاحب ملک (محرمانه)
  residentName?: string; // نام ساکن / مستأجر فعلی
  residentPhone?: string; // شماره تلفن ساکن فعلی (محرمانه)
  
  generatedDescription?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface PropertyRequest {
  id?: number;
  agencyId?: string;
  customerId?: number;
  customerName?: string;
  customerPhone?: string;
  title?: string;
  dealType?: 'sale' | 'rent';
  transactionType?: TransactionType;
  propertyType?: PropertyType;
  status?: RequestStatus;
  minPrice?: number;
  maxPrice?: number;
  minDeposit?: number;
  maxDeposit?: number;
  minRent?: number;
  maxRent?: number;
  minMonthlyRent?: number;
  maxMonthlyRent?: number;
  minArea?: number;
  maxArea?: number;
  minBedrooms?: number;
  maxBedrooms?: number;
  minRooms?: number;
  areaId?: string;
  preferredAreas?: string[];
  preferredNeighborhoods?: string[];
  features?: string[];
  description?: string;
  notes?: string;
  source?: ListingSource | string;
  assignedAgentId?: string;
  expiresAt?: number;
  createdAt: number;
  updatedAt?: number;
}

export type AuditAction = 'create' | 'update' | 'delete' | 'login' | 'logout' | 'export' | 'backup';
export type AuditEntity = 'customer' | 'contract' | 'settings' | 'user' | 'system' | 'property' | 'finance';

export interface AuditLog {
  id?: number;
  action: AuditAction;
  entity: AuditEntity;
  entityId?: string;
  description: string;
  before?: unknown;
  after?: unknown;
  createdAt: number;
}

export interface SmartMatchResult {
  property: PropertyListing;
  request: PropertyRequest;
  matchScore: number; // 0 to 100
  matchReasons: string[];
  suggestedMessage: string;
}

// =======================
// ACCOUNTING SYSTEM TYPES
// =======================

export type AccountNature = 'debtor' | 'creditor' | 'dual';
export type AccountLevel = 'group' | 'general' | 'subsidiary' | 'detail';
export type ChequeType = 'receivable' | 'payable';
export type ChequeStatus = 'in_collection' | 'collected' | 'bounced' | 'transferred' | 'returned';

export interface ChartOfAccount {
  id?: number;
  agencyId?: string;
  code: string;
  title: string;
  nature: AccountNature;
  level: AccountLevel;
  parentId?: number;
  isSystem?: boolean;
  isTrustAccount?: boolean; // وجوه امانی (پول پیش رهن و ودیعه مشتریان)
  balance?: number; // مانده حساب به تومان
  createdAt: number;
}

export interface JournalItem {
  id?: number;
  entryId?: number;
  accountId: number;
  accountTitle?: string;
  accountCode?: string;
  description: string;
  debit: number; // بدهکار (تومان)
  credit: number; // بستانکار (تومان)
  detailPersonName?: string;
}

export interface JournalEntry {
  id?: number;
  agencyId?: string;
  voucherNumber: number;
  date: string; // تاریخ شمسی ۱۴۰۴/۰۱/۱۵
  description: string;
  status: 'approved' | 'draft';
  referenceType?: 'contract' | 'cheque' | 'expense' | 'manual';
  referenceId?: string;
  items: JournalItem[];
  totalDebit: number;
  totalCredit: number;
  createdAt: number;
}

export interface ChequeRecord {
  id?: number;
  agencyId?: string;
  chequeNumber: string;
  sayadNumber: string; // شناسه ۱۶ رقمی صیادی
  type: ChequeType; // دریافتی / پرداختی
  bankName: string;
  bankBranch?: string;
  amount: number; // به تومان
  dueDate: string; // تاریخ سررسید شمسی
  issuerName: string;
  issuerNationalCode?: string;
  recipientName: string;
  status: ChequeStatus;
  contractId?: number;
  customerId?: number;
  description?: string;
  createdAt: number;
  updatedAt?: number;
}

// اسناد و چک/سفته‌های ضمانت اجاره و تضمین تخلیه
export type GuaranteeDocType = 'cheque' | 'promissory_note'; // چک یا سفته
export type GuaranteePurpose = 'rent_payment' | 'eviction' | 'both' | 'other'; // ضمانت پرداخت اجاره بها یا تضمین تخلیه واحد
export type GuaranteeStatus = 'with_agency' | 'delivered_to_landlord' | 'returned_to_tenant' | 'executed' | 'cancelled';

export interface GuaranteeDocument {
  id?: number;
  agencyId?: string;
  contractId?: number;
  contractNumber?: string;
  documentType: GuaranteeDocType; // 'cheque' | 'promissory_note'
  purpose: GuaranteePurpose; // 'rent_payment' | 'eviction' | 'both' | 'other'
  serialNumber: string; // سریال چک یا سفته (شناسه صیادی یا شماره سفته)
  amount: number; // مبلغ به تومان
  dueDate?: string; // تاریخ سررسید یا صدور شمسی
  delivererName: string; // تحویل‌دهنده (مستأجر یا ضامن)
  delivererPhone?: string;
  receiverName: string; // تحویل‌گیرنده (موجر یا مالک)
  receiverPhone?: string;
  signers: string; // شخصی که چک یا پشت سفته را امضا نموده است (ظهرنویس / ضامن)
  status: GuaranteeStatus;
  bankName?: string;
  description?: string;
  receiptDate?: string; // تاریخ تحویل به املاک یا مالک
  createdAt: number;
  updatedAt?: number;
}

export interface ExpenseRecord {
  id?: number;
  agencyId?: string;
  title: string;
  category: 'rent_office' | 'utilities' | 'marketing' | 'salary' | 'stationery' | 'other';
  amount: number; // تومان
  date: string; // تاریخ شمسی
  paidFromAccountId: number; // حساب پرداخت‌کننده (بانک/صندوق)
  paidTo?: string;
  receiptNumber?: string;
  description?: string;
  createdAt: number;
}

// =======================
// AUTH & USER TYPES
// =======================

export type UserRole = 'developer' | 'admin' | 'user' | 'manager' | 'agent' | 'accountant' | 'read_only' | 'pending';

export interface AuthUser {
  id?: number;
  username: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  email?: string;
  phone?: string;
  securityQuestion1?: string;
  securityAnswer1Hash?: string;
  securityQuestion2?: string;
  securityAnswer2Hash?: string;
  lastLoginAt?: number;
  createdAt: number;
}

// =======================
// INVOICE & PAYMENT TYPES
// =======================

export type PaymentMethod = 'cash' | 'transfer' | 'cheque' | 'pos' | 'credit';

export interface Invoice {
  id?: number;
  invoiceNumber: string;
  contractNumber: string;
  customerId?: number;
  customerName: string;
  total: number;
  paidAmount?: number;
  issuedAt: number;
  dueDate?: string;
  status?: 'unpaid' | 'partial' | 'paid' | 'overpaid';
  agencyId?: string;
}

export interface Payment {
  id?: number;
  invoiceId: number;
  amount: number;
  paymentMethod: PaymentMethod;
  status: 'completed' | 'pending' | 'failed';
  paidAt: number;
  receiptNumber?: string;
  verificationSignature?: string;
  notes?: string;
  agencyId?: string;
}

// =======================
// RECYCLE BIN & TRASH
// =======================

export interface DeletedItemRecord {
  id?: number;
  itemType: 'contract' | 'customer' | 'property' | 'request' | 'cheque' | 'expense' | 'other';
  itemTitle: string;
  itemId?: string | number;
  deletedAt: number;
  data: any;
}

// =======================
// CORRESPONDENCE & LETTERS (مکاتبات و نامه‌نگاری رسمی)
// =======================

export type LetterCategory = 'outgoing' | 'incoming' | 'circular';
export type LetterPaperSize = 'A4' | 'A5' | 'Letter';
export type LetterStatus = 'draft' | 'signed' | 'sent' | 'archived';
export type LetterType = 
  | 'official'               // نامه اداری رسمی
  | 'absence_certificate'    // گواهی عدم حضور در دفترخانه / املاک
  | 'eviction_notice'        // اخطاریه رسمی تخلیه ملک
  | 'clearance'              // اقرارنامه و تسویه حساب
  | 'deposit_receipt'        // تأییدیه پرداخت بیعانه
  | 'inquiry'                // استعلام شهرداری / ثبت / دارایی
  | 'circular'               // بخشنامه و دستورالعمل داخلی
  | 'notice'                 // اخطار و تذکر قراردادی
  | 'custom';                // سایر نامه‌ها

export interface CorrespondenceItem {
  id?: number;
  agencyId?: string;
  letterNumber: string;        // شماره اندیکاتور / شماره نامه رسمی
  letterDate: string;          // تاریخ شمسی (مثلاً ۱۴۰۴/۰۷/۰۸)
  subject: string;             // موضوع نامه
  category: LetterCategory;    // صادره / وارده / بخشنامه
  letterType: LetterType;      // نوع نامه
  sender: string;              // فرستنده نامه
  senderPhone?: string;
  recipient: string;           // گیرنده نامه (شخص، مستأجر، موجر، اتحادیه، و ...)
  recipientPhone?: string;
  recipientEmail?: string;
  content: string;             // متن کامل نامه
  paperSize: LetterPaperSize;  // A4 یا A5
  hasLetterhead: boolean;      // آیا سربرگ رسمی با لوگو و مشخصات املاک دارد
  hasStamp: boolean;           // مهر املاک
  hasSignature: boolean;       // امضای مدیر / کارشناس
  signatureName?: string;      // نام امضاکننده
  copyTo?: string;             // رونوشت
  attachmentsSummary?: string; // پیوست‌ها (مثلاً: تصویر چک، سند مالکیت)
  scannedImageBase64?: string; // تصویر اسکن شده یا فایل نامه دریافتی
  tags: string[];              // برچسب‌های نامه
  aiExtractedText?: string;    // متن استخراج شده هوشمند (OCR)
  aiSuggestedReply?: string;   // پاسخ پیشنهادی پیش‌نویس آماده توسط هوش مصنوعی
  aiDraftReplies?: {           // ۳ پیشنهاد پاسخ پیش‌نویس هوش مصنوعی
    formal: string;            // رسمی و حقوقی
    friendly: string;          // محترمانه و دوستانه
    short: string;             // خلاصه و پیامکی
  };
  status: LetterStatus;        // وضعیت نامه
  sentVia?: string[];          // پلتفرم‌های ارسال (telegram, bale, rubika, email, sms)
  createdAt: number;
  updatedAt?: number;
}

// =======================
// SUPPORT TICKETS & BOT INQUIRIES WITH MANAGER AI REVIEW
// =======================

export type TicketStatus = 'pending_ai' | 'pending_manager' | 'approved_sent' | 'rejected' | 'closed';

export interface SupportTicket {
  id?: number;
  agencyId?: string;
  ticketNumber: string;
  senderName: string;
  senderPhone?: string;
  senderPlatform: 'web' | 'telegram' | 'bale' | 'rubika' | 'email';
  senderChatId?: string;
  subject?: string;
  message: string;
  category?: 'contract' | 'property' | 'payment' | 'general' | 'technical';
  aiAnalysis?: string;
  aiSuggestedReply?: string;
  aiDraftOptions?: {
    formal: string;
    friendly: string;
    short: string;
  };
  aiModelUsed?: string;
  managerApprovedReply?: string;
  status: TicketStatus;
  sentVia?: string;
  createdAt: number;
  resolvedAt?: number;
}




