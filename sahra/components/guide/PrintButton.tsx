"use client";

import { Button } from "@/components/ui";

/** Opens the browser's print dialog (the guide fits one sheet). */
export function PrintButton({ label }: { label: string }) {
  return (
    <Button tone="paper" size="md" className="self-start print:hidden" onClick={() => window.print()} data-testid="guide-print">
      {label}
    </Button>
  );
}
