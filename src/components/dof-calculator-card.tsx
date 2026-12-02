"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { parseExifFile } from "@/lib/exif";
import { inferSensorFromCameraModel } from "@/lib/camera-sensor-map";
import { extractRawPreviewBlob, isRawExtension } from "@/lib/raw-exif";
import { publishShareState } from "@/lib/share-state";
import {
  parseBoundedNumber,
  parseNumberChoice,
  parseStringChoice,
  readSharedParams,
} from "@/lib/shared-params";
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
  calculateDof,
  formatDistanceMeters,
  inferSensorFromCropFactor,
  type SensorPresetId,
} from "@/lib/dof-calculator";

export function DofCalculatorCard() {
  const t = useTranslations("DofCalculator");

  const [focalLength, setFocalLength] = React.useState(
    DEFAULT_FOCAL_LENGTH_MM,
  );
  const [aperture, setAperture] = React.useState(DEFAULT_APERTURE);
  const [sensorId, setSensorId] = React.useState<SensorPresetId>("full-frame");
  const [customCoc, setCustomCoc] = React.useState(0.03);
  const [subjectDistance, setSubjectDistance] = React.useState(
    DEFAULT_SUBJECT_DISTANCE_M,
  );

  // 공유 링크(?f=&a=&s=&c=&d=)로 들어온 경우 입력값을 채운다. 서버 렌더링 결과(기본값)와
  // 첫 화면을 맞추기 위해 마운트 직후에 한 번만 읽는다. 허용 범위 밖의 값은 무시한다.
  /* eslint-disable react-hooks/set-state-in-effect */
  React.useEffect(() => {
    const q = readSharedParams();
    if (!q) return;
    const f = parseBoundedNumber(q.get("f"), 1, 2000);
    const a = parseNumberChoice(q.get("a"), APERTURE_STEPS);
    const s = parseStringChoice(
      q.get("s"),
      SENSOR_PRESETS.map((p) => p.id),
    );
    const c = parseBoundedNumber(q.get("c"), MIN_CUSTOM_COC_MM, MAX_CUSTOM_COC_MM);
    const d = parseBoundedNumber(q.get("d"), 0.1, 100000);
    if (f !== null) setFocalLength(f);
    if (a !== null) setAperture(a);
    if (s !== null) setSensorId(s);
    if (c !== null) setCustomCoc(c);
    if (d !== null) setSubjectDistance(d);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const [isDragging, setIsDragging] = React.useState(false);
  const [photoBusy, setPhotoBusy] = React.useState(false);
  const [photoMessage, setPhotoMessage] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [photoInfo, setPhotoInfo] = React.useState<{
    name: string;
    thumbUrl: string | null;
    focal: string | null;
    aperture: string | null;
    sensor: string | null;
  } | null>(null);
  const thumbUrlRef = React.useRef<string | null>(null);
  const setThumb = (url: string | null) => {
    if (thumbUrlRef.current) URL.revokeObjectURL(thumbUrlRef.current);
    thumbUrlRef.current = url;
  };
  React.useEffect(() => () => setThumb(null), []);

  // 사진 1장의 EXIF에서 초점거리·조리개·센서 크기를 읽어 입력값에 채운다.
  // 브라우저 안에서만 처리하며 사진은 저장·전송하지 않는다. 피사체 거리는 건드리지 않는다.
  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(true);
    setPhotoMessage(null);
    try {
      const data = await parseExifFile(file);
      let thumb: string | null = null;
      try {
        if (isRawExtension(file.name)) {
          const blob = await extractRawPreviewBlob(file);
          if (blob) thumb = URL.createObjectURL(blob);
        } else if (file.type.startsWith("image/")) {
          thumb = URL.createObjectURL(file);
        }
      } catch {
        thumb = null;
      }
      const items: string[] = [];
      if (data.focalLengthMm !== null) {
        const mm = Math.round(data.focalLengthMm * 10) / 10;
        if (mm >= 1 && mm <= 2000) {
          setFocalLength(mm);
          items.push("F:" + t("photoItemFocal", { value: mm }));
        }
      }
      const apertureValue = data.aperture ? Number(data.aperture.replace("f/", "")) : NaN;
      if (Number.isFinite(apertureValue) && apertureValue > 0) {
        // 목록에 없는 값은 8% 이내로 가장 가까운 값으로 맞추고 그 사실을 카드에 표시한다.
        const nearest = APERTURE_STEPS.reduce((best, f) =>
          Math.abs(Math.log(f / apertureValue)) <
          Math.abs(Math.log(best / apertureValue))
            ? f
            : best,
        );
        if (Math.abs(Math.log(nearest / apertureValue)) <= 0.08) {
          setAperture(nearest);
          items.push(
            "A:" +
              (nearest === apertureValue
                ? t("photoItemAperture", { value: nearest })
                : t("photoItemApertureNear", {
                    from: apertureValue,
                    value: nearest,
                  })),
          );
        }
      }
      const inferred =
        inferSensorFromCropFactor(data.focalLengthMm, data.focalLength35mm) ??
        inferSensorFromCameraModel(data.camera);
      if (inferred) {
        setSensorId(inferred);
        const label = SENSOR_PRESETS.find((s) => s.id === inferred)?.label ?? inferred;
        items.push("S:" + t("photoItemSensor", { value: label }));
      }
      setThumb(thumb);
      setPhotoInfo({
        name: file.name,
        thumbUrl: thumb,
        focal: items.find((x) => x.startsWith("F:"))?.slice(2) ?? null,
        aperture: items.find((x) => x.startsWith("A:"))?.slice(2) ?? null,
        sensor: items.find((x) => x.startsWith("S:"))?.slice(2) ?? null,
      });
      if (items.length === 0) setPhotoMessage(t("photoNone"));
    } catch {
      setThumb(null);
      setPhotoInfo(null);
      setPhotoMessage(t("photoError"));
    } finally {
      setPhotoBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const sensor =
    SENSOR_PRESETS.find((s) => s.id === sensorId) ?? SENSOR_PRESETS[0];
  const coc = sensor.circleOfConfusionMm ?? customCoc;

  const result = calculateDof(focalLength, aperture, coc, subjectDistance);

  // 페이지 하단 공유 버튼이 쓸 현재 입력값(링크)과 결과 요약(문구)을 올린다.
  const shareQuery = new URLSearchParams({
    f: String(focalLength),
    a: String(aperture),
    s: sensorId,
    ...(sensorId === "custom" ? { c: String(customCoc) } : {}),
    d: String(subjectDistance),
  }).toString();
  const shareText = result
    ? t("shareText", {
        focal: focalLength,
        aperture,
        sensor: sensorId === "custom" ? t("customSensor") : sensor.label,
        distance: subjectDistance,
        dof:
          result.totalDofMeters === null
            ? t("infinity")
            : formatDistanceMeters(result.totalDofMeters),
      })
    : null;
  React.useEffect(() => {
    publishShareState(
      "/tools/dof-calculator",
      shareText === null ? null : { query: shareQuery, text: shareText },
    );
  }, [shareQuery, shareText]);
  React.useEffect(
    () => () => publishShareState("/tools/dof-calculator", null),
    [],
  );

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {t("cardTitle")}
      </h2>
      <div className="flex flex-col gap-3 text-sm">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handlePhoto(e.dataTransfer.files[0]);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-3 py-4 text-center transition-colors ${
            isDragging
              ? "border-primary bg-primary/10"
              : "border-border hover:border-primary/60"
          }`}
        >
          <span className="font-medium">
            {photoBusy ? t("photoLoading") : isDragging ? t("photoDropActive") : t("photoDropHint")}
          </span>
          <span className="text-xs text-muted-foreground">{t("photoSub")}</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.arw,.cr2,.cr3,.nef,.raf,.orf,.rw2,.dng,.pef,.srw"
            className="sr-only"
            onChange={(e) => void handlePhoto(e.target.files?.[0])}
          />
        </div>
        {photoInfo ? (
          <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-2">
            {photoInfo.thumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoInfo.thumbUrl}
                alt=""
                className="size-14 shrink-0 rounded-md object-cover"
              />
            ) : (
              <div className="size-14 shrink-0 rounded-md bg-muted" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs">
              <span className="truncate font-medium text-sm">{photoInfo.name}</span>
              <span className="text-muted-foreground">
                {photoInfo.focal ?? t("photoFocalMissing")} ·{" "}
                {photoInfo.aperture ?? t("photoApertureMissing")} ·{" "}
                {photoInfo.sensor ?? t("photoSensorMissing")}
              </span>
            </div>
            <button
              type="button"
              aria-label={t("photoRemove")}
              onClick={() => {
                setThumb(null);
                setPhotoInfo(null);
                setPhotoMessage(null);
              }}
              className="shrink-0 rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              ✕
            </button>
          </div>
        ) : null}
        {photoMessage ? (
          <p className="text-xs text-muted-foreground" role="status">
            {photoMessage}
          </p>
        ) : null}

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
            <span className="text-muted-foreground">
              {t("customCocLabel")}
            </span>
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
          <span className="text-muted-foreground">
            {t("subjectDistance")}
          </span>
          <Input
            type="number"
            min={0.1}
            step={0.1}
            value={subjectDistance}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (Number.isFinite(next)) setSubjectDistance(next);
            }}
          />
        </label>

        {result ? (
          <div className="mt-1 flex flex-col gap-2 rounded-lg bg-primary/10 px-3 py-3">
            <Row
              label={t("hyperfocal")}
              value={formatDistanceMeters(result.hyperfocalMeters)}
            />
            <Row
              label={t("nearLimit")}
              value={formatDistanceMeters(result.nearLimitMeters)}
            />
            <Row
              label={t("farLimit")}
              value={
                result.farLimitMeters === null
                  ? t("infinity")
                  : formatDistanceMeters(result.farLimitMeters)
              }
            />
            <Row
              label={t("totalDof")}
              value={
                result.totalDofMeters === null
                  ? t("infinity")
                  : formatDistanceMeters(result.totalDofMeters)
              }
              emphasize
            />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{t("invalidInput")}</p>
        )}
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={emphasize ? "text-lg font-semibold text-primary" : "font-medium"}
      >
        {value}
      </span>
    </div>
  );
}
