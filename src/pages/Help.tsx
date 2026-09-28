import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { 
  Send, 
  Book, 
  MessageSquare, 
  ExternalLink, 
  FileSpreadsheet, 
  Sparkles, 
  CheckCircle2, 
  Clock, 
  Bot, 
  ShieldAlert, 
  User, 
  Phone, 
  Mail, 
  AlertCircle,
  Copy,
  Check,
  Edit3,
  ThumbsUp,
  Inbox,
  Filter,
  RefreshCw,
  Search
} from 'lucide-react';
import axios from 'axios';
import moment from 'moment-jalaali';
import { db, useLiveQuery } from '../db/db';
import { SupportTicket, TicketStatus } from '../types';
import { toPersianDigits, formatCurrency } from '../utils/format';

export default function Help() {
  const settings = useLiveQuery(() => db.settings.get(1));
  const agencyName = settings?.agencyName || 'مشاور املاک';

  const tickets = useLiveQuery(() => db.tickets?.orderBy('createdAt').reverse().toArray()) || [];

  // Active view tab
  const [activeTab, setActiveTab] = useState<'manager_cartable' | 'new_ticket' | 'faq'>('manager_cartable');

  // Search & Filter in Cartable
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // New Ticket Form State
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

  // Active selected ticket for Manager Review
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [editedReply, setEditedReply] = useState<string>('');
  const [selectedTone, setSelectedTone] = useState<'formal' | 'friendly' | 'short'>('formal');
  const [dispatchPlatform, setDispatchPlatform] = useState<'telegram' | 'bale' | 'rubika' | 'email'>('bale');
  const [isDispatching, setIsDispatching] = useState(false);

  // Filtered tickets
  const filteredTickets = tickets.filter(t => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchSub = t.subject?.toLowerCase().includes(q);
      const matchMsg = t.message?.toLowerCase().includes(q);
      const matchSender = t.senderName?.toLowerCase().includes(q);
      const matchPhone = t.senderPhone?.includes(q);
      if (!matchSub && !matchMsg && !matchSender && !matchPhone) return false;
    }
    return true;
  });

  const pendingCount = tickets.filter(t => t.status === 'pending_manager').length;
  const approvedCount = tickets.filter(t => t.status === 'approved_sent').length;

  // Submit new Ticket with automatic AI Pre-Screening
  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketForm.senderName || !ticketForm.message) {
      toast.error('لطفاً نام فرستنده و متن پیام را وارد کنید.');
      return;
    }

    setIsSubmittingTicket(true);
    const toastId = toast.loading('هوش مصنوعی در حال تحلیل پیام بر اساس داده‌های نرم‌افزار و آماده‌سازی پیشنهاد به مدیر...');

    const ticketNumber = `تیکت-${moment().format('jYYjMM')}-${Math.floor(100 + Math.random() * 900)}`;

    try {
      // Call backend AI analysis endpoint
      const aiRes = await axios.post('/api/ai/analyze-ticket', {
        ticketNumber,
        senderName: ticketForm.senderName,
        senderPhone: ticketForm.senderPhone,
        senderPlatform: ticketForm.senderPlatform,
        category: ticketForm.category,
        message: ticketForm.message,
        agencyName: agencyName
      });

      const analysisData = aiRes.data;

      const newTicket: SupportTicket = {
        ticketNumber,
        agencyId: settings?.agencyId || 'default',
        senderName: ticketForm.senderName,
        senderPhone: ticketForm.senderPhone,
        senderPlatform: ticketForm.senderPlatform,
        subject: ticketForm.subject || `درخواست شماره ${ticketNumber}`,
        message: ticketForm.message,
        category: ticketForm.category,
        aiAnalysis: analysisData?.aiAnalysis || 'پیام توسط هوش مصنوعی بررسی شد.',
        aiSuggestedReply: analysisData?.aiSuggestedReply || 'پاسخ پیشنهادی آماده شد.',
        aiDraftOptions: analysisData?.aiDraftOptions || {
          formal: analysisData?.aiSuggestedReply || '',
          friendly: `با سلام و احترام خدمت شما ${ticketForm.senderName} گرامی، پیام شما بررسی گردید. با احترام، ${agencyName}`,
          short: `با سلام، پیام شما دریافت شد و در دست اقدام است. با تشکر، ${agencyName}`
        },
        aiModelUsed: analysisData?.model || 'gemini',
        status: 'pending_manager', // STRICT REQUIREMENT: Goes ONLY to manager review
        createdAt: Date.now()
      };

      await db.tickets.add(newTicket);

      toast.success(
        'پیام توسط هوش مصنوعی بررسی شد و پاسخ پیشنهادی منحصراً جهت بررسی و تایید به کارتابل مدیر املاک ارسال گردید.',
        { id: toastId, duration: 6000 }
      );

      // Reset Form
      setTicketForm({
        senderName: '',
        senderPhone: '',
        senderPlatform: 'web',
        subject: '',
        message: '',
        category: 'general'
      });

      setActiveTab('manager_cartable');
      setSelectedTicket(newTicket);
      setEditedReply(newTicket.aiDraftOptions?.formal || newTicket.aiSuggestedReply || '');
    } catch (err: any) {
      toast.error(`خطا در ثبت و تحلیل تیکت: ${err.message}`, { id: toastId });
    } finally {
      setIsSubmittingTicket(false);
    }
  };

  // Select Ticket for Review
  const handleSelectTicket = (t: SupportTicket) => {
    setSelectedTicket(t);
    const defaultText = (t.aiDraftOptions && t.aiDraftOptions[selectedTone]) || t.aiSuggestedReply || '';
    setEditedReply(t.managerApprovedReply || defaultText);
  };

  // Change Tone
  const handleToneChange = (tone: 'formal' | 'friendly' | 'short') => {
    setSelectedTone(tone);
    if (selectedTicket?.aiDraftOptions) {
      setEditedReply(selectedTicket.aiDraftOptions[tone]);
    }
  };

  // Manager Approves & Dispatches Reply to User
  const handleApproveAndDispatch = async () => {
    if (!selectedTicket) return;
    if (!editedReply.trim()) {
      toast.error('متن پاسخ خالی است.');
      return;
    }

    const recipient = selectedTicket.senderPhone || selectedTicket.senderName;
    if (!recipient) {
      toast.error('شماره یا شناسه گیرنده جهت ارسال یافت نشد.');
      return;
    }

    setIsDispatching(true);
    const toastId = toast.loading(`در حال تأیید و ارسال پاسخ مدیر به کاربر از طریق ${dispatchPlatform === 'bale' ? 'بله' : dispatchPlatform === 'telegram' ? 'تلگرام' : dispatchPlatform === 'rubika' ? 'روبیکا' : 'ایمیل'}...`);

    try {
      const res = await axios.post('/api/support/approve-and-send', {
        ticketId: selectedTicket.id,
        ticketNumber: selectedTicket.ticketNumber,
        recipientContact: recipient,
        platform: dispatchPlatform,
        replyMessage: editedReply,
        managerNote: 'تایید شده توسط مدیریت املاک'
      });

      if (res.data?.success) {
        // Update ticket in DB
        if (selectedTicket.id) {
          await db.tickets.update(selectedTicket.id, {
            status: 'approved_sent',
            managerApprovedReply: editedReply,
            sentVia: dispatchPlatform,
            resolvedAt: Date.now()
          });
        }

        toast.success(`پاسخ با موفقیت به کاربر ارسال شد و وضعیت تیکت به «تایید و ارسال شده» تغییر یافت.`, { id: toastId });
        
        setSelectedTicket(prev => prev ? ({ ...prev, status: 'approved_sent', managerApprovedReply: editedReply }) : null);
      } else {
        toast.error(res.data?.error || 'خطا در ارسال پیام به کاربر. توکن ربات را در تنظیمات بررسی کنید.', { id: toastId });
      }
    } catch (err: any) {
      toast.error(`خطا در ارسال: ${err.message}`, { id: toastId });
    } finally {
      setIsDispatching(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in pb-20" dir="rtl">
      
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-5 sm:p-6 text-white shadow-xl relative overflow-hidden">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="w-13 h-13 rounded-2xl bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-indigo-300 shadow-inner shrink-0">
              <Bot size={28} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black">مرکز هوشمند پشتیبانی و تیکت‌های کاربران و بات‌ها</h1>
                <span className="bg-indigo-500/20 text-indigo-300 text-xs px-2.5 py-0.5 rounded-full border border-indigo-500/30 font-bold">
                  تایید الزامی مدیر املاک
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                بررسی پیام‌های کاربران و ربات‌ها توسط هوش مصنوعی، ارائه راهکارها و ۳ پیش‌نویس پاسخ جهت تایید نهایی مدیر املاک
              </p>
            </div>
          </div>

          {/* Quick Counter Badges */}
          <div className="flex items-center gap-2">
            <div className="bg-amber-500/20 border border-amber-500/30 text-amber-300 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
              <Clock size={14} />
              <span>نیازمند تایید مدیر: {toPersianDigits(pendingCount)}</span>
            </div>
            <div className="bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
              <CheckCircle2 size={14} />
              <span>ارسال شده: {toPersianDigits(approvedCount)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3 overflow-x-auto text-xs sm:text-sm font-bold">
        <button
          type="button"
          onClick={() => setActiveTab('manager_cartable')}
          className={`px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === 'manager_cartable'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Inbox size={16} />
          <span>کارتابل تایید مدیر املاک (پاسخ‌های هوش مصنوعی)</span>
          {pendingCount > 0 && (
            <span className="bg-amber-400 text-slate-900 px-2 py-0.2 rounded-full font-mono text-xs font-black">
              {toPersianDigits(pendingCount)}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('new_ticket')}
          className={`px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === 'new_ticket'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <MessageSquare size={16} />
          <span>ثبت پیام / تیکت پشتیبانی جدید</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('faq')}
          className={`px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === 'faq'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Book size={16} />
          <span>راهنما و سوالات متداول املاک</span>
        </button>
      </div>

      {/* TAB 1: MANAGER APPROVAL CARTABLE */}
      {activeTab === 'manager_cartable' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Left Column: Tickets List (Span 5) */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-slate-800 text-sm flex items-center gap-2">
                <Inbox size={17} className="text-indigo-600" />
                <span>لیست پیام‌های دریافتی کاربران و بات‌ها</span>
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                {toPersianDigits(filteredTickets.length)} پیام
              </span>
            </div>

            {/* Search & Filters */}
            <div className="space-y-2">
              <div className="relative">
                <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="جستجو در پیام‌ها، نام فرستنده یا شماره..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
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
                  نیازمند تایید مدیر
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('approved_sent')}
                  className={`px-2.5 py-1 rounded-lg border transition-all ${
                    statusFilter === 'approved_sent' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  }`}
                >
                  تایید و ارسال شده
                </button>
              </div>
            </div>

            {/* Ticket Cards */}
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
                  هیچ پیامی در این دسته‌بندی یافت نشد.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: AI Analysis & Manager Review Area (Span 7) */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
            {selectedTicket ? (
              <div className="space-y-5 animate-in fade-in">
                
                {/* Selected Ticket Header */}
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

                  {/* Customer Original Message */}
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 mt-3 text-xs leading-relaxed text-slate-800">
                    <span className="text-[11px] font-bold text-slate-500 block mb-1">متن اصلی پیام کاربر / مشتری:</span>
                    <p className="whitespace-pre-line">{selectedTicket.message}</p>
                  </div>
                </div>

                {/* AI Software & Business Analysis Box */}
                <div className="bg-gradient-to-br from-indigo-950 to-slate-900 text-white rounded-2xl p-4 sm:p-5 space-y-3 shadow-md">
                  <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-indigo-500/30 text-indigo-300 flex items-center justify-center">
                        <Sparkles size={16} />
                      </div>
                      <span className="font-extrabold text-xs sm:text-sm text-indigo-300">
                        تحلیل هوشمند هوش مصنوعی بر اساس پایگاه داده و قوانین نرم‌افزار
                      </span>
                    </div>
                    <span className="text-[10px] bg-indigo-500/20 text-indigo-200 px-2 py-0.5 rounded-md border border-indigo-500/30 font-mono">
                      ارسال اختصاصی به مدیر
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
                      className={`py-2 rounded-lg flex items-center justify-center gap-1 transition-all ${
                        selectedTone === 'formal' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      <span>🏢 رسمی و اداری</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToneChange('friendly')}
                      className={`py-2 rounded-lg flex items-center justify-center gap-1 transition-all ${
                        selectedTone === 'friendly' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      <span>🤝 صمیمانه و گرم</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToneChange('short')}
                      className={`py-2 rounded-lg flex items-center justify-center gap-1 transition-all ${
                        selectedTone === 'short' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      <span>⚡ کوتاه و پیامکی</span>
                    </button>
                  </div>

                  {/* Editable Final Response Area */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      متن پاسخ نهایی مدیر املاک (قابل ویرایش):
                    </label>
                    <textarea
                      rows={5}
                      value={editedReply}
                      onChange={(e) => setEditedReply(e.target.value)}
                      className="w-full p-3 bg-slate-50 border border-slate-300 rounded-2xl text-xs leading-relaxed focus:bg-white focus:ring-2 focus:ring-indigo-500/30 font-sans"
                      placeholder="متن پاسخ نهایی مدیر..."
                    />
                  </div>
                </div>

                {/* Dispatch Controls & Channels */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-700">ارسال پاسخ از طریق:</span>
                      <select
                        value={dispatchPlatform}
                        onChange={(e) => setDispatchPlatform(e.target.value as any)}
                        className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800"
                      >
                        <option value="bale">پیام‌رسان بله (Bale Bot)</option>
                        <option value="telegram">پیام‌رسان تلگرام (Telegram Bot)</option>
                        <option value="rubika">پیام‌رسان روبیکا (Rubika Bot)</option>
                        <option value="email">ایمیل رسمی املاک</option>
                      </select>
                    </div>

                    <div className="text-[11px] text-slate-500">
                      گیرنده: <strong>{selectedTicket.senderPhone || selectedTicket.senderName}</strong>
                    </div>
                  </div>

                  {/* Manager Approval Action */}
                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isDispatching}
                      onClick={handleApproveAndDispatch}
                      className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-extrabold text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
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
                      className="px-4 py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs flex items-center gap-1 transition-colors"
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

      {/* TAB 2: SUBMIT NEW TICKET */}
      {activeTab === 'new_ticket' && (
        <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-5">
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
                rows={6}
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
              disabled={isSubmittingTicket}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-extrabold text-xs flex items-center justify-center gap-2 shadow-md shadow-indigo-600/25 transition-all cursor-pointer"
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

      {/* TAB 3: FAQ & GUIDES */}
      {activeTab === 'faq' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
                <summary className="font-bold text-slate-800 outline-none">نحوه خروجی گرفتن PDF از قراردادها و فاکتورها</summary>
                <p className="mt-2 leading-relaxed">
                  در پیش‌نمایش فاکتور یا سربرگ نامه‌ها، روی دکمه «خروجی فایل PDF» کلیک نمایید تا بدون نیاز به پرینتر فیزیکی، سند در قالب فایل PDF در سیستم شما ذخیره گردد.
                </p>
              </details>

              <details className="bg-slate-50 p-3.5 rounded-xl cursor-pointer border border-slate-200 open:bg-emerald-50 open:border-emerald-200">
                <summary className="font-bold text-slate-800 outline-none">تغییر مکان منوها (راست/چپ و پایین/بالا)</summary>
                <p className="mt-2 leading-relaxed">
                  در بخش «تنظیمات» منوی نوار کناری را می‌توانید بین سمت راست و چپ، و منوی ناوبری موبایل را بین پایین و بالای صفحه تغییر دهید.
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
