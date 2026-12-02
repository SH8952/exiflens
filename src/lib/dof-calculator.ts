export type SensorPresetId =
  | "full-frame"
  | "aps-c"
  | "micro-four-thirds"
  | "one-inch"
  | "medium-format"
  | "custom";

export type SensorPreset = {
  id: SensorPresetId;
  label: string;
  circleOfConfusionMm: number | null; // null for "custom" — value comes from user input
};

/**
 * Circle of confusion (CoC) values in millimeters. These are the
 * widely-cited default approximations used by most online DoF calculators
 * (roughly sensor diagonal / 1500-1550) — not exact per-camera-model
 * values, since acceptable blur also depends on viewing distance and
 * print/display size.
 */
export const SENSOR_PRESETS: SensorPreset[] = [
  {
    id: "full-frame",
    label: "Full Frame (36×24mm)",
    circleOfConfusionMm: 0.03,
  },
  {
    id: "aps-c",
    label: "APS-C (~23.5×15.6mm)",
    circleOfConfusionMm: 0.02,
  },
  {
    id: "micro-four-thirds",
    label: "Micro Four Thirds (17.3×13mm)",
    circleOfConfusionMm: 0.015,
  },
  {
    id: "one-inch",
    label: "1-inch (13.2×8.8mm)",
    circleOfConfusionMm: 0.011,
  },
  {
    id: "medium-format",
    label: "Medium Format (44×33mm)",
    circleOfConfusionMm: 0.036,
  },
  { id: "custom", label: "Custom", circleOfConfusionMm: null },
];

export const MIN_CUSTOM_COC_MM = 0.001;
export const MAX_CUSTOM_COC_MM = 0.1;

export const APERTURE_PRESETS = [1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22];

/**
 * Full-stop and third-stop apertures. Used by the DOF calculator's aperture
 * list so photos shot at values like f/3.5 or f/4.5 can be applied exactly.
 * (The hyperfocal table and advanced card keep the shorter APERTURE_PRESETS.)
 */
export const APERTURE_STEPS = [
  1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8,
  9, 10, 11, 13, 14, 16, 18, 20, 22,
];

export const DEFAULT_FOCAL_LENGTH_MM = 50;
export const DEFAULT_APERTURE = 2.8;
export const DEFAULT_SUBJECT_DISTANCE_M = 5;

export type DofResult = {
  hyperfocalMeters: number;
  nearLimitMeters: number;
  farLimitMeters: number | null; // null = infinity
  totalDofMeters: number | null; // null = infinity
  withinHyperfocal: boolean;
};

/**
 * Classic hyperfocal-distance depth of field formulas:
 *   H = f² / (N·c) + f
 *   Dn = (H·s) / (H + (s - f))
 *   Df = (H·s) / (H - (s - f))   (infinity when s >= H)
 * f, N, c are in millimeters; subject distance is given in meters and
 * converted internally.
 */
export function calculateDof(
  focalLengthMm: number,
  aperture: number,
  circleOfConfusionMm: number,
  subjectDistanceM: number,
): DofResult | null {
  if (
    !Number.isFinite(focalLengthMm) ||
    focalLengthMm <= 0 ||
    !Number.isFinite(aperture) ||
    aperture <= 0 ||
    !Number.isFinite(circleOfConfusionMm) ||
    circleOfConfusionMm <= 0 ||
    !Number.isFinite(subjectDistanceM) ||
    subjectDistanceM <= 0
  ) {
    return null;
  }

  const f = focalLengthMm;
  const N = aperture;
  const c = circleOfConfusionMm;
  const s = subjectDistanceM * 1000; // meters -> mm

  const hyperfocalMm = (f * f) / (N * c) + f;
  const hyperfocalMeters = hyperfocalMm / 1000;
  const withinHyperfocal = s < hyperfocalMm;

  const nearLimitMm = (hyperfocalMm * s) / (hyperfocalMm + (s - f));
  const nearLimitMeters = Math.max(0, nearLimitMm / 1000);

  if (!withinHyperfocal) {
    return {
      hyperfocalMeters,
      nearLimitMeters,
      farLimitMeters: null,
      totalDofMeters: null,
      withinHyperfocal,
    };
  }

  const farLimitMm = (hyperfocalMm * s) / (hyperfocalMm - (s - f));
  const farLimitMeters = farLimitMm / 1000;

  return {
    hyperfocalMeters,
    nearLimitMeters,
    farLimitMeters,
    totalDofMeters: farLimitMeters - nearLimitMeters,
    withinHyperfocal,
  };
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters)) return "—";
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)}km`;
  if (meters >= 10) return `${meters.toFixed(1)}m`;
  return `${meters.toFixed(2)}m`;
}

/**
 * Diffraction math (Rayleigh-criterion approximation, standard photographic
 * convention — the same one PhotoPills' "Advanced DoF" layer and most
 * online diffraction calculators use):
 *
 *   Airy disk diameter (mm) = 2.44 x wavelength(mm) x N
 *
 * Diffraction becomes visible once the Airy disk grows past the circle of
 * confusion for the sensor/viewing-size combination in use. Solving the
 * same formula for N at the point where the Airy disk equals the CoC gives
 * the "diffraction-limited aperture" for that sensor:
 *
 *   N_diffraction-limited = CoC(mm) / (2.44 x wavelength(mm))
 *
 * Wavelength defaults to ~550nm (green light, the middle of the visible
 * spectrum) — the same reference wavelength used by Cambridge in Colour
 * and most other diffraction-limit calculators.
 */
export const DEFAULT_WAVELENGTH_MM = 0.00055;

export function calculateAiryDiskDiameterMm(
  aperture: number,
  wavelengthMm: number = DEFAULT_WAVELENGTH_MM,
): number | null {
  if (
    !Number.isFinite(aperture) ||
    aperture <= 0 ||
    !Number.isFinite(wavelengthMm) ||
    wavelengthMm <= 0
  ) {
    return null;
  }
  return 2.44 * wavelengthMm * aperture;
}

export function calculateDiffractionLimitedAperture(
  circleOfConfusionMm: number,
  wavelengthMm: number = DEFAULT_WAVELENGTH_MM,
): number | null {
  if (
    !Number.isFinite(circleOfConfusionMm) ||
    circleOfConfusionMm <= 0 ||
    !Number.isFinite(wavelengthMm) ||
    wavelengthMm <= 0
  ) {
    return null;
  }
  return circleOfConfusionMm / (2.44 * wavelengthMm);
}

export type DiffractionResult = {
  airyDiskDiameterMm: number;
  diffractionLimitedAperture: number;
  isDiffractionLimited: boolean;
  /** Airy disk diameter as a multiple of the circle of confusion (1.0 = right at the limit). */
  softeningRatio: number;
};

export function calculateDiffraction(
  aperture: number,
  circleOfConfusionMm: number,
  wavelengthMm: number = DEFAULT_WAVELENGTH_MM,
): DiffractionResult | null {
  const airyDiskDiameterMm = calculateAiryDiskDiameterMm(aperture, wavelengthMm);
  const diffractionLimitedAperture = calculateDiffractionLimitedAperture(
    circleOfConfusionMm,
    wavelengthMm,
  );
  if (
    airyDiskDiameterMm === null ||
    diffractionLimitedAperture === null ||
    !Number.isFinite(circleOfConfusionMm) ||
    circleOfConfusionMm <= 0
  ) {
    return null;
  }
  const softeningRatio = airyDiskDiameterMm / circleOfConfusionMm;
  return {
    airyDiskDiameterMm,
    diffractionLimitedAperture,
    isDiffractionLimited: softeningRatio > 1,
    softeningRatio,
  };
}

export function formatAperture(aperture: number): string {
  return `f/${aperture.toFixed(1)}`;
}

export function formatMicrons(mm: number): string {
  return `${(mm * 1000).toFixed(1)}µm`;
}

/**
 * Infers a sensor preset from the crop factor (35mm-equivalent focal length
 * divided by the actual focal length). Returns null when the value does not
 * match any preset range, so the caller leaves the sensor untouched.
 */
export function inferSensorFromCropFactor(
  actualMm: number | null,
  equivalentMm: number | null,
): SensorPresetId | null {
  if (!actualMm || !equivalentMm || actualMm <= 0 || equivalentMm <= 0) return null;
  const crop = equivalentMm / actualMm;
  if (crop < 0.9) return "medium-format";
  if (crop < 1.15) return "full-frame";
  if (crop < 1.8) return "aps-c";
  if (crop < 2.3) return "micro-four-thirds";
  if (crop < 3.2) return "one-inch";
  return null;
}
