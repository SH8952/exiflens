import type { FullMetadataGroup } from "@/lib/exif-full";

/**
 * 개인정보 노출 위험 등급(2026-12-03, 석한 요청). 브라우저 안에서 이미 읽은 메타데이터만 사용하고
 * 외부로 아무것도 보내지 않는다. 기준은 단순 규칙이다.
 *  - 높음: GPS 위치 좌표가 있음
 *  - 중간: GPS는 없지만 기기 일련번호 또는 촬영자·소유자 이름이 있음
 *  - 낮음: 위의 정보가 확인되지 않음(기종·촬영 설정·날짜 정도만 있는 경우 포함)
 * "없다"고 단정하지 않는다 — 읽지 못한 영역에 정보가 있을 수 있으므로 문구는 "확인되지 않음"을 쓴다.
 */
export type PrivacyRiskLevel = "low" | "medium" | "high";
export type PrivacyRiskReason = "gps" | "serial" | "owner";
export type PrivacyRisk = { level: PrivacyRiskLevel; reasons: PrivacyRiskReason[] };

const SERIAL_NAMES = new Set([
  "bodyserialnumber",
  "serialnumber",
  "cameraserialnumber",
  "internalserialnumber",
  "lensserialnumber",
]);
const OWNER_NAMES = new Set(["ownername", "cameraownername", "artist", "xpauthor"]);

export function assessPrivacyRisk(
  hasGps: boolean,
  groups: FullMetadataGroup[] | null,
): PrivacyRisk {
  const reasons: PrivacyRiskReason[] = [];
  if (hasGps) reasons.push("gps");
  if (groups) {
    const entries = groups.flatMap((g) => g.entries);
    const has = (names: Set<string>) =>
      entries.some((e) => names.has(e.name.toLowerCase()) && e.value.trim() !== "");
    if (has(SERIAL_NAMES)) reasons.push("serial");
    if (has(OWNER_NAMES)) reasons.push("owner");
  }
  const level: PrivacyRiskLevel = hasGps
    ? "high"
    : reasons.length > 0
      ? "medium"
      : "low";
  return { level, reasons };
}
