'use client';

import React from 'react';

import { inputClass, labelClass } from './ProgrammeFormStyles';

export type PaymentBasis = 'CASH' | 'DISCOUNT';

interface ProgrammePaymentPricingProps {
  basis: PaymentBasis;
  discountPercent: string;
  baseTotal: number;
  payableTotal: number;
  onBasisChange: (basis: PaymentBasis) => void;
  onDiscountChange: (percent: string) => void;
  outpatient?: boolean;
}

export type PaymentMethod = 'MPESA' | 'CASH' | 'INSURANCE';

const PAYMENT_METHOD_OPTIONS: Array<{ value: PaymentMethod; label: string; hint: string }> = [
  { value: 'MPESA', label: 'M-Pesa', hint: 'Paid by M-Pesa to the Calyvia payment channel.' },
  { value: 'CASH', label: 'Cash', hint: 'Paid in cash at reception.' },
  { value: 'INSURANCE', label: 'Insurance', hint: 'Settled by the client’s insurer.' },
];

interface ProgrammePaymentMethodPickerProps {
  method: string;
  insurerName: string;
  insurancePolicyNumber: string;
  onMethodChange: (method: PaymentMethod) => void;
  onInsurerChange: (value: string) => void;
  onPolicyChange: (value: string) => void;
}

/** How the monthly instalments will be paid: M-Pesa, cash or insurance. */
export const ProgrammePaymentMethodPicker: React.FC<ProgrammePaymentMethodPickerProps> = ({
  method,
  insurerName,
  insurancePolicyNumber,
  onMethodChange,
  onInsurerChange,
  onPolicyChange,
}) => (
  <div className="rounded-xl border border-border bg-surface-subtle p-3 space-y-3">
    <div>
      <p className="text-[11px] font-semibold text-foreground">
        Payment method <span className="text-destructive">*</span>
      </p>
      <p className="text-[10px] text-muted-foreground">How the client will pay the monthly instalments.</p>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
  outpatient = false,
}) => (
  <div className="rounded-xl border border-border bg-surface-subtle p-3 space-y-3">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <div>
        <p className="text-[11px] font-semibold text-foreground">Monthly pricing</p>
        <p className="text-[10px] text-muted-foreground">
          Prefilled from the three-month Rehabilitation schedule. Keep the standard price or apply a
          percentage discount.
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

    {outpatient && (
      <p className="text-[10px] text-muted-foreground">
        Outpatient pricing is not loaded yet, so edit the instalment amounts manually.
      </p>
    )}
  </div>
);
