"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseExifFile, type ParsedExif } from "@/lib/exif";
import { readFullMetadata } from "@/lib/exif-full";
import { assessPrivacyRisk, type PrivacyRisk } from "@/lib/privacy-risk";
import { PrivacyRiskBadge } from "@/components/privacy-risk-badge";
import { removeMetadataFromFile, type ImageMetadataFormat } from "@/lib/metadata-remover";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ACCEPT_ATTR = "image/jpeg,image/png,image/webp";
const MAX_FILES = 20;

type FileStatus = "analyzing" | "ready" | "processing" | "done" | "unsupported" | "error";

type FileEntry = {
  id: string;
  file: File;
  status: FileStatus;
  summary: ParsedExif | null;
  /** 처리 전 개인정보 노출 위험 등급(2026-12-03). 읽지 못하면 null. */
  risk: PrivacyRisk | null;
  resultBlob: Blob | null;
  resultUrl: string | null;
  /** 처리 후 파일 크기(바이트) — 결과 요약의 "용량 변화" 표시용(2026-10-19). */
  resultSize: number | null;
  /** 처리 당시 선택한 방식 — GPS만 제거했는지, 전체를 제거했는지. */
  resultMode: "gpsOnly" | "all" | null;
  errorMessage: string | null;
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export function ExifRemoverCard() {
  const t = useTranslations("ExifRemover");

  const [entries, setEntries] = React.useState<FileEntry[]>([]);
  const [gpsOnly, setGpsOnly] = React.useState(false);
  const [removeIptc, setRemoveIptc] = React.useState(true);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [isZipping, setIsZipping] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  // 끌어다 놓기(2026-12-03): 뷰어의 업로드 영역처럼 점선 영역에 사진을 놓아도 되고, 클릭해서 여러 장을 고를 수도 있다.
  const [isDragging, setIsDragging] = React.useState(false);

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, Math.max(0, MAX_FILES - entries.length));

    const newEntries: FileEntry[] = files.map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
      file,
      status: ACCEPTED_TYPES.includes(file.type) ? "analyzing" : "unsupported",
      summary: null,
      risk: null,
      resultBlob: null,
      resultUrl: null,
      resultSize: null,
      resultMode: null,
      errorMessage: null,
    }));

    setEntries((prev) => [...prev, ...newEntries]);

    for (const entry of newEntries) {
      if (entry.status !== "analyzing") continue;
      parseExifFile(entry.file)
        .then(async (summary) => {
          // 일련번호·소유자 이름은 전체 메타데이터에 있다. 읽지 못해도 GPS가 있으면 "높음"은 확정이다.
          let risk: PrivacyRisk | null = null;
          try {
            risk = assessPrivacyRisk(summary.gps !== null, await readFullMetadata(entry.file));
          } catch {
            risk = summary.gps ? assessPrivacyRisk(true, null) : null;
          }
          setEntries((prev) =>
            prev.map((e) => (e.id === entry.id ? { ...e, summary, risk, status: "ready" } : e)),
          );
        })
        .catch(() => {
          setEntries((prev) =>
            prev.map((e) => (e.id === entry.id ? { ...e, status: "ready", summary: null } : e)),
          );
        });
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeEntry = (id: string) => {
    setEntries((prev) => {
      const target = prev.find((e) => e.id === id);
      if (target?.resultUrl) URL.revokeObjectURL(target.resultUrl);
      return prev.filter((e) => e.id !== id);
    });
  };

  // 목록 일괄 초기화(2026-12-03): 확인창 없이 바로 비운다. 결과 파일의 임시 주소도 함께 해제한다.
  const clearAll = () => {
    for (const entry of entries) {
      if (entry.resultUrl) URL.revokeObjectURL(entry.resultUrl);
    }
    setEntries([]);
  };

  const processAll = async () => {
    setIsProcessing(true);
    const targets = entries.filter((e) => e.status === "ready" || e.status === "error");
    for (const target of targets) {
      setEntries((prev) => prev.map((e) => (e.id === target.id ? { ...e, status: "processing" } : e)));
      try {
        const result = await removeMetadataFromFile(target.file, { gpsOnly, removeIptc });
        if (!result) {
          setEntries((prev) =>
            prev.map((e) => (e.id === target.id ? { ...e, status: "unsupported" } : e)),
          );
          continue;
        }
        const url = URL.createObjectURL(result.blob);
        setEntries((prev) =>
          prev.map((e) =>
            e.id === target.id
              ? {
                  ...e,
                  status: "done",
                  resultBlob: result.blob,
                  resultUrl: url,
                  resultSize: result.blob.size,
                  resultMode: gpsOnly ? "gpsOnly" : "all",
                  errorMessage: null,
                }
              : e,
          ),
        );
      } catch (err) {
        setEntries((prev) =>
          prev.map((e) =>
            e.id === target.id
              ? { ...e, status: "error", errorMessage: err instanceof Error ? err.message : String(err) }
              : e,
          ),
        );
      }
    }
    setIsProcessing(false);
  };

  const downloadAllAsZip = async () => {
    const doneEntries = entries.filter((e) => e.status === "done" && e.resultBlob);
    if (doneEntries.length === 0) return;
    setIsZipping(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      for (const entry of doneEntries) {
        zip.file(entry.file.name, entry.resultBlob as Blob);
      }
      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "exiflens-cleaned-photos.zip";
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsZipping(false);
    }
  };

  const readyCount = entries.filter((e) => e.status === "ready").length;
  const doneCount = entries.filter((e) => e.status === "done").length;

  return (
    <div data-clarity-mask="True" className="rounded-xl border border-border bg-card p-5">
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {t("cardTitle")}
      </h2>
      <p className="mb-4 text-xs text-muted-foreground">{t("privacyNote")}</p>

      <div className="flex flex-col gap-3 text-sm">
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground">{t("uploadLabel")}</span>
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilesAdded(e.dataTransfer.files);
            }}
            className={cn(
              "flex min-h-[110px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-card/50 px-6 py-6 text-center transition-colors hover:border-primary/60",
              isDragging && "border-primary bg-primary/5",
            )}
          >
            <Upload className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {isDragging ? t("dropActive") : t("dropHint")}
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              multiple
              aria-label={t("uploadLabel")}
              className="sr-only"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => handleFilesAdded(e.target.files)}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("formatNote")}</p>

        {entries.length > 0 ? (
          <div className="flex flex-col gap-2">
            {entries.map((entry) => (
              <FileRow key={entry.id} entry={entry} onRemove={() => removeEntry(entry.id)} t={t} />
            ))}
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearAll}
                disabled={isProcessing || isZipping}
              >
                {t("clearAll")}
              </Button>
            </div>
          </div>
        ) : null}

        <div className="mt-1 flex flex-col gap-3 rounded-lg border border-border px-3 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("advancedTitle")}
          </h3>

          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={gpsOnly}
              onChange={(e) => setGpsOnly(e.target.checked)}
            />
            <span>
              <span className="block">{t("gpsOnlyLabel")}</span>
              <span className="block text-xs text-muted-foreground">{t("gpsOnlyHint")}</span>
            </span>
          </label>

          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={removeIptc}
              onChange={(e) => setRemoveIptc(e.target.checked)}
            />
            <span>
              <span className="block">{t("removeIptcLabel")}</span>
              <span className="block text-xs text-muted-foreground">{t("removeIptcHint")}</span>
            </span>
          </label>
        </div>

        <div className="mt-1 flex flex-wrap gap-2">
          <Button onClick={processAll} disabled={readyCount === 0 || isProcessing}>
            {isProcessing ? t("processingButton") : t("processButton", { count: readyCount })}
          </Button>
          {doneCount > 1 ? (
            <Button variant="secondary" onClick={downloadAllAsZip} disabled={isZipping}>
              {isZipping ? t("zippingButton") : t("downloadZipButton", { count: doneCount })}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * 처리 결과 한 줄 요약(2026-10-19). 제거 항목은 처리 전 분석에서 확인된 정보를 기준으로 한다 —
 * "GPS 없음"이어도 XMP 안에 위치 정보가 있을 수 있으므로 "없었다"고 단정하는 문구는 쓰지 않는다.
 */
function removedSummary(entry: FileEntry, t: ReturnType<typeof useTranslations>): string {
  if (entry.resultMode === "gpsOnly") return t("resultGpsOnly");
  const s = entry.summary;
  const items: string[] = [];
  if (s?.camera || s?.lens) items.push(t("removedCamera"));
  if (s?.shutterSpeedLabel || s?.aperture || s?.iso || s?.focalLength) items.push(t("removedSettings"));
  if (s?.gps) items.push(t("removedGps"));
  if (s?.takenAt) items.push(t("removedTakenAt"));
  items.push(t("removedOther"));
  return t("resultRemoved", { items: items.join(t("resultSeparator")) });
}

function FileRow({
  entry,
  onRemove,
  t,
}: {
  entry: FileEntry;
  onRemove: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const tRisk = useTranslations("PrivacyRisk");
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{entry.file.name}</p>
        <p className="text-muted-foreground">
          {formatFileSize(entry.file.size)}
          {entry.summary ? (
            <>
              {" · "}
              {entry.summary.camera ? entry.summary.camera : t("noCameraInfo")}
              {" · "}
              {entry.summary.gps ? t("gpsPresent") : t("gpsAbsent")}
              {entry.summary.takenAt ? ` · ${entry.summary.takenAt}` : ""}
            </>
          ) : null}
        </p>
        {entry.risk ? (
          <p className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
            {entry.status === "done" ? tRisk("labelBefore") : tRisk("label")}
            <PrivacyRiskBadge level={entry.risk.level} />
          </p>
        ) : null}
        {entry.status === "done" && entry.resultSize !== null ? (
          <p className="text-muted-foreground">
            {t("resultSizeChange", {
              before: formatFileSize(entry.file.size),
              after: formatFileSize(entry.resultSize),
            })}
            {" · "}
            {removedSummary(entry, t)}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <StatusBadge status={entry.status} t={t} />
        {entry.status === "done" && entry.resultUrl ? (
          <a
            href={entry.resultUrl}
            download={entry.file.name}
            className="text-primary underline underline-offset-2"
          >
            {t("downloadOne")}
          </a>
        ) : null}
        {entry.status === "error" && entry.errorMessage ? (
          <span className="text-destructive">{entry.errorMessage}</span>
        ) : null}
        <button
          type="button"
          onClick={onRemove}
          className="text-muted-foreground hover:text-foreground"
          aria-label={t("removeFile")}
        >
          ×
        </button>
      </div>
    </div>
  );
}

function StatusBadge({
  status,
  t,
}: {
  status: FileStatus;
  t: ReturnType<typeof useTranslations>;
}) {
  const label =
    status === "analyzing"
      ? t("statusAnalyzing")
      : status === "ready"
        ? t("statusReady")
        : status === "processing"
          ? t("statusProcessing")
          : status === "done"
            ? t("statusDone")
            : status === "unsupported"
              ? t("statusUnsupported")
              : t("statusError");

  const colorClass =
    status === "done"
      ? "text-primary"
      : status === "error" || status === "unsupported"
        ? "text-destructive"
        : "text-muted-foreground";

  return <span className={colorClass}>{label}</span>;
}

export type { ImageMetadataFormat };
