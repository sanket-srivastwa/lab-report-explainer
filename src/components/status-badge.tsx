import { AlertCircle, CheckCircle2, HelpCircle, OctagonAlert, type LucideIcon } from "lucide-react";
import { STATUS_LABEL, type ResultStatus } from "@/lib/result-status";

export const STATUS_STYLE: Record<ResultStatus, string> = {
  green: "bg-status-green-bg text-status-green-fg border-status-green-fg/25",
  yellow: "bg-status-yellow-bg text-status-yellow-fg border-status-yellow-fg/25",
  red: "bg-status-red-bg text-status-red-fg border-status-red-fg/30",
  needs_review: "bg-status-review-bg text-status-review-fg border-status-review-fg/20",
};

export const STATUS_ICON: Record<ResultStatus, LucideIcon> = {
  green: CheckCircle2,
  yellow: AlertCircle,
  red: OctagonAlert,
  needs_review: HelpCircle,
};

export function StatusBadge({ status, label }: { status: ResultStatus; label?: string }) {
  const Icon = STATUS_ICON[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-sm font-medium ${STATUS_STYLE[status]}`}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {label ?? STATUS_LABEL[status]}
    </span>
  );
}
