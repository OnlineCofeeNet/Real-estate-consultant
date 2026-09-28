import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { 
  Upload, 
  Download, 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  Trash2, 
  Building2, 
  ArrowRight,
  Database,
  Info,
  HelpCircle,
  Sparkles
} from 'lucide-react';
import toast from 'react-hot-toast';
import { db } from '../db/db';
import type { Property, PropertyType, TransactionType } from '../types';
import { toEnglishDigits, toPersianDigits, formatCurrency } from '../utils/format';

interface ExcelPropertyImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

interface ParsedPropertyRow {
  id?: number;
  rowNumber: number;
  code: string;
  title: string;
  propertyType: PropertyType;
  propertyTypeLabel: string;
  transactionType: TransactionType;
  transactionTypeLabel: string;
  price?: number;
  deposit?: number;
  rent?: number;
  area?: number;
  bedrooms?: number;
  floor?: number;
  totalFloors?: number;
  yearBuilt?: number;
  parkingSpaces?: number;
  neighborhood?: string;
  address?: string;
  ownerName?: string;
  ownerPhone?: string;
  features: string[];
  description?: string;
  isValid: boolean;
  errors: string[];
}

export const ExcelPropertyImportModal: React.FC<ExcelPropertyImportModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedPropertyRow[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'valid' | 'invalid'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // تابع تولید و دانلود فایل نمونه اکسل با داده‌های فارسی استاندارد
  const handleDownloadTemplate = () => {
    try {
      const templateData = [
        {
          'کد ملک': 'P-1404-101',
          'عنوان ملک': 'آپارتمان تک‌واحدی نیاوران با نورگیر عالی',
          'نوع ملک': 'آپارتمان',
          'نوع معامله': 'فروش',
          'قیمت فروش (تومان)': 18500000000,
          'ودیعه / رهن (تومان)': 0,
          'اجاره ماهانه (تومان)': 0,
          'متراژ': 150,
          'تعداد خواب': 3,
          'طبقه': 4,
          'کل طبقات': 5,
          'سال ساخت': 1401,
          'پارکینگ': 2,
          'آسانسور': 'بله',
          'انباری': 'بله',
          'بالکن': 'بله',
          'محله / محدوده': 'نیاوران',
          'آدرس کامل': 'نیاوران، خیابان باهنر، کوچه مریم، پلاک ۱۴',
          'نام مالک': 'مهندس رادمنش',
          'تلفن مالک': '09121112233',
          'امکانات دیگر': 'مستر روم، لابی شیک، روف گاردن',
          'توضیحات': 'تک‌واحدی، متریال درجه یک، سند تک‌برگ شخصی و آماده انتقال'
        },
        {
          'کد ملک': 'P-1404-102',
          'عنوان ملک': 'آپارتمان دوخوابه سعادت‌آباد شیک و تمیز',
          'نوع ملک': 'آپارتمان',
          'نوع معامله': 'رهن و اجاره',
          'قیمت فروش (تومان)': 0,
          'ودیعه / رهن (تومان)': 800000000,
          'اجاره ماهانه (تومان)': 25000000,
          'متراژ': 95,
          'تعداد خواب': 2,
          'طبقه': 2,
          'کل طبقات': 4,
          'سال ساخت': 1397,
          'پارکینگ': 1,
          'آسانسور': 'بله',
          'انباری': 'بله',
          'بالکن': 'خیر',
          'محله / محدوده': 'سعادت‌آباد',
          'آدرس کامل': 'سعادت‌آباد، میدان کاج، خیابان مروارید',
          'نام مالک': 'خانم کریمی',
          'تلفن مالک': '09123334455',
          'امکانات دیگر': 'پکیج، اسپلیت، کابینت های‌گلاس',
          'توضیحات': 'قابل تبدیل، تخلیه فوری، دسترسی عالی به مترو و مراکز خرید'
        },
        {
          'کد ملک': 'P-1404-103',
          'عنوان ملک': 'ویلا دوبلکس استخردار لواسان',
          'نوع ملک': 'ویلا',
          'نوع معامله': 'فروش',
          'قیمت فروش (تومان)': 35000000000,
          'ودیعه / رهن (تومان)': 0,
          'اجاره ماهانه (تومان)': 0,
          'متراژ': 450,
          'تعداد خواب': 4,
          'طبقه': 1,
          'کل طبقات': 2,
          'سال ساخت': 1400,
          'پارکینگ': 4,
          'آسانسور': 'خیر',
          'انباری': 'بله',
          'بالکن': 'بله',
          'محله / محدوده': 'لواسان',
          'آدرس کامل': 'لواسان کوچک، بلوار امام، شهرک گلستان',
          'نام مالک': 'دکتر خسروی',
          'تلفن مالک': '09127778899',
          'امکانات دیگر': 'استخر ۴ فصل، سونا، جکوزی، سرایداری مجزا',
          'توضیحات': 'ویوی ابدی ۳۶۰ درجه به دریاچه و کوهستان، انشعابات قانونی کامل'
        },
        {
          'کد ملک': 'P-1404-104',
          'عنوان ملک': 'مغازه تجاری بر اصلی ستارخان',
          'نوع ملک': 'مغازه / تجاری',
          'نوع معامله': 'رهن کامل',
          'قیمت فروش (تومان)': 0,
          'ودیعه / رهن (تومان)': 1800000000,
          'اجاره ماهانه (تومان)': 0,
          'متراژ': 50,
          'تعداد خواب': 0,
          'طبقه': 0,
          'کل طبقات': 1,
          'سال ساخت': 1395,
          'پارکینگ': 0,
          'آسانسور': 'خیر',
          'انباری': 'بله',
          'بالکن': 'خیر',
          'محله / محدوده': 'ستارخان',
          'آدرس کامل': 'خیابان ستارخان، نرسیده به بازار سنتی',
          'نام مالک': 'آقای صادقی',
          'تلفن مالک': '09124445566',
          'امکانات دیگر': 'شیشه سکوریت، کرکره برقی، اسپلیت، دوربین مداربسته',
          'توضیحات': 'دارای انشعابات کامل و جواز تجاری، پاخور فوق‌العاده'
        }
      ];

      const ws = XLSX.utils.json_to_sheet(templateData);
      
      // تنظیم عرض ستون‌ها
      ws['!cols'] = [
        { wch: 15 }, // کد ملک
        { wch: 35 }, // عنوان ملک
        { wch: 15 }, // نوع ملک
        { wch: 15 }, // نوع معامله
        { wch: 20 }, // قیمت فروش
        { wch: 20 }, // ودیعه
        { wch: 18 }, // اجاره
        { wch: 10 }, // متراژ
        { wch: 12 }, // تعداد خواب
        { wch: 8 },  // طبقه
        { wch: 10 }, // کل طبقات
        { wch: 10 }, // سال ساخت
        { wch: 10 }, // پارکینگ
        { wch: 10 }, // آسانسور
        { wch: 10 }, // انباری
        { wch: 10 }, // بالکن
        { wch: 18 }, // محله
        { wch: 35 }, // آدرس
        { wch: 20 }, // نام مالک
        { wch: 16 }, // تلفن مالک
        { wch: 30 }, // امکانات
        { wch: 40 }, // توضیحات
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "الگوی املاک");
      XLSX.writeFile(wb, "الگوی_ورود_املاک_اکسل.xlsx");
      toast.success('فایل الگوی نمونه اکسل با موفقیت دانلود شد');
    } catch (err) {
      console.error(err);
      toast.error('خطا در دانلود فایل الگو');
    }
  };

  // تشخیص نوع ملک از متن کاربر
  const normalizePropertyType = (val: string): { type: PropertyType; label: string } => {
    if (!val) return { type: 'apartment', label: 'آپارتمان' };
    const str = val.trim().toLowerCase();
    if (str.includes('آپارتمان') || str.includes('اپارتمان') || str.includes('apartment')) {
      return { type: 'apartment', label: 'آپارتمان' };
    }
    if (str.includes('ویلا') || str.includes('خانه ویلایی') || str.includes('villa')) {
      return { type: 'villa', label: 'ویلا' };
    }
    if (str.includes('مغازه') || str.includes('تجاری') || str.includes('shop') || str.includes('commercial')) {
      return { type: 'shop', label: 'مغازه / تجاری' };
    }
    if (str.includes('زمین') || str.includes('کلنگی') || str.includes('land')) {
      return { type: 'land', label: 'زمین' };
    }
    if (str.includes('دفتر') || str.includes('اداری') || str.includes('office')) {
      return { type: 'office', label: 'دفتر کار / اداری' };
    }
    if (str.includes('انبار') || str.includes('سوله') || str.includes('کارگاه') || str.includes('warehouse')) {
      return { type: 'warehouse', label: 'انبار / سوله' };
    }
    return { type: 'other', label: val || 'سایر' };
  };

  // تشخیص نوع معامله از متن کاربر
  const normalizeTransactionType = (val: string): { type: TransactionType; label: string } => {
    if (!val) return { type: 'sale', label: 'فروش' };
    const str = val.trim().toLowerCase();
    if (str.includes('رهن و اجاره') || str.includes('اجاره و رهن') || str.includes('rent_mortgage')) {
      return { type: 'rent_mortgage', label: 'رهن و اجاره' };
    }
    if (str.includes('رهن کامل') || str.includes('رهن') || str.includes('mortgage')) {
      return { type: 'mortgage', label: 'رهن کامل' };
    }
    if (str.includes('اجاره') || str.includes('کرایه') || str.includes('rent')) {
      return { type: 'rent', label: 'اجاره' };
    }
    if (str.includes('فروش') || str.includes('خرید') || str.includes('sale')) {
      return { type: 'sale', label: 'فروش' };
    }
    if (str.includes('پیش فروش') || str.includes('پیش‌فروش') || str.includes('pre_sale')) {
      return { type: 'pre_sale', label: 'پیش‌فروش' };
    }
    return { type: 'sale', label: val || 'فروش' };
  };

  // پردازش فایل اکسل
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    setIsProcessing(true);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws, { defval: '' }) as Record<string, any>[];

        if (!data || data.length === 0) {
          toast.error('فایل انتخاب شده فاقد اطلاعات است');
          setIsProcessing(false);
          return;
        }

        const rows: ParsedPropertyRow[] = [];

        data.forEach((row, index) => {
          const errors: string[] = [];
          
          // جستجوی عنوان با کلیدهای مختلف
          const title = (
            row['عنوان ملک'] || 
            row['عنوان'] || 
            row['نام ملک'] || 
            row['title'] || 
            row['Title'] || 
            ''
          ).toString().trim();

          if (!title) {
            errors.push('عنوان ملک الزامی است');
          }

          // کد ملک
          let code = (
            row['کد ملک'] || 
            row['کد'] || 
            row['شناسه'] || 
            row['code'] || 
            row['Code'] || 
            ''
          ).toString().trim();
          
          if (!code) {
            code = `P-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
          }

          // نوع ملک
          const propTypeStr = (
            row['نوع ملک'] || 
            row['نوع'] || 
            row['دسته'] || 
            row['propertyType'] || 
            ''
          ).toString();
          const { type: propType, label: propTypeLabel } = normalizePropertyType(propTypeStr);

          // نوع معامله
          const txTypeStr = (
            row['نوع معامله'] || 
            row['معامله'] || 
            row['نوع قرارداد'] || 
            row['dealType'] || 
            row['transactionType'] || 
            ''
          ).toString();
          const { type: txType, label: txTypeLabel } = normalizeTransactionType(txTypeStr);

          // مبالغ
          const parseNumber = (val: any): number | undefined => {
            if (val === undefined || val === null || val === '') return undefined;
            const cleanStr = toEnglishDigits(val.toString()).replace(/,/g, '').replace(/\s+/g, '');
            const num = parseFloat(cleanStr);
            return isNaN(num) ? undefined : num;
          };

          const price = parseNumber(row['قیمت فروش (تومان)'] || row['قیمت فروش'] || row['قیمت'] || row['مبلغ'] || row['price']);
          const deposit = parseNumber(row['ودیعه / رهن (تومان)'] || row['ودیعه'] || row['رهن'] || row['مبلغ رهن'] || row['deposit']);
          const rent = parseNumber(row['اجاره ماهانه (تومان)'] || row['اجاره ماهانه'] || row['اجاره'] || row['rent'] || row['monthlyRent']);
          const area = parseNumber(row['متراژ'] || row['مساحت'] || row['زیربنا'] || row['area']);
          const bedrooms = parseNumber(row['تعداد خواب'] || row['تعداد اتاق'] || row['خواب'] || row['اتاق'] || row['bedrooms'] || row['rooms']);
          const floor = parseNumber(row['طبقه'] || row['floor']);
          const totalFloors = parseNumber(row['کل طبقات'] || row['تعداد طبقات'] || row['totalFloors']);
          const yearBuilt = parseNumber(row['سال ساخت'] || row['سن بنا'] || row['yearBuilt']);
          const parkingSpaces = parseNumber(row['پارکینگ'] || row['تعداد پارکینگ'] || row['parking']);

          const neighborhood = (row['محله / محدوده'] || row['محله'] || row['محدوده'] || row['منطقه'] || row['neighborhood'] || '').toString().trim();
          const address = (row['آدرس کامل'] || row['آدرس'] || row['نشانی'] || row['address'] || '').toString().trim();
          const ownerName = (row['نام مالک'] || row['مالک'] || row['صاحب ملک'] || row['ownerName'] || '').toString().trim();
          const ownerPhone = toEnglishDigits((row['تلفن مالک'] || row['تلفن'] || row['موبایل'] || row['تماس مالک'] || row['ownerPhone'] || '').toString()).trim();
          const description = (row['توضیحات'] || row['شرح'] || row['یادداشت'] || row['description'] || '').toString().trim();

          // امکانات
          const featuresList: string[] = [];
          const checkBool = (val: any) => {
            if (!val) return false;
            const str = val.toString().trim().toLowerCase();
            return str === 'بله' || str === 'دارد' || str === 'yes' || str === 'true' || str === '1';
          };

          if (checkBool(row['آسانسور'])) featuresList.push('آسانسور');
          if (checkBool(row['انباری'])) featuresList.push('انباری');
          if (checkBool(row['بالکن'])) featuresList.push('بالکن');
          if (parkingSpaces && parkingSpaces > 0) featuresList.push('پارکینگ');

          const otherFeatures = (row['امکانات دیگر'] || row['امکانات'] || row['features'] || '').toString();
          if (otherFeatures) {
            const split = otherFeatures.split(/[,،؛-]/).map((s: string) => s.trim()).filter(Boolean);
            split.forEach((f: string) => {
              if (!featuresList.includes(f)) featuresList.push(f);
            });
          }

          rows.push({
            rowNumber: index + 2, // با احتساب سطر عنوان
            code,
            title,
            propertyType: propType,
            propertyTypeLabel: propTypeLabel,
            transactionType: txType,
            transactionTypeLabel: txTypeLabel,
            price,
            deposit,
            rent,
            area,
            bedrooms,
            floor,
            totalFloors,
            yearBuilt,
            parkingSpaces: parkingSpaces || 0,
            neighborhood,
            address,
            ownerName,
            ownerPhone,
            features: featuresList,
            description,
            isValid: errors.length === 0,
            errors
          });
        });

        setParsedRows(rows);
        toast.success(`${toPersianDigits(rows.length)} ردیف ملک با موفقیت از اکسل خوانده شد`);
      } catch (err: any) {
        console.error(err);
        toast.error('خطا در پردازش فایل اکسل: ' + (err.message || 'فرمت فایل معتبر نیست'));
      } finally {
        setIsProcessing(false);
      }
    };

    reader.onerror = () => {
      toast.error('خطا در خواندن فایل اکسل');
      setIsProcessing(false);
    };

    reader.readAsBinaryString(uploadedFile);
  };

  // حذف یک سطر از پیش‌نمایش
  const handleRemoveRow = (rowNumber: number) => {
    setParsedRows(prev => prev.filter(r => r.rowNumber !== rowNumber));
  };

  // ذخیره دسته‌جمعی املاک در دیتابیس Dexie
  const handleSaveToDatabase = async () => {
    const validRows = parsedRows.filter(r => r.isValid);
    if (validRows.length === 0) {
      toast.error('هیچ سطر معتبری برای ذخیره در پایگاه داده وجود ندارد');
      return;
    }

    setIsSaving(true);
    const toastId = toast.loading(`در حال ذخیره ${toPersianDigits(validRows.length)} ملک در سیستم...`);

    try {
      let savedCount = 0;
      const now = Date.now();

      for (const row of validRows) {
        const newProperty: Property = {
          code: row.code,
          title: row.title,
          propertyType: row.propertyType,
          transactionType: row.transactionType,
          status: 'available',
          price: row.price,
          deposit: row.deposit,
          rent: row.rent,
          monthlyRent: row.rent,
          area: row.area,
          bedrooms: row.bedrooms,
          rooms: row.bedrooms,
          floor: row.floor,
          totalFloors: row.totalFloors,
          yearBuilt: row.yearBuilt,
          parkingSpaces: row.parkingSpaces,
          neighborhood: row.neighborhood,
          address: row.address,
          ownerName: row.ownerName,
          ownerPhone: row.ownerPhone,
          features: row.features,
          description: row.description,
          createdAt: now,
          updatedAt: now,
          agencyId: 'default_agency'
        };

        await db.properties.add(newProperty);
        savedCount++;
      }

      toast.dismiss(toastId);
      toast.success(`${toPersianDigits(savedCount)} واحد ملکی با موفقیت در پایگاه داده ذخیره شد.`);
      
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.error(err);
      toast.dismiss(toastId);
      toast.error('خطا در ذخیره‌سازی املاک: ' + (err.message || 'خطای ناشناخته'));
    } finally {
      setIsSaving(false);
    }
  };

  const validCount = parsedRows.filter(r => r.isValid).length;
  const invalidCount = parsedRows.filter(r => !r.isValid).length;

  const filteredDisplayRows = parsedRows.filter(row => {
    if (filterMode === 'valid') return row.isValid;
    if (filterMode === 'invalid') return !row.isValid;
    return true;
  });

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-sky-600 to-blue-700 text-white flex items-center justify-between shadow-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <FileSpreadsheet size={22} className="text-white" />
            </div>
            <div>
              <h3 className="font-bold text-lg flex items-center gap-2">
                ورود املاک از طریق اکسل
                <span className="text-[11px] bg-sky-500/40 text-sky-100 px-2 py-0.5 rounded-full border border-sky-300/30">
                  ظرفیت نامحدود (∞)
                </span>
              </h3>
              <p className="text-xs text-sky-100/90 mt-0.5">
                ورود دسته‌جمعی مشخصات واحدهای فروشی، رهن و اجاره به صورت مستقیم و بدون محدودیت
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Top Action Box: Template Download & Upload Area */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* Box 1: Download Standard Template */}
            <div className="bg-sky-50/60 border border-sky-200 rounded-2xl p-4 flex flex-col justify-between hover:bg-sky-50 transition-colors">
              <div>
                <div className="flex items-center gap-2 text-sky-800 font-bold text-sm mb-2">
                  <Download size={18} className="text-sky-600" />
                  دانلود فایل الگوی استاندارد اکسل
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  برای جلوگیری از هرگونه خطا در ورود اطلاعات، ابتدا فایل اکسل نمونه را دانلود کنید. ستون‌های فارسی این فایل آماده است و فقط کافیست اطلاعات املاک خود را در آن پر کنید.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-sky-100 flex items-center justify-between">
                <span className="text-[11px] text-sky-700 font-medium">فرمت: Excel (.xlsx) همراه با ۴ ردیف نمونه</span>
                <button
                  onClick={handleDownloadTemplate}
                  className="bg-sky-600 hover:bg-sky-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all active:scale-95"
                >
                  <Download size={14} /> دانلود الگو
                </button>
              </div>
            </div>

            {/* Box 2: Upload Excel File */}
            <div className="bg-slate-50 border-2 border-dashed border-slate-300 hover:border-sky-500 rounded-2xl p-4 flex flex-col justify-between transition-colors">
              <div>
                <div className="flex items-center gap-2 text-slate-800 font-bold text-sm mb-2">
                  <Upload size={18} className="text-sky-600" />
                  انتخاب یا رها کردن فایل اکسل
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  فایل اکسل املاک را انتخاب کنید. پس از انتخاب، پیش‌نمایش جدول اطلاعات با اعتبارسنجی خودکار نمایش داده خواهد شد.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept=".xlsx, .xls, .csv"
                  className="hidden"
                />
                <span className="text-[11px] text-slate-500 truncate max-w-[200px]">
                  {file ? file.name : 'هیچ فایلی انتخاب نشده'}
                </span>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessing}
                  className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all active:scale-95"
                >
                  <Upload size={14} /> {file ? 'تغییر فایل' : 'انتخاب فایل'}
                </button>
              </div>
            </div>

          </div>

          {/* Parsed Preview Table */}
          {parsedRows.length > 0 && (
            <div className="space-y-3">
              
              {/* Stats Bar */}
              <div className="flex items-center justify-between flex-wrap gap-2 bg-slate-100/80 p-3 rounded-2xl border border-slate-200">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className="text-slate-700">کل سطرها: {toPersianDigits(parsedRows.length)}</span>
                  <span className="text-slate-300">|</span>
                  <span className="text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 size={14} /> معتبر: {toPersianDigits(validCount)}
                  </span>
                  {invalidCount > 0 && (
                    <>
                      <span className="text-slate-300">|</span>
                      <span className="text-rose-700 flex items-center gap-1">
                        <AlertCircle size={14} /> دارای خطا: {toPersianDigits(invalidCount)}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1 text-xs">
                  <button
                    onClick={() => setFilterMode('all')}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${filterMode === 'all' ? 'bg-white shadow text-slate-900 font-bold' : 'text-slate-600 hover:bg-white/50'}`}
                  >
                    همه ({toPersianDigits(parsedRows.length)})
                  </button>
                  <button
                    onClick={() => setFilterMode('valid')}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${filterMode === 'valid' ? 'bg-emerald-600 text-white font-bold' : 'text-slate-600 hover:bg-white/50'}`}
                  >
                    معتبر ({toPersianDigits(validCount)})
                  </button>
                  {invalidCount > 0 && (
                    <button
                      onClick={() => setFilterMode('invalid')}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${filterMode === 'invalid' ? 'bg-rose-600 text-white font-bold' : 'text-slate-600 hover:bg-white/50'}`}
                    >
                      دارای خطا ({toPersianDigits(invalidCount)})
                    </button>
                  )}
                </div>
              </div>

              {/* Table Container */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-sm max-h-[350px] overflow-y-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 w-12 text-center">ردیف</th>
                      <th className="py-2.5 px-3">کد</th>
                      <th className="py-2.5 px-3">عنوان ملک</th>
                      <th className="py-2.5 px-3">نوع ملک</th>
                      <th className="py-2.5 px-3">نوع معامله</th>
                      <th className="py-2.5 px-3">قیمت / ودیعه / اجاره</th>
                      <th className="py-2.5 px-3">متراژ / خواب</th>
                      <th className="py-2.5 px-3">مالک و تماس</th>
                      <th className="py-2.5 px-3">وضعیت</th>
                      <th className="py-2.5 px-3 w-10 text-center">حذف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredDisplayRows.map((row) => (
                      <tr key={row.rowNumber} className={`hover:bg-slate-50/80 transition-colors ${!row.isValid ? 'bg-rose-50/40' : ''}`}>
                        <td className="py-2 px-3 text-center text-slate-400 font-mono">
                          {toPersianDigits(row.rowNumber)}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-600 font-medium">
                          {row.code}
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-900 max-w-[180px] truncate" title={row.title}>
                          {row.title}
                          {row.neighborhood && (
                            <span className="block text-[10px] text-slate-400 font-normal">
                              محله: {row.neighborhood}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-700">
                          <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md text-[11px] font-medium">
                            {row.propertyTypeLabel}
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            row.transactionType === 'sale' 
                              ? 'bg-blue-100 text-blue-700' 
                              : row.transactionType === 'mortgage'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}>
                            {row.transactionTypeLabel}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-700 font-mono text-[11px]">
                          {row.transactionType === 'sale' && (
                            <span className="text-blue-700 font-bold">
                              {row.price ? `${formatCurrency(row.price)} تومان` : 'توافقی'}
                            </span>
                          )}
                          {row.transactionType === 'mortgage' && (
                            <span className="text-amber-700 font-bold">
                              ودیعه: {row.deposit ? `${formatCurrency(row.deposit)} تومان` : '—'}
                            </span>
                          )}
                          {(row.transactionType === 'rent' || row.transactionType === 'rent_mortgage') && (
                            <div>
                              <div className="text-amber-700 font-medium">
                                رهن: {row.deposit ? formatCurrency(row.deposit) : '۰'}
                              </div>
                              <div className="text-emerald-700 font-bold">
                                اجاره: {row.rent ? formatCurrency(row.rent) : '۰'}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-600 font-mono text-[11px]">
                          {row.area ? `${toPersianDigits(row.area)} متر` : '—'}
                          {row.bedrooms !== undefined && (
                            <span className="block text-[10px] text-slate-400">
                              {toPersianDigits(row.bedrooms)} خوابه
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-700 text-[11px]">
                          <div>{row.ownerName || '—'}</div>
                          {row.ownerPhone && (
                            <div className="text-[10px] text-slate-400 font-mono">{row.ownerPhone}</div>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {row.isValid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-[11px]">
                              <CheckCircle2 size={14} /> معتبر
                            </span>
                          ) : (
                            <span 
                              className="inline-flex items-center gap-1 text-rose-600 font-bold text-[11px] cursor-help"
                              title={row.errors.join('، ')}
                            >
                              <AlertCircle size={14} /> {row.errors[0]}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <button
                            onClick={() => handleRemoveRow(row.rowNumber)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="حذف این سطر"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

            </div>
          )}

          {/* Guide Note */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-slate-600">
            <Info size={18} className="text-sky-600 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="font-bold text-slate-800">نکات مهم برای ثبت فایل اکسل املاک:</p>
              <ul className="list-disc list-inside space-y-0.5 text-slate-600">
                <li>هیچ محدودیتی در تعداد املاک ورودی وجود ندارد و می‌توانید صدها یا هزاران فایل ملکی را در یک مرحله وارد کنید.</li>
                <li>فیلد <strong className="text-slate-800">«عنوان ملک»</strong> اجباری است و سایر فیلدها در صورت خالی بودن اختیاری تلقی می‌شوند.</li>
                <li>قیمت‌ها، متراژها و شماره تلفن‌ها به صورت خودکار از ارقام فارسی به فرمت استاندارد تبدیل خواهند شد.</li>
              </ul>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between flex-wrap gap-3">
          <div className="text-xs text-slate-500 font-medium">
            {parsedRows.length > 0 ? (
              <span>
                آماده ذخیره: <strong className="text-emerald-600">{toPersianDigits(validCount)}</strong> ملک معتبر در پایگاه داده
              </span>
            ) : (
              <span>برای شروع، فایل اکسل را بارگذاری نمایید</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 transition-colors"
            >
              انصراف
            </button>
            <button
              onClick={handleSaveToDatabase}
              disabled={isSaving || validCount === 0}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-md transition-all active:scale-95"
            >
              <Database size={16} />
              {isSaving ? 'در حال ثبت...' : `ثبت دسته‌جمعی ${toPersianDigits(validCount)} ملک در سامانه`}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
