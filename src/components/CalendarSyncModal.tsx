import React, { useState, useMemo } from 'react';
import { 
  Calendar, 
  CheckCircle2, 
  ExternalLink, 
  Download, 
  Clock, 
  FileText, 
  Coins, 
  Building2, 
  X, 
  RefreshCw,
  Search,
  Filter,
  CheckSquare,
  AlertCircle
} from 'lucide-react';
import toast from 'react-hot-toast';
import { db, useLiveQuery } from '../db/db';
import { toPersianDigits, formatCurrency } from '../utils/format';
import { 
  createGoogleCalendarUrl, 
  createOutlookCalendarUrl, 
  generateICSContent, 
  downloadICSFile 
} from '../utils/calendarSync';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { sanitizeUrl } from '../utils/sanitize';

interface CalendarSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetContractId?: number;
}

export const CalendarSyncModal: React.FC<CalendarSyncModalProps> = ({
  isOpen,
  onClose,
  targetContractId
}) => {
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];
  const cheques = useLiveQuery(() => db.cheques.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.get(1));

  const [activeTab, setActiveTab] = useState<'all' | 'contracts' | 'cheques'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  const { isLocked, runWithLock } = useSubmitLock();

  // Collect all calendar events from contracts and cheques
  const allEvents = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      description: string;
      location?: string;
      jalaliDate: string;
      category: 'contract_expiry' | 'rent_due' | 'cheque_due';
      amount?: number;
      partyName?: string;
      code?: string;
    }> = [];

    // Contracts: Expiration and Rent Due Days
    contracts.forEach((c) => {
      if (c.status === 'cancelled') return;

      // Expiry Date
      if (c.endDate) {
        const title = `انقضای قرارداد ${c.contractNumber} (${c.type === 'sale' ? 'مبایعه‌نامه' : 'اجاره‌نامه'})`;
        const p1 = c.party1?.fullName || 'طرف اول';
        const p2 = c.party2?.fullName || 'طرف دوم';
        const desc = `قرارداد شماره ${c.contractNumber}\nطرفین: ${p1} و ${p2}\nملک: ${c.propertyAddress || c.propertyType || 'ثبت شده در سامانه'}\nتلفن: ${c.party1?.phone || c.party2?.phone || ''}`;

        list.push({
          id: `contract_exp_${c.id}`,
          title,
          description: desc,
          location: c.propertyAddress || settings?.address || '',
          jalaliDate: c.endDate,
          category: 'contract_expiry',
          partyName: `${p1} / ${p2}`,
          code: c.contractNumber
        });
      }

      // Renewal Date if set
      if (c.renewalDate) {
        list.push({
          id: `contract_renew_${c.id}`,
          title: `موعد تمدید قرارداد ${c.contractNumber}`,
          description: `تمدید قرارداد شماره ${c.contractNumber}\nطرفین: ${c.party1?.fullName || ''} و ${c.party2?.fullName || ''}`,
          location: c.propertyAddress || '',
          jalaliDate: c.renewalDate,
          category: 'contract_expiry',
          partyName: c.party2?.fullName || c.party1?.fullName,
          code: c.contractNumber
        });
      }
    });

    // Cheques: Due Dates
    cheques.forEach((ch) => {
      if (ch.status === 'collected' || ch.status === 'returned') return;
      if (ch.dueDate) {
        const title = `سررسید چک ${ch.type === 'receivable' ? 'دریافتی' : 'پرداختی'} - ${formatCurrency(ch.amount)} (${ch.bankName})`;
        const desc = `چک ${ch.type === 'receivable' ? 'دریافتی از' : 'پرداختی به'} ${ch.issuerName || ch.recipientName}\nبانک: ${ch.bankName}\nشناسه صیادی: ${ch.sayadNumber || '—'}\nمبلغ: ${formatCurrency(ch.amount)}`;

        list.push({
          id: `cheque_due_${ch.id}`,
          title,
          description: desc,
          location: ch.bankName || '',
          jalaliDate: ch.dueDate,
          category: 'cheque_due',
          amount: ch.amount,
          partyName: ch.issuerName || ch.recipientName,
          code: ch.sayadNumber || ch.chequeNumber
        });
      }
    });

    // Sort by jalaliDate
    return list.sort((a, b) => a.jalaliDate.localeCompare(b.jalaliDate));
  }, [contracts, cheques, settings]);

  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (targetContractId && !ev.id.includes(`_${targetContractId}`)) {
        // If opened for a specific contract
        return false;
      }
      if (activeTab === 'contracts' && ev.category !== 'contract_expiry') return false;
      if (activeTab === 'cheques' && ev.category !== 'cheque_due') return false;

      if (debouncedSearchTerm.trim()) {
        const needle = debouncedSearchTerm.toLowerCase();
        const haystack = `${ev.title} ${ev.description} ${ev.jalaliDate} ${ev.partyName || ''} ${ev.code || ''}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [allEvents, activeTab, debouncedSearchTerm, targetContractId]);

  const handleDownloadAllICS = () => runWithLock('download-all-ics', async () => {
    if (filteredEvents.length === 0) {
      toast.error('رویدادی برای ذخیره وجود ندارد.');
      return;
    }
    const icsString = generateICSContent(filteredEvents.map(e => ({
      id: e.id,
      title: e.title,
      description: e.description,
      location: e.location,
      jalaliDate: e.jalaliDate
    })));

    downloadICSFile(`Faraz-ERP-Calendar-${Date.now()}.ics`, icsString);
    toast.success('فایل استاندارد تقویم (.ics) ایجاد و دانلود شد. می‌توانید آن را در اوتلوک یا تقویم گوشی باز کنید.');
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-500/20 text-blue-300 border border-blue-400/30 flex items-center justify-center">
              <Calendar size={24} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-white">
                همگام‌سازی تاریخ‌های انقضا و سررسید با Google Calendar و Outlook
              </h3>
              <p className="text-xs text-blue-200/80 mt-0.5">
                اتصال و ارسال مستقیم تاریخ انقضای قراردادها و سررسید چک‌ها به تقویم ابری یا خروجی تقویم یکپارچه
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Toolbar & Filters */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          {/* Tabs */}
          <div className="flex items-center gap-1.5 bg-slate-200/80 p-1 rounded-2xl text-xs font-bold w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${
                activeTab === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              همه رویدادها ({toPersianDigits(allEvents.length)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('contracts')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${
                activeTab === 'contracts' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              انقضای قراردادها
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cheques')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${
                activeTab === 'cheques' ? 'bg-white text-purple-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              سررسید چک‌ها
            </button>
          </div>

          {/* Search & Download All */}
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <div className="relative flex-1 sm:w-56">
              <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="جستجو در قرارداد، شخص یا تاریخ..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-3 pr-8 py-1.5 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={handleDownloadAllICS}
              disabled={isLocked('download-all-ics')}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              title="خروجی تقویم یکپارچه برای اوتلوک و تقویم گوشی"
            >
              <Download size={15} />
              <span className="hidden sm:inline">{isLocked('download-all-ics') ? 'در حال آماده‌سازی...' : 'دانلود تقویم (.ics)'}</span>
            </button>
          </div>
        </div>

        {/* Integration Instructions Bar */}
        <div className="bg-blue-50/80 px-4 py-2.5 border-b border-blue-100 flex items-center justify-between text-xs text-blue-900">
          <div className="flex items-center gap-2">
            <span className="text-base">📅</span>
            <span>
              با کلیک روی «Google Calendar» یا «Outlook»، تقویم رسمی شما مستقیماً باز شده و رویداد با تاریخ و یادآوری ثبت می‌گردد.
            </span>
          </div>
          <span className="text-[11px] bg-blue-200/80 text-blue-900 px-2 py-0.5 rounded-md font-bold hidden md:inline">
            تبدیل خودکار شمسی به میلادی
          </span>
        </div>

        {/* Events List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filteredEvents.length === 0 ? (
            <div className="p-12 text-center text-slate-400 space-y-2">
              <Calendar size={40} className="mx-auto text-slate-300" />
              <p className="font-bold text-sm text-slate-600">هیچ موعد سررسید یا انقضایی یافت نشد.</p>
              <p className="text-xs">اطلاعات تاریخ انقضای قراردادها یا سررسید چک‌های صیادی پس از ثبت در سامانه اینجا نمایش داده می‌شوند.</p>
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const googleUrl = sanitizeUrl(createGoogleCalendarUrl({
                title: ev.title,
                description: ev.description,
                location: ev.location,
                jalaliDate: ev.jalaliDate
              })) || '#';

              const outlookUrl = sanitizeUrl(createOutlookCalendarUrl({
                title: ev.title,
                description: ev.description,
                location: ev.location,
                jalaliDate: ev.jalaliDate
              })) || '#';

              const isContract = ev.category === 'contract_expiry';

              return (
                <div
                  key={ev.id}
                  className="bg-white rounded-2xl p-3.5 border border-slate-200/80 hover:border-blue-300 hover:shadow-xs transition-all flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  {/* Event Info */}
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                      isContract 
                        ? 'bg-blue-100 text-blue-800 border border-blue-200' 
                        : 'bg-purple-100 text-purple-800 border border-purple-200'
                    }`}>
                      {isContract ? <FileText size={18} /> : <Coins size={18} />}
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                          isContract ? 'bg-blue-50 text-blue-700' : 'bg-purple-50 text-purple-700'
                        }`}>
                          {isContract ? 'انقضای قرارداد' : 'سررسید چک صیادی'}
                        </span>
                        <span className="font-mono font-bold text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                          {toPersianDigits(ev.jalaliDate)}
                        </span>
                      </div>

                      <h4 className="font-bold text-xs sm:text-sm text-slate-900">
                        {ev.title}
                      </h4>

                      <p className="text-[11px] text-slate-500 line-clamp-1">
                        {ev.description.split('\n')[0]}
                      </p>
                    </div>
                  </div>

                  {/* Quick Sync Action Buttons */}
                  <div className="flex items-center gap-1.5 self-end md:self-center shrink-0">
                    {/* Google Calendar */}
                    <a
                      href={googleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 font-bold text-xs transition flex items-center gap-1 shadow-2xs"
                      title="ارسال مستقیم به تقویم گوگل"
                    >
                      <ExternalLink size={13} />
                      <span>Google Calendar</span>
                    </a>

                    {/* Outlook Calendar */}
                    <a
                      href={outlookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 font-bold text-xs transition flex items-center gap-1 shadow-2xs"
                      title="ارسال مستقیم به تقویم اوتلوک"
                    >
                      <ExternalLink size={13} />
                      <span>Outlook</span>
                    </a>

                    {/* Download single ICS */}
                    <button
                      type="button"
                      disabled={isLocked(`download-ics-${ev.id}`)}
                      onClick={() => runWithLock(`download-ics-${ev.id}`, async () => {
                        const ics = generateICSContent([{
                          id: ev.id,
                          title: ev.title,
                          description: ev.description,
                          location: ev.location,
                          jalaliDate: ev.jalaliDate
                        }]);
                        downloadICSFile(`${ev.id}.ics`, ics);
                        toast.success('فایل رویداد تقویم دانلود شد');
                      })}
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition disabled:opacity-50"
                      title="دانلود فایل .ics"
                    >
                      <Download size={14} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <CheckCircle2 size={14} className="text-emerald-600" />
            <span>پشتیبانی از تمام پلتفرم‌ها: تقویم گوگل، اوتلوک مایکروسافت، تقویم اپل و اندروید</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-xl transition cursor-pointer"
          >
            بستن
          </button>
        </div>

      </div>
    </div>
  );
};
