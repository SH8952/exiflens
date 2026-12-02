"use client";

import { useTranslations } from "next-intl";

const NOTE_KEYS = ["1", "2", "3", "4", "5", "6"] as const;

/** Collapsible shooting-safety and usage notes shown under the EXIF/ND section. */
export function NdSafetyNotes() {
  const t = useTranslations("Home");
  return (
    <details className="group rounded-xl border border-border bg-card px-5 py-3 text-sm">
      <summary className="cursor-pointer select-none font-medium marker:text-muted-foreground">
        {t("ndSafetyTitle")}
      </summary>
      <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-muted-foreground">
        {NOTE_KEYS.map((k) => (
          <li key={k}>{t(`ndSafety${k}`)}</li>
        ))}
      </ul>
    </details>
  );
}
