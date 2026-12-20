import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import {
  DEFAULT_OG_IMAGES,
  DEFAULT_TWITTER_IMAGES,
  SITE_URL,
  breadcrumbJsonLd,
  faqPageJsonLd,
  languageAlternates,
  ogLocale,
} from "@/lib/seo";
import {
  compileGuide,
  getGuideImageAlt,
  getGuideMeta,
  getAllGuidesMeta,
  getGuideSlugs,
  getRelatedGuides,
} from "@/lib/guides";
import { GuideImageDevPanel } from "@/components/dev/guide-image-dev-panel";
import { GuideToolCta } from "@/components/guide-tool-cta";
import { HOME_TOOL, getGuideTools } from "@/lib/guide-tools";
import { MdxTable } from "@/components/mdx-table";
import { GuideToc } from "@/components/guides/guide-toc";
import { GuideFloatingToc } from "@/components/guides/guide-floating-toc";
import { ReadingProgress } from "@/components/guides/reading-progress";
import { ShareButton } from "@/components/share-button";
import { AuthorBox } from "@/components/author-box";
import { getBlogMeta, isBlogLocale } from "@/lib/blog";
import { getBlogSlugsForGuide } from "@/lib/guide-blog-links";
import { ALL_TOOLS, getVisibleTools } from "@/lib/tools-roster";

export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    getGuideSlugs(locale).map((slug) => ({ locale, slug })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const meta = getGuideMeta(locale as Locale, slug);
  if (!meta) return {};

  return {
    title: meta.seoTitle ?? meta.title,
    description: meta.description,
    alternates: {
      canonical: `${SITE_URL}/${locale}/guides/${slug}`,
      languages: languageAlternates(`/guides/${slug}`),
    },
    openGraph: {
      type: "article",
      locale: ogLocale(locale),
      siteName: "ExifLens",
      title: meta.seoTitle ?? meta.title,
      description: meta.description,
      url: `${SITE_URL}/${locale}/guides/${slug}`,
      publishedTime: meta.publishedAt,
      modifiedTime: meta.updatedAt ?? meta.publishedAt,
      images: meta.image ? [{ url: `${SITE_URL}${meta.image}`, width: 1600, height: 900 }] : DEFAULT_OG_IMAGES,
    },
    twitter: {
      card: "summary_large_image",
      title: meta.seoTitle ?? meta.title,
      description: meta.description,
      images: meta.image ? [`${SITE_URL}${meta.image}`] : DEFAULT_TWITTER_IMAGES,
    },
  };
}

export default async function GuidePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Guides");
  const tHome = await getTranslations("Home");

  const compiled = await compileGuide(locale as Locale, slug);
  if (!compiled) notFound();
  const { Content, meta, headings, faq } = compiled;
  const faqJsonLd = faqPageJsonLd(faq);
  const relatedGuides = getRelatedGuides(locale as Locale, slug);

  // 가이드 하단 "무료 도구" 링크 3개. 도구 페이지가 내부 링크를 고르게 받도록,
  // 가이드 순서(최신순)를 기준으로 도구 목록을 순환하며 3개씩 고른다(무작위 아님,
  // 빌드마다 동일). 2026-10-15 추가.
  const tTools = await getTranslations("ToolsHub");
  const liveTools = getVisibleTools(ALL_TOOLS).filter(
    (tool) => tool.status === "live",
  );
  const guideIndex = Math.max(
    0,
    getAllGuidesMeta(locale as Locale).findIndex((g) => g.slug === slug),
  );
  // 2026-11-05: 글 주제와 맞는 도구(src/lib/guide-tools.ts). 매핑이 없으면 기존 순환 방식.
  const mappedTools = getGuideTools(slug);
  const relatedTools = mappedTools
    ? mappedTools.map((toolSlug) =>
        toolSlug === HOME_TOOL
          ? {
              slug: "",
              href: "/",
              name: t("homeToolName"),
              description: t("homeToolDescription"),
            }
          : {
              slug: toolSlug,
              href: `/tools/${toolSlug}`,
              name: tTools(`tools.${toolSlug}.name`),
              description: tTools(`tools.${toolSlug}.description`),
            },
      )
    : liveTools.length
      ? Array.from({ length: Math.min(3, liveTools.length) }, (_, k) => {
          const tool = liveTools[(guideIndex * 3 + k) % liveTools.length];
          return {
            slug: tool.slug,
            href: `/tools/${tool.slug}`,
            name: tTools(`tools.${tool.slug}.name`),
            description: tTools(`tools.${tool.slug}.description`),
          };
        })
      : [];
  // 2026-12-01: 이 가이드와 주제가 맞는 직접 촬영 블로그 글(매핑: src/lib/guide-blog-links.ts).
  // 블로그가 없는 언어(es)와 예약 발행 전 글은 건너뛴다.
  const relatedBlogPosts = isBlogLocale(locale)
    ? getBlogSlugsForGuide(slug)
        .map((blogSlug) => getBlogMeta(blogSlug, locale))
        .filter((p): p is NonNullable<typeof p> => p !== null)
        .slice(0, 3)
    : [];
  // 한국어: 단어 중간에서 줄바꿈되지 않도록 어절 단위로 줄바꿈(긴 영문·주소는 필요할 때만 끊김).
  const koWrap =
    locale === "ko" ? "[word-break:keep-all] [overflow-wrap:break-word]" : "";

  const dateFormatter = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: meta.title,
    description: meta.description,
    datePublished: meta.publishedAt,
    dateModified: meta.updatedAt ?? meta.publishedAt,
    // 2026-12-07: 대표 이미지(og:image 와 동일)를 구조화 데이터에도 명시. 이미지가 없는 글은 사이트 기본 이미지.
    image: [meta.image ? `${SITE_URL}${meta.image}` : DEFAULT_OG_IMAGES[0].url],
    author: {
      "@type": "Person",
      name: "Photographer SH",
      url: `${SITE_URL}/${locale}/about`,
    },
    publisher: {
      "@type": "Organization",
      name: "ExifLens",
    },
    mainEntityOfPage: `${SITE_URL}/${locale}/guides/${slug}`,
    inLanguage: locale,
  };

  const breadcrumbs = breadcrumbJsonLd([
    { name: tHome("title"), url: `${SITE_URL}/${locale}` },
    { name: t("title"), url: `${SITE_URL}/${locale}/guides` },
    { name: meta.title, url: `${SITE_URL}/${locale}/guides/${slug}` },
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10">
      <ReadingProgress targetId="guide-article" />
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
        href="/guides"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        {t("backToGuides")}
      </Link>

      <div className="flex flex-col gap-2">
        <h1 className={`text-3xl font-bold tracking-tight sm:text-4xl ${koWrap}`.trim()}>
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
            url={`${SITE_URL}/${locale}/guides/${slug}`}
            image={meta.image ? `${SITE_URL}${meta.image}` : undefined}
          />
        </div>
      </div>

      <GuideToolCta locale={locale} slug={slug} position="top" />

      {meta.image ? (
        <figure className="flex flex-col gap-1.5">
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg">
            <Image
              src={meta.image}
              alt={getGuideImageAlt(locale as Locale, meta.image, meta.title)}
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
              </a>{" "}
              on{" "}
              <a
                href="https://unsplash.com/?utm_source=ExifLens&utm_medium=referral"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground"
              >
                Unsplash
              </a>
            </figcaption>
          ) : null}
        </figure>
      ) : null}

      <GuideToc headings={headings} />
      <GuideFloatingToc headings={headings} />

      <article
        id="guide-article"
        className={`prose prose-neutral dark:prose-invert max-w-none prose-headings:tracking-tight prose-headings:scroll-mt-6 prose-a:text-primary prose-p:leading-8 prose-li:leading-7 prose-h2:mt-12 prose-h2:border-b prose-h2:border-border prose-h2:pb-2 prose-h3:mt-8 prose-blockquote:border-primary/60 prose-blockquote:not-italic prose-img:rounded-lg ${koWrap}`.trim()}
      >
        <Content components={{ table: MdxTable }} />
      </article>

      <GuideToolCta locale={locale} slug={slug} position="bottom" />

      {relatedBlogPosts.length > 0 ? (
        <nav
          aria-label={t("relatedBlogPosts")}
          className="flex flex-col gap-3 border-t border-border pt-6"
        >
          <h2 className="text-lg font-semibold tracking-tight">
            {t("relatedBlogPosts")}
          </h2>
          <ul className="flex flex-col gap-2">
            {relatedBlogPosts.map((post) => (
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
        </nav>
      ) : null}

      <AuthorBox locale={locale} variant="guide" />

      {relatedGuides.length > 0 ? (
        <nav
          aria-label={t("relatedGuides")}
          className="flex flex-col gap-3 border-t border-border pt-6"
        >
          <h2 className="text-lg font-semibold tracking-tight">
            {t("relatedGuides")}
          </h2>
          <ul className="flex flex-col gap-2">
            {relatedGuides.map((guide) => (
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

      {relatedTools.length > 0 ? (
        <nav
          aria-label={t("relatedTools")}
          className="flex flex-col gap-3 border-t border-border pt-6"
        >
          <h2 className="text-lg font-semibold tracking-tight">
            {t("relatedTools")}
          </h2>
          <ul className="flex flex-col gap-2">
            {relatedTools.map((tool) => (
              <li key={tool.href} className="text-sm">
                <Link
                  href={tool.href}
                  className="font-medium text-primary hover:underline"
                >
                  {tool.name}
                </Link>
                <span className="text-muted-foreground">
                  {" — "}
                  {tool.description}
                </span>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {process.env.NODE_ENV === "development" ? (
        <GuideImageDevPanel
          slug={slug}
          currentImage={meta.image}
          currentImageCredit={meta.imageCredit}
          tags={meta.tags}
        />
      ) : null}
    </div>
  );
}
