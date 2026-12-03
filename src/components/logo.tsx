import { HeartPulse } from "lucide-react";

export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground ${className}`} aria-hidden>
      <HeartPulse className="size-[60%]" strokeWidth={2.25} />
    </span>
  );
}
