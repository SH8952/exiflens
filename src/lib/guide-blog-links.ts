/**
 * 블로그 글 ↔ 가이드 상호 링크 매핑 (2026-12-01).
 * 블로그 글(직접 촬영·경험)마다 주제가 맞는 가이드 2~3개를 지정한다.
 * 가이드 쪽 "직접 촬영한 사진으로 보는 관련 글" 목록은 이 매핑을 거꾸로 읽어 만든다.
 * 슬러그는 content/guides/{locale}/*.mdx, content/blog/{locale}/*.mdx 파일명과 같아야 한다.
 */
export const BLOG_TO_GUIDES: Record<string, string[]> = {
  "night-photography-light-starburst-settings": [
    "diffraction-and-optimal-aperture",
    "night-cityscape-photography-settings",
    "exposure-calculator-night-photography",
  ],
  "night-light-festival-photography-shutter-speed-aperture": [
    "night-cityscape-photography-settings",
    "light-trail-photography-camera-settings",
    "avoiding-camera-shake-long-exposure",
    "dof-calculator-landscape-sharpness",
    "exposure-calculator-night-photography",
    "how-to-choose-a-tripod",
  ],
  "indoor-photography-fast-aperture-lens": [
    "low-light-noise-reduction-settings",
    "the-exposure-triangle-explained",
    "prime-lens-vs-zoom-lens",
  ],
  "same-photo-different-mood-retouching": [
    "white-balance-explained",
    "color-space-srgb-vs-adobe-rgb",
    "how-to-read-a-histogram",
  ],
  "landscape-photography-wide-angle-lens-necessary": [
    "wide-angle-vs-telephoto-focal-length",
    "crop-factor-calculator-lens-choice",
    "sensor-size-and-crop-factor-explained",
  ],
  "travel-prime-lens-vs-zoom-lens": [
    "prime-lens-vs-zoom-lens",
    "crop-factor-calculator-lens-choice",
    "wide-angle-vs-telephoto-focal-length",
  ],
  "architecture-photography-handheld-indoor-outdoor-composition": [
    "image-stabilization-explained",
    "wide-angle-vs-telephoto-focal-length",
    "panorama-photography-settings",
    "how-to-choose-a-tripod",
  ],
  "autumn-scenery-photography-subjects-settings": [
    "dof-calculator-landscape-sharpness",
    "white-balance-explained",
    "sunrise-sunset-photography-camera-settings",
  ],
  "black-and-white-photography-expression-appeal": [
    "how-to-read-a-histogram",
    "understanding-dynamic-range",
    "raw-vs-jpeg-which-should-you-shoot",
  ],
  "bukchon-hanok-village-seoul-charm-photo-walk": [
    "street-photography-exposure-settings",
    "wide-angle-vs-telephoto-focal-length",
  ],
  "camera-composition-five-checks-before-shutter": [
    "six-frames-light-timing-and-composition",
    "wide-angle-vs-telephoto-focal-length",
  ],
  "city-street-photo-exposure-light-direction": [
    "street-photography-exposure-settings",
    "using-exposure-compensation",
    "understanding-metering-modes",
  ],
  "food-photography-tips-full-shot-to-close-up-distance-composition": [
    "macro-photography-basics",
    "macro-depth-of-field-vs-standard-dof",
    "understanding-depth-of-field",
  ],
  "harsh-midday-sunlight-alley-photography-exposure": [
    "using-exposure-compensation",
    "understanding-dynamic-range",
    "exposure-bracketing-hdr-basics",
    "street-photography-exposure-settings",
  ],
  "ordinary-street-photos-travel-memories-street-photography": [
    "street-photography-exposure-settings",
  ],
  "orientation-horizontal-vertical-photo-when-to-shoot": [
    "six-frames-light-timing-and-composition",
    "portrait-photography-camera-settings",
  ],
  "snowy-night-emotional-photography-warm-lamp-cold-snow": [
    "white-balance-explained",
    "using-exposure-compensation",
    "night-cityscape-photography-settings",
  ],
  "urban-park-autumn-photography-skyscrapers-reflections": [
    "dof-calculator-landscape-sharpness",
    "wide-angle-vs-telephoto-focal-length",
  ],
};

export function getGuidesForBlog(blogSlug: string): string[] {
  return BLOG_TO_GUIDES[blogSlug] ?? [];
}

export function getBlogSlugsForGuide(guideSlug: string): string[] {
  return Object.entries(BLOG_TO_GUIDES)
    .filter(([, guides]) => guides.includes(guideSlug))
    .map(([blog]) => blog);
}
