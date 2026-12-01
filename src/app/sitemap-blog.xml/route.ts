import { SITE_URL } from "@/lib/seo";
import { BLOG_LOCALES, getAllBlogMeta } from "@/lib/blog";

/**
 * 블로그 보조 사이트맵 (/sitemap-blog.xml).
 *
 * 전체 사이트맵(/sitemap.xml)은 그대로 두고, 블로그 목록·글(공개된 언어 전부)만
 * 따로 모은 진단용 사이트맵이다. 서치 콘솔에 별도로 제출하면 블로그의 색인 수를
 * 다른 유형과 분리해서 볼 수 있다. 예약 발행(미래 날짜 글 숨김)이 "요청 시점" 기준이라
 * /sitemap-priority.xml 과 같은 방식으로 요청마다 계산하고 CDN 에 1시간 캐시한다.
 */
export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function GET(): Response {
  const entries: string[] = [];
  for (const locale of BLOG_LOCALES) {
    const posts = getAllBlogMeta(locale);
    if (posts.length === 0) continue;
    const top = new Date(posts[0].updatedAt ?? posts[0].publishedAt);
    entries.push(
      `<url><loc>${escapeXml(`${SITE_URL}/${locale}/blog`)}</loc>` +
        (Number.isNaN(top.getTime()) ? "" : `<lastmod>${top.toISOString()}</lastmod>`) +
        `</url>`,
    );
    for (const post of posts) {
      const d = new Date(post.updatedAt ?? post.publishedAt);
      entries.push(
        `<url><loc>${escapeXml(`${SITE_URL}/${locale}/blog/${post.slug}`)}</loc>` +
          (Number.isNaN(d.getTime()) ? "" : `<lastmod>${d.toISOString()}</lastmod>`) +
          `</url>`,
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
