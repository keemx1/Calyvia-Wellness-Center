'use client';

import React from 'react';

import { formatKES, MPESA_PAYBILL, type PaymentSchedule, type ProgrammePackage } from '@calyvia/shared';

import { inputClass, labelClass } from './ProgrammeFormStyles';

export type PaymentBasis = 'CASH' | 'DISCOUNT';

interface ProgrammePaymentPricingProps {
  basis: PaymentBasis;
  discountPercent: string;
  baseTotal: number;
  payableTotal: number;
  onBasisChange: (basis: PaymentBasis) => void;
  onDiscountChange: (percent: string) => void;
  unpriced?: boolean;
}

export type PaymentMethod = 'MPESA' | 'BANK' | 'CASH' | 'INSURANCE';

const PAYMENT_METHOD_OPTIONS: Array<{ value: PaymentMethod; label: string; hint: string }> = [
  { value: 'MPESA', label: 'M-Pesa', hint: 'Paid by M-Pesa to the Calyvia paybill.' },
  { value: 'BANK', label: 'Bank', hint: 'Paid by bank transfer to the Calyvia account.' },
  { value: 'CASH', label: 'Cash', hint: 'Paid in cash at reception.' },
  { value: 'INSURANCE', label: 'Insurance', hint: 'Settled by the client’s insurer.' },
];

interface ProgrammePaymentMethodPickerProps {
  method: string;
  insurerName: string;
  insurancePolicyNumber: string;
  bankName: string;
  bankAccountNumber: string;
  onMethodChange: (method: PaymentMethod) => void;
  onInsurerChange: (value: string) => void;
  onPolicyChange: (value: string) => void;
  onBankNameChange: (value: string) => void;
  onBankAccountChange: (value: string) => void;
}

/**
 * How the monthly instalments will be paid: M-Pesa, bank, cash or insurance.
 *
 * The M-Pesa paybill is fixed and printed here rather than asked for, so the
 * figure on the agreement and on the invoice can never drift from the paybill
 * money is actually sent to. Bank details are typed, because they are the ones
 * that differ per agreement.
 */
export const ProgrammePaymentMethodPicker: React.FC<ProgrammePaymentMethodPickerProps> = ({
  method,
  insurerName,
  insurancePolicyNumber,
  bankName,
  bankAccountNumber,
  onMethodChange,
  onInsurerChange,
  onPolicyChange,
  onBankNameChange,
  onBankAccountChange,
}) => (
  <div className="rounded-xl border border-border bg-surface-subtle p-3 space-y-3">
    <div>
      <p className="text-[11px] font-semibold text-foreground">
        Payment method <span className="text-destructive">*</span>
      </p>
      <p className="text-[10px] text-muted-foreground">How the client will pay the monthly instalments.</p>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
      {PAYMENT_METHOD_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onMethodChange(option.value)}
          className={`text-left rounded-xl border p-3 transition ${
            method === option.value
              ? 'border-primary bg-primary/5'
              : 'border-border bg-surface hover:border-primary/40'
          }`}
        >
          <span className="block text-xs font-semibold text-foreground">{option.label}</span>
          <span className="block text-[10px] text-muted-foreground mt-0.5">{option.hint}</span>
        </button>
      ))}
    </div>
    {method === 'MPESA' && (
      <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5">
        <p className="text-[11px] font-semibold text-foreground">
          Pay to M-Pesa Paybill <span className="font-mono">{MPESA_PAYBILL}</span>
        </p>
        <p className="text-[10px] text-muted-foreground mt-0.5">
          The same paybill is printed on this agreement and on every invoice. The account number to
          quote is printed on the invoice.
        </p>
      </div>
    )}
    {method === 'BANK' && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>
            Bank <span className="text-destructive">*</span>
          </label>
          <input
            className={inputClass}
            placeholder="e.g. Equity Bank"
            value={bankName}
            onChange={(event) => onBankNameChange(event.target.value)}
          />
        </div>
        <div>
          <label className={labelClass}>
            Bank account number <span className="text-destructive">*</span>
          </label>
          <input
            className={`${inputClass} font-mono`}
            placeholder="0100 1234 5678"
            value={bankAccountNumber}
            onChange={(event) => onBankAccountChange(event.target.value)}
          />
        </div>
      </div>
    )}
    {method === 'INSURANCE' && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>
            Insurer <span className="text-destructive">*</span>
          </label>
          <input
            className={inputClass}
            placeholder="e.g. Jubilee Insurance"
            value={insurerName}
            onChange={(event) => onInsurerChange(event.target.value)}
          />
        </div>
        <div>
          <label className={labelClass}>
            Policy / member number <span className="text-destructive">*</span>
          </label>
          <input
            className={`${inputClass} font-mono`}
            value={insurancePolicyNumber}
            onChange={(event) => onPolicyChange(event.target.value)}
          />
        </div>
      </div>
    )}
  </div>
);

const money = (amount: number) => amount.toLocaleString('en-KE');

/**
 * Cash vs percentage discount control for the monthly Payment Agreement.
 * The parent owns the recalculation so the printed instalments, the stored
 * form data and the generated PDF always agree.
 */
export const ProgrammePaymentPricing: React.FC<ProgrammePaymentPricingProps> = ({
  basis,
  discountPercent,
  baseTotal,
  payableTotal,
  onBasisChange,
  onDiscountChange,
  unpriced = false,
}) => (
  <div className="rounded-xl border border-border bg-surface-subtle p-3 space-y-3">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <div>
        <p className="text-[11px] font-semibold text-foreground">Monthly pricing</p>
        <p className="text-[10px] text-muted-foreground">
          Prefilled from the published schedule for the selected package. Keep the standard price or
          apply a percentage discount.
        </p>
      </div>
      <div className="inline-flex p-1 rounded-xl border border-border bg-surface shrink-0">
        {(['CASH', 'DISCOUNT'] as PaymentBasis[]).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onBasisChange(option)}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-semibold transition ${
              basis === option
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {option === 'CASH' ? 'Standard price' : '% Discount'}
          </button>
        ))}
      </div>
    </div>

    {basis === 'DISCOUNT' && (
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className={labelClass}>Discount %</label>
          <input
            type="number"
            min={0}
            max={100}
            step={0.5}
            className={`${inputClass} w-28`}
            value={discountPercent}
            placeholder="0"
            onChange={(event) => onDiscountChange(event.target.value)}
          />
        </div>
        <p className="text-[10px] text-muted-foreground pb-2">
          Applied equally to all three monthly instalments.
        </p>
      </div>
    )}

    {baseTotal > 0 && (
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
        <span>
          Base total: <span className="font-semibold text-foreground">KES {money(baseTotal)}</span>
        </span>
        {basis === 'DISCOUNT' && (
          <span>
            Discount:{' '}
            <span className="font-semibold text-foreground">
              KES {money(baseTotal - payableTotal)}
            </span>
          </span>
        )}
        <span>
          Payable: <span className="font-semibold text-primary">KES {money(payableTotal)}</span>
        </span>
      </div>
    )}

    {unpriced && (
      <p className="text-[10px] text-destructive">
        No published tariff exists for this programme, mode and payment method yet, so the agreement
        cannot be issued.
      </p>
    )}
  </div>
);

interface ProgrammeScheduleBreakdownProps {
  packages: ProgrammePackage[];
  selectedId: string;
  schedule: PaymentSchedule | null;
  onSelect: (packageId: string) => void;
}

/**
 * The published package being charged and every service in it, period by
 * period. The invoice and the payment agreement use exactly these lines.
 */
export const ProgrammeScheduleBreakdown: React.FC<ProgrammeScheduleBreakdownProps> = ({
  packages,
  selectedId,
  schedule,
  onSelect,
}) => {
  if (!packages.length) return null;
  return (
    <div className="rounded-xl border border-border bg-surface-subtle p-3 space-y-3">
      <div>
        <label className={labelClass}>
          Charged package <span className="text-destructive">*</span>
        </label>
        <select
          className={inputClass}
          value={selectedId}
          onChange={(event) => onSelect(event.target.value)}
        >
          {packages.map((pkg) => (
            <option key={pkg.id} value={pkg.id}>
              {pkg.name} - {pkg.detail}
            </option>
          ))}
        </select>
      </div>

      {schedule && (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full text-left text-[11px]">
            <tbody className="divide-y divide-border">
              {schedule.periods.map((period) => (
                <React.Fragment key={period.label}>
                  <tr className="bg-surface-elevated">
                    <td className="px-3 py-2 font-semibold text-foreground" colSpan={3}>
                      {period.label}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-foreground">
                      {formatKES(period.baseKES)}
                    </td>
                  </tr>
                  {period.lines.map((item, index) => (
                    <tr key={`${period.label}-${index}`}>
                      <td className="px-3 py-1.5 pl-6 text-muted-foreground">{item.description}</td>
                      <td className="px-3 py-1.5 text-right text-muted-foreground w-12">{item.quantity}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-muted-foreground w-24">
                        {formatKES(item.unitPriceKES)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono text-foreground w-24">
                        {formatKES(item.quantity * item.unitPriceKES)}
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
              <tr className="bg-surface-elevated">
                <td className="px-3 py-2 font-semibold text-foreground" colSpan={3}>
                  Total ({schedule.periods.length} period{schedule.periods.length === 1 ? '' : 's'})
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold text-foreground">
                  {formatKES(schedule.baseTotalKES)}
                </td>
              </tr>
              {schedule.discountKES > 0 && (
                <tr>
                  <td className="px-3 py-2 text-muted-foreground" colSpan={3}>
                    Discount ({schedule.discountPercent}%)
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                    -{formatKES(schedule.discountKES)}
                  </td>
                </tr>
              )}
              <tr>
                <td className="px-3 py-2 font-semibold text-primary" colSpan={3}>
                  Payable
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold text-primary">
                  {formatKES(schedule.payableTotalKES)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
