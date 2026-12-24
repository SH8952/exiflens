"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * 홈 화면 전체(가로·세로, 스크롤해도 고정) 뒤에 깔리는 사진 슬라이드 배경 (2026-12-24, PC·태블릿 폭 640px 이상만).
 * - 640px 미만(모바일)은 세로 사진 15장(m-*.webp)을 좌우 잘림 없이 화면 폭에 맞춰 위쪽에 붙여 보여 주고 아래는 배경색으로 서서히 사라지게 하며, 640px 이상은 가로 사진 10장을 쓴다. 폭에 맞지 않는 쪽 사진은 받지 않는다.
 * - 사진은 잘리지 않고 창 크기에 맞춰 전체가 보이며(contain), 남는 여백은 같은 사진을 흐리게 늘려 채운다.
 * - 첫 장만 먼저 불러오고, 나머지는 페이지 로드가 끝난 뒤 받는다(첫 화면 속도 보호).
 * - 3초마다 왼쪽으로 넘어가고 마지막 장 뒤에 첫 장 복제본을 두어 끊김 없이 순환한다.
 * - 탭이 숨겨지면 멈추고, '동작 줄이기' 설정이면 첫 장만 정지 상태로 보여 준다.
 * 사진: public/home-hero/hero-1..5.webp (랜딩 허브 PC용과 같은 1920px WebP).
 */
// 표시 순서(파일 번호): 기존 1~5와 새로 추가한 6~10을 섞어 인접한 사진이 서로 다른 분위기가 되도록 배치
const PHOTO_ORDER = [1, 6, 2, 9, 3, 7, 5, 8, 4, 10];
const SRC = (k: number) => `/home-hero/hero-${k}.webp`;
const ORDER = [...PHOTO_ORDER, PHOTO_ORDER[0]];

// 모바일(640px 미만) 세로 사진 15장: 랜딩 허브 모바일용 10장(m-1~10) + 새로 추가한 5장(m-11~15)을 섞어 배치
const M_PHOTO_ORDER = [1, 11, 2, 3, 12, 4, 5, 13, 6, 7, 14, 8, 9, 15, 10];
const M_SRC = (k: number) => `/home-hero/m-${k}.webp`;
const M_ORDER = [...M_PHOTO_ORDER, M_PHOTO_ORDER[0]];

// 흐린 여백 마스크: 사진이 끝나는 높이(=min(창 높이, 창 너비÷1.5))까지만 보이게 해서 사진 아래쪽에는 흐린 복사본이 생기지 않는다.
const PHOTO_BOTTOM = "min(100cqh, 66.6667cqw)";
const BLUR_MASK = `linear-gradient(to bottom, #000 ${PHOTO_BOTTOM}, transparent calc(${PHOTO_BOTTOM} + 1px))`;
// 사진 아래 가장자리 10%를 투명하게 서서히 사라지게 한다(그 아래는 사이트 배경색).
const PHOTO_FADE = "linear-gradient(to bottom, #000 90%, transparent 100%)";

const QUERY = "(min-width: 640px)";
function subscribe(cb: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
// 서버·첫 렌더에서는 아무것도 그리지 않고, 브라우저에서 폭에 따라 wide(PC·태블릿) / narrow(모바일)를 고른다.
type Mode = "none" | "wide" | "narrow";
const getMode = (): Mode =>
  window.matchMedia(QUERY).matches ? "wide" : "narrow";

export function HomeHeroBackground() {
  const mode = useSyncExternalStore<Mode>(subscribe, getMode, () => "none");
  const enabled = mode !== "none";
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const track = trackRef.current;
    if (!track) return;
    const slides = Array.from(track.children);
    const imgs = Array.from(track.querySelectorAll("img"));
    const n = slides.length;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let i = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    let snap: ReturnType<typeof setTimeout> | undefined;

    const loadRest = () => {
      for (const im of imgs) {
        const d = im.dataset.src;
        if (d) {
          im.src = d;
          delete im.dataset.src;
        }
      }
    };
    const go = () => {
      i += 1;
      track.style.transition = "transform .9s ease";
      track.style.transform = `translateX(-${i * 100}%)`;
      if (i === n - 1) {
        snap = setTimeout(() => {
          track.style.transition = "none";
          track.style.transform = "translateX(0)";
          i = 0;
        }, 1000);
      }
    };
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      if (!timer && !reduce) timer = setInterval(go, 3000);
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const init = () => {
      if (reduce) return;
      loadRest();
      start();
    };

    document.addEventListener("visibilitychange", onVisibility);
    if (document.readyState === "complete") init();
    else window.addEventListener("load", init);

    return () => {
      stop();
      clearTimeout(snap);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("load", init);
      track.style.transition = "";
      track.style.transform = "";
    };
  }, [enabled, mode]);

  if (!enabled) return null;

  if (mode === "narrow") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div ref={trackRef} className="flex h-full w-full will-change-transform">
          {M_ORDER.map((k, idx) => {
            const lazy =
              idx === 0 ? { src: M_SRC(k) } : { "data-src": M_SRC(k) };
            return (
              <div
                key={idx}
                className="relative h-full w-full flex-none overflow-hidden"
                style={{ containerType: "size" }}
              >
                {/* 좌우가 잘리지 않도록 화면 폭에 맞추고(창이 더 가로로 넓으면 높이에 맞춤) 화면 위쪽에 붙인다. 아래 가장자리는 사이트 배경색으로 서서히 사라진다. */}
                <div
                  className="absolute left-1/2 top-0 -translate-x-1/2"
                  style={{
                    width: "min(100cqw, 66.6667cqh)",
                    aspectRatio: "2 / 3",
                    WebkitMaskImage: PHOTO_FADE,
                    maskImage: PHOTO_FADE,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    {...lazy}
                    alt=""
                    width={1080}
                    height={1620}
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            );
          })}
        </div>
        {/* 글자 가독성을 위한 막: 모바일은 화면이 좁아 조금 더 진하게(아래 빈 공간은 배경색이라 그대로 이어진다) */}
        <div className="absolute inset-0 bg-gradient-to-b from-background/65 via-background/78 to-background/90" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div ref={trackRef} className="flex h-full w-full will-change-transform">
        {ORDER.map((k, idx) => {
          const lazy = idx === 0 ? { src: SRC(k) } : { "data-src": SRC(k) };
          return (
            <div
              key={idx}
              className="relative h-full w-full flex-none overflow-hidden"
              style={{ containerType: "size" }}
            >
              {/* 창이 가로로 넓어 좌우에 생기는 여백만 같은 사진을 흐리게 채운다. 사진 아래쪽(창이 세로로 길 때)은 채우지 않는다. */}
              <div
                className="absolute inset-0"
                style={{
                  WebkitMaskImage: BLUR_MASK,
                  maskImage: BLUR_MASK,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  {...lazy}
                  alt=""
                  decoding="async"
                  className="h-full w-full scale-110 object-cover blur-2xl"
                />
              </div>
              {/* 사진 전체(3:2)가 잘리지 않고 창에 맞춰 최대한 크게, 화면 위쪽에 붙어 보인다. 아래 가장자리는 배경색으로 서서히 사라진다. */}
              <div
                className="absolute left-1/2 top-0 -translate-x-1/2"
                style={{
                  width: "min(100cqw, 150cqh)",
                  aspectRatio: "3 / 2",
                  WebkitMaskImage: PHOTO_FADE,
                  maskImage: PHOTO_FADE,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  {...lazy}
                  alt=""
                  width={1920}
                  height={1280}
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          );
        })}
      </div>
      {/* 글자 가독성을 위한 막: 사이트 배경색(라이트=밝게, 다크=어둡게)을 덮어 본문 글자색이 그대로 읽힌다 */}
      <div className="absolute inset-0 bg-gradient-to-b from-background/60 via-background/70 to-background/85" />
    </div>
  );
}
