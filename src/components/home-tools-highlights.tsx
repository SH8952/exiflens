import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { HomeSectionCta } from "@/components/home-section-cta";
import { getLiveTools } from "@/lib/tools-roster";
import { ToolCardImage } from "@/components/tools/tool-card-image";

/**
 * Homepage "사진 도구" highlights section — lists every live /tools
 * calculator (name + real one-line description, server-rendered so it's
 * fully crawlable) directly on the homepage with a deep link into
 * `/tools/[slug]`, plus a link to the full `/tools` hub.
 *
 * Two reasons this exists, both from the user directly:
 *  1. Desktop visitors who never open the header's "도구" menu have no way
 *     of knowing these calculators exist at all — surfacing them on the
 *     homepage itself is the fix.
 *  2. Google evaluates the homepage's own crawlable text/link richness when
 *     deciding whether a site is worth indexing well (same rationale as
 *     `home-guide-highlights.tsx`, added for AdSense re-review) — nine
 *     extra internal links plus real descriptive text on the homepage helps
 *     make the case that this is a substantial, content-rich site.
 *
 * Reuses `tools-roster.ts` (the same roster the /tools hub itself is built
 * from) as the single source of truth, so a new tool shipping there is
 * automatically picked up here too without any homepage-specific edit.
 */
// 2026-12-01 홈에는 전체가 아니라 9개만 무작위로 보인다(PC 3열×3줄, 모바일·태블릿 3열×2줄 = 앞의 6개). 가이드·FAQ 카드와 같이
// 홈이 다시 만들어질 때마다(1시간 단위 ISR) 새로 뽑힌다. 나머지 도구는 "도구 전체 보기"와 /tools 허브에서 본다.
const HOME_TOOLS_COUNT = 9;
const HOME_TOOLS_VISIBLE_BELOW_LG = 6;

function pickRandom<T>(items: T[], count: number): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

export async function HomeToolsHighlights() {
  const t = await getTranslations("ToolsHub");
  const tHome = await getTranslations("Home");
  const liveTools = pickRandom(getLiveTools(), HOME_TOOLS_COUNT);

  if (liveTools.length === 0) return null;

  return (
    <section className="flex flex-col gap-4 border-t border-border pt-10">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight">
          {tHome("toolsHighlightsTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {tHome("toolsHighlightsSubtitle")}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {liveTools.map((tool, idx) => (
          <Link
            key={tool.slug}
            href={`/tools/${tool.slug}`}
            className={`group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition hover:border-foreground/30 ${
              idx >= HOME_TOOLS_VISIBLE_BELOW_LG ? "max-lg:hidden" : ""
            }`}
          >
            <ToolCardImage
              slug={tool.slug}
              alt={t(`tools.${tool.slug}.name`)}
              sizes="(min-width: 1024px) 384px, 33vw"
            />
            <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-2 text-center sm:items-stretch sm:justify-start sm:p-4 sm:text-left">
              <h3 className="text-xs font-semibold leading-snug tracking-tight group-hover:underline sm:text-base">
                {t(`tools.${tool.slug}.name`)}
              </h3>
              <p className="hidden text-sm text-muted-foreground sm:block">
                {t(`tools.${tool.slug}.description`)}
              </p>
            </div>
          </Link>
        ))}
      </div>

      <HomeSectionCta href="/tools" label={tHome("toolsHighlightsCta")} />
    </section>
  );
}
