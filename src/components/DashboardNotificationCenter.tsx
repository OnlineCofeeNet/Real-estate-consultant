import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { 
  Bell, 
  AlertTriangle, 
  Clock, 
  Calendar, 
  CheckCircle2, 
  ChevronDown, 
  ChevronUp, 
  ArrowRight, 
  CreditCard, 
  FileText, 
  Server, 
  Sparkles,
  Bot,
  ShieldAlert,
  X
} from 'lucide-react';
import moment from 'moment-jalaali';
import { toPersianDigits, formatCurrency } from '../utils/format';

type NotificationCategory = 'all' | 'cheques' | 'contracts' | 'system';

interface NotificationItem {
  id: string;
  category: 'cheques' | 'contracts' | 'system';
  title: string;
  description: string;
  dateStr?: string;
  severity: 'urgent' | 'warning' | 'info';
  actionLabel: string;
  actionPath: string;
  amount?: number;
}

export const DashboardNotificationCenter: React.FC = () => {
  const [activeCategory, setActiveCategory] = useState<NotificationCategory>('all');
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const cheques = useLiveQuery(() => db.cheques.toArray()) || [];
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.get(1));
  const pendingTickets = useLiveQuery(() => db.tickets?.where('status').equals('pending_manager').toArray()) || [];

  const todayStr = moment().format('jYYYY/jMM/jDD');
  const sevenDaysLater = moment().add(7, 'days').format('jYYYY/jMM/jDD');
  const thirtyDaysLater = moment().add(30, 'days').format('jYYYY/jMM/jDD');

  // Compute notifications list
  const notifications: NotificationItem[] = useMemo(() => {
    const list: NotificationItem[] = [];

    // 1. Cheque Notifications (Overdue, Due Today, Due this week)
    cheques.forEach(c => {
      if (c.status === 'in_collection' || c.status === 'bounced') {
        const isBounced = c.status === 'bounced';
        const isPast = c.dueDate < todayStr;
        const isToday = c.dueDate === todayStr;
        const isNear = c.dueDate > todayStr && c.dueDate <= sevenDaysLater;

        if (isBounced) {
          list.push({
            id: `cheque-bounced-${c.id}`,
            category: 'cheques',
            title: `چک برگشتی به مبلغ ${formatCurrency(c.amount)}`,
            description: `شماره صیاد: ${c.sayadNumber || c.chequeNumber || 'ثبت نشده'} - طرف حساب: ${c.issuerName || 'مشتری'} (بانک: ${c.bankName || 'مشخص نشده'})`,
            dateStr: c.dueDate,
            severity: 'urgent',
            actionLabel: 'پیگیری در حسابداری',
            actionPath: '/accounting',
            amount: c.amount
          });
        } else if (isPast) {
          list.push({
            id: `cheque-past-${c.id}`,
            category: 'cheques',
            title: `سررسید معوق چک به مبلغ ${formatCurrency(c.amount)}`,
            description: `چک صیادی شماره ${c.chequeNumber || c.sayadNumber} متعلق به ${c.issuerName || 'صادرکننده'} از موعد گذشته است.`,
            dateStr: c.dueDate,
            severity: 'urgent',
            actionLabel: 'وصول چک',
            actionPath: '/accounting',
            amount: c.amount
          });
        } else if (isToday) {
          list.push({
            id: `cheque-today-${c.id}`,
            category: 'cheques',
            title: `سررسید چک امروز: ${formatCurrency(c.amount)}`,
            description: `امروز موعد وصول چک شماره ${c.chequeNumber || c.sayadNumber} به عهده بانک ${c.bankName || ''} است.`,
            dateStr: c.dueDate,
            severity: 'urgent',
            actionLabel: 'ثبت وضعیت وصول',
            actionPath: '/accounting',
            amount: c.amount
          });
        } else if (isNear) {
          list.push({
            id: `cheque-near-${c.id}`,
            category: 'cheques',
            title: `نزدیک به سررسید: چک ${formatCurrency(c.amount)}`,
            description: `چک شماره ${c.chequeNumber || c.sayadNumber} طی روزهای آینده سررسید می‌شود.`,
            dateStr: c.dueDate,
            severity: 'warning',
            actionLabel: 'مشاهده چک',
            actionPath: '/accounting',
            amount: c.amount
          });
        }
      }
    });

    // 2. Contract Expirations (Due in next 30 days or Overdue)
    contracts.forEach(cnt => {
      if (cnt.endDate && cnt.status !== 'cancelled') {
        const isOverdue = cnt.endDate < todayStr;
        const isExpiringSoon = cnt.endDate >= todayStr && cnt.endDate <= thirtyDaysLater;

        if (isOverdue) {
          list.push({
            id: `contract-overdue-${cnt.id}`,
            category: 'contracts',
            title: `انقضای قرارداد شماره ${toPersianDigits(cnt.contractNumber)}`,
            description: `قرارداد ${cnt.type === 'rent' ? 'اجاره' : 'معامله'} بین ${cnt.party1?.fullName || 'موجر'} و ${cnt.party2?.fullName || 'مستأجر'} منقضی گردیده است.`,
            dateStr: cnt.endDate,
            severity: 'urgent',
            actionLabel: 'تمدید یا تسویه',
            actionPath: '/contracts'
          });
        } else if (isExpiringSoon) {
          list.push({
            id: `contract-expiring-${cnt.id}`,
            category: 'contracts',
            title: `در شرف انقضا: قرارداد ${toPersianDigits(cnt.contractNumber)}`,
            description: `مدت قرارداد یکساله ملک در تاریخ ${toPersianDigits(cnt.endDate)} خاتمه می‌یابد.`,
            dateStr: cnt.endDate,
            severity: 'warning',
            actionLabel: 'اقدام به تمدید',
            actionPath: '/contracts'
          });
        }
      }
    });

    // 3. System Notices (Pending Manager Reviews, Bot Tokens, Backup)
    if (pendingTickets.length > 0) {
      list.push({
        id: 'system-tickets-pending',
        category: 'system',
        title: `${toPersianDigits(pendingTickets.length)} پیام/تیکت جدید نیازمند تایید مدیر`,
        description: 'هوش مصنوعی پاسخ‌های پیشنهادی را آماده کرده است. جهت تایید و ارسال از طریق بات یا ایمیل اقدام کنید.',
        severity: 'urgent',
        actionLabel: 'کارتابل تایید مدیر',
        actionPath: '/help'
      });
    }

    if (!settings?.telegramToken && !settings?.baleToken && !settings?.rubikaToken) {
      list.push({
        id: 'system-bot-tokens',
        category: 'system',
        title: 'ربات‌های پیام‌رسان فعال نشده‌اند',
        description: 'جهت ارسال خودکار فاکتور، یادآوری چک و هماهنگی مکاتبات، توکن تلگرام، بله یا روبیکا را تنظیم کنید.',
        severity: 'info',
        actionLabel: 'تنظیمات ربات‌ها',
        actionPath: '/settings'
      });
    }

    return list;
  }, [cheques, contracts, settings, pendingTickets, todayStr, sevenDaysLater, thirtyDaysLater]);

  // Filtered by category and dismissals
  const filteredNotifications = useMemo(() => {
    return notifications
      .filter(n => !dismissedIds.includes(n.id))
      .filter(n => {
        if (activeCategory === 'all') return true;
        return n.category === activeCategory;
      });
  }, [notifications, dismissedIds, activeCategory]);

  const chequeCount = notifications.filter(n => !dismissedIds.includes(n.id) && n.category === 'cheques').length;
  const contractCount = notifications.filter(n => !dismissedIds.includes(n.id) && n.category === 'contracts').length;
  const systemCount = notifications.filter(n => !dismissedIds.includes(n.id) && n.category === 'system').length;
  const totalCount = notifications.filter(n => !dismissedIds.includes(n.id)).length;

  const handleDismiss = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDismissedIds(prev => [...prev, id]);
  };

  if (totalCount === 0) {
    return null; // All clear!
  }

  return (
    <div className="bg-white rounded-3xl border border-rose-200/80 shadow-md shadow-rose-500/5 overflow-hidden transition-all">
      {/* Header bar */}
      <div className="bg-gradient-to-r from-rose-700 via-rose-600 to-amber-600 text-white p-4 sm:p-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-inner relative">
            <Bell size={20} className="text-white animate-bounce" />
            <span className="absolute -top-1 -right-1 w-4 h-4 bg-amber-400 text-rose-950 rounded-full font-bold text-[10px] flex items-center justify-center font-mono">
              {toPersianDigits(totalCount)}
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-sm sm:text-base">مرکز هشدارهای هوشمند و اعلان‌های فوری املاک</h3>
              <span className="bg-white/20 text-rose-100 text-[11px] px-2.5 py-0.5 rounded-full font-bold font-mono">
                {toPersianDigits(totalCount)} مورد فعال
              </span>
            </div>
            <p className="text-[11px] text-rose-100/90 mt-0.5">
              تفکیک هشدارهای سررسید چک‌ها، انقضای قراردادهای اجاره و پیام‌های نیازمند تصمیم مدیر
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors flex items-center gap-1 text-xs font-bold"
          >
            <span>{isCollapsed ? 'نمایش هشدارها' : 'بستن پنل'}</span>
            {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-4 sm:p-5 space-y-4">
          
          {/* Categories Tab Navigation */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                activeCategory === 'all'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>همه اعلان‌ها</span>
              <span className="bg-white/20 px-1.5 py-0.2 rounded-md font-mono">{toPersianDigits(totalCount)}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveCategory('cheques')}
              className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                activeCategory === 'cheques'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <CreditCard size={14} />
              <span>چک‌های سررسید شده</span>
              {chequeCount > 0 && (
                <span className="bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded-md font-mono font-bold">
                  {toPersianDigits(chequeCount)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveCategory('contracts')}
              className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                activeCategory === 'contracts'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FileText size={14} />
              <span>انقضای قراردادها</span>
              {contractCount > 0 && (
                <span className="bg-indigo-100 text-indigo-900 px-1.5 py-0.2 rounded-md font-mono font-bold">
                  {toPersianDigits(contractCount)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveCategory('system')}
              className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                activeCategory === 'system'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Server size={14} />
              <span>پیام‌ها و کارتابل مدیر</span>
              {systemCount > 0 && (
                <span className="bg-teal-100 text-teal-900 px-1.5 py-0.2 rounded-md font-mono font-bold">
                  {toPersianDigits(systemCount)}
                </span>
              )}
            </button>
          </div>

          {/* List of Notification Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
            {filteredNotifications.map((item) => (
              <div
                key={item.id}
                className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between ${
                  item.severity === 'urgent'
                    ? 'bg-rose-50/60 border-rose-200 hover:border-rose-300'
                    : item.severity === 'warning'
                    ? 'bg-amber-50/60 border-amber-200 hover:border-amber-300'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${
                        item.severity === 'urgent' ? 'bg-rose-600 animate-ping' : item.severity === 'warning' ? 'bg-amber-500' : 'bg-blue-500'
                      }`} />
                      <h4 className="font-extrabold text-xs text-slate-800 tracking-tight">{item.title}</h4>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleDismiss(item.id, e)}
                      className="text-slate-400 hover:text-slate-600 p-0.5 rounded-lg transition-colors"
                      title="پنهان کردن موقت"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{item.description}</p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-xs">
                  {item.dateStr && (
                    <span className="text-[10px] text-slate-500 flex items-center gap-1 font-mono">
                      <Clock size={12} className="text-slate-400" />
                      موعد: {toPersianDigits(item.dateStr)}
                    </span>
                  )}
                  <Link
                    to={item.actionPath}
                    className={`font-bold text-[11px] flex items-center gap-1 hover:underline ${
                      item.severity === 'urgent' ? 'text-rose-700' : item.severity === 'warning' ? 'text-amber-800' : 'text-teal-700'
                    }`}
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight size={12} />
                  </Link>
                </div>
              </div>
            ))}
          </div>

        </div>
      )}
    </div>
  );
};
