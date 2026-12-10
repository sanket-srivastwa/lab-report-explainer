import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

/**
 * Full-screen black stage for guided flows. Content uses the dark palette whatever the app theme,
 * and each step (pass a changing `stepKey`) rises from behind with a short animation.
 * Built on Radix Dialog for focus trapping, Escape to close and screen-reader labelling.
 */
export function ImmersiveShell({ title, description, stepKey, progress, onClose, closeLabel = "Close", children, footer }: {
  title: string; description?: string; stepKey: string | number;
  /** 0–1; shown as a thin bar at the top. */
  progress?: number | undefined;
  /** Omit to make the flow required (no close button, Escape does nothing). */
  onClose?: (() => void) | undefined; closeLabel?: string;
  children: ReactNode; footer?: ReactNode;
}) {
  return <DialogPrimitive.Root open onOpenChange={o => { if (!o) onClose?.(); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="dark fixed inset-0 z-50 bg-black animate-backdrop-in" />
      <DialogPrimitive.Content
        className="dark fixed inset-0 z-50 flex flex-col overflow-y-auto bg-black text-foreground outline-none"
        onEscapeKeyDown={e => { if (!onClose) e.preventDefault(); }}
        onPointerDownOutside={e => e.preventDefault()}
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        {/* Slow-moving glow behind the content. */}
        <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="animate-glow-drift absolute left-1/2 top-1/3 size-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,oklch(0.55_0.12_190/0.35),transparent_65%)] blur-2xl" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[radial-gradient(ellipse_at_bottom,oklch(0.45_0.09_220/0.25),transparent_70%)]" />
        </div>
        {progress != null && <div className="fixed inset-x-0 top-0 z-10 h-1 bg-white/10" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <div className="h-full bg-primary transition-[width] duration-500" style={{ width: `${Math.max(2, Math.min(100, progress * 100))}%` }} />
        </div>}
        <div className="relative z-10 flex items-center justify-between gap-3 px-5 pt-5 sm:px-8">
          <div>
            <DialogPrimitive.Title className="text-sm font-medium uppercase tracking-[0.18em] text-primary">{title}</DialogPrimitive.Title>
            {description && <DialogPrimitive.Description className="text-sm text-muted-foreground">{description}</DialogPrimitive.Description>}
          </div>
          {onClose && <DialogPrimitive.Close className="inline-flex size-11 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary" aria-label={closeLabel}><X className="size-5" aria-hidden /></DialogPrimitive.Close>}
        </div>
        <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 py-10 sm:px-8">
          <div key={stepKey} className="animate-emerge">{children}</div>
        </div>
        {footer && <div className="relative z-10 mx-auto w-full max-w-2xl px-5 pb-8 sm:px-8">{footer}</div>}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
