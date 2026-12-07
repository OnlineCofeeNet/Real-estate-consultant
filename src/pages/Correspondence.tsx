import React, { useState, useRef, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { 
  CorrespondenceItem, 
  LetterCategory, 
  LetterType, 
  LetterPaperSize, 
  LetterStatus 
} from '../types';
import { toPersianDigits, formatCurrency } from '../utils/format';
import { 
  Mail, 
  FileText, 
  Plus, 
  Search, 
  Send, 
  Printer, 
  Upload, 
  Sparkles, 
  Tag, 
  Calendar, 
  User, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Building2, 
  Bot, 
  Download, 
  Trash2, 
  Edit3, 
  ChevronRight, 
  ShieldCheck, 
  FileCheck, 
  Stamp, 
  Copy,
  RefreshCw,
  ExternalLink,
  Phone,
  Image as ImageIcon
} from 'lucide-react';
import moment from 'moment-jalaali';
import toast from 'react-hot-toast';
import axios from 'axios';
import { exportElementToPdf } from '../utils/pdfExport';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { compactPayload, normalizeOptionalString } from '../utils/payloadNormalizer';
import { sanitizeUrl } from '../utils/sanitize';

// Standard Iranian Real Estate Templates
const LETTER_TEMPLATES: {
  id: LetterType;
  title: string;
  category: LetterCategory;
  defaultSubject: string;
  defaultTags: string[];
  getContent: (agencyName: string) => string;
}[] = [
  {
    id: 'absence_certificate',
    title: 'گواهی عدم حضور در دفترخانه / املاک',
    category: 'outgoing',
    defaultSubject: 'گواهی عدم حضور احدی از متعاملین جهت اجرای تعهدات قرارداد',
    defaultTags: ['گواهی عدم حضور', 'حقوقی', 'وجه التزام', 'دفترخانه'],
    getContent: (agencyName) => `بسمه تعالی\n\nاینجانب مدیریت مشاور املاک «${agencyName}»، بدین‌وسیله گواهی می‌نماید:\nپیرو مبایعه‌نامه/قرارداد اجاره منعقده به شماره ............... مورخ ............... فیمابین طرفین محترم معامله پیرامون شش‌دانگ یک‌باب ............... واقع در ...............؛\nمقرر بوده طرفین در تاریخ ............... رأس ساعت ............... جهت انجام تعهدات قراردادی و پرداخت ثمن / تحویل مبیع در محل این دفتر مشاور املاک حضور بهم رسانند.\nدر موعد مقرر، طرف اول (جناب آقای/سرکار خانم ...............) به همراه کلیه اسناد و مدارک قانونی حاضر گردیدند، لیکن طرف دوم (جناب آقای/سرکار خانم ...............) تا پایان وقت اداری بدون عذر موجه قانونی در محل حاضر نگردیده و نماینده‌ای نیز معرفی ننمودند.\nاین گواهی بنا به تقاضای طرف حاضر جهت بهره‌برداری قانونی و احراز تخلف قراردادی و مطالبه خسارت تأخیر تأدیه صادر گردید.`
  },
  {
    id: 'eviction_notice',
    title: 'اخطاریه رسمی تخلیه و تحویل ملک',
    category: 'outgoing',
    defaultSubject: 'اخطاریه رسمی پایان مدت اجاره و لزوم تخلیه و تحویل مورد اجاره',
    defaultTags: ['اخطاریه تخلیه', 'مستأجر', 'اتمام قرارداد', 'تحویل ملک'],
    getContent: (agencyName) => `بسمه تعالی\n\nمستأجر گرامی جناب آقای / سرکار خانم ...............\nبا سلام و احترام،\nاحتراماً به استحضار می‌رساند پیرو قرارداد اجاره شماره ............... مورخ ............... تنظیمی در دفتر مشاور املاک «${agencyName}»؛\nمدت اجاره عین مستأجره واقع در نشانی: ............... در تاریخ ............... به اتمام رسیده است و موجر محترم تمایلی به تمدید قرارداد برای سال جدید ندارد.\nلذا مقتضی است حداکثر ظرف مهلت قانونی نسبت به تخلیه کامل مورد اجاره، پرداخت قبوض انشعابات و تسویه‌حساب شارژ ساختمان اقدام نموده و جهت دریافت مبلغ ودیعه (قرض‌الحسنه) و تنظیم صورتجلسه تحویل، به دفتر مشاور املاک مراجعه فرمایید.\nبدیهی است در صورت عدم تخلیه در موعد مقرر، مطابق بندهای قرارداد خسارت عدم تخلیه روزانه محاسبه و مراتب از طریق مراجع قضایی (شورای حل اختلاف) پیگیری خواهد شد.`
  },
  {
    id: 'deposit_receipt',
    title: 'تأییدیه پرداخت بیعانه و رزرو قطعی ملک',
    category: 'outgoing',
    defaultSubject: 'تأییدیه دریافت بیعانه و توقف عرضه فایل ملک به سایر متقاضیان',
    defaultTags: ['بیعانه', 'رزرو ملک', 'تعهد بیع', 'مالی'],
    getContent: (agencyName) => `بسمه تعالی\n\nتأییدیه پرداخت بیعانه و تعهد انجام معامله\nبدین‌وسیله گواهی می‌شود جناب آقای/سرکار خانم ............... مبلغ ............... ریال (معادل ............... تومان) به عنوان بیعانه اولیه جهت خرید / اجاره ملک به نشانی ............... با کد فایل ............... پرداخت نموده‌اند.\nبا پرداخت این مبلغ، عرضه این ملک به سایر مشتریان تا تاریخ ............... متوقف گردیده و طرفین متعهدند در موعد یادشده جهت امضای قرارداد نهایی و فاکتور رسمی در محل مشاور املاک «${agencyName}» حضور یابند.`
  },
  {
    id: 'clearance',
    title: 'اقرارنامه تسویه حساب و تحویل قطعی مورد اجاره',
    category: 'outgoing',
    defaultSubject: 'صورتجلسه تحویل ملک و اقرار به تسویه حساب کامل مالی و انشعابات',
    defaultTags: ['تسویه حساب', 'تحویل کلید', 'اقرارنامه', 'مفاصا حساب'],
    getContent: (agencyName) => `بسمه تعالی\n\nصورتجلسه تحویل و تسویه حساب نهایی قرارداد\nدر تاریخ ............... با حضور موجر و مستأجر در دفتر مشاور املاک «${agencyName}»؛\nعین مستأجره موضوع قرارداد شماره ............... پس از بازدید و بررسی سلامت تجهیزات، تأسیسات و انشعابات (آب، برق، گاز) و رؤیت مفاصاحساب کامل تخلیه و کلید تحویل موجر گردید.\nهمچنین اصل مبلغ ودیعه به میزان ............... تومان توسط موجر به مستأجر مسترد گردید و طرفین اقرار نمودند که هیچ‌گونه ادعا، طلب یا اعتراضی نسبت به یکدیگر ندارند و اسناد ضمانتی امانت‌گذارده شده عودت گردید.`
  },
  {
    id: 'inquiry',
    title: 'استعلام اداری از شهرداری و ثبت اسناد',
    category: 'outgoing',
    defaultSubject: 'استعلام آخرین وضعیت ثبتی و پایان‌کار ملک',
    defaultTags: ['استعلام', 'شهرداری', 'ثبت اسناد', 'پایان کار'],
    getContent: (agencyName) => `باسمه تعالی\n\nریاست محترم اداره امور اسناد و املاک / شهرداری منطقه ...............\nبا سلام و احترام،\nاحتراماً نظر به اینکه معامله شش‌دانگ پلاک ثبتی ............... فرعی از ............... اصلی واقع در ............... در این دفتر مشاور املاک در جریان انعقاد می‌باشد؛\nخواهشمند است دستور فرمایید سوابق ثبتی، بازداشتی یا طرح‌های تفصیلی و میزان بدهی نوسازی و عوارض ملک مذکور به این واحد صنفی اعلام گردد.`
  },
  {
    id: 'circular',
    title: 'بخشنامه و دستورالعمل داخلی آژانس املاک',
    category: 'circular',
    defaultSubject: 'بخشنامه رعایت نرخنامه مصوب کمیسیون و احراز هویت متعاملین',
    defaultTags: ['بخشنامه', 'دستورالعمل', 'مشاوران', 'کد رهگیری'],
    getContent: (agencyName) => `بسمه تعالی\n\nبخشنامه داخلی مشاور املاک «${agencyName}»\nبه: کلیه مباشرین، مشاوران و کادر اجرایی املاک\nموضوع: الزامات اخذ کد رهگیری، احراز اصالت اسناد و ثبت قراردادها در سامانه کاتب / خودنویس\n\nبا سلام و درود،\nبه اطلاع کلیه همکاران محترم می‌رساند بر اساس آخرین ابلاغیه اتحادیه صنف دارندگان مشاورین املاک و سازمان ثبت اسناد:\n۱. اخذ اثر انگشت، احراز هویت ثنا و مطابقت شماره شبای طرفین در تمامی قراردادها الزامی است.\n۲. دریافت هرگونه کمیسیون مازاد بر نرخنامه رسمی اتحادیه ممنوع می‌باشد.\n۳. صدور فاکتور الکترونیک رسمی از طریق این سامانه برای هر معامله الزامی است.\nرعایت دقیق مفاد این بخشنامه بر عهده تمامی پرسنل محترم می‌باشد.`
  },
  {
    id: 'custom',
    title: 'نامه اداری آزاد (سفارشی)',
    category: 'outgoing',
    defaultSubject: 'نامه اداری',
    defaultTags: ['مکاتبه اداری', 'متفرقه'],
    getContent: (agencyName) => `بسمه تعالی\n\nجناب آقای / سرکار خانم ...............\nبا سلام و احترام،\nاحتراماً به استحضار می‌رساند پیرو مذاکرات صورت‌پذیرفته در این دفتر پیرامون معامله ملک؛\nمتن نامه خود را در این بخش وارد نمایید...\n\nبا احترام\nمدیریت مشاور املاک «${agencyName}»`
  }
];

export default function Correspondence() {
  const settings = useLiveQuery(() => db.settings.get(1));
  const correspondences = useLiveQuery(() => db.correspondences.orderBy('createdAt').reverse().toArray()) || [];
  
  const agencyName = settings?.agencyName || 'مشاورین املاک من';

  // Active view tab
  const [activeTab, setActiveTab] = useState<'all' | 'outgoing' | 'incoming' | 'circular' | 'new_letter' | 'scan_ai'>('all');

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  const { isLocked, runWithLock } = useSubmitLock();
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'outgoing' | 'incoming' | 'circular'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');

  // Editing or Active Letter State
  const [editingLetterId, setEditingLetterId] = useState<number | null>(null);
  const [letterForm, setLetterForm] = useState<Partial<CorrespondenceItem>>({
    letterNumber: `۱۴۰۴/${Math.floor(100 + Math.random() * 900)}/م`,
    letterDate: moment().format('jYYYY/jMM/jDD'),
    subject: '',
    category: 'outgoing',
    letterType: 'official',
    sender: agencyName,
    recipient: '',
    recipientPhone: '',
    recipientEmail: '',
    content: '',
    paperSize: 'A4',
    hasLetterhead: true,
    hasStamp: true,
    hasSignature: true,
    signatureName: settings?.accountHolderName || 'مدیریت مشاور املاک',
    copyTo: '',
    attachmentsSummary: 'ندارد',
    tags: ['مکاتبه رسمی', 'املاک'],
    status: 'signed'
  });

  // New Tag Input
  const [tagInput, setTagInput] = useState('');

  // AI OCR Scanning State
  const [scannedImage, setScannedImage] = useState<string | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [selectedDraftTone, setSelectedDraftTone] = useState<'formal' | 'friendly' | 'short'>('formal');
  const [aiResult, setAiResult] = useState<{
    extractedText: string;
    subject: string;
    sender: string;
    letterDate: string;
    letterNumber: string;
    letterType: LetterType;
    tags: string[];
    suggestedDraftResponse: string;
    draftResponses?: {
      formal: string;
      friendly: string;
      short: string;
    };
  } | null>(null);

  // Dispatch / Bot Send State
  const [isSendingViaBot, setIsSendingViaBot] = useState(false);
  const [selectedBotPlatform, setSelectedBotPlatform] = useState<'telegram' | 'bale' | 'rubika'>('telegram');

  // Ref for Letter Print Preview
  const printAreaRef = useRef<HTMLDivElement>(null);

  // Filtered Letters
  const filteredLetters = useMemo(() => {
    return correspondences.filter(item => {
      // Tab filter
      if (activeTab === 'outgoing' && item.category !== 'outgoing') return false;
      if (activeTab === 'incoming' && item.category !== 'incoming') return false;
      if (activeTab === 'circular' && item.category !== 'circular') return false;

      // Category filter
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;

      // Type filter
      if (typeFilter !== 'all' && item.letterType !== typeFilter) return false;

      // Tag filter
      if (tagFilter !== 'all' && !item.tags.includes(tagFilter)) return false;

      // Query filter
      if (debouncedSearchQuery.trim()) {
        const q = debouncedSearchQuery.toLowerCase().trim();
        const matchesSubject = item.subject?.toLowerCase().includes(q);
        const matchesNumber = item.letterNumber?.toLowerCase().includes(q);
        const matchesSender = item.sender?.toLowerCase().includes(q);
        const matchesRecipient = item.recipient?.toLowerCase().includes(q);
        const matchesContent = item.content?.toLowerCase().includes(q);
        const matchesTags = item.tags?.some(t => t.toLowerCase().includes(q));

        if (!matchesSubject && !matchesNumber && !matchesSender && !matchesRecipient && !matchesContent && !matchesTags) {
          return false;
        }
      }

      return true;
    });
  }, [correspondences, activeTab, categoryFilter, typeFilter, tagFilter, debouncedSearchQuery]);

  // All unique tags for filter
  const allUniqueTags = useMemo(() => {
    const set = new Set<string>();
    correspondences.forEach(c => c.tags?.forEach(t => set.add(t)));
    return Array.from(set);
  }, [correspondences]);

  // Counts
  const outgoingCount = correspondences.filter(c => c.category === 'outgoing').length;
  const incomingCount = correspondences.filter(c => c.category === 'incoming').length;
  const circularCount = correspondences.filter(c => c.category === 'circular').length;

  // Select Template handler
  const handleSelectTemplate = (templateId: LetterType) => {
    const tmpl = LETTER_TEMPLATES.find(t => t.id === templateId);
    if (!tmpl) return;

    setLetterForm(prev => ({
      ...prev,
      letterType: tmpl.id,
      category: tmpl.category,
      subject: tmpl.defaultSubject,
      tags: tmpl.defaultTags,
      content: tmpl.getContent(agencyName)
    }));
    toast.success(`قالب «${tmpl.title}» بارگذاری شد.`);
  };

  // Add tag
  const handleAddTag = () => {
    if (!tagInput.trim()) return;
    const cleanTag = tagInput.trim();
    if (!letterForm.tags?.includes(cleanTag)) {
      setLetterForm(prev => ({ ...prev, tags: [...(prev.tags || []), cleanTag] }));
    }
    setTagInput('');
  };

  // Remove tag
  const handleRemoveTag = (tagToRemove: string) => {
    setLetterForm(prev => ({
      ...prev,
      tags: prev.tags?.filter(t => t !== tagToRemove) || []
    }));
  };

  // Save Letter to Dexie
  const handleSaveLetter = async () => {
    if (!letterForm.subject?.trim()) {
      toast.error('لطفاً موضوع نامه را وارد کنید.');
      return;
    }
    if (!letterForm.content?.trim()) {
      toast.error('متن نامه نمی‌تواند خالی باشد.');
      return;
    }

    await runWithLock('save-letter', async () => {
      try {
        const payload: CorrespondenceItem = compactPayload({
          letterNumber: normalizeOptionalString(letterForm.letterNumber) || `۱۴۰۴/${Math.floor(100 + Math.random() * 900)}/م`,
          letterDate: normalizeOptionalString(letterForm.letterDate) || moment().format('jYYYY/jMM/jDD'),
          subject: letterForm.subject!.trim(),
          category: (letterForm.category || 'outgoing') as LetterCategory,
          letterType: (letterForm.letterType || 'official') as LetterType,
          sender: normalizeOptionalString(letterForm.sender) || agencyName,
          senderPhone: normalizeOptionalString(letterForm.senderPhone),
          recipient: normalizeOptionalString(letterForm.recipient) || 'عموم مراجعین / پرسنل',
          recipientPhone: normalizeOptionalString(letterForm.recipientPhone),
          recipientEmail: normalizeOptionalString(letterForm.recipientEmail),
          content: letterForm.content!.trim(),
          paperSize: (letterForm.paperSize || 'A4') as LetterPaperSize,
          hasLetterhead: letterForm.hasLetterhead !== false,
          hasStamp: letterForm.hasStamp !== false,
          hasSignature: letterForm.hasSignature !== false,
          signatureName: normalizeOptionalString(letterForm.signatureName) || settings?.accountHolderName || 'مدیریت مشاور املاک',
          copyTo: normalizeOptionalString(letterForm.copyTo),
          attachmentsSummary: normalizeOptionalString(letterForm.attachmentsSummary) || 'ندارد',
          scannedImageBase64: sanitizeUrl(letterForm.scannedImageBase64) || undefined,
          tags: letterForm.tags && letterForm.tags.length > 0 ? letterForm.tags : ['مکاتبه اداری'],
          status: (letterForm.status || 'signed') as LetterStatus,
          createdAt: Date.now(),
          updatedAt: Date.now()
        });

        if (editingLetterId) {
          await db.correspondences.update(editingLetterId, payload as any);
          toast.success('نامه با موفقیت به‌روزرسانی شد.');
        } else {
          await db.correspondences.add(payload);
          toast.success('نامه با موفقیت در دبیرخانه ذخیره گردید.');
        }

        // Reset and go to All
        setEditingLetterId(null);
        setActiveTab('all');
      } catch (err: any) {
        toast.error(`خطا در ذخیره نامه: ${err.message}`);
      }
    });
  };

  // Edit existing letter
  const handleEditLetter = (item: CorrespondenceItem) => {
    if (!item.id) return;
    setEditingLetterId(item.id);
    setLetterForm(item);
    setActiveTab('new_letter');
  };

  // Delete letter
  const handleDeleteLetter = async (id?: number) => {
    if (!id) return;
    if (!window.confirm('آیا از حذف این نامه از بایگانی اطمینان دارید؟')) return;
    await runWithLock(`delete-letter-${id}`, async () => {
      await db.correspondences.delete(id);
      toast.success('نامه با موفقیت حذف شد.');
    });
  };

  // Handle Scanning / Image Upload for AI
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setScannedImage(base64);
      setAiResult(null);
    };
    reader.readAsDataURL(file);
  };

  // Run Gemini OCR & Smart Tagging & Draft Response
  const handleRunAiAnalysis = async () => {
    if (!scannedImage) {
      toast.error('لطفاً ابتدا تصویر یا سند نامه دریافتی را بارگذاری کنید.');
      return;
    }

    await runWithLock('ai-ocr', async () => {
      setIsAiLoading(true);
      try {
        const res = await axios.post('/api/ai/analyze-letter', compactPayload({
          imageBase64: scannedImage,
          agencyName: agencyName
        }));

        if (res.data?.success) {
          const drafts = res.data.draftResponses || {
            formal: res.data.suggestedDraftResponse || `بسمه تعالی\nعطف به نامه واصله پیرامون موضوع مطروحه، به اطلاع می‌رساند موارد مورد نظر بررسی گردیده و جهت ادامه مراحل در دست اقدام می‌باشد.\nبا احترام، مدیریت ${agencyName}`,
            friendly: `با سلام و احترام،\nنامه شما پیرامون موضوع «${res.data.subject || 'معامله ملک'}» دریافت و بررسی شد. جهت هماهنگی و گفت‌وگو پیرامون جزئیات، خوشحال می‌شویم در اولین فرصت در دفتر املاک میزبان شما باشیم.\nبا احترام، ${agencyName}`,
            short: `با سلام، نامه شما در دبیرخانه مشاور املاک «${agencyName}» ثبت شد و در دست بررسی است. جهت کسب اطلاعات بیشتر با شماره‌های دفتر تماس بگیرید.`
          };

          setAiResult({
            extractedText: res.data.extractedText,
            subject: res.data.subject,
            sender: res.data.sender,
            letterDate: res.data.letterDate,
            letterNumber: res.data.letterNumber,
            letterType: res.data.letterType,
            tags: res.data.tags || ['وارده', 'هوش مصنوعی'],
            suggestedDraftResponse: drafts.formal,
            draftResponses: drafts
          });
          toast.success('استخراج متن، برچسب‌گذاری و تدوین ۳ پیشنهاد پاسخ (رسمی، دوستانه، کوتاه) انجام شد!');
        } else {
          toast.error(res.data?.error || 'خطا در تحلیل هوش مصنوعی');
        }
      } catch (err: any) {
        toast.error(`خطا در برقراری ارتباط با سرویس هوش مصنوعی: ${err.message}`);
      } finally {
        setIsAiLoading(false);
      }
    });
  };

  // Save scanned incoming letter
  const handleSaveScannedLetter = async () => {
    if (!aiResult) return;
    await runWithLock('save-scanned', async () => {
      try {
        const activeDraft = (aiResult.draftResponses && aiResult.draftResponses[selectedDraftTone]) || aiResult.suggestedDraftResponse;
        const payload: CorrespondenceItem = compactPayload({
          letterNumber: normalizeOptionalString(aiResult.letterNumber) || `وارده-${Math.floor(1000 + Math.random() * 9000)}`,
          letterDate: normalizeOptionalString(aiResult.letterDate) || moment().format('jYYYY/jMM/jDD'),
          subject: normalizeOptionalString(aiResult.subject) || 'نامه وارده',
          category: 'incoming',
          letterType: aiResult.letterType || 'official',
          sender: normalizeOptionalString(aiResult.sender) || 'مشتری / متقاضی محترم',
          recipient: agencyName,
          content: aiResult.extractedText,
          paperSize: 'A4',
          hasLetterhead: false,
          hasStamp: false,
          hasSignature: false,
          scannedImageBase64: sanitizeUrl(scannedImage) || undefined,
          tags: aiResult.tags,
          aiExtractedText: aiResult.extractedText,
          aiSuggestedReply: activeDraft,
          aiDraftReplies: aiResult.draftResponses,
          status: 'archived',
          createdAt: Date.now(),
          updatedAt: Date.now()
        });

        await db.correspondences.add(payload);
        toast.success('نامه دریافتی با موفقیت اسکن، برچسب‌گذاری و بایگانی شد.');
        setScannedImage(null);
        setAiResult(null);
        setActiveTab('incoming');
      } catch (err: any) {
        toast.error(`خطا: ${err.message}`);
      }
    });
  };

  // Use AI draft response to create an outgoing reply letter
  const handleUseAiDraftAsNewLetter = (tone?: 'formal' | 'friendly' | 'short') => {
    if (!aiResult) return;
    const targetTone = tone || selectedDraftTone;
    const chosenText = (aiResult.draftResponses && aiResult.draftResponses[targetTone]) || aiResult.suggestedDraftResponse;

    setEditingLetterId(null);
    setLetterForm({
      letterNumber: `۱۴۰۴/${Math.floor(100 + Math.random() * 900)}/پ`,
      letterDate: moment().format('jYYYY/jMM/jDD'),
      subject: `پاسخ به: ${aiResult.subject}`,
      category: 'outgoing',
      letterType: aiResult.letterType || 'official',
      sender: agencyName,
      recipient: aiResult.sender || 'مشتری گرامی',
      content: chosenText,
      paperSize: 'A4',
      hasLetterhead: true,
      hasStamp: true,
      hasSignature: true,
      signatureName: settings?.accountHolderName || 'مدیریت مشاور املاک',
      tags: [...aiResult.tags, `پاسخ-${targetTone === 'formal' ? 'رسمی' : targetTone === 'friendly' ? 'دوستانه' : 'کوتاه'}`],
      status: 'signed'
    });
    setActiveTab('new_letter');
    toast.success(`پیش‌نویس پاسخ (${targetTone === 'formal' ? 'رسمی' : targetTone === 'friendly' ? 'دوستانه' : 'کوتاه'}) در سربرگ بارگذاری گردید.`);
  };

  // Send letter via Bot (Telegram, Bale, Rubika)
  const handleSendViaBot = async () => {
    const contact = normalizeOptionalString(letterForm.recipientPhone) || normalizeOptionalString(letterForm.recipient);
    if (!contact) {
      toast.error('لطفاً شماره تماس یا شناسه چت گیرنده را وارد نمایید.');
      return;
    }
    if (!letterForm.content?.trim()) {
      toast.error('متن نامه خالی است.');
      return;
    }

    await runWithLock('send-bot', async () => {
      setIsSendingViaBot(true);
      try {
        const res = await axios.post('/api/correspondence/send-letter', compactPayload({
          platform: selectedBotPlatform,
          recipientContact: contact,
          letterTitle: normalizeOptionalString(letterForm.subject),
          letterNumber: normalizeOptionalString(letterForm.letterNumber),
          letterContent: letterForm.content!.trim(),
          agencyName: agencyName
        }));

        if (res.data?.success) {
          toast.success(`نامه با موفقیت از طریق ربات ${selectedBotPlatform === 'bale' ? 'بله' : selectedBotPlatform === 'rubika' ? 'روبیکا' : 'تلگرام'} برای ${contact} ارسال شد.`);
        } else {
          toast.error(res.data?.error || res.data?.details || 'خطا در ارسال پیام');
        }
      } catch (err: any) {
        toast.error(`خطا: ${err.message}`);
      } finally {
        setIsSendingViaBot(false);
      }
    });
  };

  // Print Letter
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200" dir="rtl">
      
      {/* Top Banner & KPI Stats */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-5 sm:p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute left-0 bottom-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="w-13 h-13 rounded-2xl bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-indigo-300 shadow-inner shrink-0">
              <Mail size={28} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold">سامانه مکاتبات، دبیرخانه و نامه‌نگاری هوشمند</h1>
                <span className="bg-indigo-500/20 text-indigo-300 text-xs px-2.5 py-0.5 rounded-full border border-indigo-500/30 font-medium">
                  سربرگ رسمی و هوش مصنوعی
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                صدور انواع نامه در ابعاد A4 و A5 با سربرگ و لوگو، اسکن و استخراج هوشمند متن با هوش مصنوعی و ارسال با ربات‌ها
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto justify-end">
            <button
              type="button"
              onClick={() => {
                setEditingLetterId(null);
                setLetterForm({
                  letterNumber: `۱۴۰۴/${Math.floor(100 + Math.random() * 900)}/م`,
                  letterDate: moment().format('jYYYY/jMM/jDD'),
                  subject: '',
                  category: 'outgoing',
                  letterType: 'official',
                  sender: agencyName,
                  recipient: '',
                  recipientPhone: '',
                  content: '',
                  paperSize: 'A4',
                  hasLetterhead: true,
                  hasStamp: true,
                  hasSignature: true,
                  signatureName: settings?.accountHolderName || 'مدیریت مشاور املاک',
                  tags: ['مکاتبه رسمی'],
                  status: 'signed'
                });
                setActiveTab('new_letter');
              }}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/20 flex items-center gap-2 transition-all"
            >
              <Plus size={16} />
              <span>صدور نامه جدید</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('scan_ai')}
              className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-600/20 flex items-center gap-2 transition-all"
            >
              <Sparkles size={16} />
              <span>اسکن هوشمند با AI</span>
            </button>
          </div>
        </div>

        {/* Quick KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-800">
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
              <FileCheck size={20} />
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">کل مکاتبات ثبت شده</span>
              <strong className="text-base font-bold font-mono text-white">
                {toPersianDigits(correspondences.length)}
              </strong>
            </div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Send size={18} />
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">نامه‌های صادره رسمی</span>
              <strong className="text-base font-bold font-mono text-emerald-400">
                {toPersianDigits(outgoingCount)}
              </strong>
            </div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
              <Upload size={18} />
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">نامه‌های دریافتی / اسکن</span>
              <strong className="text-base font-bold font-mono text-amber-400">
                {toPersianDigits(incomingCount)}
              </strong>
            </div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
              <Building2 size={18} />
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">بخشنامه‌ها و دستورالعمل‌ها</span>
              <strong className="text-base font-bold font-mono text-purple-400">
                {toPersianDigits(circularCount)}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 shadow-2xs flex items-center gap-1 overflow-x-auto text-xs font-medium">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'all' ? 'bg-indigo-600 text-white font-bold shadow-xs' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Mail size={15} />
          <span>همه نامه‌ها و بایگانی ({toPersianDigits(correspondences.length)})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('outgoing')}
          className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'outgoing' ? 'bg-indigo-600 text-white font-bold shadow-xs' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Send size={15} />
          <span>نامه‌های صادره ({toPersianDigits(outgoingCount)})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('incoming')}
          className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'incoming' ? 'bg-indigo-600 text-white font-bold shadow-xs' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Upload size={15} />
          <span>نامه‌های دریافتی ({toPersianDigits(incomingCount)})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('circular')}
          className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'circular' ? 'bg-indigo-600 text-white font-bold shadow-xs' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Building2 size={15} />
          <span>بخشنامه‌ها ({toPersianDigits(circularCount)})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('new_letter')}
          className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'new_letter' ? 'bg-indigo-600 text-white font-bold shadow-xs' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Edit3 size={15} />
          <span>صدور و ویرایش نامه</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('scan_ai')}
          className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 ${
            activeTab === 'scan_ai' ? 'bg-purple-600 text-white font-bold shadow-xs' : 'text-purple-700 hover:bg-purple-50'
          }`}
        >
          <Sparkles size={15} />
          <span>اسکن هوش مصنوعی (OCR)</span>
        </button>
      </div>

      {/* VIEW: SCAN & AI ASSISTANT */}
      {activeTab === 'scan_ai' && (
        <div className="bg-white rounded-3xl border border-purple-200 p-5 sm:p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-purple-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center">
                <Sparkles size={22} />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">اسکن، استخراج هوشمند متن و پاسخ‌گویی با هوش مصنوعی</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  تصویر نامه دریافتی را آپلود کنید؛ سیستم با هوش مصنوعی متن را استخراج، برچسب‌گذاری و پیش‌نویس پاسخ آماده می‌کند.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Upload Box */}
            <div className="space-y-4">
              <label className="block text-xs font-bold text-slate-700">
                تصویر نامه وارده / سند اسکن شده:
              </label>

              <div className="border-2 border-dashed border-purple-300 hover:border-purple-500 rounded-3xl p-6 text-center bg-purple-50/30 transition-all flex flex-col items-center justify-center min-h-[220px]">
                {sanitizeUrl(scannedImage) ? (
                  <div className="relative group w-full flex flex-col items-center">
                    <img 
                      src={sanitizeUrl(scannedImage)!} 
                      alt="اسکن نامه" 
                      className="max-h-60 rounded-xl object-contain border border-purple-200 shadow-sm" 
                    />
                    <div className="mt-3 flex items-center gap-2">
                      <label className="cursor-pointer px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-medium transition-colors">
                        تغییر تصویر
                        <input type="file" accept="image/*,.pdf" onChange={handleImageUpload} className="hidden" />
                      </label>
                      <button
                        type="button"
                        onClick={() => { setScannedImage(null); setAiResult(null); }}
                        className="px-3 py-1.5 bg-rose-50 text-rose-600 rounded-xl text-xs font-medium hover:bg-rose-100"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="cursor-pointer flex flex-col items-center justify-center w-full">
                    <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-600 flex items-center justify-center mb-2 shadow-xs">
                      <Upload size={24} />
                    </div>
                    <span className="text-xs font-bold text-slate-800">کلیک جهت انتخاب تصویر نامه یا اسکن سند</span>
                    <span className="text-[11px] text-slate-500 mt-1">فرمت‌های PNG، JPG، JPEG یا اسناد اسکنر</span>
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                )}
              </div>

              <button
                type="button"
                disabled={!scannedImage || isAiLoading || isLocked('ai-ocr')}
                onClick={handleRunAiAnalysis}
                className={`w-full py-3 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all ${
                  !scannedImage || isAiLoading || isLocked('ai-ocr')
                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    : 'bg-purple-600 hover:bg-purple-700 text-white shadow-purple-600/25'
                }`}
              >
                {isAiLoading ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    <span>در حال پردازش هوشمند تصویر با هوش مصنوعی...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    <span>استخراج هوشمند متن، برچسب‌گذاری و پیشنهاد پاسخ</span>
                  </>
                )}
              </button>
            </div>

            {/* AI Results Preview */}
            <div className="bg-slate-50 border border-slate-200 rounded-3xl p-5 space-y-4">
              <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-purple-600" />
                <span>نتیجه استخراج و تحلیل هوش مصنوعی:</span>
              </h3>

              {aiResult ? (
                <div className="space-y-3.5 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[11px]">موضوع تشخیص داده شده:</span>
                    <strong className="text-slate-900 text-sm block mt-0.5">{aiResult.subject}</strong>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-slate-700">
                    <div>
                      <span className="text-slate-500 text-[11px] block">فرستنده:</span>
                      <span className="font-semibold">{aiResult.sender}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px] block">تاریخ نامه:</span>
                      <span className="font-semibold font-mono">{toPersianDigits(aiResult.letterDate)}</span>
                    </div>
                  </div>

                  <div>
                    <span className="text-slate-500 text-[11px] block mb-1">برچسب‌های هوشمند پیشنهادی:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {aiResult.tags.map((t, idx) => (
                        <span key={idx} className="bg-purple-100 text-purple-800 text-[11px] px-2.5 py-0.5 rounded-full font-medium border border-purple-200">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="text-slate-500 text-[11px] block mb-1">متن استخراج شده از سند:</span>
                    <div className="bg-white p-3 rounded-xl border border-slate-200 max-h-36 overflow-y-auto font-mono text-[11px] leading-relaxed whitespace-pre-line text-slate-800">
                      {aiResult.extractedText}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-purple-900 font-extrabold text-[12px] flex items-center gap-1.5">
                        <Sparkles size={15} className="text-purple-600" />
                        <span>۳ پیشنهاد پاسخ هوشمند هوش مصنوعی:</span>
                      </span>
                      <span className="text-[10px] text-purple-600 font-bold bg-purple-100 px-2 py-0.5 rounded-full">
                        لحن دلخواه را انتخاب کنید
                      </span>
                    </div>

                    {/* 3 Tone Selectors */}
                    <div className="grid grid-cols-3 gap-1.5 bg-slate-200/70 p-1 rounded-xl text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setSelectedDraftTone('formal')}
                        className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 transition-all ${
                          selectedDraftTone === 'formal'
                            ? 'bg-purple-700 text-white shadow-xs'
                            : 'text-slate-700 hover:text-slate-900'
                        }`}
                      >
                        <span>🏢 پاسخ رسمی و حقوقی</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDraftTone('friendly')}
                        className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 transition-all ${
                          selectedDraftTone === 'friendly'
                            ? 'bg-purple-700 text-white shadow-xs'
                            : 'text-slate-700 hover:text-slate-900'
                        }`}
                      >
                        <span>🤝 پاسخ دوستانه</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDraftTone('short')}
                        className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 transition-all ${
                          selectedDraftTone === 'short'
                            ? 'bg-purple-700 text-white shadow-xs'
                            : 'text-slate-700 hover:text-slate-900'
                        }`}
                      >
                        <span>⚡ پاسخ کوتاه پیامکی</span>
                      </button>
                    </div>

                    {/* Display Chosen Draft Text */}
                    <div className="bg-purple-50/70 p-3.5 rounded-2xl border border-purple-200 text-xs leading-relaxed whitespace-pre-line text-slate-800 shadow-inner relative group">
                      {(aiResult.draftResponses && aiResult.draftResponses[selectedDraftTone]) || aiResult.suggestedDraftResponse}
                      
                      <button
                        type="button"
                        onClick={() => {
                          const txt = (aiResult.draftResponses && aiResult.draftResponses[selectedDraftTone]) || aiResult.suggestedDraftResponse;
                          navigator.clipboard.writeText(txt);
                          toast.success('متن پیش‌نویس پاسخ در کلیپ‌بورد کپی شد.');
                        }}
                        className="absolute left-2.5 top-2.5 px-2 py-1 bg-white/90 border border-purple-200 text-purple-700 hover:bg-purple-100 rounded-lg text-[10px] font-bold flex items-center gap-1 shadow-2xs"
                      >
                        <Copy size={12} />
                        <span>کپی متن</span>
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isLocked('save-scanned')}
                      onClick={handleSaveScannedLetter}
                      className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-xs disabled:opacity-50"
                    >
                      {isLocked('save-scanned') ? 'در حال ذخیره...' : 'ذخیره نامه وارده در بایگانی'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUseAiDraftAsNewLetter(selectedDraftTone)}
                      className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs shadow-xs flex items-center justify-center gap-1.5"
                    >
                      <Sparkles size={14} />
                      <span>صدور پاسخ با این پیش‌نویس</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs text-center p-6">
                  <ImageIcon size={36} className="text-slate-300 mb-2" />
                  <span>هنوز نامه‌ای پردازش نشده است. تصویر نامه را آپلود کرده و دکمه استخراج را بزنید.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW: NEW / EDIT LETTER BUILDER & PREVIEW */}
      {activeTab === 'new_letter' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left Form: Parameters & Template Chooser */}
          <div className="lg:col-span-6 space-y-4">
            
            {/* Quick Templates Selector */}
            <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
              <label className="text-xs font-bold text-slate-800 block">
                انتخاب قالب‌های استاندارد نامه‌نگاری املاک:
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {LETTER_TEMPLATES.map(tmpl => (
                  <button
                    key={tmpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tmpl.id)}
                    className={`p-2 rounded-xl border text-right text-xs font-medium transition-all ${
                      letterForm.letterType === tmpl.id
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-900 font-bold'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    {tmpl.title}
                  </button>
                ))}
              </div>
            </div>

            {/* Letter Metadata Form */}
            <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-4 text-xs">
              <h3 className="font-bold text-slate-900 text-sm border-b border-slate-100 pb-2">
                مشخصات و مشخصات گیرنده نامه
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">نوع نامه / دسته‌بندی:</label>
                  <select
                    value={letterForm.category || 'outgoing'}
                    onChange={e => setLetterForm(p => ({ ...p, category: e.target.value as LetterCategory }))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    <option value="outgoing">نامه صادره رسمی (مشاور املاک به اشخاص)</option>
                    <option value="incoming">نامه وارده (دریافتی از مشتری/مراجع)</option>
                    <option value="circular">بخشنامه و دستورالعمل داخلی</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 mb-1">قطع کاغذ:</label>
                  <select
                    value={letterForm.paperSize || 'A4'}
                    onChange={e => setLetterForm(p => ({ ...p, paperSize: e.target.value as LetterPaperSize }))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  >
                    <option value="A4">کاغذ استاندارد A4</option>
                    <option value="A5">کاغذ نیم‌برگ A5</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">شماره اندیکاتور / شماره نامه:</label>
                  <input
                    type="text"
                    value={letterForm.letterNumber || ''}
                    onChange={e => setLetterForm(p => ({ ...p, letterNumber: e.target.value }))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 mb-1">تاریخ صدور شمسی:</label>
                  <input
                    type="text"
                    value={letterForm.letterDate || ''}
                    onChange={e => setLetterForm(p => ({ ...p, letterDate: e.target.value }))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-bold">موضوع نامه (عنوان رسمی):</label>
                <input
                  type="text"
                  placeholder="مثال: گواهی عدم حضور در دفترخانه جهت اجرای تعهدات مبایعه‌نامه"
                  value={letterForm.subject || ''}
                  onChange={e => setLetterForm(p => ({ ...p, subject: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">فرستنده:</label>
                  <input
                    type="text"
                    value={letterForm.sender || agencyName}
                    onChange={e => setLetterForm(p => ({ ...p, sender: e.target.value }))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 mb-1">گیرنده (مخاطب نامه):</label>
                  <input
                    type="text"
                    placeholder="مثال: جناب آقای مریدی (مستأجر) یا اتحادیه املاک"
                    value={letterForm.recipient || ''}
                    onChange={e => setLetterForm(p => ({ ...p, recipient: e.target.value }))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">شماره تماس / شناسه چت گیرنده:</label>
                  <input
                    type="text"
                    placeholder="0912... یا Chat ID جهت ارسال از بات"
                    value={letterForm.recipientPhone || ''}
                    onChange={e => setLetterForm(p => ({ ...p, recipientPhone: e.target.value }))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 mb-1">پیوست:</label>
                  <input
                    type="text"
                    placeholder="دارد (تصویر چک/سند) یا ندارد"
                    value={letterForm.attachmentsSummary || ''}
                    onChange={e => setLetterForm(p => ({ ...p, attachmentsSummary: e.target.value }))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-bold">متن کامل نامه:</label>
                <textarea
                  rows={9}
                  value={letterForm.content || ''}
                  onChange={e => setLetterForm(p => ({ ...p, content: e.target.value }))}
                  className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl leading-relaxed font-sans text-xs focus:ring-2 focus:ring-indigo-500/30"
                  placeholder="متن نامه اداری خود را اینجا بنویسید..."
                />
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2 cursor-pointer bg-slate-50 p-2 rounded-xl border border-slate-200">
                  <input
                    type="checkbox"
                    checked={letterForm.hasLetterhead !== false}
                    onChange={e => setLetterForm(p => ({ ...p, hasLetterhead: e.target.checked }))}
                    className="rounded text-indigo-600"
                  />
                  <span>سربرگ رسمی</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer bg-slate-50 p-2 rounded-xl border border-slate-200">
                  <input
                    type="checkbox"
                    checked={letterForm.hasStamp !== false}
                    onChange={e => setLetterForm(p => ({ ...p, hasStamp: e.target.checked }))}
                    className="rounded text-indigo-600"
                  />
                  <span>مهر املاک</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer bg-slate-50 p-2 rounded-xl border border-slate-200">
                  <input
                    type="checkbox"
                    checked={letterForm.hasSignature !== false}
                    onChange={e => setLetterForm(p => ({ ...p, hasSignature: e.target.checked }))}
                    className="rounded text-indigo-600"
                  />
                  <span>امضای دیجیتال</span>
                </label>
              </div>

              {/* Tags */}
              <div>
                <label className="block text-slate-600 mb-1">برچسب‌های نامه جهت جستجو و دسته‌بندی:</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="برچسب جدید (اینتر بزنید)..."
                    value={tagInput}
                    onChange={e => setTagInput(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
                    className="flex-1 p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="px-3 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold"
                  >
                    افزودن
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {letterForm.tags?.map((t, idx) => (
                    <span key={idx} className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-lg border border-indigo-200 text-[11px] flex items-center gap-1">
                      #{t}
                      <button type="button" onClick={() => handleRemoveTag(t)} className="text-indigo-400 hover:text-indigo-600">×</button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Bot & Dispatch Actions */}
              <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-3.5 space-y-2">
                <span className="font-bold text-indigo-900 block flex items-center gap-1.5">
                  <Bot size={15} />
                  <span>ارسال مستقیم نامه از طریق بات‌ها و پیام‌رسان‌ها:</span>
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={selectedBotPlatform}
                    onChange={e => setSelectedBotPlatform(e.target.value as any)}
                    className="p-1.5 bg-white border border-indigo-200 rounded-xl text-xs font-bold"
                  >
                    <option value="telegram">ربات تلگرام</option>
                    <option value="bale">ربات بله</option>
                    <option value="rubika">ربات روبیکا</option>
                  </select>

                  <button
                    type="button"
                    disabled={isSendingViaBot || isLocked('send-bot')}
                    onClick={handleSendViaBot}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs disabled:opacity-50"
                  >
                    <Send size={13} />
                    <span>{isSendingViaBot || isLocked('send-bot') ? 'در حال ارسال...' : 'ارسال فوری به مخاطب'}</span>
                  </button>
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl text-xs"
                >
                  انصراف
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs"
                  >
                    <Printer size={15} />
                    <span>چاپ نامه</span>
                  </button>
                  <button
                    type="button"
                    disabled={isLocked('save-letter')}
                    onClick={handleSaveLetter}
                    className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 disabled:opacity-50"
                  >
                    {isLocked('save-letter') ? 'در حال ثبت...' : (editingLetterId ? 'ذخیره تغییرات' : 'ثبت در دبیرخانه')}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Live Official Letterhead Preview */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <FileCheck size={16} className="text-indigo-600" />
                <span>پیش‌نمایش زنده سربرگ رسمی نامه ({letterForm.paperSize || 'A4'})</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isLocked('export-pdf')}
                  onClick={() => runWithLock('export-pdf', () => exportElementToPdf(printAreaRef.current, {
                    fileName: `نامه_${(letterForm.letterNumber || 'اداری').replace(/[\/\\?%*:|"<>]/g, '-')}.pdf`,
                    paperSize: letterForm.paperSize === 'A5' ? 'a5' : 'a4'
                  }))}
                  className="px-3 py-1 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-800 rounded-xl text-xs font-bold flex items-center gap-1 shadow-2xs cursor-pointer disabled:opacity-50"
                  title="دانلود و ذخیره مستقیم فایل PDF نامه در سیستم بدون نیاز به پرینتر"
                >
                  <Download size={14} className="text-indigo-600" />
                  <span>{isLocked('export-pdf') ? 'در حال تولید...' : 'خروجی PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-3 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-medium flex items-center gap-1 shadow-2xs cursor-pointer"
                >
                  <Printer size={14} />
                  <span>چاپ استاندارد</span>
                </button>
              </div>
            </div>

            {/* Printable Paper Canvas */}
            <div 
              ref={printAreaRef}
              className={`bg-white rounded-2xl border border-slate-300 shadow-xl p-8 sm:p-10 font-sans text-slate-900 relative transition-all min-h-[650px] flex flex-col justify-between ${
                letterForm.paperSize === 'A5' ? 'max-w-md mx-auto text-xs' : 'text-sm'
              }`}
            >
              {/* Top Letterhead */}
              {letterForm.hasLetterhead && (
                <div className="border-b-2 border-slate-900 pb-4 mb-6">
                  <div className="flex items-start justify-between">
                    {/* Logo & Agency Name */}
                    <div className="flex items-center gap-3">
                      {sanitizeUrl(settings?.logoBase64) ? (
                        <img 
                          src={sanitizeUrl(settings?.logoBase64)!} 
                          alt="لوگو" 
                          className="w-14 h-14 object-contain rounded-xl" 
                        />
                      ) : (
                        <div className="w-14 h-14 bg-slate-900 text-white rounded-2xl flex items-center justify-center font-bold text-xl shadow-xs">
                          {agencyName.charAt(0)}
                        </div>
                      )}
                      <div>
                        <h2 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                          {agencyName}
                        </h2>
                        {settings?.slogan && (
                          <p className="text-[11px] text-slate-500 mt-0.5">{settings.slogan}</p>
                        )}
                        <span className="text-[10px] text-slate-400 font-mono block">
                          شناسه صنفی: {settings?.economicCode || '---'}
                        </span>
                      </div>
                    </div>

                    {/* Letter Metadata Block */}
                    <div className="text-[11px] text-slate-700 text-left font-mono space-y-1 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      <div>شماره نامه: <strong className="text-slate-900">{letterForm.letterNumber || '---'}</strong></div>
                      <div>تاریخ: <strong className="text-slate-900">{toPersianDigits(letterForm.letterDate || '')}</strong></div>
                      <div>پیوست: <strong>{letterForm.attachmentsSummary || 'ندارد'}</strong></div>
                    </div>
                  </div>

                  {/* Holy Header */}
                  <div className="text-center font-bold text-slate-600 text-xs mt-2">
                    بسمه تعالی
                  </div>
                </div>
              )}

              {/* Letter Recipient & Subject */}
              <div className="space-y-4 mb-6">
                <div className="font-bold text-slate-900 text-sm">
                  به: <span className="underline decoration-slate-300 underline-offset-4">{letterForm.recipient || 'مخاطب محترم'}</span>
                </div>

                <div className="font-bold text-slate-900 text-sm bg-slate-50 p-2.5 rounded-xl border border-slate-200 inline-block">
                  موضوع: <span>{letterForm.subject || 'بدون موضوع'}</span>
                </div>
              </div>

              {/* Main Content Body */}
              <div className="flex-1 leading-loose text-justify text-slate-800 whitespace-pre-line text-xs sm:text-sm pl-2 pr-2">
                {letterForm.content || 'متن نامه در این قسمت قرار می‌گیرد...'}
              </div>

              {/* Signature & Stamp Area */}
              <div className="mt-8 pt-4 border-t border-slate-100 flex items-end justify-between">
                <div className="text-[10px] text-slate-400 space-y-0.5">
                  {letterForm.copyTo && <div>رونوشت: {letterForm.copyTo}</div>}
                  <div>سامانه ثبت و صدور مکاتبات مشاورین املاک</div>
                </div>

                <div className="flex flex-col items-center justify-center relative min-w-[140px] text-center">
                  <span className="font-bold text-xs text-slate-900 block mb-1">
                    {letterForm.signatureName || 'مدیریت مشاور املاک'}
                  </span>

                  <div className="relative w-28 h-20 flex items-center justify-center">
                    {/* Stamp */}
                    {letterForm.hasStamp && sanitizeUrl(settings?.stampBase64) && (
                      <img 
                        src={sanitizeUrl(settings?.stampBase64)!} 
                        alt="مهر" 
                        className="absolute w-24 h-24 object-contain opacity-85 rotate-[-8deg] pointer-events-none" 
                      />
                    )}

                    {/* Signature */}
                    {letterForm.hasSignature && (
                      <div className="text-indigo-900 font-serif italic text-sm border-b border-indigo-300 pb-1 z-10">
                        امضا و تأیید رسمی
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Letterhead Footer */}
              {letterForm.hasLetterhead && (
                <div className="mt-6 pt-3 border-t border-slate-300 text-[10px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                  <span>نشانی: {settings?.address || 'دفتر مشاور املاک'}</span>
                  <span>تلفن: {settings?.phone1 || '---'} {settings?.phone2 ? ` - ${settings.phone2}` : ''}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW: ALL / OUTGOING / INCOMING / CIRCULAR ARCHIVES */}
      {(activeTab === 'all' || activeTab === 'outgoing' || activeTab === 'incoming' || activeTab === 'circular') && (
        <div className="space-y-4">
          
          {/* Advanced Search & Filtering Bar */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
            <div className="relative w-full md:w-80">
              <Search size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="جستجوی پیشرفته در شماره، موضوع، فرستنده، گیرنده یا متن نامه..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pr-10 pl-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto justify-end">
              <select
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value as any)}
                className="p-2 bg-slate-50 border border-slate-300 rounded-xl font-medium"
              >
                <option value="all">همه دسته‌ها (صادره، وارده، بخشنامه)</option>
                <option value="outgoing">نامه‌های صادره</option>
                <option value="incoming">نامه‌های دریافتی</option>
                <option value="circular">بخشنامه‌ها</option>
              </select>

              {allUniqueTags.length > 0 && (
                <select
                  value={tagFilter}
                  onChange={e => setTagFilter(e.target.value)}
                  className="p-2 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                >
                  <option value="all">همه برچسب‌ها</option>
                  {allUniqueTags.map(t => (
                    <option key={t} value={t}>#{t}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Letters Grid / Cards */}
          {filteredLetters.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400 text-xs flex flex-col items-center justify-center gap-3 shadow-2xs">
              <Mail size={40} className="text-slate-300" />
              <span className="font-bold text-sm text-slate-700">هیچ نامه‌ای با این مشخصات یافت نشد.</span>
              <p className="max-w-md text-slate-500">
                می‌توانید با زدن دکمه «صدور نامه جدید» یا «اسکن هوشمند با AI»، نامه‌ها و بخشنامه‌های رسمی را در دبیرخانه ذخیره کنید.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredLetters.map(letter => (
                <div 
                  key={letter.id}
                  className="bg-white rounded-3xl border border-slate-200 hover:border-indigo-400 p-5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    {/* Badge header */}
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold border ${
                        letter.category === 'outgoing' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        letter.category === 'incoming' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                        'bg-purple-50 text-purple-700 border-purple-200'
                      }`}>
                        {letter.category === 'outgoing' ? 'نامه صادره رسمی' :
                         letter.category === 'incoming' ? 'نامه وارده / اسکن‌شده' : 'بخشنامه و دستورالعمل'}
                      </span>

                      <span className="text-[11px] font-mono text-slate-500">
                        {toPersianDigits(letter.letterDate)}
                      </span>
                    </div>

                    {/* Subject & Number */}
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 line-clamp-2 leading-snug">
                        {letter.subject}
                      </h3>
                      <span className="text-[11px] text-slate-400 font-mono block mt-1">
                        شماره: {toPersianDigits(letter.letterNumber)}
                      </span>
                    </div>

                    {/* Sender & Recipient info */}
                    <div className="text-xs text-slate-600 space-y-0.5 pt-1 border-t border-slate-100">
                      <div className="truncate">از: <strong className="text-slate-800">{letter.sender}</strong></div>
                      <div className="truncate">به: <strong className="text-slate-800">{letter.recipient}</strong></div>
                    </div>

                    {/* Content snippet */}
                    <p className="text-xs text-slate-500 line-clamp-3 leading-relaxed bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                      {letter.content}
                    </p>

                    {/* Tags */}
                    {letter.tags && letter.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {letter.tags.slice(0, 3).map((t, idx) => (
                          <span key={idx} className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.2 rounded-md font-medium">
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleEditLetter(letter)}
                      className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Edit3 size={13} />
                      <span>مشاهده / ویرایش</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          handleEditLetter(letter);
                          setTimeout(() => window.print(), 300);
                        }}
                        className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
                        title="چاپ نامه"
                      >
                        <Printer size={15} />
                      </button>

                      <button
                        type="button"
                        disabled={isLocked(`delete-letter-${letter.id}`)}
                        onClick={() => handleDeleteLetter(letter.id)}
                        className="p-1.5 text-rose-500 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-colors disabled:opacity-50"
                        title="حذف نامه"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
