"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { useSharePublish } from "@/lib/use-share-publish";
import {
  parseBoundedNumber,
  parseNumberChoice,
  parseStringChoice,
  readSharedParams,
} from "@/lib/shared-params";
import { Input } from "@/components/ui/input";
import { PhotoAutofillZone } from "@/components/photo-autofill-zone";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  APERTURE_STEPS,
  DEFAULT_APERTURE,
  DEFAULT_FOCAL_LENGTH_MM,
  DEFAULT_SUBJECT_DISTANCE_M,
  MAX_CUSTOM_COC_MM,
  MIN_CUSTOM_COC_MM,
  SENSOR_PRESETS,
  calculateDiffraction,
  calculateDof,
  formatAperture,
  formatDistanceMeters,
  formatMicrons,
  type SensorPresetId,
} from "@/lib/dof-calculator";

export function AdvancedDofDiffractionCard() {
  const t = useTranslations("AdvancedDofDiffractionCalculator");

  const [focalLength, setFocalLength] = React.useState(DEFAULT_FOCAL_LENGTH_MM);
  const [aperture, setAperture] = React.useState(DEFAULT_APERTURE);
  const [subjectDistance, setSubjectDistance] = React.useState(
    DEFAULT_SUBJECT_DISTANCE_M,
  );
  const [sensorId, setSensorId] = React.useState<SensorPresetId>("full-frame");
  const [customCoc, setCustomCoc] = React.useState(0.03);

  // 공유 링크로 들어온 경우 입력값을 채운다. 서버 렌더링 결과(기본값)와 첫 화면을 맞추기 위해
  // 마운트 직후 한 번만 읽고, 허용 범위·목록 밖의 값은 무시한다.
  /* eslint-disable react-hooks/set-state-in-effect */
  React.useEffect(() => {
    const q = readSharedParams();
    if (!q) return;
    const f = parseBoundedNumber(q.get("f"), 1, 2000);
    const a = parseNumberChoice(q.get("a"), APERTURE_STEPS);
    const d = parseBoundedNumber(q.get("d"), 0.01, 100000);
    const s = parseStringChoice(
      q.get("s"),
      SENSOR_PRESETS.map((p) => p.id),
    );
    const c = parseBoundedNumber(q.get("c"), MIN_CUSTOM_COC_MM, MAX_CUSTOM_COC_MM);
    if (f !== null) setFocalLength(f);
    if (a !== null) setAperture(a);
    if (d !== null) setSubjectDistance(d);
    if (s !== null) setSensorId(s);
    if (c !== null) setCustomCoc(c);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const sensor =
    SENSOR_PRESETS.find((s) => s.id === sensorId) ?? SENSOR_PRESETS[0];
  const coc = sensor.circleOfConfusionMm ?? customCoc;

  const dof = calculateDof(focalLength, aperture, coc, subjectDistance);
  const diffraction = calculateDiffraction(aperture, coc);

  // 페이지 하단 공유 버튼이 쓸 현재 입력값(링크)과 결과 요약(문구)을 올린다.
  const shareQuery = new URLSearchParams({
    f: String(focalLength),
    a: String(aperture),
    d: String(subjectDistance),
    s: sensorId,
    ...(sensorId === "custom" ? { c: String(customCoc) } : {}),
  }).toString();
  const shareText =
    dof && diffraction
      ? t("shareText", {
          focal: focalLength,
          aperture,
          sensor: sensorId === "custom" ? t("customSensor") : sensor.label,
          distance: subjectDistance,
          dof:
            dof.totalDofMeters === null
              ? t("infinity")
              : formatDistanceMeters(dof.totalDofMeters),
          limit: formatAperture(diffraction.diffractionLimitedAperture),
        })
      : null;
  useSharePublish("/tools/advanced-dof-diffraction-calculator", shareQuery, shareText);

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {t("cardTitle")}
      </h2>
      <div className="flex flex-col gap-3 text-sm">
        <PhotoAutofillZone
          onApply={(v) => {
            if (v.focalMm !== null) setFocalLength(v.focalMm);
            if (v.aperture !== null) setAperture(v.aperture);
            if (v.sensorId !== null) setSensorId(v.sensorId);
          }}
        />
        <label className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">{t("focalLength")}</span>
          <Input
            type="number"
            min={1}
            max={2000}
            value={focalLength}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (Number.isFinite(next)) setFocalLength(next);
            }}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">{t("sensor")}</span>
          <Select
            value={sensorId}
            onValueChange={(value) => setSensorId(value as SensorPresetId)}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SENSOR_PRESETS.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.id === "custom" ? t("customSensor") : s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        {sensorId === "custom" ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-muted-foreground">{t("customCocLabel")}</span>
            <Input
              type="number"
              step={0.001}
              min={MIN_CUSTOM_COC_MM}
              max={MAX_CUSTOM_COC_MM}
              value={customCoc}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isFinite(next)) {
                  setCustomCoc(
                    Math.min(MAX_CUSTOM_COC_MM, Math.max(MIN_CUSTOM_COC_MM, next)),
                  );
                }
              }}
            />
          </label>
        ) : null}

        <label className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">{t("aperture")}</span>
          <Select
            value={String(aperture)}
            onValueChange={(value) => setAperture(Number(value))}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {APERTURE_STEPS.map((f) => (
                <SelectItem key={f} value={String(f)}>
                  f/{f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">{t("subjectDistance")}</span>
          <Input
            type="number"
            step={0.1}
            min={0.01}
            value={subjectDistance}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (Number.isFinite(next)) setSubjectDistance(next);
            }}
          />
        </label>
      </div>

      {diffraction ? (
        <div className="mt-5 flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t("diffractionTitle")}</h3>
          <div className="flex flex-col gap-2 rounded-lg bg-primary/10 px-3 py-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">
                {t("diffractionLimitedAperture")}
              </span>
              <span className="font-semibold text-primary">
                {formatAperture(diffraction.diffractionLimitedAperture)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">{t("airyDiskDiameter")}</span>
              <span className="font-medium">
                {formatMicrons(diffraction.airyDiskDiameterMm)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {diffraction.isDiffractionLimited
                ? t("diffractionWarning", {
                    aperture: formatAperture(aperture),
                  })
                : t("diffractionOk", { aperture: formatAperture(aperture) })}
            </p>
          </div>
        </div>
      ) : null}

      {dof ? (
        <div className="mt-5 flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t("dofTitle")}</h3>
          <div className="flex flex-col gap-1.5 text-sm">
            <div className="flex items-center justify-between border-b border-border/60 py-1.5">
              <span className="text-muted-foreground">{t("hyperfocal")}</span>
              <span>{formatDistanceMeters(dof.hyperfocalMeters)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-border/60 py-1.5">
              <span className="text-muted-foreground">{t("nearLimit")}</span>
              <span>{formatDistanceMeters(dof.nearLimitMeters)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-border/60 py-1.5">
              <span className="text-muted-foreground">{t("farLimit")}</span>
              <span>
                {dof.farLimitMeters === null
                  ? t("infinity")
                  : formatDistanceMeters(dof.farLimitMeters)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <span className="text-muted-foreground">{t("totalDof")}</span>
              <span>
                {dof.totalDofMeters === null
                  ? t("infinity")
                  : formatDistanceMeters(dof.totalDofMeters)}
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
