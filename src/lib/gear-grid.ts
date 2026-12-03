// 2026-12-03: 홈 "장비 추천" 그리드 공통 클래스. 모바일(<640px)은 4열×3줄=12개
// (가로 스와이프 없음, 화면 폭에 맞춰 글자/여백이 유동적으로 변함), 340px 이하
// 초소형 화면은 3열×4줄, PC(≥640px)는 기존 5열×2줄=10개 그대로.
export const GEAR_GRID_CLASS =
  "grid grid-cols-4 gap-1.5 max-[340px]:grid-cols-3 sm:grid-cols-5 sm:gap-3";
// 11·12번째 상품은 모바일 전용(PC에서는 숨겨 기존 10개 유지)
export const gearExtraClass = (index: number) => (index >= 10 ? " sm:hidden" : "");
export const GEAR_SKELETON_COUNT = 12;
export const GEAR_CARD_CLASS =
  "group flex flex-col gap-1 rounded-lg border bg-background p-1 transition-colors sm:gap-2 sm:p-2";
export const GEAR_NAME_CLASS =
  "line-clamp-2 text-[clamp(9px,2.6vw,12px)] leading-tight text-foreground sm:text-xs sm:leading-normal";
export const GEAR_PRICE_CLASS =
  "text-[clamp(10px,2.8vw,13px)] font-semibold leading-tight text-primary sm:text-sm";
export const GEAR_IMAGE_SIZES = "(min-width: 640px) 20vw, 25vw";
