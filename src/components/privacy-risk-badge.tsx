"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { PrivacyRisk, PrivacyRiskLevel } from "@/lib/privacy-risk";

// 낮음=녹색, 중간=주황색, 높음=빨간색(석한 요청, 2026-12-03). 색만으로 구분하지 않도록 글자도 함께 보여 준다.
const STYLE: Record<PrivacyRiskLevel, string> = {
  low: "border-green-600/40 bg-green-500/10 text-green-700 dark:border-green-400/40 dark:text-green-400",
  medium:
    "border-orange-600/40 bg-orange-500/10 text-orange-700 dark:border-orange-400/40 dark:text-orange-400",
  high: "border-red-600/40 bg-red-500/10 text-red-700 dark:border-red-400/40 dark:text-red-400",
};

export function PrivacyRiskBadge({ level }: { level: PrivacyRiskLevel }) {
  const t = useTranslations("PrivacyRisk");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold",
        STYLE[level],
      )}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {t(level)}
    </span>
  );
}

/** 등급 옆에 붙이는 한 줄 이유 — 어떤 정보가 확인됐는지(또는 확인되지 않았는지). */
export function PrivacyRiskReasonText({ risk }: { risk: PrivacyRisk }) {
  const t = useTranslations("PrivacyRisk");
  if (risk.reasons.length === 0) return <>{t("none")}</>;
  const items = risk.reasons.map((r) => t(r)).join(t("separator"));
  return <>{t("includes", { items })}</>;
}
