import { Banknote, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { LandDealStatus } from '../types';
import { LAND_DEAL_STATUS_LABEL } from '../types';

interface LandDealStatusBadgeProps {
  status: LandDealStatus;
}

const STATUS_STYLE: Record<LandDealStatus, string> = {
  negotiating: 'border-sky-200 bg-sky-50 text-sky-800',
  deposited: 'border-amber-200 bg-amber-50 text-amber-800',
  transferred: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  cancelled: 'border-red-200 bg-red-50 text-red-700',
};

const STATUS_ICON: Record<LandDealStatus, typeof Clock> = {
  negotiating: Clock,
  deposited: Banknote,
  transferred: CheckCircle2,
  cancelled: XCircle,
};

export default function LandDealStatusBadge({ status }: LandDealStatusBadgeProps) {
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}
    >
      <Icon size={13} aria-hidden />
      {LAND_DEAL_STATUS_LABEL[status]}
    </span>
  );
}
