import React, { useState, useMemo } from 'react';
import { 
  Calculator, 
  X, 
  Copy, 
  RotateCcw, 
  Percent, 
  Coins, 
  Building2, 
  Check, 
  FileText, 
  TrendingUp, 
  Sparkles,
  ChevronDown,
  ArrowRight
} from 'lucide-react';
import { toPersianDigits, formatCurrency, toEnglishDigits, getActiveCurrency } from '../utils/format';
import toast from 'react-hot-toast';

interface RealEstateCalculatorWidgetProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyToContract?: (values: {
    commission: number;
    tax: number;
    totalPayable: number;
    agentShare?: number;
  }) => void;
}

export const RealEstateCalculatorWidget: React.FC<RealEstateCalculatorWidgetProps> = ({
  isOpen,
  onClose,
  onApplyToContract
}) => {
  if (!isOpen) return null;

  const currency = getActiveCurrency();

  // Mode: Sale vs Rent
  const [dealType, setDealType] = useState<'sale' | 'rent'>('sale');

  // Sale Inputs
  const [salePrice, setSalePrice] = useState<string>('3000000000'); // 3 billion
  const [commissionRate, setCommissionRate] = useState<number>(0.5); // 0.5% each party (standard 1% total)
  const [vatRate, setVatRate] = useState<number>(10); // 10% standard VAT
  const [agentSharePercent, setAgentSharePercent] = useState<number>(30); // 30% for real estate agent/consultant

  // Rent Inputs
  const [depositAmount, setDepositAmount] = useState<string>('200000000'); // 200m deposit
  const [monthlyRent, setMonthlyRent] = useState<string>('15000000'); // 15m rent
  const [conversionRatePerMillion, setConversionRatePerMillion] = useState<number>(30000); // 30,000 per million
  const [rentFormula, setRentFormula] = useState<'official_union' | 'custom_percent'>('official_union');
  const [customRentCommissionRate, setCustomRentCommissionRate] = useState<number>(0.5);

  // Calculations
  const calculations = useMemo(() => {
    const rawSalePrice = Number(toEnglishDigits(salePrice).replace(/\D/g, '')) || 0;
    const rawDeposit = Number(toEnglishDigits(depositAmount).replace(/\D/g, '')) || 0;
    const rawRent = Number(toEnglishDigits(monthlyRent).replace(/\D/g, '')) || 0;

    let totalCommission = 0;
    let party1Commission = 0;
    let party2Commission = 0;
    let baseDealWorth = 0;

    if (dealType === 'sale') {
      baseDealWorth = rawSalePrice;
      // Rate is for each party
      party1Commission = Math.round((rawSalePrice * commissionRate) / 100);
      party2Commission = party1Commission;
      totalCommission = party1Commission + party2Commission;
    } else {
      // Rent Deal
      // Equivalent monthly rent from deposit = (deposit / 1,000,000) * conversionRate
      const convertedDepositToRent = Math.round((rawDeposit / 1000000) * conversionRatePerMillion);
      const totalEquivalentRent = rawRent + convertedDepositToRent;
      baseDealWorth = rawDeposit + (rawRent * 12); // rough asset flow

      if (rentFormula === 'official_union') {
        // Official Union rule: 1/4 (25%) of equivalent 1-month rent from each party
        party1Commission = Math.round(totalEquivalentRent * 0.25);
        party2Commission = party1Commission;
        totalCommission = party1Commission + party2Commission;
      } else {
        party1Commission = Math.round((rawDeposit * customRentCommissionRate) / 100) + Math.round(rawRent * 0.25);
        party2Commission = party1Commission;
        totalCommission = party1Commission + party2Commission;
      }
    }

    // VAT
    const taxAmount = Math.round((totalCommission * vatRate) / 100);
    const party1Tax = Math.round(taxAmount / 2);
    const party2Tax = taxAmount - party1Tax;

    const totalPayableWithTax = totalCommission + taxAmount;
    const party1Total = party1Commission + party1Tax;
    const party2Total = party2Commission + party2Tax;

    // Agent Share
    const agentShareAmount = Math.round((totalCommission * agentSharePercent) / 100);

    // Net Profit for Agency
    const agencyNetProfit = totalCommission - agentShareAmount;

    return {
      rawSalePrice,
      rawDeposit,
      rawRent,
      baseDealWorth,
      party1Commission,
      party2Commission,
      totalCommission,
      taxAmount,
      party1Tax,
      party2Tax,
      totalPayableWithTax,
      party1Total,
      party2Total,
      agentShareAmount,
      agencyNetProfit
    };
  }, [
    dealType, 
    salePrice, 
    commissionRate, 
    vatRate, 
    agentSharePercent, 
    depositAmount, 
    monthlyRent, 
    conversionRatePerMillion, 
    rentFormula, 
    customRentCommissionRate
  ]);

  const handleCopySummary = () => {
    const summary = `🧮 محاسبه تخصصی کمیسیون املاک (${dealType === 'sale' ? 'خرید و فروش' : 'رهن و اجاره'})
────────────────────────
ارزش / ثمن معامله: ${dealType === 'sale' ? formatCurrency(calculations.rawSalePrice) : `ودیعه: ${formatCurrency(calculations.rawDeposit)} | اجاره: ${formatCurrency(calculations.rawRent)}`}
سهم کمیسیون طرف اول: ${formatCurrency(calculations.party1Commission)}
سهم کمیسیون طرف دوم: ${formatCurrency(calculations.party2Commission)}
جمع کل کمیسیون معامله: ${formatCurrency(calculations.totalCommission)}
مالیات ارزش افزوده (${toPersianDigits(vatRate)}٪): ${formatCurrency(calculations.taxAmount)}
مجموع دریافتی با مالیات: ${formatCurrency(calculations.totalPayableWithTax)}
سهم مشاور / مباشر (${toPersianDigits(agentSharePercent)}٪): ${formatCurrency(calculations.agentShareAmount)}
سود خالص دفتر املاک: ${formatCurrency(calculations.agencyNetProfit)}`;

    navigator.clipboard.writeText(summary);
    toast.success('خلاصه محاسبات کمیسیون و سود خالص در حافظه کپی شد.');
  };

  const handleApply = () => {
    if (onApplyToContract) {
      onApplyToContract({
        commission: calculations.totalCommission,
        tax: calculations.taxAmount,
        totalPayable: calculations.totalPayableWithTax,
        agentShare: calculations.agentShareAmount
      });
      toast.success('ارقام محاسبه شده در قرارداد و فاکتور اعمال گردید.');
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white p-4 sm:p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-inner">
              <Calculator size={22} className="text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-base sm:text-lg">ماشین‌حساب تخصصی کمیسیون و مالیات املاک</h3>
              <p className="text-xs text-emerald-100/90 mt-0.5">
                محاسبه فوری کمیسیون طرفین، مالیات بر ارزش افزوده و سود خالص آژانس املاک
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Deal Type Switcher */}
          <div className="flex items-center bg-slate-100 p-1.5 rounded-2xl">
            <button
              type="button"
              onClick={() => setDealType('sale')}
              className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                dealType === 'sale'
                  ? 'bg-white text-emerald-700 shadow-sm border border-slate-200/60'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Coins size={16} />
              <span>معامله خرید و فروش (مبایعه‌نامه)</span>
            </button>
            <button
              type="button"
              onClick={() => setDealType('rent')}
              className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                dealType === 'rent'
                  ? 'bg-white text-emerald-700 shadow-sm border border-slate-200/60'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 size={16} />
              <span>معامله رهن و اجاره (اجاره‌نامه)</span>
            </button>
          </div>

          {/* Form Parameters */}
          {dealType === 'sale' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-slate-700 font-bold mb-1.5">
                  ثمن کل معامله ({currency}):
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={toPersianDigits(new Intl.NumberFormat('en-US').format(Number(toEnglishDigits(salePrice).replace(/\D/g, '') || 0)))}
                    onChange={(e) => setSalePrice(toEnglishDigits(e.target.value))}
                    className="w-full pl-16 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-sm font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-emerald-500/30"
                    placeholder="مبلغ کل فروش"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-medium">
                    {currency}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5">
                  درصد کمیسیون هر طرف (%):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={commissionRate}
                    onChange={(e) => setCommissionRate(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs font-bold text-center"
                  />
                  <span className="text-slate-500 font-bold shrink-0">٪ (هر طرف)</span>
                </div>
                <div className="flex gap-1 mt-1.5">
                  {[0.25, 0.5, 0.75, 1].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCommissionRate(r)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${commissionRate === r ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-slate-100 text-slate-600 border-slate-200'}`}
                    >
                      {toPersianDigits(r)}٪
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5">
                  سهم مشاور / مباشر معامله (%):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={agentSharePercent}
                    onChange={(e) => setAgentSharePercent(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs font-bold text-center"
                  />
                  <span className="text-slate-500 font-bold shrink-0">٪</span>
                </div>
                <div className="flex gap-1 mt-1.5">
                  {[20, 30, 40, 50].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setAgentSharePercent(s)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${agentSharePercent === s ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-slate-100 text-slate-600 border-slate-200'}`}
                    >
                      {toPersianDigits(s)}٪
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1.5">
                  مبلغ ودیعه / رهن ({currency}):
                </label>
                <input
                  type="text"
                  value={toPersianDigits(new Intl.NumberFormat('en-US').format(Number(toEnglishDigits(depositAmount).replace(/\D/g, '') || 0)))}
                  onChange={(e) => setDepositAmount(toEnglishDigits(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-800"
                  placeholder="ودیعه"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5">
                  اجاره ماهیانه ({currency}):
                </label>
                <input
                  type="text"
                  value={toPersianDigits(new Intl.NumberFormat('en-US').format(Number(toEnglishDigits(monthlyRent).replace(/\D/g, '') || 0)))}
                  onChange={(e) => setMonthlyRent(toEnglishDigits(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-800"
                  placeholder="اجاره بها"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5">
                  ضریب تبدیل هر یک میلیون ودیعه به اجاره:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={conversionRatePerMillion}
                    onChange={(e) => setConversionRatePerMillion(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs font-bold text-center"
                  />
                  <span className="text-slate-500 font-bold shrink-0">{currency}</span>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">عرف بازار: ۳۰,۰۰۰ تومان</span>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5">
                  فرمول محاسبه کمیسیون اجاره:
                </label>
                <select
                  value={rentFormula}
                  onChange={(e) => setRentFormula(e.target.value as any)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                >
                  <option value="official_union">نرخنامه رسمی اتحادیه (۱/۴ اجاره ماهیانه از هر طرف)</option>
                  <option value="custom_percent">درصدی از ودیعه + اجاره</option>
                </select>
              </div>
            </div>
          )}

          {/* Tax Rate & Agent Global Adjuster */}
          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-slate-600 font-bold mb-1">
                مالیات بر ارزش افزوده (VAT):
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={vatRate}
                  onChange={(e) => setVatRate(Number(e.target.value))}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs text-center font-bold"
                />
                <span className="text-slate-500 font-bold">٪</span>
              </div>
            </div>

            <div>
              <label className="block text-slate-600 font-bold mb-1">
                سهم مشاور / مباشر:
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={agentSharePercent}
                  onChange={(e) => setAgentSharePercent(Number(e.target.value))}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs text-center font-bold"
                />
                <span className="text-slate-500 font-bold">٪</span>
              </div>
            </div>
          </div>

          {/* Results Summary Box */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <span className="font-bold text-xs sm:text-sm text-emerald-400 flex items-center gap-1.5">
                <TrendingUp size={16} />
                نتیجه و تفکیک ارقام مالی
              </span>
              <span className="text-[11px] text-slate-300">
                بر اساس واحد پول: <strong>{currency}</strong>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700">
                <span className="text-slate-400 block text-[11px] mb-1">کمیسیون هر طرف:</span>
                <strong className="text-white text-sm font-mono block">
                  {formatCurrency(calculations.party1Commission)}
                </strong>
                <span className="text-[10px] text-slate-400 mt-0.5 block">از هر یک از طرفین</span>
              </div>

              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700">
                <span className="text-slate-400 block text-[11px] mb-1">کل کمیسیون معامله:</span>
                <strong className="text-emerald-400 text-sm font-mono block">
                  {formatCurrency(calculations.totalCommission)}
                </strong>
                <span className="text-[10px] text-slate-400 mt-0.5 block">مجموع دو طرف</span>
              </div>

              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700">
                <span className="text-slate-400 block text-[11px] mb-1">مالیات ارزش افزوده:</span>
                <strong className="text-amber-400 text-sm font-mono block">
                  {formatCurrency(calculations.taxAmount)}
                </strong>
                <span className="text-[10px] text-slate-400 mt-0.5 block">{toPersianDigits(vatRate)}٪ قانونی</span>
              </div>

              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700">
                <span className="text-slate-400 block text-[11px] mb-1">کل دریافتی با مالیات:</span>
                <strong className="text-cyan-400 text-sm font-mono block">
                  {formatCurrency(calculations.totalPayableWithTax)}
                </strong>
                <span className="text-[10px] text-slate-400 mt-0.5 block">مبلغ کل فاکتور</span>
              </div>

              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700">
                <span className="text-slate-400 block text-[11px] mb-1">سهم مشاور ({toPersianDigits(agentSharePercent)}٪):</span>
                <strong className="text-purple-300 text-sm font-mono block">
                  {formatCurrency(calculations.agentShareAmount)}
                </strong>
                <span className="text-[10px] text-slate-400 mt-0.5 block">پورسانت مباشر</span>
              </div>

              <div className="bg-emerald-950/70 p-3 rounded-xl border border-emerald-500/40">
                <span className="text-emerald-300 block text-[11px] mb-1 font-bold">سود خالص مشاور املاک:</span>
                <strong className="text-emerald-300 text-base font-mono block">
                  {formatCurrency(calculations.agencyNetProfit)}
                </strong>
                <span className="text-[10px] text-emerald-400/80 mt-0.5 block">خالص پس از کسر سهم مشاور</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <Copy size={15} />
              <span>کپی خلاصه محاسبات</span>
            </button>

            {onApplyToContract && (
              <button
                type="button"
                onClick={handleApply}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/25 transition-all"
              >
                <Check size={16} />
                <span>درج در فاکتور و قرارداد</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs transition-colors"
            >
              بستن
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
