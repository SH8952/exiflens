import { routing, type Locale } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo";
import { getAllGuidesMeta } from "@/lib/guides";

/**
 * 가이드 보조 사이트맵 (/sitemap-guides.xml).
 *
 * 전체 사이트맵(/sitemap.xml)은 그대로 두고, 가이드 글(4개 언어)만 따로 모은 진단용
 * 사이트맵이다. 구글 서치 콘솔에 별도로 제출하면 "가이드"의 발견·색인 수를 다른
 * 유형(도구·블로그)과 분리해서 볼 수 있다. 전체 사이트맵과 주소가 겹쳐도 문제 없다.
 * lastmod 는 글 frontmatter 의 실제 날짜(updatedAt 우선)만 사용한다.
 */
export const dynamic = "force-static";

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function GET(): Response {
  const entries: string[] = [];
  for (const locale of routing.locales) {
    entries.push(`<url><loc>${escapeXml(`${SITE_URL}/${locale}/guides`)}</loc></url>`);
    for (const guide of getAllGuidesMeta(locale as Locale)) {
      const d = new Date(guide.updatedAt ?? guide.publishedAt);
      const lastmod = Number.isNaN(d.getTime()) ? "" : `<lastmod>${d.toISOString()}</lastmod>`;
      entries.push(
        `<url><loc>${escapeXml(`${SITE_URL}/${locale}/guides/${guide.slug}`)}</loc>${lastmod}</url>`,
      );
    }
  }
  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    entries.join("\n") +
    `\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
