import React, { useEffect, useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db, useLiveQuery } from '../db/db';
import toast from 'react-hot-toast';
import axios from 'axios';
import { 
  Save, 
  Plus, 
  Trash2, 
  ChevronDown, 
  ChevronUp, 
  Building2, 
  Palette, 
  CreditCard, 
  MessageSquare, 
  Send, 
  FileCheck, 
  Sparkles,
  Maximize2,
  Minimize2,
  RotateCcw,
  Bot,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Users,
  Smartphone,
  ExternalLink,
  Printer,
  MessageCircle,
  Link2,
  UserCheck,
  Database,
  HardDrive,
  Download,
  Upload,
  Cloud,
  CloudUpload,
  CloudDownload,
  Clock,
  Sliders,
  Eye,
  EyeOff,
  Type,
  Check,
  Layers,
  Infinity as InfinityIcon,
  LayoutDashboard,
  FileText,
  Landmark,
  Info,
  HelpCircle,
  BarChart3,
  Settings as SettingsIcon,
  Fingerprint,
  Grid3X3,
  Lock
} from 'lucide-react';
import type { Settings as SettingsType, AgentProfile } from '../types';
import { restoreFromTrash, permanentlyDeleteFromTrash, emptyAllTrash } from '../utils/trashService';
import { getAgencySignature, toPersianDigits, toEnglishDigits, formatTemplateMessage, setActiveCurrency } from '../utils/format';
import { SYSTEM_FONTS, PREVIEW_TEXTS, applyAppFont } from '../utils/fontManager';
import { ALL_MENU_ITEMS, DEFAULT_MENU_VISIBILITY, isMenuVisible } from '../utils/menuConfig';
import { FontManagerModal } from '../components/FontManagerModal';
import { MenuVisibilityModal } from '../components/MenuVisibilityModal';
import { DeepSeekAiAssistantModal } from '../components/DeepSeekAiAssistantModal';
import { PatternLock } from '../components/PatternLock';
import { registerBiometric, verifyBiometric } from '../utils/biometricAuth';
import { getSession } from '../services/auth';
import { applyThemeClasses } from '../utils/themeManager';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { useStaticReferenceData } from '../utils/staticCache';
import { compactPayload } from '../utils/payloadNormalizer';

function stripClientAiSecrets(s: SettingsType): SettingsType {
  const copy = { ...s };
  delete copy.geminiApiKey;
  delete copy.deepseekApiKey;
  delete copy.openaiApiKey;
  delete copy.claudeApiKey;
  delete copy.customAiToken;
  return copy;
}

const defaultSettings: SettingsType = {
  agencyName: 'مشاورین املاک من',
  slogan: 'بهترین انتخاب برای شما',
  phone1: '',
  phone2: '',
  fax: '',
  email: '',
  address: '',
  currency: 'تومان',
  commissionRate: 1,
  taxRate: 10,
  posIp: '192.168.1.100',
  posPort: '8888',
  posTerminalId: '',
  psp: 'سامان کیش',
  bankDetails: '',
  accountHolderName: '',
  accountNumber: '',
  cardNumber: '',
  shebaNumber: '',
  theme: 'blue',
  themeEffect: 'none',
  buttonStyle: 'default',
  glassIntensity: 'medium',
  font: 'vazirmatn',
  invoiceLayout: 'standard',
  paperSize: 'a4',
  darkMode: false,
  authEnabled: false,
  biometricLoginEnabled: false,
  patternLockEnabled: false,
  autoSendInvoices: false,
  autoSendChequeReminder: false,
  autoSendRentReminder: false,
  baleToken: '',
  rubikaToken: '',
  telegramToken: '',
  telegramAgencyId: '',
  instagramAgencyId: '',
  baleAgencyId: '',
  rubikaAgencyId: '',
  additionalPhones: [],
  socialLinks: [],
  invoiceMessageBuyer: '',
  invoiceMessageSeller: '',
  invoiceMessageTenant: '',
  invoiceMessageLandlord: '',
  invoiceDescription: '',
  defaultMessages: {
    welcome: 'سلام 🌹\nبه سامانه هوشمند اطلاعرسانی {نام_املاک} خوش آمدید.\n\nجهت استفاده از خدمات، دریافت صورتحسابها، فاکتورها و دسترسی به اطلاعات قراردادها در خدمت شما هستیم.',
    birthday: 'زادروزتان خجسته باد! با بهترین آرزوها، مشاور املاک شما.',
    contractExpiry: 'مشتری گرامی، موعد قرارداد شما به زودی به پایان می‌رسد. جهت تمدید با ما در تماس باشید.',
    rentPayment: 'مستأجر گرامی، یادآوری موعد پرداخت اجاره‌بها سررسید شده است.',
    chequeDue: 'مشتری گرامی، یادآوری موعد وصول چک شما فردا می‌باشد.',
    businessCard: 'مشاور املاک تخصصی شما. جهت دریافت آخرین فایل‌ها با ما در ارتباط باشید.'
  }
};

const Settings = () => {
  const [searchParams] = useSearchParams();
  const isDeveloperUser = getSession()?.role === 'developer';
  const settingsData = useLiveQuery(() => db.settings.get(1));
  const [formData, setFormData] = useState<SettingsType>(defaultSettings);
  const [initialData, setInitialData] = useState<SettingsType | null>(null);
  const { isLocked, runWithLock } = useSubmitLock();
  const staticRef = useStaticReferenceData();
  const [aiKeyStatus, setAiKeyStatus] = useState<Record<string, { configured: boolean; masked: string; source: string }>>({});
  
  // Accordion state for collapsible settings sections
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    agency: true,
    branding: false,
    pos: false,
    appearance: false,
    menus: false,
    invoiceMessages: false,
    messengers: false,
    agents: false,
    defaultTexts: false,
    backup: false,
    security: false,
  });

  // Modal dialog states
  const [isFontModalOpen, setIsFontModalOpen] = useState(false);
  const [isMenuModalOpen, setIsMenuModalOpen] = useState(false);
  const [isPatternModalOpen, setIsPatternModalOpen] = useState(false);
  const [isEnrollingBiometric, setIsEnrollingBiometric] = useState(false);
  const [isTestingBiometric, setIsTestingBiometric] = useState(false);

  // Live Database Statistics for Backup overview
  const contractsCount = useLiveQuery(() => db.contracts.count()) ?? 0;
  const customersCount = useLiveQuery(() => db.customers.count()) ?? 0;
  const propertiesCount = useLiveQuery(() => db.properties.count()) ?? 0;
  const chequesCount = useLiveQuery(() => db.cheques.count()) ?? 0;
  const expensesCount = useLiveQuery(() => db.expenses.count()) ?? 0;
  const deletedItems = useLiveQuery(() => db.deletedItems.orderBy('deletedAt').reverse().toArray()) || [];
  const backupFileRef = React.useRef<HTMLInputElement>(null);
  const [serverBackupBusy, setServerBackupBusy] = useState(false);

  const loadAiKeyStatus = async () => {
    if (!isDeveloperUser) return;
    try {
      const res = await axios.get('/api/dev/ai-keys/status');
      if (res.data?.success && res.data?.status) {
        setAiKeyStatus(res.data.status);
      }
    } catch {
      // Ignore if unauthorized or offline
    }
  };

  // Automatically activate and scroll to section based on URL tab query param
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'backup') {
      setOpenSections(prev => ({ ...prev, backup: true, agency: false }));
      setTimeout(() => {
        const el = document.getElementById('section-backup');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    } else if (tab === 'menus') {
      setOpenSections(prev => ({ ...prev, menus: true, agency: false }));
      setTimeout(() => {
        const el = document.getElementById('section-menus');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    } else if (tab === 'appearance' || tab === 'fonts') {
      setOpenSections(prev => ({ ...prev, appearance: true, agency: false }));
      setTimeout(() => {
        const el = document.getElementById('section-appearance');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    }
  }, [searchParams]);

  // وضعیت و کنترل اختصاصی ربات تلگرام، بله و روبیکا
  const [isClearingWebhook, setIsClearingWebhook] = useState(false);
  const [testPlatform, setTestPlatform] = useState<'telegram' | 'bale' | 'rubika'>('bale');
  const [testChatId, setTestChatId] = useState('');
  const [showDeepSeekKey, setShowDeepSeekKey] = useState(false);
  const [isDeepSeekAssistantOpen, setIsDeepSeekAssistantOpen] = useState(false);
  const [isTestingBot, setIsTestingBot] = useState(false);
  const [botInfo, setBotInfo] = useState<{ configured: boolean; bot?: any; webhook?: any; pollingActive?: boolean } | null>(null);
  const [baleBotInfo, setBaleBotInfo] = useState<{ configured: boolean; bot?: any; pollingActive?: boolean } | null>(null);
  const [rubikaBotInfo, setRubikaBotInfo] = useState<{ configured: boolean; bot?: any; pollingActive?: boolean } | null>(null);
  const [isCheckingBot, setIsCheckingBot] = useState(false);
  const [isCheckingBaleBot, setIsCheckingBaleBot] = useState(false);
  const [isCheckingRubikaBot, setIsCheckingRubikaBot] = useState(false);
  const [connectedUsers, setConnectedUsers] = useState<any[]>([]);

  const loadConnectedUsers = async () => {
    try {
      const res = await axios.get('/api/bot/connected-users');
      if (res.data?.users && res.data.users.length > 0) {
        setConnectedUsers(res.data.users);
        setTestChatId(prev => prev || res.data.users[0].chatId);
        setTestPlatform(prev => (prev === 'bale' || prev === 'rubika' || prev === 'telegram') ? prev : (res.data.users[0].platform || 'bale'));
      }
    } catch (e) {
      console.log('Notice: could not load connected users');
    }
  };

  const checkTelegramBotStatus = async (token?: string) => {
    const t = token || formData?.telegramToken;
    if (!t || !t.trim()) {
      setBotInfo(null);
      return;
    }
    setIsCheckingBot(true);
    try {
      const res = await axios.get(`/api/bot/status?platform=telegram&token=${encodeURIComponent(t)}`);
      setBotInfo(res.data);
      await loadConnectedUsers();
    } catch (e) {
      setBotInfo(null);
    } finally {
      setIsCheckingBot(false);
    }
  };

  const checkBaleBotStatus = async (token?: string) => {
    const t = token || formData?.baleToken;
    if (!t || !t.trim()) {
      setBaleBotInfo(null);
      return;
    }
    setIsCheckingBaleBot(true);
    try {
      const res = await axios.get(`/api/bot/status?platform=bale&token=${encodeURIComponent(t)}`);
      setBaleBotInfo(res.data);
      await loadConnectedUsers();
    } catch (e) {
      setBaleBotInfo(null);
    } finally {
      setIsCheckingBaleBot(false);
    }
  };

  const checkRubikaBotStatus = async (token?: string) => {
    const t = token || formData?.rubikaToken;
    if (!t || !t.trim()) {
      setRubikaBotInfo(null);
      return;
    }
    setIsCheckingRubikaBot(true);
    try {
      const res = await axios.get(`/api/bot/status?platform=rubika&token=${encodeURIComponent(t)}`);
      setRubikaBotInfo(res.data);
      await loadConnectedUsers();
    } catch (e) {
      setRubikaBotInfo(null);
    } finally {
      setIsCheckingRubikaBot(false);
    }
  };

  const checkBotStatus = async () => {
    await Promise.all([
      checkTelegramBotStatus(),
      checkBaleBotStatus(),
      checkRubikaBotStatus()
    ]);
  };

  const toggleSection = (key: string) => {
    setOpenSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const expandAll = () => {
    setOpenSections({
      agency: true,
      branding: true,
      pos: true,
      appearance: true,
      invoiceMessages: true,
      messengers: true,
      agents: true,
      defaultTexts: true,
    });
  };

  const collapseAll = () => {
    setOpenSections({
      agency: false,
      branding: false,
      pos: false,
      appearance: false,
      invoiceMessages: false,
      messengers: false,
      agents: false,
      defaultTexts: false,
    });
  };

  useEffect(() => {
    loadConnectedUsers();
    loadAiKeyStatus();
  }, []);

  useEffect(() => {
    if (settingsData) {
      const merged: SettingsType = stripClientAiSecrets({
        ...defaultSettings,
        ...settingsData,
        additionalPhones: settingsData.additionalPhones || [],
        defaultMessages: {
          ...defaultSettings.defaultMessages,
          ...(settingsData.defaultMessages || {})
        }
      });
      setFormData(merged);
      setInitialData(JSON.parse(JSON.stringify(merged)));

      // Sync non-AI settings with server
      axios.post('/api/bot/sync-settings', { settings: merged }).catch(() => {});
      if (merged.telegramToken) {
        checkTelegramBotStatus(merged.telegramToken);
      }
      if (merged.baleToken) {
        checkBaleBotStatus(merged.baleToken);
      }
      if (merged.rubikaToken) {
        checkRubikaBotStatus(merged.rubikaToken);
      }
    }
  }, [settingsData]);

  // پیش‌نمایش زنده تم، محیط گلس‌مورفیسم، سبک دکمه‌ها و حالت شب هنگام تغییر در تنظیمات
  useEffect(() => {
    applyThemeClasses(formData);
  }, [
    formData.theme,
    formData.themeEffect,
    formData.buttonStyle,
    formData.glassIntensity,
    formData.darkMode,
    formData.font,
    formData.fontSize
  ]);

  // بررسی دقیق اینکه آیا تغییری در فرم تنظیمات نسبت به دیتابیس رخ داده است یا خیر
  const hasChanges = useMemo(() => {
    if (!initialData || !formData) return false;
    return JSON.stringify(formData) !== JSON.stringify(initialData);
  }, [formData, initialData]);

  const handleReset = () => {
    if (initialData) {
      setFormData(JSON.parse(JSON.stringify(initialData)));
      toast.success('تغییرات لغو شد و به مقادیر قبلی بازگشت');
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, field: 'logoBase64' | 'stampBase64') => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (formData) {
          setFormData({ ...formData, [field]: reader.result as string });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // پاکسازی وبهوک قدیمی تلگرام و قطع پیام‌های ناخواسته مانند املاک فراز
  
  const handleSetWebhook = async (platform: 'telegram' | 'bale') => {
    await runWithLock('webhook', async () => {
      const token = platform === 'telegram' ? formData.telegramToken : formData.baleToken;
      const platformLabel = platform === 'telegram' ? 'تلگرام' : 'بله';
      if (!token || !token.trim()) {
        toast.error(`لطفاً ابتدا توکن ربات ${platformLabel} را وارد کنید`);
        return;
      }
      const toastId = toast.loading(`در حال تنظیم اتصال پایدار (وب‌هوک) برای ${platformLabel}...`);
      try {
        const toSave = stripClientAiSecrets(formData);
        await db.settings.put(toSave, 1);
        
        const origin = window.location.origin;
        const res = await axios.post('/api/bot/set-webhook', {
          token,
          platform,
          url: origin
        });
        if (res.data?.success === false) {
          toast.error(res.data?.details || res.data?.error || 'خطا در تنظیم وبهوک', { id: toastId });
          return;
        }
        toast.success(res.data?.message || 'اتصال پایدار با موفقیت برقرار شد!', { id: toastId, duration: 4000 });
        if (platform === 'telegram') await checkTelegramBotStatus(token);
      } catch (err: any) {
        toast.error(err?.response?.data?.details || 'خطا در ارتباط با سرور برای تنظیم وبهوک', { id: toastId });
      }
    });
  };

  const handleClearWebhook = async () => {
    await runWithLock('webhook', async () => {
      if (!formData.telegramToken || !formData.telegramToken.trim()) {
        toast.error('لطفاً ابتدا توکن ربات تلگرام را وارد کنید');
        return;
      }
      setIsClearingWebhook(true);
      const toastId = toast.loading('در حال پاکسازی وبهوک‌های قدیمی و اتصال مستقیم...');
      try {
        const toSave = stripClientAiSecrets(formData);
        await db.settings.put(toSave, 1);
        setInitialData(JSON.parse(JSON.stringify(toSave)));

        const res = await axios.post('/api/bot/clear-webhook', {
          token: formData.telegramToken,
          platform: 'telegram'
        });

        if (res.data?.success === false) {
          toast.error(res.data?.details || res.data?.error || 'خطا در پاکسازی وبهوک تلگرام', { id: toastId });
          return;
        }

        await axios.post('/api/bot/sync-settings', { settings: toSave });
        toast.success(res.data?.message || 'وبهوک قدیمی پاک شد! پیام‌های ربات اکنون با متن اختصاصی شما ارسال می‌شوند.', { id: toastId, duration: 5000 });
        await checkTelegramBotStatus(formData.telegramToken);
      } catch (err: any) {
        toast.error(err?.response?.data?.details || err?.response?.data?.error || 'خطا در ارتباط با سرور تلگرام برای پاکسازی وبهوک', { id: toastId });
      } finally {
        setIsClearingWebhook(false);
      }
    });
  };

  // ارسال آزمایشی پیام خوش‌آمدگویی تنظیم‌شده به اکانت تلگرام، بله یا روبیکا
  const handleSendTestMessage = async () => {
    await runWithLock('test-msg', async () => {
      const currentToken = testPlatform === 'telegram' ? formData.telegramToken : testPlatform === 'rubika' ? formData.rubikaToken : formData.baleToken;
      const platformLabel = testPlatform === 'telegram' ? 'تلگرام' : testPlatform === 'rubika' ? 'روبیکا' : 'بله';
      if (!currentToken || !currentToken.trim()) {
        toast.error(`لطفاً ابتدا توکن ربات ${platformLabel} را در کادر بالا وارد فرمایید.`);
        return;
      }
      const cleanChatId = toEnglishDigits(testChatId).trim();
      if (!cleanChatId) {
        toast.error(`لطفاً شناسه چت یا نام کاربری ${platformLabel} را وارد فرمایید.`);
        return;
      }

      setIsTestingBot(true);
      const toastId = toast.loading(`در حال ارسال پیام آزمایشی به ${platformLabel}...`);
      try {
        await axios.post('/api/bot/sync-settings', { settings: stripClientAiSecrets(formData) });

        const welcomeTemplate = formData.defaultMessages?.welcome || defaultSettings.defaultMessages?.welcome || '';
        const formatted = welcomeTemplate
          .replace(/{نام_املاک}/g, formData.agencyName || 'مشاور املاک')
          .replace(/{نام_مشتری}/g, 'کاربر گرامی')
          .replace(/{تلفن_املاک}/g, formData.phone1 || '')
          .replace(/{آدرس_املاک}/g, formData.address || '');

        const sig = getAgencySignature(formData);
        const finalMsg = sig ? `${formatted.trim()}\n\n${sig}` : formatted;

        const res = await axios.post('/api/send-message', {
          platform: testPlatform,
          chatId: cleanChatId,
          message: finalMsg
        });

        if (res.data?.success) {
          const destPlatform = res.data?.actualPlatform === 'bale' ? 'بله' : res.data?.actualPlatform === 'rubika' ? 'روبیکا' : 'تلگرام';
          toast.success(`پیام با موفقیت به ${destPlatform} (شناسه: ${res.data?.resolvedChatId || cleanChatId}) ارسال گردید!`, { id: toastId });
          await loadConnectedUsers();
        } else {
          toast.error(res.data?.details || res.data?.error || 'خطا در ارسال پیام. مخاطب باید ابتدا در ربات استارت زده باشد.', { id: toastId, duration: 7000 });
        }
      } catch (err: any) {
        const details = err?.response?.data?.details || err?.response?.data?.error || err.message;
        toast.error(details || 'خطا در برقراری ارتباط با سرور', { id: toastId, duration: 7000 });
      } finally {
        setIsTestingBot(false);
      }
    });
  };

  const handleRegisterBiometric = async () => {
    await runWithLock('bio-reg', async () => {
      setIsEnrollingBiometric(true);
      try {
        const res = await registerBiometric(formData?.agencyName || 'مدیر سیستم');
        if (res.success && res.credentialId) {
          setFormData(prev => ({
            ...prev,
            biometricLoginEnabled: true,
            biometricCredentialId: res.credentialId
          }));
          toast.success('اثر انگشت با موفقیت ثبت و ورود بیومتریک فعال گردید ✨');
        } else {
          toast.error(res.error || 'خطا در ثبت اثر انگشت');
        }
      } catch (e: any) {
        toast.error('خطا در ثبت اثر انگشت: ' + (e?.message || 'نامشخص'));
      } finally {
        setIsEnrollingBiometric(false);
      }
    });
  };

  const handleTestBiometric = async () => {
    await runWithLock('bio-test', async () => {
      setIsTestingBiometric(true);
      try {
        const res = await verifyBiometric(formData?.biometricCredentialId);
        if (res.success) {
          toast.success('سنسور اثر انگشت فعال و هویت تایید شد! ✅');
        } else {
          toast.error(res.error || 'اعتبارسنجی بیومتریک انجام نشد.');
        }
      } catch (e: any) {
        toast.error('خطا در تست: ' + (e?.message || 'نامشخص'));
      } finally {
        setIsTestingBiometric(false);
      }
    });
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!formData) return;

    await runWithLock('save', async () => {
      try {
        const cleanedPhones = (formData.additionalPhones || []).filter(p => Boolean(p && p.trim()));

        // Send any newly typed AI keys exclusively to the backend secure store (never save to IndexedDB)
        if (isDeveloperUser) {
          const aiKeyPayload = compactPayload({
            geminiApiKey: formData.geminiApiKey?.includes('••••') ? undefined : formData.geminiApiKey,
            deepseekApiKey: formData.deepseekApiKey?.includes('••••') ? undefined : formData.deepseekApiKey,
            openaiApiKey: formData.openaiApiKey?.includes('••••') ? undefined : formData.openaiApiKey,
            claudeApiKey: formData.claudeApiKey?.includes('••••') ? undefined : formData.claudeApiKey,
            customAiToken: formData.customAiToken?.includes('••••') ? undefined : formData.customAiToken
          });
          if (Object.keys(aiKeyPayload).length > 0) {
            await axios.post('/api/dev/ai-keys', aiKeyPayload);
            await loadAiKeyStatus();
          }
        }

        const toSave: SettingsType = stripClientAiSecrets({
          ...formData,
          additionalPhones: cleanedPhones
        });
        await db.settings.put(toSave, 1);
        setFormData(toSave);
        setInitialData(JSON.parse(JSON.stringify(toSave)));

        // همگام‌سازی تنظیمات با سرور و متصل نگه‌داشتن ربات
        try {
          await axios.post('/api/bot/sync-settings', { settings: toSave });
        } catch {
          console.log('Notice: backend sync completed');
        }

        toast.success('تنظیمات با موفقیت ذخیره شد');
        if (toSave.telegramToken) {
          checkTelegramBotStatus(toSave.telegramToken);
        }
        if (toSave.baleToken) {
          checkBaleBotStatus(toSave.baleToken);
        }
      } catch {
        toast.error('خطا در ذخیره تنظیمات');
      }
    });
  };

  if (!formData) return <div>در حال بارگذاری...</div>;

  return (
    <div className="space-y-6 animate-in fade-in pb-28">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">تنظیمات سامانه</h2>
          <p className="text-xs text-slate-500 mt-1">مدیریت اطلاعات املاک، کارتخوان، پیام‌رسان‌ها و قالب‌های چاپی</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {hasChanges && (
            <button
              type="button"
              disabled={isLocked('save')}
              onClick={() => handleSave()}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-3.5 py-2 rounded-lg flex items-center gap-1.5 font-bold shadow-sm shadow-emerald-600/30 transition-all animate-pulse"
            >
              <Save size={15} />
              <span>{isLocked('save') ? 'در حال ذخیره...' : 'ذخیره تغییرات'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={expandAll}
            className="text-xs border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-3 py-2 rounded-lg flex items-center gap-1.5 transition-colors font-medium shadow-sm"
          >
            <Maximize2 size={14} /> باز کردن همه
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="text-xs border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 px-3 py-2 rounded-lg flex items-center gap-1.5 transition-colors font-medium shadow-sm"
          >
            <Minimize2 size={14} /> بستن همه
          </button>
        </div>
      </div>

      {/* Quick Section Navigation Pills */}
      <div className="flex flex-wrap gap-1.5 p-2 bg-white rounded-xl border border-slate-200 shadow-2xs text-xs">
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, agency: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.agency ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-50 hover:bg-slate-100 text-slate-600'}`}
        >
          <Building2 size={13} /> مشخصات املاک
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, branding: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.branding ? 'bg-blue-100 text-blue-800' : 'bg-slate-50 hover:bg-slate-100 text-slate-600'}`}
        >
          <Palette size={13} /> برندینگ و لوگو
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, pos: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.pos ? 'bg-amber-100 text-amber-800' : 'bg-slate-50 hover:bg-slate-100 text-slate-600'}`}
        >
          <CreditCard size={13} /> دستگاه POS
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, appearance: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.appearance ? 'bg-purple-100 text-purple-800' : 'bg-slate-50 hover:bg-slate-100 text-slate-600'}`}
        >
          <Type size={13} /> تم و فونت‌ها
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, menus: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.menus ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}
        >
          <Sliders size={13} /> مدیریت منوها
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, messengers: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.messengers ? 'bg-cyan-100 text-cyan-800' : 'bg-slate-50 hover:bg-slate-100 text-slate-600'}`}
        >
          <Bot size={13} /> ربات‌ها و پیام‌رسان‌ها
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, agents: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.agents ? 'bg-orange-100 text-orange-800' : 'bg-slate-50 hover:bg-slate-100 text-slate-600'}`}
        >
          <UserCheck size={13} /> مباشران
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, defaultTexts: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.defaultTexts ? 'bg-slate-200 text-slate-800' : 'bg-slate-50 hover:bg-slate-100 text-slate-600'}`}
        >
          <MessageCircle size={13} /> پیام‌های خودکار
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, backup: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.backup ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700 hover:bg-blue-100'}`}
        >
          <Database size={13} /> پشتیبان‌گیری و بازیابی
        </button>
        <button
          type="button"
          onClick={() => setOpenSections(prev => ({ ...prev, security: true }))}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold transition-colors ${openSections.security ? 'bg-violet-600 text-white' : 'bg-violet-50 text-violet-700 hover:bg-violet-100'}`}
        >
          <ShieldCheck size={13} /> امنیت و کنترل ورود
        </button>
        <Link
          to="/settings/hardware"
          className="px-3 py-1.5 rounded-lg flex items-center gap-1 font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-xs transition-colors"
        >
          <CreditCard size={13} /> پیکربندی چاپگر حرارتی و پوز (POS)
        </Link>
      </div>
      
      <form onSubmit={handleSave} className="space-y-4">
        
        {/* ۱. اطلاعات مشاور املاک و حساب بانکی (کشویی) */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('agency')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                <Building2 size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">اطلاعات مشاور املاک و حساب بانکی</h3>
                <p className="text-xs text-slate-500 mt-0.5">نام املاک، شماره‌های تماس، آدرس و مشخصات کارت و شبا</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.agency ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.agency && (
            <div className="p-6 space-y-6 animate-in slide-in-from-top-2 duration-200">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">نام مشاور املاک</label>
                  <input type="text" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all" value={formData.agencyName || ""} onChange={e => setFormData({...formData, agencyName: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">شعار / زیرعنوان تبلیغاتی</label>
                  <input type="text" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all" value={formData.slogan || ""} onChange={e => setFormData({...formData, slogan: e.target.value})} />
                </div>

                {/* تلفن املاک همراه با دکمه مثبت افزودن تلفن */}
                <div className="md:col-span-2 space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">تلفن اصلی املاک</label>
                    <div className="flex gap-2 items-center">
                      <input 
                        type="tel" 
                        dir="ltr"
                        placeholder="۰۲۱..."
                        className="flex-1 border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-right font-mono" 
                        value={formData.phone1 || ""} 
                        onChange={e => setFormData({...formData, phone1: e.target.value})} 
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const current = formData.additionalPhones || [];
                          setFormData({ ...formData, additionalPhones: [...current, ''] });
                        }}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white p-3 rounded-xl flex items-center justify-center gap-1.5 font-bold text-sm shadow-sm transition-all active:scale-95 px-4 whitespace-nowrap"
                        title="افزودن شماره تلفن جدید"
                      >
                        <Plus size={18} />
                        <span>افزودن تلفن</span>
                      </button>
                    </div>
                  </div>

                  {/* تلفن‌های فرعی داینامیک */}
                  {(formData.additionalPhones && formData.additionalPhones.length > 0) && (
                    <div className="space-y-2.5 pt-3 border-t border-slate-100">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">تلفن‌های اضافی املاک</label>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {formData.additionalPhones.map((phone, idx) => (
                          <div key={idx} className="flex gap-2 items-center bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                            <input
                              type="tel"
                              dir="ltr"
                              placeholder={`تلفن اضافی ${toPersianDigits(idx + 1)}`}
                              className="flex-1 bg-white border border-slate-200 rounded-lg p-2.5 text-right font-mono text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                              value={phone}
                              onChange={(e) => {
                                const next = [...(formData.additionalPhones || [])];
                                next[idx] = e.target.value;
                                setFormData({ ...formData, additionalPhones: next });
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = (formData.additionalPhones || []).filter((_, i) => i !== idx);
                                setFormData({ ...formData, additionalPhones: next });
                              }}
                              className="p-2.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                              title="حذف این شماره"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">آدرس دفتر املاک</label>
                  <input type="text" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all" value={formData.address || ""} onChange={e => setFormData({...formData, address: e.target.value})} />
                </div>
                
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">کد اقتصادی</label>
                  <input type="text" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-mono text-right" placeholder="مثال: ۴۱۱۱۱۱۱۱۱۱۱۱" value={formData.economicCode || ""} onChange={e => setFormData({...formData, economicCode: toEnglishDigits(e.target.value).replace(/\D/g, '')})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">شناسه ملی / کد ملی</label>
                  <input type="text" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-mono text-right" placeholder="مثال: ۰۱۲۳۴۵۶۷۸۹" value={formData.nationalId || ""} onChange={e => setFormData({...formData, nationalId: toEnglishDigits(e.target.value).replace(/\D/g, '')})} />
                </div>

                {/* بخش حساب بانکی با انتخاب لیست و امکان تایپ نوشتاری آزاد */}
                <div className="md:col-span-2 mt-3 pt-5 border-t border-slate-100">
                  <h4 className="text-sm font-bold text-emerald-800 mb-4 flex items-center gap-2">
                    <CreditCard size={18} />
                    اطلاعات حساب بانکی (جهت درج خودکار در فاکتورها)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* فیلد نام بانک: انتخاب از لیست و نوشتاری */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                        <span>نام بانک</span>
                        <span className="text-[11px] font-normal text-emerald-700">امکان انتخاب از لیست یا تایپ دستی نام/شعبه</span>
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <input 
                            type="text" 
                            list="iranian-banks-list"
                            placeholder="نام بانک را انتخاب کرده یا تایپ کنید (مثلاً بانک ملت یا سپه شعبه مرکزی)..."
                            className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                            value={formData.bankDetails || ''} 
                            onChange={e => setFormData({...formData, bankDetails: e.target.value})} 
                          />
                          <datalist id="iranian-banks-list">
                            {staticRef.banks.map(bank => (
                              <option key={bank} value={bank} />
                            ))}
                          </datalist>
                        </div>
                        <select 
                          className="border border-slate-200 bg-white rounded-xl px-3 py-2.5 text-xs text-slate-700 focus:ring-2 focus:ring-emerald-500 outline-none max-w-full sm:max-w-[180px]"
                          value={staticRef.banks.includes(formData.bankDetails || '') ? formData.bankDetails : ''}
                          onChange={e => {
                            if (e.target.value) {
                              setFormData({ ...formData, bankDetails: e.target.value });
                            }
                          }}
                        >
                          <option value="">انتخاب سریع از لیست...</option>
                          {staticRef.banks.map(b => (
                            <option key={b} value={b}>{b}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">نام صاحب حساب</label>
                      <input type="text" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-sm" value={formData.accountHolderName || ''} onChange={e => setFormData({...formData, accountHolderName: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">شماره حساب</label>
                      <input type="text" dir="ltr" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 text-right font-mono focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-sm" value={formData.accountNumber || ''} onChange={e => setFormData({...formData, accountNumber: toEnglishDigits(e.target.value).replace(/\D/g, '')})} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">شماره کارت (۱۶ رقمی)</label>
                      <input type="text" dir="ltr" maxLength={19} className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 text-right font-mono focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-sm" value={formData.cardNumber || ''} onChange={e => {
                        const val = toEnglishDigits(e.target.value).replace(/\D/g, '');
                        const formatted = val.replace(/(\d{4})(?=\d)/g, '$1-');
                        setFormData({...formData, cardNumber: formatted});
                      }} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">شماره شبا (IR)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-mono text-sm">IR</span>
                        <input type="text" dir="ltr" maxLength={29} className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 pl-10 text-right font-mono focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-sm" value={formData.shebaNumber || ''} onChange={e => {
                          let val = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                          let formatted = '';
                          for(let i=0; i<val.length; i++) {
                            if(i > 0 && i % 4 === 0) formatted += '-';
                            formatted += val[i];
                          }
                          setFormData({...formData, shebaNumber: formatted});
                        }} />
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}
        </div>

        {/* ۲. برندینگ، لوگو، مهر و شبکه‌های اجتماعی (کشویی) */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('branding')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                <Sparkles size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">برندینگ، آیدی‌ها و شبکه‌های اجتماعی</h3>
                <p className="text-xs text-slate-500 mt-0.5">لوگو، مهر املاک، آیدی‌های تلگرام، روبیکا، بله، اینستاگرام و امضای پیام‌ها</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.branding ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.branding && (
            <div className="p-6 space-y-6 animate-in slide-in-from-top-2 duration-200">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">لوگوی املاک</label>
                  <input type="file" accept="image/*" onChange={e => handleImageUpload(e, 'logoBase64')} className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2 text-sm" />
                  {formData.logoBase64 && <img src={formData.logoBase64} alt="Logo" className="mt-2 h-16 object-contain rounded border border-slate-200 p-1 bg-white" />}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">مهر و امضای مشاور املاک (PNG شفاف)</label>
                  <input type="file" accept="image/png" onChange={e => handleImageUpload(e, 'stampBase64')} className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2 text-sm" />
                  {formData.stampBase64 && <img src={formData.stampBase64} alt="Stamp" className="mt-2 h-16 object-contain rounded border border-slate-200 p-1 bg-white" />}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">ایمیل دفتر املاک</label>
                  <input type="email" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-left font-mono text-sm" dir="ltr" value={formData.email || ''} onChange={e => setFormData({...formData, email: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">آیدی تلگرام املاک (جهت امضا و ارتباط)</label>
                  <input type="text" placeholder="@Amlak_Official" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-left font-mono text-sm" dir="ltr" value={formData.telegramAgencyId || ''} onChange={e => setFormData({...formData, telegramAgencyId: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">آیدی اینستاگرام املاک</label>
                  <input type="text" placeholder="@Amlak_Instagram" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-left font-mono text-sm" dir="ltr" value={formData.instagramAgencyId || ''} onChange={e => setFormData({...formData, instagramAgencyId: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">آیدی بله املاک</label>
                  <input type="text" placeholder="@Amlak_Bale" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-left font-mono text-sm" dir="ltr" value={formData.baleAgencyId || ''} onChange={e => setFormData({...formData, baleAgencyId: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">آیدی روبیکا املاک</label>
                  <input type="text" placeholder="@Amlak_Rubika" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-left font-mono text-sm" dir="ltr" value={formData.rubikaAgencyId || ''} onChange={e => setFormData({...formData, rubikaAgencyId: e.target.value})} />
                </div>
              </div>

              {/* پیش‌نمایش زنده امضای انتهای پیام‌های ارسالی */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 mb-2">
                  <FileCheck size={18} className="text-emerald-600" />
                  <h5 className="text-xs font-bold text-slate-700">پیش‌نمایش امضای خودکار در انتهای تمامی پیام‌های ارسالی:</h5>
                </div>
                <pre className="text-xs text-slate-600 font-sans whitespace-pre-wrap bg-white p-3.5 rounded-lg border border-slate-200 leading-relaxed shadow-inner" dir="rtl">
                  {getAgencySignature(formData) || 'اطلاعات املاک جهت درج امضا وارد نشده است.'}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* ۳. تنظیمات مالی، نرخ‌ها و دستگاه POS (کشویی) */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('pos')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                <CreditCard size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">تنظیمات مالی و دستگاه کارتخوان (POS)</h3>
                <p className="text-xs text-slate-500 mt-0.5">واحد پول، مالیات ارزش افزوده، اتصال شبکه کارتخوان و PSP</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.pos ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.pos && (
            <div className="p-6 space-y-5 animate-in slide-in-from-top-2 duration-200">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">واحد پول سامانه</label>
                  <select 
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-amber-500 outline-none transition-all text-sm font-bold text-amber-900" 
                    value={formData.currency || 'تومان'} 
                    onChange={e => {
                      const newCurr = e.target.value;
                      setFormData({...formData, currency: newCurr as any});
                      setActiveCurrency(newCurr);
                      toast.success(`واحد پولی سامانه به «${newCurr}» تغییر یافت و مبالغ در تمام منوها و بخش‌ها به‌روزرسانی شدند.`);
                    }}
                  >
                    <option value="تومان">تومان</option>
                    <option value="ریال">ریال</option>
                    <option value="میلیون تومان">میلیون تومان</option>
                  </select>
                  <span className="text-[10px] text-slate-400 mt-1 block">تغییر زنده مبالغ در تمامی منوها و صفحات</span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">درصد کمیسیون پیش‌فرض (%)</label>
                  <input type="number" step="0.1" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-amber-500 outline-none transition-all font-mono text-sm" value={formData.commissionRate || 1} onChange={e => setFormData({...formData, commissionRate: Number(e.target.value)})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">درصد مالیات ارزش افزوده (%)</label>
                  <input type="number" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-amber-500 outline-none transition-all font-mono text-sm" value={formData.taxRate || 0} onChange={e => setFormData({...formData, taxRate: Number(e.target.value)})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">آی‌پی کارتخوان (POS IP)</label>
                  <input type="text" dir="ltr" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 text-right focus:ring-2 focus:ring-amber-500 outline-none transition-all font-mono text-sm" value={formData.posIp || ""} onChange={e => setFormData({...formData, posIp: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">پورت کارتخوان (POS Port)</label>
                  <input type="text" dir="ltr" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 text-right focus:ring-2 focus:ring-amber-500 outline-none transition-all font-mono text-sm" value={formData.posPort || ""} onChange={e => setFormData({...formData, posPort: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">شرکت ارائه‌دهنده پرداخت (PSP)</label>
                  <select className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-amber-500 outline-none transition-all text-sm" value={formData.psp || 'سامان کیش'} onChange={e => setFormData({...formData, psp: e.target.value})}>
                    <option value="سامان کیش">سامان کیش (SEP)</option>
                    <option value="به‌پرداخت ملت">به‌پرداخت ملت</option>
                    <option value="پاسارگاد">پرداخت الکترونیک پاسارگاد</option>
                    <option value="آپ">آسان پرداخت (آپ)</option>
                    <option value="ایران کیش">ایران کیش</option>
                    <option value="سداد">پرداخت الکترونیک سداد</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ۴. ظاهر، تم و فونت‌های نرم‌افزار (کشویی) */}
        <div id="section-appearance" className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('appearance')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
                <Type size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">تنظیمات ظاهر، تم و فونت‌های نرم‌افزار</h3>
                <p className="text-xs text-slate-500 mt-0.5">انتخاب از بین ۱۴ فونت استاندارد فارسی، آپلود فونت دلخواه، اندازه قلم، حالت شب و رنگ‌بندی</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.appearance ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.appearance && (
            <div className="p-6 space-y-6 animate-in slide-in-from-top-2 duration-200">
              {/* انتخاب سریع محیط و سبک ظاهری (پریست‌های یک‌کلیکی) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-800">انتخاب سریع سبک محیط و دکمه‌ها</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      می‌توانید محیط شیشه‌ای گلس‌مورفیسم (Glassmorphism) را با یک کلیک روی کل برنامه، کارت‌ها و دکمه‌ها فعال کنید
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, theme: 'blue', themeEffect: 'none', buttonStyle: 'default', darkMode: false })}
                    className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                      formData.themeEffect !== 'glass' && formData.themeEffect !== 'gradient' && !formData.darkMode
                        ? 'border-blue-600 bg-white ring-2 ring-blue-500/20 shadow-xs'
                        : 'border-slate-200 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-800">کلاسیک استاندارد</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">نمای اداری شفاف و ساده</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({
                      ...formData,
                      theme: formData.theme === 'glass' ? 'blue' : (formData.theme || 'blue'),
                      themeEffect: 'glass',
                      buttonStyle: 'glass',
                      glassIntensity: formData.glassIntensity || 'medium',
                      darkMode: false
                    })}
                    className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                      (formData.themeEffect === 'glass' || formData.theme === 'glass') && !formData.darkMode
                        ? 'border-sky-500 bg-white/70 backdrop-blur-md ring-2 ring-sky-400/30 shadow-sm'
                        : 'border-slate-200 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-sky-900">گلس‌مورفیسم روشن (Glass)</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">کارت‌ها و دکمه‌های شیشه‌ای مات</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({
                      ...formData,
                      theme: formData.theme === 'glass' ? 'blue' : (formData.theme || 'blue'),
                      themeEffect: 'glass',
                      buttonStyle: 'glass',
                      glassIntensity: formData.glassIntensity || 'medium',
                      darkMode: true
                    })}
                    className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                      (formData.themeEffect === 'glass' || formData.theme === 'glass') && formData.darkMode
                        ? 'border-indigo-400 bg-slate-900/80 text-white ring-2 ring-indigo-400/30 shadow-sm'
                        : 'border-slate-200 bg-slate-900 text-slate-100 hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-xs font-bold">گلس‌مورفیسم شب (Dark Glass)</div>
                    <div className="text-[11px] text-slate-300 mt-0.5">شیشه‌ای تیره با عمق بالا</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, themeEffect: 'gradient', buttonStyle: 'soft', darkMode: false })}
                    className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                      formData.themeEffect === 'gradient'
                        ? 'border-purple-600 bg-white ring-2 ring-purple-500/20 shadow-xs'
                        : 'border-slate-200 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-800">محیط گرادیانت مدرن</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">پس‌زمینه لطیف با دکمه‌های نرم</div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">تم رنگی نرم‌افزار</label>
                  <select
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm"
                    value={formData.theme || 'blue'}
                    onChange={e => {
                      const val = e.target.value;
                      if (val === 'glass') {
                        setFormData({ ...formData, theme: 'glass', themeEffect: 'glass', buttonStyle: 'glass' });
                      } else {
                        setFormData({ ...formData, theme: val });
                      }
                    }}
                  >
                    <option value="blue">آبی کلاسیک</option>
                    <option value="emerald">سبز زمردی</option>
                    <option value="purple">بنفش رویایی</option>
                    <option value="amber">کهربایی</option>
                    <option value="glass">گلس‌مورفیسم (شیشه‌ای مات)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">محیط و افکت تم</label>
                  <select
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm"
                    value={formData.themeEffect || 'none'}
                    onChange={e => {
                      const nextEffect = e.target.value as 'none' | 'glass' | 'gradient';
                      setFormData({
                        ...formData,
                        themeEffect: nextEffect,
                        buttonStyle: nextEffect === 'glass' ? 'glass' : (formData.buttonStyle === 'glass' && nextEffect === 'none' ? 'default' : formData.buttonStyle)
                      });
                    }}
                  >
                    <option value="none">کلاسیک (بدون افکت)</option>
                    <option value="glass">شیشه‌ای (Glassmorphism)</option>
                    <option value="gradient">گرادیانت</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">سبک دکمه‌های برنامه</label>
                  <select
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm"
                    value={formData.buttonStyle || (formData.themeEffect === 'glass' || formData.theme === 'glass' ? 'glass' : 'default')}
                    onChange={e => setFormData({ ...formData, buttonStyle: e.target.value as any })}
                  >
                    <option value="default">استاندارد</option>
                    <option value="glass">دکمه‌های شیشه‌ای گلس‌مورفیسم (Glossy)</option>
                    <option value="soft">نرم و مدرن (Soft UI)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">شدت شفافیت و ماتی شیشه</label>
                  <select
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm"
                    value={formData.glassIntensity || 'medium'}
                    onChange={e => setFormData({ ...formData, glassIntensity: e.target.value as any })}
                  >
                    <option value="subtle">ملایم (خوانایی حداکثری)</option>
                    <option value="medium">متعادل (پیش‌فرض گلس‌مورفیسم)</option>
                    <option value="strong">شفاف و مات عمیق (Blur بالا)</option>
                  </select>
                </div>

                {/* Requirement 6: جلوه انتقال بین صفحات */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">جلوه انیمیشن انتقال بین صفحات</label>
                  <select 
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm font-semibold text-purple-900" 
                    value={formData.pageTransitionEffect || 'fade'} 
                    onChange={e => setFormData({...formData, pageTransitionEffect: e.target.value as any})}
                  >
                    <option value="fade">محو و پدیدار شدن نرم (Fade)</option>
                    <option value="slide">لغزش از راست به چپ (Slide Right)</option>
                    <option value="slide-up">لغزش از پایین به بالا (Slide Up)</option>
                    <option value="zoom">بزرگ‌نمایی نرم (Zoom In)</option>
                    <option value="flip">چرخش سه‌بعدی کارت (3D Flip)</option>
                    <option value="blur">شفاف‌سازی تدریجی (Blur In)</option>
                    <option value="none">بدون افکت (تغییر آنی)</option>
                  </select>
                </div>

                {/* Requirement 2: قابلیت نمایش و عدم نمایش منوی بالایی */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    منوی بالایی (Top Header - ساعت، تاریخ و لوگو)
                  </label>
                  <select 
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm font-semibold" 
                    value={formData.showTopHeader !== false ? 'true' : 'false'} 
                    onChange={e => setFormData({...formData, showTopHeader: e.target.value === 'true'})}
                  >
                    <option value="true">نمایش منوی بالایی (پیش‌فرض پیشنهادی)</option>
                    <option value="false">عدم نمایش منوی بالایی (پنهان‌سازی هدر جهت فضای بیشتر)</option>
                  </select>
                </div>

                {/* Requirement: امکان تغییر منو پایین به منوی کشویی چپ و یا منوی کشویی راست و یا منوی بالا */}
                <div className="md:col-span-2 bg-gradient-to-r from-purple-50 via-indigo-50 to-slate-50 border-2 border-indigo-200 rounded-2xl p-4 sm:p-5 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                    <div>
                      <h4 className="font-extrabold text-sm sm:text-base text-indigo-950 flex items-center gap-2">
                        <Sliders className="text-indigo-600" size={18} />
                        <span>نحوه و موقعیت منوی ناوبری (منوی پایین / کشویی چپ / کشویی راست / منوی بالا)</span>
                      </h4>
                      <p className="text-xs text-indigo-900/80 mt-1">
                        امکان تغییر منوی پایین به منوی کشویی از چپ، کشویی از راست، یا منوی افقی بالای صفحه
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                    {/* گزینه ۱: منوی پایین */}
                    <div 
                      onClick={() => setFormData({
                        ...formData, 
                        navLayout: 'bottom',
                        showBottomNav: true,
                        mobileNavPosition: 'bottom'
                      })}
                      className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                        (formData.navLayout === 'bottom' || (!formData.navLayout && formData.mobileNavPosition === 'bottom' && formData.menuPosition !== 'left'))
                          ? 'border-indigo-600 bg-white shadow-md ring-2 ring-indigo-400/20'
                          : 'border-slate-200 bg-white/70 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                          📱 منوی پایین
                        </span>
                        {(formData.navLayout === 'bottom' || (!formData.navLayout && formData.mobileNavPosition === 'bottom' && formData.menuPosition !== 'left')) && (
                          <CheckCircle2 size={16} className="text-indigo-600" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        نوار ناوبری پایین صفحه با دسترسی سریع و تک‌لمسی به منوهای اصلی
                      </p>
                    </div>

                    {/* گزینه ۲: منوی کشویی چپ */}
                    <div 
                      onClick={() => setFormData({
                        ...formData, 
                        navLayout: 'drawer_left',
                        menuPosition: 'left',
                        showBottomNav: false
                      })}
                      className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                        formData.navLayout === 'drawer_left' || formData.menuPosition === 'left'
                          ? 'border-indigo-600 bg-white shadow-md ring-2 ring-indigo-400/20'
                          : 'border-slate-200 bg-white/70 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                          👈 منوی کشویی چپ
                        </span>
                        {(formData.navLayout === 'drawer_left' || formData.menuPosition === 'left') && (
                          <CheckCircle2 size={16} className="text-indigo-600" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        منوی کشویی (Drawer) بازشونده از سمت چپ با انیمیشن روان و دکمه باز و بسته
                      </p>
                    </div>

                    {/* گزینه ۳: منوی کشویی راست */}
                    <div 
                      onClick={() => setFormData({
                        ...formData, 
                        navLayout: 'drawer_right',
                        menuPosition: 'right',
                        showBottomNav: false
                      })}
                      className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                        formData.navLayout === 'drawer_right'
                          ? 'border-indigo-600 bg-white shadow-md ring-2 ring-indigo-400/20'
                          : 'border-slate-200 bg-white/70 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                          👉 منوی کشویی راست
                        </span>
                        {formData.navLayout === 'drawer_right' && (
                          <CheckCircle2 size={16} className="text-indigo-600" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        منوی کشویی (Drawer) بازشونده از سمت راست هماهنگ با چیدمان فارسی
                      </p>
                    </div>

                    {/* گزینه ۴: منوی بالا */}
                    <div 
                      onClick={() => setFormData({
                        ...formData, 
                        navLayout: 'top',
                        mobileNavPosition: 'top',
                        showBottomNav: false
                      })}
                      className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                        formData.navLayout === 'top' || formData.mobileNavPosition === 'top'
                          ? 'border-indigo-600 bg-white shadow-md ring-2 ring-indigo-400/20'
                          : 'border-slate-200 bg-white/70 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                          🔝 منوی بالا
                        </span>
                        {(formData.navLayout === 'top' || formData.mobileNavPosition === 'top') && (
                          <CheckCircle2 size={16} className="text-indigo-600" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        نوار ناوبری افقی بالای صفحه مستقر در زیر سربرگ با دسترسی مستقیم
                      </p>
                    </div>
                  </div>

                  {/* Dropdown selector for explicit form submission */}
                  <div className="mt-3.5 pt-3 border-t border-indigo-200/60 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        انتخاب حالت منو از لیست کشویی:
                      </label>
                      <select
                        className="w-full border border-indigo-300 bg-white rounded-xl p-2.5 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                        value={formData.navLayout || (formData.menuPosition === 'left' ? 'drawer_left' : formData.mobileNavPosition === 'top' ? 'top' : 'bottom')}
                        onChange={e => {
                          const val = e.target.value as any;
                          setFormData({
                            ...formData,
                            navLayout: val,
                            menuPosition: val === 'drawer_left' ? 'left' : 'right',
                            mobileNavPosition: val === 'top' ? 'top' : 'bottom',
                            showBottomNav: val === 'bottom'
                          });
                        }}
                      >
                        <option value="bottom">منوی پایین (Bottom Navigation / نوار پایین صفحه)</option>
                        <option value="drawer_left">منوی کشویی چپ (Drawer اسلاید از سمت چپ)</option>
                        <option value="drawer_right">منوی کشویی راست (Drawer اسلاید از سمت راست)</option>
                        <option value="top">منوی بالا (نوار ناوبری افقی بالای صفحه زیر سربرگ)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        نمایش نوار پایین در موبایل:
                      </label>
                      <select 
                        className="w-full border border-indigo-300 bg-white rounded-xl p-2.5 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500" 
                        value={formData.showBottomNav !== false ? 'true' : 'false'} 
                        onChange={e => setFormData({...formData, showBottomNav: e.target.value === 'true'})}
                      >
                        <option value="true">فعال (نمایش نوار پایین صفحه)</option>
                        <option value="false">غیرفعال (مخفی‌سازی نوار پایین و استفاده از منوی کشویی/بالا)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Requirement 1: افکت برگ ریزان فقط 10 ثانیه باشد و این افکت قابلیت خاموش شدن هم داشته باشد */}
                <div className="md:col-span-2 bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="font-bold text-xs sm:text-sm text-amber-950 flex items-center gap-2">
                        <span>🍂 تنظیمات افکت برگ‌ریزان و تم‌های فصلی</span>
                        <span className="text-[10px] bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full font-bold">
                          مدت زمان اجرا: دقیقا ۱۰ ثانیه
                        </span>
                      </h4>
                      <p className="text-[11px] text-amber-900/80 mt-0.5">
                        افکت برگ‌ریزان فقط ۱۰ ثانیه اجرا شده و به صورت خودکار پایان می‌یابد. همچنین دکمه خاموش کردن فوری روی صفحه در دسترس است.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          localStorage.removeItem('seasonal_effect_disabled');
                          setFormData({ ...formData, seasonalEffectEnabled: true });
                          toast.success('افکت برگ‌ریزان به مدت ۱۰ ثانیه اجرا شد 🍂');
                        }}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                      >
                        <span>اجرای مجدد افکت (۱۰ ثانیه)</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">وضعیت افکت برگ‌ریزان:</label>
                      <select
                        className="w-full border border-amber-300 bg-white rounded-xl p-2 text-xs font-bold text-slate-800 outline-none"
                        value={formData.seasonalEffectEnabled !== false ? 'true' : 'false'}
                        onChange={(e) => {
                          const isEn = e.target.value === 'true';
                          setFormData({ ...formData, seasonalEffectEnabled: isEn });
                          if (!isEn) localStorage.setItem('seasonal_effect_disabled', 'true');
                          else localStorage.removeItem('seasonal_effect_disabled');
                        }}
                      >
                        <option value="true">روشن (اجرای خودکار ۱۰ ثانیه‌ای با امکان خاموش کردن)</option>
                        <option value="false">خاموش کامل (غیرفعال‌سازی دائمی برگ‌ریزان)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">نوع فصل و تم جلوه:</label>
                      <select 
                        className="w-full border border-amber-300 bg-white rounded-xl p-2 text-xs font-bold text-slate-800 outline-none" 
                        value={formData.seasonTheme || 'auto'} 
                        onChange={e => setFormData({...formData, seasonTheme: e.target.value as any})}
                      >
                        <option value="auto">خودکار هوشمند (بر اساس ماه جاری تقویم شمسی)</option>
                        <option value="autumn">فصل پاییز (افکت برگ‌های پاییزی و برگریزان 🍂)</option>
                        <option value="spring">فصل بهار (شکوفه‌های لطیف بهاری 🌸)</option>
                        <option value="winter">فصل زمستان (بارش ملایم دانه‌های برف ❄️)</option>
                        <option value="summer">فصل تابستان (درخشش آفتابی ✨)</option>
                        <option value="none">غیرفعال‌سازی افکت‌های فصلی</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* فونت‌های گسترده سامانه */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">فونت سامانه ({SYSTEM_FONTS.length + (formData.customFonts?.length || 0)} قلم)</label>
                    <button
                      type="button"
                      onClick={() => setIsFontModalOpen(true)}
                      className="text-[11px] text-purple-700 hover:text-purple-900 font-bold flex items-center gap-0.5"
                    >
                      <Plus size={11} />
                      افزودن فونت
                    </button>
                  </div>
                  <select 
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm font-semibold" 
                    value={formData.font || 'vazirmatn'} 
                    onChange={e => {
                      const newFont = e.target.value;
                      setFormData({...formData, font: newFont});
                      applyAppFont(newFont, formData.customFonts || [], formData.fontSize || 'normal');
                    }}
                  >
                    <optgroup label="فونت‌های استاندارد و تجاری">
                      <option value="vazirmatn">وزیرمتن (Vazirmatn) - پیش‌فرض</option>
                      <option value="iransans">ایران سنس (IRANSans)</option>
                      <option value="yekanbakh">یکان بخ (Yekan Bakh)</option>
                      <option value="byekan">بی یکان (B Yekan)</option>
                    </optgroup>
                    <optgroup label="فونت‌های مدرن و خوانا">
                      <option value="shabnam">شبنم (Shabnam)</option>
                      <option value="samim">صمیم (Samim)</option>
                      <option value="tanha">تنها (Tanha)</option>
                      <option value="btraffic">بی ترافیک (B Traffic)</option>
                    </optgroup>
                    <optgroup label="فونت‌های رسمی، حقوقی و اداری">
                      <option value="sahel">ساحل (Sahel) - متون حقوقی و رسمی</option>
                      <option value="bnazanin">بی نازنین (B Nazanin) - اداری</option>
                      <option value="parastoo">پرستو (Parastoo) - کلاسیک</option>
                    </optgroup>
                    <optgroup label="فونت‌های تیتری و نمایش دقیق اعداد">
                      <option value="vazircode">وزیر کد (Vazir Code) - تراز ارقام و اعداد</option>
                      <option value="lalezar">لاله‌زار (Lalezar) - درشت و تیتری</option>
                      <option value="btitr">بی تیتر (B Titr) - سربرگ و عنوان</option>
                    </optgroup>
                    {formData.customFonts && formData.customFonts.length > 0 && (
                      <optgroup label="فونت‌های سفارشی نصب‌شده توسط شما">
                        {formData.customFonts.map(cf => (
                          <option key={cf.id} value={cf.id}>
                            ★ {cf.name} (شخصی)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                {/* مقیاس اندازه قلم */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">اندازه قلم نرم‌افزار</label>
                  <select 
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm" 
                    value={formData.fontSize || 'normal'} 
                    onChange={e => {
                      const newSize = e.target.value as any;
                      setFormData({...formData, fontSize: newSize});
                      applyAppFont(formData.font || 'vazirmatn', formData.customFonts || [], newSize);
                    }}
                  >
                    <option value="small">ریز (صرفه‌جویی در فضا - ۱۳ پیکسل)</option>
                    <option value="normal">استاندارد (پیش‌فرض پیشنهادی - ۱۴ پیکسل)</option>
                    <option value="large">درشت (خوانایی حداکثری - ۱۶ پیکسل)</option>
                  </select>
                </div>
              </div>

              {/* دکمه اختصاصی افزودن انواع فونت و پیش‌نمایش زنده */}
              <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-purple-600 text-white rounded-xl shadow-xs">
                    <Type size={20} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-purple-950 flex items-center gap-2">
                      مرکز تخصصی مدیریت و نصب انواع فونت‌ها
                      <span className="text-[10px] bg-purple-200 text-purple-900 px-2 py-0.5 rounded-full font-bold">
                        پشتیبانی از woff, woff2, ttf, otf
                      </span>
                    </h4>
                    <p className="text-xs text-purple-800/80 mt-0.5">
                      شما می‌توانید فونت‌های برند آژانس املاک خود را از کامپیوتر آپلود کنید یا آدرس وب‌فونت وارد نمایید تا فوراً روی کل سامانه اعمال شود.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsFontModalOpen(true)}
                  className="px-4 py-2.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <Sparkles size={15} />
                  <span>آپلود و مدیریت پیشرفته فونت‌ها</span>
                </button>
              </div>

              {/* پیش‌نمایش زنده تایپ و ارقام با فونت انتخابی */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="font-bold flex items-center gap-1.5 text-slate-800">
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    نمونه متن با فونت انتخابی فعلی:
                  </span>
                  <span className="font-mono text-[11px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                    کد قلم: {formData.font || 'vazirmatn'}
                  </span>
                </div>
                <div className="p-3 bg-white border border-slate-200 rounded-xl text-slate-800 text-sm leading-relaxed shadow-inner">
                  {PREVIEW_TEXTS.sample1}
                  <div className="mt-1.5 font-bold text-emerald-700">
                    {PREVIEW_TEXTS.sample2}
                  </div>
                </div>
              </div>

              {/* کلید حالت تاریک */}
              <div className="pt-2 flex items-center gap-3">
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={Boolean(formData.darkMode)} onChange={e => setFormData({...formData, darkMode: e.target.checked})} />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
                  <span className="mr-3 text-sm font-bold text-slate-700">فعال‌سازی حالت تاریک (Dark Mode)</span>
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">ساختار فاکتور (چیدمان)</label>
                  <select className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm" value={formData.invoiceLayout || 'standard'} onChange={e => setFormData({...formData, invoiceLayout: e.target.value as any})}>
                    <option value="standard">استاندارد (لوگو بالا سمت راست، اطلاعات وسط)</option>
                    <option value="modern">مدرن (سربرگ رنگی، مهر پایین وسط)</option>
                    <option value="compact">فشرده (صرفه‌جویی در کاغذ)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">سایز چاپ (ابعاد کاغذ)</label>
                  <select className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-purple-500 outline-none transition-all text-sm" value={formData.paperSize || 'a4'} onChange={e => setFormData({...formData, paperSize: e.target.value as any})}>
                    <option value="a4">A4 (استاندارد)</option>
                    <option value="a5">A5 (کوچک)</option>
                    <option value="80mm">رسید ۸۰ میلیمتری (چاپگر حرارتی)</option>
                    <option value="57mm">رسید ۵۷ میلیمتری (کارتخوان)</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* تنظیمات چاپ فاکتور */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('printOptions')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                <Printer size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">تنظیمات اطلاعات روی فاکتور</h3>
                <p className="text-xs text-slate-500 mt-0.5">انتخاب مواردی که تمایل دارید هنگام چاپ فاکتور نمایش داده شوند</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.printOptions ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>
          
          {openSections.printOptions && (
            <div className="p-6 animate-in fade-in slide-in-from-top-4 bg-white">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { id: 'showLogo', label: 'نمایش لوگو / مهر' },
                  { id: 'showAddress', label: 'نمایش آدرس املاک' },
                  { id: 'showPhones', label: 'نمایش شماره‌های تماس املاک' },
                  { id: 'showBank', label: 'نمایش اطلاعات حساب بانکی' },
                  { id: 'showNationalId', label: 'نمایش شناسه ملی / کد ملی' },
                  { id: 'showEconomicCode', label: 'نمایش کد اقتصادی' }
                ].map((item) => (
                  <label key={item.id} className="flex items-center gap-3 p-4 border border-slate-100 rounded-xl cursor-pointer hover:bg-slate-50 transition-colors">
                    <div className="relative flex items-center">
                      <input 
                        type="checkbox" 
                        className="peer sr-only"
                        checked={formData.printOptions?.[item.id as keyof typeof formData.printOptions] !== false}
                        onChange={(e) => {
                          setFormData({
                            ...formData, 
                            printOptions: {
                              ...formData.printOptions,
                              [item.id]: e.target.checked
                            }
                          });
                        }}
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600 shadow-inner"></div>
                    </div>
                    <span className="text-sm font-semibold text-slate-700 select-none">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* مدیریت و پنهان‌سازی منوها (کشویی) */}
        <div id="section-menus" className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('menus')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                <Sliders size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">مدیریت، چیدمان و پنهان/نمایش منوهای سامانه</h3>
                <p className="text-xs text-slate-500 mt-0.5">امکان پنهان‌کردن منوهای کم‌کاربرد یا نمایش مجدد آن‌ها در نوار کناری و ناوبری موبایل</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.menus ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.menus && (
            <div className="p-6 space-y-5 animate-in slide-in-from-top-2 duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-indigo-50/70 border border-indigo-200 p-4 rounded-2xl">
                <div>
                  <h4 className="font-bold text-sm text-indigo-950 flex items-center gap-2">
                    <Sliders size={17} className="text-indigo-700" />
                    شخصی‌سازی سریع نوار ابزار و ناوبری
                  </h4>
                  <p className="text-xs text-indigo-900/80 mt-1">
                    شما می‌توانید هر منویی را که مایل بودید فعال یا پنهان کنید. منوی «تنظیمات» به دلیل جلوگیری از خروج از دسترسی، همیشه فعال می‌ماند.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const allVisible: Record<string, boolean> = {};
                      ALL_MENU_ITEMS.forEach(m => allVisible[m.id] = true);
                      setFormData({ ...formData, menuVisibility: allVisible });
                      toast.success('تمامی منوها جهت نمایش فعال شدند');
                    }}
                    className="px-3 py-1.5 bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-800 rounded-xl text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5"
                  >
                    <Eye size={13} className="text-emerald-600" />
                    نمایش همه منوها
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFormData({ ...formData, menuVisibility: DEFAULT_MENU_VISIBILITY });
                      toast.success('چیدمان منوها به حالت استاندارد بازنشانی شد');
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5"
                  >
                    <RotateCcw size={13} />
                    حالت پیش‌فرض
                  </button>
                </div>
              </div>

              {/* لیست منوها و کلیدهای پنهان/نمایش */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {ALL_MENU_ITEMS.map((item) => {
                  const isVisible = item.id === 'settings' 
                    ? true 
                    : (formData.menuVisibility?.[item.id] !== undefined ? formData.menuVisibility[item.id] : item.defaultVisible);

                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                        isVisible
                          ? 'bg-slate-50 border-slate-200 hover:border-indigo-300'
                          : 'bg-slate-100/60 border-dashed border-slate-300 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs">
                          {item.id === 'dashboard' && <LayoutDashboard size={18} className="text-emerald-600" />}
                          {item.id === 'properties' && <Building2 size={18} className="text-sky-600" />}
                          {item.id === 'contracts' && <FileText size={18} className="text-blue-600" />}
                          {item.id === 'agents' && <UserCheck size={18} className="text-amber-600" />}
                          {item.id === 'customers' && <Users size={18} className="text-indigo-600" />}
                          {item.id === 'accounting' && <Landmark size={18} className="text-emerald-600" />}
                          {item.id === 'smartMatching' && <Sparkles size={18} className="text-purple-600" />}
                          {item.id === 'reports' && <BarChart3 size={18} className="text-rose-500" />}
                          {item.id === 'backup' && <Database size={18} className="text-blue-500" />}
                          {item.id === 'about' && <Info size={18} className="text-teal-600" />}
                          {item.id === 'settings' && <SettingsIcon size={18} className="text-slate-600" />}
                          {item.id === 'help' && <HelpCircle size={18} className="text-rose-500" />}
                        </div>
                        <div className="truncate">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs sm:text-sm text-slate-800">{item.label}</span>
                            {item.id === 'settings' && (
                              <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-bold">
                                محافظت‌شده
                              </span>
                            )}
                            {item.id === 'backup' && (
                              <span className="text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-bold">
                                در تنظیمات
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.description}</p>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {item.canHide ? (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = {
                                ...(formData.menuVisibility || DEFAULT_MENU_VISIBILITY),
                                [item.id]: !isVisible
                              };
                              setFormData({ ...formData, menuVisibility: updated });
                            }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                              isVisible
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                            }`}
                          >
                            {isVisible ? (
                              <>
                                <Eye size={13} className="text-emerald-700" />
                                <span>نمایش</span>
                              </>
                            ) : (
                              <>
                                <EyeOff size={13} className="text-slate-500" />
                                <span>پنهان</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-bold px-2 py-1 bg-slate-200 rounded-lg">
                            همیشه روشن
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ۵. پیام‌های اختصاصی فاکتور (کشویی) */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('invoiceMessages')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center font-bold">
                <FileCheck size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">پیام‌های اختصاصی فاکتور</h3>
                <p className="text-xs text-slate-500 mt-0.5">توضیحات و پیام‌های درج شونده در فاکتور برای خریدار، فروشنده، موجر و مستأجر</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.invoiceMessages ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.invoiceMessages && (
            <div className="p-6 space-y-4 animate-in slide-in-from-top-2 duration-200">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">پیام اختصاصی برای خریدار</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-orange-500 outline-none" rows={2} value={formData.invoiceMessageBuyer || ''} onChange={e => setFormData({...formData, invoiceMessageBuyer: e.target.value})} placeholder="تبریک بابت خرید ملک و آرزوی برکت..."></textarea>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">پیام اختصاصی برای فروشنده</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-orange-500 outline-none" rows={2} value={formData.invoiceMessageSeller || ''} onChange={e => setFormData({...formData, invoiceMessageSeller: e.target.value})} placeholder="با سپاس از حسن اعتماد شما در واگذاری ملک..."></textarea>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">پیام اختصاصی برای مستأجر</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-orange-500 outline-none" rows={2} value={formData.invoiceMessageTenant || ''} onChange={e => setFormData({...formData, invoiceMessageTenant: e.target.value})} placeholder="آرزوی روزهای خوش و پربرکت در اقامتگاه جدید..."></textarea>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">پیام اختصاصی برای موجر</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-orange-500 outline-none" rows={2} value={formData.invoiceMessageLandlord || ''} onChange={e => setFormData({...formData, invoiceMessageLandlord: e.target.value})} placeholder="با تشکر از همکاری شایسته در تنظیم قرارداد اجاره..."></textarea>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">توضیحات و شرایط کلی فاکتور</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-orange-500 outline-none" rows={3} value={formData.invoiceDescription || ''} onChange={e => setFormData({...formData, invoiceDescription: e.target.value})} placeholder="متن شرایط، توضیحات حقوقی، یا هر متنی که می‌خواهید زیر تمام فاکتورها چاپ شود..."></textarea>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ۶. پیام‌رسان‌ها و ارسال خودکار (کشویی) */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('messengers')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center font-bold">
                <Send size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">پیام‌رسان‌ها و اتوماسیون هوشمند</h3>
                <p className="text-xs text-slate-500 mt-0.5">توکن ربات‌های تلگرام، بله، روبیکا و ارسال خودکار فاکتور و یادآوری چک</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.messengers ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.messengers && (
            <div className="p-6 space-y-6 animate-in slide-in-from-top-2 duration-200">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">توکن ربات تلگرام (Telegram Bot API)</label>
                  <input type="password" placeholder="123456:ABC-DEF1234ghIkl" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500 outline-none transition-all text-left font-mono text-xs" dir="ltr" value={formData.telegramToken || ''} onChange={e => setFormData({...formData, telegramToken: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">توکن ربات بله (Bale Bot API)</label>
                  <input type="password" placeholder="123456:ABC-DEF1234ghIkl" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500 outline-none transition-all text-left font-mono text-xs" dir="ltr" value={formData.baleToken || ''} onChange={e => setFormData({...formData, baleToken: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">توکن ربات روبیکا (Rubika Bot API)</label>
                  <input type="password" placeholder="Rubika Token" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500 outline-none transition-all text-left font-mono text-xs" dir="ltr" value={formData.rubikaToken || ''} onChange={e => setFormData({...formData, rubikaToken: e.target.value})} />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5" title="شناسه عددی (Chat ID) حساب ادمین برای دریافت اعلان‌ها و مدیریت از طریق ربات تلگرام">شناسه ادمین تلگرام (Admin Chat ID)</label>
                  <input type="text" placeholder="مثال: 123456789" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500 outline-none transition-all text-left font-mono text-xs" dir="ltr" value={formData.adminTelegramId || ''} onChange={e => setFormData({...formData, adminTelegramId: toEnglishDigits(e.target.value).trim()})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5" title="شناسه عددی (Chat ID) حساب ادمین برای دریافت اعلان‌ها و مدیریت از طریق ربات بله">شناسه ادمین بله (Admin Chat ID)</label>
                  <input type="text" placeholder="مثال: 123456789" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500 outline-none transition-all text-left font-mono text-xs" dir="ltr" value={formData.adminBaleId || ''} onChange={e => setFormData({...formData, adminBaleId: toEnglishDigits(e.target.value).trim()})} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5" title="شناسه حساب ادمین برای مدیریت و اعلان از طریق ربات روبیکا">شناسه ادمین روبیکا</label>
                  <input type="text" placeholder="Admin Rubika ID" className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-teal-500 outline-none transition-all text-left font-mono text-xs" dir="ltr" value={formData.adminRubikaId || ''} onChange={e => setFormData({...formData, adminRubikaId: e.target.value.trim()})} />
                </div>
              </div>

              
              <h3 className="text-lg font-bold border-b border-slate-100 pb-3 text-indigo-700 flex items-center gap-2 mt-12">
                <MessageCircle size={20} />
                تنظیمات پنل پیامک
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-indigo-50/40 p-4 rounded-xl border border-indigo-100/50">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">ارائه‌دهنده پیامک</label>
                  <select 
                    className="w-full border border-slate-200 bg-white rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-sm" 
                    value={formData.smsProvider || 'none'} 
                    onChange={e => setFormData({...formData, smsProvider: e.target.value as any})}
                  >
                    <option value="none">غیرفعال (عدم ارسال پیامک)</option>
                    <option value="farazsms">فراز اس‌ام‌اس (FarazSMS)</option>
                    <option value="smsir">اس‌ام‌اس دات آی‌آر (SMS.ir)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">کلید دسترسی (API Key)</label>
                  <input type="password" placeholder="توکن پنل پیامک" className="w-full border border-slate-200 bg-white rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-left font-mono text-xs" dir="ltr" value={formData.smsToken || ''} onChange={e => setFormData({...formData, smsToken: e.target.value})} disabled={formData.smsProvider === 'none'} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">شماره خط ارسال</label>
                  <input type="text" placeholder="مثال: 3000505" className="w-full border border-slate-200 bg-white rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-left font-mono text-xs" dir="ltr" value={formData.smsLineNumber || ''} onChange={e => setFormData({...formData, smsLineNumber: e.target.value})} disabled={formData.smsProvider === 'none'} />
                </div>
              
                <div className="col-span-1 md:col-span-3 mt-2">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    متن پیامک اطلاع‌رسانی صدور فاکتور (ارسال به تلفن مشتری)
                  </label>
                  <textarea
                    placeholder="فاکتور شما صادر شد. مبلغ: {amount} تومان"
                    className="w-full border border-slate-200 bg-white rounded-xl p-3 focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-sm min-h-[80px]"
                    value={formData.smsTemplateText || ''}
                    onChange={e => setFormData({...formData, smsTemplateText: e.target.value})}
                    disabled={formData.smsProvider === 'none'}
                  />
                  <p className="text-xs text-slate-400 mt-1 font-mono">
                    متغیرهای قابل استفاده: { '{name}' }, { '{contract}' }, { '{amount}' }
                  </p>
                </div>
              </div>

              {/* کارت‌های وضعیت ربات‌های بله، تلگرام و روبیکا */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* کارت ربات بله */}
                <div className="bg-gradient-to-br from-emerald-50/70 to-slate-50 border border-emerald-200/80 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-emerald-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
                        بله
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-800 text-xs sm:text-sm">ربات پیام‌رسان بله</h4>
                        <span className="text-[11px] text-slate-500 font-mono">@amlake_faraz_bot</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => checkBaleBotStatus(formData.baleToken)}
                        disabled={isCheckingBaleBot || !formData.baleToken}
                        className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                        title="بررسی اتصال بله"
                      >
                        <RefreshCw size={14} className={isCheckingBaleBot ? 'animate-spin' : ''} />
                      </button>
                      <a
                        href="https://ble.ir/amlake_faraz_bot"
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 shadow-sm shadow-emerald-600/20"
                      >
                        <span>ورود به ربات</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white/80 border border-emerald-100 rounded-xl p-2.5">
                      <span className="text-slate-500 block text-[10px]">وضعیت توکن و اتصال:</span>
                      <span className="font-bold text-emerald-700 flex items-center gap-1 mt-0.5">
                        <CheckCircle2 size={13} className="text-emerald-600" />
                        {formData.baleToken ? 'فعال و ثبت شده' : 'ثبت نشده'}
                      </span>
                    </div>
                    <div className="bg-white/80 border border-emerald-100 rounded-xl p-2.5">
                      <span className="text-slate-500 block text-[10px]">کاربران متصل بله:</span>
                      <span className="font-bold text-slate-800 mt-0.5 block font-mono">
                        {toPersianDigits(connectedUsers.filter(u => u.platform === 'bale').length)} کاربر
                      </span>
                    </div>
                  </div>
                </div>

                {/* کارت ربات تلگرام */}
                <div className="bg-gradient-to-br from-sky-50/70 to-slate-50 border border-sky-200/80 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-sky-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
                        <Bot size={18} />
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-800 text-xs sm:text-sm">ربات پیام‌رسان تلگرام</h4>
                        <span className="text-[11px] text-slate-500 font-mono">@{botInfo?.bot?.username || 'Amlake_Faraz_bot'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => checkTelegramBotStatus(formData.telegramToken)}
                        disabled={isCheckingBot || !formData.telegramToken}
                        className="p-1.5 text-sky-700 hover:bg-sky-100 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                        title="بررسی اتصال تلگرام"
                      >
                        <RefreshCw size={14} className={isCheckingBot ? 'animate-spin' : ''} />
                      </button>
                      
<div className="flex gap-2">
  <button
    type="button"
    onClick={() => handleSetWebhook('telegram')}
    disabled={isClearingWebhook || isLocked('webhook') || !formData.telegramToken}
    className="flex-1 bg-white border border-slate-200 text-slate-700 text-xs font-bold p-2.5 rounded-lg hover:bg-teal-50 hover:text-teal-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
  >
    {isClearingWebhook || isLocked('webhook') ? <RefreshCw size={14} className="animate-spin" /> : <Link2 size={14} />}
    تنظیم وب‌هوک (اتصال مکرر)
  </button>
  <button
    type="button"
    onClick={handleClearWebhook}
    disabled={isClearingWebhook || isLocked('webhook') || !formData.telegramToken}
    className="bg-white border border-slate-200 text-slate-700 text-xs font-bold p-2.5 rounded-lg hover:bg-slate-50 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
    title="پاکسازی وبهوک (ارتباط مستقیم / Polling)"
  >
    <RefreshCw size={14} className={isClearingWebhook || isLocked('webhook') ? 'animate-spin' : ''} />
  </button>
</div>

                      <a
                        href={`https://t.me/${botInfo?.bot?.username || 'Amlake_Faraz_bot'}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 shadow-sm shadow-sky-600/20"
                      >
                        <span>ورود به ربات</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white/80 border border-sky-100 rounded-xl p-2.5">
                      <span className="text-slate-500 block text-[10px]">وضعیت وبهوک تلگرام:</span>
                      <span className="font-bold text-emerald-700 flex items-center gap-1 mt-0.5">
                        <ShieldCheck size={13} className="text-emerald-600" />
                        مستقیم و اختصاصی
                      </span>
                    </div>
                    <div className="bg-white/80 border border-sky-100 rounded-xl p-2.5">
                      <span className="text-slate-500 block text-[10px]">کاربران متصل تلگرام:</span>
                      <span className="font-bold text-slate-800 mt-0.5 block font-mono">
                        {toPersianDigits(connectedUsers.filter(u => u.platform === 'telegram').length)} کاربر
                      </span>
                    </div>
                  </div>
                </div>

                {/* کارت ربات روبیکا */}
                <div className="bg-gradient-to-br from-purple-50/70 to-slate-50 border border-purple-200/80 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-purple-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
                        روبیکا
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-800 text-xs sm:text-sm">ربات پیام‌رسان روبیکا</h4>
                        <span className="text-[11px] text-slate-500 font-mono">@{rubikaBotInfo?.bot?.username || 'Amlake_Faraz_bot'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => checkRubikaBotStatus(formData.rubikaToken)}
                        disabled={isCheckingRubikaBot || !formData.rubikaToken}
                        className="p-1.5 text-purple-700 hover:bg-purple-100 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                        title="بررسی اتصال روبیکا"
                      >
                        <RefreshCw size={14} className={isCheckingRubikaBot ? 'animate-spin' : ''} />
                      </button>
                      <a
                        href={`https://rubika.ir/${rubikaBotInfo?.bot?.username || 'Amlake_Faraz_bot'}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 shadow-sm shadow-purple-600/20"
                      >
                        <span>ورود به ربات</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white/80 border border-purple-100 rounded-xl p-2.5">
                      <span className="text-slate-500 block text-[10px]">وضعیت توکن و اتصال:</span>
                      <span className="font-bold text-purple-700 flex items-center gap-1 mt-0.5">
                        <CheckCircle2 size={13} className="text-purple-600" />
                        {formData.rubikaToken ? 'فعال و ثبت شده' : 'ثبت نشده'}
                      </span>
                    </div>
                    <div className="bg-white/80 border border-purple-100 rounded-xl p-2.5">
                      <span className="text-slate-500 block text-[10px]">کاربران متصل روبیکا:</span>
                      <span className="font-bold text-slate-800 mt-0.5 block font-mono">
                        {toPersianDigits(connectedUsers.filter(u => u.platform === 'rubika').length)} کاربر
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* بخش ارسال پیام آزمایشی با انتخاب پلتفرم */}
              <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-4 space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">ارسال تست پیام و بررسی مخاطب</h4>
                    <p className="text-xs text-slate-500 mt-0.5">ارسال آنی پیام خوش‌آمدگویی یا تست فاکتور به مخاطب با شناسه چت یا شماره همراه</p>
                  </div>

                  {/* تب انتخاب پلتفرم تست */}
                  <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-sm">
                    <button
                      type="button"
                      onClick={() => setTestPlatform('bale')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                        testPlatform === 'bale'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-300"></span>
                      <span>پیام‌رسان بله</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTestPlatform('telegram')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                        testPlatform === 'telegram'
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-sky-300"></span>
                      <span>پیام‌رسان تلگرام</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTestPlatform('rubika')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                        testPlatform === 'rubika'
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-purple-300"></span>
                      <span>پیام‌رسان روبیکا</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder={
                        testPlatform === 'bale'
                          ? 'شناسه چت بله (مانند 1207786693) یا شماره همراه کاربر متصل'
                          : testPlatform === 'rubika'
                            ? 'شناسه چت روبیکا (مانند b0DHuP... یا u0...) یا شماره همراه متصل'
                            : 'شناسه چت تلگرام (مانند 123456789) یا @username متصل'
                      }
                      value={testChatId}
                      onChange={e => setTestChatId(e.target.value)}
                      className="flex-1 border border-slate-200 bg-white rounded-xl px-3.5 py-2.5 text-xs font-mono text-left outline-none focus:ring-2 focus:ring-teal-500 shadow-sm"
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={handleSendTestMessage}
                      disabled={isTestingBot || isLocked('test-msg') || !testChatId || !(testPlatform === 'telegram' ? formData.telegramToken : testPlatform === 'rubika' ? formData.rubikaToken : formData.baleToken)}
                      className={`px-5 py-2.5 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md disabled:opacity-50 disabled:cursor-not-allowed ${
                        testPlatform === 'bale'
                          ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                          : testPlatform === 'rubika'
                            ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-600/20'
                            : 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/20'
                      }`}
                    >
                      <Send size={15} className={isTestingBot || isLocked('test-msg') ? 'animate-spin' : ''} />
                      <span>{isTestingBot || isLocked('test-msg') ? 'در حال ارسال تست...' : `ارسال تست به ${testPlatform === 'bale' ? 'بله' : testPlatform === 'rubika' ? 'روبیکا' : 'تلگرام'}`}</span>
                    </button>
                  </div>

                  {/* لیست کاربران اخیراً متصل‌شده به ربات */}
                  {connectedUsers.length > 0 && (
                    <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                        <span className="flex items-center gap-1.5 text-teal-800">
                          <Users size={15} />
                          کاربران فعال متصل به ربات ({toPersianDigits(connectedUsers.length)} نفر):
                        </span>
                        <span className="text-[11px] text-slate-500 font-normal">جهت انتخاب، روی کاربر کلیک کنید</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {connectedUsers.map((u, i) => {
                          const isSelected = testChatId === u.chatId && testPlatform === u.platform;
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                setTestChatId(u.chatId);
                                if (u.platform === 'telegram' || u.platform === 'bale' || u.platform === 'rubika') {
                                  setTestPlatform(u.platform);
                                }
                              }}
                              className={`text-xs px-3 py-1.5 rounded-xl border transition-all flex items-center gap-2 cursor-pointer ${
                                isSelected
                                  ? u.platform === 'bale'
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                    : u.platform === 'rubika'
                                      ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                                      : 'bg-sky-600 text-white border-sky-600 shadow-sm'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-slate-100'
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full ${u.platform === 'bale' ? 'bg-emerald-400' : u.platform === 'rubika' ? 'bg-purple-400' : 'bg-sky-400'}`}></span>
                              <span className="font-semibold">{u.fullName || u.firstName || 'کاربر'}</span>
                              <span className="text-[10px] opacity-80">({u.platform === 'bale' ? 'بله' : u.platform === 'rubika' ? 'روبیکا' : 'تلگرام'})</span>
                              {u.phone && <span className="text-[10px] opacity-80 font-mono">({u.phone})</span>}
                              <span className="font-mono text-[10px] bg-black/10 px-1.5 py-0.5 rounded">ID: {u.chatId}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="text-[11px] text-slate-600 bg-teal-50/70 p-3.5 rounded-xl border border-teal-200/60 space-y-1.5">
                    <p className="leading-relaxed font-medium text-teal-950">
                      💡 <strong>نحوه اتصال مخاطب و جلوگیری از خطای ۴۰۰ (مخاطب در ربات استارت نزده):</strong>
                    </p>
                    <p className="leading-relaxed">
                      طبق پروتکل‌های امنیتی پیام‌رسان‌های بله، روبیکا و تلگرام، ربات‌ها اجازه آغاز پیام به اشخاص ناشناس را ندارند. مخاطب کافیست فقط <strong>یک‌بار</strong> وارد ربات شده و دکمه <span className="font-mono font-bold bg-white border border-teal-200 px-1.5 py-0.5 rounded text-teal-900">/start</span> را بزند. شناسه او فوراً ثبت شده و از آن پس تمام فاکتورها، یادآوری چک‌ها و پیام‌های سیستم به صورت آنی و بدون خطا به او تحویل داده می‌شوند.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row flex-wrap gap-4">
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={Boolean(formData.autoBroadcastOnCreate)} onChange={e => setFormData({...formData, autoBroadcastOnCreate: e.target.checked})} />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"></div>
                  <span className="mr-3 text-sm font-bold text-slate-800">ارسال اتوماتیک ملک در گروه‌ها و کانال‌های بات پس از ثبت ملک (تصویر، مشخصات و متن AI)</span>
                </label>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={Boolean(formData.autoSendInvoices)} onChange={e => setFormData({...formData, autoSendInvoices: e.target.checked})} />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
                  <span className="mr-3 text-sm font-bold text-slate-700">ارسال خودکار فاکتور پس از ثبت قرارداد</span>
                </label>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={Boolean(formData.autoSendChequeReminder)} onChange={e => setFormData({...formData, autoSendChequeReminder: e.target.checked})} />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
                  <span className="mr-3 text-sm font-bold text-slate-700">ارسال خودکار یادآوری موعد چک (۱ روز قبل)</span>
                </label>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={Boolean(formData.autoSendRentReminder)} onChange={e => setFormData({...formData, autoSendRentReminder: e.target.checked})} />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  <span className="mr-3 text-sm font-bold text-slate-700">ارسال خودکار یادآوری موعد پرداخت اجاره‌بها</span>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* تنظیمات موتورهای هوش مصنوعی و کلیدهای API (کشویی) */}
        <div id="section-ai" className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('ai')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white flex items-center justify-center font-bold shadow-md shadow-indigo-200">
                <Sparkles size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-slate-800 text-base">تنظیمات هوش مصنوعی، توکن‌ها و کلیدهای API</h3>
                  <span className="text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-bold">
                    تحلیل تیکت و پیام‌های بات
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  پیکربندی Google Gemini، OpenAI ChatGPT، Anthropic Claude و تنظیم ارسال پاسخ‌ها به مدیر املاک
                </p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.ai ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.ai && (
            <div className="p-6 space-y-6 animate-in slide-in-from-top-2 duration-200">
              {!isDeveloperUser ? (
                <div className="space-y-4">
                  <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl flex items-start gap-3">
                    <div className="p-2 bg-amber-600 text-white rounded-xl shrink-0 mt-0.5">
                      <Lock size={18} />
                    </div>
                    <div className="text-xs space-y-1">
                      <h4 className="font-bold text-amber-950 text-sm">
                        تعریف کلیدهای API هوش مصنوعی مخصوص کاربر ۱ (development) است
                      </h4>
                      <p className="text-amber-900/80 leading-relaxed">
                        امکان تعریف و ویرایش کلیدهای API سرویس‌های Gemini، DeepSeek، OpenAI، Claude و Endpointهای سفارشی جهت عیب‌یابی کد و توسعه، منحصراً برای کاربر توسعه‌دهنده (<strong>development</strong>) فعال می‌باشد.
                      </p>
                    </div>
                  </div>

                  <label className="flex items-center gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.aiManagerApprovalOnly !== false}
                      onChange={e => setFormData({ ...formData, aiManagerApprovalOnly: e.target.checked })}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="text-xs">
                      <span className="font-bold text-slate-800 block">
                        عدم ارسال مستقیم به کاربران؛ ارسال کلیه پاسخ‌های هوش مصنوعی منحصراً به مدیر املاک
                      </span>
                      <span className="text-slate-500 text-[11px] block mt-0.5">
                        پاسخ‌های تحلیلی ابتدا در کارتابل مدیر املاک ظاهر می‌شوند و پس از تایید نهایی مدیر ارسال خواهند شد.
                      </span>
                    </div>
                  </label>
                </div>
              ) : (
                <>
                  {/* کارت راهنما و مکانیزم امنیتی مدیر املاک */}
                  <div className="bg-indigo-50/80 border border-indigo-200 p-4 rounded-2xl flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-start gap-3 max-w-2xl">
                      <div className="p-2 bg-indigo-600 text-white rounded-xl shrink-0 mt-0.5">
                        <ShieldCheck size={20} />
                      </div>
                      <div className="text-xs space-y-1">
                        <h4 className="font-bold text-indigo-950 text-sm">
                          پیکربندی کلیدهای API انواع هوش مصنوعی (دسترسی توسعه‌دهنده)
                        </h4>
                        <p className="text-indigo-900/80 leading-relaxed">
                          کلیدهای تعریف‌شده در این بخش هم در ابزارهای هوشمند سامانه و هم در کنسول عیب‌یابی و تغییر کد کاربر توسعه‌دهنده (development) استفاده می‌شوند.
                        </p>
                      </div>
                    </div>

                    <Link
                      to="/dev-ai"
                      className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
                    >
                      <Sparkles size={14} />
                      <span>باز کردن کنسول عیب‌یابی و کدنویسی AI</span>
                    </Link>
                  </div>

                  {/* Provider Selector */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        سرویس‌دهنده پیش‌فرض هوش مصنوعی
                      </label>
                      <select
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-sm font-bold text-slate-800"
                        value={formData.aiProvider || 'gemini'}
                        onChange={e => setFormData({ ...formData, aiProvider: e.target.value as any })}
                      >
                        <option value="gemini">Google Gemini (پیش‌فرض هوشمند و پرسرعت گوگل)</option>
                        <option value="deepseek">DeepSeek AI (دیپ‌سیک - مدل‌های V3 و R1 استدلال عمیق)</option>
                        <option value="openai">OpenAI (ChatGPT / GPT-4o)</option>
                        <option value="claude">Anthropic Claude (کلود سونات)</option>
                        <option value="custom">سرور اختصاصی / مدل سفارشی (Custom API Endpoint)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        کلید API گوگل جیمینای (Google Gemini API Key)
                      </label>
                      <input
                        type="password"
                        placeholder={aiKeyStatus.gemini?.configured ? `تنظیم شده در سرور (${aiKeyStatus.gemini.masked}) — جهت تغییر مقدار جدید وارد کنید` : 'AIzaSy...'}
                        dir="ltr"
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono text-xs text-left"
                        value={formData.geminiApiKey || ''}
                        onChange={e => setFormData({ ...formData, geminiApiKey: e.target.value })}
                      />
                      <span className={`text-[10px] mt-1 block ${aiKeyStatus.gemini?.configured ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                        {aiKeyStatus.gemini?.configured
                          ? `کلید روی سرور ذخیره شده است (${aiKeyStatus.gemini.masked}) — در مرورگر ذخیره نمی‌شود`
                          : 'فقط روی سرور (.env یا ذخیره امن سرور) نگهداری می‌شود'}
                      </span>
                    </div>
                  </div>

                  {/* کارت اختصاصی هوش مصنوعی دیپ‌سیک */}
                  <div className={`p-5 rounded-2xl border transition-all ${
                    formData.aiProvider === 'deepseek'
                      ? 'bg-gradient-to-br from-blue-50/80 via-indigo-50/50 to-slate-50 border-blue-300 shadow-sm ring-1 ring-blue-400/20'
                      : 'bg-slate-50/70 border-slate-200'
                  }`}>
                    <div className="flex items-center justify-between pb-3 mb-4 border-b border-blue-100 flex-wrap gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black text-xs shadow-xs tracking-tighter">
                          DS
                        </div>
                        <div>
                          <h4 className="font-bold text-slate-900 text-sm">پیکربندی هوش مصنوعی دیپ‌سیک (DeepSeek AI)</h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            پشتیبانی از مدل‌های deepseek-chat (V3) و deepseek-reasoner (R1)
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-1">
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">کلید API دیپ‌سیک (DeepSeek Key)</label>
                        <div className="relative">
                          <input
                            type={showDeepSeekKey ? 'text' : 'password'}
                            placeholder={aiKeyStatus.deepseek?.configured ? `تنظیم شده (${aiKeyStatus.deepseek.masked})` : 'sk-...'}
                            dir="ltr"
                            className="w-full border border-slate-200 bg-white rounded-xl p-2.5 pr-3 pl-9 focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono text-xs text-left"
                            value={formData.deepseekApiKey || ''}
                            onChange={e => setFormData({ ...formData, deepseekApiKey: e.target.value })}
                          />
                          <button
                            type="button"
                            onClick={() => setShowDeepSeekKey(!showDeepSeekKey)}
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                          >
                            {showDeepSeekKey ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>

                      <div className="md:col-span-1">
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">مدل منتخب DeepSeek</label>
                        <select
                          className="w-full border border-slate-200 bg-white rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-xs font-medium text-slate-800"
                          value={formData.deepseekModel || 'deepseek-chat'}
                          onChange={e => setFormData({ ...formData, deepseekModel: e.target.value as any })}
                        >
                          <option value="deepseek-chat">deepseek-chat (V3)</option>
                          <option value="deepseek-reasoner">deepseek-reasoner (R1)</option>
                        </select>
                      </div>

                      <div className="md:col-span-1">
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">آدرس سرور API (Base URL)</label>
                        <input
                          type="url"
                          placeholder="https://api.deepseek.com"
                          dir="ltr"
                          className="w-full border border-slate-200 bg-white rounded-xl p-2.5 focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono text-xs text-left"
                          value={formData.deepseekApiUrl || ''}
                          onChange={e => setFormData({ ...formData, deepseekApiUrl: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* OpenAI & Claude Configuration */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        کلید API اوپن‌ای‌آی (OpenAI)
                      </label>
                      <input
                        type="password"
                        placeholder={aiKeyStatus.openai?.configured ? `تنظیم شده (${aiKeyStatus.openai.masked})` : 'sk-proj-...'}
                        dir="ltr"
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono text-xs text-left"
                        value={formData.openaiApiKey || ''}
                        onChange={e => setFormData({ ...formData, openaiApiKey: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        مدل OpenAI
                      </label>
                      <select
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-xs font-mono"
                        value={formData.openaiModel || 'gpt-4o'}
                        onChange={e => setFormData({ ...formData, openaiModel: e.target.value })}
                      >
                        <option value="gpt-4o">gpt-4o</option>
                        <option value="gpt-4o-mini">gpt-4o-mini</option>
                        <option value="o3-mini">o3-mini</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        کلید API کلود (Claude)
                      </label>
                      <input
                        type="password"
                        placeholder={aiKeyStatus.claude?.configured ? `تنظیم شده (${aiKeyStatus.claude.masked})` : 'sk-ant-...'}
                        dir="ltr"
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono text-xs text-left"
                        value={formData.claudeApiKey || ''}
                        onChange={e => setFormData({ ...formData, claudeApiKey: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        مدل Claude
                      </label>
                      <select
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-xs font-mono"
                        value={formData.claudeModel || 'claude-3-5-sonnet-20241022'}
                        onChange={e => setFormData({ ...formData, claudeModel: e.target.value })}
                      >
                        <option value="claude-3-5-sonnet-20241022">claude-3-5-sonnet-20241022</option>
                        <option value="claude-3-7-sonnet-20250219">claude-3-7-sonnet-20250219</option>
                        <option value="claude-3-5-haiku-20241022">claude-3-5-haiku-20241022</option>
                      </select>
                    </div>
                  </div>

                  {/* Custom Endpoint Option */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        آدرس سرور سفارشی (Custom AI Endpoint)
                      </label>
                      <input
                        type="url"
                        placeholder="https://openrouter.ai/api/v1/chat/completions"
                        dir="ltr"
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono text-xs text-left"
                        value={formData.customAiEndpoint || ''}
                        onChange={e => setFormData({ ...formData, customAiEndpoint: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        توکن احراز هویت سفارشی (Bearer Token)
                      </label>
                      <input
                        type="password"
                        placeholder={aiKeyStatus.custom?.configured ? `تنظیم شده (${aiKeyStatus.custom.masked})` : 'sk-or-...'}
                        dir="ltr"
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono text-xs text-left"
                        value={formData.customAiToken || ''}
                        onChange={e => setFormData({ ...formData, customAiToken: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        نام مدل سفارشی (Model ID)
                      </label>
                      <input
                        type="text"
                        placeholder="gpt-4o-mini"
                        dir="ltr"
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-mono text-xs text-left"
                        value={formData.customAiModel || ''}
                        onChange={e => setFormData({ ...formData, customAiModel: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Test AI Connection Button */}
                  <div className="pt-2 flex items-center justify-between flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={isLocked('test-ai')}
                      onClick={() => runWithLock('test-ai', async () => {
                        const activeProvider = formData.aiProvider || 'gemini';
                        const toastId = toast.loading(`در حال تست اتصال به سرویس هوش مصنوعی (${activeProvider})...`);
                        try {
                          const apiKeyMap: Record<string, string | undefined> = {
                            gemini: formData.geminiApiKey,
                            deepseek: formData.deepseekApiKey,
                            openai: formData.openaiApiKey,
                            claude: formData.claudeApiKey,
                            custom: formData.customAiToken
                          };
                          const modelMap: Record<string, string | undefined> = {
                            deepseek: formData.deepseekModel,
                            openai: formData.openaiModel,
                            claude: formData.claudeModel,
                            custom: formData.customAiModel
                          };
                          const urlMap: Record<string, string | undefined> = {
                            deepseek: formData.deepseekApiUrl,
                            custom: formData.customAiEndpoint
                          };
                          const candidateKey = apiKeyMap[activeProvider];
                          const res = await axios.post('/api/ai/test-connection', {
                            provider: activeProvider,
                            apiKey: candidateKey && !candidateKey.includes('••••') ? candidateKey : undefined,
                            model: modelMap[activeProvider],
                            apiUrl: urlMap[activeProvider]
                          });
                          if (res.data?.success) {
                            toast.success(`اتصال به مدل ${res.data.provider || activeProvider} (${res.data.model || ''}) با موفقیت برقرار است! (${res.data.latencyMs || 0}ms)`, { id: toastId });
                          } else {
                            toast.error(res.data?.error || 'خطا در برقراری ارتباط با مدل هوش مصنوعی', { id: toastId });
                          }
                        } catch (err: any) {
                          toast.error(`خطا در ارتباط: ${err.message}`, { id: toastId });
                        }
                      })}
                      className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-2 cursor-pointer"
                    >
                      <Sparkles size={15} />
                      <span>{isLocked('test-ai') ? 'در حال تست...' : `تست اتصال به هوش مصنوعی (${formData.aiProvider || 'gemini'})`}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsDeepSeekAssistantOpen(true)}
                      className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Bot size={14} />
                      <span>باز کردن پنجره دستیار هوش مصنوعی</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* ۷. مدیریت مشاورین و مباشرین املاک (کشویی) */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('agents')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
                <UserCheck size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">مدیریت مشاورین و مباشرین املاک (Agents)</h3>
                <p className="text-xs text-slate-500 mt-0.5">تعریف کادر مشاوره، شماره‌های تماس، شناسه‌های پیام‌رسان جهت ارسال مستقیم فایل‌های ملکی منطبق</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.agents ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.agents && (
            <div className="p-6 space-y-6 animate-in slide-in-from-top-2 duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-purple-50/70 border border-purple-200 p-4 rounded-2xl">
                <div>
                  <h4 className="font-bold text-sm text-purple-900 flex items-center gap-2">
                    <UserCheck size={18} className="text-purple-700" />
                    لیست مشاورین و مباشرین فعال املاک
                  </h4>
                  <p className="text-xs text-slate-600 mt-1">
                    مشاورین ثبت‌شده در این بخش، می‌توانند در اتاق «تطبیق هوشمند املاک»، فایل‌های ملکی جدید و هماهنگی‌های بازدید را به صورت مستقیم در پیام‌رسان دریافت نمایند.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                  <Link
                    to="/agents"
                    className="flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
                  >
                    <UserCheck size={16} />
                    صفحه جامع تعریف و مدیریت مباشرین
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      const newAgent: AgentProfile = {
                        id: 'agent_' + Date.now(),
                        firstName: '',
                        lastName: '',
                        fullName: '',
                        phone: '',
                        guildCode: '',
                        licenseCode: '',
                        commissionPercent: 30,
                        description: '',
                        telegramId: '',
                        baleId: '',
                        rubikaId: '',
                        status: 'active',
                        createdAt: Date.now()
                      };
                      const currentAgents = formData.agents || [];
                      setFormData({
                        ...formData,
                        agents: [...currentAgents, newAgent]
                      });
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
                  >
                    <Plus size={16} />
                    افزودن سریع مباشر
                  </button>
                </div>
              </div>

              {(!formData.agents || formData.agents.length === 0) ? (
                <div className="text-center py-10 border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 text-xs space-y-2">
                  <UserCheck size={32} className="mx-auto text-slate-300" />
                  <p>هنوز مشاور یا مباشری ثبت نشده است.</p>
                  <p className="text-[11px] text-slate-400">با کلیک روی دکمه «افزودن مشاور / مباشر جدید» می‌توانید اعضای تیم فروش و اجاره را ثبت کنید.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {formData.agents.map((agent, index) => (
                    <div key={agent.id || index} className="p-4.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 relative hover:border-purple-300 transition-all">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <span className="text-xs font-black text-purple-700 flex items-center gap-1.5">
                          <span className="w-5 h-5 rounded-full bg-purple-200 text-purple-800 text-[10px] flex items-center justify-center font-mono font-bold">
                            {index + 1}
                          </span>
                          مشاور {agent.fullName || 'جدید'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...(formData.agents || [])];
                            updated.splice(index, 1);
                            setFormData({ ...formData, agents: updated });
                          }}
                          className="text-red-500 hover:text-red-700 text-xs font-bold flex items-center gap-1 transition-colors"
                        >
                          <Trash2 size={15} />
                          حذف مشاور
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label className="block text-slate-600 font-bold mb-1">نام و نام خانوادگی مشاور *</label>
                          <input
                            type="text"
                            required
                            placeholder="مثال: علیرضا محمدی"
                            value={agent.fullName}
                            onChange={e => {
                              const updated = [...(formData.agents || [])];
                              updated[index] = { ...updated[index], fullName: e.target.value };
                              setFormData({ ...formData, agents: updated });
                            }}
                            className="w-full p-2.5 rounded-xl border border-slate-200 bg-white focus:outline-purple-500 text-xs"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-600 font-bold mb-1">شماره همراه تماس *</label>
                          <input
                            type="text"
                            required
                            dir="ltr"
                            placeholder="0912..."
                            value={agent.phone}
                            onChange={e => {
                              const updated = [...(formData.agents || [])];
                              updated[index] = { ...updated[index], phone: toEnglishDigits(e.target.value) };
                              setFormData({ ...formData, agents: updated });
                            }}
                            className="w-full p-2.5 rounded-xl border border-slate-200 bg-white focus:outline-purple-500 text-xs font-mono"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-600 font-bold mb-1">کد صنفی / پروانه مباشر</label>
                          <input
                            type="text"
                            placeholder="اختیاری..."
                            value={agent.guildCode || ''}
                            onChange={e => {
                              const updated = [...(formData.agents || [])];
                              updated[index] = { ...updated[index], guildCode: e.target.value };
                              setFormData({ ...formData, agents: updated });
                            }}
                            className="w-full p-2.5 rounded-xl border border-slate-200 bg-white focus:outline-purple-500 text-xs"
                          />
                        </div>
                      </div>

                      {/* شناسه‌های پیام‌رسان مشاور جهت ارسال مستقیم و فوری فایل‌ها */}
                      <div className="pt-2 border-t border-slate-200">
                        <span className="text-[11px] font-bold text-slate-500 block mb-2">
                          شناسه‌های پیام‌رسان مشاور (جهت ارسال خودکار آگهی‌ها و مشخصات بازدید):
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div>
                            <label className="block text-[10px] font-bold text-emerald-600 mb-1">Chat ID بله</label>
                            <input
                              type="text"
                              dir="ltr"
                              placeholder="عددی یا شماره موبایل"
                              value={agent.baleId || ''}
                              onChange={e => {
                                const updated = [...(formData.agents || [])];
                                updated[index] = { ...updated[index], baleId: toEnglishDigits(e.target.value) };
                                setFormData({ ...formData, agents: updated });
                              }}
                              className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-blue-600 mb-1">Chat ID تلگرام</label>
                            <input
                              type="text"
                              dir="ltr"
                              placeholder="عددی مانند 123456789"
                              value={agent.telegramId || ''}
                              onChange={e => {
                                const updated = [...(formData.agents || [])];
                                updated[index] = { ...updated[index], telegramId: toEnglishDigits(e.target.value) };
                                setFormData({ ...formData, agents: updated });
                              }}
                              className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-amber-600 mb-1">شناسه روبیکا</label>
                            <input
                              type="text"
                              dir="ltr"
                              placeholder="@username"
                              value={agent.rubikaId || ''}
                              onChange={e => {
                                const updated = [...(formData.agents || [])];
                                updated[index] = { ...updated[index], rubikaId: toEnglishDigits(e.target.value) };
                                setFormData({ ...formData, agents: updated });
                              }}
                              className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ۸. متون پیام‌های پیش‌فرض (کشویی) */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('defaultTexts')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                <MessageSquare size={22} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">متون پیش‌فرض پیام‌ها و یادآوری‌ها</h3>
                <p className="text-xs text-slate-500 mt-0.5">قالب پیام خوش‌آمدگویی ربات، تبریک تولد، سررسید چک، موعد اجاره و کارت ویزیت</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.defaultTexts ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.defaultTexts && (
            <div className="p-6 space-y-5 animate-in slide-in-from-top-2 duration-200">
              {/* پیام خوش‌آمدگویی و استارت ربات تلگرام */}
              <div className="bg-indigo-50/60 border-2 border-indigo-200/80 rounded-2xl p-4.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="block text-xs font-extrabold text-indigo-900 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block"></span>
                    <span>پیام خوش‌آمدگویی و استارت ربات تلگرام و پیام‌رسان‌ها (پاسخ به /start یا اولین ارتباط)</span>
                  </label>
                  <span className="text-[11px] bg-indigo-200/70 text-indigo-900 font-bold px-2.5 py-0.5 rounded-full self-start">
                    جایگزین قطعی پیام‌های املاک فراز
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  این پیام دقیقا همان متنی است که کاربر با استارت ربات یا ارسال اولین پیام دریافت می‌نماید. می‌توانید از کدهای جانشین <span className="font-mono bg-indigo-100 text-indigo-800 px-1 py-0.5 rounded text-[11px]">{'{نام_املاک}'}</span> و <span className="font-mono bg-indigo-100 text-indigo-800 px-1 py-0.5 rounded text-[11px]">{'{نام_مشتری}'}</span> استفاده کنید.
                </p>
                <textarea
                  className="w-full border border-indigo-200 rounded-xl p-3 text-sm bg-white focus:ring-2 focus:ring-indigo-500 outline-none leading-relaxed"
                  rows={3}
                  value={formData.defaultMessages?.welcome || ''}
                  onChange={e => setFormData({
                    ...formData,
                    defaultMessages: {
                      ...formData.defaultMessages!,
                      welcome: e.target.value
                    }
                  })}
                  placeholder="سلام 🌹 به سامانه هوشمند اطلاع‌رسانی {نام_املاک} خوش آمدید..."
                />

                {/* پیش‌نمایش زنده پیام */}
                <div className="bg-white/90 border border-indigo-100 rounded-xl p-3.5 text-xs space-y-1.5">
                  <div className="font-bold text-slate-500 text-[11px] flex items-center gap-1.5">
                    <Sparkles size={13} className="text-indigo-600" />
                    <span>پیش‌نمایش پیام ارسال شونده با مشخصات و امضای املاک شما:</span>
                  </div>
                  <div className="bg-slate-50 border border-slate-200/70 rounded-lg p-3 font-sans text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {(() => {
                      const template = formData.defaultMessages?.welcome || defaultSettings.defaultMessages?.welcome || '';
                      const formatted = template
                        .replace(/{نام_املاک}/g, formData.agencyName || 'مشاور املاک شما')
                        .replace(/{نام_مشتری}/g, 'علی رضایی')
                        .replace(/{تلفن_املاک}/g, formData.phone1 || '۰۲۱-۱۲۳۴۵۶۷۸')
                        .replace(/{آدرس_املاک}/g, formData.address || 'تهران');
                      const sig = getAgencySignature(formData);
                      return sig ? `${formatted.trim()}\n\n${sig}` : formatted;
                    })()}
                  </div>
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">پیام تبریک تولد مشتری</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-indigo-500" rows={2} value={formData.defaultMessages?.birthday || ''} onChange={e => setFormData({...formData, defaultMessages: {...formData.defaultMessages!, birthday: e.target.value}})}></textarea>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">پیام موعد وصول / سررسید چک</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-indigo-500" rows={2} value={formData.defaultMessages?.chequeDue || ''} onChange={e => setFormData({...formData, defaultMessages: {...formData.defaultMessages!, chequeDue: e.target.value}})}></textarea>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">پیام موعد پرداخت اجاره‌بها</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-indigo-500" rows={2} value={formData.defaultMessages?.rentPayment || ''} onChange={e => setFormData({...formData, defaultMessages: {...formData.defaultMessages!, rentPayment: e.target.value}})}></textarea>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">اتمام قرارداد و یادآوری تمدید</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-indigo-500" rows={2} value={formData.defaultMessages?.contractExpiry || ''} onChange={e => setFormData({...formData, defaultMessages: {...formData.defaultMessages!, contractExpiry: e.target.value}})}></textarea>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">کارت ویزیت دیجیتال مشاور املاک</label>
                  <textarea className="w-full border border-slate-200 rounded-xl p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-indigo-500" rows={2} value={formData.defaultMessages?.businessCard || ''} onChange={e => setFormData({...formData, defaultMessages: {...formData.defaultMessages!, businessCard: e.target.value}})}></textarea>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ۹. پشتیبان‌گیری، بازیابی اطلاعات و سطل زباله */}
        <div id="section-backup" className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('backup')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                <Database size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-slate-800 text-base">پشتیبان‌گیری، بازیابی اطلاعات و سطل زباله</h3>
                  <span className="text-[11px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-bold">
                    منوی اصلی در تنظیمات
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">دانلود فایل پشتیبان (JSON)، بازیابی از فایل، پشتیبان سرور، زمان‌بندی خودکار و بازگردانی اقلام حذف شده</p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.backup ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.backup && (
            <div className="p-6 space-y-6 animate-in slide-in-from-top-2 duration-200">
              
              {/* Database Live Statistics Banner */}
              <div className="bg-blue-50/70 border border-blue-200/80 rounded-2xl p-4.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="p-2 bg-blue-600 text-white rounded-xl shadow-xs">
                      <Database size={18} />
                    </span>
                    <div>
                      <h4 className="font-bold text-sm text-blue-950 flex items-center gap-2">
                        آمار لحظه‌ای داده‌های ثبت‌شده در سامانه
                        <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">
                          ظرفیت نامحدود (∞)
                        </span>
                      </h4>
                      <p className="text-xs text-blue-800/80 mt-0.5">
                        تمام اطلاعات روی مرورگر شما ذخیره شده و با گرفتن فایل پشتیبان، همیشه در امان خواهند بود.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2">
                  <div className="bg-white p-3 rounded-xl border border-blue-200 text-center shadow-2xs">
                    <span className="text-[11px] text-slate-500 block">املاک و واحدها</span>
                    <span className="text-lg font-black text-sky-600 font-mono mt-0.5 block">{toPersianDigits(propertiesCount)}</span>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-blue-200 text-center shadow-2xs">
                    <span className="text-[11px] text-slate-500 block">قراردادها و اسناد</span>
                    <span className="text-lg font-black text-blue-600 font-mono mt-0.5 block">{toPersianDigits(contractsCount)}</span>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-blue-200 text-center shadow-2xs">
                    <span className="text-[11px] text-slate-500 block">مشتریان و متقاضیان</span>
                    <span className="text-lg font-black text-indigo-600 font-mono mt-0.5 block">{toPersianDigits(customersCount)}</span>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-blue-200 text-center shadow-2xs">
                    <span className="text-[11px] text-slate-500 block">چک‌های صیادی</span>
                    <span className="text-lg font-black text-emerald-600 font-mono mt-0.5 block">{toPersianDigits(chequesCount)}</span>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-blue-200 text-center shadow-2xs">
                    <span className="text-[11px] text-slate-500 block">ردیف‌های هزینه</span>
                    <span className="text-lg font-black text-amber-600 font-mono mt-0.5 block">{toPersianDigits(expensesCount)}</span>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-blue-200 text-center shadow-2xs">
                    <span className="text-[11px] text-slate-500 block">سطل زباله</span>
                    <span className="text-lg font-black text-rose-600 font-mono mt-0.5 block">{toPersianDigits(deletedItems.length)}</span>
                  </div>
                </div>
              </div>

              {/* Actions Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Local JSON Backup */}
                <div className="bg-slate-50 p-4.5 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-blue-100 text-blue-700">
                      <HardDrive size={18} />
                    </span>
                    <div>
                      <h4 className="font-bold text-sm text-slate-800">نسخه پشتیبان محلی (فایل آفلاین JSON)</h4>
                      <p className="text-[11px] text-slate-500">ذخیره تمام املاک، قراردادها، مشتریان و تنظیمات در قالب فایل فشرده</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const data: Record<string, unknown> = {};
                          for (const table of db.tables) {
                            data[table.name] = await table.toArray();
                          }
                          const payload = {
                            format: 'real-estate-consultant-backup',
                            version: 3,
                            createdAt: Date.now(),
                            metadata: {
                              contractsCount,
                              customersCount,
                              propertiesCount,
                              chequesCount,
                              expensesCount
                            },
                            data
                          };
                          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `amlak-backup-${new Date().toLocaleDateString('fa-IR').replace(/\//g, '-')}-${Date.now().toString().slice(-4)}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                          toast.success('فایل پشتیبان با موفقیت دانلود شد');
                        } catch (err: any) {
                          toast.error('خطا در ایجاد فایل پشتیبان: ' + err.message);
                        }
                      }}
                      className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                    >
                      <Download size={14} />
                      دانلود فایل پشتیبان
                    </button>
                    <button
                      type="button"
                      onClick={() => backupFileRef.current?.click()}
                      className="py-2 px-3 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Upload size={14} />
                      بازیابی از فایل
                    </button>
                    <input
                      ref={backupFileRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (!window.confirm('آیا مطمئن هستید که می‌خواهید اطلاعات را از این فایل بازیابی کنید؟ داده‌های فعلی جایگزین خواهند شد.')) {
                          if (backupFileRef.current) backupFileRef.current.value = '';
                          return;
                        }
                        try {
                          const payload: any = JSON.parse(await file.text());
                          if (!payload?.data) throw new Error('فرمت فایل پشتیبان نامعتبر است');
                          for (const table of db.tables) {
                            const rows = payload.data[table.name];
                            if (!Array.isArray(rows)) continue;
                            await table.clear();
                            if (rows.length > 0) await table.bulkAdd(rows);
                          }
                          toast.success('اطلاعات با موفقیت بازیابی شد');
                          window.setTimeout(() => window.location.reload(), 1000);
                        } catch (err: any) {
                          toast.error('خطا در بازیابی اطلاعات: ' + err.message);
                        } finally {
                          if (backupFileRef.current) backupFileRef.current.value = '';
                        }
                      }}
                    />
                  </div>
                </div>

                {/* Cloud Server Backup */}
                <div className="bg-slate-50 p-4.5 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
                      <Cloud size={18} />
                    </span>
                    <div>
                      <h4 className="font-bold text-sm text-slate-800">نسخه پشتیبان ابری و سرور</h4>
                      <p className="text-[11px] text-slate-500">ذخیره نسخه امن روی سرور نرم‌افزار جهت بازیابی در صورت تعویض سیستم یا مرورگر</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={serverBackupBusy}
                      onClick={async () => {
                        setServerBackupBusy(true);
                        try {
                          const data: Record<string, unknown> = {};
                          for (const table of db.tables) {
                            data[table.name] = await table.toArray();
                          }
                          const payload = {
                            format: 'real-estate-server-backup',
                            version: 3,
                            createdAt: Date.now(),
                            metadata: {
                              contractsCount,
                              customersCount,
                              propertiesCount
                            },
                            data
                          };
                          const res = await axios.post('/api/backup', payload);
                          if (res.data?.success) {
                            toast.success('نسخه پشتیبان با موفقیت روی سرور ذخیره شد');
                          } else {
                            throw new Error(res.data?.error || 'خطای سرور');
                          }
                        } catch (err: any) {
                          toast.error('پشتیبان‌گیری روی سرور ناموفق بود: ' + err.message);
                        } finally {
                          setServerBackupBusy(false);
                        }
                      }}
                      className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                    >
                      <CloudUpload size={14} />
                      ذخیره روی سرور
                    </button>
                    <button
                      type="button"
                      disabled={serverBackupBusy}
                      onClick={async () => {
                        if (!window.confirm('آیا از بازیابی اطلاعات از سرور اطمینان دارید؟ داده‌های فعلی با نسخه سرور جایگزین می‌شوند.')) return;
                        setServerBackupBusy(true);
                        try {
                          const res = await axios.get('/api/backup');
                          const payload = res.data;
                          if (!payload?.data) throw new Error('هیچ نسخه پشتیبانی روی سرور یافت نشد');
                          for (const table of db.tables) {
                            const rows = payload.data[table.name];
                            if (!Array.isArray(rows)) continue;
                            await table.clear();
                            if (rows.length > 0) await table.bulkAdd(rows);
                          }
                          toast.success('اطلاعات با موفقیت از سرور بازیابی شد');
                          window.setTimeout(() => window.location.reload(), 1000);
                        } catch (err: any) {
                          toast.error('خطا در بازیابی از سرور: ' + err.message);
                        } finally {
                          setServerBackupBusy(false);
                        }
                      }}
                      className="py-2 px-3 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <CloudDownload size={14} />
                      بازیابی از سرور
                    </button>
                  </div>
                </div>
              </div>

              {/* تنظیمات زمان‌بندی پشتیبان‌گیری خودکار */}
              <div className="bg-slate-50 p-4.5 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="p-2 rounded-xl bg-purple-100 text-purple-700">
                    <Clock size={18} />
                  </span>
                  <div>
                    <h4 className="font-bold text-sm text-slate-800">تنظیمات پشتیبان‌گیری خودکار (Auto-Backup)</h4>
                    <p className="text-[11px] text-slate-500">گرفتن خودکار فایل پشتیبان در فواصل زمانی مشخص و هنگام بستن مرورگر</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <label className="relative inline-flex items-center cursor-pointer p-2.5 bg-white rounded-xl border border-slate-200">
                    <input 
                      type="checkbox" 
                      className="sr-only peer" 
                      checked={formData.backupSettings?.enabled !== false} 
                      onChange={e => setFormData({
                        ...formData, 
                        backupSettings: { 
                          ...(formData.backupSettings || {}), 
                          enabled: e.target.checked 
                        }
                      })} 
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[4px] after:left-[4px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
                    <span className="mr-3 text-xs font-bold text-slate-700">پشتیبان‌گیری خودکار فعال</span>
                  </label>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">فاصله زمانی خودکار</label>
                    <select
                      value={formData.backupSettings?.intervalMinutes || 30}
                      onChange={e => setFormData({
                        ...formData,
                        backupSettings: {
                          ...(formData.backupSettings || {}),
                          intervalMinutes: Number(e.target.value)
                        }
                      })}
                      className="w-full text-xs p-2.5 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <option value={15}>هر ۱۵ دقیقه</option>
                      <option value={30}>هر ۳۰ دقیقه (پیش‌فرض)</option>
                      <option value={60}>هر ۱ ساعت</option>
                      <option value={120}>هر ۲ ساعت</option>
                      <option value={1440}>روزی یک‌بار (۲۴ ساعت)</option>
                    </select>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer p-2.5 bg-white rounded-xl border border-slate-200">
                    <input 
                      type="checkbox" 
                      className="sr-only peer" 
                      checked={formData.backupSettings?.backupOnExit !== false} 
                      onChange={e => setFormData({
                        ...formData, 
                        backupSettings: { 
                          ...(formData.backupSettings || {}), 
                          backupOnExit: e.target.checked 
                        }
                      })} 
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[4px] after:left-[4px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
                    <span className="mr-3 text-xs font-bold text-slate-700">پشتیبان‌گیری هنگام بستن مرورگر</span>
                  </label>
                </div>
              </div>

              {/* Recycle Bin inside Settings */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-amber-100 text-amber-700">
                      <Trash2 size={16} />
                    </span>
                    <div>
                      <h4 className="font-bold text-xs text-slate-800">
                        سطل بازیافت و بازیابی اقلام حذف شده ({deletedItems.length} مورد)
                      </h4>
                      <p className="text-[11px] text-slate-500">هر زمان قراردادی یا مشتری‌ای حذف شود، برای جلوگیری از اشتباه به اینجا منتقل می‌گردد.</p>
                    </div>
                  </div>
                  {deletedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (window.confirm('آیا از تخلیه کامل سطل زباله مطمئن هستید؟')) {
                          await emptyAllTrash();
                        }
                      }}
                      className="text-xs text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1"
                    >
                      <Trash2 size={13} />
                      تخلیه کامل سطل زباله
                    </button>
                  )}
                </div>

                {deletedItems.length === 0 ? (
                  <div className="p-4 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400 text-xs">
                    سطل بازیافت خالی است. در صورت حذف هر قرارداد یا مشتری، امکان بازیابی سریع آن در اینجا فراهم است.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {deletedItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-800">{item.itemTitle}</span>
                          <span className="text-[10px] text-slate-400 mr-2">
                            ({item.itemType === 'contract' ? 'قرارداد' : item.itemType === 'customer' ? 'مشتری' : item.itemType === 'property' ? 'ملک' : 'سند'})
                          </span>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            زمان حذف: {new Date(item.deletedAt).toLocaleString('fa-IR')}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => restoreFromTrash(item.id!)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-2xs flex items-center gap-1"
                          >
                            <RotateCcw size={12} />
                            بازیابی
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`حذف همیشگی «${item.itemTitle}»؟`)) {
                                permanentlyDeleteFromTrash(item.id!);
                              }
                            }}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-md"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Informative Note for Menu Placement */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-blue-900">
                <span className="font-medium">
                  منوی پشتیبان‌گیری در تنظیمات مستقر است. اگر تمایل دارید این منو مستقیماً در نوار کناری اصلی نیز نمایش یابد، می‌توانید از بخش «مدیریت منوها» کلید آن را روشن کنید.
                </span>
                <button
                  type="button"
                  onClick={() => setIsMenuModalOpen(true)}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs transition-colors shrink-0 flex items-center gap-1.5"
                >
                  <Sliders size={13} />
                  <span>تنظیم نمایش منوها</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ۱۱. امنیت، کنترل ورود و شیوه‌های احراز هویت (کشویی) */}
        <div id="section-security" className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => toggleSection('security')}
            className="w-full p-5 flex items-center justify-between text-right bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer border-b border-slate-100"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center font-bold">
                <ShieldCheck size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-slate-800 text-base">امنیت، رمز عبور و روش‌های ورود به سامانه</h3>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                    formData.authEnabled ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-700 border border-slate-200'
                  }`}>
                    {formData.authEnabled ? 'الزام احراز هویت فعال است' : 'ورود آزاد و مستقیم (پیش‌فرض)'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  تنظیم الزام نام کاربری و رمز عبور (پیش‌فرض غیرفعال)، ورود با اثر انگشت (بیومتریک) و قفل تصویری الگو (Pattern Lock)
                </p>
              </div>
            </div>
            <div className="text-slate-400 p-1">
              {openSections.security ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </div>
          </button>

          {openSections.security && (
            <div className="p-6 space-y-6 animate-in slide-in-from-top-2 duration-200">
              
              {/* ۱. کلید فعال‌سازی/غیرفعال‌سازی ورود با نام کاربری و رمز عبور */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-800 text-sm">ورود با نام کاربری و رمز عبور</span>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-md border border-emerald-200">
                      پیش‌فرض: غیرفعال
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                      formData.authEnabled
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-slate-200 text-slate-700 border-slate-300'
                    }`}>
                      {formData.authEnabled ? 'وضعیت فعلی: فعال' : 'وضعیت فعلی: غیرفعال'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-xl">
                    در حالت پیش‌فرض (غیرفعال)، هنگام ورود به نرم‌افزار نیازی به نام کاربری و رمز عبور نیست و ورود تنها با انتخاب کاربر (development، management/admin یا user) انجام می‌شود. در صورت فعال‌سازی، ورود با نام کاربری و رمز عبور (یا اثر انگشت و الگو) الزامی خواهد شد.
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-bold text-slate-600">
                    {formData.authEnabled ? 'فعال' : 'غیرفعال'}
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.authEnabled)}
                      onChange={async (e) => {
                        const enabled = e.target.checked;
                        const updated = stripClientAiSecrets({ ...formData, authEnabled: enabled });
                        setFormData(updated);
                        try {
                          await db.settings.put(updated, 1);
                          setInitialData(JSON.parse(JSON.stringify(updated)));
                          await axios.post('/api/bot/sync-settings', { settings: updated });
                          toast.success(
                            enabled
                              ? 'ورود با نام کاربری و رمز عبور فعال شد'
                              : 'ورود با نام کاربری و رمز عبور غیرفعال شد (ورود بدون رمز)'
                          );
                        } catch {
                          toast.success('تغییر وضعیت اعمال شد؛ لطفاً دکمه ذخیره تنظیمات را بزنید');
                        }
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>
              </div>

              {/* ۲. ورود با اثر انگشت / بیومتریک */}
              <div className="p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                      <Fingerprint size={20} />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-emerald-950">ورود با اثر انگشت (Touch ID / حسگر بیومتریک دستگاه)</h4>
                      <p className="text-xs text-emerald-800/80">ورود فوری و امن بدون تایپ کلمه عبور از طریق اسکن اثر انگشت روی این دستگاه</p>
                    </div>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.biometricLoginEnabled)}
                      onChange={e => setFormData(prev => ({ ...prev, biometricLoginEnabled: e.target.checked }))}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={handleRegisterBiometric}
                    disabled={isEnrollingBiometric || isLocked('bio-reg')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95"
                  >
                    <Fingerprint size={15} />
                    <span>{isEnrollingBiometric || isLocked('bio-reg') ? 'در حال ثبت بیومتریک...' : 'ثبت اثر انگشت روی این دستگاه'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestBiometric}
                    disabled={isTestingBiometric || isLocked('bio-test')}
                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed text-emerald-800 border border-emerald-300 font-bold text-xs flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
                  >
                    <ShieldCheck size={15} />
                    <span>{isTestingBiometric || isLocked('bio-test') ? 'در حال آزمون...' : 'آزمون سنسور اثر انگشت'}</span>
                  </button>

                  {formData.biometricCredentialId && (
                    <span className="text-[11px] bg-emerald-100 text-emerald-800 font-bold px-2.5 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                      <Check size={13} className="text-emerald-600" />
                      <span>اثر انگشت برای این دستگاه با موفقیت ثبت شده است</span>
                    </span>
                  )}
                </div>
              </div>

              {/* ۳. ورود با الگوی تصویری (Pattern Lock) */}
              <div className="p-4 rounded-2xl border border-blue-200/80 bg-blue-50/40 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                      <Grid3X3 size={20} />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-blue-950">ورود با رسم الگو (Pattern Lock)</h4>
                      <p className="text-xs text-blue-800/80">بازگشایی و ورود سریع به سامانه با اتصال نقاط در ماتریس ۳ در ۳</p>
                    </div>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.patternLockEnabled)}
                      onChange={e => setFormData(prev => ({ ...prev, patternLockEnabled: e.target.checked }))}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>

                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setIsPatternModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95"
                  >
                    <Grid3X3 size={15} />
                    <span>{formData.patternLockCode || (formData as any).patternLockConfigured ? 'تغییر الگوی تصویری' : 'تنظیم الگوی جدید (رسم ۹ نقطه)'}</span>
                  </button>

                  {formData.patternLockCode || (formData as any).patternLockConfigured ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] bg-blue-100 text-blue-800 font-bold px-2.5 py-1 rounded-lg border border-blue-200 flex items-center gap-1">
                        <Check size={13} className="text-blue-600" />
                        <span>
                          {formData.patternLockCode
                            ? `الگو فعال است (${toPersianDigits(formData.patternLockCode.split('-').length)} نقطه متصل)`
                            : 'الگو روی سرور ثبت و فعال است'}
                        </span>
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm('آیا از حذف الگوی امنیتی اطمینان دارید؟')) {
                            setFormData(prev => ({ ...prev, patternLockCode: '', patternLockEnabled: false }));
                            toast.success('الگوی ورود حذف شد');
                          }
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                        title="حذف الگو"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500 font-medium">الگویی تعیین نشده است.</span>
                  )}
                </div>
              </div>

            </div>
          )}
        </div>

        {/* دکمه شناور ذخیره تنظیمات - تنها در صورت ایجاد تغییرات نمایش داده می‌شود */}
        {hasChanges && (
          <div className="fixed bottom-20 md:bottom-8 left-4 md:left-8 z-30 animate-in slide-in-from-bottom-5 duration-200">
            <div className="bg-slate-900/95 backdrop-blur-md text-white p-3 md:px-5 md:py-3.5 rounded-2xl shadow-2xl border border-slate-700/80 flex items-center gap-4">
              <div className="hidden sm:block text-right">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
                  <span>تغییراتی در تنظیمات ایجاد شده است</span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">جهت اعمال نهایی، روی ذخیره تنظیمات کلیک کنید</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs text-slate-300 hover:text-white px-3 py-2 rounded-xl hover:bg-slate-800 transition-colors flex items-center gap-1"
                >
                  <RotateCcw size={14} />
                  <span>انصراف</span>
                </button>
                <button 
                  type="submit" 
                  disabled={isLocked('save')}
                  className="px-5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-bold py-2.5 rounded-xl shadow-lg shadow-emerald-500/25 flex justify-center items-center gap-2 transition-all active:scale-95 text-sm cursor-pointer"
                >
                  <Save size={18} />
                  <span>{isLocked('save') ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </form>

      {/* Modals for Customization */}
      <FontManagerModal
        isOpen={isFontModalOpen}
        onClose={() => setIsFontModalOpen(false)}
        currentFont={formData.font}
        currentFontSize={formData.fontSize}
        customFonts={formData.customFonts}
      />

      <MenuVisibilityModal
        isOpen={isMenuModalOpen}
        onClose={() => setIsMenuModalOpen(false)}
        currentVisibility={formData.menuVisibility}
      />

      {/* DeepSeek AI Real Estate Assistant Modal */}
      <DeepSeekAiAssistantModal
        isOpen={isDeepSeekAssistantOpen}
        onClose={() => setIsDeepSeekAssistantOpen(false)}
      />

      {/* Pattern Lock Setup Modal */}
      {isPatternModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full overflow-hidden p-6 animate-in zoom-in-95">
            <PatternLock
              mode="setup"
              title="تعیین الگوی امنیتی جدید"
              subtitle="حداقل ۴ نقطه را به هم متصل کنید و سپس جهت تایید تکرار نمایید"
              onSave={(code) => {
                setFormData(prev => ({ ...prev, patternLockCode: code, patternLockEnabled: true }));
                setIsPatternModalOpen(false);
                toast.success('الگوی جدید با موفقیت ثبت و فعال شد ✨');
              }}
              onCancel={() => setIsPatternModalOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;

