import React from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { 
  CreditCard, 
  FileText, 
  Building2, 
  ArrowUpRight, 
  TrendingUp, 
  Coins, 
  CheckCircle2, 
  AlertCircle,
  BarChart3
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer, 
  Cell 
} from 'recharts';
import { toPersianDigits, formatCurrency, getActiveCurrency } from '../utils/format';

export const DashboardStatusSummaryWidget: React.FC = () => {
  const currency = getActiveCurrency();

  // Cheques: Calculate total amount of received cheques (دریافتی) that are in collection or pending
  const cheques = useLiveQuery(() => db.cheques.toArray()) || [];
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];
  const properties = useLiveQuery(() => db.properties.toArray()) || [];

  // 1. مجموع مبلغ چک‌های دریافتی
  const receivedCheques = cheques.filter(c => c.type === 'receivable' || !c.type);
  const pendingReceivedCheques = receivedCheques.filter(c => c.status === 'in_collection' || c.status === 'transferred');
  const totalReceivedChequesAmount = pendingReceivedCheques.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  const totalChequesCount = pendingReceivedCheques.length;

  // 2. تعداد قراردادهای در جریان (active or completed this period)
  const activeContracts = contracts.filter(c => c.status === 'completed' || c.status === 'party1_paid' || c.status === 'renewed');
  const activeContractsCount = activeContracts.length;
  const activeContractsTotalPayable = activeContracts.reduce((sum, c) => sum + (Number(c.totalPayable) || 0), 0);

  // 3. تعداد املاک فعال (ثبت شده و در دسترس جهت فروش، رهن، اجاره)
  const activeProperties = properties; // All current available properties
  const activePropertiesCount = activeProperties.length;
  const salePropertiesCount = activeProperties.filter(p => p.dealType === 'sale' || p.dealType === 'pre_sale').length;
  const rentPropertiesCount = activeProperties.filter(p => p.dealType === 'rent' || p.dealType === 'mortgage_rent' || p.dealType === 'full_mortgage').length;

  // Chart Data: Simple comparative visual
  const chartData = [
    {
      name: 'املاک فعال',
      value: activePropertiesCount,
      label: `${toPersianDigits(activePropertiesCount)} ملک`,
      color: '#0284c7' // sky-600
    },
    {
      name: 'قراردادها',
      value: activeContractsCount,
      label: `${toPersianDigits(activeContractsCount)} قرارداد`,
      color: '#4f46e5' // indigo-600
    },
    {
      name: 'چک‌های در جریان',
      value: totalChequesCount,
      label: `${toPersianDigits(totalChequesCount)} فقره`,
      color: '#059669' // emerald-600
    }
  ];

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-5">
      {/* Widget Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white flex items-center justify-center shadow-md shadow-indigo-200">
            <TrendingUp size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-slate-800 text-base">خلاصه وضعیت شاخص‌های کلیدی مشاور املاک</h3>
              <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full font-bold border border-indigo-200">
                بروزرسانی زنده
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              گردش مالی چک‌های دریافتی، تعداد قراردادهای در جریان و ظرفیت فعال فایلینگ
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/accounting"
            className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 hover:underline"
          >
            <span>مشاهده دفتر کل حسابداری</span>
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>

      {/* 3 Metric Cards + Simple Chart Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        
        {/* Metric Cards (Span 8) */}
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          
          {/* Card 1: مجموع مبلغ چک‌های دریافتی */}
          <div className="bg-gradient-to-br from-emerald-50/70 to-teal-50/40 rounded-2xl p-4 border border-emerald-200 flex flex-col justify-between shadow-2xs hover:shadow-sm transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-900">مجموع چک‌های دریافتی</span>
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CreditCard size={17} />
              </div>
            </div>
            <div className="mt-3">
              <strong className="text-lg sm:text-xl font-extrabold text-emerald-800 font-mono block tracking-tight">
                {formatCurrency(totalReceivedChequesAmount)}
              </strong>
              <div className="flex items-center justify-between text-[11px] text-emerald-700 mt-1.5 font-medium">
                <span>تعداد در جریان وصول:</span>
                <span className="font-bold font-mono">{toPersianDigits(totalChequesCount)} فقره</span>
              </div>
            </div>
            <Link
              to="/accounting"
              className="mt-3 pt-2 border-t border-emerald-200/80 text-[11px] text-emerald-800 font-bold flex items-center justify-between hover:text-emerald-950"
            >
              <span>مدیریت چک‌ها</span>
              <ArrowUpRight size={12} />
            </Link>
          </div>

          {/* Card 2: تعداد قراردادهای در جریان */}
          <div className="bg-gradient-to-br from-indigo-50/70 to-blue-50/40 rounded-2xl p-4 border border-indigo-200 flex flex-col justify-between shadow-2xs hover:shadow-sm transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-900">قراردادهای در جریان</span>
              <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <FileText size={17} />
              </div>
            </div>
            <div className="mt-3">
              <strong className="text-lg sm:text-xl font-extrabold text-indigo-800 font-mono block tracking-tight">
                {toPersianDigits(activeContractsCount)} <span className="text-xs font-normal">قرارداد</span>
              </strong>
              <div className="flex items-center justify-between text-[11px] text-indigo-700 mt-1.5 font-medium">
                <span>گردش فاکتورها:</span>
                <span className="font-bold font-mono truncate max-w-[100px]">{formatCurrency(activeContractsTotalPayable)}</span>
              </div>
            </div>
            <Link
              to="/contracts"
              className="mt-3 pt-2 border-t border-indigo-200/80 text-[11px] text-indigo-800 font-bold flex items-center justify-between hover:text-indigo-950"
            >
              <span>مشاهده قراردادها</span>
              <ArrowUpRight size={12} />
            </Link>
          </div>

          {/* Card 3: تعداد املاک فعال */}
          <div className="bg-gradient-to-br from-sky-50/70 to-cyan-50/40 rounded-2xl p-4 border border-sky-200 flex flex-col justify-between shadow-2xs hover:shadow-sm transition-shadow">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sky-900">املاک فعال در فایلینگ</span>
              <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                <Building2 size={17} />
              </div>
            </div>
            <div className="mt-3">
              <strong className="text-lg sm:text-xl font-extrabold text-sky-800 font-mono block tracking-tight">
                {toPersianDigits(activePropertiesCount)} <span className="text-xs font-normal">ملک ثبتی</span>
              </strong>
              <div className="flex items-center justify-between text-[11px] text-sky-700 mt-1.5 font-medium">
                <span>فروش: {toPersianDigits(salePropertiesCount)}</span>
                <span>اجاره: {toPersianDigits(rentPropertiesCount)}</span>
              </div>
            </div>
            <Link
              to="/properties"
              className="mt-3 pt-2 border-t border-sky-200/80 text-[11px] text-sky-800 font-bold flex items-center justify-between hover:text-sky-950"
            >
              <span>مشاهده املاک</span>
              <ArrowUpRight size={12} />
            </Link>
          </div>

        </div>

        {/* Simple Comparative Chart (Span 4) */}
        <div className="lg:col-span-4 bg-slate-50 rounded-2xl p-4 border border-slate-200 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <BarChart3 size={15} className="text-slate-500" />
              نمودار مقایسه‌ای حجم عملیات
            </span>
            <span className="text-[10px] text-slate-400">تعداد آیتم‌ها</span>
          </div>

          <div className="h-32 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" allowDecimals={false} />
                <Tooltip 
                  formatter={(val: any) => [toPersianDigits(val), 'تعداد']}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '11px', direction: 'rtl' }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center justify-around text-[10px] text-slate-500 pt-2 border-t border-slate-200">
            {chartData.map(c => (
              <span key={c.name} className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                <span>{c.label}</span>
              </span>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
};
