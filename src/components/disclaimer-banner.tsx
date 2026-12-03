import { Info } from "lucide-react";

export function DisclaimerBanner() {
  return (
    <div role="note" className="sticky top-0 z-50 border-b border-border bg-warning-bg text-warning-fg">
      <div className="mx-auto flex max-w-4xl items-start gap-2 px-4 py-2 text-base">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>Educational support, not medical diagnosis or treatment. Always discuss results with a doctor.</p>
      </div>
    </div>
  );
}
