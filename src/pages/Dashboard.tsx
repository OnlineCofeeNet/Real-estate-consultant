import React, { useState, useEffect } from 'react';
import { db, useLiveQuery } from '../db/db';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  PieChart, Pie, Cell, Legend
} from 'recharts';
import { 
  Download, 
  MessageSquare, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  RotateCcw, 
  Send, 
  Users, 
  Layers, 
  Smartphone, 
  CheckSquare, 
  Square, 
  AlertTriangle,
  RefreshCw,
  Filter,
  Building2,
  FileText,
  FileSpreadsheet,
  ArrowRight,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Maximize2,
  Minimize2,
  Plus,
  Coins,
  Key,
  Home,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Sliders,
  Sparkles,
  Infinity as InfinityIcon,
  ShieldCheck,
  Bot,
  BarChart3,
  Pencil,
  Trash2,
  ExternalLink,
  Search,
  LayoutDashboard
} from 'lucide-react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import moment from 'moment-jalaali';
import toast from 'react-hot-toast';
import axios from 'axios';
import { toPersianDigits, formatCurrency } from '../utils/format';
import { BroadcastForm } from '../components/BroadcastForm';
import { ExcelPropertyImportModal } from '../components/ExcelPropertyImportModal';
import { FinancialAlertsWidget } from '../components/FinancialAlertsWidget';
import { GuaranteeModal } from '../components/GuaranteeModal';
import { DashboardStatusSummaryWidget } from '../components/DashboardStatusSummaryWidget';
import { DashboardNotificationCenter } from '../components/DashboardNotificationCenter';
import { FinancialDashboardWidget } from '../components/FinancialDashboardWidget';
import type { GuaranteeDocument } from '../types';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { compactPayload } from '../utils/payloadNormalizer';

// انواع شناسه‌های گروه‌ها در معماری نرم‌افزار
type GroupId = 'properties' | 'customers' | 'contracts' | 'messages';

const DEFAULT_GROUP_ORDER: GroupId[] = ['properties', 'customers', 'contracts', 'messages'];

export const Dashboard = () => {
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];
  const customers = useLiveQuery(() => db.customers.toArray()) || [];
  const messageLogs = useLiveQuery(() => db.messageLogs.toArray()) || [];
  const properties = useLiveQuery(() => db.properties.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.get(1));

  // اسناد ضمانت (چک و سفته اجاره و تخلیه)
  const guarantees = useLiveQuery(() => db.guarantees.toArray()) || [];
  const [isGuaranteeModalOpen, setIsGuaranteeModalOpen] = useState(false);
  const [editingGuarantee, setEditingGuarantee] = useState<GuaranteeDocument | null>(null);
  const [guaranteeSearch, setGuaranteeSearch] = useState('');
  const debouncedGuaranteeSearch = useDebounce(guaranteeSearch, 300);
  const [guaranteeTypeFilter, setGuaranteeTypeFilter] = useState<'all' | 'cheque' | 'promissory_note'>('all');
  const [guaranteePurposeFilter, setGuaranteePurposeFilter] = useState<'all' | 'eviction' | 'rent_payment' | 'both'>('all');
  const [guaranteeStatusFilter, setGuaranteeStatusFilter] = useState<string>('all');
  const { isLocked, runWithLock } = useSubmitLock();

  // State های چیدمان و شخصی‌سازی کاشی‌ها و ستون‌ها
  const [groupOrder, setGroupOrder] = useState<GroupId[]>(() => {
    try {
      const saved = localStorage.getItem('dashboard_group_order_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === 4) return parsed;
      }
    } catch {}
    return DEFAULT_GROUP_ORDER;
  });

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [isCustomizeMode, setIsCustomizeMode] = useState(false);
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);

  // پیام‌ها و لاگ‌ها
  const [selectedLogIds, setSelectedLogIds] = useState<number[]>([]);
  const [isResending, setIsResending] = useState(false);
  const [activeGroupTab, setActiveGroupTab] = useState<'platform' | 'customer' | 'all'>('platform');
  const [logFilter, setLogFilter] = useState<'all' | 'failed' | 'sent'>('all');
  const [logPage, setLogPage] = useState(1);
  const LOGS_PER_PAGE = 15;

  // ذخیره ترتیب گروه‌ها در localStorage
  useEffect(() => {
    try {
      localStorage.setItem('dashboard_group_order_v2', JSON.stringify(groupOrder));
    } catch {}
  }, [groupOrder]);

  // بازنشانی چیدمان
  const handleResetLayout = () => {
    setGroupOrder(DEFAULT_GROUP_ORDER);
    setCollapsedGroups({});
    toast.success('چیدمان ستون‌ها و کاشی‌های داشبورد به حالت استاندارد بازنشانی شد');
  };

  // جابه‌جایی ستون به راست (اولویت بالاتر در RTL)
  const moveGroupRight = (index: number) => {
    if (index <= 0) return;
    setGroupOrder(prev => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[index - 1];
      next[index - 1] = temp;
      return next;
    });
  };

  // جابه‌جایی ستون به چپ (اولویت کمتر در RTL)
  const moveGroupLeft = (index: number) => {
    if (index >= groupOrder.length - 1) return;
    setGroupOrder(prev => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[index + 1];
      next[index + 1] = temp;
      return next;
    });
  };

  // جمع یا باز کردن گروه
  const toggleCollapseGroup = (groupId: string) => {
    setCollapsedGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  // ===================== محاسبات تفکیکی املاک =====================
  const totalProperties = properties.length;
  
  // تفکیک نوع معامله: فروش، رهن، اجاره
  const saleProperties = properties.filter(p => 
    p.dealType === 'sale' || p.transactionType === 'sale'
  );
  const mortgageProperties = properties.filter(p => 
    p.dealType === 'mortgage' || p.transactionType === 'mortgage'
  );
  const rentProperties = properties.filter(p => 
    p.dealType === 'rent' || p.transactionType === 'rent' ||
    p.dealType === 'rent_mortgage' || p.transactionType === 'rent_mortgage'
  );

  // وضعیت املاک
  const availableProperties = properties.filter(p => !p.status || p.status === 'available');
  const reservedProperties = properties.filter(p => p.status === 'reserved');
  const dealtProperties = properties.filter(p => p.status === 'sold' || p.status === 'rented');

  // ===================== محاسبات تفکیکی مشتریان =====================
  const totalCustomers = customers.length;

  const buyerCustomers = customers.filter(c => 
    c.customerType === 'buyer' || (c.roles && c.roles.includes('buyer'))
  );
  const tenantCustomers = customers.filter(c => 
    c.customerType === 'tenant' || (c.roles && c.roles.includes('tenant'))
  );
  const landlordCustomers = customers.filter(c => 
    c.customerType === 'landlord' || (c.roles && c.roles.includes('landlord'))
  );
  const sellerCustomers = customers.filter(c => 
    c.customerType === 'seller' || (c.roles && c.roles.includes('seller'))
  );

  // ===================== محاسبات قراردادها و مالی =====================
  const totalContracts = contracts.length;
  const saleContracts = contracts.filter(c => c.type === 'sale');
  const rentContracts = contracts.filter(c => c.type === 'rent');
  const totalRevenue = contracts.reduce((sum, c) => sum + (c.commission || 0), 0);

  // داده‌های نمودار تفکیکی املاک
  const propertyBreakdownChartData = [
    { name: 'فروش', count: saleProperties.length, color: '#0284c7' },
    { name: 'رهن کامل', count: mortgageProperties.length, color: '#f59e0b' },
    { name: 'اجاره و رهن/اجاره', count: rentProperties.length, color: '#10b981' },
  ];

  // داده‌های نمودار تفکیکی مشتریان
  const customerBreakdownChartData = [
    { name: 'متقاضی خرید', count: buyerCustomers.length, color: '#0ea5e9' },
    { name: 'مستاجر', count: tenantCustomers.length, color: '#10b981' },
    { name: 'موجر و مالک', count: landlordCustomers.length, color: '#8b5cf6' },
    { name: 'فروشنده', count: sellerCustomers.length, color: '#f97316' },
  ];

  // روش‌های پرداخت
  const pieData = [
    { name: 'نقدی', value: contracts.filter(c => c.party1PaymentMethod === 'cash').length + contracts.filter(c => c.party2PaymentMethod === 'cash').length },
    { name: 'انتقال وجه', value: contracts.filter(c => c.party1PaymentMethod === 'transfer').length + contracts.filter(c => c.party2PaymentMethod === 'transfer').length },
    { name: 'کارتخوان', value: contracts.filter(c => c.party1PaymentMethod === 'pos').length + contracts.filter(c => c.party2PaymentMethod === 'pos').length },
    { name: 'چک/نسیه', value: contracts.filter(c => c.party1PaymentMethod === 'cheque' || c.party1PaymentMethod === 'credit').length + contracts.filter(c => c.party2PaymentMethod === 'cheque' || c.party2PaymentMethod === 'credit').length },
  ];
  const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444'];

  // وضعیت پیام‌ها
  const failedLogs = messageLogs.filter(m => m.status === 'failed');
  const sentLogs = messageLogs.filter(m => m.status === 'sent');

  // دسته‌بندی پیام‌های ناموفق
  const failedByPlatform = {
    telegram: failedLogs.filter(m => m.messenger === 'telegram'),
    bale: failedLogs.filter(m => m.messenger === 'bale'),
    rubika: failedLogs.filter(m => m.messenger === 'rubika' || !m.messenger),
  };

  const failedByCustomer: Record<string, typeof failedLogs> = {};
  failedLogs.forEach(log => {
    const key = log.customerName || 'نامشخص';
    if (!failedByCustomer[key]) failedByCustomer[key] = [];
    failedByCustomer[key].push(log);
  });

  // خروجی آماری اکسل
  const exportStats = () => runWithLock('export-stats', async () => {
    const ws = XLSX.utils.json_to_sheet([
      { 
        'کل املاک ثبت شده': totalProperties,
        'املاک فروشی': saleProperties.length,
        'املاک رهن کامل': mortgageProperties.length,
        'املاک اجاره‌ای': rentProperties.length,
        'کل مشتریان': totalCustomers,
        'متقاضیان خرید': buyerCustomers.length,
        'مستاجران': tenantCustomers.length,
        'موجران': landlordCustomers.length,
        'تعداد قراردادها': totalContracts,
        'مجموع کمیسیون (تومان)': totalRevenue,
        'ظرفیت سیستم': 'نامحدود (∞)'
      }
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "آمار داشبورد");
    XLSX.writeFile(wb, "آمار_جامع_داشبورد.xlsx");
    toast.success('خروجی اکسل آمار با موفقیت تولید شد');
  });

  // خروجی اکسل اسناد ضمانت (چک و سفته)
  const exportGuaranteesExcel = () => runWithLock('export-guarantees', async () => {
    if (guarantees.length === 0) {
      toast.error('هیچ سند ضمانتی برای صدور فایل اکسل وجود ندارد');
      return;
    }
    const data = guarantees.map((g) => ({
      'نوع سند': g.documentType === 'cheque' ? 'چک صیادی' : 'سفته',
      'شماره سریال / شناسه': g.serialNumber,
      'مبلغ (تومان)': g.amount,
      'تاریخ سررسید': g.dueDate || '-',
      'بابت ضمانت': g.purpose === 'eviction' ? 'تضمین تخلیه واحد' : g.purpose === 'rent_payment' ? 'ضمانت پرداخت اجاره‌بها' : 'تخلیه و پرداخت اجاره',
      'تحویل‌دهنده (مستأجر)': g.delivererName,
      'تلفن مستأجر': g.delivererPhone || '-',
      'تحویل‌گیرنده (موجر/مالک)': g.receiverName,
      'تلفن موجر': g.receiverPhone || '-',
      'شخص امضاکننده / پشت‌نویس': g.signers || '-',
      'نام بانک': g.bankName || '-',
      'شماره قرارداد': g.contractNumber || '-',
      'وضعیت سند': g.status === 'with_agency' ? 'نزد املاک' : g.status === 'delivered_to_landlord' ? 'تحویل به موجر' : g.status === 'returned_to_tenant' ? 'عودت به مستأجر' : g.status === 'executed' ? 'وصول شده' : 'ابطال / اختلاف',
      'توضیحات': g.description || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "اسناد_ضمانت");
    XLSX.writeFile(wb, "گزارش_اسناد_ضمانت_اجاره_و_تخلیه.xlsx");
    toast.success('فایل اکسل اسناد ضمانت با موفقیت ایجاد شد');
  });

  const handleGuaranteeStatusChange = (id: number, newStatus: any) => runWithLock(`guarantee-status-${id}`, async () => {
    try {
      await db.guarantees.update(id, { status: newStatus, updatedAt: Date.now() });
      toast.success('وضعیت سند ضمانت به‌روز شد');
    } catch {
      toast.error('خطا در تغییر وضعیت سند ضمانت');
    }
  });

  const handleDeleteGuarantee = (id: number, title: string) => runWithLock(`guarantee-delete-${id}`, async () => {
    if (!confirm(`آیا از حذف سند ضمانت شماره «${title}» مطمئن هستید؟`)) return;
    try {
      await db.guarantees.delete(id);
      toast.success('سند ضمانت با موفقیت حذف شد');
    } catch {
      toast.error('خطا در حذف سند ضمانت');
    }
  });

  // ارسال گروهی پیام‌های ناموفق
  const executeBulkResend = (targetLogs: typeof failedLogs, label: string) => runWithLock('bulk-resend', async () => {
    if (targetLogs.length === 0) {
      toast.error('هیچ پیامی برای ارسال مجدد وجود ندارد');
      return;
    }

    setIsResending(true);
    const toastId = toast.loading(`در حال ارسال گروهی ${toPersianDigits(targetLogs.length)} پیام (${label})...`);

    let successCount = 0;
    let failCount = 0;

    for (const log of targetLogs) {
      try {
        const messenger = log.messenger || 'bale';
        let targetChatId = (log as any).chatId;
        if (!targetChatId && log.phone) {
          const customer = await db.customers.where('phone').equals(log.phone).first();
          if (customer) {
            if (messenger === 'telegram') targetChatId = customer.telegramId?.trim() || customer.messengerId?.trim();
            else if (messenger === 'bale') targetChatId = customer.baleId?.trim() || customer.messengerId?.trim();
            else if (messenger === 'rubika') targetChatId = customer.rubikaId?.trim() || customer.messengerId?.trim();
          }
        }

        if (targetChatId) {
          const res = await axios.post('/api/send-message', compactPayload({
            platform: messenger,
            chatId: targetChatId,
            message: log.message
          }), { timeout: 8000 });

          if (res.data?.success) {
            if (log.id) {
              await db.messageLogs.update(log.id, { 
                status: 'sent', 
                date: Date.now() 
              });
              successCount++;
            }
          } else {
            failCount++;
          }
        } else {
          failCount++;
        }
      } catch (err: any) {
        failCount++;
      }
    }

    setSelectedLogIds(prev => prev.filter(id => !targetLogs.some(t => t.id === id)));
    setIsResending(false);
    toast.dismiss(toastId);

    if (successCount > 0 && failCount === 0) {
      toast.success(`${toPersianDigits(successCount)} پیام با موفقیت ارسال مجدد شد.`);
    } else if (successCount > 0 && failCount > 0) {
      toast.success(`${toPersianDigits(successCount)} پیام ارسال شد (${toPersianDigits(failCount)} مورد ناموفق).`);
    } else {
      toast.error('ارسال پیام‌ها ناموفق بود. توکن ربات یا شناسه چت را در تنظیمات بررسی کنید.');
    }
  });

  const handleResendSingle = async (id: number) => {
    const target = messageLogs.find(m => m.id === id);
    if (target) {
      await executeBulkResend([target], target.customerName);
    }
  };

  const toggleSelectLog = (id: number) => {
    setSelectedLogIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFailed = () => {
    if (selectedLogIds.length === failedLogs.length) {
      setSelectedLogIds([]);
    } else {
      setSelectedLogIds(failedLogs.map(l => l.id!).filter(Boolean));
    }
  };

  const displayedLogs = messageLogs
    .filter(log => {
      if (logFilter === 'failed') return log.status === 'failed';
      if (logFilter === 'sent') return log.status === 'sent';
      return true;
    })
    .sort((a, b) => {
      const timeA = typeof a.date === 'number' ? a.date : (a.createdAt || 0);
      const timeB = typeof b.date === 'number' ? b.date : (b.createdAt || 0);
      return timeB - timeA;
    });

  // ===================== رندرهای اختصاصی هر ستون/گروه طبق رنگ و معماری =====================

  // ۱. رندر گروه املاک و فایلینگ (تم آبی فیروزه‌ای - Sky)
  const renderPropertiesGroup = (index: number) => {
    const isCollapsed = collapsedGroups['properties'];
    return (
      <div 
        key="properties" 
        className="bg-white rounded-3xl border-2 border-sky-300 dark:border-sky-800 shadow-sm overflow-hidden flex flex-col transition-all duration-200 hover:shadow-md"
      >
        {/* Header گروه املاک - آبی لاجوردی و فیروزه‌ای */}
        <div className="bg-gradient-to-r from-sky-600 via-blue-600 to-sky-700 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <Building2 size={19} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm sm:text-base tracking-tight">واحدهای ثبت شده و فایلینگ</h3>
                <span className="text-[10px] bg-sky-400/40 text-sky-100 px-2 py-0.5 rounded-full border border-sky-300/30 font-bold">
                  ظرفیت: بی‌نهایت ∞
                </span>
              </div>
              <p className="text-[11px] text-sky-100/80">فروش، رهن کامل و اجاره</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {isCustomizeMode && (
              <div className="flex items-center gap-1 bg-black/20 p-1 rounded-xl">
                <button
                  onClick={() => moveGroupRight(index)}
                  disabled={index === 0}
                  className="p-1 rounded-lg text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                  title="انتقال ستون به راست"
                >
                  <ArrowRight size={14} />
                </button>
                <button
                  onClick={() => moveGroupLeft(index)}
                  disabled={index === groupOrder.length - 1}
                  className="p-1 rounded-lg text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                  title="انتقال ستون به چپ"
                >
                  <ArrowLeft size={14} />
                </button>
              </div>
            )}
            <button
              onClick={() => toggleCollapseGroup('properties')}
              className="p-1.5 rounded-xl hover:bg-white/20 text-white transition-colors"
              title={isCollapsed ? 'باز کردن' : 'جمع کردن'}
            >
              {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
            </button>
          </div>
        </div>

        {/* محتوای کاشی‌های املاک */}
        {!isCollapsed && (
          <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4 bg-sky-50/20">
            
            {/* ردیف کاشی‌های تفکیکی املاک */}
            <div className="grid grid-cols-2 gap-3">
              
              {/* کاشی ۱: کل واحدها */}
              <div className="bg-white p-3.5 rounded-2xl border border-sky-200/80 shadow-2xs hover:border-sky-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-slate-700">کل واحدها</span>
                  <InfinityIcon size={14} className="text-sky-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-sky-950 font-mono">
                  {toPersianDigits(totalProperties)}
                </div>
                <div className="text-[10px] text-sky-700 mt-1 font-medium flex items-center justify-between">
                  <span>موجود: {toPersianDigits(availableProperties.length)}</span>
                  <span>معامله: {toPersianDigits(dealtProperties.length)}</span>
                </div>
              </div>

              {/* کاشی ۲: فروش */}
              <div className="bg-white p-3.5 rounded-2xl border border-sky-200/80 shadow-2xs hover:border-sky-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-sky-800">واحدهای فروش</span>
                  <Coins size={14} className="text-sky-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-sky-700 font-mono">
                  {toPersianDigits(saleProperties.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  {totalProperties > 0 
                    ? `${toPersianDigits(Math.round((saleProperties.length / totalProperties) * 100))}% از کل املاک`
                    : 'آماده ثبت'
                  }
                </div>
              </div>

              {/* کاشی ۳: رهن کامل */}
              <div className="bg-white p-3.5 rounded-2xl border border-amber-200/80 shadow-2xs hover:border-amber-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-amber-800">رهن کامل</span>
                  <Key size={14} className="text-amber-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-amber-700 font-mono">
                  {toPersianDigits(mortgageProperties.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  ودیعه‌های کامل
                </div>
              </div>

              {/* کاشی ۴: اجاره / رهن و اجاره */}
              <div className="bg-white p-3.5 rounded-2xl border border-emerald-200/80 shadow-2xs hover:border-emerald-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-emerald-800">اجاره و رهن/اجاره</span>
                  <Home size={14} className="text-emerald-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-emerald-700 font-mono">
                  {toPersianDigits(rentProperties.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  واحدهای اجاره‌ای
                </div>
              </div>

            </div>

            {/* نوار پیشرفت توزیع املاک */}
            {totalProperties > 0 && (
              <div className="bg-white p-3 rounded-2xl border border-sky-100 shadow-2xs space-y-1.5">
                <div className="flex justify-between text-[11px] text-slate-600 font-bold">
                  <span>توزیع آماری املاک:</span>
                  <span className="text-sky-800">
                    فروش {toPersianDigits(saleProperties.length)} · رهن {toPersianDigits(mortgageProperties.length)} · اجاره {toPersianDigits(rentProperties.length)}
                  </span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                  <div 
                    className="bg-sky-500 h-full" 
                    style={{ width: `${(saleProperties.length / totalProperties) * 100}%` }}
                    title={`فروش: ${saleProperties.length}`}
                  />
                  <div 
                    className="bg-amber-500 h-full" 
                    style={{ width: `${(mortgageProperties.length / totalProperties) * 100}%` }}
                    title={`رهن کامل: ${mortgageProperties.length}`}
                  />
                  <div 
                    className="bg-emerald-500 h-full" 
                    style={{ width: `${(rentProperties.length / totalProperties) * 100}%` }}
                    title={`اجاره: ${rentProperties.length}`}
                  />
                </div>
              </div>
            )}

            {/* دکمه‌های سریع عملیات املاک */}
            <div className="pt-2 flex items-center gap-2 flex-wrap">
              <button
                onClick={() => setIsExcelImportOpen(true)}
                className="flex-1 bg-sky-600 hover:bg-sky-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95"
              >
                <FileSpreadsheet size={15} /> ورود از اکسل
              </button>
              <Link
                to="/properties?mode=new"
                className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 shadow-xs transition-all active:scale-95"
              >
                <Plus size={15} /> ثبت ملک
              </Link>
              <Link
                to="/properties"
                className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold transition-all"
              >
                لیست املاک
              </Link>
            </div>

          </div>
        )}
      </div>
    );
  };

  // ۲. رندر گروه مشتریان و متقاضیان (تم سبز زمردی - Emerald)
  const renderCustomersGroup = (index: number) => {
    const isCollapsed = collapsedGroups['customers'];
    return (
      <div 
        key="customers" 
        className="bg-white rounded-3xl border-2 border-emerald-300 dark:border-emerald-800 shadow-sm overflow-hidden flex flex-col transition-all duration-200 hover:shadow-md"
      >
        {/* Header گروه مشتریان - زمردی و سبز */}
        <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <Users size={19} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm sm:text-base tracking-tight">مشتریان و متقاضیان</h3>
                <span className="text-[10px] bg-emerald-400/40 text-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300/30 font-bold">
                  ظرفیت: بی‌نهایت ∞
                </span>
              </div>
              <p className="text-[11px] text-emerald-100/80">خریداران، مستاجران، موجران و فروشندگان</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {isCustomizeMode && (
              <div className="flex items-center gap-1 bg-black/20 p-1 rounded-xl">
                <button
                  onClick={() => moveGroupRight(index)}
                  disabled={index === 0}
                  className="p-1 rounded-lg text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                  title="انتقال ستون به راست"
                >
                  <ArrowRight size={14} />
                </button>
                <button
                  onClick={() => moveGroupLeft(index)}
                  disabled={index === groupOrder.length - 1}
                  className="p-1 rounded-lg text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                  title="انتقال ستون به چپ"
                >
                  <ArrowLeft size={14} />
                </button>
              </div>
            )}
            <button
              onClick={() => toggleCollapseGroup('customers')}
              className="p-1.5 rounded-xl hover:bg-white/20 text-white transition-colors"
              title={isCollapsed ? 'باز کردن' : 'جمع کردن'}
            >
              {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
            </button>
          </div>
        </div>

        {/* محتوای کاشی‌های مشتریان */}
        {!isCollapsed && (
          <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4 bg-emerald-50/20">
            
            {/* ردیف کاشی‌های تفکیکی مشتریان */}
            <div className="grid grid-cols-2 gap-3">
              
              {/* کاشی ۱: کل مشتریان */}
              <div className="bg-white p-3.5 rounded-2xl border border-emerald-200/80 shadow-2xs hover:border-emerald-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-slate-700">کل مشتریان</span>
                  <InfinityIcon size={14} className="text-emerald-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-emerald-950 font-mono">
                  {toPersianDigits(totalCustomers)}
                </div>
                <div className="text-[10px] text-emerald-700 mt-1 font-medium">
                  مخاطبان ثبت‌شده
                </div>
              </div>

              {/* کاشی ۲: متقاضیان خرید */}
              <div className="bg-white p-3.5 rounded-2xl border border-sky-200/80 shadow-2xs hover:border-sky-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-sky-800">متقاضی خرید</span>
                  <Briefcase size={14} className="text-sky-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-sky-700 font-mono">
                  {toPersianDigits(buyerCustomers.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  خریداران بالقوه
                </div>
              </div>

              {/* کاشی ۳: مستاجران */}
              <div className="bg-white p-3.5 rounded-2xl border border-teal-200/80 shadow-2xs hover:border-teal-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-teal-800">مستاجران</span>
                  <Home size={14} className="text-teal-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-teal-700 font-mono">
                  {toPersianDigits(tenantCustomers.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  متقاضیان اجاره
                </div>
              </div>

              {/* کاشی ۴: موجران و مالکان */}
              <div className="bg-white p-3.5 rounded-2xl border border-purple-200/80 shadow-2xs hover:border-purple-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-purple-800">موجران و مالکان</span>
                  <Key size={14} className="text-purple-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-purple-700 font-mono">
                  {toPersianDigits(landlordCustomers.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  صاحبان املاک
                </div>
              </div>

            </div>

            {/* خلاصه وضعیت مشتریان */}
            <div className="bg-white p-3 rounded-2xl border border-emerald-100 shadow-2xs flex items-center justify-between text-xs">
              <span className="text-slate-600 font-medium">فروشندگان ملک ثبت‌شده:</span>
              <span className="font-bold text-emerald-800 font-mono">{toPersianDigits(sellerCustomers.length)} نفر</span>
            </div>

            {/* دکمه‌های سریع مشتریان */}
            <div className="pt-2 flex items-center gap-2 flex-wrap">
              <Link
                to="/customers"
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95"
              >
                <Plus size={15} /> ثبت و مدیریت مشتریان
              </Link>
              <Link
                to="/smart-matching"
                className="bg-white hover:bg-slate-100 text-emerald-800 border border-emerald-200 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 transition-all"
              >
                <Sparkles size={14} className="text-purple-600" /> تطبیق هوشمند
              </Link>
            </div>

          </div>
        )}
      </div>
    );
  };

  // ۳. رندر گروه معاملات، قراردادها و مالی (تم بنفش نیلی - Indigo)
  const renderContractsGroup = (index: number) => {
    const isCollapsed = collapsedGroups['contracts'];
    return (
      <div 
        key="contracts" 
        className="bg-white rounded-3xl border-2 border-indigo-300 dark:border-indigo-800 shadow-sm overflow-hidden flex flex-col transition-all duration-200 hover:shadow-md"
      >
        {/* Header گروه قراردادها - بنفش و نیلی */}
        <div className="bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <FileText size={19} className="text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base tracking-tight">قراردادها و کمیسیون</h3>
              <p className="text-[11px] text-indigo-100/80">مبایعه‌نامه، اجاره‌نامه و درآمدهای کمیسیون</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {isCustomizeMode && (
              <div className="flex items-center gap-1 bg-black/20 p-1 rounded-xl">
                <button
                  onClick={() => moveGroupRight(index)}
                  disabled={index === 0}
                  className="p-1 rounded-lg text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                  title="انتقال ستون به راست"
                >
                  <ArrowRight size={14} />
                </button>
                <button
                  onClick={() => moveGroupLeft(index)}
                  disabled={index === groupOrder.length - 1}
                  className="p-1 rounded-lg text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                  title="انتقال ستون به چپ"
                >
                  <ArrowLeft size={14} />
                </button>
              </div>
            )}
            <button
              onClick={() => toggleCollapseGroup('contracts')}
              className="p-1.5 rounded-xl hover:bg-white/20 text-white transition-colors"
              title={isCollapsed ? 'باز کردن' : 'جمع کردن'}
            >
              {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
            </button>
          </div>
        </div>

        {/* محتوای کاشی‌های قراردادها */}
        {!isCollapsed && (
          <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4 bg-indigo-50/20">
            
            <div className="grid grid-cols-2 gap-3">
              
              {/* کاشی ۱: کل قراردادها */}
              <div className="bg-white p-3.5 rounded-2xl border border-indigo-200/80 shadow-2xs hover:border-indigo-400 transition-all">
                <div className="text-xs font-bold text-slate-700 mb-1">کل قراردادها</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-indigo-950 font-mono">
                  {toPersianDigits(totalContracts)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  عقود ثبتی
                </div>
              </div>

              {/* کاشی ۲: مبایعه‌نامه فروش */}
              <div className="bg-white p-3.5 rounded-2xl border border-blue-200/80 shadow-2xs hover:border-blue-400 transition-all">
                <div className="text-xs font-bold text-blue-800 mb-1">مبایعه‌نامه (فروش)</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-blue-700 font-mono">
                  {toPersianDigits(saleContracts.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  قراردادهای قطعی
                </div>
              </div>

              {/* کاشی ۳: اجاره‌نامه */}
              <div className="bg-white p-3.5 rounded-2xl border border-teal-200/80 shadow-2xs hover:border-teal-400 transition-all">
                <div className="text-xs font-bold text-teal-800 mb-1">اجاره‌نامه و رهن</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-teal-700 font-mono">
                  {toPersianDigits(rentContracts.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  قراردادهای استیجاری
                </div>
              </div>

              {/* کاشی ۴: درآمد کمیسیون */}
              <div className="bg-white p-3.5 rounded-2xl border border-emerald-200/80 shadow-2xs hover:border-emerald-400 transition-all">
                <div className="text-xs font-bold text-emerald-800 mb-1">مجموع کمیسیون</div>
                <div className="text-lg sm:text-xl font-extrabold text-emerald-600 font-mono truncate" title={`${formatCurrency(totalRevenue)} تومان`}>
                  {formatCurrency(totalRevenue)}
                </div>
                <div className="text-[10px] text-emerald-700 mt-1 font-bold">
                  تومان
                </div>
              </div>

            </div>

            <div className="pt-2 flex items-center gap-2 flex-wrap">
              <Link
                to="/contracts"
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95"
              >
                <Plus size={15} /> صدور قرارداد جدید
              </Link>
              <Link
                to="/accounting"
                className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold transition-all"
              >
                گزارش مالی
              </Link>
            </div>

            <Link
              to="/reports"
              className="w-full bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all mt-1"
            >
              <BarChart3 size={14} className="text-rose-600" />
              <span>نمودار تفکیکی معاملات (فروش، رهن، اجاره)</span>
            </Link>

          </div>
        )}
      </div>
    );
  };

  // ۴. رندر گروه پیام‌رسانی و اتوماسیون (تم نارنجی کهربایی - Amber)
  const renderMessagesGroup = (index: number) => {
    const isCollapsed = collapsedGroups['messages'];
    return (
      <div 
        key="messages" 
        className="bg-white rounded-3xl border-2 border-amber-300 dark:border-amber-800 shadow-sm overflow-hidden flex flex-col transition-all duration-200 hover:shadow-md"
      >
        {/* Header گروه پیام‌ها - نارنجی و کهربایی */}
        <div className="bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <MessageSquare size={19} className="text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base tracking-tight">پیام‌ها و ربات‌ها</h3>
              <p className="text-[11px] text-amber-100/80">اتوماسیون تلگرام، روبیکا و بله</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {isCustomizeMode && (
              <div className="flex items-center gap-1 bg-black/20 p-1 rounded-xl">
                <button
                  onClick={() => moveGroupRight(index)}
                  disabled={index === 0}
                  className="p-1 rounded-lg text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                  title="انتقال ستون به راست"
                >
                  <ArrowRight size={14} />
                </button>
                <button
                  onClick={() => moveGroupLeft(index)}
                  disabled={index === groupOrder.length - 1}
                  className="p-1 rounded-lg text-white hover:bg-white/20 disabled:opacity-30 transition-colors"
                  title="انتقال ستون به چپ"
                >
                  <ArrowLeft size={14} />
                </button>
              </div>
            )}
            <button
              onClick={() => toggleCollapseGroup('messages')}
              className="p-1.5 rounded-xl hover:bg-white/20 text-white transition-colors"
              title={isCollapsed ? 'باز کردن' : 'جمع کردن'}
            >
              {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
            </button>
          </div>
        </div>

        {/* محتوای کاشی‌های پیام‌ها */}
        {!isCollapsed && (
          <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4 bg-amber-50/20">
            
            <div className="grid grid-cols-2 gap-3">
              
              {/* پیام‌های ارسالی موفق */}
              <div className="bg-white p-3.5 rounded-2xl border border-emerald-200/80 shadow-2xs hover:border-emerald-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-emerald-800">موفق</span>
                  <CheckCircle2 size={15} className="text-emerald-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-emerald-700 font-mono">
                  {toPersianDigits(sentLogs.length)}
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  پیام تحویل شده
                </div>
              </div>

              {/* پیام‌های ناموفق */}
              <div className="bg-white p-3.5 rounded-2xl border border-rose-200/80 shadow-2xs hover:border-rose-400 transition-all">
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-rose-800">ناموفق / خطا</span>
                  <XCircle size={15} className="text-rose-600" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-rose-700 font-mono">
                  {toPersianDigits(failedLogs.length)}
                </div>
                <div className="text-[10px] text-rose-600 mt-1 font-bold">
                  {failedLogs.length > 0 ? 'نیاز به ارسال مجدد' : 'بدون خطا'}
                </div>
              </div>

            </div>

            {/* وضعیت پیام‌رسان‌ها */}
            <div className="bg-white p-3 rounded-2xl border border-amber-200/60 shadow-2xs space-y-1.5 text-xs">
              <span className="font-bold text-slate-700 block">وضعیت درگاه‌های متصل:</span>
              <div className="flex items-center justify-between text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${settings?.baleToken ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`}></span>
                  پیام‌رسان بله
                </span>
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${settings?.rubikaToken ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`}></span>
                  روبیکا
                </span>
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${settings?.telegramToken ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`}></span>
                  تلگرام
                </span>
              </div>
            </div>

            <div className="pt-2 flex items-center gap-2 flex-wrap">
              {failedLogs.length > 0 ? (
                <button
                  type="button"
                  disabled={isResending || isLocked('bulk-resend')}
                  onClick={() => executeBulkResend(failedLogs, 'تمام پیام‌های ناموفق')}
                  className="flex-1 bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 disabled:opacity-50"
                >
                  <RefreshCw size={14} className={isResending ? 'animate-spin' : ''} />
                  ارسال مجدد ناموفق‌ها ({toPersianDigits(failedLogs.length)})
                </button>
              ) : (
                <Link
                  to="/settings"
                  className="flex-1 bg-amber-600 hover:bg-amber-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all"
                >
                  <Bot size={15} /> تنظیمات ربات‌ها
                </Link>
              )}
            </div>

          </div>
        )}
      </div>
    );
  };

  // نقشه شناسه‌ها به توابع رندر
  const renderGroupById = (groupId: GroupId, index: number) => {
    switch (groupId) {
      case 'properties':
        return renderPropertiesGroup(index);
      case 'customers':
        return renderCustomersGroup(index);
      case 'contracts':
        return renderContractsGroup(index);
      case 'messages':
        return renderMessagesGroup(index);
      default:
        return null;
    }
  };

  // محاسبات و فیلترهای گزارش‌گیری اسناد ضمانت (چک و سفته)
  const totalGuaranteeAmount = guarantees.reduce((sum, g) => sum + (Number(g.amount) || 0), 0);
  const evictionGuarantees = guarantees.filter(g => g.purpose === 'eviction' || g.purpose === 'both');
  const rentGuarantees = guarantees.filter(g => g.purpose === 'rent_payment' || g.purpose === 'both');
  const chequesList = guarantees.filter(g => g.documentType === 'cheque');
  const promissoryList = guarantees.filter(g => g.documentType === 'promissory_note');

  const filteredGuarantees = guarantees.filter((g) => {
    if (guaranteeTypeFilter !== 'all' && g.documentType !== guaranteeTypeFilter) return false;
    if (guaranteePurposeFilter !== 'all' && g.purpose !== guaranteePurposeFilter) return false;
    if (guaranteeStatusFilter !== 'all' && g.status !== guaranteeStatusFilter) return false;
    if (debouncedGuaranteeSearch.trim()) {
      const q = debouncedGuaranteeSearch.toLowerCase().trim();
      const match =
        (g.serialNumber || '').toLowerCase().includes(q) ||
        (g.delivererName || '').toLowerCase().includes(q) ||
        (g.delivererPhone || '').includes(q) ||
        (g.receiverName || '').toLowerCase().includes(q) ||
        (g.receiverPhone || '').includes(q) ||
        (g.signers || '').toLowerCase().includes(q) ||
        (g.bankName || '').toLowerCase().includes(q) ||
        (g.contractNumber || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6 pb-14 animate-in fade-in" dir="rtl">
      
      {/* زیرمجموعه ناوبری داشبورد (Requirement 5: گزارش و آمار معاملات در زیر مجموعه داشبورد) */}
      <div className="flex items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200/80 shadow-2xs">
        <Link
          to="/"
          className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white shadow-xs flex items-center gap-2"
        >
          <LayoutDashboard size={15} className="text-emerald-400" />
          <span>نمای کلی داشبورد</span>
        </Link>
        <Link
          to="/reports"
          className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-50 text-slate-700 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 shadow-2xs flex items-center gap-2 transition-all"
        >
          <BarChart3 size={15} className="text-rose-500" />
          <span>گزارش و آمار معاملات (زیرمجموعه داشبورد)</span>
          <span className="text-[10px] bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full font-bold">نمودارها و تحلیل</span>
        </Link>
      </div>

      {/* Top Banner: Action Bar & Reorder Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-800">داشبورد جامع مدیریت املاک</h2>
            <span className="text-[11px] bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1 border border-emerald-200">
              <InfinityIcon size={13} className="text-emerald-600" />
              ظرفیت: نامحدود
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            آمار لحظه‌ای و تفکیکی املاک ثبتی (فروش، رهن، اجاره)، مشتریان و متقاضیان، قراردادها و اتوماسیون
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* دکمه ورود سریع اکسل املاک */}
          <button
            onClick={() => setIsExcelImportOpen(true)}
            className="bg-sky-600 hover:bg-sky-700 text-white px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs font-bold text-xs transition-all active:scale-95"
          >
            <FileSpreadsheet size={16} /> ورود املاک از اکسل
          </button>

          {/* حالت شخصی‌سازی و جابه‌جایی ستون‌ها */}
          <button
            onClick={() => setIsCustomizeMode(!isCustomizeMode)}
            className={`px-3.5 py-2 rounded-xl flex items-center gap-1.5 text-xs font-bold transition-all border ${
              isCustomizeMode 
                ? 'bg-amber-500 text-white border-amber-500 shadow-xs' 
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Sliders size={16} />
            {isCustomizeMode ? 'خروج از حالت جابه‌جایی' : 'جابه‌جایی ستون‌ها'}
          </button>

          {isCustomizeMode && (
            <button
              onClick={handleResetLayout}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors"
              title="بازنشانی ترتیب ستون‌ها به حالت پیش‌فرض"
            >
              <RotateCcw size={14} /> بازنشانی
            </button>
          )}

          {/* دکمه صفحه گزارش‌گیری جدید و آمار تفکیکی */}
          <Link
            to="/reports"
            className="bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs font-bold text-xs transition-all active:scale-95"
            title="گزارش‌گیری تحلیلی و نمودار تفکیکی معاملات فروش، رهن و اجاره"
          >
            <BarChart3 size={16} /> گزارش‌ها و آمار تفکیکی
          </Link>

          {/* خروجی اکسل آمار */}
          <button 
            disabled={isLocked('export-stats')}
            onClick={exportStats} 
            className="bg-white border border-slate-200 text-slate-700 px-3 py-2 rounded-xl flex items-center gap-1.5 hover:bg-slate-50 transition-colors shadow-2xs font-bold text-xs disabled:opacity-50"
          >
            <Download size={15} /> خروجی اکسل آمار
          </button>
        </div>
      </div>

      {/* پیام راهنما در حالت شخصی‌سازی */}
      {isCustomizeMode && (
        <div className="bg-amber-50 border border-amber-200 p-3 rounded-2xl flex items-center justify-between text-xs text-amber-800 animate-in fade-in">
          <div className="flex items-center gap-2">
            <Sliders size={16} className="text-amber-600" />
            <span>
              <strong>حالت تغییر چیدمان فعال است:</strong> با کلیدهای پیکان روی هدر هر ستون می‌توانید اولویت و ترتیب نمایش بخش‌های مختلف را تغییر دهید. تغییرات شما به صورت خودکار ذخیره می‌شود.
            </span>
          </div>
          <button
            onClick={() => setIsCustomizeMode(false)}
            className="bg-amber-600 text-white px-3 py-1 rounded-lg font-bold hover:bg-amber-700 transition-colors"
          >
            تایید و ذخیره
          </button>
        </div>
      )}

      {/* ۱. مرکز اعلان‌های طبقه‌بندی شده بالای داشبورد (چک‌ها، قراردادها، پیام‌های سیستمی) */}
      <DashboardNotificationCenter />

      {/* ۲. ویجت خلاصه وضعیت شاخص‌های کلیدی (مجموع چک‌های دریافتی، قراردادهای در جریان، املاک فعال + نمودار) */}
      <DashboardStatusSummaryWidget />

      {/* مرکز هوشمند هشدار انقضای قراردادها و چک‌های وصول‌نشده */}
      <FinancialAlertsWidget />

      {/* ویجت نمودارهای مالی، فیلتر بازه زمانی، شخصی‌سازی ظاهر و خروجی‌های PDF، اکسل و تصویر */}
      <FinancialDashboardWidget />

      {/* ستون‌ها و کاشی‌های گروه‌بندی شده طبق معماری نرم‌افزار */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {groupOrder.map((groupId, index) => renderGroupById(groupId, index))}
      </div>

      {/* بخش نمودارهای آماری تفکیکی املاک و مشتریان */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* نمودار ۱: تفکیک دقیق واحدهای ثبتی (فروش، رهن، اجاره) */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
          <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2 h-4 bg-sky-500 rounded-full"></span>
              تفکیک واحدهای ثبت شده (معامله)
            </h3>
            <span className="text-xs text-slate-500 font-mono">مجموع: {toPersianDigits(totalProperties)}</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={propertyBreakdownChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 12 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 12 }} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
                <Bar dataKey="count" fill="#0284c7" radius={[6, 6, 0, 0]}>
                  {propertyBreakdownChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-around text-xs text-slate-600 mt-2 pt-2 border-t border-slate-100">
            {propertyBreakdownChartData.map(item => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }}></span>
                <span>{item.name}: <strong className="font-mono text-slate-800">{toPersianDigits(item.count)}</strong></span>
              </div>
            ))}
          </div>
        </div>

        {/* نمودار ۲: تفکیک مشتریان و متقاضیان */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
          <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2 h-4 bg-emerald-500 rounded-full"></span>
              تفکیک مشتریان و متقاضیان
            </h3>
            <span className="text-xs text-slate-500 font-mono">مجموع: {toPersianDigits(totalCustomers)}</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={customerBreakdownChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 12 }} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
                <Bar dataKey="count" fill="#10b981" radius={[6, 6, 0, 0]}>
                  {customerBreakdownChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-around text-xs text-slate-600 mt-2 pt-2 border-t border-slate-100 flex-wrap gap-2">
            {customerBreakdownChartData.map(item => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }}></span>
                <span>{item.name}: <strong className="font-mono text-slate-800">{toPersianDigits(item.count)}</strong></span>
              </div>
            ))}
          </div>
        </div>

        {/* نمودار ۳: روش‌های تسویه و پرداخت */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
          <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2 h-4 bg-purple-500 rounded-full"></span>
              روش‌های پرداخت معاملات
            </h3>
            <span className="text-xs text-slate-500 font-mono">{toPersianDigits(totalContracts)} معامله</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-around text-xs text-slate-600 mt-2 pt-2 border-t border-slate-100 flex-wrap gap-2">
            {pieData.map((entry, index) => (
              <div key={entry.name} className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[index] }}></span>
                <span>{entry.name}: <strong className="font-mono text-slate-800">{toPersianDigits(entry.value)}</strong></span>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* بخش گزارش‌گیری و مدیریت چک‌ها و سفته‌های ضمانت (تخلیه و اجاره) */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden space-y-4">
        {/* Header */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-sm">
              <ShieldCheck size={26} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  گزارش‌گیری و مدیریت چک‌ها و سفته‌های ضمانت
                </h3>
                <span className="bg-amber-100 text-amber-800 text-xs px-2.5 py-0.5 rounded-full font-bold">
                  {toPersianDigits(guarantees.length)} فقره
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                اسناد امانی تحویلی مستاجران به مالکان جهت ضمانت پرداخت اجاره‌بها و تخلیه به‌موقع واحد
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setEditingGuarantee(null);
                setIsGuaranteeModalOpen(true);
              }}
              className="bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all active:scale-95"
            >
              <Plus size={15} />
              <span>ثبت سند ضمانت جدید</span>
            </button>

            <button
              type="button"
              disabled={isLocked('export-guarantees')}
              onClick={exportGuaranteesExcel}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all active:scale-95 disabled:opacity-50"
            >
              <FileSpreadsheet size={15} />
              <span>خروجی اکسل</span>
            </button>

            <Link
              to="/accounting?tab=guarantees"
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
            >
              <ExternalLink size={14} />
              <span>مشاهده در سرفصل حسابداری</span>
            </Link>
          </div>
        </div>

        {/* 4 Summary Stat Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-5 sm:px-6 pt-1">
          <div className="bg-amber-50/60 border border-amber-200/70 p-3 rounded-2xl">
            <div className="text-[11px] text-amber-800 font-bold">مجموع کل ارزش ضمانت‌ها</div>
            <div className="text-base font-extrabold text-amber-900 mt-1 font-mono">
              {formatCurrency(totalGuaranteeAmount)}
            </div>
            <div className="text-[10px] text-amber-700 mt-0.5">{toPersianDigits(guarantees.length)} فقره کل اسناد</div>
          </div>

          <div className="bg-blue-50/60 border border-blue-200/70 p-3 rounded-2xl">
            <div className="text-[11px] text-blue-800 font-bold">تضمین تخلیه واحد</div>
            <div className="text-base font-extrabold text-blue-900 mt-1 font-mono">
              {toPersianDigits(evictionGuarantees.length)} <span className="text-xs font-normal">فقره</span>
            </div>
            <div className="text-[10px] text-blue-700 mt-0.5">
              ارزش: {formatCurrency(evictionGuarantees.reduce((s, g) => s + (Number(g.amount) || 0), 0))}
            </div>
          </div>

          <div className="bg-emerald-50/60 border border-emerald-200/70 p-3 rounded-2xl">
            <div className="text-[11px] text-emerald-800 font-bold">ضمانت پرداخت اجاره‌بها</div>
            <div className="text-base font-extrabold text-emerald-900 mt-1 font-mono">
              {toPersianDigits(rentGuarantees.length)} <span className="text-xs font-normal">فقره</span>
            </div>
            <div className="text-[10px] text-emerald-700 mt-0.5">
              ارزش: {formatCurrency(rentGuarantees.reduce((s, g) => s + (Number(g.amount) || 0), 0))}
            </div>
          </div>

          <div className="bg-purple-50/60 border border-purple-200/70 p-3 rounded-2xl">
            <div className="text-[11px] text-purple-800 font-bold">ترکیب اسناد دریافتی</div>
            <div className="text-xs font-extrabold text-purple-900 mt-1.5 flex items-center justify-between">
              <span>چک صیادی: <strong>{toPersianDigits(chequesList.length)}</strong></span>
              <span>سفته: <strong>{toPersianDigits(promissoryList.length)}</strong></span>
            </div>
            <div className="text-[10px] text-purple-700 mt-1">نزد املاک: {toPersianDigits(guarantees.filter(g => g.status === 'with_agency').length)} فقره</div>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="px-5 sm:px-6 flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex-1 relative">
            <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={guaranteeSearch}
              onChange={(e) => setGuaranteeSearch(e.target.value)}
              placeholder="جستجو در سریال، تحویل‌دهنده (مستأجر)، تحویل‌گیرنده (مالک)، امضاکننده/پشت‌نویس، نام بانک..."
              className="w-full pr-10 pl-4 py-2 border border-slate-200 rounded-xl text-xs bg-slate-50/60 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none transition"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={guaranteeTypeFilter}
              onChange={(e) => setGuaranteeTypeFilter(e.target.value as any)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-700 outline-none"
            >
              <option value="all">همه اسناد (چک و سفته)</option>
              <option value="cheque">فقط چک‌های صیادی</option>
              <option value="promissory_note">فقط سفته‌ها</option>
            </select>

            <select
              value={guaranteePurposeFilter}
              onChange={(e) => setGuaranteePurposeFilter(e.target.value as any)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-700 outline-none"
            >
              <option value="all">همه مقاصد ضمانت</option>
              <option value="eviction">تضمین تخلیه واحد</option>
              <option value="rent_payment">ضمانت پرداخت اجاره</option>
              <option value="both">تخلیه و پرداخت اجاره</option>
            </select>

            <select
              value={guaranteeStatusFilter}
              onChange={(e) => setGuaranteeStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-700 outline-none"
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="with_agency">امانی نزد مشاور املاک</option>
              <option value="delivered_to_landlord">تحویل داده‌شده به موجر</option>
              <option value="returned_to_tenant">عودت داده‌شده به مستأجر</option>
              <option value="executed">وصول / اجرا گذاشته شده</option>
              <option value="cancelled">ابطال / دارای اختلاف حقوقی</option>
            </select>
          </div>
        </div>

        {/* Guarantees Table */}
        <div className="overflow-x-auto px-5 sm:px-6 pb-6">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-600 font-bold border-b border-slate-200">
                <th className="p-3">نوع سند</th>
                <th className="p-3">شماره سریال</th>
                <th className="p-3">مبلغ ضمانت</th>
                <th className="p-3">سررسید</th>
                <th className="p-3">تحویل‌دهنده (مستأجر)</th>
                <th className="p-3">تحویل‌گیرنده (مالک)</th>
                <th className="p-3">امضاکننده / پشت‌نویس</th>
                <th className="p-3">بابت</th>
                <th className="p-3">وضعیت سند</th>
                <th className="p-3 text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredGuarantees.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    <ShieldCheck size={32} className="mx-auto mb-2 text-slate-300" />
                    <span>هیچ سند ضمانتی مطابق با فیلترهای انتخابی یافت نشد.</span>
                  </td>
                </tr>
              ) : (
                filteredGuarantees.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="p-3 whitespace-nowrap">
                      {g.documentType === 'cheque' ? (
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold border border-blue-200">
                          چک صیادی ({g.bankName || 'بانکی'})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-bold border border-purple-200">
                          سفته ضمانت
                        </span>
                      )}
                    </td>
                    <td className="p-3 font-mono font-bold text-slate-800 whitespace-nowrap">
                      {toPersianDigits(g.serialNumber)}
                    </td>
                    <td className="p-3 font-bold text-amber-700 whitespace-nowrap font-mono">
                      {formatCurrency(g.amount)}
                    </td>
                    <td className="p-3 text-slate-600 font-mono whitespace-nowrap">
                      {toPersianDigits(g.dueDate || '-')}
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-800">{g.delivererName}</div>
                      {g.delivererPhone && (
                        <div className="text-[10px] text-slate-400 font-mono" dir="ltr">{toPersianDigits(g.delivererPhone)}</div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-800">{g.receiverName}</div>
                      {g.receiverPhone && (
                        <div className="text-[10px] text-slate-400 font-mono" dir="ltr">{toPersianDigits(g.receiverPhone)}</div>
                      )}
                    </td>
                    <td className="p-3 text-slate-600 max-w-[150px] truncate" title={g.signers}>
                      {g.signers || '-'}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {g.purpose === 'eviction' ? (
                        <span className="text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded">تضمین تخلیه</span>
                      ) : g.purpose === 'rent_payment' ? (
                        <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded">پرداخت اجاره</span>
                      ) : (
                        <span className="text-amber-800 font-bold bg-amber-50 px-2 py-0.5 rounded">تخلیه و اجاره</span>
                      )}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <select
                        value={g.status}
                        disabled={!g.id || isLocked(`guarantee-status-${g.id}`)}
                        onChange={(e) => g.id && handleGuaranteeStatusChange(g.id, e.target.value as any)}
                        className={`text-[11px] font-bold rounded-lg px-2 py-1 border outline-none disabled:opacity-50 ${
                          g.status === 'with_agency'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : g.status === 'delivered_to_landlord'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : g.status === 'returned_to_tenant'
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : g.status === 'executed'
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        <option value="with_agency">امانی نزد املاک</option>
                        <option value="delivered_to_landlord">تحویل مالک</option>
                        <option value="returned_to_tenant">عودت به مستاجر</option>
                        <option value="executed">وصول / اجرا شده</option>
                        <option value="cancelled">ابطال / اختلاف</option>
                      </select>
                    </td>
                    <td className="p-3 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGuarantee(g);
                            setIsGuaranteeModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition"
                          title="ویرایش مشخصات سند ضمانت"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={!g.id || isLocked(`guarantee-delete-${g.id}`)}
                          onClick={() => g.id && handleDeleteGuarantee(g.id, g.serialNumber)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition disabled:opacity-50"
                          title="حذف سند ضمانت"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* بخش اختصاصی: دسته‌بندی و ارسال گروهی پیام‌های ناموفق */}
      {failedLogs.length > 0 && (
        <div className="bg-gradient-to-br from-red-50/70 via-white to-amber-50/50 p-6 rounded-3xl border border-red-200/80 shadow-sm space-y-5 animate-in slide-in-from-top-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-red-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center font-bold">
                <AlertTriangle size={22} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>مدیریت و ارسال گروهی پیام‌های ناموفق</span>
                  <span className="bg-red-500 text-white text-xs px-2.5 py-0.5 rounded-full font-mono">
                    {toPersianDigits(failedLogs.length)} پیام
                  </span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">پیام‌های ناموفق را بر اساس پیام‌رسان یا مشتری دسته‌بندی کرده و به صورت گروهی ارسال نمایید</p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={isResending || isLocked('bulk-resend')}
                onClick={() => executeBulkResend(failedLogs, 'تمام پیام‌های ناموفق')}
                className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all active:scale-95 disabled:opacity-50"
              >
                <RefreshCw size={14} className={isResending ? 'animate-spin' : ''} />
                <span>ارسال مجدد همه ناموفق‌ها ({toPersianDigits(failedLogs.length)})</span>
              </button>

              {selectedLogIds.length > 0 && (
                <button
                  type="button"
                  disabled={isResending || isLocked('bulk-resend')}
                  onClick={() => {
                    const selected = failedLogs.filter(l => selectedLogIds.includes(l.id!));
                    executeBulkResend(selected, 'موارد انتخاب شده');
                  }}
                  className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all active:scale-95 disabled:opacity-50"
                >
                  <Send size={14} />
                  <span>ارسال موارد انتخاب شده ({toPersianDigits(selectedLogIds.length)})</span>
                </button>
              )}
            </div>
          </div>

          {/* تب‌های دسته‌بندی پیام‌های ناموفق */}
          <div className="flex gap-2 border-b border-slate-200/80 pb-2">
            <button
              type="button"
              onClick={() => setActiveGroupTab('platform')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                activeGroupTab === 'platform' 
                  ? 'bg-slate-900 text-white' 
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Smartphone size={14} />
              <span>تفکیک پیام‌رسان</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveGroupTab('customer')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                activeGroupTab === 'customer' 
                  ? 'bg-slate-900 text-white' 
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Users size={14} />
              <span>تفکیک مشتریان</span>
            </button>
          </div>

          {/* کارت‌های پیام‌رسان‌ها */}
          {activeGroupTab === 'platform' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white p-3.5 rounded-xl border border-red-200 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500 font-bold">روبیکا</div>
                  <div className="text-lg font-bold text-slate-800 font-mono mt-0.5">{toPersianDigits(failedByPlatform.rubika.length)} ناموفق</div>
                </div>
                <button
                  type="button"
                  disabled={isResending || isLocked('bulk-resend') || failedByPlatform.rubika.length === 0}
                  onClick={() => executeBulkResend(failedByPlatform.rubika, 'روبیکا')}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs px-2.5 py-1.5 rounded-lg font-bold disabled:opacity-40"
                >
                  ارسال مجدد
                </button>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-red-200 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500 font-bold">بله</div>
                  <div className="text-lg font-bold text-slate-800 font-mono mt-0.5">{toPersianDigits(failedByPlatform.bale.length)} ناموفق</div>
                </div>
                <button
                  type="button"
                  disabled={isResending || isLocked('bulk-resend') || failedByPlatform.bale.length === 0}
                  onClick={() => executeBulkResend(failedByPlatform.bale, 'بله')}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-2.5 py-1.5 rounded-lg font-bold disabled:opacity-40"
                >
                  ارسال مجدد
                </button>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-red-200 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500 font-bold">تلگرام</div>
                  <div className="text-lg font-bold text-slate-800 font-mono mt-0.5">{toPersianDigits(failedByPlatform.telegram.length)} ناموفق</div>
                </div>
                <button
                  type="button"
                  disabled={isResending || isLocked('bulk-resend') || failedByPlatform.telegram.length === 0}
                  onClick={() => executeBulkResend(failedByPlatform.telegram, 'تلگرام')}
                  className="bg-sky-600 hover:bg-sky-700 text-white text-xs px-2.5 py-1.5 rounded-lg font-bold disabled:opacity-40"
                >
                  ارسال مجدد
                </button>
              </div>
            </div>
          )}

        </div>
      )}

      {/* فرم ارسال پیام همگانی */}
      <BroadcastForm />

      {/* جدول لاگ پیام‌های ارسالی */}
      <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2">
              <MessageSquare size={20} className="text-slate-600" />
              لاگ پیام‌های ارسالی سیستم
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              مجموع {toPersianDigits(messageLogs.length)} پیام ثبت شده
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={logFilter}
              onChange={(e) => {
                setLogFilter(e.target.value as any);
                setLogPage(1);
              }}
              className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl px-3 py-2 outline-none font-bold"
            >
              <option value="all">همه پیام‌ها</option>
              <option value="failed">فقط ناموفق‌ها ({failedLogs.length})</option>
              <option value="sent">فقط موفق‌ها ({sentLogs.length})</option>
            </select>
          </div>
        </div>

        {/* جدول پیام‌ها */}
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3 w-10 text-center">انتخاب</th>
                <th className="p-3">تاریخ و ساعت</th>
                <th className="p-3">مشتری</th>
                <th className="p-3">شماره تماس</th>
                <th className="p-3">پیام‌رسان</th>
                <th className="p-3">وضعیت</th>
                <th className="p-3 text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedLogs
                .slice((logPage - 1) * LOGS_PER_PAGE, logPage * LOGS_PER_PAGE)
                .map((log) => {
                  const isSelected = selectedLogIds.includes(log.id!);
                  return (
                    <tr key={log.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? 'bg-amber-50/50' : ''}`}>
                      <td className="p-3 text-center">
                        {log.status === 'failed' ? (
                          <button
                            type="button"
                            onClick={() => toggleSelectLog(log.id!)}
                            className="text-slate-400 hover:text-slate-700 transition-colors p-1"
                          >
                            {isSelected ? <CheckSquare size={16} className="text-slate-900" /> : <Square size={16} />}
                          </button>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="p-3 text-slate-500 font-mono text-xs" dir="ltr">
                        {toPersianDigits(moment(log.date).format('jYY/jMM/jDD HH:mm'))}
                      </td>
                      <td className="p-3 font-medium text-slate-800">{log.customerName}</td>
                      <td className="p-3 text-slate-600 font-mono text-xs" dir="ltr">
                        {toPersianDigits(log.phone)}
                      </td>
                      <td className="p-3 text-xs">
                        {log.messenger === 'telegram' ? (
                          <span className="text-sky-600 font-bold bg-sky-50 px-2 py-0.5 rounded">تلگرام</span>
                        ) : log.messenger === 'rubika' ? (
                          <span className="text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded">روبیکا</span>
                        ) : (
                          <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded">بله</span>
                        )}
                      </td>
                      <td className="p-3">
                        {log.status === 'sent' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md text-xs font-bold">
                            <CheckCircle2 size={14} /> موفق
                          </span>
                        ) : log.status === 'failed' ? (
                          <span className="inline-flex items-center gap-1 text-red-500 bg-red-50 px-2 py-1 rounded-md text-xs font-bold">
                            <XCircle size={14} /> ناموفق
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-blue-500 bg-blue-50 px-2 py-1 rounded-md text-xs font-bold">
                            <Clock size={14} /> در حال ارسال
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        {log.status === 'failed' && (
                          <button 
                            disabled={isResending || isLocked('bulk-resend')}
                            onClick={() => handleResendSingle(log.id!)} 
                            className="text-xs bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-lg font-bold transition-colors disabled:opacity-50"
                          >
                            ارسال مجدد
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>

          {displayedLogs.length > LOGS_PER_PAGE && (
            <div className="flex justify-between items-center mt-4 px-2">
              <span className="text-xs text-slate-500">
                نمایش {toPersianDigits((logPage - 1) * LOGS_PER_PAGE + 1)} تا {toPersianDigits(Math.min(logPage * LOGS_PER_PAGE, displayedLogs.length))} از {toPersianDigits(displayedLogs.length)}
              </span>
              <div className="flex gap-1">
                <button
                  onClick={() => setLogPage(p => Math.max(1, p - 1))}
                  disabled={logPage === 1}
                  className="px-3 py-1 bg-white border border-slate-200 rounded text-xs disabled:opacity-50"
                >
                  قبلی
                </button>
                <button
                  onClick={() => setLogPage(p => p + 1)}
                  disabled={logPage * LOGS_PER_PAGE >= displayedLogs.length}
                  className="px-3 py-1 bg-white border border-slate-200 rounded text-xs disabled:opacity-50"
                >
                  بعدی
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal for importing properties from Excel */}
      <ExcelPropertyImportModal
        isOpen={isExcelImportOpen}
        onClose={() => setIsExcelImportOpen(false)}
      />

      {/* Modal for adding/editing guarantee cheques and promissory notes */}
      <GuaranteeModal
        isOpen={isGuaranteeModalOpen}
        onClose={() => {
          setIsGuaranteeModalOpen(false);
          setEditingGuarantee(null);
        }}
        editingGuarantee={editingGuarantee}
      />

    </div>
  );
};

export default Dashboard;
