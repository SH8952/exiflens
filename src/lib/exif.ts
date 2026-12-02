export type ParsedExif = {
  fileName: string;
  camera: string | null;
  lens: string | null;
  shutterSpeedLabel: string | null;
  /** Base shutter speed converted to seconds, used by the ND filter calculator. */
  shutterSpeedSeconds: number | null;
  aperture: string | null;
  iso: string | null;
  focalLength: string | null;
  /** Actual focal length in mm (number), for calculators. */
  focalLengthMm: number | null;
  /** 35mm-equivalent focal length in mm, when the camera recorded it. */
  focalLength35mm: number | null;
  /** Decimal-degree GPS coordinates, when the photo has embedded location data. */
  gps: { latitude: number; longitude: number } | null;
  /** Date the photo was taken, formatted "YYYY-MM-DD" (used by the EXIF frame generator). */
  takenAt: string | null;
};

const ACCEPTED_MIME_PREFIXES = ["image/"];
// Common camera RAW extensions that browsers often report with an empty/octet-stream MIME type.
const ACCEPTED_RAW_EXTENSIONS = [
  ".arw",
  ".cr2",
  ".cr3",
  ".nef",
  ".raf",
  ".rw2",
  ".orf",
  ".dng",
  ".pef",
  ".srw",
];

export function isSupportedImageFile(file: File): boolean {
  if (ACCEPTED_MIME_PREFIXES.some((prefix) => file.type.startsWith(prefix))) {
    return true;
  }
  const name = file.name.toLowerCase();
  return ACCEPTED_RAW_EXTENSIONS.some((ext) => name.endsWith(ext));
}

/** `accept` attribute for file inputs — shared by every upload/replace entry point. */
export const FILE_INPUT_ACCEPT = `image/*,${ACCEPTED_RAW_EXTENSIONS.join(",")}`;

// No browser can decode HEIC/HEIF as a raster `<img>`/canvas source (Canon
// RAW etc. used to be in this list too, but the EXIF Frame Generator now
// extracts each RAW file's embedded JPEG preview via LibRaw instead of
// attempting a direct decode — see `extractRawPreviewBlob` in
// `@/lib/raw-exif` — so RAW is no longer categorically unsupported here).
const CANVAS_UNSUPPORTED_EXTENSIONS = [".heic", ".heif"];
const CANVAS_UNSUPPORTED_MIME_TYPES = ["image/heic", "image/heif"];

/**
 * True when a file that passed `isSupportedImageFile` (so EXIF parsing
 * succeeded) is nonetheless a format no browser can render as an image —
 * HEIC/HEIF (the default photo format on many iPhones, and some Android
 * phones when "high efficiency" capture is enabled).
 */
export function isCanvasUnsupportedFormat(
  fileName: string,
  mimeType: string | null,
): boolean {
  const type = (mimeType ?? "").toLowerCase();
  if (CANVAS_UNSUPPORTED_MIME_TYPES.includes(type)) return true;
  const name = fileName.toLowerCase();
  return CANVAS_UNSUPPORTED_EXTENSIONS.some((ext) => name.endsWith(ext));
}

/** Formats a rational EXIF value (e.g. shutter speed [1, 125]) as seconds. */
function rationalToSeconds(value: [number, number] | undefined): number | null {
  if (!value || value[1] === 0) return null;
  return value[0] / value[1];
}

/**
 * Formats a shutter speed given in seconds the way photographers read it:
 * a fraction below 1 second (e.g. "1/125s"), a decimal above (e.g. "8.2s").
 * Shared by the EXIF panel and the ND filter calculator's base-speed picker.
 */
export function formatShutterSpeed(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds >= 1) {
    const rounded = Math.round(seconds * 10) / 10;
    return `${rounded}s`;
  }
  const denominator = Math.round(1 / seconds);
  return `1/${denominator}s`;
}

function formatAperture(value: [number, number] | undefined): string | null {
  const decimal = rationalToSeconds(value);
  if (decimal === null) return null;
  return `f/${decimal.toFixed(1)}`;
}

function formatFocalLength(value: [number, number] | undefined): string | null {
  const mm = rationalToSeconds(value);
  if (mm === null) return null;
  return `${Math.round(mm)}mm`;
}

function parsePositiveNumber(value: unknown): number | null {
  const n = Array.isArray(value) ? Number(value[0]) : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function firstString(value: string[] | string | undefined): string | null {
  if (!value) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

/**
 * EXIF stores dates as "YYYY:MM:DD HH:MM:SS". Reformats to
 * "YYYY-MM-DD HH:MM:SS" for display on the EXIF frame generator's photo
 * caption (석한 요청: 초 단위까지 표시). Falls back to date-only if the EXIF
 * value has no time portion.
 */
function formatTakenDate(value: string | undefined): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4}):(\d{2}):(\d{2})(?:\s+(\d{2}):(\d{2}):(\d{2}))?/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const datePart = `${year}-${month}-${day}`;
  if (hour === undefined) return datePart;
  return `${datePart} ${hour}:${minute}:${second}`;
}

/**
 * Combines the EXIF Make and Model fields into a single camera name,
 * avoiding duplication for brands (e.g. Canon, Panasonic) whose Model
 * field already includes the manufacturer name, e.g. "Canon EOS R7".
 */
function combineMakeAndModel(
  make: string | null,
  model: string | null,
): string | null {
  if (!make) return model;
  if (!model) return make;
  if (model.toLowerCase().startsWith(make.toLowerCase())) return model;
  return `${make} ${model}`;
}

/**
 * Parses EXIF metadata from an image file entirely in the browser.
 * The file's bytes never leave the client — no network request is made.
 *
 * `exifreader` is loaded lazily (dynamic import) instead of at module scope
 * so it isn't part of the initial page bundle every visitor downloads —
 * it's only fetched once someone actually drops/selects a photo. (PSI 성능
 * 개선: 초기 로딩에 불필요한 자바스크립트 제거, 2026-08-29)
 */
export async function parseExifFile(file: File): Promise<ParsedExif> {
  // Camera RAW files never reliably parsed via exifreader (see the comment
  // on RAW_EXTENSIONS in @/lib/raw-exif) — route them to LibRaw instead of
  // attempting exifreader's generic TIFF parser, which either throws
  // outright (Canon .cr3 isn't even recognized as an image) or silently
  // misses fields depending on the camera/format variant.
  const { isRawExtension, parseRawExifFile } = await import("./raw-exif");
  if (isRawExtension(file.name)) {
    return parseRawExifFile(file);
  }

  const { default: ExifReader } = await import("exifreader");
  const tags = await ExifReader.load(file, { expanded: true });
  const exif = tags.exif ?? {};

  const cameraMake = firstString(exif.Make?.value as string[] | string | undefined);
  const cameraModel = firstString(exif.Model?.value as string[] | string | undefined);
  const camera = combineMakeAndModel(cameraMake, cameraModel);

  const lens = firstString(exif.LensModel?.value as string[] | string | undefined);

  const shutterSeconds = rationalToSeconds(
    exif.ExposureTime?.value as [number, number] | undefined,
  );

  const iso = exif.ISOSpeedRatings
    ? String(
        Array.isArray(exif.ISOSpeedRatings.value)
          ? exif.ISOSpeedRatings.value[0]
          : exif.ISOSpeedRatings.value,
      )
    : null;

  const takenAt = formatTakenDate(
    firstString(exif.DateTimeOriginal?.value as string[] | string | undefined) ??
      undefined,
  );

  // `expanded: true` above gives us `tags.gps` already resolved to signed
  // decimal degrees (S/W hemispheres negated) — no separate hemisphere-ref
  // handling needed here, unlike the RAW/LibRaw path (석한 요청, 2026-08-31:
  // 추출된 EXIF 목록에 GPS 위치 추가).
  const gpsGroup = tags.gps;
  const gps =
    gpsGroup &&
    typeof gpsGroup.Latitude === "number" &&
    typeof gpsGroup.Longitude === "number" &&
    Number.isFinite(gpsGroup.Latitude) &&
    Number.isFinite(gpsGroup.Longitude)
      ? { latitude: gpsGroup.Latitude, longitude: gpsGroup.Longitude }
      : null;

  return {
    fileName: file.name,
    camera,
    lens,
    shutterSpeedLabel: formatShutterSpeed(shutterSeconds),
    shutterSpeedSeconds: shutterSeconds,
    aperture: formatAperture(exif.FNumber?.value as [number, number] | undefined),
    iso,
    focalLength: formatFocalLength(exif.FocalLength?.value as [number, number] | undefined),
    focalLengthMm: rationalToSeconds(exif.FocalLength?.value as [number, number] | undefined),
    focalLength35mm: parsePositiveNumber(exif.FocalLengthIn35mmFilm?.value),
    gps,
    takenAt,
  };
}

export class ExifParseError extends Error {}
