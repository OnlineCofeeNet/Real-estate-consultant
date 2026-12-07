import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { 
  Keyboard, 
  Info, 
  Inbox, 
  MessageSquare, 
  Book, 
  Command, 
  RotateCcw, 
  Check, 
  Copy, 
  Edit2, 
  Search, 
  Phone, 
  PhoneCall, 
  MapPin, 
  Mail, 
  ShieldCheck, 
  Building2, 
  ExternalLink, 
  Clock, 
  CheckCircle2, 
  Bot, 
  ShieldAlert, 
  Sparkles, 
  RefreshCw, 
  Send, 
  Sliders, 
  Navigation, 
  Zap, 
  Smartphone, 
  Globe, 
  Calendar as CalendarIcon,
  ChevronLeft
} from 'lucide-react';
import axios from 'axios';
import moment from 'moment-jalaali';
import { db, useLiveQuery } from '../db/db';
import { SupportTicket } from '../types';
import { toPersianDigits } from '../utils/format';
import { 
  DEFAULT_SHORTCUTS, 
  getEffectiveShortcut, 
  saveCustomShortcut, 
  resetAllShortcuts 
} from '../hooks/useKeyboardShortcuts';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { compactPayload, normalizeOptionalString } from '../utils/payloadNormalizer';

export default function Help() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const settings = useLiveQuery(() => db.settings.get(1));
  const agencyName = settings?.agencyName || 'سامانه جامع مشاورین املاک فراز';
  const agencySlogan = settings?.slogan || 'پیشرو در خدمات نوین ملکی، صداقت و آرامش در معاملات';
  const phone1 = settings?.phone1 || '۰۲۱-۸۸۸۸۹۹۹۹';
  const phone2 = settings?.phone2 || '۰۲۱-۲۲۲۲۳۳۳۳';
  const address = settings?.address || 'تهران، سعادت‌آباد، میدان کاج، بلوار سرو غربی، پلاک ۴۲';
  const email = settings?.email || 'info@faraz-realestate.ir';
  const economicCode = settings?.economicCode || '۴۱۱۵۸۹۶۳۲۵۱۴';
  const nationalId = settings?.nationalId || '۱۰۳۲۰۱۵۸۹۶۲';

  const tickets = useLiveQuery(() => db.tickets?.orderBy('createdAt').reverse().toArray()) || [];

  // Active view tab: 'shortcuts' | 'about' | 'manager_cartable' | 'new_ticket' | 'faq'
  const tabParam = searchParams.get('tab');
  const initialTab = (tabParam as any) || 'shortcuts';
  const [activeTab, setActiveTab] = useState<'shortcuts' | 'about' | 'manager_cartable' | 'new_ticket' | 'faq'>(
    ['shortcuts', 'about', 'manager_cartable', 'new_ticket', 'faq'].includes(initialTab) ? initialTab : 'shortcuts'
  );

  useEffect(() => {
    if (tabParam && ['shortcuts', 'about', 'manager_cartable', 'new_ticket', 'faq'].includes(tabParam)) {
      setActiveTab(tabParam as any);
    }
  }, [tabParam]);

  const switchTab = (tabKey: 'shortcuts' | 'about' | 'manager_cartable' | 'new_ticket' | 'faq') => {
    setActiveTab(tabKey);
    setSearchParams({ tab: tabKey });
  };

  // --- SHORTCUTS TAB STATE ---
  const [shortcutCategory, setShortcutCategory] = useState<'all' | 'actions' | 'navigation' | 'system'>('all');
  const [shortcutSearch, setShortcutSearch] = useState('');
  const debouncedShortcutSearch = useDebounce(shortcutSearch, 300);
  const [editingShortcutId, setEditingShortcutId] = useState<string | null>(null);
  const [recordedCombo, setRecordedCombo] = useState<string>('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const { isLocked, runWithLock } = useSubmitLock();

  const copyToClipboard = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    toast.success(`${fieldName} با موفقیت در حافظه کپی شد`);
    setTimeout(() => setCopiedField(null), 2500);
  };

  const handleStartRecord = (id: string) => {
    setEditingShortcutId(id);
    setRecordedCombo('');
  };

  const handleKeyDownRecord = (e: React.KeyboardEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();

    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push('ctrl');
    if (e.altKey) parts.push('alt');
    if (e.shiftKey) parts.push('shift');

    const keyName = e.key.toLowerCase();
    if (!['control', 'alt', 'shift', 'meta'].includes(keyName)) {
      parts.push(keyName);
    }

    const combo = parts.join('+');
    setRecordedCombo(combo);

    if (parts.length >= 2 || (parts.length === 1 && !['ctrl', 'alt', 'shift'].includes(parts[0]))) {
      saveCustomShortcut(id, combo);
      setEditingShortcutId(null);
      toast.success(`میانبر جدید برای «${DEFAULT_SHORTCUTS.find(s => s.id === id)?.title}» با کلید [${combo.toUpperCase()}] ذخیره شد.`);
    }
  };

  const handleResetShortcuts = () => {
    resetAllShortcuts();
    setEditingShortcutId(null);
    toast.success('تمامی کلیدهای میانبر به حالت پیش‌فرض بازنشانی شدند.');
  };

  const executeShortcutAction = (id: string) => {
    if (id === 'new_contract') navigate('/contracts?action=new');
    else if (id === 'search_quick') {
      const el = document.querySelector('input[type="search"], input[placeholder*="جستجو"]') as HTMLInputElement;
      if (el) el.focus();
      else toast.success('کادر جستجو فعال است');
    }
    else if (id === 'nav_dashboard') navigate('/');
    else if (id === 'nav_properties') navigate('/properties');
    else if (id === 'nav_contracts') navigate('/contracts');
    else if (id === 'nav_customers') navigate('/customers');
    else if (id === 'nav_accounting') navigate('/accounting');
    else if (id === 'nav_correspondence') navigate('/correspondence');
    else if (id === 'nav_smart_matching') navigate('/smart-matching');
    else if (id === 'shortcuts_help') {
      switchTab('shortcuts');
    } else {
      toast.success(`فرمان ${id} اجرا شد.`);
    }
  };

  const formatKeyDisplay = (keyCombo: string) => {
    return keyCombo
      .split('+')
      .map(k => {
        if (k === 'ctrl') return 'Ctrl';
        if (k === 'alt') return 'Alt';
        if (k === 'shift') return 'Shift';
        return k.toUpperCase();
      })
      .join(' + ');
  };

  const filteredShortcuts = DEFAULT_SHORTCUTS.filter(item => {
    const matchesCategory = shortcutCategory === 'all' || item.category === shortcutCategory;
    const matchesSearch = !debouncedShortcutSearch || 
      item.title.includes(debouncedShortcutSearch) || 
      item.description.includes(debouncedShortcutSearch) ||
      getEffectiveShortcut(item.id).includes(debouncedShortcutSearch.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // --- TICKETS & CARTABLE STATE ---
  const [ticketSearch, setTicketSearch] = useState('');
  const debouncedTicketSearch = useDebounce(ticketSearch, 300);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [ticketForm, setTicketForm] = useState<{
    senderName: string;
    senderPhone: string;
    senderPlatform: 'web' | 'telegram' | 'bale' | 'rubika' | 'email';
    subject: string;
    message: string;
    category: 'contract' | 'property' | 'payment' | 'general' | 'technical';
  }>({
    senderName: '',
    senderPhone: '',
    senderPlatform: 'web',
    subject: '',
    message: '',
    category: 'general'
  });
  const [isSubmittingTicket, setIsSubmittingTicket] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [editedReply, setEditedReply] = useState<string>('');
  const [selectedTone, setSelectedTone] = useState<'formal' | 'friendly' | 'short'>('formal');
  const [dispatchPlatform, setDispatchPlatform] = useState<'telegram' | 'bale' | 'rubika' | 'email'>('bale');
  const [isDispatching, setIsDispatching] = useState(false);

  const pendingCount = tickets.filter(t => t.status === 'pending_manager').length;
  const approvedCount = tickets.filter(t => t.status === 'approved_sent').length;

  const filteredTickets = tickets.filter(t => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (debouncedTicketSearch) {
      const q = debouncedTicketSearch.toLowerCase();
      const matchSub = t.subject?.toLowerCase().includes(q);
      const matchMsg = t.message?.toLowerCase().includes(q);
      const matchSender = t.senderName?.toLowerCase().includes(q);
      const matchPhone = t.senderPhone?.includes(q);
      if (!matchSub && !matchMsg && !matchSender && !matchPhone) return false;
    }
    return true;
  });

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    return runWithLock('submit-ticket', async () => {
      if (!ticketForm.senderName.trim() || !ticketForm.message.trim()) {
        toast.error('لطفاً نام فرستنده و متن پیام را وارد کنید.');
        return;
      }

      setIsSubmittingTicket(true);
      const toastId = toast.loading('هوش مصنوعی در حال تحلیل پیام بر اساس داده‌های نرم‌افزار و آماده‌سازی پیشنهاد به مدیر...');
      const ticketNumber = `تیکت-${moment().format('jYYjMM')}-${Math.floor(100 + Math.random() * 900)}`;

      try {
        const aiPayload = compactPayload({
          ticketNumber,
          senderName: ticketForm.senderName.trim(),
          senderPhone: normalizeOptionalString(ticketForm.senderPhone),
          senderPlatform: ticketForm.senderPlatform,
          category: ticketForm.category,
          message: ticketForm.message.trim(),
          agencyName: normalizeOptionalString(agencyName)
        });
        const aiRes = await axios.post('/api/ai/analyze-ticket', aiPayload);

        const analysisData = aiRes.data;

        const newTicket: SupportTicket = {
          ticketNumber,
          agencyId: settings?.agencyId || 'default',
          senderName: ticketForm.senderName.trim(),
          senderPhone: normalizeOptionalString(ticketForm.senderPhone) || '',
          senderPlatform: ticketForm.senderPlatform,
          subject: normalizeOptionalString(ticketForm.subject) || `درخواست شماره ${ticketNumber}`,
          message: ticketForm.message.trim(),
          category: ticketForm.category,
          aiAnalysis: analysisData?.aiAnalysis || 'پیام توسط هوش مصنوعی بررسی شد.',
          aiSuggestedReply: analysisData?.aiSuggestedReply || 'پاسخ پیشنهادی آماده شد.',
          aiDraftOptions: analysisData?.aiDraftOptions || {
            formal: analysisData?.aiSuggestedReply || '',
            friendly: `با سلام و احترام خدمت شما ${ticketForm.senderName.trim()} گرامی، پیام شما بررسی گردید. با احترام، ${agencyName}`,
            short: `با سلام، پیام شما دریافت شد و در دست اقدام است. با تشکر، ${agencyName}`
          },
          aiModelUsed: analysisData?.model || 'gemini',
          status: 'pending_manager',
          createdAt: Date.now()
        };

        await db.tickets.add(newTicket);
        toast.success(
          'پیام توسط هوش مصنوعی بررسی شد و پاسخ پیشنهادی منحصراً جهت بررسی و تایید به کارتابل مدیر املاک ارسال گردید.',
          { id: toastId, duration: 6000 }
        );

        setTicketForm({
          senderName: '',
          senderPhone: '',
          senderPlatform: 'web',
          subject: '',
          message: '',
          category: 'general'
        });

        switchTab('manager_cartable');
        setSelectedTicket(newTicket);
        setEditedReply(newTicket.aiDraftOptions?.formal || newTicket.aiSuggestedReply || '');
      } catch (err: any) {
        toast.error(`خطا در ثبت و تحلیل تیکت: ${err.message}`, { id: toastId });
      } finally {
        setIsSubmittingTicket(false);
      }
    });
  };

  const handleSelectTicket = (t: SupportTicket) => {
    setSelectedTicket(t);
    const defaultText = (t.aiDraftOptions && t.aiDraftOptions[selectedTone]) || t.aiSuggestedReply || '';
    setEditedReply(t.managerApprovedReply || defaultText);
  };

  const handleToneChange = (tone: 'formal' | 'friendly' | 'short') => {
    setSelectedTone(tone);
    if (selectedTicket?.aiDraftOptions) {
      setEditedReply(selectedTicket.aiDraftOptions[tone]);
    }
  };

  const handleApproveAndDispatch = () => runWithLock('dispatch-ticket', async () => {
    if (!selectedTicket) return;
    if (!editedReply.trim()) {
      toast.error('متن پاسخ خالی است.');
      return;
    }

    const recipient = normalizeOptionalString(selectedTicket.senderPhone) || normalizeOptionalString(selectedTicket.senderName);
    if (!recipient) {
      toast.error('شماره یا شناسه گیرنده جهت ارسال یافت نشد.');
      return;
    }

    setIsDispatching(true);
    const toastId = toast.loading(`در حال تأیید و ارسال پاسخ مدیر به کاربر از طریق ${dispatchPlatform === 'bale' ? 'بله' : dispatchPlatform === 'telegram' ? 'تلگرام' : dispatchPlatform === 'rubika' ? 'روبیکا' : 'ایمیل'}...`);

    try {
      const res = await axios.post('/api/support/approve-and-send', compactPayload({
        ticketId: selectedTicket.id,
        ticketNumber: selectedTicket.ticketNumber,
        recipientContact: recipient,
        platform: dispatchPlatform,
        replyMessage: editedReply.trim(),
        managerNote: 'تایید شده توسط مدیریت املاک'
      }));

      if (res.data?.success) {
        if (selectedTicket.id) {
          await db.tickets.update(selectedTicket.id, {
            status: 'approved_sent',
            managerApprovedReply: editedReply.trim(),
            sentVia: dispatchPlatform,
            resolvedAt: Date.now()
          });
        }
        toast.success(`پاسخ با موفقیت به کاربر ارسال شد و وضعیت تیکت به «تایید و ارسال شده» تغییر یافت.`, { id: toastId });
        setSelectedTicket(prev => prev ? ({ ...prev, status: 'approved_sent', managerApprovedReply: editedReply.trim() }) : null);
      } else {
        toast.error(res.data?.error || 'خطا در ارسال پیام به کاربر. توکن ربات را در تنظیمات بررسی کنید.', { id: toastId });
      }
    } catch (err: any) {
      toast.error(`خطا در ارسال: ${err.message}`, { id: toastId });
    } finally {
      setIsDispatching(false);
    }
  });

  return (
    <div className="space-y-6 animate-in fade-in pb-20" dir="rtl">
      
      {/* Top Hero Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-5 sm:p-7 text-white shadow-xl relative overflow-hidden">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shadow-inner shrink-0">
              <Book size={30} className="text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-2xl font-black">مرکز راهنما، کلیدهای میانبر و تماس</h1>
                <span className="bg-indigo-500/20 text-indigo-300 text-xs px-2.5 py-0.5 rounded-full border border-indigo-500/30 font-bold">
                  پشتیبانی و آموزش جامع
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
                دسترسی یکپارچه به کلیدهای میانبر سریع کیبورد، اطلاعات درباره و تماس با ما، سوالات متداول و سامانه تیکتینگ
              </p>
            </div>
          </div>

          {/* Quick Counter Badges */}
          <div className="flex items-center gap-2">
            <div className="bg-amber-500/20 border border-amber-500/30 text-amber-300 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
              <Clock size={14} />
              <span>کارتابل مدیر: {toPersianDigits(pendingCount)}</span>
            </div>
            <Link
              to="/settings"
              className="bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-white/10"
            >
              <Sliders size={14} />
              <span>تنظیمات سامانه</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Main Tabs Navigation Header */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3 overflow-x-auto text-xs sm:text-sm font-bold scrollbar-none">
        
        {/* TAB 1: KEYBOARD SHORTCUTS */}
        <button
          type="button"
          onClick={() => switchTab('shortcuts')}
          className={`px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all shrink-0 cursor-pointer ${
            activeTab === 'shortcuts'
              ? 'bg-purple-600 text-white shadow-md shadow-purple-600/25 font-black'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Keyboard size={17} className={activeTab === 'shortcuts' ? 'text-white' : 'text-purple-600'} />
          <span>کلیدهای میانبر و فرمان‌های سریع</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
            activeTab === 'shortcuts' ? 'bg-purple-700 text-purple-200' : 'bg-purple-50 text-purple-700'
          }`}>
            Ctrl+K
          </span>
        </button>

        {/* TAB 2: ABOUT & CONTACT US */}
        <button
          type="button"
          onClick={() => switchTab('about')}
          className={`px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all shrink-0 cursor-pointer ${
            activeTab === 'about'
              ? 'bg-teal-600 text-white shadow-md shadow-teal-600/25 font-black'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Building2 size={17} className={activeTab === 'about' ? 'text-white' : 'text-teal-600'} />
          <span>درباره و تماس با ما</span>
        </button>

        {/* TAB 3: MANAGER CARTABLE */}
        <button
          type="button"
          onClick={() => switchTab('manager_cartable')}
          className={`px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all shrink-0 cursor-pointer ${
            activeTab === 'manager_cartable'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25 font-black'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Inbox size={17} className={activeTab === 'manager_cartable' ? 'text-white' : 'text-indigo-600'} />
          <span>کارتابل تایید مدیر املاک</span>
          {pendingCount > 0 && (
            <span className="bg-amber-400 text-slate-900 px-2 py-0.2 rounded-full font-mono text-xs font-black">
              {toPersianDigits(pendingCount)}
            </span>
          )}
        </button>

        {/* TAB 4: NEW TICKET */}
        <button
          type="button"
          onClick={() => switchTab('new_ticket')}
          className={`px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all shrink-0 cursor-pointer ${
            activeTab === 'new_ticket'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25 font-black'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <MessageSquare size={17} className={activeTab === 'new_ticket' ? 'text-white' : 'text-indigo-600'} />
          <span>ثبت پیام / تیکت جدید</span>
        </button>

        {/* TAB 5: FAQ */}
        <button
          type="button"
          onClick={() => switchTab('faq')}
          className={`px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all shrink-0 cursor-pointer ${
            activeTab === 'faq'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25 font-black'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Book size={17} className={activeTab === 'faq' ? 'text-white' : 'text-indigo-600'} />
          <span>سوالات متداول و آموزش</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* TAB 1 CONTENT: KEYBOARD SHORTCUTS & QUICK COMMANDS */}
      {/* ============================================================== */}
      {activeTab === 'shortcuts' && (
        <div className="space-y-5 animate-in fade-in">
          
          {/* Quick Intro Card */}
          <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-sky-50 rounded-2xl p-4 sm:p-5 border border-purple-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold text-lg shadow-sm shrink-0">
                <Keyboard size={24} />
              </div>
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900">
                  کلیدهای میانبر سریع و فرمان‌های صفحه کلید
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  جهت تسریع ثبت قراردادها، جستجوی فایل‌ها، باز و بسته کردن منوها و ناوبری بدون نیاز به ماوس
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleResetShortcuts}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <RotateCcw size={14} />
                <span>بازنشانی به پیش‌فرض کارخانه</span>
              </button>
            </div>
          </div>

          {/* Search & Category Filter Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="جستجو در نام یا کلید میانبر (مثال: قرارداد، alt، جستجو)..."
                value={shortcutSearch}
                onChange={e => setShortcutSearch(e.target.value)}
                className="w-full pr-10 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-purple-500/30 outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto text-xs">
              <button
                type="button"
                onClick={() => setShortcutCategory('all')}
                className={`px-3 py-1.5 rounded-xl font-bold transition ${
                  shortcutCategory === 'all'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                همه ({DEFAULT_SHORTCUTS.length})
              </button>
              <button
                type="button"
                onClick={() => setShortcutCategory('actions')}
                className={`px-3 py-1.5 rounded-xl font-bold transition ${
                  shortcutCategory === 'actions'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                عملیاتی و قراردادها
              </button>
              <button
                type="button"
                onClick={() => setShortcutCategory('navigation')}
                className={`px-3 py-1.5 rounded-xl font-bold transition ${
                  shortcutCategory === 'navigation'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                ناوبری صفحات
              </button>
              <button
                type="button"
                onClick={() => setShortcutCategory('system')}
                className={`px-3 py-1.5 rounded-xl font-bold transition ${
                  shortcutCategory === 'system'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                سیستم و منوها
              </button>
            </div>
          </div>

          {/* Shortcuts Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredShortcuts.map((item) => {
              const currentCombo = getEffectiveShortcut(item.id);
              const isRecording = editingShortcutId === item.id;

              return (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-xs sm:text-sm text-slate-800">
                        {item.title}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                        item.category === 'actions' ? 'bg-amber-100 text-amber-900 border border-amber-200' :
                        item.category === 'navigation' ? 'bg-sky-100 text-sky-900 border border-sky-200' :
                        'bg-purple-100 text-purple-900 border border-purple-200'
                      }`}>
                        {item.category === 'actions' ? 'عملیات' : item.category === 'navigation' ? 'ناوبری' : 'سیستم'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  {/* Key Combo Display or Key Recording Field */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    {isRecording ? (
                      <div
                        tabIndex={0}
                        onKeyDown={(e) => handleKeyDownRecord(e, item.id)}
                        className="flex-1 bg-amber-50 border-2 border-dashed border-amber-500 text-amber-950 p-2 rounded-xl text-center font-mono text-xs font-bold animate-pulse focus:outline-none"
                      >
                        {recordedCombo ? formatKeyDisplay(recordedCombo) : 'کلید جدید را بفشارید...'}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <kbd className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-emerald-300 font-mono font-bold text-xs shadow-xs border border-slate-700 tracking-wider">
                          {formatKeyDisplay(currentCombo)}
                        </kbd>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      {isRecording ? (
                        <button
                          type="button"
                          onClick={() => setEditingShortcutId(null)}
                          className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg text-xs"
                        >
                          انصراف
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => executeShortcutAction(item.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[11px] transition flex items-center gap-1 cursor-pointer"
                            title="اجرای فوری این فرمان"
                          >
                            <Zap size={13} className="text-emerald-600" />
                            <span>اجرا</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartRecord(item.id)}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-purple-600 hover:bg-purple-50 transition border border-transparent hover:border-purple-200 cursor-pointer"
                            title="تغییر کلید میانبر"
                          >
                            <Edit2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Guide on Keyboard usage */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 leading-relaxed space-y-2">
            <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
              <span>💡 نکات کاربردی استفاده از کلیدهای میانبر در سامانه املاک:</span>
            </h4>
            <ul className="list-disc pr-5 space-y-1">
              <li>کلید <strong>Ctrl + N</strong> در هر لحظه فرم ثبت قرارداد جدید و فاکتور را باز می‌کند.</li>
              <li>کلید <strong>Ctrl + F</strong> تمرکز اشاره‌گر را مستقیماً روی فیلد جستجوی صفحه قرار می‌دهد.</li>
              <li>کلید <strong>Alt + P</strong> دسترسی آنی به بایگانی املاک و فایل‌ها را میسر می‌سازد.</li>
              <li>کلید <strong>Alt + C</strong> فهرست قراردادهای صادرشده را فوراً باز می‌کند.</li>
              <li>کلید <strong>Ctrl + B</strong> نوار منوی کناری را باز یا جمع می‌کند تا فضای کار وسیع‌تری در اختیار داشته باشید.</li>
            </ul>
          </div>

        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2 CONTENT: ABOUT & CONTACT US */}
      {/* ============================================================== */}
      {activeTab === 'about' && (
        <div className="space-y-6 animate-in fade-in">
          
          {/* Agency Showcase Card */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
            <div className="flex flex-col md:flex-row items-center justify-between gap-6 relative z-10">
              <div className="flex items-center gap-5">
                <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-teal-500 to-emerald-400 p-1 shadow-lg flex items-center justify-center shrink-0">
                  <div className="w-full h-full bg-slate-900/90 rounded-[22px] flex items-center justify-center font-bold text-3xl text-emerald-400">
                    {agencyName.charAt(0)}
                  </div>
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/20 text-teal-300 text-xs font-semibold mb-2 border border-teal-500/30">
                    <ShieldCheck size={14} /> مشاور املاک دارای پروانه رسمی و معتبر
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-white">{agencyName}</h2>
                  <p className="text-slate-300 text-xs sm:text-sm mt-1 max-w-xl leading-relaxed">{agencySlogan}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Link
                  to="/settings"
                  className="bg-white/10 hover:bg-white/20 text-white px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 backdrop-blur-sm transition-all border border-white/10"
                >
                  <Sliders size={15} />
                  <span>ویرایش مشخصات در تنظیمات</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Contact Details Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Column 1 & 2: Direct Contact Lines & Address */}
            <div className="lg:col-span-2 space-y-4">
              <div className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="font-extrabold text-sm sm:text-base text-slate-800 flex items-center gap-2">
                    <PhoneCall size={18} className="text-teal-600" />
                    <span>خطوط تماس و نشانی رسمی آژانس املاک</span>
                  </h3>
                  <span className="text-[11px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full font-bold">
                    پاسخگویی: ۹:۰۰ الی ۲۱:۰۰
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Phone 1 */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                        <Phone size={18} />
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 font-medium">تلفن ثابت (خط ۱)</p>
                        <a href={`tel:${phone1}`} className="text-sm font-bold text-slate-800 hover:text-teal-600 font-mono">
                          {phone1}
                        </a>
                      </div>
                    </div>
                    <button
                      onClick={() => copyToClipboard(phone1, 'تلفن ثابت ۱')}
                      className="p-1.5 text-slate-400 hover:text-teal-600 rounded-lg hover:bg-slate-200/50"
                      title="کپی شماره"
                    >
                      {copiedField === 'تلفن ثابت ۱' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                    </button>
                  </div>

                  {/* Phone 2 */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                        <Phone size={18} />
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 font-medium">تلفن ثابت (خط ۲)</p>
                        <a href={`tel:${phone2}`} className="text-sm font-bold text-slate-800 hover:text-teal-600 font-mono">
                          {phone2}
                        </a>
                      </div>
                    </div>
                    <button
                      onClick={() => copyToClipboard(phone2, 'تلفن ثابت ۲')}
                      className="p-1.5 text-slate-400 hover:text-teal-600 rounded-lg hover:bg-slate-200/50"
                      title="کپی شماره"
                    >
                      {copiedField === 'تلفن ثابت ۲' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                    </button>
                  </div>

                  {/* Email */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                        <Mail size={18} />
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 font-medium">پست الکترونیک رسمی</p>
                        <a href={`mailto:${email}`} className="text-xs font-bold text-slate-800 hover:text-indigo-600 font-mono">
                          {email}
                        </a>
                      </div>
                    </div>
                    <button
                      onClick={() => copyToClipboard(email, 'ایمیل')}
                      className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-200/50"
                      title="کپی ایمیل"
                    >
                      {copiedField === 'ایمیل' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                    </button>
                  </div>

                  {/* Economic Code / National ID */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                        <ShieldCheck size={18} />
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 font-medium">کد اقتصادی / شناسه ملی</p>
                        <span className="text-xs font-bold text-slate-800 font-mono">
                          {economicCode}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => copyToClipboard(economicCode, 'کد اقتصادی')}
                      className="p-1.5 text-slate-400 hover:text-amber-700 rounded-lg hover:bg-slate-200/50"
                      title="کپی کد اقتصادی"
                    >
                      {copiedField === 'کد اقتصادی' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                    </button>
                  </div>

                  {/* Address (Full Span) */}
                  <div className="sm:col-span-2 p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                        <MapPin size={18} />
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 font-medium">نشانی دفتر املاک</p>
                        <p className="text-xs font-bold text-slate-800 mt-0.5 leading-relaxed">
                          {address}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => copyToClipboard(address, 'نشانی دفتر')}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-200/50 shrink-0"
                      title="کپی آدرس"
                    >
                      {copiedField === 'نشانی دفتر' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Column 3: Messenger Channels & Software Specs */}
            <div className="space-y-4">
              <div className="bg-white rounded-3xl p-5 shadow-xs border border-slate-200 space-y-4 text-xs">
                <h4 className="font-extrabold text-slate-900 border-b border-slate-100 pb-2.5 flex items-center gap-2">
                  <Smartphone size={16} className="text-indigo-600" />
                  <span>کانال‌های ارتباطی و پیام‌رسان‌ها</span>
                </h4>

                <div className="space-y-2">
                  <div className="p-3 bg-sky-50 rounded-xl border border-sky-100 flex items-center justify-between">
                    <span className="font-bold text-sky-900">پیام‌رسان بله (Bale)</span>
                    <span className="text-[11px] text-sky-700 font-mono">@bale_bot</span>
                  </div>
                  <div className="p-3 bg-purple-50 rounded-xl border border-purple-100 flex items-center justify-between">
                    <span className="font-bold text-purple-900">پیام‌رسان روبیکا (Rubika)</span>
                    <span className="text-[11px] text-purple-700 font-mono">@rubika_bot</span>
                  </div>
                  <div className="p-3 bg-blue-50 rounded-xl border border-blue-100 flex items-center justify-between">
                    <span className="font-bold text-blue-900">کانال تلگرام (Telegram)</span>
                    <span className="text-[11px] text-blue-700 font-mono">@agency_telegram</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2 text-slate-500 text-[11px] leading-relaxed">
                  <div className="flex items-center gap-1.5 text-emerald-700 font-bold">
                    <ShieldCheck size={14} />
                    <span>معماری پایگاه داده محلی Dexie IndexedDB (کاملاً آفلاین و ایمن)</span>
                  </div>
                  <div>
                    تمامی اطلاعات پرونده‌ها، متقاضیان، قراردادها و چک‌ها به صورت محلی در مرورگر ذخیره شده و هیچ‌گونه وابستگی به سرور خارجی ندارد.
                  </div>
                </div>
              </div>
            </div>

          </div>

        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3 CONTENT: MANAGER CARTABLE */}
      {/* ============================================================== */}
      {activeTab === 'manager_cartable' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-in fade-in">
          
          {/* Left Column: Tickets List */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-slate-800 text-sm flex items-center gap-2">
                <Inbox size={17} className="text-indigo-600" />
                <span>پیام‌های کاربران و درخواست‌ها</span>
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                {toPersianDigits(filteredTickets.length)} پیام
              </span>
            </div>

            <div className="space-y-2">
              <div className="relative">
                <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="جستجو در پیام‌ها، نام فرستنده یا شماره..."
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 py-1 rounded-lg border transition-all ${
                    statusFilter === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  همه
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('pending_manager')}
                  className={`px-2.5 py-1 rounded-lg border transition-all ${
                    statusFilter === 'pending_manager' ? 'bg-amber-500 text-white border-amber-500' : 'bg-amber-50 text-amber-900 border-amber-200'
                  }`}
                >
                  نیازمند تایید مدیر ({toPersianDigits(pendingCount)})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('approved_sent')}
                  className={`px-2.5 py-1 rounded-lg border transition-all ${
                    statusFilter === 'approved_sent' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  }`}
                >
                  تایید و ارسال شده ({toPersianDigits(approvedCount)})
                </button>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
              {filteredTickets.length > 0 ? (
                filteredTickets.map(t => {
                  const isSelected = selectedTicket?.id === t.id;
                  const isPending = t.status === 'pending_manager';

                  return (
                    <div
                      key={t.id || t.ticketNumber}
                      onClick={() => handleSelectTicket(t)}
                      className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                        isSelected 
                          ? 'bg-indigo-50/80 border-indigo-400 shadow-sm' 
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-xs text-slate-800 tracking-tight">
                          {t.senderName}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                          isPending ? 'bg-amber-100 text-amber-900 border border-amber-200' : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                        }`}>
                          {isPending ? 'نیازمند تایید مدیر' : 'ارسال شده'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                        {t.message}
                      </p>

                      <div className="mt-2.5 pt-2 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-mono text-[10px]">{toPersianDigits(t.ticketNumber)}</span>
                        <span className="bg-white px-2 py-0.5 rounded-md border border-slate-200 text-[10px]">
                          منبع: {t.senderPlatform === 'bale' ? 'بله' : t.senderPlatform === 'rubika' ? 'روبیکا' : t.senderPlatform === 'telegram' ? 'تلگرام' : 'تیکت نرم‌افزار'}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-12 text-slate-400 text-xs">
                  پیامی در این دسته‌بندی یافت نشد.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: AI Analysis & Manager Review Area */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
            {selectedTicket ? (
              <div className="space-y-5 animate-in fade-in">
                <div className="border-b border-slate-100 pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200 font-bold">
                        {selectedTicket.ticketNumber}
                      </span>
                      <h2 className="text-base font-extrabold text-slate-900 mt-1.5">
                        {selectedTicket.subject}
                      </h2>
                    </div>

                    <div className="text-left text-xs">
                      <span className="text-slate-500 block text-[11px]">فرستنده:</span>
                      <strong className="text-slate-800">{selectedTicket.senderName}</strong>
                      {selectedTicket.senderPhone && (
                        <span className="block font-mono text-slate-600 text-[11px]">{toPersianDigits(selectedTicket.senderPhone)}</span>
                      )}
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 mt-3 text-xs leading-relaxed text-slate-800">
                    <span className="text-[11px] font-bold text-slate-500 block mb-1">متن اصلی پیام کاربر / مشتری:</span>
                    <p className="whitespace-pre-line">{selectedTicket.message}</p>
                  </div>
                </div>

                {/* AI Analysis Box */}
                <div className="bg-gradient-to-br from-indigo-950 to-slate-900 text-white rounded-2xl p-4 sm:p-5 space-y-3 shadow-md">
                  <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-indigo-500/30 text-indigo-300 flex items-center justify-center">
                        <Sparkles size={16} />
                      </div>
                      <span className="font-extrabold text-xs sm:text-sm text-indigo-300">
                        تحلیل هوش مصنوعی بر اساس اطلاعات سیستم
                      </span>
                    </div>
                    <span className="text-[10px] bg-indigo-500/20 text-indigo-200 px-2 py-0.5 rounded-md border border-indigo-500/30 font-mono">
                      تایید اختصاصی مدیر
                    </span>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">
                    {selectedTicket.aiAnalysis || 'هوش مصنوعی اطلاعات پیام را بررسی کرده و راهکار متناسب تدوین نموده است.'}
                  </p>
                </div>

                {/* 3 AI Draft Tone Options */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-xs text-slate-800 flex items-center gap-1.5">
                      <Sparkles size={15} className="text-indigo-600" />
                      <span>۳ پیشنهاد پاسخ هوش مصنوعی جهت بازبینی مدیر:</span>
                    </span>
                    <span className="text-[10px] text-indigo-600 font-bold">لحن مورد نظر را انتخاب و در صورت نیاز ویرایش کنید</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1 rounded-xl text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => handleToneChange('formal')}
                      className={`py-2 rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer ${
                        selectedTone === 'formal' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      <span>🏢 رسمی و اداری</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToneChange('friendly')}
                      className={`py-2 rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer ${
                        selectedTone === 'friendly' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      <span>🤝 صمیمانه و گرم</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToneChange('short')}
                      className={`py-2 rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer ${
                        selectedTone === 'short' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      <span>⚡ کوتاه و پیامکی</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      متن پاسخ نهایی مدیر املاک (قابل ویرایش):
                    </label>
                    <textarea
                      rows={5}
                      value={editedReply}
                      onChange={(e) => setEditedReply(e.target.value)}
                      className="w-full p-3 bg-slate-50 border border-slate-300 rounded-2xl text-xs leading-relaxed focus:bg-white focus:ring-2 focus:ring-indigo-500/30"
                      placeholder="متن پاسخ نهایی مدیر..."
                    />
                  </div>
                </div>

                {/* Dispatch Controls */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-700">ارسال پاسخ از طریق:</span>
                      <select
                        value={dispatchPlatform}
                        onChange={(e) => setDispatchPlatform(e.target.value as any)}
                        className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800"
                      >
                        <option value="bale">پیام‌رسان بله (Bale)</option>
                        <option value="telegram">پیام‌رسان تلگرام (Telegram)</option>
                        <option value="rubika">پیام‌رسان روبیکا (Rubika)</option>
                        <option value="email">ایمیل رسمی املاک</option>
                      </select>
                    </div>

                    <div className="text-[11px] text-slate-500">
                      گیرنده: <strong>{selectedTicket.senderPhone || selectedTicket.senderName}</strong>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isDispatching || isLocked('dispatch-ticket')}
                      onClick={handleApproveAndDispatch}
                      className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-extrabold text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isDispatching ? (
                        <>
                          <RefreshCw size={15} className="animate-spin" />
                          <span>در حال ارسال پیام تأیید شده...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={16} />
                          <span>تایید مدیر و ارسال فوری به کاربر</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(editedReply);
                        toast.success('متن پاسخ کپی شد.');
                      }}
                      className="px-4 py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Copy size={15} />
                      <span>کپی</span>
                    </button>
                  </div>
                </div>

              </div>
            ) : (
              <div className="h-96 flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-2">
                <Bot size={44} className="text-slate-300" />
                <h4 className="font-bold text-sm text-slate-600">یک پیام را از لیست سمت راست انتخاب کنید</h4>
                <p className="text-xs max-w-sm">
                  پس از انتخاب پیام، تحلیل هوش مصنوعی و پیشنهادات پاسخ نمایش داده خواهد شد تا پس از بررسی مدیر، برای کاربر ارسال گردد.
                </p>
              </div>
            )}
          </div>

        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 4 CONTENT: NEW TICKET FORM */}
      {/* ============================================================== */}
      {activeTab === 'new_ticket' && (
        <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-5 animate-in fade-in">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="font-extrabold text-base text-slate-800 flex items-center gap-2">
              <MessageSquare size={18} className="text-indigo-600" />
              <span>ثبت پیام، درخواست یا تیکت پشتیبانی جدید</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              پیام بلافاصله توسط هوش مصنوعی بر اساس اطلاعات سیستم تحلیل و پاسخ مناسب جهت تایید برای مدیر املاک ارسال خواهد شد.
            </p>
          </div>

          <form onSubmit={handleSubmitTicket} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-700 font-bold mb-1">نام و نام خانوادگی متقاضی / کاربر:</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: آقای مهندس رضایی"
                  value={ticketForm.senderName}
                  onChange={e => setTicketForm(p => ({ ...p, senderName: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">شماره تماس یا شناسه چت:</label>
                <input
                  type="text"
                  placeholder="0912... یا Chat ID"
                  value={ticketForm.senderPhone}
                  onChange={e => setTicketForm(p => ({ ...p, senderPhone: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-700 font-bold mb-1">پلتفرم ورودی پیام:</label>
                <select
                  value={ticketForm.senderPlatform}
                  onChange={e => setTicketForm(p => ({ ...p, senderPlatform: e.target.value as any }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                >
                  <option value="web">تیکت درون نرم‌افزار</option>
                  <option value="bale">ربات بله (Bale)</option>
                  <option value="telegram">ربات تلگرام (Telegram)</option>
                  <option value="rubika">ربات روبیکا (Rubika)</option>
                  <option value="email">ایمیل</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">دسته‌بندی موضوعی:</label>
                <select
                  value={ticketForm.category}
                  onChange={e => setTicketForm(p => ({ ...p, category: e.target.value as any }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                >
                  <option value="general">عمومی و مشاوره ملک</option>
                  <option value="contract">قرارداد، قولنامه و کد رهگیری</option>
                  <option value="property">فایلینگ و خرید/فروش/رهن</option>
                  <option value="payment">مسائل مالی، کمیسیون و چک</option>
                  <option value="technical">پشتیبانی فنی نرم‌افزار</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">موضوع تیکت:</label>
              <input
                type="text"
                placeholder="عنوان مختصر سوال یا درخواست..."
                value={ticketForm.subject}
                onChange={e => setTicketForm(p => ({ ...p, subject: e.target.value }))}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">شرح کامل پیام / سوال:</label>
              <textarea
                rows={5}
                required
                placeholder="متن پیام خود را به دقت بنویسید..."
                value={ticketForm.message}
                onChange={e => setTicketForm(p => ({ ...p, message: e.target.value }))}
                className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl leading-relaxed"
              />
            </div>

            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-amber-900 text-xs flex items-center gap-2">
              <ShieldAlert size={16} className="text-amber-700 shrink-0" />
              <span>
                <strong>توجه امنیتی:</strong> طبق تنظیمات، پاسخ‌های هوش مصنوعی مستقیماً به کاربر ارسال نخواهد شد و ابتدا در کارتابل مدیر املاک قرار می‌گیرد تا پس از تایید مدیر، ارسال شود.
              </span>
            </div>

            <button
              type="submit"
              disabled={isSubmittingTicket || isLocked('submit-ticket')}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-extrabold text-xs flex items-center justify-center gap-2 shadow-md shadow-indigo-600/25 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmittingTicket ? (
                <>
                  <RefreshCw size={15} className="animate-spin" />
                  <span>در حال بررسی هوشمند پیام با هوش مصنوعی...</span>
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  <span>ثبت پیام و تحلیل توسط هوش مصنوعی</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 5 CONTENT: FAQ & USER GUIDE */}
      {/* ============================================================== */}
      {activeTab === 'faq' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in fade-in">
          <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 space-y-4">
            <h3 className="text-sm font-extrabold border-b border-slate-100 pb-3 text-emerald-700 flex items-center gap-2">
              <Book size={18} />
              <span>راهنمای کاربری و امکانات نرم‌افزار</span>
            </h3>

            <div className="space-y-3 text-xs text-slate-600">
              <details className="bg-slate-50 p-3.5 rounded-xl cursor-pointer border border-slate-200 open:bg-emerald-50 open:border-emerald-200">
                <summary className="font-bold text-slate-800 outline-none">ماشین‌حساب تخصصی کمیسیون چگونه کار می‌کند؟</summary>
                <p className="mt-2 leading-relaxed">
                  با کلیک روی دکمه «ماشین‌حساب» در بالای نرم‌افزار، می‌توانید ثمن معامله یا مبلغ رهن و اجاره را وارد کنید تا کمیسیون هر طرف، مالیات بر ارزش افزوده و سود خالص املاک به صورت خودکار محاسبه و در فاکتور درج گردد.
                </p>
              </details>

              <details className="bg-slate-50 p-3.5 rounded-xl cursor-pointer border border-slate-200 open:bg-emerald-50 open:border-emerald-200">
                <summary className="font-bold text-slate-800 outline-none">نحوه استفاده از کلیدهای میانبر سریع</summary>
                <p className="mt-2 leading-relaxed">
                  در همین بخش راهنما، تب «کلیدهای میانبر و فرمان‌های سریع» را انتخاب نمایید تا تمامی کلیدهای تعریف شده را مشاهده و حتی با فشردن کلید جدید، آن را شخصی‌سازی کنید. همچنین با زدن Ctrl + N می‌توانید در هر لحظه فرم قرارداد جدید را باز کنید.
                </p>
              </details>

              <details className="bg-slate-50 p-3.5 rounded-xl cursor-pointer border border-slate-200 open:bg-emerald-50 open:border-emerald-200">
                <summary className="font-bold text-slate-800 outline-none">تغییر چیدمان منوها (کشویی راست، چپ، پایین، بالا)</summary>
                <p className="mt-2 leading-relaxed">
                  در بخش «تنظیمات»، منوی سامانه را می‌توانید بین ۴ حالت منوی پایین، منوی کشویی سمت چپ، منوی کشویی سمت راست و منوی بالای صفحه تغییر دهید تا مطابق سلیقه شما چیده شود.
                </p>
              </details>

              <details className="bg-slate-50 p-3.5 rounded-xl cursor-pointer border border-slate-200 open:bg-emerald-50 open:border-emerald-200">
                <summary className="font-bold text-slate-800 outline-none">اطلاعات تماس و نشانی آژانس املاک</summary>
                <p className="mt-2 leading-relaxed">
                  در تب «درباره و تماس با ما»، تلفن‌های ثابت، همراه، نشانی دفتر، کد اقتصادی، شناسه ملی و کانال‌های ارتباطی پیام‌رسان‌ها قابل مشاهده و کپی آسان است.
                </p>
              </details>
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 space-y-4">
            <h3 className="text-sm font-extrabold border-b border-slate-100 pb-3 text-indigo-700 flex items-center gap-2">
              <Bot size={18} />
              <span>فرآیند هوش مصنوعی و ربات‌های پیام‌رسان</span>
            </h3>

            <div className="space-y-3 text-xs text-slate-600">
              <details className="bg-slate-50 p-3.5 rounded-xl cursor-pointer border border-slate-200 open:bg-indigo-50 open:border-indigo-200">
                <summary className="font-bold text-slate-800 outline-none">چرا پاسخ‌های هوش مصنوعی مستقیماً به کاربر فرستاده نمی‌شود؟</summary>
                <p className="mt-2 leading-relaxed">
                  به دلیل اهمیت حقوقی و حساسیت معاملات ملکی، پاسخ‌های هوش مصنوعی ابتدا با ۳ لحن مختلف تدوین شده و در «کارتابل مدیر املاک» قرار می‌گیرد. مدیر املاک می‌تواند متن را بازبینی یا ویرایش کرده و با تایید وی، پیام به کاربر ارسال شود.
                </p>
              </details>

              <details className="bg-slate-50 p-3.5 rounded-xl cursor-pointer border border-slate-200 open:bg-indigo-50 open:border-indigo-200">
                <summary className="font-bold text-slate-800 outline-none">تنظیم کلیدهای API هوش مصنوعی</summary>
                <p className="mt-2 leading-relaxed">
                  در تب تنظیمات سامانه، بخش «تنظیمات هوش مصنوعی» می‌توانید کلیدهای Gemini، OpenAI یا Claude را تنظیم نمایید.
                </p>
              </details>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
