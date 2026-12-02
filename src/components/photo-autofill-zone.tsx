"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { parseExifFile } from "@/lib/exif";
import { extractRawPreviewBlob, isRawExtension } from "@/lib/raw-exif";
import { inferSensorFromCameraModel } from "@/lib/camera-sensor-map";
import {
  APERTURE_STEPS,
  SENSOR_PRESETS,
  inferSensorFromCropFactor,
  type SensorPresetId,
} from "@/lib/dof-calculator";

export type PhotoAutofillValues = {
  focalMm: number | null;
  aperture: number | null;
  sensorId: SensorPresetId | null;
};

type PhotoInfo = {
  name: string;
  thumbUrl: string | null;
  focal: string | null;
  aperture: string | null;
  sensor: string | null;
};

/**
 * Single-photo drop/click zone that reads EXIF in the browser and hands the
 * focal length, aperture and sensor size to the calculator via `onApply`.
 * Nothing is uploaded or stored. Subject distance is never touched.
 */
export function PhotoAutofillZone({
  onApply,
}: {
  onApply: (values: PhotoAutofillValues) => void;
}) {
  const t = useTranslations("PhotoAutofill");
  const [isDragging, setIsDragging] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<PhotoInfo | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const thumbUrlRef = React.useRef<string | null>(null);

  const setThumb = (url: string | null) => {
    if (thumbUrlRef.current) URL.revokeObjectURL(thumbUrlRef.current);
    thumbUrlRef.current = url;
  };
  React.useEffect(() => () => setThumb(null), []);

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setMessage(null);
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

      let focalMm: number | null = null;
      let focalText: string | null = null;
      if (data.focalLengthMm !== null) {
        const mm = Math.round(data.focalLengthMm * 10) / 10;
        if (mm >= 1 && mm <= 2000) {
          focalMm = mm;
          focalText = t("itemFocal", { value: mm });
        }
      }

      let aperture: number | null = null;
      let apertureText: string | null = null;
      const raw = data.aperture ? Number(data.aperture.replace("f/", "")) : NaN;
      if (Number.isFinite(raw) && raw > 0) {
        const nearest = APERTURE_STEPS.reduce((best, f) =>
          Math.abs(Math.log(f / raw)) < Math.abs(Math.log(best / raw)) ? f : best,
        );
        if (Math.abs(Math.log(nearest / raw)) <= 0.08) {
          aperture = nearest;
          apertureText =
            nearest === raw
              ? t("itemAperture", { value: nearest })
              : t("itemApertureNear", { from: raw, value: nearest });
        }
      }

      const sensorId =
        inferSensorFromCropFactor(data.focalLengthMm, data.focalLength35mm) ??
        inferSensorFromCameraModel(data.camera);
      const sensorText = sensorId
        ? t("itemSensor", {
            value: SENSOR_PRESETS.find((s) => s.id === sensorId)?.label ?? sensorId,
          })
        : null;

      onApply({ focalMm, aperture, sensorId });
      setThumb(thumb);
      setInfo({
        name: file.name,
        thumbUrl: thumb,
        focal: focalText,
        aperture: apertureText,
        sensor: sensorText,
      });
      if (!focalText && !apertureText && !sensorText) setMessage(t("none"));
    } catch {
      setThumb(null);
      setInfo(null);
      setMessage(t("error"));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <>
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
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-3 py-4 text-center transition-colors ${
          isDragging ? "border-primary bg-primary/10" : "border-border hover:border-primary/60"
        }`}
      >
        <span className="font-medium">
          {busy ? t("loading") : isDragging ? t("dropActive") : t("dropHint")}
        </span>
        <span className="text-xs text-muted-foreground">{t("sub")}</span>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,.arw,.cr2,.cr3,.nef,.raf,.orf,.rw2,.dng,.pef,.srw"
          className="sr-only"
          onChange={(e) => void handlePhoto(e.target.files?.[0])}
        />
      </div>
      {info ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-2">
          {info.thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={info.thumbUrl} alt="" className="size-14 shrink-0 rounded-md object-cover" />
          ) : (
            <div className="size-14 shrink-0 rounded-md bg-muted" />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs">
            <span className="truncate text-sm font-medium">{info.name}</span>
            <span className="text-muted-foreground">
              {info.focal ?? t("focalMissing")} · {info.aperture ?? t("apertureMissing")} ·{" "}
              {info.sensor ?? t("sensorMissing")}
            </span>
          </div>
          <button
            type="button"
            aria-label={t("remove")}
            onClick={() => {
              setThumb(null);
              setInfo(null);
              setMessage(null);
            }}
            className="shrink-0 rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            ✕
          </button>
        </div>
      ) : null}
      {message ? (
        <p className="text-xs text-muted-foreground" role="status">
          {message}
        </p>
      ) : null}
    </>
  );
}
