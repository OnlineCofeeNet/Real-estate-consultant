import { useMemo, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { db, useLiveQuery } from '../db/db';
import { paymentStatus, paymentMethodLabel } from '../services/finance';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { compactPayload, normalizeOptionalString, normalizeRequiredNumber } from '../utils/payloadNormalizer';
import { toPersianDigits } from '../utils/format';
import type { Invoice, Payment, PaymentMethod } from '../types';
import { CreditCard, FileText, Wallet, CheckCircle2, Clock3, Search, X } from 'lucide-react';

const money = (value: number) => new Intl.NumberFormat('fa-IR').format(Math.round(value || 0));

const Finance = () => {
  const invoices = useLiveQuery(() => db.invoices.orderBy('issuedAt').reverse().toArray(), []);
  const payments = useLiveQuery(() => db.payments.toArray(), []);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [filter, setFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid'>('all');

  const { isLocked, runWithLock } = useSubmitLock();
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<Exclude<PaymentMethod, 'credit'>>('pos');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  const paymentByInvoice = useMemo(() => {
    const map = new Map<number, number>();
    for (const payment of payments || []) {
      if (payment.status !== 'completed') continue;
      map.set(payment.invoiceId, (map.get(payment.invoiceId) || 0) + payment.amount);
    }
    return map;
  }, [payments]);

  const rows = useMemo(() => {
    return (invoices || []).filter((invoice) => {
      const paid = paymentByInvoice.get(invoice.id || 0) || invoice.paidAmount || 0;
      const status = paymentStatus(paid, invoice.total);
      const q = debouncedSearch.trim();
      const matchesSearch = !q || invoice.invoiceNumber.includes(q) || invoice.customerName.includes(q) || invoice.contractNumber.includes(q);
      const matchesFilter = filter === 'all' || status === filter;
      return matchesSearch && matchesFilter;
    });
  }, [invoices, paymentByInvoice, debouncedSearch, filter]);

  const summary = useMemo(() => {
    let total = 0;
    let paid = 0;
    for (const invoice of invoices || []) {
      total += invoice.total || 0;
      paid += paymentByInvoice.get(invoice.id || 0) || invoice.paidAmount || 0;
    }
    return { total, paid, remaining: Math.max(0, total - paid), count: invoices?.length || 0 };
  }, [invoices, paymentByInvoice]);

  const openPaymentModal = (invoice: Invoice) => {
    const paid = paymentByInvoice.get(invoice.id || 0) || invoice.paidAmount || 0;
    const remaining = Math.max(0, Math.round((invoice.total || 0) - paid));
    setPayingInvoice(invoice);
    setPaymentAmount(remaining > 0 ? String(remaining) : '');
    setPaymentMethod('pos');
    setPaymentRef('');
    setPaymentNotes('');
  };

  const handleConfirmPayment = async () => {
    if (!payingInvoice?.id) return;
    await runWithLock('verify-invoice-payment', async () => {
      const previouslyPaid = paymentByInvoice.get(payingInvoice.id!) || payingInvoice.paidAmount || 0;
      const amountNum = normalizeRequiredNumber(paymentAmount, 0);
      if (amountNum <= 0) {
        toast.error('مبلغ پرداختی باید بیشتر از صفر باشد.');
        return;
      }

      try {
        const { data } = await axios.post('/api/finance/verify-invoice-payment', compactPayload({
          invoiceId: payingInvoice.id,
          invoiceTotal: normalizeRequiredNumber(payingInvoice.total, 0),
          previouslyPaid: normalizeRequiredNumber(previouslyPaid, 0),
          paymentAmount: amountNum,
          paymentMethod,
          reference: normalizeOptionalString(paymentRef)
        }));

        if (!data?.success || !data?.data) {
          toast.error(data?.error || 'تایید پرداخت در سرور ناموفق بود.');
          return;
        }

        const verified = data.data;
        const paymentRecord: Payment = compactPayload({
          invoiceId: payingInvoice.id!,
          amount: verified.verifiedAmount,
          paymentMethod: verified.paymentMethod,
          status: 'completed',
          paidAt: verified.paidAt || Date.now(),
          receiptNumber: verified.receiptNumber,
          verificationSignature: verified.verificationSignature,
          notes: normalizeOptionalString(paymentNotes)
        });

        await db.payments.add(paymentRecord);
        await db.invoices.update(payingInvoice.id!, {
          paidAmount: verified.newTotalPaid,
          status: verified.nextStatus
        });

        toast.success(`پرداخت ${toPersianDigits(money(verified.verifiedAmount))} تومان با تایید سرور ثبت شد (رسید: ${verified.receiptNumber}).`);
        setPayingInvoice(null);
      } catch (err: any) {
        toast.error(err?.response?.data?.error || 'خطا در تایید و ثبت پرداخت فاکتور.');
      }
    });
  };

  return (
    <div className="page-container" dir="rtl">
      <div className="page-header">
        <div>
          <h1>مدیریت مالی</h1>
          <p>فاکتورها، دریافتی‌ها و مانده حساب‌ها در یک مرکز واحد</p>
        </div>
      </div>

      <div className="dashboard-stats">
        <div className="stat-card"><FileText size={22}/><span>کل فاکتورها</span><strong>{money(summary.count)}</strong></div>
        <div className="stat-card"><Wallet size={22}/><span>مبلغ فاکتورها</span><strong>{money(summary.total)} تومان</strong></div>
        <div className="stat-card"><CheckCircle2 size={22}/><span>دریافتی</span><strong>{money(summary.paid)} تومان</strong></div>
        <div className="stat-card"><Clock3 size={22}/><span>مانده</span><strong>{money(summary.remaining)} تومان</strong></div>
      </div>

      <div className="panel">
        <div className="panel-header" style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
          <div style={{position:'relative',flex:1,minWidth:220}}>
            <Search size={18} style={{position:'absolute',right:10,top:10}}/>
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجوی شماره فاکتور، قرارداد یا مشتری" style={{paddingRight:36,width:'100%'}} />
          </div>
          <select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}>
            <option value="all">همه</option>
            <option value="unpaid">پرداخت نشده</option>
            <option value="partial">پرداخت ناقص</option>
            <option value="paid">تسویه شده</option>
          </select>
        </div>

        <div style={{overflowX:'auto'}}>
          <table className="data-table">
            <thead><tr><th>فاکتور</th><th>قرارداد</th><th>خدمات‌گیرنده</th><th>مبلغ</th><th>دریافتی</th><th>مانده</th><th>وضعیت</th><th>عملیات</th></tr></thead>
            <tbody>
              {rows.map((invoice: Invoice) => {
                const paid = paymentByInvoice.get(invoice.id || 0) || invoice.paidAmount || 0;
                const remaining = Math.max(0, invoice.total - paid);
                const status = paymentStatus(paid, invoice.total);
                return <tr key={invoice.id}>
                  <td>{invoice.invoiceNumber}</td><td>{invoice.contractNumber}</td><td>{invoice.customerName}</td>
                  <td>{money(invoice.total)}</td><td>{money(paid)}</td><td>{money(remaining)}</td>
                  <td><span className={`status-badge ${status}`}>{status === 'paid' ? 'تسویه' : status === 'partial' ? 'ناقص' : 'پرداخت نشده'}</span></td>
                  <td>
                    {remaining > 0 ? (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(invoice)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition"
                      >
                        <CreditCard size={13} />
                        <span>ثبت پرداخت</span>
                      </button>
                    ) : (
                      <span className="text-xs text-emerald-700 font-bold">تایید و تسویه</span>
                    )}
                  </td>
                </tr>;
              })}
              {rows.length === 0 && <tr><td colSpan={8} style={{textAlign:'center',padding:30}}>فاکتوری برای نمایش وجود ندارد.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {payingInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base">ثبت و تایید پرداخت فاکتور</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  فاکتور {payingInvoice.invoiceNumber} — {payingInvoice.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingInvoice(null)}
                disabled={isLocked('verify-invoice-payment')}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">مبلغ کل فاکتور:</span>
                <strong className="text-slate-800">{money(payingInvoice.total)} تومان</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">مانده قابل پرداخت:</span>
                <strong className="text-emerald-700">
                  {money(Math.max(0, payingInvoice.total - (paymentByInvoice.get(payingInvoice.id || 0) || payingInvoice.paidAmount || 0)))} تومان
                </strong>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">مبلغ پرداختی (تومان):</label>
                <input
                  type="number"
                  min={1}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">روش پرداخت:</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as Exclude<PaymentMethod, 'credit'>)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                >
                  {(['pos', 'transfer', 'cash', 'cheque'] as const).map((m) => (
                    <option key={m} value={m}>{paymentMethodLabel(m)}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">شماره پیگیری / رسید (اختیاری):</label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="در صورت خالی بودن توسط سرور صادر می‌شود"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">توضیحات (اختیاری):</label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPayingInvoice(null)}
                disabled={isLocked('verify-invoice-payment')}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-50"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleConfirmPayment}
                disabled={isLocked('verify-invoice-payment')}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLocked('verify-invoice-payment') ? 'در حال تایید سرور...' : 'تایید و ثبت پرداخت'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Finance;
