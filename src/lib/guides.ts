import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { evaluate } from "@mdx-js/mdx";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import * as runtime from "react/jsx-runtime";
import type { ComponentType } from "react";
import type { Locale } from "@/i18n/routing";

const GUIDES_DIR = path.join(process.cwd(), "content", "guides");

export type GuideFrontmatter = {
  title: string;
  /** 선택: 검색 결과·공유 미리보기에만 쓰는 짧은 제목. 없으면 title 을 쓴다(화면의 H1 은 항상 title). */
  seoTitle?: string;
  description: string;
  publishedAt: string;
  updatedAt?: string;
  tags?: string[];
  /**
   * Free-text category label, written in the guide's own locale (like
   * `tags`), used to group guides on the /guides index page. Older guides
   * written before this field existed may not have one — the guides index
   * falls back to a generic "Other" bucket for those (see
   * FALLBACK_CATEGORY in the guides page).
   */
  category?: string;
  /** Featured image path under /public (e.g. "/guides/images/{slug}.webp"), auto-attached at publish time. */
  image?: string;
  /** Unsplash photographer name, required for on-page attribution when `image` is set. */
  imageCredit?: string;
  /** Unsplash photographer profile URL (with UTM params), paired with `imageCredit`. */
  imageCreditUrl?: string;
};

export type GuideMeta = GuideFrontmatter & {
  slug: string;
  /** Rough reading time in minutes, derived from word count (~200 wpm). */
  readingMinutes: number;
};

type GuideImageAltMap = Record<string, Partial<Record<Locale, string>>>;
let guideImageAltCache: GuideImageAltMap | null = null;

/**
 * 가이드 대표 이미지의 설명(alt). `content/guides/image-alt.json`에 이미지 경로별·언어별로
 * 사진에 실제로 보이는 장면을 적어 두었다. 항목이 없으면(새로 발행된 글 등) `fallback`
 * (보통 글 제목)을 그대로 쓰므로 기존 동작과 같다. 글(mdx) 파일은 건드리지 않는다.
 */
export function getGuideImageAlt(
  locale: Locale,
  image: string | undefined,
  fallback: string,
): string {
  if (!image) return fallback;
  if (!guideImageAltCache) {
    try {
      guideImageAltCache = JSON.parse(
        fs.readFileSync(path.join(GUIDES_DIR, "image-alt.json"), "utf8"),
      ) as GuideImageAltMap;
    } catch {
      guideImageAltCache = {};
    }
  }
  return guideImageAltCache[image]?.[locale] || fallback;
}

/** 가이드 본문의 H2 소제목 하나(목차용). id는 rehype-slug가 붙인 앵커 id와 동일. */
export type GuideHeading = {
  id: string;
  text: string;
};

type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

function hastText(node: HastNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(hastText).join("");
}

/** 본문 "자주 묻는 질문" 구역의 질문 하나와 답(FAQPage 구조화 데이터용, 화면 텍스트 그대로). */
export type FaqItem = {
  question: string;
  answer: string;
};

/**
 * FAQ 수집 플러그인(2026-12-19): FAQ 구역(H2 제목은 boxKind 규칙과 동일)의 H3를 질문,
 * 다음 H3/H2 전까지의 내용을 답으로 `items` 에 채운다. 본문 HTML은 건드리지 않는다.
 * 반드시 wrapGuideBoxes 앞(= 최상위 노드가 아직 평평할 때)에 둔다.
 */
export function collectFaqItems(
  items: FaqItem[],
  locale: Locale,
  extraSummaryTitles: readonly string[] = [],
) {
  return () => (tree: HastNode) => {
    let inFaq = false;
    let question: string | null = null;
    let answer: string[] = [];
    const flush = () => {
      if (question) {
        const text = answer.join(" ").replace(/\s+/g, " ").trim();
        if (text) items.push({ question, answer: text });
      }
      question = null;
      answer = [];
    };
    for (const node of tree.children ?? []) {
      if (node.type !== "element") continue;
      if (node.tagName === "h2") {
        flush();
        inFaq = boxKind(hastText(node), locale, extraSummaryTitles) === "faq";
        continue;
      }
      if (!inFaq) continue;
      if (node.tagName === "h3") {
        flush();
        question = hastText(node).replace(/\s+/g, " ").trim();
        continue;
      }
      if (question) answer.push(hastText(node));
    }
    flush();
  };
}

/**
 * 목차용 H2 수집 플러그인. 반드시 rehypeSlug 뒤(= id가 이미 붙은 뒤)에, 그리고
 * rehypeAutolinkHeadings 앞에 둔다 — 앞에 두면 id가 없고, 뒤에 두면 앵커 아이콘이
 * 텍스트에 섞일 수 있다. 본문 HTML은 건드리지 않고 `headings` 배열에만 채운다.
 * H3(FAQ 질문 등)는 목차가 길어지므로 제외한다.
 */
export function collectH2Headings(headings: GuideHeading[]) {
  return () => (tree: HastNode) => {
    const walk = (node: HastNode) => {
      if (node.type === "element" && node.tagName === "h2") {
        const id = typeof node.properties?.id === "string" ? node.properties.id : "";
        const text = hastText(node).trim();
        if (id && text) headings.push({ id, text });
        return;
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}

/**
 * 전 언어 가이드: 체크리스트/실수/FAQ/정리 H2 구역을 <section class="guide-box ...">로
 * 감싸 박스 디자인(globals.css)을 입힌다. 글 파일은 수정하지 않는다.
 * collectH2Headings 뒤·rehypeAutolinkHeadings 앞에 두어 H2 id·앵커·순서를 그대로 유지한다.
 * 4개 언어 모두 적용(ko 2026-10-08, ja·en·es 2026-10-09).
 */
function boxKind(
  title: string,
  locale: Locale,
  extraSummaryTitles: readonly string[] = [],
): string | null {
  const t = title.replace(/\s+/g, " ").trim();
  if (extraSummaryTitles.includes(t)) return "summary";
  if (locale === "en") {
    if (/\bFAQ\b/i.test(t)) return "faq";
    if (/checklist/i.test(t)) return "checklist";
    if (/mistake/i.test(t)) return "mistake";
    if (t === "Putting It Together") return "summary";
    return null;
  }
  if (locale === "es") {
    if (/preguntas frecuentes/i.test(t)) return "faq";
    if (/verificación|comprobación|checklist|lista rápida/i.test(t)) return "checklist";
    if (/error/i.test(t)) return "mistake";
    if (t === "Resumen" || t === "Poniéndolo Todo Junto") return "summary";
    return null;
  }
  if (locale === "ja") {
    if (t.includes("よくある質問")) return "faq";
    if (t.includes("チェックリスト")) return "checklist";
    if (t.includes("失敗") || t.includes("間違い")) return "mistake";
    if (t === "まとめ") return "summary";
    return null;
  }
  if (t.includes("자주 묻는 질문")) return "faq";
  if (t.includes("체크리스트")) return "checklist";
  if (t.includes("실수")) return "mistake";
  if (t === "정리하기") return "summary";
  return null;
}

/**
 * 블로그(2026-10-15)도 같은 함수를 재사용한다. extraSummaryTitles는 블로그 글의 "정리"처럼
 * 가이드 규칙("정리하기")에 없는 요약 제목을 박스로 만들 때만 넘긴다(가이드는 넘기지 않으므로 동작 불변).
 */
export function wrapGuideBoxes(
  locale: Locale,
  extraSummaryTitles: readonly string[] = [],
) {
  return (tree: HastNode) => {
    const kids = tree.children ?? [];
    const out: HastNode[] = [];
    let i = 0;
    while (i < kids.length) {
      const node = kids[i];
      const kind =
        node.type === "element" && node.tagName === "h2"
          ? boxKind(hastText(node), locale, extraSummaryTitles)
          : null;
      if (!kind) {
        out.push(node);
        i++;
        continue;
      }
      const group: HastNode[] = [node];
      i++;
      while (
        i < kids.length &&
        !(kids[i].type === "element" && kids[i].tagName === "h2")
      ) {
        group.push(kids[i]);
        i++;
      }
      out.push({
        type: "element",
        tagName: "section",
        properties: { className: ["guide-box", `guide-box-${kind}`] },
        children: group,
      } as HastNode);
    }
    tree.children = out;
  };
}

function guideDir(locale: Locale) {
  return path.join(GUIDES_DIR, locale);
}

/** All published guide slugs for a locale, derived from the .mdx filenames present. */
export function getGuideSlugs(locale: Locale): string[] {
  const dir = guideDir(locale);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".mdx"))
    .map((file) => file.replace(/\.mdx$/, ""));
}

function readRawSource(locale: Locale, slug: string): string {
  const filePath = path.join(guideDir(locale), `${slug}.mdx`);
  return fs.readFileSync(filePath, "utf8");
}

/**
 * Reading time estimate. Space-delimited languages (en/es) use ~200 words per
 * minute. Japanese has no spaces between words, so counting whitespace-split
 * "words" collapsed every ja guide to 1 minute (2026-10-02 확인); ja and ko are
 * therefore measured in non-whitespace characters at ~500 characters per minute.
 */
function estimateReadingMinutes(body: string, locale: Locale): number {
  if (locale === "ja" || locale === "ko") {
    const chars = body.replace(/\s/g, "").length;
    return Math.max(1, Math.round(chars / 500));
  }
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** Frontmatter + slug + reading time for one guide, without compiling the MDX body. */
export function getGuideMeta(locale: Locale, slug: string): GuideMeta | null {
  const filePath = path.join(guideDir(locale), `${slug}.mdx`);
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, "utf8");
  const { data, content } = matter(raw);
  const fm = data as GuideFrontmatter;
  return {
    ...fm,
    slug,
    readingMinutes: estimateReadingMinutes(content, locale),
  };
}

/** All guides for a locale, sorted newest-first by publishedAt. */
export function getAllGuidesMeta(locale: Locale): GuideMeta[] {
  return getGuideSlugs(locale)
    .map((slug) => getGuideMeta(locale, slug))
    .filter((g): g is GuideMeta => g !== null)
    .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));
}

/**
 * Up to `limit` other guides to link to from the bottom of a guide page.
 *
 * 2026-10-15: 기존에는 "같은 분류의 최신 N개"를 항상 같은 순서로 골라서, 분류 안의
 * 모든 가이드가 똑같은 최신 3개로만 링크하고 나머지 가이드는 관련 링크를 거의 받지
 * 못했다(구글 서치 콘솔 "발견됨 - 색인 안 됨" 가이드가 많았던 원인 중 하나).
 * 이제는 같은 분류 안에서 "현재 글 바로 다음 순서부터" 순환(ring)하며 고른다.
 * 모든 가이드가 같은 분류 안에서 정확히 같은 수의 링크를 받고, 결과는 빌드마다
 * 동일(무작위 아님)하다. 같은 분류 후보가 부족하면 전체 목록의 다음 순서로
 * 채운다. 같은 분류를 우선하는 원칙은 그대로다.
 */
export function getRelatedGuides(
  locale: Locale,
  currentSlug: string,
  limit = 4,
): GuideMeta[] {
  const all = getAllGuidesMeta(locale);
  const current = all.find((g) => g.slug === currentSlug);
  if (!current) return [];

  const picked: GuideMeta[] = [];
  const taken = new Set<string>([currentSlug]);
  const takeRing = (list: GuideMeta[], max: number) => {
    const at = list.findIndex((g) => g.slug === currentSlug);
    for (let step = 1; step < list.length && picked.length < max; step++) {
      const g = list[(at + step) % list.length];
      if (taken.has(g.slug)) continue;
      taken.add(g.slug);
      picked.push(g);
    }
  };

  const sameCategory = all.filter((g) => g.category === current.category);
  takeRing(sameCategory, Math.min(limit - 1, 3));
  takeRing(all, limit);
  return picked;
}

/**
 * Compiles one guide's MDX body into a renderable React component. Called
 * from a server component (RSC) — @mdx-js/mdx's `evaluate` runs the MDX
 * compiler and hands back a ready-to-render `default` export, following the
 * standard mdx-js Next.js App Router integration pattern.
 */
export async function compileGuide(
  locale: Locale,
  slug: string,
): Promise<{
  Content: ComponentType<{ components?: Record<string, ComponentType<never>> }>;
  meta: GuideMeta;
  headings: GuideHeading[];
  /** 자주 묻는 질문 구역의 질문·답(FAQPage 구조화 데이터용). 없으면 빈 배열. */
  faq: FaqItem[];
} | null> {
  const filePath = path.join(guideDir(locale), `${slug}.mdx`);
  if (!fs.existsSync(filePath)) return null;

  const raw = readRawSource(locale, slug);
  const { data, content } = matter(raw);
  const fm = data as GuideFrontmatter;

  const headings: GuideHeading[] = [];
  const faq: FaqItem[] = [];

  const { default: Content } = await evaluate(content, {
    ...runtime,
    // singleTilde: false — 본문에서 "~"를 범위 표기(예: "f/11~f/16", "ISO 100~200")로
    // 자주 쓰는데, remark-gfm 기본값(singleTilde: true)은 "~" 하나만 있어도 취소선으로
    // 해석해 같은 문단의 두 "~" 사이가 통째로 취소선이 되고 "~" 문자도 사라지는
    // 버그가 있었음(2026-10-02 확인). "~~"(더블 틸드)로만 취소선을 인식하도록 제한.
    // flydronemap은 2026-09-28에 동일하게 수정함. 이 옵션을 제거하지 말 것.
    remarkPlugins: [[remarkGfm, { singleTilde: false }]],
    rehypePlugins: [
      rehypeSlug,
      collectH2Headings(headings),
      collectFaqItems(faq, locale),
      () => wrapGuideBoxes(locale),
      rehypeAutolinkHeadings,
    ],
  });

  return {
    Content: Content as ComponentType<{
      components?: Record<string, ComponentType<never>>;
    }>,
    meta: {
      ...fm,
      slug,
      readingMinutes: estimateReadingMinutes(content, locale),
    },
    headings,
    faq,
  };
}
