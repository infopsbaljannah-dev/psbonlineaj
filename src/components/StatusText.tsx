import React from 'react';
import { CheckCircle2, Clock, FileWarning, XCircle } from 'lucide-react';
import type { PaymentStatus, RegistrationStatus } from '../types/psb';
import { getPaymentStatusLabel, getRegistrationStatusLabel } from '../utils/psbLogic';

export function PaymentStatusIndicator({ status }: { status: PaymentStatus }) {
  const label = getPaymentStatusLabel(status);
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'pending_verification') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-400">
      <FileWarning className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function RegistrationStatusIndicator({ status }: { status: RegistrationStatus }) {
  const label = getRegistrationStatusLabel(status);
  if (status === 'verified' || status === 'accepted') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
      <Clock className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
