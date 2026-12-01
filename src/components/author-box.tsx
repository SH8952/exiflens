import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { isBlogLocale } from "@/lib/blog";

/**
 * 가이드·블로그 하단 글쓴이 박스 (2026-12-01).
 * - 이름·장비는 소개 페이지(About)와 같은 사실만 쓴다.
 * - "사진을 직접 촬영했다"는 문구는 블로그 글(variant="blog")에만 쓴다. 가이드 대표 이미지는
 *   Unsplash 사진이 섞여 있어 가이드 박스에는 넣지 않는다.
 */
export async function AuthorBox({
  locale,
  variant,
}: {
  locale: string;
  variant: "guide" | "blog";
}) {
  const t = await getTranslations({ locale, namespace: "AuthorBox" });
  return (
    <aside
      aria-label={t("title")}
      className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-5 shadow-sm"
    >
      <p className="text-xs font-medium text-muted-foreground">{t("title")}</p>
      <p className="text-base font-semibold tracking-tight">
        <Link href="/about" rel="author" className="hover:underline">
          {t("name")}
        </Link>
      </p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {variant === "blog" ? t("bodyBlog") : t("bodyGuide")}
      </p>
      <p className="text-sm text-muted-foreground">{t("gear")}</p>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link href="/about" className="font-medium text-primary hover:underline">
          {t("aboutLink")}
        </Link>
        {variant === "guide" && isBlogLocale(locale) ? (
          <Link href="/blog" className="font-medium text-primary hover:underline">
            {t("blogLink")}
          </Link>
        ) : null}
      </p>
    </aside>
  );
}
