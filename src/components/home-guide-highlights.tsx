import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { HomeSectionCta } from "@/components/home-section-cta";
import type { Locale } from "@/i18n/routing";
import { getAllGuidesMeta, getGuideImageAlt } from "@/lib/guides";

/**
 * Homepage "가이드 하이라이트" card section — surfaces a few guide articles
 * (title + excerpt + cover image) directly on the homepage with a deep link
 * into `/guides/[slug]`, and a link to the full `/guides` index.
 *
 * Added for AdSense re-review: the review bot evaluates the homepage's own
 * crawlable text/link richness, and previously nothing on the homepage
 * pointed at the long-form guide content that already exists — see
 * `claude/adsense-rejection-response-and-contact-page-handoff.md`.
 *
 * The 6 guides shown are chosen at random on every request (this route is
 * already dynamically rendered per-request, not statically generated), so
 * repeat visitors see a different sample each time instead of always the
 * same 3 most-recent guides — spreads discovery across the whole guide
 * catalog rather than only ever spotlighting the newest posts.
 */
function pickRandomGuides<T>(items: T[], count: number): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

export async function HomeGuideHighlights({ locale }: { locale: string }) {
  const t = await getTranslations("Home");
  const tGuides = await getTranslations("Guides");
  const guides = pickRandomGuides(getAllGuidesMeta(locale as Locale), 6);

  if (guides.length === 0) return null;

  return (
    <section className="flex flex-col gap-4 border-t border-border pt-10">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight">
          {t("guideHighlightsTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("guideHighlightsSubtitle")}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {guides.map((guide) => (
          <Link
            key={guide.slug}
            href={`/guides/${guide.slug}`}
            className="group flex flex-col gap-2 rounded-xl border border-border bg-card p-3 transition hover:border-foreground/30 sm:gap-3 sm:p-4"
          >
            {guide.image ? (
              <div className="relative aspect-[16/9] overflow-hidden rounded-lg bg-muted">
                <Image
                  src={guide.image}
                  alt={getGuideImageAlt(locale as Locale, guide.image, guide.title)}
                  fill
                  sizes="(min-width: 640px) 33vw, 50vw"
                  className="object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
            ) : null}
            <div className="flex flex-col gap-1.5">
              <h3 className="line-clamp-4 text-[15px] font-semibold leading-snug tracking-tight group-hover:underline sm:line-clamp-none sm:text-base">
                {guide.title}
              </h3>
              <p className="line-clamp-2 text-[13px] text-muted-foreground sm:line-clamp-3 sm:text-sm">
                {guide.description}
              </p>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {tGuides("readingTime", { minutes: guide.readingMinutes })}
              </span>
            </div>
          </Link>
        ))}
      </div>

      <HomeSectionCta href="/guides" label={t("guideHighlightsCta")} />
    </section>
  );
}
