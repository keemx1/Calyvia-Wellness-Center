'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { MPESA_PAYBILL } from '@calyvia/shared';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Loader2,
  MessageSquare,
  BellRing,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import PatientPicker from './PatientPicker';

interface BillingViewProps {
  token: string | null;
  apiUrl: string;
  /** Incremented by other views (e.g. patient dashboard) after creating an invoice. */
  refreshKey?: number;
}

type Tab = 'invoices' | 'create' | 'payments';
type LineItem = { description: string; quantity: string; unitPriceKES: string };
type StkPhase = 'form' | 'sending' | 'pending' | 'success' | 'error';

type StkModalState = {
  invoice: any;
  phoneNumber: string;
  amountKES: string;
  phase: StkPhase;
  message?: string;
  checkoutRequestId?: string;
  startingPaidKES: number;
  startingBalanceKES: number;
  retryable?: boolean;
};

/** Editing an invoice: its charge lines and discount, recomputed on save. */
type EditModalState = {
  invoice: any;
  items: LineItem[];
  discount: string;
  dueDate: string;
  /** Payment details: what a payer is told to pay to, and the code they quote. */
  paymentCode: string;
  /** How the payer will settle this bill. Only the chosen channel is printed. */
  payMethod: 'MPESA' | 'BANK';
  bankName: string;
  bankAccountNumber: string;
  saving: boolean;
};

const emptyItem = (): LineItem => ({ description: '', quantity: '1', unitPriceKES: '' });

const pick = (row: any, ...keys: string[]) => {
  for (const key of keys) {
    const value = row?.[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return null;
};

const noteValue = (notes: any, label: string): string | null =>
  String(notes ?? '').match(new RegExp(`${label}:\\s*([^|]+)`, 'i'))?.[1]?.trim() || null;

const money = (value: any) =>
  `KES ${Number(value ?? 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const shortDate = (value: any) => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const statusTone = (status: string) => {
  const value = String(status || '').toUpperCase();
  if (value === 'FULLY_PAID' || value === 'PAID') return 'bg-success-soft text-success';
  if (value === 'PARTIALLY_PAID') return 'bg-destructive-soft text-destructive';
  if (value === 'VOID' || value === 'CANCELLED') return 'bg-destructive-soft text-destructive';
  return 'bg-info-soft text-info';
};

async function errorMessage(res: Response, fallback: string) {
  const body = await res.json().catch(() => null);
  return body?.message || fallback;
}

export const BillingView: React.FC<BillingViewProps> = ({ token, apiUrl, refreshKey = 0 }) => {
  const [tab, setTab] = useState<Tab>('invoices');
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [form, setForm] = useState({
    billToName: '',
    billToPhone: '',
    whatsappNumber: '',
    patientId: '',
    admissionId: '',
    dueDate: '',
    discount: '0',
    notes: '',
  });
  const [items, setItems] = useState<LineItem[]>([emptyItem()]);

  const [paymentForm, setPaymentForm] = useState({
    invoiceId: '',
    amountKES: '',
    paymentMethod: 'CASH',
    transactionRef: '',
    receivedBy: '',
  });

  const [sendModal, setSendModal] = useState<{ invoice: any; recipient: string } | null>(null);
  const [stkModal, setStkModal] = useState<StkModalState | null>(null);
  const [editModal, setEditModal] = useState<EditModalState | null>(null);
  const stkCancelledRef = useRef(false);

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token || ''}` }),
    [token],
  );

  const patchStk = useCallback((patch: Partial<StkModalState>) => {
    setStkModal((current) => (current ? { ...current, ...patch } : null));
  }, []);

  const closeStkModal = useCallback(() => {
    stkCancelledRef.current = true;
    setStkModal(null);
    setBusy(false);
  }, []);

  const openStkModal = useCallback((invoice: any) => {
    const balance = Number(pick(invoice, 'balanceKES', 'balance_due') ?? 0);
    stkCancelledRef.current = false;
    setStkModal({
      invoice,
      phoneNumber: String(pick(invoice, 'billToPhone') ?? ''),
      amountKES: String(balance),
      phase: 'form',
      startingPaidKES: Number(pick(invoice, 'paidAmountKES', 'paid_amount') ?? 0),
      startingBalanceKES: balance,
    });
  }, []);

  const waitForMpesaPayment = useCallback(
    async (
      invoiceId: string,
      startingPaidKES: number,
      startingBalanceKES: number,
    ): Promise<'paid' | 'timeout' | 'cancelled'> => {
      for (let attempt = 0; attempt < 60; attempt += 1) {
        if (stkCancelledRef.current) return 'cancelled';
        await new Promise((resolve) => setTimeout(resolve, 3000));
        if (stkCancelledRef.current) return 'cancelled';
        try {
          const res = await fetch(`${apiUrl}/billing/invoices`, { headers: authHeaders });
          if (!res.ok) continue;
          const rows: any[] = await res.json();
          const updated = rows.find((row) => String(pick(row, 'id')) === String(invoiceId));
          if (!updated) continue;
          const paid = Number(pick(updated, 'paidAmountKES', 'paid_amount') ?? 0);
          const balance = Number(pick(updated, 'balanceKES', 'balance_due') ?? 0);
          if (paid > startingPaidKES + 0.01 || balance < startingBalanceKES - 0.01) {
            return 'paid';
          }
        } catch {
          // A transient polling error should not cancel the payment wait.
        }
      }
      return 'timeout';
    },
    [apiUrl, authHeaders],
  );

  const fetchAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [invoiceRes, paymentRes] = await Promise.all([
        fetch(`${apiUrl}/billing/invoices`, { headers: authHeaders }),
        fetch(`${apiUrl}/billing/payments`, { headers: authHeaders }),
      ]);
      if (invoiceRes.ok) setInvoices(await invoiceRes.json());
      if (paymentRes.ok) setPayments(await paymentRes.json());
      if (!invoiceRes.ok) {
        setNotice({
          type: 'error',
          text: await errorMessage(invoiceRes, 'Could not load invoices.'),
        });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error loading the invoicing center.' });
    } finally {
      setLoading(false);
    }
  }, [apiUrl, authHeaders, token]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll, refreshKey]);

  const totals = useMemo(() => {
    const total = invoices.reduce(
      (sum, invoice) => sum + Number(pick(invoice, 'totalAmountKES', 'total_amount') ?? 0),
      0,
    );
    const outstanding = invoices.reduce(
      (sum, invoice) => sum + Number(pick(invoice, 'balanceKES', 'balance_due') ?? 0),
      0,
    );
    return { total, outstanding, collected: Math.max(0, total - outstanding) };
  }, [invoices]);

  const updateItem = (index: number, patch: Partial<LineItem>) => {
    setItems((current) =>
      current.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  };

  const updateEditItem = (index: number, patch: Partial<LineItem>) =>
    setEditModal((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
          }
        : current,
    );

  const openEditModal = async (invoice: any) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`${apiUrl}/billing/invoices/${pick(invoice, 'id')}`, {
        headers: authHeaders,
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not load the invoice.'));
      const detail = await res.json();
      const loaded: LineItem[] = (detail.items ?? []).map((item: any) => ({
        description: String(item.description ?? ''),
        quantity: String(item.quantity ?? 1),
        unitPriceKES: String(item.unitPriceKES ?? ''),
      }));
      const notes = pick(detail, 'notes');
      setEditModal({
        invoice,
        items: loaded.length ? loaded : [emptyItem()],
        discount: String(pick(detail, 'discount') ?? 0),
        dueDate: String(pick(detail, 'dueDate', 'due_date') ?? '').slice(0, 10),
        paymentCode: noteValue(notes, 'Payment code') ?? '',
        payMethod: noteValue(notes, 'Bank') || noteValue(notes, 'Bank account') ? 'BANK' : 'MPESA',
        bankName: noteValue(notes, 'Bank') ?? '',
        bankAccountNumber: noteValue(notes, 'Bank account') ?? '',
        saving: false,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Could not load the invoice for editing.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateInvoice = async () => {
    if (!editModal) return;
    const cleanItems = editModal.items
      .filter((item) => item.description.trim() && Number(item.unitPriceKES) >= 0)
      .map((item) => ({
        description: item.description.trim(),
        quantity: Number(item.quantity) || 1,
        unitPriceKES: Number(item.unitPriceKES),
      }));
    if (!cleanItems.length) {
      setNotice({ type: 'error', text: 'An invoice needs at least one charge line.' });
      return;
    }
    if (
      editModal.payMethod === 'BANK' &&
      (!editModal.bankName.trim() || !editModal.bankAccountNumber.trim())
    ) {
      setNotice({
        type: 'error',
        text: 'Enter the bank name and account number the payer will pay into, or choose M-Pesa.',
      });
      return;
    }
    setEditModal((current) => (current ? { ...current, saving: true } : current));
    setNotice(null);
    try {
      const res = await fetch(`${apiUrl}/billing/invoices/${pick(editModal.invoice, 'id')}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          items: cleanItems,
          discount: Number(editModal.discount) || 0,
          dueDate: editModal.dueDate || undefined,
          paymentCode: editModal.paymentCode || undefined,
          paymentMethod: editModal.payMethod,
          bankName: editModal.payMethod === 'BANK' ? editModal.bankName || undefined : undefined,
          bankAccountNumber:
            editModal.payMethod === 'BANK' ? editModal.bankAccountNumber || undefined : undefined,
        }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not update the invoice.'));
      setEditModal(null);
      setNotice({ type: 'success', text: 'Invoice updated and totals recalculated.' });
      await fetchAll();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Could not update the invoice.' });
      setEditModal((current) => (current ? { ...current, saving: false } : current));
    }
  };

  const handleCreateInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanItems = items
      .filter((item) => item.description.trim() && Number(item.unitPriceKES) > 0)
      .map((item) => ({
        description: item.description.trim(),
        quantity: Number(item.quantity) || 1,
        unitPriceKES: Number(item.unitPriceKES),
      }));
    if (!cleanItems.length) {
      setNotice({ type: 'error', text: 'Add at least one item with a description and price.' });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`${apiUrl}/billing/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          ...form,
          discount: Number(form.discount) || 0,
          patientId: form.patientId || undefined,
          admissionId: form.admissionId || undefined,
          dueDate: form.dueDate || undefined,
          billToName: form.billToName || undefined,
          billToPhone: form.billToPhone || undefined,
          whatsappNumber: form.whatsappNumber || undefined,
          items: cleanItems,
        }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not create invoice.'));
      setNotice({ type: 'success', text: 'Invoice created and ready to download or send.' });
      setForm({
        billToName: '',
        billToPhone: '',
        whatsappNumber: '',
        patientId: '',
        admissionId: '',
        dueDate: '',
        discount: '0',
        notes: '',
      });
      setItems([emptyItem()]);
      await fetchAll();
      setTab('invoices');
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Could not create invoice.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRemind = async (invoice: any) => {
    const number = String(pick(invoice, 'invoiceNumber', 'invoice_number') || 'this invoice');
    if (!window.confirm(`Send an outstanding-balance reminder for ${number}?`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`${apiUrl}/billing/invoices/${pick(invoice, 'id')}/remind`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not send the reminder.'));
      const data = await res.json().catch(() => ({}));
      setNotice({
        type: 'success',
        text: `Reminder sent to ${data.recipient || 'the payer'} for ${number}.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Could not send the reminder.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAutoGenerate = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`${apiUrl}/billing/invoices/auto`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Automatic invoicing failed.'));
      const data = await res.json();
      setNotice({
        type: 'success',
        text: `Generated ${data.generated ?? 0} invoice(s), skipped ${data.skipped ?? 0} already billed today. Total ${money(data.totalKES ?? 0)}.`,
      });
      await fetchAll();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Automatic invoicing failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (invoice: any) => {
    setBusy(true);
    setNotice(null);
    try {
      const id = pick(invoice, 'id');
      const res = await fetch(`${apiUrl}/billing/invoices/${id}/pdf`, { headers: authHeaders });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not generate the PDF.'));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const suggested = res.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/)?.[1];
      link.href = url;
      link.download = suggested || `Calyvia-${pick(invoice, 'invoiceNumber', 'invoice_number') || 'invoice'}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice({ type: 'success', text: 'Invoice PDF downloaded.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Could not download the PDF.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteInvoice = async (invoice: any) => {
    const number = pick(invoice, 'invoiceNumber', 'invoice_number');
    if (!window.confirm(`Delete invoice ${number}? Its line items and payments will also be removed.`)) {
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`${apiUrl}/billing/invoices/${pick(invoice, 'id')}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not delete the invoice.'));
      setNotice({ type: 'success', text: `Invoice ${number} deleted.` });
      await fetchAll();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Could not delete the invoice.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSendWhatsApp = async () => {
    if (!sendModal) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(
        `${apiUrl}/billing/invoices/${pick(sendModal.invoice, 'id')}/send-whatsapp`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ recipient: sendModal.recipient }),
        },
      );
      if (!res.ok) throw new Error(await errorMessage(res, 'WhatsApp delivery failed.'));
      setNotice({
        type: 'success',
        text: `Invoice PDF delivered via WhatsApp to ${sendModal.recipient}.`,
      });
      setSendModal(null);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'WhatsApp delivery failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!paymentForm.invoiceId || !Number(paymentForm.amountKES)) {
      setNotice({ type: 'error', text: 'Choose an invoice and enter a payment amount.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`${apiUrl}/billing/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          ...paymentForm,
          amountKES: Number(paymentForm.amountKES),
        }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not record the payment.'));
      setNotice({ type: 'success', text: 'Payment recorded and invoice balance updated.' });
      setPaymentForm({
        invoiceId: '',
        amountKES: '',
        paymentMethod: 'CASH',
        transactionRef: '',
        receivedBy: '',
      });
      await fetchAll();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Could not record the payment.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerStk = async () => {
    if (!stkModal || stkModal.phase !== 'form') return;
    const invoiceId = String(pick(stkModal.invoice, 'id') ?? '');
    const amount = Number(stkModal.amountKES);
    if (!invoiceId || !stkModal.phoneNumber.trim() || !amount || amount <= 0) {
      patchStk({
        phase: 'error',
        message: 'Enter a valid phone number and payment amount.',
        retryable: true,
      });
      return;
    }

    stkCancelledRef.current = false;
    setBusy(true);
    setNotice(null);
    patchStk({
      phase: 'sending',
      message: 'Sending STK Push to Safaricom…',
      retryable: false,
    });

    try {
      const res = await fetch(`${apiUrl}/billing/mpesa/stk-push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          invoiceId,
          phoneNumber: stkModal.phoneNumber.trim(),
          amountKES: amount,
        }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not send the STK push.'));
      const data = await res.json();
      if (stkCancelledRef.current) return;

      patchStk({
        phase: 'pending',
        checkoutRequestId: data.CheckoutRequestID,
        message: `STK Push sent to ${data.phoneNumber || stkModal.phoneNumber}. Waiting for the client to enter their M-Pesa PIN…`,
        retryable: false,
      });

      const outcome = await waitForMpesaPayment(
        invoiceId,
        stkModal.startingPaidKES,
        stkModal.startingBalanceKES,
      );
      if (stkCancelledRef.current || outcome === 'cancelled') return;

      if (outcome === 'paid') {
        patchStk({
          phase: 'success',
          message: 'Payment confirmed. The invoice has been updated.',
          retryable: false,
        });
        setNotice({ type: 'success', text: 'M-Pesa payment confirmed and invoice updated.' });
        await fetchAll();
        return;
      }

      patchStk({
        phase: 'error',
        message:
          'No payment confirmation yet. Keep this window open if the client is still entering their PIN, or close it and refresh the billing page later. The invoice updates automatically when Safaricom sends the callback.',
        retryable: false,
      });
    } catch (err: any) {
      if (stkCancelledRef.current) return;
      const text = err?.message || 'Could not send the STK push.';
      patchStk({ phase: 'error', message: text, retryable: true });
      setNotice({ type: 'error', text });
    } finally {
      if (!stkCancelledRef.current) setBusy(false);
    }
  };

  const tabButton = (id: Tab, label: string, Icon: React.ComponentType<{ className?: string }>) => (
    <button
      type="button"
      onClick={() => { setTab(id); setNotice(null); }}
      className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl transition-all ${
        tab === id
          ? 'bg-primary text-primary-foreground shadow-xs'
          : 'text-muted-foreground hover:text-foreground hover:bg-surface-subtle'
      }`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );

  return (
    <div className="bg-card p-6 sm:p-8 rounded-2xl border border-border shadow-card space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">Invoicing Center</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Generate invoices manually or from active admissions, download letterhead PDFs, and
            deliver them straight to the client on WhatsApp.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tabButton('invoices', 'Invoices', FileText)}
          {tabButton('create', 'New invoice', Plus)}
          {tabButton('payments', 'Payments', CreditCard)}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: 'Total invoiced', value: money(totals.total), Icon: Receipt },
          { label: 'Collected', value: money(totals.collected), Icon: CheckCircle2 },
          { label: 'Outstanding', value: money(totals.outstanding), Icon: AlertCircle },
        ].map(({ label, value, Icon }) => (
          <div
            key={label}
            className="bg-surface-subtle border border-border rounded-2xl p-4 flex items-start gap-3"
          >
            <Icon className="w-5 h-5 text-primary mt-0.5" />
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
              <p className="text-lg font-bold text-foreground mt-0.5">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2 text-xs p-3 rounded-xl border ${
            notice.type === 'success'
              ? 'bg-success-soft text-success border-success/30'
              : 'bg-destructive-soft text-destructive border-destructive/30'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="ml-auto">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tab === 'invoices' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {loading ? 'Loading invoices…' : `${invoices.length} invoice(s)`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={fetchAll}
                disabled={loading || busy}
                className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-surface-subtle transition-all disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={handleAutoGenerate}
                disabled={busy}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover transition-all disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                Auto-generate from admissions
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-border rounded-2xl">
            <table className="w-full text-left text-xs min-w-[860px]">
              <thead className="bg-surface-subtle text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Invoice</th>
                  <th className="px-4 py-3 font-semibold">Bill to</th>
                  <th className="px-4 py-3 font-semibold">Issued</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Total</th>
                  <th className="px-4 py-3 font-semibold text-right">Balance</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invoices.map((invoice) => (
                  <tr key={pick(invoice, 'id')} className="hover:bg-surface-subtle/60">
                    <td className="px-4 py-3">
                      <p className="font-bold text-foreground">
                        {pick(invoice, 'invoiceNumber', 'invoice_number') || '—'}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {pick(invoice, 'source') === 'AUTO' ? 'Auto-generated' : 'Manual'} · due{' '}
                        {shortDate(pick(invoice, 'dueDate', 'due_date'))}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-foreground">
                        {pick(invoice, 'billToName') || 'Patient account'}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        SMS: {pick(invoice, 'billToPhone') || '—'}
                      </p>
                      {noteValue(pick(invoice, 'notes'), 'WhatsApp') && (
                        <p className="text-[10px] text-muted-foreground">
                          WhatsApp: {noteValue(pick(invoice, 'notes'), 'WhatsApp')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {shortDate(pick(invoice, 'issueDate', 'issue_date', 'createdAt'))}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-1 rounded-lg text-[10px] font-bold ${statusTone(
                          String(pick(invoice, 'status') ?? ''),
                        )}`}
                      >
                        {String(pick(invoice, 'status') ?? 'ISSUED').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {money(pick(invoice, 'totalAmountKES', 'total_amount'))}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-destructive">
                      {money(pick(invoice, 'balanceKES', 'balance_due'))}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          title="Edit charges and discount"
                          onClick={() => void openEditModal(invoice)}
                          disabled={busy || String(pick(invoice, 'status') ?? '') === 'VOID'}
                          className="p-2 rounded-lg border border-border text-muted-foreground hover:text-primary hover:border-primary/40 transition-all disabled:opacity-60"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {Number(pick(invoice, 'balanceKES', 'balance_due') ?? 0) > 0 && (
                          <button
                            type="button"
                            title="Send an outstanding-balance reminder by SMS"
                            onClick={() => void handleRemind(invoice)}
                            disabled={busy}
                            className="p-2 rounded-lg border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-all disabled:opacity-60"
                          >
                            <BellRing className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {Number(pick(invoice, 'balanceKES', 'balance_due') ?? 0) > 0 && (
                          <button
                            type="button"
                            title="Pay with M-Pesa (STK Push)"
                            onClick={() => openStkModal(invoice)}
                            disabled={busy}
                            className="p-2 rounded-lg border border-border text-muted-foreground hover:text-primary hover:border-primary/40 transition-all disabled:opacity-60"
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Download PDF"
                          onClick={() => handleDownload(invoice)}
                          disabled={busy}
                          className="p-2 rounded-lg border border-border text-muted-foreground hover:text-primary hover:border-primary/40 transition-all disabled:opacity-60"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Send on WhatsApp"
                          onClick={() =>
                            setSendModal({
                              invoice,
                              recipient:
                                noteValue(pick(invoice, 'notes'), 'WhatsApp') ||
                                String(pick(invoice, 'billToPhone') ?? ''),
                            })
                          }
                          disabled={busy}
                          className="p-2 rounded-lg border border-border text-muted-foreground hover:text-success hover:border-success/40 transition-all disabled:opacity-60"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete invoice"
                          onClick={() => handleDeleteInvoice(invoice)}
                          disabled={busy}
                          className="p-2 rounded-lg border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-all disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!invoices.length && !loading && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                      No invoices yet. Create one manually or auto-generate from admissions.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'create' && (
        <form onSubmit={handleCreateInvoice} className="space-y-5 max-w-4xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-xs">
              <span className="block font-semibold text-foreground mb-1.5">Bill to (name)</span>
              <input
                value={form.billToName}
                onChange={(e) => setForm({ ...form, billToName: e.target.value })}
                placeholder="Walk-in client or patient name"
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
              />
            </label>
            <label className="block text-xs">
              <span className="block font-semibold text-foreground mb-1.5">SMS phone number</span>
              <input
                value={form.billToPhone}
                onChange={(e) => setForm({ ...form, billToPhone: e.target.value })}
                placeholder="0712345678"
                className="w-full bg-surface border border-border rounded-xl p-2.5 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
              />
            </label>
            <label className="block text-xs">
              <span className="block font-semibold text-foreground mb-1.5">
                WhatsApp number <span className="font-normal text-muted-foreground">(optional)</span>
              </span>
              <input
                value={form.whatsappNumber}
                onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                placeholder="0723456789"
                className="w-full bg-surface border border-border rounded-xl p-2.5 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
              />
            </label>
            <div className="block text-xs">
              <PatientPicker
                token={token}
                apiUrl={apiUrl}
                label="Patient (optional)"
                value={form.patientId}
                allowEmpty
                emptyLabel="No patient linked"
                onChange={(patientId) => setForm({ ...form, patientId })}
                className="[&>span]:block"
              />
            </div>
            <label className="block text-xs">
              <span className="block font-semibold text-foreground mb-1.5">
                Admission ID <span className="font-normal text-muted-foreground">(optional)</span>
              </span>
              <input
                value={form.admissionId}
                onChange={(e) => setForm({ ...form, admissionId: e.target.value })}
                placeholder="UUID of active admission"
                className="w-full bg-surface border border-border rounded-xl p-2.5 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
              />
            </label>
            <label className="block text-xs">
              <span className="block font-semibold text-foreground mb-1.5">Due date</span>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
              />
            </label>
            <label className="block text-xs">
              <span className="block font-semibold text-foreground mb-1.5">Discount (KES)</span>
              <input
                type="number"
                min="0"
                value={form.discount}
                onChange={(e) => setForm({ ...form, discount: e.target.value })}
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          <div className="rounded-2xl border border-border overflow-hidden">
            <div className="grid grid-cols-[1fr_90px_140px_40px] gap-2 bg-surface-subtle px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <span>Description</span>
              <span>Qty</span>
              <span>Unit price (KES)</span>
              <span />
            </div>
            <div className="divide-y divide-border">
              {items.map((item, index) => (
                <div key={index} className="grid grid-cols-[1fr_90px_140px_40px] gap-2 p-3">
                  <input
                    value={item.description}
                    onChange={(e) => updateItem(index, { description: e.target.value })}
                    placeholder="e.g. Detox consultation"
                    className="bg-surface border border-border rounded-lg p-2 text-xs text-foreground focus:outline-none focus:border-primary"
                  />
                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={(e) => updateItem(index, { quantity: e.target.value })}
                    className="bg-surface border border-border rounded-lg p-2 text-xs text-foreground focus:outline-none focus:border-primary"
                  />
                  <input
                    type="number"
                    min="0"
                    value={item.unitPriceKES}
                    onChange={(e) => updateItem(index, { unitPriceKES: e.target.value })}
                    className="bg-surface border border-border rounded-lg p-2 text-xs text-foreground focus:outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    title="Remove item"
                    onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                    disabled={items.length === 1}
                    className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive-soft transition-all disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="px-4 py-3">
              <button
                type="button"
                onClick={() => setItems((current) => [...current, emptyItem()])}
                className="flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add line item
              </button>
            </div>
          </div>

          <label className="block text-xs">
            <span className="block font-semibold text-foreground mb-1.5">Notes</span>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={2}
              placeholder="Payment terms, treatment episode, etc."
              className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
            />
          </label>

          <div className="flex items-center justify-between gap-4">
            <p className="text-xs font-bold text-foreground">
              Total:{' '}
              {money(
                items.reduce(
                  (sum, item) =>
                    sum + (Number(item.quantity) || 0) * (Number(item.unitPriceKES) || 0),
                  0,
                ) - (Number(form.discount) || 0),
              )}
            </p>
            <button
              type="submit"
              disabled={busy}
              className="flex items-center gap-2 px-5 py-3 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary-hover transition-all disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              Create invoice
            </button>
          </div>
        </form>
      )}

      {tab === 'payments' && (
        <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5">
          <form
            onSubmit={handleRecordPayment}
            className="bg-surface-subtle border border-border rounded-2xl p-5 space-y-3.5 text-xs"
          >
            <h3 className="font-serif text-base font-bold text-foreground">Record a payment</h3>
            <label className="block">
              <span className="block font-semibold text-foreground mb-1.5">Invoice</span>
              <select
                value={paymentForm.invoiceId}
                onChange={(e) => setPaymentForm({ ...paymentForm, invoiceId: e.target.value })}
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:outline-none focus:border-primary"
              >
                <option value="">Select invoice</option>
                {invoices.map((invoice) => (
                  <option key={pick(invoice, 'id')} value={pick(invoice, 'id')}>
                    {pick(invoice, 'invoiceNumber', 'invoice_number')} ·{' '}
                    {money(pick(invoice, 'balanceKES', 'balance_due'))} due
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block font-semibold text-foreground mb-1.5">Amount (KES)</span>
              <input
                type="number"
                min="1"
                value={paymentForm.amountKES}
                onChange={(e) => setPaymentForm({ ...paymentForm, amountKES: e.target.value })}
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:outline-none focus:border-primary"
              />
            </label>
            <label className="block">
              <span className="block font-semibold text-foreground mb-1.5">Method</span>
              <select
                value={paymentForm.paymentMethod}
                onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value })}
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:outline-none focus:border-primary"
              >
                {['CASH', 'BANK_TRANSFER', 'MPESA_C2B', 'MPESA_STK', 'INSURANCE_COPAY'].map((m) => (
                  <option key={m} value={m}>
                    {m.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block font-semibold text-foreground mb-1.5">
                Transaction reference
              </span>
              <input
                value={paymentForm.transactionRef}
                onChange={(e) => setPaymentForm({ ...paymentForm, transactionRef: e.target.value })}
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:outline-none focus:border-primary"
              />
            </label>
            <label className="block">
              <span className="block font-semibold text-foreground mb-1.5">Received by</span>
              <input
                value={paymentForm.receivedBy}
                onChange={(e) => setPaymentForm({ ...paymentForm, receivedBy: e.target.value })}
                placeholder="Finance desk / staff name"
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:outline-none focus:border-primary"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 py-3 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary-hover transition-all disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
              Record payment
            </button>
          </form>

          <div className="overflow-x-auto border border-border rounded-2xl">
            <table className="w-full text-left text-xs min-w-[560px]">
              <thead className="bg-surface-subtle text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Receipt</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Method</th>
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((payment) => (
                  <tr key={pick(payment, 'id')} className="hover:bg-surface-subtle/60">
                    <td className="px-4 py-3 font-semibold text-foreground">
                      {pick(payment, 'receiptNumber', 'receipt_number') || '—'}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {shortDate(pick(payment, 'paymentDate', 'payment_date', 'createdAt'))}
                    </td>
                    <td className="px-4 py-3">
                      {String(pick(payment, 'paymentMethod', 'payment_method') ?? '').replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">
                      {pick(payment, 'transactionRef', 'payment_reference') || '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-success">
                      {money(pick(payment, 'amountKES', 'amount_paid'))}
                    </td>
                  </tr>
                ))}
                {!payments.length && !loading && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                      No payments recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
          <div className="w-full max-w-3xl my-6 bg-card border border-border rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-serif text-lg font-bold text-foreground">Edit invoice</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {pick(editModal.invoice, 'invoiceNumber', 'invoice_number')} · add, remove or reprice
                  charges. Totals and the outstanding balance are recalculated on save.
                </p>
              </div>
              <button type="button" onClick={() => setEditModal(null)}>
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>

            <div className="overflow-x-auto border border-border rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-subtle">
                  <tr>
                    <th className="px-3 py-2 font-semibold text-muted-foreground">Description</th>
                    <th className="px-3 py-2 font-semibold text-muted-foreground w-20">Qty</th>
                    <th className="px-3 py-2 font-semibold text-muted-foreground w-32">Unit (KES)</th>
                    <th className="px-3 py-2 font-semibold text-muted-foreground w-32 text-right">Line total</th>
                    <th className="px-3 py-2 w-10" />
                  </tr>
                </thead>
                <tbody>
                  {editModal.items.map((item, index) => (
                    <tr key={index} className="border-t border-border">
                      <td className="px-3 py-2">
                        <input
                          value={item.description}
                          onChange={(e) => updateEditItem(index, { description: e.target.value })}
                          placeholder="e.g. Accommodation and meals"
                          className="w-full bg-surface border border-border rounded-lg p-2 text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={item.quantity}
                          onChange={(e) => updateEditItem(index, { quantity: e.target.value })}
                          className="w-full bg-surface border border-border rounded-lg p-2 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={item.unitPriceKES}
                          onChange={(e) => updateEditItem(index, { unitPriceKES: e.target.value })}
                          className="w-full bg-surface border border-border rounded-lg p-2 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {money((Number(item.quantity) || 1) * (Number(item.unitPriceKES) || 0))}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          title="Remove charge"
                          onClick={() =>
                            setEditModal((current) =>
                              current
                                ? { ...current, items: current.items.filter((_, i) => i !== index) }
                                : current,
                            )
                          }
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <button
                type="button"
                onClick={() =>
                  setEditModal((current) =>
                    current ? { ...current, items: [...current.items, emptyItem()] } : current,
                  )
                }
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                <Plus className="w-3.5 h-3.5" /> Add charge
              </button>
              <label className="block text-xs">
                <span className="block font-semibold text-foreground mb-1.5">Discount (KES)</span>
                <input
                  value={editModal.discount}
                  onChange={(e) => setEditModal({ ...editModal, discount: e.target.value })}
                  className="w-32 bg-surface border border-border rounded-xl p-2.5 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="block font-semibold text-foreground mb-1.5">Due date</span>
                <input
                  type="date"
                  value={editModal.dueDate}
                  onChange={(e) => setEditModal({ ...editModal, dueDate: e.target.value })}
                  className="bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                />
              </label>
            </div>

            <div className="rounded-xl border border-border bg-surface-subtle p-4 space-y-3">
              <div>
                <h4 className="text-xs font-semibold text-foreground">Payment details</h4>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  What is printed on the invoice. Only the chosen channel is printed. The M-Pesa
                  paybill is fixed; bank details are typed, because they are the ones that differ
                  per bill. Either way the account number is what a payer quotes, and a payment
                  quoted against it settles this invoice.
                </p>
              </div>
              <div>
                <span className="block font-semibold text-foreground mb-1.5">How the payer will pay</span>
                <div className="inline-flex rounded-xl border border-border overflow-hidden">
                  {(
                    [
                      ['MPESA', 'M-Pesa'],
                      ['BANK', 'Bank'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setEditModal({ ...editModal, payMethod: value })}
                      className={`px-4 py-2 text-xs font-semibold transition ${
                        editModal.payMethod === value
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-foreground hover:bg-surface-subtle'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="block font-semibold text-foreground mb-1.5">
                    Account number
                    <span className="ml-1 font-normal text-muted-foreground">(assigned automatically)</span>
                  </span>
                  <input
                    value={editModal.paymentCode}
                    onChange={(e) => setEditModal({ ...editModal, paymentCode: e.target.value })}
                    placeholder="Assigned on save"
                    className="w-full bg-background border border-border rounded-xl p-2.5 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                  />
                </label>
                {editModal.payMethod === 'MPESA' ? (
                  <div className="block text-xs">
                    <span className="block font-semibold text-foreground mb-1.5">
                      M-Pesa Paybill
                      <span className="ml-1 font-normal text-muted-foreground">(fixed)</span>
                    </span>
                    <div className="w-full bg-surface-subtle border border-border rounded-xl p-2.5 font-mono text-xs text-foreground">
                      {MPESA_PAYBILL}
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      Every M-Pesa payment goes to this paybill. It never changes.
                    </p>
                  </div>
                ) : (
                  <>
                    <label className="block text-xs">
                      <span className="block font-semibold text-foreground mb-1.5">Bank</span>
                      <input
                        value={editModal.bankName}
                        onChange={(e) => setEditModal({ ...editModal, bankName: e.target.value })}
                        placeholder="e.g. Equity Bank"
                        className="w-full bg-background border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="block font-semibold text-foreground mb-1.5">Bank account number</span>
                      <input
                        value={editModal.bankAccountNumber}
                        onChange={(e) =>
                          setEditModal({ ...editModal, bankAccountNumber: e.target.value })
                        }
                        placeholder="0100 1234 5678"
                        className="w-full bg-background border border-border rounded-xl p-2.5 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                      />
                    </label>
                  </>
                )}
              </div>
            </div>

            {(() => {
              const subtotal = editModal.items.reduce(
                (sum, item) => sum + (Number(item.quantity) || 1) * (Number(item.unitPriceKES) || 0),
                0,
              );
              const discount = Math.min(subtotal, Math.max(0, Number(editModal.discount) || 0));
              return (
                <div className="flex justify-end gap-6 text-xs">
                  <span className="text-muted-foreground">
                    Subtotal <span className="font-mono text-foreground">{money(subtotal)}</span>
                  </span>
                  <span className="text-muted-foreground">
                    Discount <span className="font-mono text-foreground">-{money(discount)}</span>
                  </span>
                  <span className="font-semibold text-primary">
                    Total <span className="font-mono">{money(subtotal - discount)}</span>
                  </span>
                </div>
              );
            })()}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="px-4 py-2.5 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleUpdateInvoice()}
                disabled={editModal.saving}
                className="flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary-hover transition-all disabled:opacity-60"
              >
                {editModal.saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Save invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {sendModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-serif text-lg font-bold text-foreground">Send invoice on WhatsApp</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {pick(sendModal.invoice, 'invoiceNumber', 'invoice_number')} ·{' '}
                  {money(pick(sendModal.invoice, 'totalAmountKES', 'total_amount'))}
                </p>
              </div>
              <button type="button" onClick={() => setSendModal(null)}>
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>
            <label className="block text-xs">
              <span className="block font-semibold text-foreground mb-1.5">Client WhatsApp number</span>
              <input
                autoFocus
                value={sendModal.recipient}
                onChange={(e) => setSendModal({ ...sendModal, recipient: e.target.value })}
                placeholder="0712345678"
                className="w-full bg-surface border border-border rounded-xl p-2.5 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
              />
            </label>
            <p className="text-[10px] text-muted-foreground">
              The generated PDF is attached as a real WhatsApp document. Delivery is logged with the
              gateway result.
            </p>
            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={busy || !sendModal.recipient.trim()}
              className="w-full flex items-center justify-center gap-2 py-3 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary-hover transition-all disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send PDF
            </button>
          </div>
        </div>
      )}

      {stkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-serif text-lg font-bold text-foreground">Pay with M-Pesa</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {pick(stkModal.invoice, 'invoiceNumber', 'invoice_number')} · balance{' '}
                  {money(stkModal.startingBalanceKES)}
                </p>
              </div>
              <button type="button" onClick={closeStkModal} aria-label="Close payment dialog">
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>

            {stkModal.phase === 'form' && (
              <>
                <label className="block text-xs">
                  <span className="block font-semibold text-foreground mb-1.5">
                    Client M-Pesa number
                  </span>
                  <input
                    autoFocus
                    value={stkModal.phoneNumber}
                    onChange={(e) => patchStk({ phoneNumber: e.target.value })}
                    placeholder="0712345678"
                    className="w-full bg-surface border border-border rounded-xl p-2.5 font-mono text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="block font-semibold text-foreground mb-1.5">Amount (KES)</span>
                  <input
                    type="number"
                    min="1"
                    value={stkModal.amountKES}
                    onChange={(e) => patchStk({ amountKES: e.target.value })}
                    className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none"
                  />
                </label>
                <p className="text-[10px] text-muted-foreground">
                  A real Safaricom STK prompt is sent to this phone. Keep this window open after
                  sending; it will confirm when payment is received. Do not record the payment
                  manually as well.
                </p>
                <button
                  type="button"
                  onClick={handleTriggerStk}
                  disabled={!stkModal.phoneNumber.trim() || !Number(stkModal.amountKES)}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary-hover transition-all disabled:opacity-60"
                >
                  <Smartphone className="w-4 h-4" />
                  Send STK Push
                </button>
              </>
            )}

            {(stkModal.phase === 'sending' || stkModal.phase === 'pending') && (
              <div className="flex flex-col items-center text-center gap-3 py-5">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
                <div>
                  <p className="text-sm font-bold text-foreground">
                    {stkModal.phase === 'sending'
                      ? 'Sending STK Push…'
                      : 'Waiting for payment confirmation…'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">{stkModal.message}</p>
                </div>
                {stkModal.phase === 'pending' && (
                  <>
                    <p className="text-[10px] text-muted-foreground">
                      Keep this window open. The invoice will update automatically once payment is
                      confirmed.
                    </p>
                    {stkModal.checkoutRequestId && (
                      <p className="text-[10px] font-mono text-muted-foreground break-all">
                        ID: {stkModal.checkoutRequestId}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {stkModal.phase === 'success' && (
              <div className="flex flex-col items-center text-center gap-3 py-5">
                <CheckCircle2 className="w-10 h-10 text-success" />
                <div>
                  <p className="text-sm font-bold text-foreground">Payment confirmed</p>
                  <p className="text-xs text-muted-foreground mt-1">{stkModal.message}</p>
                </div>
                <button
                  type="button"
                  onClick={closeStkModal}
                  className="w-full py-3 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary-hover transition-all"
                >
                  Done
                </button>
              </div>
            )}

            {stkModal.phase === 'error' && (
              <div className="flex flex-col items-center text-center gap-3 py-5">
                <AlertCircle className="w-9 h-9 text-destructive" />
                <div>
                  <p className="text-sm font-bold text-foreground">Payment not confirmed</p>
                  <p className="text-xs text-muted-foreground mt-1">{stkModal.message}</p>
                </div>
                <div className="flex w-full gap-2">
                  {stkModal.retryable && (
                    <button
                      type="button"
                      onClick={() => {
                        stkCancelledRef.current = false;
                        patchStk({ phase: 'form', message: undefined, retryable: false });
                      }}
                      className="flex-1 py-3 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary-hover transition-all"
                    >
                      Try again
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeStkModal}
                    className="flex-1 py-3 border border-border rounded-xl text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-surface-subtle transition-all"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
