'use client';

import React from 'react';
import { ExternalLink } from 'lucide-react';

/** Public page holding the full Rules and Regulations / Terms and Conditions. */
export const TERMS_PAGE_HREF = '/terms-and-conditions';

interface RulesAcceptanceProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * The client must tick acceptance before the admission can continue. The full
 * rules are long, so they open on their own page rather than inside the wizard.
 */
export const RulesAcceptance: React.FC<RulesAcceptanceProps> = ({ checked, onChange }) => (
  <div className="rounded-2xl border border-border bg-surface-subtle p-4 space-y-3">
    <label className="flex items-start gap-3 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 w-4 h-4 accent-primary"
      />
      <span className="text-xs text-foreground leading-relaxed">
        The client has read, understood and accepts the Calyvia Rules and Regulations and Terms and
        Conditions, and agrees to follow them while in care. <span className="text-destructive">*</span>
      </span>
    </label>
    <a
      href={TERMS_PAGE_HREF}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary underline underline-offset-2 hover:text-primary-hover"
    >
      Read the full Rules and Regulations
      <ExternalLink className="w-3 h-3" />
    </a>
  </div>
);
