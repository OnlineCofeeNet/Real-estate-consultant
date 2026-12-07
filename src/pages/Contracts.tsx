import React, { useState } from 'react';
import { db } from '../db/db';
import toast from 'react-hot-toast';
import { useLiveQuery } from 'dexie-react-hooks';
import moment from 'moment-jalaali';
import { numberToWords } from '../utils/helpers';
import { 
  toPersianDigits, 
  toEnglishDigits, 
  normalizeSearchQuery, 
  formatCurrency, 
  appendAgencySignature,
  createInvoiceMessengerMessage
} from '../utils/format';
import type { Customer, Contract } from '../types';
import { createContractJournalEntry } from '../utils/accountingService';
import { moveToTrash } from '../utils/trashService';
import { RecycleBinModal } from '../components/RecycleBinModal';
import { 
  Printer, Save, Calculator, CheckCircle2, Eye, Calendar, 
  CalendarCheck, Clock, Plus, Trash2, ArrowRight, FileText, 
  Search, Filter, Building2, User, Check, CreditCard, Banknote,
  Send, RotateCw, RefreshCw, X, AlertCircle, Share2, CalendarPlus, Download,
  UserCheck, Percent, HelpCircle, ChevronDown, ChevronUp, RotateCcw,
  Camera, Image as ImageIcon, Sparkles
} from 'lucide-react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import axios from 'axios';
import { InvoicePrintPreviewModal } from '../components/InvoicePrintPreviewModal';
import { RealEstateCalculatorWidget } from '../components/RealEstateCalculatorWidget';
import { PersianDatePicker } from '../components/PersianDatePicker';
import { ContractDocumentScannerModal } from '../components/ContractDocumentScannerModal';
import { CalendarSyncModal } from '../components/CalendarSyncModal';
import { DeepSeekAiAssistantModal } from '../components/DeepSeekAiAssistantModal';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { normalizeContractPayload, compactPayload } from '../utils/payloadNormalizer';

import DatePicker from 'react-multi-date-picker';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';

const getTodayJalali = () => moment().format('jYYYY/jMM/jDD');
const getOneYearLaterJalali = (dateStr: string) => {
  try {
    return moment(dateStr, 'jYYYY/jMM/jDD').add(1, 'jYear').format('jYYYY/jMM/jDD');
  } catch (e) {
    return '';
  }
};

const defaultStartDate = getTodayJalali();
const initialContractState: Partial<Contract> = {
  contractNumber: '',
  date: defaultStartDate,
  endDate: getOneYearLaterJalali(defaultStartDate),
  type: 'rent',
  party1Role: 'موجر',
  party2Role: 'مستأجر',
  party1: null,
  party2: null,
  price: 0,
  rent: 0,
  commission: 0,
  tax: 0,
  totalPayable: 0,
  party1PaymentMethod: 'cash',
  party2PaymentMethod: 'cash',
  party1ChequeDate: '',
  party2ChequeDate: '',
  rentDueDay: 1,
  agentName: '',
  agentPhone: '',
  agentCommissionPercent: undefined,
  agentShareAmount: 0,
  status: 'draft'
};

const Contracts = () => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const customers = useLiveQuery(() => db.customers.toArray());
  const contracts = useLiveQuery(() => db.contracts.toArray());
  
  // Navigation tabs: 'list' (لیست قراردادها و فاکتورها) or 'new' (صدور فاکتور جدید)
  const [activeTab, setActiveTab] = useState<'new' | 'list'>('new');
  const [step, setStep] = useState(1);
  const [contractData, setContractData] = useState<Partial<Contract>>(initialContractState);
  const [isDeepSeekOpen, setIsDeepSeekOpen] = useState(false);

  
  const [selectedContracts, setSelectedContracts] = useState<Set<number>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const { isLocked, runWithLock } = useSubmitLock();
  const [search1, setSearch1] = useState('');
  const [search2, setSearch2] = useState('');
  const debouncedSearch1 = useDebounce(search1, 300);
  const debouncedSearch2 = useDebounce(search2, 300);
  
  const [showInvoice, setShowInvoice] = useState(false);
  const [isReprintMode, setIsReprintMode] = useState(false);
  const [printTarget, setPrintTarget] = useState<'party1' | 'party2' | 'both'>('both');

  // Guarantees & Print Preview
  const guarantees = useLiveQuery(() => db.guarantees.toArray()) || [];
  const [showPrintPreviewModal, setShowPrintPreviewModal] = useState(false);
  const [previewContract, setPreviewContract] = useState<Contract | null>(null);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);

  // Scanned Documents & Camera Modal
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [scanningContract, setScanningContract] = useState<Contract | null>(null);

  // Calendar Sync Modal (Google Calendar & Outlook)
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarTargetContractId, setCalendarTargetContractId] = useState<number | undefined>(undefined);

  // Resend Invoice Modal
  const [resendModalOpen, setResendModalOpen] = useState(false);
  const [resendContract, setResendContract] = useState<Contract | null>(null);
  const [resendTarget, setResendTarget] = useState<'both' | 'party1' | 'party2'>('both');
  const [resendPlatform, setResendPlatform] = useState<'all' | 'telegram' | 'bale' | 'rubika'>('all');
  const [resendMessageText, setResendMessageText] = useState('');
  const [isResending, setIsResending] = useState(false);

  // Contract Renewal Modal
  const [renewalModalOpen, setRenewalModalOpen] = useState(false);
  const [renewalContract, setRenewalContract] = useState<Contract | null>(null);
  const [renewalStartDate, setRenewalStartDate] = useState('');
  const [renewalEndDate, setRenewalEndDate] = useState('');
  const [renewalPrice, setRenewalPrice] = useState(0);
  const [renewalRent, setRenewalRent] = useState(0);
  const [renewalRentDueDay, setRenewalRentDueDay] = useState(1);

  // List filters and search
  const [listSearch, setListSearch] = useState('');
  const debouncedListSearch = useDebounce(listSearch, 300);
  const [listFilter, setListFilter] = useState<'all' | 'rent' | 'sale' | 'cheque'>('all');
  const [listDateFrom, setListDateFrom] = useState('');
  const [listDateTo, setListDateTo] = useState('');
  const [listAgent, setListAgent] = useState('');
  const [isListAdvancedOpen, setIsListAdvancedOpen] = useState(false);
  const [showRecycleBin, setShowRecycleBin] = useState(false);

  // Available unique agents for filtering
  const availableAgents = React.useMemo(() => {
    const set = new Set<string>();
    (settings?.agents || []).forEach(a => { if (a.fullName?.trim()) set.add(a.fullName.trim()); });
    (contracts || []).forEach(c => { if (c.agentName?.trim()) set.add(c.agentName.trim()); });
    return Array.from(set).sort();
  }, [settings?.agents, contracts]);

  // Optional Agent / Facilitator (مباشر قرارداد)
  const [showAgentSection, setShowAgentSection] = useState(false);

  // Commission Calculator state
  const [customCommissionRate, setCustomCommissionRate] = useState<number | ''>('');
  const [customTaxRate, setCustomTaxRate] = useState<number | ''>('');

  const calculateTotal = async () => {
    await runWithLock('calculate', async () => {
      try {
        const res = await axios.post('/api/finance/calculate-invoice', compactPayload({
          dealType: contractData.type === 'sale' ? 'sale' : 'rent',
          price: Number(contractData.price || 0),
          rent: Number(contractData.rent || 0),
          discountPercent: Number(contractData.discountPercent || 0),
          discountCode: contractData.discountCode?.trim() || undefined,
          agentCommissionPercent: contractData.agentCommissionPercent !== undefined
            ? Number(contractData.agentCommissionPercent)
            : undefined
        }));

        if (!res.data?.success || !res.data?.data) {
          toast.error(res.data?.error || 'خطا در محاسبه رسمی کمیسیون از سرور');
          return;
        }

        const q = res.data.data;
        setContractData(prev => ({
          ...prev,
          commission: q.netCommission,
          tax: q.tax,
          totalPayable: q.totalPayable,
          discountPercent: q.discountPercent,
          discountCode: q.discountCode,
          discountAmount: q.discountAmount,
          agentShareAmount: q.agentShareAmount,
          quoteId: q.quoteId,
          calculationSignature: q.signature,
          // Reset POS verification if amounts changed
          party1PosStatus: undefined,
          party2PosStatus: undefined,
          party1PosReceipt: undefined,
          party2PosReceipt: undefined,
          party1PosVerificationSignature: undefined,
          party2PosVerificationSignature: undefined
        }));

        toast.success('محاسبه قانونی کمیسیون، تخفیف و مالیات توسط سرور انجام و امضا شد');
        setStep(3);
      } catch (err: any) {
        const msg = err?.response?.data?.error || 'خطا در برقراری ارتباط با سرور جهت محاسبه معتبر فاکتور';
        toast.error(msg);
      }
    });
  };

  const sendAutoSms = async (contract: Partial<Contract>) => {
    if (!settings?.autoSendSmsInvoice || !settings?.smsProvider || settings.smsProvider === 'none') return;
    try {
      const amount = contract.totalPayable || 0;
      const tpl = settings.smsTemplateText || 'فاکتور شماره {contract} صادر شد. مبلغ قابل پرداخت: {amount} تومان.';

      if (contract.party1?.phone) {
        const msg1 = tpl
          .replace('{name}', contract.party1.fullName || '')
          .replace('{contract}', contract.contractNumber || '')
          .replace('{amount}', toPersianDigits(amount.toString()));
        axios.post('/api/bot/send-sms', { phone: contract.party1.phone, message: msg1 }).catch(() => console.log('sms fail'));
      }
      if (contract.party2?.phone) {
        const msg2 = tpl
          .replace('{name}', contract.party2.fullName || '')
          .replace('{contract}', contract.contractNumber || '')
          .replace('{amount}', toPersianDigits(amount.toString()));
        axios.post('/api/bot/send-sms', { phone: contract.party2.phone, message: msg2 }).catch(() => console.log('sms fail'));
      }
    } catch {}
  };

  const handleSave = async () => {
    await runWithLock('save', async () => {
      if (!contractData.party1 || !contractData.party2) {
        toast.error('لطفا اطلاعات طرفین را کامل کنید');
        return;
      }

      if (!contractData.contractNumber) {
        toast.error('شماره قرارداد الزامی است');
        return;
      }

      if (!contractData.quoteId || !contractData.calculationSignature) {
        toast.error('محاسبه سرور فاکتور نامعتبر یا منقضی شده است؛ لطفاً مرحله محاسبه را مجدداً انجام دهید.');
        return;
      }

      try {
        // Check for duplicate contract number
        const existingContract = await db.contracts.where('contractNumber').equals(contractData.contractNumber).first();
        if (existingContract) {
          toast.error('شماره قرارداد وارد شده تکراری است. امکان ثبت دو قرارداد با یک شماره وجود ندارد.');
          return;
        }

        // Verify totals server-side before saving so client DOM/state tampering cannot alter payable amounts
        const verifyQuoteRes = await axios.post('/api/finance/calculate-invoice', compactPayload({
          dealType: contractData.type === 'sale' ? 'sale' : 'rent',
          price: Number(contractData.price || 0),
          rent: Number(contractData.rent || 0),
          discountPercent: Number(contractData.discountPercent || 0),
          discountCode: contractData.discountCode?.trim() || undefined,
          agentCommissionPercent: contractData.agentCommissionPercent !== undefined
            ? Number(contractData.agentCommissionPercent)
            : undefined
        }));

        if (!verifyQuoteRes.data?.success || !verifyQuoteRes.data?.data) {
          toast.error('تأیید نهایی مبلغ از سرور ناموفق بود.');
          return;
        }

        const authQuote = verifyQuoteRes.data.data;
        const normalizedFields = normalizeContractPayload(contractData);
        const contractToSave = compactPayload({
          ...contractData,
          ...normalizedFields,
          commission: authQuote.netCommission,
          tax: authQuote.tax,
          totalPayable: authQuote.totalPayable,
          discountPercent: authQuote.discountPercent,
          discountCode: authQuote.discountCode,
          discountAmount: authQuote.discountAmount,
          agentShareAmount: authQuote.agentShareAmount,
          quoteId: authQuote.quoteId,
          calculationSignature: authQuote.signature,
          status: 'completed' as const,
          createdAt: Date.now()
        }) as Contract;

        const newId = await db.contracts.add(contractToSave);

        // Register corresponding invoice in Dexie for Finance tracking
        const p1Paid = contractToSave.party1PaymentMethod && contractToSave.party1PaymentMethod !== 'cheque' && contractToSave.party1PaymentMethod !== 'credit'
          ? authQuote.party1Share
          : 0;
        const p2Paid = contractToSave.party2PaymentMethod && contractToSave.party2PaymentMethod !== 'cheque' && contractToSave.party2PaymentMethod !== 'credit'
          ? authQuote.party2Share
          : 0;
        const initialPaid = Math.min(authQuote.totalPayable, p1Paid + p2Paid);
        await db.invoices.add(compactPayload({
          invoiceNumber: `INV-${contractToSave.contractNumber}`,
          contractNumber: contractToSave.contractNumber,
          customerId: contractToSave.party1?.id,
          customerName: `${contractToSave.party1?.fullName || ''} / ${contractToSave.party2?.fullName || ''}`.trim(),
          total: authQuote.totalPayable,
          paidAmount: initialPaid,
          issuedAt: Date.now(),
          status: initialPaid >= authQuote.totalPayable ? 'paid' : initialPaid > 0 ? 'partial' : 'unpaid'
        }) as any);

        toast.success('قرارداد با موفقیت ثبت شد');
        sendAutoSms(contractToSave);

        // Automatically issue balanced double-entry accounting voucher
        try {
          await createContractJournalEntry({
            contractNumber: contractToSave.contractNumber || String(newId),
            date: contractToSave.date || defaultStartDate,
            type: contractToSave.type || 'sale',
            commission: contractToSave.commission || 0,
            tax: contractToSave.tax || 0,
            totalPayable: contractToSave.totalPayable || 0,
            party1PaymentMethod: contractToSave.party1PaymentMethod,
            party2PaymentMethod: contractToSave.party2PaymentMethod,
            party1Name: contractToSave.party1?.fullName,
            party2Name: contractToSave.party2?.fullName,
            agentName: contractToSave.agentName,
            agentPhone: contractToSave.agentPhone,
            agentLicenseCode: contractToSave.agentLicenseCode,
            agentCommissionPercent: contractToSave.agentCommissionPercent,
            agentShareAmount: contractToSave.agentShareAmount
          });
        } catch (accErr: any) {
          console.warn('Accounting voucher notice:', accErr.message);
        }

        // Update tenant in customers collection for 1-year automation
        if (contractToSave.type === 'rent') {
          const tenant = (contractToSave.party1Role === 'مستأجر' ? contractToSave.party1 : contractToSave.party2) || contractToSave.party2;
          if (tenant?.id) {
            await db.customers.update(tenant.id, {
              contractStartDate: contractToSave.date,
              contractEndDate: contractToSave.endDate,
              rentDueDay: contractToSave.rentDueDay || 1
            });
          }
        }

        // Auto-send messages if enabled
        if (settings?.autoSendInvoices) {
          const messageText = createInvoiceMessengerMessage(contractToSave, settings, false);
          setTimeout(() => {
            if (contractToSave.party1) sendAutoMessage(contractToSave.party1, messageText);
            if (contractToSave.party2) sendAutoMessage(contractToSave.party2, messageText);
          }, 1000);
        }

        setContractData({ ...contractToSave, id: newId });
        setIsReprintMode(false);
        setShowInvoice(true);
      } catch (err: any) {
        toast.error(err?.response?.data?.error || 'خطا در ثبت قرارداد');
      }
    });
  };

  const sendAutoMessage = async (customer: Customer, text: string) => {
    const finalMessage = appendAgencySignature(text, settings);
    const activePlatforms = [];
    const tgTarget = customer.telegramId?.trim() || customer.messengerId?.trim();
    const baleTarget = customer.baleId?.trim() || customer.messengerId?.trim();
    const rubikaTarget = customer.rubikaId?.trim() || customer.messengerId?.trim();

    if (settings?.telegramToken && tgTarget) activePlatforms.push({ name: 'telegram', token: settings.telegramToken, id: tgTarget });
    if (settings?.baleToken && baleTarget) activePlatforms.push({ name: 'bale', token: settings.baleToken, id: baleTarget });
    if (settings?.rubikaToken && rubikaTarget) activePlatforms.push({ name: 'rubika', token: settings.rubikaToken, id: rubikaTarget });

    for (const p of activePlatforms) {
      const cleanChatId = toEnglishDigits(p.id).trim();
      try {
        const res = await axios.post('/api/send-message', {
          platform: p.name,
          chatId: cleanChatId,
          message: finalMessage
        });
        await db.messageLogs.add({
          date: Date.now(),
          customerName: customer.fullName,
          phone: customer.phone,
          messenger: p.name,
          message: finalMessage,
          status: res.data?.success ? 'sent' : 'failed',
          chatId: cleanChatId
        } as any);
      } catch {
        await db.messageLogs.add({
          date: Date.now(),
          customerName: customer.fullName,
          phone: customer.phone,
          messenger: p.name,
          message: finalMessage,
          status: 'failed',
          chatId: cleanChatId
        } as any);
      }
    }
  };

  const openInvoiceForContract = (contract: Contract, isReprint: boolean = true) => {
    setContractData(contract);
    setIsReprintMode(isReprint);
    setShowInvoice(true);
  };

  // Open Resend Invoice Modal with reprint text
  const handleOpenResendModal = (contract: Contract) => {
    setResendContract(contract);
    const msg = createInvoiceMessengerMessage(contract, settings, true);
    setResendMessageText(msg);
    setResendTarget('both');
    setResendPlatform('all');
    setResendModalOpen(true);
  };

  const executeResend = async () => {
    await runWithLock('resend', async () => {
      if (!resendContract) return;

      setIsResending(true);
      const toastId = toast.loading('در حال ارسال مجدد فاکتور به پیام‌رسان‌ها (با ذکر چاپ مجدد)...');

      const recipients: { customer: Customer; role: string }[] = [];
      if ((resendTarget === 'party1' || resendTarget === 'both') && resendContract.party1) {
        recipients.push({ customer: resendContract.party1, role: resendContract.party1Role || 'طرف اول' });
      }
      if ((resendTarget === 'party2' || resendTarget === 'both') && resendContract.party2) {
        recipients.push({ customer: resendContract.party2, role: resendContract.party2Role || 'طرف دوم' });
      }

      if (recipients.length === 0) {
        toast.error('هیچ مخاطبی برای ارسال انتخاب نشده است', { id: toastId });
        setIsResending(false);
        return;
      }

      let successCount = 0;

      for (const { customer } of recipients) {
        const activePlatforms = [];
        const tgId = customer.telegramId?.trim() || customer.messengerId?.trim();
        const baleId = customer.baleId?.trim() || customer.messengerId?.trim();
        const rubikaId = customer.rubikaId?.trim() || customer.messengerId?.trim();

        if ((resendPlatform === 'all' || resendPlatform === 'telegram') && settings?.telegramToken && tgId) {
          activePlatforms.push({ name: 'telegram', token: settings.telegramToken, id: tgId });
        }
        if ((resendPlatform === 'all' || resendPlatform === 'bale') && settings?.baleToken && baleId) {
          activePlatforms.push({ name: 'bale', token: settings.baleToken, id: baleId });
        }
        if ((resendPlatform === 'all' || resendPlatform === 'rubika') && settings?.rubikaToken && rubikaId) {
          activePlatforms.push({ name: 'rubika', token: settings.rubikaToken, id: rubikaId });
        }

        for (const p of activePlatforms) {
          const cleanChatId = toEnglishDigits(p.id).trim();
          try {
            const res = await axios.post('/api/send-message', {
              platform: p.name,
              chatId: cleanChatId,
              message: resendMessageText
            });
            await db.messageLogs.add({
              date: Date.now(),
              customerName: customer.fullName,
              phone: customer.phone,
              messenger: p.name,
              message: resendMessageText,
              status: res.data?.success ? 'sent' : 'failed',
              chatId: cleanChatId
            } as any);
            if (res.data?.success) successCount++;
          } catch {
            await db.messageLogs.add({
              date: Date.now(),
              customerName: customer.fullName,
              phone: customer.phone,
              messenger: p.name,
              message: resendMessageText,
              status: 'failed',
              chatId: cleanChatId
            } as any);
          }
        }
      }

      setIsResending(false);
      toast.dismiss(toastId);
      if (successCount > 0) {
        toast.success(`فاکتور چاپ مجدد با موفقیت برای ${toPersianDigits(successCount)} پیام‌رسان ارسال شد.`);
        setResendModalOpen(false);
      } else {
        toast.error('ارسال پیام با خطا مواجه شد. لطفاً توکن پیام‌رسان‌ها و آیدی مخاطبان را بررسی فرمایید.');
      }
    });
  };

  // Open Contract Renewal Modal
  const handleOpenRenewalModal = (contract: Contract) => {
    setRenewalContract(contract);
    const startD = contract.endDate || moment().format('jYYYY/jMM/jDD');
    const endD = moment(startD, 'jYYYY/jMM/jDD').add(1, 'jYear').format('jYYYY/jMM/jDD');
    setRenewalStartDate(startD);
    setRenewalEndDate(endD);
    setRenewalPrice(contract.price || 0);
    setRenewalRent(contract.rent || 0);
    setRenewalRentDueDay(contract.rentDueDay || 1);
    setRenewalModalOpen(true);
  };

  const executeRenewal = async () => {
    await runWithLock('renewal', async () => {
      if (!renewalContract || !renewalContract.id) return;

      try {
        const res = await axios.post('/api/finance/calculate-invoice', compactPayload({
          dealType: renewalContract.type === 'sale' ? 'sale' : 'rent',
          price: Number(renewalPrice || 0),
          rent: Number(renewalRent || 0),
          agentCommissionPercent: renewalContract.agentCommissionPercent
        }));

        if (!res.data?.success || !res.data?.data) {
          toast.error('محاسبه رسمی تمدید از سرور ناموفق بود');
          return;
        }
        const q = res.data.data;
        const updatedCount = (renewalContract.renewedCount || 0) + 1;

        await db.contracts.update(renewalContract.id, {
          date: renewalStartDate,
          renewalDate: renewalStartDate,
          endDate: renewalEndDate,
          renewedCount: updatedCount,
          status: 'renewed',
          price: renewalPrice,
          rent: renewalRent,
          rentDueDay: renewalRentDueDay,
          commission: q.netCommission,
          tax: q.tax,
          totalPayable: q.totalPayable,
          quoteId: q.quoteId,
          calculationSignature: q.signature
        });

        const tenant = (renewalContract.party1Role === 'مستأجر' ? renewalContract.party1 : renewalContract.party2) || renewalContract.party2;
        if (tenant?.id) {
          await db.customers.update(tenant.id, {
            contractStartDate: renewalStartDate,
            contractEndDate: renewalEndDate,
            rentDueDay: renewalRentDueDay
          });
        }

        toast.success(`قرارداد برای ۱ سال تمدید شد (تا تاریخ ${toPersianDigits(renewalEndDate)}). یادآورهای هوشمند مجدداً فعال شدند.`);
        setRenewalModalOpen(false);
      } catch (err: any) {
        toast.error(err?.response?.data?.error || 'خطا در ثبت تمدید قرارداد');
      }
    });
  };

  const generatePDF = async () => {
    await runWithLock('pdf', async () => {
      const element = document.getElementById('invoice-print-area');
      if (!element) return;

      toast.loading('در حال تولید و ارسال PDF...', { id: 'pdf' });
      try {
        const canvas = await html2canvas(element, { scale: 2 });
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

        pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
        pdf.save(`invoice-${contractData.contractNumber}.pdf`);

        toast.success('فایل PDF با موفقیت تولید شد', { id: 'pdf' });
      } catch {
        toast.error('خطا در تولید PDF', { id: 'pdf' });
      }
    });
  };

  const processPOS1 = async () => {
    await runWithLock('pos1', async () => {
      if (!contractData.quoteId) {
        toast.error('ابتدا در مرحله ۲ فاکتور را توسط سرور محاسبه کنید.');
        return;
      }
      toast.loading('در حال ارسال و تأیید تراکنش طرف اول در سرور...', { id: 'pos1' });
      try {
        const clientAmount = Math.round((contractData.totalPayable || 0) / 2);
        const res = await axios.post('/api/finance/verify-payment', compactPayload({
          quoteId: contractData.quoteId,
          party: 'party1',
          paymentMethod: 'pos',
          clientAmount,
          terminalId: settings?.posTerminalId
        }));
        if (!res.data?.success || !res.data?.data) {
          toast.error(res.data?.error || 'تأیید تراکنش کارتخوان در سرور ناموفق بود', { id: 'pos1' });
          return;
        }
        const verified = res.data.data;
        setContractData(prev => ({
          ...prev,
          party1PosStatus: 'success',
          party1PosReceipt: verified.receiptNumber,
          party1PosVerificationSignature: verified.verificationSignature
        }));
        toast.success(`تراکنش طرف اول با تأیید سرور انجام شد (کد رهگیری: ${verified.receiptNumber})`, { id: 'pos1' });
      } catch (err: any) {
        toast.error(err?.response?.data?.error || 'خطا در تأیید پرداخت کارتخوان', { id: 'pos1' });
      }
    });
  };

  const processPOS2 = async () => {
    await runWithLock('pos2', async () => {
      if (!contractData.quoteId) {
        toast.error('ابتدا در مرحله ۲ فاکتور را توسط سرور محاسبه کنید.');
        return;
      }
      toast.loading('در حال ارسال و تأیید تراکنش طرف دوم در سرور...', { id: 'pos2' });
      try {
        const clientAmount = (contractData.totalPayable || 0) - Math.round((contractData.totalPayable || 0) / 2);
        const res = await axios.post('/api/finance/verify-payment', compactPayload({
          quoteId: contractData.quoteId,
          party: 'party2',
          paymentMethod: 'pos',
          clientAmount,
          terminalId: settings?.posTerminalId
        }));
        if (!res.data?.success || !res.data?.data) {
          toast.error(res.data?.error || 'تأیید تراکنش کارتخوان در سرور ناموفق بود', { id: 'pos2' });
          return;
        }
        const verified = res.data.data;
        setContractData(prev => ({
          ...prev,
          party2PosStatus: 'success',
          party2PosReceipt: verified.receiptNumber,
          party2PosVerificationSignature: verified.verificationSignature
        }));
        toast.success(`تراکنش طرف دوم با تأیید سرور انجام شد (کد رهگیری: ${verified.receiptNumber})`, { id: 'pos2' });
      } catch (err: any) {
        toast.error(err?.response?.data?.error || 'خطا در تأیید پرداخت کارتخوان', { id: 'pos2' });
      }
    });
  };

  const handleBulkDeleteContracts = async () => {
    await runWithLock('bulk-delete', async () => {
      if (selectedContracts.size === 0) return;
      if (window.confirm(`آیا از انتقال ${selectedContracts.size} قرارداد به سطل بازیافت اطمینان دارید؟`)) {
        for (const id of selectedContracts) {
          const item = await db.contracts.get(id);
          if (item) {
            await moveToTrash('contract', id, `قرارداد شماره ${item.contractNumber || id}`, item);
          }
        }
        setSelectedContracts(new Set());
      }
    });
  };

  const toggleSelectAll = (isAll: boolean, currentListIds: number[]) => {
    if (isAll) {
      const newSet = new Set(selectedContracts);
      currentListIds.forEach(id => newSet.add(id));
      setSelectedContracts(newSet);
    } else {
      const newSet = new Set(selectedContracts);
      currentListIds.forEach(id => newSet.delete(id));
      setSelectedContracts(newSet);
    }
  };

  const toggleSelectContract = (id: number) => {
    const newSet = new Set(selectedContracts);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedContracts(newSet);
  };

  const handleDeleteContract = async (id: number) => {
    await runWithLock(`delete-${id}`, async () => {
      if (window.confirm('آیا از حذف این قرارداد و انتقال به سطل بازیافت اطمینان دارید؟')) {
        const item = await db.contracts.get(id);
        if (item) {
          await moveToTrash('contract', id, `قرارداد شماره ${item.contractNumber || id}`, item);
        }
        if (contractData.id === id) {
          setShowInvoice(false);
        }
      }
    });
  };

  const resetForm = () => {
    setShowInvoice(false);
    setIsReprintMode(false);
    setStep(1);
    setSearch1('');
    setSearch2('');
    const tDate = moment().format('jYYYY/jMM/jDD');
    setContractData({
      ...initialContractState,
      contractNumber: '',
      date: tDate,
      endDate: getOneYearLaterJalali(tDate)
    });
  };

  // Filtered contracts for list view
  const filteredContracts = (contracts || []).filter(c => {
    // Deal Type filter
    if (listFilter === 'rent' && c.type !== 'rent') return false;
    if (listFilter === 'sale' && c.type !== 'sale') return false;
    if (listFilter === 'cheque' && c.party1PaymentMethod !== 'cheque' && c.party2PaymentMethod !== 'cheque') return false;

    // Agent / Advisor filter
    if (listAgent && c.agentName !== listAgent) return false;

    // Date range filter (Jalali comparison)
    if (listDateFrom || listDateTo) {
      const cDateClean = toEnglishDigits(c.date || '').replace(/[^0-9]/g, '');
      if (listDateFrom) {
        const fromClean = toEnglishDigits(listDateFrom).replace(/[^0-9]/g, '');
        if (cDateClean < fromClean) return false;
      }
      if (listDateTo) {
        const toClean = toEnglishDigits(listDateTo).replace(/[^0-9]/g, '');
        if (cDateClean > toClean) return false;
      }
    }

    // Debounced Search query
    if (!debouncedListSearch.trim()) return true;
    const query = normalizeSearchQuery(debouncedListSearch);
    const contractNum = normalizeSearchQuery(c.contractNumber);
    const party1Name = normalizeSearchQuery(c.party1?.fullName);
    const party2Name = normalizeSearchQuery(c.party2?.fullName);
    const party1Phone = normalizeSearchQuery(c.party1?.phone);
    const party2Phone = normalizeSearchQuery(c.party2?.phone);
    const party1National = normalizeSearchQuery(c.party1?.nationalId);
    const party2National = normalizeSearchQuery(c.party2?.nationalId);
    const party1Cheque = normalizeSearchQuery(c.party1ChequeDate);
    const party2Cheque = normalizeSearchQuery(c.party2ChequeDate);
    const agentName = normalizeSearchQuery(c.agentName);
    const propAddress = normalizeSearchQuery(c.propertyAddress);

    return (
      contractNum.includes(query) ||
      party1Name.includes(query) ||
      party2Name.includes(query) ||
      party1Phone.includes(query) ||
      party2Phone.includes(query) ||
      party1National.includes(query) ||
      party2National.includes(query) ||
      party1Cheque.includes(query) ||
      party2Cheque.includes(query) ||
      agentName.includes(query) ||
      propAddress.includes(query)
    );
  });


  const totalPages = Math.ceil((filteredContracts.length || 1) / itemsPerPage);
  const paginatedContracts = filteredContracts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const currentListIds = paginatedContracts.map(c => c.id!).filter(Boolean);
  const isAllSelected = currentListIds.length > 0 && currentListIds.every(id => selectedContracts.has(id));

  return (
    <div className="space-y-6 pb-24">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">منوی قرارداد و فاکتورها</h2>
          <p className="text-xs text-slate-500 mt-1">مدیریت قراردادها، استعلام موعد چک، فاکتورهای بیم موجر و مستأجر</p>
        </div>

        {/* Tab Selection */}
        <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-sm font-bold">
          <button
            onClick={() => {
              setActiveTab('new');
              if (!showInvoice) setStep(1);
            }}
            className={`px-4 py-2 rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'new'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Plus size={16} />
            <span>صدور قرارداد / فاکتور جدید</span>
          </button>
          
          <button
            onClick={() => {
              setActiveTab('list');
              setShowInvoice(false);
            }}
            className={`px-4 py-2 rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'list'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText size={16} />
            <span>لیست قراردادها و فاکتورها</span>
            <span className="font-mono text-xs bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
              {toPersianDigits(contracts?.length || 0)}
            </span>
          </button>

          <button
            onClick={() => setShowRecycleBin(true)}
            className="px-3 py-2 rounded-lg transition-all flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
            title="مشاهده و بازیابی قراردادهای حذف شده"
          >
            <RotateCcw size={15} className="text-amber-600" />
            <span>سطل بازیافت</span>
          </button>

          <button
            onClick={() => setIsCalculatorOpen(true)}
            className="px-3 py-2 rounded-lg transition-all flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-2xs cursor-pointer"
            title="ماشین‌حساب تخصصی کمیسیون، مالیات ارزش افزوده و سود خالص"
          >
            <Calculator size={15} />
            <span>ماشین‌حساب املاک</span>
          </button>

          <button
            onClick={() => {
              setCalendarTargetContractId(undefined);
              setShowCalendarModal(true);
            }}
            className="px-3 py-2 rounded-lg transition-all flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-2xs cursor-pointer"
            title="همگام‌سازی تاریخ‌های انقضا، سررسید چک‌ها و موعد اجاره با تقویم گوگل و Outlook"
          >
            <CalendarPlus size={15} />
            <span>همگام‌سازی تقویم (Google / Outlook)</span>
          </button>

          <button
            onClick={() => setIsDeepSeekOpen(true)}
            className="px-3 py-2 rounded-lg transition-all flex items-center gap-1.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white font-bold text-xs shadow-2xs cursor-pointer ring-1 ring-blue-400/30"
            title="مشاوره حقوقی شروط قرارداد، اسقاط خیارات و حل اختلاف با هوش مصنوعی DeepSeek"
          >
            <Sparkles size={15} className="text-yellow-300" />
            <span>مشاوره قرارداد با DeepSeek</span>
          </button>
        </div>
      </div>

      {/* VIEW: CONTRACTS LIST (لیست قراردادها با نمایش موعد چک و تاریخ انجام) */}
      {activeTab === 'list' && !showInvoice && (
        <div className="space-y-6 animate-in fade-in">
          {/* Controls: Search & Filters */}
          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 space-y-3">
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="relative w-full md:w-80">
                <Search size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="جستجوی شماره، نام، کد ملی، موعد چک، مشاور..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-10 pl-3 py-2.5 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <button
                  onClick={() => setListFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    listFilter === 'all' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  همه ({toPersianDigits(contracts?.length || 0)})
                </button>
                <button
                  onClick={() => setListFilter('rent')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    listFilter === 'rent' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  رهن و اجاره ({toPersianDigits(contracts?.filter(c => c.type === 'rent').length || 0)})
                </button>
                <button
                  onClick={() => setListFilter('sale')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    listFilter === 'sale' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  خرید و فروش ({toPersianDigits(contracts?.filter(c => c.type === 'sale').length || 0)})
                </button>
                <button
                  onClick={() => setListFilter('cheque')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors ${
                    listFilter === 'cheque' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <CreditCard size={14} className="text-amber-600" />
                  <span>دارای چک ({toPersianDigits(contracts?.filter(c => c.party1PaymentMethod === 'cheque' || c.party2PaymentMethod === 'cheque').length || 0)})</span>
                </button>

                <button
                  onClick={() => setIsListAdvancedOpen(!isListAdvancedOpen)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-all ${
                    isListAdvancedOpen || listAgent || listDateFrom || listDateTo
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Filter size={14} />
                  <span>فیلتر پیشرفته (تاریخ و مشاور)</span>
                  {(listAgent || listDateFrom || listDateTo) && (
                    <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                  )}
                </button>
              </div>
            </div>

            {/* Advanced Filters Panel: Date Range and Agent Name */}
            {isListAdvancedOpen && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 animate-in slide-in-from-top-2">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">مشاور / مباشر معامله:</label>
                  <select
                    value={listAgent}
                    onChange={(e) => setListAgent(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                  >
                    <option value="">همه مشاوران و مباشرین</option>
                    {availableAgents.map((agent) => (
                      <option key={agent} value={agent}>{agent}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">از تاریخ ثبت (شمسی):</label>
                  <DatePicker
                    calendar={persian}
                    locale={persian_fa}
                    format="YYYY/MM/DD"
                    value={listDateFrom}
                    onChange={(d) => setListDateFrom(d ? d.format() : '')}
                    inputClass="w-full bg-white border border-slate-200 rounded-lg p-1.5 text-xs font-mono text-center focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="1404/01/01"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">تا تاریخ ثبت (شمسی):</label>
                  <DatePicker
                    calendar={persian}
                    locale={persian_fa}
                    format="YYYY/MM/DD"
                    value={listDateTo}
                    onChange={(d) => setListDateTo(d ? d.format() : '')}
                    inputClass="w-full bg-white border border-slate-200 rounded-lg p-1.5 text-xs font-mono text-center focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="1404/12/29"
                  />
                </div>

                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setListSearch('');
                      setListFilter('all');
                      setListAgent('');
                      setListDateFrom('');
                      setListDateTo('');
                    }}
                    className="w-full py-1.5 px-3 rounded-lg text-xs font-bold text-slate-600 bg-slate-200 hover:bg-slate-300 transition-colors flex items-center justify-center gap-1"
                  >
                    <RefreshCw size={13} />
                    <span>پاکسازی فیلترها</span>
                  </button>
                </div>
              </div>
            )}

            {/* Filter Result Counter */}
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>
                تعداد نتایج فیلتر شده: <strong className="text-emerald-700 font-bold">{toPersianDigits(filteredContracts.length)}</strong> قرارداد
                {contracts && filteredContracts.length !== contracts.length && (
                  <span className="text-slate-400 mr-1">(از کل {toPersianDigits(contracts.length)})</span>
                )}
              </span>
              {(listSearch || listAgent || listDateFrom || listDateTo || listFilter !== 'all') && (
                <span className="text-xs text-emerald-600 font-medium">فیلترهای سفارشی فعال است</span>
              )}
            </div>
          </div>

          {/* Contracts Table (Desktop) & Card View (Mobile) */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-sm">
                
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-4 w-12">
                      <input 
                        type="checkbox" 
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                        checked={isAllSelected}
                        onChange={(e) => toggleSelectAll(e.target.checked, currentListIds)}
                      />
                    </th>
                    <th className="p-4 font-bold">شماره قرارداد</th>

                    <th className="p-4 font-bold">نوع معامله</th>
                    <th className="p-4 font-bold">طرفین قرارداد</th>
                    <th className="p-4 font-bold">تاریخ و اعتبار ۱ ساله</th>
                    <th className="p-4 font-bold">وضعیت پرداخت و چک</th>
                    <th className="p-4 font-bold">مبلغ کل / کمیسیون</th>
                    <th className="p-4 font-bold text-center">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  
                  {paginatedContracts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">
                        هیچ قراردادی مطابق با جستجو یا فیلتر یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    paginatedContracts.map((c) => {

                      const hasCheque = c.party1PaymentMethod === 'cheque' || c.party2PaymentMethod === 'cheque';
                      const isExpired = c.endDate ? moment().isAfter(moment(c.endDate, 'jYYYY/jMM/jDD'), 'day') : false;

                      return (
                        
                        <tr key={c.id} className={`transition-colors ${selectedContracts.has(c.id!) ? 'bg-emerald-50/50' : 'hover:bg-slate-50/70'}`}>
                          <td className="p-4">
                            <input 
                              type="checkbox" 
                              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                              checked={selectedContracts.has(c.id!)}
                              onChange={() => toggleSelectContract(c.id!)}
                            />
                          </td>
                          {/* شماره قرارداد با فرمت فارسی */}

                          <td className="p-4 font-mono font-bold text-slate-800">
                            {toPersianDigits(c.contractNumber)}
                          </td>

                          {/* نوع معامله */}
                          <td className="p-4">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                              c.type === 'rent'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}>
                              {c.type === 'rent' ? 'رهن و اجاره (موجر/مستأجر)' : 'خرید و فروش'}
                            </span>
                          </td>

                          {/* طرفین قرارداد */}
                          <td className="p-4">
                            <div className="space-y-0.5">
                              <p className="font-bold text-slate-800 text-xs">
                                <span className="text-slate-500 font-normal">{c.party1Role || 'طرف ۱'}:</span> {c.party1?.fullName || '-'}
                              </p>
                              <p className="font-bold text-slate-800 text-xs">
                                <span className="text-slate-500 font-normal">{c.party2Role || 'طرف ۲'}:</span> {c.party2?.fullName || '-'}
                              </p>
                            </div>
                          </td>

                          {/* تاریخ انجام قرارداد و اعتبار ۱ ساله */}
                          <td className="p-4 text-xs">
                            <div className="flex items-center gap-1.5 font-mono text-slate-800 font-bold">
                              <Calendar size={14} className="text-emerald-600" />
                              <span>انعقاد: {toPersianDigits(c.date)}</span>
                            </div>
                            {c.endDate && (
                              <div className="text-[11px] text-slate-600 mt-0.5 font-mono">
                                اتمام (۱ ساله): {toPersianDigits(c.endDate)}
                              </div>
                            )}
                            {c.status === 'renewed' && (
                              <span className="inline-block mt-1 text-[10px] text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200 font-bold">
                                تمدید دور {toPersianDigits(c.renewedCount || 1)}
                              </span>
                            )}
                            {c.type === 'rent' && c.rentDueDay && (
                              <div className="text-[10px] text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 font-medium mt-1">
                                موعد اجاره: روز {toPersianDigits(c.rentDueDay)} ماه
                              </div>
                            )}
                            {isExpired && (
                              <div className="text-[10px] text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 font-bold mt-1">
                                پایان اعتبار ۱ ساله (نیاز به تمدید)
                              </div>
                            )}
                          </td>

                          {/* وضعیت پرداخت و سررسید چک */}
                          <td className="p-4">
                            {hasCheque ? (
                              <div className="space-y-1">
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-300 font-bold text-xs">
                                  <CreditCard size={14} className="text-amber-600" />
                                  <span>پرداخت با چک صیادی / نسیه</span>
                                </div>
                                <div className="text-[11px] text-amber-900 bg-amber-50/50 p-1.5 rounded border border-amber-100">
                                  {c.party1PaymentMethod === 'cheque' && (
                                    <p>
                                      <strong>سررسید چک {c.party1Role}:</strong>{' '}
                                      <span className="font-mono font-bold">{toPersianDigits(c.party1ChequeDate) || 'ثبت نشده'}</span>
                                    </p>
                                  )}
                                  {c.party2PaymentMethod === 'cheque' && (
                                    <p>
                                      <strong>سررسید چک {c.party2Role}:</strong>{' '}
                                      <span className="font-mono font-bold">{toPersianDigits(c.party2ChequeDate) || 'ثبت نشده'}</span>
                                    </p>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="text-xs text-slate-600 space-y-0.5">
                                <span className="inline-block px-2 py-0.5 rounded bg-slate-100 border border-slate-200">
                                  {c.party1PaymentMethod === 'pos' ? 'کارتخوان' : c.party1PaymentMethod === 'transfer' ? 'انتقال وجه' : 'نقدی'}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* مبلغ و کمیسیون */}
                          <td className="p-4 font-mono font-bold text-emerald-700 text-xs">
                            <div>کل: {formatCurrency(c.totalPayable || 0)}</div>
                            <div className="text-slate-400 text-[11px] font-normal">کمیسیون: {formatCurrency(c.commission || 0)}</div>
                            {c.agentName && (
                              <div className="text-[10px] text-purple-700 font-sans font-medium mt-0.5 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200 inline-block">
                                مباشر: {c.agentName} ({toPersianDigits(c.agentCommissionPercent || 0)}٪)
                              </div>
                            )}
                          </td>

                          {/* عملیات */}
                          <td className="p-4 text-center">
                            <div className="flex flex-wrap items-center justify-center gap-1.5">
                              <button
                                onClick={() => openInvoiceForContract(c, false)}
                                className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border border-emerald-200 shadow-xs"
                                title="مشاهده فاکتور"
                              >
                                <Eye size={14} />
                                <span>فاکتور</span>
                              </button>
                              <button
                                onClick={() => {
                                  setScanningContract(c);
                                  setShowScannerModal(true);
                                }}
                                className="bg-amber-50 hover:bg-amber-100 text-amber-800 px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border border-amber-200 shadow-xs"
                                title="اسکن و عکسبرداری از اصل قرارداد، فاکتور و قولنامه با دوربین یا بارگذاری فایل"
                              >
                                <Camera size={14} className="text-amber-600" />
                                <span>اسکن/تصاویر</span>
                                {c.scannedDocuments && c.scannedDocuments.length > 0 && (
                                  <span className="bg-amber-600 text-white text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold leading-none">
                                    {toPersianDigits(c.scannedDocuments.length)}
                                  </span>
                                )}
                              </button>
                              <button
                                onClick={() => {
                                  setCalendarTargetContractId(c.id);
                                  setShowCalendarModal(true);
                                }}
                                className="bg-sky-50 hover:bg-sky-100 text-sky-700 px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border border-sky-200 shadow-xs"
                                title="همگام‌سازی تاریخ سررسید و انقضای این قرارداد با تقویم گوگل و Outlook"
                              >
                                <CalendarPlus size={14} className="text-sky-600" />
                                <span>تقویم</span>
                              </button>
                              <button
                                onClick={() => {
                                  setPreviewContract(c);
                                  setShowPrintPreviewModal(true);
                                }}
                                className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border border-indigo-200 shadow-xs"
                                title="پیش‌نمایش چاپ استاندارد فاکتور و ویرایش جزئیات قبل از چاپ"
                              >
                                <Printer size={14} />
                                <span>پیش‌نمایش چاپ</span>
                              </button>
                              <button
                                onClick={() => handleOpenResendModal(c)}
                                className="bg-blue-50 hover:bg-blue-100 text-blue-700 px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border border-blue-200 shadow-xs"
                                title="ارسال مجدد فاکتور به پیام‌رسان‌ها (با ذکر چاپ مجدد)"
                              >
                                <Send size={14} />
                                <span>ارسال مجدد</span>
                              </button>
                              {c.type === 'rent' && (
                                <button
                                  onClick={() => handleOpenRenewalModal(c)}
                                  className="bg-purple-50 hover:bg-purple-100 text-purple-700 px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border border-purple-200 shadow-xs"
                                  title="تمدید قرارداد ۱ ساله و فعال‌سازی مجدد پیام‌های خودکار"
                                >
                                  <RotateCw size={14} />
                                  <span>تمدید ۱ ساله</span>
                                </button>
                              )}
                              <button
                                onClick={() => handleDeleteContract(c.id!)}
                                disabled={isLocked(`delete-${c.id}`)}
                                className="text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed p-1.5 rounded-lg transition-colors"
                                title="حذف قرارداد"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards View */}
            <div className="md:hidden divide-y divide-slate-100">
              {paginatedContracts.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs">
                  هیچ قراردادی مطابق با جستجو یا فیلتر یافت نشد.
                </div>
              ) : (
                paginatedContracts.map((c) => {
                  const hasCheque = c.party1PaymentMethod === 'cheque' || c.party2PaymentMethod === 'cheque';
                  const isExpired = c.endDate ? moment().isAfter(moment(c.endDate, 'jYYYY/jMM/jDD'), 'day') : false;

                  return (
                    <div key={c.id} className="p-4 space-y-3 bg-white">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2">
                          <input 
                            type="checkbox" 
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                            checked={selectedContracts.has(c.id!)}
                            onChange={() => toggleSelectContract(c.id!)}
                          />
                          <div>
                            <span className="text-[10px] text-slate-400 font-bold block">شماره قرارداد</span>
                            <span className="font-mono font-bold text-slate-800 text-sm">{toPersianDigits(c.contractNumber)}</span>
                          </div>
                        </div>

                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          c.type === 'rent'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}>
                          {c.type === 'rent' ? 'رهن و اجاره' : 'خرید و فروش'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl">
                        <div>
                          <span className="text-[10px] text-slate-400 block">{c.party1Role || 'طرف ۱'}:</span>
                          <span className="font-bold text-slate-700">{c.party1?.fullName || '-'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">{c.party2Role || 'طرف ۲'}:</span>
                          <span className="font-bold text-slate-700">{c.party2?.fullName || '-'}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono">
                        <div className="text-slate-500">
                          انعقاد: <span className="font-bold text-slate-800">{toPersianDigits(c.date)}</span>
                        </div>
                        <div className="text-emerald-700 font-bold">
                          کل: {formatCurrency(c.totalPayable || 0)}
                        </div>
                      </div>

                      {hasCheque && (
                        <div className="text-[11px] bg-amber-50 text-amber-800 p-2 rounded-lg border border-amber-200 flex items-center gap-1">
                          <CreditCard size={13} className="text-amber-600" />
                          <span>دارای پرداخت چک: {toPersianDigits(c.party1ChequeDate || c.party2ChequeDate || 'ثبت شده')}</span>
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
                        <button
                          onClick={() => openInvoiceForContract(c, false)}
                          className="flex-1 min-w-[70px] bg-emerald-50 hover:bg-emerald-100 text-emerald-700 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border border-emerald-200"
                        >
                          <Eye size={13} />
                          <span>فاکتور</span>
                        </button>
                        <button
                          onClick={() => {
                            setScanningContract(c);
                            setShowScannerModal(true);
                          }}
                          className="flex-1 min-w-[85px] bg-amber-50 hover:bg-amber-100 text-amber-800 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border border-amber-200"
                          title="اسکن و عکسبرداری مدارک، فاکتورها و قولنامه"
                        >
                          <Camera size={13} className="text-amber-600" />
                          <span>اسکن ({toPersianDigits(c.scannedDocuments?.length || 0)})</span>
                        </button>
                        <button
                          onClick={() => {
                            setCalendarTargetContractId(c.id);
                            setShowCalendarModal(true);
                          }}
                          className="flex-1 min-w-[75px] bg-sky-50 hover:bg-sky-100 text-sky-700 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border border-sky-200"
                          title="همگام‌سازی با تقویم گوگل و Outlook"
                        >
                          <CalendarPlus size={13} className="text-sky-600" />
                          <span>تقویم</span>
                        </button>
                        <button
                          onClick={() => handleOpenResendModal(c)}
                          className="flex-1 min-w-[80px] bg-blue-50 hover:bg-blue-100 text-blue-700 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border border-blue-200"
                        >
                          <Send size={13} />
                          <span>ارسال</span>
                        </button>
                        {c.type === 'rent' && (
                          <button
                            onClick={() => handleOpenRenewalModal(c)}
                            className="flex-1 min-w-[70px] bg-purple-50 hover:bg-purple-100 text-purple-700 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border border-purple-200"
                          >
                            <RotateCw size={13} />
                            <span>تمدید</span>
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteContract(c.id!)}
                          disabled={isLocked(`delete-${c.id}`)}
                          className="text-slate-400 hover:text-red-600 disabled:opacity-40 disabled:cursor-not-allowed p-2 rounded-lg hover:bg-red-50"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pagination & Bulk Actions */}
            <div className="border-t border-slate-200 p-4 flex flex-col md:flex-row items-center justify-between gap-4 bg-slate-50/50">
              <div className="flex items-center gap-4">
                {selectedContracts.size > 0 && (
                  <button
                    onClick={handleBulkDeleteContracts}
                    disabled={isLocked('bulk-delete')}
                    className="flex items-center gap-2 px-3 py-1.5 bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-xs font-bold transition-colors"
                  >
                    <Trash2 size={14} />
                    {isLocked('bulk-delete') ? 'در حال حذف...' : `حذف موارد انتخاب شده (${selectedContracts.size})`}
                  </button>
                )}
                
                <div className="flex items-center gap-2 text-xs text-slate-600 font-bold">
                  <span>نمایش در صفحه:</span>
                  <select 
                    value={itemsPerPage} 
                    onChange={e => {
                      setItemsPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="border border-slate-200 rounded-lg p-1 outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value={10}>۱۰</option>
                    <option value={20}>۲۰</option>
                    <option value={50}>۵۰</option>
                    <option value={100}>۱۰۰</option>
                  </select>
                </div>
              </div>
              
              {totalPages > 1 && (
                <div className="flex items-center gap-1" dir="ltr">
                  <button 
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                    className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold font-mono"
                  >
                    Prev
                  </button>
                  
                  <span className="px-3 py-1 text-xs font-bold text-slate-700">
                    {currentPage} / {totalPages}
                  </span>
                  
                  <button 
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages}
                    className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold font-mono"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>

        </div>
      )}

      {/* VIEW: NEW CONTRACT WIZARD OR INVOICE PREVIEW */}
      {(activeTab === 'new' || showInvoice) && (
        <>
          {!showInvoice ? (
            <div className="space-y-6">
              {/* Progress Steps */}
              <div className="flex justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-slate-200">
                <div className={`flex flex-col items-center ${step >= 1 ? 'text-emerald-600' : 'text-slate-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold mb-1 font-mono ${step >= 1 ? 'bg-emerald-100' : 'bg-slate-100'}`}>{toPersianDigits(1)}</div>
                  <span className="text-xs">طرفین و تاریخ</span>
                </div>
                <div className="flex-1 h-1 bg-slate-100 mx-2"><div className={`h-full bg-emerald-600 transition-all ${step >= 2 ? 'w-full' : 'w-0'}`}></div></div>
                <div className={`flex flex-col items-center ${step >= 2 ? 'text-emerald-600' : 'text-slate-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold mb-1 font-mono ${step >= 2 ? 'bg-emerald-100' : 'bg-slate-100'}`}>{toPersianDigits(2)}</div>
                  <span className="text-xs">مبالغ و کمیسیون</span>
                </div>
                <div className="flex-1 h-1 bg-slate-100 mx-2"><div className={`h-full bg-emerald-600 transition-all ${step >= 3 ? 'w-full' : 'w-0'}`}></div></div>
                <div className={`flex flex-col items-center ${step >= 3 ? 'text-emerald-600' : 'text-slate-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold mb-1 font-mono ${step >= 3 ? 'bg-emerald-100' : 'bg-slate-100'}`}>{toPersianDigits(3)}</div>
                  <span className="text-xs text-center leading-tight">پرداخت {contractData.party1Role || 'طرف ۱'}</span>
                </div>
                <div className="flex-1 h-1 bg-slate-100 mx-2"><div className={`h-full bg-emerald-600 transition-all ${step >= 4 ? 'w-full' : 'w-0'}`}></div></div>
                <div className={`flex flex-col items-center ${step >= 4 ? 'text-emerald-600' : 'text-slate-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold mb-1 font-mono ${step >= 4 ? 'bg-emerald-100' : 'bg-slate-100'}`}>{toPersianDigits(4)}</div>
                  <span className="text-xs text-center leading-tight">پرداخت {contractData.party2Role || 'طرف ۲'}</span>
                </div>
              </div>

              {/* Form Area */}
              <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                
                {step === 1 && (
                  <div className="space-y-6 animate-in slide-in-from-right-4">
                    
                    <div className="mb-6 pb-6 border-b border-slate-100 max-w-md">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">شماره قرارداد</label>
                      <input 
                        type="tel" inputMode="numeric"
                        className="w-full border border-slate-200 rounded-lg p-2.5 text-left font-mono text-sm bg-slate-50 focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={toPersianDigits(contractData.contractNumber || '')}
                        onChange={(e) => setContractData({...contractData, contractNumber: toEnglishDigits(e.target.value).replace(/\D/g, '')})}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* طرف اول */}
                      <div className="space-y-4">
                        <h3 className="font-bold border-b border-slate-100 pb-2 text-slate-700 flex items-center gap-2">
                          <span className="w-1.5 h-4 bg-emerald-500 rounded-full"></span>
                          طرف اول
                        </h3>
                        <div className="relative">
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">جستجوی مشتری (نام، کد ملی یا شماره)</label>
                          <input 
                            type="text" 
                            placeholder="نام، کد ملی یا شماره..." 
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-emerald-500 outline-none"
                            value={search1}
                            onChange={(e) => setSearch1(e.target.value)}
                          />
                          {debouncedSearch1 && customers && (
                            <div className="absolute z-10 w-full mt-1 bg-white border border-slate-200 rounded shadow-lg max-h-40 overflow-y-auto">
                              {customers.filter(c => 
                                normalizeSearchQuery(c.fullName).includes(normalizeSearchQuery(debouncedSearch1)) ||
                                normalizeSearchQuery(c.phone).includes(normalizeSearchQuery(debouncedSearch1)) ||
                                normalizeSearchQuery(c.nationalId).includes(normalizeSearchQuery(debouncedSearch1))
                              ).map(c => (
                                <div 
                                  key={c.id} 
                                  className="p-2 hover:bg-slate-50 cursor-pointer text-sm flex justify-between items-center"
                                  onClick={() => {
                                    if (contractData.party2?.id === c.id) {
                                      toast.error('نمی‌توانید یک شخص را برای هر دو طرف قرارداد انتخاب کنید');
                                      return;
                                    }
                                    setContractData({...contractData, party1: c});
                                    setSearch1('');
                                  }}
                                >
                                  <span>{c.fullName}</span>
                                  <span className="font-mono text-xs text-slate-500">{toPersianDigits(c.phone)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        {contractData.party1 && (
                          <div className="space-y-4 animate-in fade-in zoom-in-95">
                            <div className="p-3 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-100 flex items-center justify-between">
                              <div>
                                <p className="font-bold">{contractData.party1.fullName}</p>
                                <p className="text-sm font-mono mt-0.5">{toPersianDigits(contractData.party1.nationalId)} | {toPersianDigits(contractData.party1.phone)}</p>
                              </div>
                              <CheckCircle2 size={24} className="text-emerald-500" />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">سمت در قرارداد</label>
                              <select 
                                className="w-full border border-slate-200 rounded-lg p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-emerald-500 outline-none"
                                value={contractData.party1Role || ''}
                                onChange={(e) => {
                                  const r1 = e.target.value;
                                  let r2 = contractData.party2Role;
                                  if (r1 === 'خریدار') r2 = 'فروشنده';
                                  if (r1 === 'فروشنده') r2 = 'خریدار';
                                  if (r1 === 'موجر') r2 = 'مستأجر';
                                  if (r1 === 'مستأجر') r2 = 'موجر';
                                  setContractData({
                                    ...contractData, 
                                    party1Role: r1, 
                                    party2Role: r2, 
                                    type: (r1==='موجر' || r1==='مستأجر') ? 'rent' : 'sale'
                                  });
                                }}
                              >
                                <option value="موجر">موجر</option>
                                <option value="مستأجر">مستأجر</option>
                                <option value="خریدار">خریدار</option>
                                <option value="فروشنده">فروشنده</option>
                              </select>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* طرف دوم */}
                      <div className="space-y-4">
                        <h3 className="font-bold border-b border-slate-100 pb-2 text-slate-700 flex items-center gap-2">
                          <span className="w-1.5 h-4 bg-emerald-500 rounded-full"></span>
                          طرف دوم
                        </h3>
                        <div className="relative">
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">جستجوی مشتری (نام، کد ملی یا شماره)</label>
                          <input 
                            type="text" 
                            placeholder="نام، کد ملی یا شماره..." 
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-emerald-500 outline-none"
                            value={search2}
                            onChange={(e) => setSearch2(e.target.value)}
                          />
                          {debouncedSearch2 && customers && (
                            <div className="absolute z-10 w-full mt-1 bg-white border border-slate-200 rounded shadow-lg max-h-40 overflow-y-auto">
                              {customers.filter(c => 
                                normalizeSearchQuery(c.fullName).includes(normalizeSearchQuery(debouncedSearch2)) ||
                                normalizeSearchQuery(c.phone).includes(normalizeSearchQuery(debouncedSearch2)) ||
                                normalizeSearchQuery(c.nationalId).includes(normalizeSearchQuery(debouncedSearch2))
                              ).map(c => (
                                <div 
                                  key={c.id} 
                                  className="p-2 hover:bg-slate-50 cursor-pointer text-sm flex justify-between items-center"
                                  onClick={() => {
                                    if (contractData.party1?.id === c.id) {
                                      toast.error('نمی‌توانید یک شخص را برای هر دو طرف قرارداد انتخاب کنید');
                                      return;
                                    }
                                    setContractData({...contractData, party2: c});
                                    setSearch2('');
                                  }}
                                >
                                  <span>{c.fullName}</span>
                                  <span className="font-mono text-xs text-slate-500">{toPersianDigits(c.phone)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        {contractData.party2 && (
                          <div className="space-y-4 animate-in fade-in zoom-in-95">
                            <div className="p-3 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-100 flex items-center justify-between">
                              <div>
                                <p className="font-bold">{contractData.party2.fullName}</p>
                                <p className="text-sm font-mono mt-0.5">{toPersianDigits(contractData.party2.nationalId)} | {toPersianDigits(contractData.party2.phone)}</p>
                              </div>
                              <CheckCircle2 size={24} className="text-emerald-500" />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">سمت در قرارداد</label>
                              <select 
                                className="w-full border border-slate-200 rounded-lg p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-emerald-500 outline-none"
                                value={contractData.party2Role || ''}
                                onChange={(e) => setContractData({...contractData, party2Role: e.target.value})}
                              >
                                <option value="مستأجر">مستأجر</option>
                                <option value="موجر">موجر</option>
                                <option value="خریدار">خریدار</option>
                                <option value="فروشنده">فروشنده</option>
                              </select>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="sticky bottom-0 -mx-6 -mb-6 mt-4 p-4 bg-white border-t border-slate-100 flex justify-end rounded-b-xl z-10 shadow-[0_-4px_6px_-1px_rgb(0,0,0,0.05)]">
                      <button 
                        onClick={() => setStep(2)} 
                        disabled={!contractData.party1 || !contractData.party2} 
                        className="bg-emerald-600 text-white px-6 py-2.5 rounded-lg font-bold disabled:opacity-50 hover:bg-emerald-700 transition-colors shadow-sm"
                      >
                        مرحله بعد
                      </button>
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-6 animate-in slide-in-from-right-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                          {contractData.type === 'sale' ? 'مبلغ ثمن معامله (تومان)' : 'مبلغ ودیعه / رهن (تومان)'}
                        </label>
                        <input 
                          type="number" 
                          className="w-full border border-slate-200 rounded-lg p-2.5 text-left font-mono text-lg bg-slate-50 focus:ring-2 focus:ring-emerald-500 outline-none"
                          value={contractData.price || ''}
                          onChange={(e) => setContractData({...contractData, price: Number(e.target.value)})}
                        />
                        <p className="text-xs mt-1 text-slate-500 font-mono">
                          {formatCurrency(contractData.price || 0)} ({numberToWords(contractData.price || 0)} تومان)
                        </p>
                      </div>
                      
                      {contractData.type === 'rent' && (
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">اجاره ماهیانه (تومان)</label>
                          <input 
                            type="number" 
                            className="w-full border border-slate-200 rounded-lg p-2.5 text-left font-mono text-lg bg-slate-50 focus:ring-2 focus:ring-emerald-500 outline-none"
                            value={contractData.rent || ''}
                            onChange={(e) => setContractData({...contractData, rent: Number(e.target.value)})}
                          />
                          <p className="text-xs mt-1 text-slate-500 font-mono">
                            {formatCurrency(contractData.rent || 0)} ({numberToWords(contractData.rent || 0)} تومان)
                          </p>
                        </div>
                      )}
                    </div>

                    {/* قرارگیری تاریخ انجام قرارداد دقیقاً بعد از ورود مبالغ */}
                    <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-3">
                      <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                        <CalendarCheck size={18} className="text-emerald-600" />
                        <span>
                          {contractData.type === 'rent' || (contractData.party1Role === 'موجر' || contractData.party2Role === 'موجر' || contractData.party1Role === 'مستأجر' || contractData.party2Role === 'مستأجر')
                            ? 'تاریخ انجام و انعقاد قرارداد بین موجر و مستأجر'
                            : 'تاریخ انجام و انعقاد قرارداد بین طرفین'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        تاریخ انجام قرارداد را مشخص فرمایید؛ طبق قانون و ضوابط سامانه، تاریخ اتمام قرارداد به صورت خودکار دقیقاً ۱ سال بعد در نظر گرفته می‌شود:
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ انعقاد قرارداد</label>
                          <DatePicker 
                            calendar={persian}
                            locale={persian_fa}
                            format="YYYY/MM/DD"
                            value={contractData.date || ""}
                            onChange={(dateObject) => {
                              const newDate = dateObject ? dateObject.format() : '';
                              const oneYearLater = newDate ? getOneYearLaterJalali(newDate) : '';
                              setContractData(prev => ({
                                ...prev,
                                date: newDate,
                                endDate: oneYearLater
                              }));
                            }}
                            inputClass="w-full border border-slate-200 rounded-lg p-2.5 text-left font-mono text-sm bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                            placeholder="انتخاب تاریخ انجام قرارداد"
                          />
                        </div>
                        <div className="bg-white p-3 rounded-lg border border-emerald-100 flex flex-col justify-center">
                          <label className="text-xs font-bold text-slate-500 mb-1">تاریخ اتمام قرارداد:</label>
                          <DatePicker
                            calendar={persian}
                            locale={persian_fa}
                            calendarPosition="bottom-right"
                            value={contractData.endDate}
                            onChange={(dateObject: any) => {
                              const newDate = dateObject ? dateObject.format() : '';
                              setContractData(prev => ({ ...prev, endDate: newDate }));
                            }}
                            inputClass="w-full border-none p-0 text-sm font-bold text-emerald-700 font-mono bg-transparent focus:ring-0 outline-none"
                            placeholder="انتخاب تاریخ اتمام"
                          />
                        </div>
                      </div>

                      {/* فیلد موعد پرداخت اجاره بها برای رهن و اجاره */}
                      {contractData.type === 'rent' && (
                        <div className="mt-3 pt-3 border-t border-emerald-200/60">
                          <label className="block text-xs font-bold text-emerald-900 mb-1.5">
                            روز موعد پرداخت اجاره بها در هر ماه (ارسال پیام ۱ روز قبل):
                          </label>
                          <select
                            className="w-full max-w-sm border border-emerald-300 rounded-lg p-2.5 text-sm bg-white font-mono text-slate-700 focus:ring-2 focus:ring-emerald-500 outline-none"
                            value={contractData.rentDueDay || 1}
                            onChange={(e) => setContractData(prev => ({ ...prev, rentDueDay: Number(e.target.value) }))}
                          >
                            {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                              <option key={day} value={day}>
                                روز {toPersianDigits(day)} هر ماه (پیام یادآوری ۱ روز قبل ارسال می‌شود)
                              </option>
                            ))}
                          </select>
                          <p className="text-[11px] text-emerald-800 mt-1.5">
                            نرم‌افزار در هر ماه یک روز مانده به این موعد، پیام یادآوری را به صورت خودکار تا اتمام مدت ۱ ساله قرارداد ارسال خواهد کرد.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* ابزار محاسبه‌گر کمیسیون قانونی و مالیات بر ارزش افزوده */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
                          <Calculator size={18} className="text-emerald-600" />
                          <span>ابزار محاسبه‌گر کمیسیون قانونی و مالیات بر ارزش افزوده</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setIsCalculatorOpen(true)}
                            className="px-3 py-1 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                            title="باز کردن ماشین‌حساب تخصصی املاک و درج خودکار مقادیر در فاکتور"
                          >
                            <Calculator size={14} />
                            <span>ماشین‌حساب تخصصی املاک</span>
                          </button>
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-bold">
                            تعرفه مصوب اتحادیه
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block text-slate-600 font-bold mb-1">
                            نرخ کمیسیون قرارداد {contractData.type === 'sale' ? '(درصد از ثمن کل)' : '(درصد ضریب اجاره)'}:
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.1"
                              placeholder={`پیش‌فرض سیستم: ${settings?.commissionRate || 1}٪`}
                              className="w-full border border-slate-300 rounded-lg p-2 bg-white text-left font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                              value={customCommissionRate}
                              onChange={(e) => setCustomCommissionRate(e.target.value ? Number(e.target.value) : '')}
                            />
                            <span className="text-slate-500 font-bold">٪</span>
                          </div>
                          <span className="text-[10px] text-slate-400 mt-0.5 block">
                            {contractData.type === 'sale' ? 'تعرفه پیش‌فرض اتحادیه: ۱٪ کل ثمن (۰.۵٪ هر طرف)' : 'تعرفه رهن و اجاره: ۲۵٪ یک ماه اجاره بها از هر طرف'}
                          </span>
                        </div>

                        <div>
                          <label className="block text-slate-600 font-bold mb-1">
                            نرخ مالیات بر ارزش افزوده (VAT):
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.5"
                              placeholder={`پیش‌فرض سیستم: ${settings?.taxRate ?? 10}٪`}
                              className="w-full border border-slate-300 rounded-lg p-2 bg-white text-left font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                              value={customTaxRate}
                              onChange={(e) => setCustomTaxRate(e.target.value ? Number(e.target.value) : '')}
                            />
                            <span className="text-slate-500 font-bold">٪</span>
                          </div>
                          <span className="text-[10px] text-slate-400 mt-0.5 block">
                            طبق آخرین مصوبه قانون مالیات بر ارزش افزوده سال جاری (محاسبه نهایی در سرور)
                          </span>
                        </div>

                        <div>
                          <label className="block text-slate-600 font-bold mb-1">
                            درصد تخفیف مجاز (۰ تا ۵۰٪):
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              max="50"
                              placeholder="۰"
                              className="w-full border border-slate-300 rounded-lg p-2 bg-white text-left font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                              value={contractData.discountPercent || ''}
                              onChange={(e) => setContractData(prev => ({ ...prev, discountPercent: e.target.value ? Math.min(50, Math.max(0, Number(e.target.value))) : 0 }))}
                            />
                            <span className="text-slate-500 font-bold">٪</span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-slate-600 font-bold mb-1">
                            کد تخفیف (اعتبارسنجی سمت سرور):
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            placeholder="مثال: VIP10"
                            className="w-full border border-slate-300 rounded-lg p-2 bg-white text-left font-mono outline-none focus:ring-2 focus:ring-emerald-500 uppercase"
                            value={contractData.discountCode || ''}
                            onChange={(e) => setContractData(prev => ({ ...prev, discountCode: e.target.value.toUpperCase() }))}
                          />
                        </div>
                      </div>

                      {/* پیش‌نمایش آنی برآورد قانونی */}
                      {(() => {
                        let estComm = 0;
                        const effCommRate = customCommissionRate !== '' ? Number(customCommissionRate) : (settings?.commissionRate || 1);
                        const effTaxRate = customTaxRate !== '' ? Number(customTaxRate) : (settings?.taxRate ?? 10);
                        if (contractData.type === 'sale') {
                          estComm = Math.round(((contractData.price || 0) * effCommRate) / 100);
                        } else {
                          const eqRent = (contractData.rent || 0) + ((contractData.price || 0) * 0.03);
                          estComm = Math.round(eqRent * 0.25);
                        }
                        const estTax = Math.round((estComm * effTaxRate) / 100);
                        const estTotal = estComm + estTax;
                        const halfTotal = Math.round(estTotal / 2);

                        return (
                          <div className="bg-white p-3 rounded-lg border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                            <div className="p-1.5 bg-slate-50 rounded">
                              <span className="text-[10px] text-slate-400 block">کمیسیون کل</span>
                              <span className="font-mono font-bold text-slate-800">{formatCurrency(estComm)}</span>
                            </div>
                            <div className="p-1.5 bg-slate-50 rounded">
                              <span className="text-[10px] text-slate-400 block">مالیات بر ارزش افزوده</span>
                              <span className="font-mono font-bold text-slate-800">{formatCurrency(estTax)}</span>
                            </div>
                            <div className="p-1.5 bg-slate-50 rounded">
                              <span className="text-[10px] text-slate-400 block">جمع کل قابل پرداخت</span>
                              <span className="font-mono font-bold text-emerald-700">{formatCurrency(estTotal)}</span>
                            </div>
                            <div className="p-1.5 bg-emerald-50 rounded border border-emerald-200">
                              <span className="text-[10px] text-emerald-800 block font-bold">سهم هر طرف قرارداد</span>
                              <span className="font-mono font-black text-emerald-900">{formatCurrency(halfTotal)}</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* بخش تعریف مباشر و تعیین سهم درصدی مباشر (اختیاری - محرمانه و بدون نمایش در فاکتور چاپی) */}
                    <div className="border border-purple-200 bg-purple-50/40 rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowAgentSection(!showAgentSection)}
                        className="w-full p-3.5 flex items-center justify-between text-right text-xs font-bold text-purple-900 hover:bg-purple-100/50 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <UserCheck size={18} className="text-purple-600" />
                          <span>تعریف مباشر / مشاور معامله و تعیین سهم درصدی (اختیاری)</span>
                          {contractData.agentName && (
                            <span className="bg-purple-600 text-white text-[10px] px-2 py-0.5 rounded-full font-normal">
                              مباشر: {contractData.agentName} ({contractData.agentCommissionPercent || 0}٪)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-purple-700 text-[11px]">
                          <span>{showAgentSection ? 'بستن' : 'تنظیم مباشر'}</span>
                          {showAgentSection ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </div>
                      </button>

                      {showAgentSection && (
                        <div className="p-4 pt-2 border-t border-purple-200/70 space-y-3 animate-in fade-in">
                          <div className="flex items-center gap-1.5 text-[11px] text-purple-800 bg-purple-100/70 p-2 rounded-lg">
                            <HelpCircle size={14} className="shrink-0 text-purple-600" />
                            <span>
                              <strong>نکته مهم محرمانگی:</strong> نام، مشخصات و درصد سهم مباشر صرفاً جهت حسابداری داخلی و تسهیم سود آژانس ثبت می‌گردد و در فاکتور چاپی تحویل‌شده به طرفین قرارداد نمایش داده نخواهد شد.
                            </span>
                          </div>

                          {/* Quick selection from registered agents */}
                          {settings?.agents && settings.agents.length > 0 && (
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="block text-slate-700 font-bold">انتخاب مباشر از کادر مشاوران آژانس:</label>
                                <span className="text-[11px] text-purple-600 font-medium">({toPersianDigits(settings.agents.length)} مباشر ثبت‌شده)</span>
                              </div>
                              <select
                                onChange={(e) => {
                                  const selectedId = e.target.value;
                                  if (!selectedId) return;
                                  const ag = settings.agents?.find(a => a.id === selectedId);
                                  if (ag) {
                                    setContractData(prev => ({
                                      ...prev,
                                      agentName: ag.fullName,
                                      agentPhone: ag.phone,
                                      agentLicenseCode: ag.guildCode || ag.licenseCode || '',
                                      agentCommissionPercent: ag.commissionPercent ?? 30
                                    }));
                                  }
                                }}
                                className="w-full border border-purple-200 rounded-xl p-2.5 bg-white text-xs text-slate-800 outline-none focus:ring-2 focus:ring-purple-500 font-medium shadow-2xs"
                                defaultValue=""
                              >
                                <option value="">-- کلیک کنید تا از میان مشاوران فعال انتخاب نمایید --</option>
                                {settings.agents.map((ag) => (
                                  <option key={ag.id} value={ag.id}>
                                    {ag.fullName} {ag.guildCode || ag.licenseCode ? `(کد صنفی: ${ag.guildCode || ag.licenseCode})` : ''} - سهم: {ag.commissionPercent ?? 30}٪
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                            <div>
                              <label className="block text-slate-700 font-bold mb-1">نام و نام خانوادگی مباشر:</label>
                              <input
                                type="text"
                                placeholder="مثال: مهندس حسینی"
                                className="w-full border border-purple-200 rounded-xl p-2.5 bg-white text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                                value={contractData.agentName || ''}
                                onChange={(e) => setContractData(prev => ({ ...prev, agentName: e.target.value }))}
                              />
                            </div>

                            <div>
                              <label className="block text-slate-700 font-bold mb-1">شماره همراه مباشر:</label>
                              <input
                                type="tel"
                                dir="ltr"
                                placeholder="0912..."
                                className="w-full border border-purple-200 rounded-xl p-2.5 bg-white text-right font-mono text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                                value={contractData.agentPhone || ''}
                                onChange={(e) => setContractData(prev => ({ ...prev, agentPhone: toEnglishDigits(e.target.value) }))}
                              />
                            </div>

                            <div>
                              <label className="block text-slate-700 font-bold mb-1">کد صنفی مباشر:</label>
                              <input
                                type="text"
                                dir="ltr"
                                placeholder="مثال: 987654"
                                className="w-full border border-purple-200 rounded-xl p-2.5 bg-white text-right font-mono text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                                value={contractData.agentLicenseCode || ''}
                                onChange={(e) => setContractData(prev => ({ ...prev, agentLicenseCode: e.target.value }))}
                              />
                            </div>

                            <div>
                              <label className="block text-slate-700 font-bold mb-1">درصد سهم کمیسیون مباشر:</label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  placeholder="مثلاً ۳۰"
                                  className="w-full border border-purple-200 rounded-xl p-2.5 bg-white text-center font-mono text-xs font-bold outline-none focus:ring-2 focus:ring-purple-500"
                                  value={contractData.agentCommissionPercent ?? ''}
                                  onChange={(e) => setContractData(prev => ({ ...prev, agentCommissionPercent: e.target.value ? Number(e.target.value) : undefined }))}
                                />
                                <span className="text-purple-900 font-bold">٪</span>
                              </div>
                            </div>
                          </div>

                          {/* گزینه چاپ مشخصات مباشر در فاکتور چاپی */}
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="checkbox"
                              id="showAgentOnInvoice"
                              checked={contractData.showAgentOnInvoice ?? false}
                              onChange={e => setContractData(prev => ({ ...prev, showAgentOnInvoice: e.target.checked }))}
                              className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 border-slate-300 cursor-pointer"
                            />
                            <label htmlFor="showAgentOnInvoice" className="text-xs text-slate-700 cursor-pointer font-medium">
                              درج نام، کد صنفی و جایگاه امضای مباشر در برگه چاپی فاکتور (علاوه بر ثبت در اسناد حسابداری)
                            </label>
                          </div>

                          {/* محاسبه سهم مباشر و سهم آژانس */}
                          {contractData.agentName && contractData.agentCommissionPercent && (
                            <div className="p-3.5 rounded-xl bg-purple-50/80 border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                              {(() => {
                                let comm = 0;
                                const effRate = customCommissionRate !== '' ? Number(customCommissionRate) : (settings?.commissionRate || 1);
                                if (contractData.type === 'sale') {
                                  comm = Math.round(((contractData.price || 0) * effRate) / 100);
                                } else {
                                  const eqRent = (contractData.rent || 0) + ((contractData.price || 0) * 0.03);
                                  comm = Math.round(eqRent * 0.25);
                                }
                                const share = Math.round((comm * (Number(contractData.agentCommissionPercent) || 0)) / 100);
                                const agencyNet = Math.max(0, comm - share);
                                return (
                                  <>
                                    <div className="space-y-0.5">
                                      <span className="font-bold text-purple-950 block">
                                        سهم مباشر ({contractData.agentName} - {toPersianDigits(contractData.agentCommissionPercent)}٪):
                                      </span>
                                      <span className="font-mono font-bold text-purple-800 text-sm">
                                        {formatCurrency(share)}
                                      </span>
                                    </div>
                                    <div className="space-y-0.5 sm:text-left">
                                      <span className="font-bold text-slate-700 block">
                                        سهم خالص باقی‌مانده آژانس:
                                      </span>
                                      <span className="font-mono font-bold text-emerald-700 text-sm">
                                        {formatCurrency(agencyNet)}
                                      </span>
                                    </div>
                                  </>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    
                    <div className="sticky bottom-0 -mx-6 -mb-6 mt-4 p-4 bg-white border-t border-slate-100 flex justify-between rounded-b-xl z-10 shadow-[0_-4px_6px_-1px_rgb(0,0,0,0.05)]">
                      <button onClick={() => setStep(1)} className="border border-slate-200 text-slate-600 px-6 py-2.5 rounded-lg hover:bg-slate-50 font-bold transition-colors">مرحله قبل</button>
                      <button
                        onClick={calculateTotal}
                        disabled={isLocked('calculate')}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2.5 rounded-lg flex items-center gap-2 font-bold transition-colors shadow-sm shadow-emerald-600/20"
                      >
                        <Calculator size={20} /> {isLocked('calculate') ? 'در حال محاسبه در سرور...' : 'محاسبه کمیسیون و ادامه'}
                      </button>
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-6 animate-in slide-in-from-right-4">
                    <div className="bg-slate-50 p-5 rounded-xl border border-slate-200">
                      <div className="flex justify-between items-center mb-3 text-sm">
                        <span className="text-slate-600">حق کمیسیون کل مشاور املاک:</span>
                        <span className="font-bold text-slate-800 font-mono">{formatCurrency(contractData.commission || 0)}</span>
                      </div>
                      <div className="flex justify-between items-center mb-3 text-sm">
                        <span className="text-slate-600">مالیات بر ارزش افزوده ({toPersianDigits(settings?.taxRate ?? 10)}٪):</span>
                        <span className="font-bold text-slate-800 font-mono">{formatCurrency(contractData.tax || 0)}</span>
                      </div>
                      <div className="flex justify-between items-center text-lg border-t border-slate-200 mt-4 pt-4 text-emerald-700">
                        <span className="font-bold">سهم پرداخت {contractData.party1Role} ({contractData.party1?.fullName}):</span>
                        <span className="font-bold font-mono">{formatCurrency((contractData.totalPayable || 0) / 2)}</span>
                      </div>
                      {contractData.agentName && contractData.agentCommissionPercent && (
                        <div className="mt-3 pt-3 border-t border-dashed border-purple-200 bg-purple-50/70 -mx-5 -mb-5 p-4 rounded-b-xl flex items-center justify-between text-xs text-purple-900">
                          <div className="flex items-center gap-1.5 font-bold">
                            <UserCheck size={16} className="text-purple-600" />
                            <span>سهم داخلی مباشر ({contractData.agentName} - {toPersianDigits(contractData.agentCommissionPercent)}٪):</span>
                          </div>
                          <div className="text-left font-mono font-bold">
                            <span>{formatCurrency(contractData.agentShareAmount || 0)}</span>
                            <span className="text-[10px] text-purple-700 mr-1">(محفوظ در پنل داخلی - عدم چاپ در فاکتور مشتری)</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-3">روش پرداخت - {contractData.party1?.fullName || 'طرف اول'}</label>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {[
                          { id: 'cash', label: 'نقدی' },
                          { id: 'pos', label: 'کارتخوان' },
                          { id: 'transfer', label: 'انتقال وجه' },
                          { id: 'cheque', label: 'چک صیادی / نسیه' }
                        ].map((m) => (
                          <button 
                            key={m.id}
                            onClick={() => setContractData({...contractData, party1PaymentMethod: m.id as any})}
                            className={`p-3 rounded-xl border-2 text-center transition-all font-bold flex items-center justify-center gap-1.5 ${
                              contractData.party1PaymentMethod === m.id 
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-500 shadow-sm' 
                                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {m.id === 'cheque' && <CreditCard size={16} className="text-amber-600" />}
                            <span>{m.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {contractData.party1PaymentMethod === 'pos' && (
                      <div className="p-5 border border-slate-200 rounded-xl bg-slate-50 text-slate-700">
                        <p className="mb-4 font-medium text-slate-600">ارسال مبلغ به دستگاه کارتخوان متصل...</p>
                        <button
                          onClick={processPOS1}
                          disabled={contractData.party1PosStatus === 'success' || isLocked('pos1')}
                          className="w-full bg-slate-800 hover:bg-slate-900 disabled:opacity-50 disabled:cursor-not-allowed text-white py-3.5 rounded-lg flex items-center justify-center gap-2 font-bold transition-colors"
                        >
                          {contractData.party1PosStatus === 'success'
                            ? <><CheckCircle2 size={20} className="text-emerald-400" /> پرداخت تأیید شد</>
                            : isLocked('pos1')
                              ? 'در حال تأیید تراکنش در سرور...'
                              : 'ارسال به POS'}
                        </button>
                      </div>
                    )}

                    {(contractData.party1PaymentMethod === 'transfer' || contractData.party1PaymentMethod === 'cheque') && (
                      <div className="p-5 border border-emerald-200 rounded-xl bg-emerald-50 text-emerald-800 space-y-3">
                        <p className="font-bold border-b border-emerald-200 pb-2 mb-2 flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>اطلاعات حساب بانکی جهت واریز:</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                          <div><span className="text-emerald-600/70">صاحب حساب:</span> <strong>{settings?.accountHolderName || '-'}</strong></div>
                          <div><span className="text-emerald-600/70">شماره حساب:</span> <strong className="font-mono">{toPersianDigits(settings?.accountNumber) || '-'}</strong></div>
                          <div><span className="text-emerald-600/70">شماره کارت:</span> <strong className="font-mono text-left block" dir="ltr">{toPersianDigits(settings?.cardNumber) || '-'}</strong></div>
                          <div><span className="text-emerald-600/70">شماره شبا:</span> <strong className="font-mono text-left block" dir="ltr">{toPersianDigits(settings?.shebaNumber) || '-'}</strong></div>
                        </div>
                      </div>
                    )}

                    {/* فیلد تاریخ سررسید چک */}
                    {contractData.party1PaymentMethod === 'cheque' && (
                      <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                        <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
                          <CreditCard size={18} className="text-amber-600" />
                          <span>ثبت تاریخ سررسید چک برای فاکتور {contractData.party1Role}</span>
                        </div>
                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">تاریخ موعد چک / سررسید پرداخت</label>
                        <DatePicker 
                          calendar={persian}
                          locale={persian_fa}
                          format="YYYY/MM/DD"
                          value={contractData.party1ChequeDate || ""}
                          onChange={(dateObject) => setContractData({...contractData, party1ChequeDate: dateObject ? dateObject.format() : ''})}
                          inputClass="w-full md:w-1/2 border border-slate-200 rounded-lg p-2.5 text-left font-mono text-sm bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                          placeholder="1404/02/15"
                        />
                        <p className="text-[11px] text-amber-700">تاریخ سررسید چک در فاکتور و منوی قراردادها ثبت و نمایش داده می‌شود.</p>
                      </div>
                    )}

                    <div className="sticky bottom-0 -mx-6 -mb-6 mt-4 p-4 bg-white border-t border-slate-100 flex justify-between rounded-b-xl z-10 shadow-[0_-4px_6px_-1px_rgb(0,0,0,0.05)]">
                      <button onClick={() => setStep(2)} className="border border-slate-200 text-slate-600 px-6 py-2.5 rounded-lg hover:bg-slate-50 font-bold transition-colors">مرحله قبل</button>
                      <button onClick={() => setStep(4)} disabled={contractData.party1PaymentMethod === 'pos' && contractData.party1PosStatus !== 'success'} className="bg-emerald-600 text-white px-6 py-2.5 rounded-lg font-bold disabled:opacity-50 hover:bg-emerald-700 transition-colors shadow-sm">
                        ادامه (پرداخت طرف دوم)
                      </button>
                    </div>
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-6 animate-in slide-in-from-right-4">
                    <div className="bg-slate-50 p-5 rounded-xl border border-slate-200">
                      <div className="flex justify-between items-center text-lg text-emerald-700">
                        <span className="font-bold">سهم پرداخت {contractData.party2Role} ({contractData.party2?.fullName}):</span>
                        <span className="font-bold font-mono">{formatCurrency((contractData.totalPayable || 0) / 2)}</span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-3">روش پرداخت - {contractData.party2?.fullName || 'طرف دوم'}</label>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {[
                          { id: 'cash', label: 'نقدی' },
                          { id: 'pos', label: 'کارتخوان' },
                          { id: 'transfer', label: 'انتقال وجه' },
                          { id: 'cheque', label: 'چک صیادی / نسیه' }
                        ].map((m) => (
                          <button 
                            key={m.id}
                            onClick={() => setContractData({...contractData, party2PaymentMethod: m.id as any})}
                            className={`p-3 rounded-xl border-2 text-center transition-all font-bold flex items-center justify-center gap-1.5 ${
                              contractData.party2PaymentMethod === m.id 
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-500 shadow-sm' 
                                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {m.id === 'cheque' && <CreditCard size={16} className="text-amber-600" />}
                            <span>{m.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {contractData.party2PaymentMethod === 'pos' && (
                      <div className="p-5 border border-slate-200 rounded-xl bg-slate-50 text-slate-700">
                        <p className="mb-4 font-medium text-slate-600">ارسال مبلغ به دستگاه کارتخوان متصل...</p>
                        <button
                          onClick={processPOS2}
                          disabled={contractData.party2PosStatus === 'success' || isLocked('pos2')}
                          className="w-full bg-slate-800 hover:bg-slate-900 disabled:opacity-50 disabled:cursor-not-allowed text-white py-3.5 rounded-lg flex items-center justify-center gap-2 font-bold transition-colors"
                        >
                          {contractData.party2PosStatus === 'success'
                            ? <><CheckCircle2 size={20} className="text-emerald-400" /> پرداخت تأیید شد</>
                            : isLocked('pos2')
                              ? 'در حال تأیید تراکنش در سرور...'
                              : 'ارسال به POS'}
                        </button>
                      </div>
                    )}

                    {(contractData.party2PaymentMethod === 'transfer' || contractData.party2PaymentMethod === 'cheque') && (
                      <div className="p-5 border border-emerald-200 rounded-xl bg-emerald-50 text-emerald-800 space-y-3">
                        <p className="font-bold border-b border-emerald-200 pb-2 mb-2 flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>اطلاعات حساب بانکی جهت واریز:</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                          <div><span className="text-emerald-600/70">صاحب حساب:</span> <strong>{settings?.accountHolderName || '-'}</strong></div>
                          <div><span className="text-emerald-600/70">شماره حساب:</span> <strong className="font-mono">{toPersianDigits(settings?.accountNumber) || '-'}</strong></div>
                          <div><span className="text-emerald-600/70">شماره کارت:</span> <strong className="font-mono text-left block" dir="ltr">{toPersianDigits(settings?.cardNumber) || '-'}</strong></div>
                          <div><span className="text-emerald-600/70">شماره شبا:</span> <strong className="font-mono text-left block" dir="ltr">{toPersianDigits(settings?.shebaNumber) || '-'}</strong></div>
                        </div>
                      </div>
                    )}

                    {/* فیلد تاریخ سررسید چک */}
                    {contractData.party2PaymentMethod === 'cheque' && (
                      <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                        <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
                          <CreditCard size={18} className="text-amber-600" />
                          <span>ثبت تاریخ سررسید چک برای فاکتور {contractData.party2Role}</span>
                        </div>
                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">تاریخ موعد چک / سررسید پرداخت</label>
                        <DatePicker 
                          calendar={persian}
                          locale={persian_fa}
                          format="YYYY/MM/DD"
                          value={contractData.party2ChequeDate || ""}
                          onChange={(dateObject) => setContractData({...contractData, party2ChequeDate: dateObject ? dateObject.format() : ''})}
                          inputClass="w-full md:w-1/2 border border-slate-200 rounded-lg p-2.5 text-left font-mono text-sm bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                          placeholder="1404/02/15"
                        />
                        <p className="text-[11px] text-amber-700">تاریخ سررسید چک در فاکتور و منوی قراردادها ثبت و نمایش داده می‌شود.</p>
                      </div>
                    )}

                    <div className="sticky bottom-0 -mx-6 -mb-6 mt-4 p-4 bg-white border-t border-slate-100 flex justify-between rounded-b-xl z-10 shadow-[0_-4px_6px_-1px_rgb(0,0,0,0.05)]">
                      <button onClick={() => setStep(3)} className="border border-slate-200 text-slate-600 px-6 py-2.5 rounded-lg hover:bg-slate-50 font-bold transition-colors">مرحله قبل</button>
                      <button
                        onClick={handleSave}
                        disabled={isLocked('save') || (contractData.party2PaymentMethod === 'pos' && contractData.party2PosStatus !== 'success')}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm shadow-emerald-600/20 text-white px-8 py-2.5 rounded-lg flex items-center gap-2 font-bold transition-colors"
                      >
                        <Save size={20} /> {isLocked('save') ? 'در حال ثبت قرارداد...' : 'ثبت نهایی و صدور فاکتور'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Invoice Print View */
            <div className="space-y-4 animate-in zoom-in-95">
              {/* Agent internal summary card */}
              {contractData.agentName && (
                <div className="print-hide bg-purple-50/90 border border-purple-200 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
                  <div className="flex items-center gap-3">
                    <span className="p-2.5 rounded-xl bg-purple-100 text-purple-700">
                      <UserCheck size={20} />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-purple-950 text-sm">مباشر مسئول قرارداد: {contractData.agentName}</span>
                        {contractData.agentLicenseCode && (
                          <span className="bg-purple-200/70 text-purple-900 font-mono text-[10px] px-2 py-0.5 rounded-md font-bold">
                            کد صنفی: {toPersianDigits(contractData.agentLicenseCode)}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-purple-700 font-mono mt-0.5 block">
                        شماره همراه: {toPersianDigits(contractData.agentPhone || '-')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 bg-white px-4 py-2 rounded-xl border border-purple-200 shadow-2xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block">سهم مصوب مباشر ({toPersianDigits(contractData.agentCommissionPercent || 30)}٪):</span>
                      <span className="font-bold font-mono text-purple-900 text-sm">
                        {formatCurrency(contractData.agentShareAmount || 0)}
                      </span>
                    </div>
                    <div className="border-r border-slate-200 pr-4">
                      <span className="text-[10px] text-slate-500 block">ثبت خودکار در حسابداری:</span>
                      <span className="text-emerald-700 font-bold text-[11px]">دفتر معین و تفصیلی مباشر</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-3 print-hide mb-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button onClick={() => { setPrintTarget('party1'); setTimeout(() => window.print(), 100); }} className="bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-xl flex items-center justify-center gap-2 shadow-sm font-bold transition-colors text-sm">
                    <Printer size={18}/> فاکتور {contractData.party1Role}
                  </button>
                  <button onClick={() => { setPrintTarget('party2'); setTimeout(() => window.print(), 100); }} className="bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-xl flex items-center justify-center gap-2 shadow-sm font-bold transition-colors text-sm">
                    <Printer size={18}/> فاکتور {contractData.party2Role}
                  </button>
                  <button onClick={() => { setPrintTarget('both'); setTimeout(() => window.print(), 100); }} className="bg-slate-800 hover:bg-slate-900 text-white py-3 rounded-xl flex items-center justify-center gap-2 shadow-sm font-bold transition-colors text-sm">
                    <Printer size={18}/> یکپارچه (هردو)
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={generatePDF}
                    disabled={isLocked('pdf')}
                    className="flex-1 bg-slate-700 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white py-3 rounded-xl flex items-center justify-center gap-2 shadow-sm font-bold transition-colors"
                  >
                    <Download size={20}/> {isLocked('pdf') ? 'در حال تولید PDF...' : 'دانلود PDF'}
                  </button>
                  <button 
                    onClick={() => handleOpenResendModal(contractData)} 
                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-xl flex items-center justify-center gap-2 shadow-sm font-bold transition-colors"
                  >
                    <Send size={18} />
                    <span>ارسال (چاپ مجدد)</span>
                  </button>
                  {contractData.id && (
                    <>
                      <button 
                        onClick={() => {
                          setScanningContract(contractData as Contract);
                          setShowScannerModal(true);
                        }}
                        className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-3 rounded-xl flex items-center justify-center gap-2 shadow-sm font-bold transition-colors"
                        title="اسکن و عکسبرداری از اصل قرارداد، فاکتور و قولنامه با دوربین یا بارگذاری فایل"
                      >
                        <Camera size={18} />
                        <span>اسکن و ثبت تصاویر مدارک</span>
                        {contractData.scannedDocuments && contractData.scannedDocuments.length > 0 && (
                          <span className="bg-white/30 text-white text-xs px-2 py-0.5 rounded-full font-mono font-bold">
                            {toPersianDigits(contractData.scannedDocuments.length)}
                          </span>
                        )}
                      </button>
                      <button 
                        onClick={() => {
                          setCalendarTargetContractId(contractData.id);
                          setShowCalendarModal(true);
                        }}
                        className="bg-sky-600 hover:bg-sky-700 text-white px-4 py-3 rounded-xl flex items-center justify-center gap-2 shadow-sm font-bold transition-colors"
                        title="همگام‌سازی تاریخ سررسید و انقضای قرارداد با تقویم گوگل و Outlook"
                      >
                        <CalendarPlus size={18} />
                        <span>تقویم Google / Outlook</span>
                      </button>
                    </>
                  )}
                  <button 
                    onClick={() => setIsReprintMode(!isReprintMode)} 
                    className={`px-4 py-3 rounded-xl border font-bold flex items-center gap-2 transition-colors ${
                      isReprintMode 
                        ? 'bg-amber-100 text-amber-900 border-amber-300 shadow-xs' 
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <RotateCw size={16} />
                    <span>{isReprintMode ? 'چاپ مجدد: فعال' : 'برچسب'}</span>
                  </button>
                </div>
              </div>

              <div 
                id="invoice-print-area" 
                className={`bg-white rounded-xl shadow-sm border border-slate-200 text-slate-900 mx-auto ${
                  settings?.paperSize === '57mm' 
                    ? 'max-w-[57mm] p-2 text-[10px]' 
                    : settings?.paperSize === '80mm' 
                      ? 'max-w-[80mm] p-3 text-xs' 
                      : settings?.paperSize === 'a5' 
                        ? 'max-w-xl p-6 text-sm' 
                        : 'max-w-3xl p-8'
                }`} 
                style={{ direction: 'rtl' }}
              >
                {/* برچسب نسخه چاپ مجدد / فاکتور المثنی */}
                {isReprintMode && (
                  <div className="mb-4 p-2 bg-amber-50 text-amber-900 border-2 border-dashed border-amber-300 rounded-lg text-center font-bold text-xs flex items-center justify-center gap-1.5">
                    <span>⚠️ نسخه چاپ مجدد / فاکتور المثنی</span>
                  </div>
                )}

                {/* Modern Layout */}
                {settings?.invoiceLayout === 'modern' ? (
                  <div className="bg-emerald-50 -mx-8 -mt-8 p-8 mb-6 rounded-t-xl border-b border-emerald-100 flex justify-between items-center">
                    <div className="flex gap-4 items-center">
                      {settings?.logoBase64 && settings?.printOptions?.showLogo !== false && <img src={settings.logoBase64} alt="Logo" className="w-16 h-16 object-contain" />}
                      <div>
                        <h1 className="text-3xl font-bold text-emerald-900">{settings?.agencyName}</h1>
                        <p className="text-emerald-700 mt-1">{settings?.slogan}</p>
                        <div className="text-xs text-emerald-800 mt-2 flex gap-4 font-mono opacity-80">
                          {settings?.nationalId && settings?.printOptions?.showNationalId !== false && <span>شناسه ملی: {toPersianDigits(settings.nationalId)}</span>}
                          {settings?.economicCode && settings?.printOptions?.showEconomicCode !== false && <span>کد اقتصادی: {toPersianDigits(settings.economicCode)}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="text-left text-sm text-emerald-800">
                      <p><strong className="opacity-80">شماره قرارداد:</strong> <span className="font-mono font-bold">{toPersianDigits(contractData.contractNumber)}</span></p>
                      <p className="text-xs text-emerald-600 mt-0.5">صورتحساب رسمی خدمات املاک</p>
                      {isReprintMode && (
                        <span className="inline-block mt-1 text-[11px] bg-amber-200 text-amber-900 px-2 py-0.5 rounded font-bold">
                          چاپ مجدد
                        </span>
                      )}
                    </div>
                  </div>
                ) : settings?.invoiceLayout === 'compact' ? (
                  <div className="border-b-2 border-slate-800 pb-2 mb-4">
                    <div className="flex justify-between items-end mb-2">
                      <h1 className="text-xl font-bold">{settings?.agencyName}</h1>
                      <div className="text-left text-xs font-mono">
                        شماره: {toPersianDigits(contractData.contractNumber)}
                        {isReprintMode && ' (چاپ مجدد)'}
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-500 flex gap-3 font-mono">
                      {settings?.nationalId && settings?.printOptions?.showNationalId !== false && <span>شناسه ملی: {toPersianDigits(settings.nationalId)}</span>}
                      {settings?.economicCode && settings?.printOptions?.showEconomicCode !== false && <span>کد اقتصادی: {toPersianDigits(settings.economicCode)}</span>}
                    </div>
                  </div>
                ) : (
                  <div className="border-b-2 border-slate-800 pb-4 mb-6 flex justify-between items-center">
                    <div className="flex gap-4 items-center">
                      {settings?.logoBase64 && settings?.printOptions?.showLogo !== false && <img src={settings.logoBase64} alt="Logo" className="w-16 h-16 object-contain" />}
                      <div>
                        <h1 className="text-3xl font-bold">{settings?.agencyName}</h1>
                        <p className="text-slate-500 mt-1">{settings?.slogan}</p>
                        <div className="text-xs text-slate-500 mt-2 flex gap-4 font-mono">
                          {settings?.nationalId && settings?.printOptions?.showNationalId !== false && <span>شناسه ملی: {toPersianDigits(settings.nationalId)}</span>}
                          {settings?.economicCode && settings?.printOptions?.showEconomicCode !== false && <span>کد اقتصادی: {toPersianDigits(settings.economicCode)}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="text-left text-sm">
                      <p><strong className="text-slate-500">شماره قرارداد:</strong> <span className="font-mono font-bold">{toPersianDigits(contractData.contractNumber)}</span></p>
                      <p className="text-xs text-slate-400 mt-0.5">صورتحساب رسمی کمیسیون</p>
                      {isReprintMode && (
                        <span className="inline-block mt-1 text-[11px] bg-amber-200 text-amber-900 px-2 py-0.5 rounded font-bold">
                          چاپ مجدد
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <h2 className={`text-center font-bold mb-6 bg-slate-50 rounded-lg border border-slate-100 ${settings?.paperSize === '57mm' ? 'text-sm py-1 mb-2' : settings?.paperSize === '80mm' ? 'text-base py-2 mb-4' : 'text-xl py-3'}`}>
                  صورتحساب خدمات {contractData.type === 'sale' ? 'خرید و فروش' : 'رهن و اجاره (بین موجر و مستأجر)'}
                </h2>

                {/* اطلاعات طرفین فاکتور */}
                <div className={`grid ${settings?.paperSize === '57mm' || settings?.paperSize === '80mm' ? 'grid-cols-1 gap-2 mb-4' : 'grid-cols-2 gap-8 mb-8'}`}>
                  <div className={`border border-slate-200 rounded-lg bg-white ${settings?.paperSize === '57mm' ? 'p-2' : 'p-5'}`}>
                    <h3 className="font-bold border-b border-slate-100 pb-1 mb-2 text-emerald-700 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                      {contractData.party1Role}
                    </h3>
                    <p className="mb-1"><strong>نام و نام خانوادگی:</strong> {contractData.party1?.fullName}</p>
                    {settings?.paperSize !== '57mm' && (
                      <p className="mb-1 font-mono"><strong>کد ملی:</strong> {toPersianDigits(contractData.party1?.nationalId) || '-'}</p>
                    )}
                    <p className="font-mono"><strong>تلفن همراه:</strong> {toPersianDigits(contractData.party1?.phone)}</p>
                  </div>

                  <div className={`border border-slate-200 rounded-lg bg-white ${settings?.paperSize === '57mm' ? 'p-2' : 'p-5'}`}>
                    <h3 className="font-bold border-b border-slate-100 pb-1 mb-2 text-emerald-700 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                      {contractData.party2Role}
                    </h3>
                    <p className="mb-1"><strong>نام و نام خانوادگی:</strong> {contractData.party2?.fullName}</p>
                    {settings?.paperSize !== '57mm' && (
                      <p className="mb-1 font-mono"><strong>کد ملی:</strong> {toPersianDigits(contractData.party2?.nationalId) || '-'}</p>
                    )}
                    <p className="font-mono"><strong>تلفن همراه:</strong> {toPersianDigits(contractData.party2?.phone)}</p>
                  </div>
                </div>

                {/* جدول خدمات و مالیات با ارقام فارسی */}
                <table className="w-full border-collapse border border-slate-300 mb-6 rounded-lg overflow-hidden">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className={`border border-slate-300 text-right ${settings?.paperSize === '57mm' ? 'p-1' : 'p-3'}`}>شرح خدمات</th>
                      <th className={`border border-slate-300 text-center ${settings?.paperSize === '57mm' ? 'p-1 w-20' : 'p-3 w-48'}`}>مبلغ ({settings?.currency})</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className={`border border-slate-300 ${settings?.paperSize === '57mm' ? 'p-1' : 'p-3'}`}>حق کمیسیون مشاور املاک</td>
                      <td className={`border border-slate-300 text-center font-mono ${settings?.paperSize === '57mm' ? 'p-1' : 'p-3'}`}>
                        {toPersianDigits(new Intl.NumberFormat('en-US').format(contractData.commission || 0))}
                      </td>
                    </tr>
                    <tr>
                      <td className={`border border-slate-300 ${settings?.paperSize === '57mm' ? 'p-1' : 'p-3'}`}>
                        مالیات بر ارزش افزوده ({toPersianDigits(settings?.taxRate ?? 10)}٪)
                      </td>
                      <td className={`border border-slate-300 text-center font-mono ${settings?.paperSize === '57mm' ? 'p-1' : 'p-3'}`}>
                        {toPersianDigits(new Intl.NumberFormat('en-US').format(contractData.tax || 0))}
                      </td>
                    </tr>
                    <tr className="font-bold bg-slate-50 text-emerald-800">
                      <td className={`border border-slate-300 ${settings?.paperSize === '57mm' ? 'p-1' : 'p-3'}`}>جمع قابل پرداخت (هر طرف)</td>
                      <td className={`border border-slate-300 text-center font-mono ${settings?.paperSize === '57mm' ? 'p-1 text-base' : 'p-3 text-lg'}`}>
                        {toPersianDigits(new Intl.NumberFormat('en-US').format((contractData.totalPayable || 0) / 2))}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* به حروف و نحوه پرداخت */}
                <div className={`bg-slate-50 rounded-lg border border-slate-200 ${settings?.paperSize === '57mm' ? 'p-2 mb-3' : 'p-5 mb-6'}`}>
                  <p><strong className="text-slate-600">به حروف:</strong> {numberToWords(contractData.totalPayable || 0)} {settings?.currency}</p>
                  
                  {/* پرداخت و موعد چک برای هر دو طرف */}
                  <div className={`grid mt-4 pt-4 border-t border-slate-200 ${settings?.paperSize === '57mm' ? 'grid-cols-1 gap-2' : 'grid-cols-2 gap-4'}`}>
                    {/* طرف اول */}
                    {(printTarget === 'both' || printTarget === 'party1') && (
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-slate-700">
                        پرداخت سهم {contractData.party1Role}:
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {contractData.party1PaymentMethod === 'cash' && <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded font-medium">نقدی</span>}
                        {contractData.party1PaymentMethod === 'pos' && (
                          <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded font-medium font-mono">
                            کارتخوان (کد پیگیری: {toPersianDigits(contractData.party1PosReceipt || '-')})
                          </span>
                        )}
                        {contractData.party1PaymentMethod === 'transfer' && <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded font-medium">انتقال وجه / شبا</span>}
                        {contractData.party1PaymentMethod === 'cheque' && (
                          <div className="space-y-1 w-full">
                            <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded text-xs font-bold">
                              <CreditCard size={14} className="text-amber-700" />
                              پرداخت با چک صیادی / نسیه
                            </span>
                            <p className="text-xs text-amber-900 font-bold flex items-center gap-1 mt-1">
                              <Calendar size={13} className="text-amber-700" />
                              سررسید چک: <span className="font-mono bg-white px-2 py-0.5 rounded border border-amber-300">{toPersianDigits(contractData.party1ChequeDate) || 'ثبت نشده'}</span>
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                    )}

                    {/* طرف دوم */}
                    {(printTarget === 'both' || printTarget === 'party2') && (
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-slate-700">
                        پرداخت سهم {contractData.party2Role}:
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {contractData.party2PaymentMethod === 'cash' && <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded font-medium">نقدی</span>}
                        {contractData.party2PaymentMethod === 'pos' && (
                          <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded font-medium font-mono">
                            کارتخوان (کد پیگیری: {toPersianDigits(contractData.party2PosReceipt || '-')})
                          </span>
                        )}
                        {contractData.party2PaymentMethod === 'transfer' && <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded font-medium">انتقال وجه / شبا</span>}
                        {contractData.party2PaymentMethod === 'cheque' && (
                          <div className="space-y-1 w-full">
                            <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded text-xs font-bold">
                              <CreditCard size={14} className="text-amber-700" />
                              پرداخت با چک صیادی / نسیه
                            </span>
                            <p className="text-xs text-amber-900 font-bold flex items-center gap-1 mt-1">
                              <Calendar size={13} className="text-amber-700" />
                              سررسید چک: <span className="font-mono bg-white px-2 py-0.5 rounded border border-amber-300">{toPersianDigits(contractData.party2ChequeDate) || 'ثبت نشده'}</span>
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                    )}
                  </div>
                </div>

                {/* پیام‌های اختصاصی نقش‌ها */}
                {settings?.invoiceLayout !== 'compact' && settings?.paperSize !== '57mm' && (
                  <div className="mb-6 space-y-2 text-sm text-slate-600 italic border-r-2 border-emerald-500 pr-3">
                    {contractData.party1Role === 'خریدار' && settings?.invoiceMessageBuyer && <p>{settings.invoiceMessageBuyer}</p>}
                    {contractData.party1Role === 'فروشنده' && settings?.invoiceMessageSeller && <p>{settings.invoiceMessageSeller}</p>}
                    {contractData.party1Role === 'موجر' && settings?.invoiceMessageLandlord && <p>{settings.invoiceMessageLandlord}</p>}
                    {contractData.party1Role === 'مستأجر' && settings?.invoiceMessageTenant && <p>{settings.invoiceMessageTenant}</p>}
                    
                    {contractData.party2Role === 'خریدار' && settings?.invoiceMessageBuyer && <p>{settings.invoiceMessageBuyer}</p>}
                    {contractData.party2Role === 'فروشنده' && settings?.invoiceMessageSeller && <p>{settings.invoiceMessageSeller}</p>}
                    {contractData.party2Role === 'موجر' && settings?.invoiceMessageLandlord && <p>{settings.invoiceMessageLandlord}</p>}
                    {contractData.party2Role === 'مستأجر' && settings?.invoiceMessageTenant && <p>{settings.invoiceMessageTenant}</p>}
                  </div>
                )}

                {/* توضیحات و شرایط کلی فاکتور */}
                {settings?.invoiceDescription && (
                  <div className="mb-6 p-4 bg-slate-50 rounded-lg text-sm text-slate-700 whitespace-pre-wrap border border-slate-200">
                    <p className="font-bold mb-1 text-slate-500 text-xs">توضیحات فاکتور:</p>
                    {settings.invoiceDescription}
                  </div>
                )}

                {/* امضاء و مهر */}
                <div className={`flex justify-between items-start mt-8 pt-6 border-t border-slate-300 gap-4 ${settings?.paperSize === '57mm' || settings?.paperSize === '80mm' ? 'flex-col text-center' : ''}`}>
                  <div className={`text-center ${settings?.paperSize === '57mm' || settings?.paperSize === '80mm' ? 'w-full' : 'flex-1'}`}>
                    <p className="font-bold text-slate-700">امضاء و اثر انگشت {contractData.party1Role}</p>
                    <p className="text-xs text-slate-400 mt-1">({contractData.party1?.fullName})</p>
                  </div>
                  
                  {contractData.showAgentOnInvoice && contractData.agentName && (
                    <div className={`text-center ${settings?.paperSize === '57mm' || settings?.paperSize === '80mm' ? 'w-full' : 'flex-1'}`}>
                      <p className="font-bold text-slate-700">مشاور و مباشر معامله</p>
                      <p className="text-xs text-purple-700 font-bold mt-1">({contractData.agentName})</p>
                      {contractData.agentLicenseCode && (
                        <p className="text-[10px] text-slate-400 font-mono mt-0.5">کد صنفی: {toPersianDigits(contractData.agentLicenseCode)}</p>
                      )}
                    </div>
                  )}

                  <div className={`text-center relative ${settings?.paperSize === '57mm' || settings?.paperSize === '80mm' ? 'w-full min-h-[60px]' : 'flex-1'}`}>
                    <p className="font-bold text-slate-700">مهر و امضاء مدیریت املاک</p>
                    {settings?.stampBase64 && settings?.printOptions?.showLogo !== false && (
                      <img src={settings.stampBase64} alt="Stamp" className={`absolute ${settings?.paperSize === '57mm' || settings?.paperSize === '80mm' ? 'top-6 w-16 h-16' : 'top-8 w-32 h-32'} left-1/2 -translate-x-1/2 object-contain pointer-events-none`} />
                    )}
                  </div>

                  <div className={`text-center ${settings?.paperSize === '57mm' || settings?.paperSize === '80mm' ? 'w-full' : 'flex-1'}`}>
                    <p className="font-bold text-slate-700">امضاء و اثر انگشت {contractData.party2Role}</p>
                    <p className="text-xs text-slate-400 mt-1">({contractData.party2?.fullName})</p>
                  </div>
                </div>
                
                
                {/* پاورقی آدرس و تلفن با فرمت فارسی */}
                <div className="mt-8 text-center text-xs text-slate-500 border-t border-slate-200 pt-4">
                  <p>
                    {settings?.printOptions?.showAddress !== false && <span>{settings?.address}</span>}
                    {settings?.printOptions?.showAddress !== false && settings?.printOptions?.showPhones !== false && <span> | </span>}
                    {settings?.printOptions?.showPhones !== false && <span>تلفن تماس: {toPersianDigits(settings?.phone1)}</span>}
                  </p>
                </div>

                {/* ته قبض / Tear-off Receipt */}
                {(printTarget === 'party1' || printTarget === 'party2') && (
                  <div className="mt-8 pt-8 border-t-2 border-dashed border-slate-400" style={{ pageBreakInside: 'avoid' }}>
                    <div className="flex justify-between items-center mb-4">
                      <h4 className="font-bold text-lg">ته قبض فاکتور (نسخه بایگانی املاک)</h4>
                      <span className="text-sm font-mono bg-slate-100 px-3 py-1 rounded-lg">شماره فاکتور: {toPersianDigits(contractData.contractNumber)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-sm mb-6">
                      <div><span className="text-slate-500">نام طرف قرارداد:</span> <strong className="mr-1">{printTarget === 'party1' ? contractData.party1?.fullName : contractData.party2?.fullName} ({printTarget === 'party1' ? contractData.party1Role : contractData.party2Role})</strong></div>
                      <div>
                        <span className="text-slate-500">مبلغ پرداخت شده:</span>{' '}
                        <strong className="mr-1">
                          {formatCurrency(
                            printTarget === 'party1'
                              ? Math.round((contractData.totalPayable || 0) * ((contractData.party1SharePercent ?? 50) / 100))
                              : printTarget === 'party2'
                                ? (contractData.totalPayable || 0) - Math.round((contractData.totalPayable || 0) * ((contractData.party1SharePercent ?? 50) / 100))
                                : (contractData.totalPayable || 0)
                          )}
                        </strong>
                      </div>
                      <div><span className="text-slate-500">روش پرداخت:</span> <strong className="mr-1">{printTarget === 'party1' ? (contractData.party1PaymentMethod === 'pos' ? 'کارتخوان' : contractData.party1PaymentMethod === 'cash' ? 'نقدی' : contractData.party1PaymentMethod === 'transfer' ? 'انتقال وجه' : 'چک') : (contractData.party2PaymentMethod === 'pos' ? 'کارتخوان' : contractData.party2PaymentMethod === 'cash' ? 'نقدی' : contractData.party2PaymentMethod === 'transfer' ? 'انتقال وجه' : 'چک')}</strong></div>
                      <div><span className="text-slate-500">تاریخ پرداخت:</span> <strong className="mr-1 font-mono">{toPersianDigits(contractData.date)}</strong></div>
                    </div>
                    <div className="flex justify-between items-end">
                      <p className="text-xs text-slate-500">اینجانب تایید می‌نمایم که فاکتور و مدارک فوق را دریافت نموده‌ام.</p>
                      <div className="text-center">
                        <p className="font-bold mb-8">امضاء و اثر انگشت {printTarget === 'party1' ? contractData.party1Role : contractData.party2Role}</p>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            </div>
          )}
        </>
      )}

      {/* Print Preview & Live Customization Modal */}
      <InvoicePrintPreviewModal
        isOpen={showPrintPreviewModal}
        onClose={() => {
          setShowPrintPreviewModal(false);
          setPreviewContract(null);
        }}
        contract={previewContract}
        settings={settings}
        guarantees={guarantees}
      />

      {/* Recycle Bin Modal */}
      <RecycleBinModal
        isOpen={showRecycleBin}
        onClose={() => setShowRecycleBin(false)}
        defaultFilter="contract"
      />

      {/* Real Estate Calculator Widget */}
      <RealEstateCalculatorWidget
        isOpen={isCalculatorOpen}
        onClose={() => setIsCalculatorOpen(false)}
        onApplyToContract={(values) => {
          setContractData(prev => ({
            ...prev,
            commission: values.commission,
            tax: values.tax,
            totalPayable: values.totalPayable,
            ...(values.agentShare !== undefined ? { agentShareAmount: values.agentShare } : {})
          }));
          setIsCalculatorOpen(false);
          toast.success('مقادیر کمیسیون، مالیات ارزش افزوده و سهم سود در قرارداد درج شدند.');
        }}
      />

      {/* Contract Document Scanner & Camera Modal (Requirement: ذخیره تصاویر اسکن شده فاکتورها و قولنامه‌ها) */}
      {scanningContract && (
        <ContractDocumentScannerModal
          isOpen={showScannerModal}
          onClose={() => {
            setShowScannerModal(false);
            setScanningContract(null);
          }}
          contract={scanningContract}
          onUpdated={(updated) => {
            setScanningContract(updated);
            if (contractData.id === updated.id) {
              setContractData(prev => ({ ...prev, scannedDocuments: updated.scannedDocuments }));
            }
          }}
        />
      )}

      {/* Calendar Sync Modal (Requirement: همگام‌سازی تاریخ انقضا و چک‌ها با تقویم گوگل و Outlook) */}
      <CalendarSyncModal
        isOpen={showCalendarModal}
        onClose={() => {
          setShowCalendarModal(false);
          setCalendarTargetContractId(undefined);
        }}
        targetContractId={calendarTargetContractId}
      />

      {/* DeepSeek AI Legal & Contract Advisor Modal */}
      <DeepSeekAiAssistantModal
        isOpen={isDeepSeekOpen}
        onClose={() => setIsDeepSeekOpen(false)}
        initialPrompt={contractData.type ? `لطفاً بندها و شروط ضروری، ضمانت اجرای تاخیر روزانه (وجه التزام) و شرایط فسخ را برای قرارداد ${contractData.type === 'rent' ? 'اجاره مسکونی' : 'فروش و مبایعه‌نامه'} با مبلغ ${formatCurrency(contractData.price || 0)} تومان بر اساس قوانین جاری املاک در ایران بررسی و پیشنهاد بده.` : undefined}
        initialContext={contractData.contractNumber ? `شماره قرارداد: ${contractData.contractNumber} | نوع: ${contractData.type === 'rent' ? 'رهن و اجاره' : 'خرید و فروش'} | طرف اول: ${contractData.party1?.fullName || 'نامشخص'} | طرف دوم: ${contractData.party2?.fullName || 'نامشخص'}` : undefined}
      />
    </div>
  );
};

export default Contracts;
