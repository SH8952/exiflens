import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, permanentRedirect } from "@/i18n/navigation";
import {
  SITE_URL,
  breadcrumbJsonLd,
  faqPageJsonLd,
  ogLocale,
} from "@/lib/seo";
import {
  BLOG_FALLBACK_LOCALE,
  BLOG_LOCALES,
  compileBlogPost,
  getBlogLocalesFor,
  getBlogMeta,
  getBlogSlugs,
  getRelatedBlogPosts,
  isBlogLocale,
  type BlogLocale,
} from "@/lib/blog";
import { GuideToolCta } from "@/components/guide-tool-cta";
import { ShareButton } from "@/components/share-button";
import { BlogPhoto } from "@/components/blog-photo";
import { BlogPhotoPair } from "@/components/blog-photo-pair";
import { BlogPhotoDuo } from "@/components/blog-photo-duo";
import { MdxTable } from "@/components/mdx-table";
import { GuideToc } from "@/components/guides/guide-toc";
import { GuideFloatingToc } from "@/components/guides/guide-floating-toc";
import { ReadingProgress } from "@/components/guides/reading-progress";
import { AuthorBox } from "@/components/author-box";
import { getGuideMeta } from "@/lib/guides";
import { getGuidesForBlog } from "@/lib/guide-blog-links";
import type { Locale } from "@/i18n/routing";

// 2026-10-18 CPU 다이어트: 레이아웃이 더 이상 요청 헤더를 읽지 않아 대부분의 페이지가
// 정적으로 만들어진다. 이 페이지는 블로그 예약 발행 날짜 판정(lib/blog.ts isBlogPublished) 때문에
// 그동안 요청마다 새로 만드는 force-dynamic 이었다.
// 2026-11-25 CPU 다이어트(Vercel 경로별 분석: 이 경로가 exiflens 함수 CPU 1위, 요청당 약 0.2초의 MDX 컴파일):
// force-dynamic 을 빼고 6시간(21600초) 재생성(ISR)으로 바꿨다. 배포 때 공개된 글은 미리 만들어지고,
// 예약 글은 발행일이 지난 뒤 첫 요청에서 만들어진다(블로그 목록 페이지도 이미 revalidate 3600 이라 공개 시점이 같은 수준으로 늦을 수 있음).
// 글 내용 수정은 배포 때 새로 만들어지므로 낡은 내용이 남지 않는다. 되돌리려면 이 줄을 `export const dynamic = "force-dynamic";` 로.
export const revalidate = 21600;

// 2026-11-30 같은 글의 다른 언어판 링크(일반 <a>): 링크를 따라다니는 크롤러가 /ko·/ja 글로 갈 수 있게 한다.
const BLOG_LANGUAGE_LABELS: Record<BlogLocale, string> = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
};

export function generateStaticParams() {
  return BLOG_LOCALES.flatMap((locale) =>
    getBlogSlugs(locale).map((slug) => ({ locale, slug })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isBlogLocale(locale)) return {};
  const meta = getBlogMeta(slug, locale);
  if (!meta) return {};

  const url = `${SITE_URL}/${locale}/blog/${slug}`;
  // 같은 글이 공개된 언어끼리만 hreflang 으로 연결한다(x-default 는 영어, 없으면 생략).
  const available = getBlogLocalesFor(slug);
  const languages: Record<string, string> = Object.fromEntries(
    available.map((l) => [l, `${SITE_URL}/${l}/blog/${slug}`]),
  );
  if (available.includes(BLOG_FALLBACK_LOCALE)) {
    languages["x-default"] = `${SITE_URL}/${BLOG_FALLBACK_LOCALE}/blog/${slug}`;
  }
  return {
    title: meta.seoTitle ?? meta.title,
    description: meta.description,
    alternates: { canonical: url, languages },
    openGraph: {
      type: "article",
      locale: ogLocale(locale),
      siteName: "ExifLens",
      title: meta.seoTitle ?? meta.title,
      description: meta.description,
      url,
      publishedTime: meta.publishedAt,
      modifiedTime: meta.updatedAt ?? meta.publishedAt,
      images: meta.thumbnail
        ? [{ url: `${SITE_URL}${meta.thumbnail}`, width: 1200, height: 800 }]
        : meta.image
          ? [{ url: `${SITE_URL}${meta.image}`, width: 1600, height: 900 }]
          : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: meta.seoTitle ?? meta.title,
      description: meta.description,
      images:
        meta.thumbnail || meta.image
          ? [`${SITE_URL}${meta.thumbnail ?? meta.image}`]
          : undefined,
    },
  };
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!isBlogLocale(locale)) {
    // No blog in this locale (es): move permanently to the English post (308, not 307).
    permanentRedirect({ href: `/blog/${slug}`, locale: BLOG_FALLBACK_LOCALE });
  }
  setRequestLocale(locale);
  const t = await getTranslations("Blog");
  const tHome = await getTranslations("Home");

  const compiled = await compileBlogPost(slug, locale as BlogLocale);
  if (!compiled) notFound();
  const { Content, meta, headings, faq } = compiled;
  const faqJsonLd = faqPageJsonLd(faq);
  const relatedPosts = getRelatedBlogPosts(slug, 3, locale as BlogLocale);
  // 2026-12-01: 이 글과 주제가 맞는 가이드(매핑: src/lib/guide-blog-links.ts). 해당 언어에 없는 가이드는 건너뛴다.
  const relatedGuideLinks = getGuidesForBlog(slug)
    .map((guideSlug) => getGuideMeta(locale as Locale, guideSlug))
    .filter((g): g is NonNullable<typeof g> => g !== null)
    .slice(0, 3);
  const otherLocales = getBlogLocalesFor(slug).filter((l) => l !== locale);
  const url = `${SITE_URL}/${locale}/blog/${slug}`;

  const dateFormatter = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: meta.title,
    description: meta.description,
    datePublished: meta.publishedAt,
    dateModified: meta.updatedAt ?? meta.publishedAt,
    // 대표 이미지(썸네일) — 구글 디스커버·리치 결과가 글의 대표 이미지를 인식하도록 구조화 데이터에도 명시.
    ...(meta.thumbnail || meta.image
      ? { image: [`${SITE_URL}${meta.thumbnail ?? meta.image}`] }
      : {}),
    author: {
      "@type": "Person",
      name: "Photographer SH",
      url: `${SITE_URL}/${locale}/about`,
    },
    publisher: {
      "@type": "Organization",
      name: "ExifLens",
    },
    mainEntityOfPage: url,
    inLanguage: locale,
  };

  const breadcrumbs = breadcrumbJsonLd([
    { name: tHome("title"), url: `${SITE_URL}/${locale}` },
    { name: t("title"), url: `${SITE_URL}/${locale}/blog` },
    { name: meta.title, url },
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs) }}
      />
      {faqJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
      ) : null}

      <Link
        href="/blog"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        {t("backToBlog")}
      </Link>

      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {meta.title}
        </h1>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {t("writtenBy")}{" "}
            <Link
              href="/about"
              rel="author"
              className="font-medium text-foreground hover:underline"
            >
              {t("authorName")}
            </Link>{" "}
            · {dateFormatter.format(new Date(meta.publishedAt))}
            {meta.updatedAt && meta.updatedAt !== meta.publishedAt
              ? ` · ${t("updatedOn", {
                  date: dateFormatter.format(new Date(meta.updatedAt)),
                })}`
              : ""}{" "}
            · {t("readingTime", { minutes: meta.readingMinutes })}
          </p>
          <ShareButton
            title={meta.title}
            text={meta.description}
            url={url}
            image={meta.image ? `${SITE_URL}${meta.image}` : undefined}
          />
        </div>
      </div>

      {meta.image ? (
        <figure className="flex flex-col gap-1.5">
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg">
            <Image
              src={meta.image}
              alt={meta.title}
              fill
              sizes="(min-width: 768px) 768px, 100vw"
              className="object-cover"
              priority
            />
          </div>
          {meta.imageCredit && meta.imageCreditUrl ? (
            <figcaption className="text-xs text-muted-foreground">
              Photo by{" "}
              <a
                href={meta.imageCreditUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground"
              >
                {meta.imageCredit}
              </a>
            </figcaption>
          ) : null}
        </figure>
      ) : null}

      <ReadingProgress targetId="blog-article" />
      <GuideToc headings={headings} />
      <GuideFloatingToc headings={headings} />

      <article
        id="blog-article"
        className="prose prose-neutral dark:prose-invert max-w-none prose-headings:tracking-tight prose-headings:scroll-mt-6 prose-a:text-primary"
      >
        <Content components={{ BlogPhoto, BlogPhotoPair, BlogPhotoDuo, table: MdxTable }} />
      </article>

      <GuideToolCta locale={locale} />

      {relatedGuideLinks.length > 0 ? (
        <nav
          aria-label={t("relatedGuidesTitle")}
          className="flex flex-col gap-3 border-t border-border pt-6"
        >
          <h2 className="text-lg font-semibold tracking-tight">
            {t("relatedGuidesTitle")}
          </h2>
          <ul className="flex flex-col gap-2">
            {relatedGuideLinks.map((guide) => (
              <li key={guide.slug}>
                <Link
                  href={`/guides/${guide.slug}`}
                  className="text-sm text-primary hover:underline"
                >
                  {guide.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <AuthorBox locale={locale} variant="blog" />

      <nav
        aria-label={t("relatedPosts")}
        className="flex flex-col gap-3 border-t border-border pt-6"
      >
        {relatedPosts.length > 0 ? (
          <>
            <h2 className="text-lg font-semibold tracking-tight">
              {t("relatedPosts")}
            </h2>
            <ul className="flex flex-col gap-2">
              {relatedPosts.map((post) => (
                <li key={post.slug}>
                  <Link
                    href={`/blog/${post.slug}`}
                    className="text-sm text-primary hover:underline"
                  >
                    {post.title}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <Link href="/guides" className="text-sm text-primary hover:underline">
          {t("moreGuides")}
        </Link>
      </nav>

      {otherLocales.length > 0 ? (
        <nav
          aria-label={t("otherLanguages")}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground"
        >
          <span>{t("otherLanguages")}</span>
          {otherLocales.map((l) => (
            <a
              key={l}
              href={`/${l}/blog/${slug}`}
              lang={l}
              hrefLang={l}
              className="text-primary hover:underline"
            >
              {BLOG_LANGUAGE_LABELS[l]}
            </a>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
