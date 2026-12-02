import type { SensorPresetId } from "@/lib/dof-calculator";

/**
 * Camera model → sensor size fallback, used by the DOF calculator when the
 * photo has no 35mm-equivalent focal length tag (Canon, Nikon, Fujifilm,
 * Panasonic and OM System/Olympus files usually don't record it).
 * First matching rule wins; the text is the lowercase "Make Model" string.
 * Unknown models return null, so the user simply picks the sensor manually.
 */
const RULES: Array<[RegExp, SensorPresetId]> = [
  // ── Fujifilm ── (GFX = medium format, X-half = 1-inch, other X = APS-C)
  [/fujifilm gfx|hasselblad (x2d|x1d|907x)/, "medium-format"],
  [/x-half/, "one-inch"],
  [/fujifilm (x-|x\d)/, "aps-c"],

  // ── Canon ──
  [/powershot (g7 ?x|g5 ?x|g9 ?x|v10)/, "one-inch"],
  [/eos[- ]?r(1|3|5|6)(?!\d)/, "full-frame"], // R1, R3, R5, R5 C, R5 Mark II, R6 / II / III
  [/eos[- ]?r(p|a)?(\s|$)/, "full-frame"], // EOS R, RP, Ra
  [/eos[- ]?r(7|10|50|100)(?!\d)/, "aps-c"], // R7, R10, R50, R50 V, R100
  [/eos[- ]?(1d|5d|6d)/, "full-frame"], // 1D X Mark III, 5D IV, 6D II
  [/eos[- ]?(7d|\d{2,4}d|rebel|kiss|m\d*)/, "aps-c"], // 90D, 800D, 850D, 250D, M50, M6 II ...

  // ── Sony (fallback only; most Sony files carry the 35mm tag) ──
  [/ilce-(7|9)|ilce-1(m2)?(\s|$)|ilme-fx(3|6)(?!\d)|ilx-lr1|zv-e1(\s|$)|dsc-rx1(r|rm2)?(\s|$)/, "full-frame"],
  [/ilce-[3568]\d{3}|ilce-qx1|ilme-fx30|zv-e10|zv-e10m2/, "aps-c"],
  [/zv-1|dsc-rx100|dsc-rx10|dsc-rx0/, "one-inch"],

  // ── Nikon ──
  [/nikon z ?(5|6|7|8|9)(?!\d)/, "full-frame"], // Z5, Z5 II, Z6/II/III, Z7/II, Z8, Z9
  [/nikon z ?f(?!c)/, "full-frame"], // Z f
  [/nikon z ?(fc|30|50)/, "aps-c"], // Z fc, Z30, Z50, Z50 II
  [/nikon d(850|810|800|780|750|700|610|600|6|5|4s?|3s|3x)\b/, "full-frame"],
  [/nikon d(7500|7200|7100|500|5600|5500|5300|3500|3400|3300|90|80)\b/, "aps-c"],

  // ── Panasonic ──
  [/panasonic (dc|dmc)-s\d/, "full-frame"], // S1, S1R, S1H, S5, S5 II, S9
  [/panasonic (dc|dmc)-(g|gh|gx|gm|bgh|lx100)/, "micro-four-thirds"],

  // ── OM System / Olympus ──
  [/(om system|olympus|om digital).*(om-\d|e-m\d|e-p\d|e-pl\d)/, "micro-four-thirds"],

  // ── Leica / Sigma / Pentax ──
  [/leica (q|q2|q3|m1\d|m10|sl|sl2|sl3)(\s|$|-)/, "full-frame"],
  [/leica cl/, "aps-c"],
  [/sigma fp/, "full-frame"],
  [/pentax k-1/, "full-frame"],
  [/pentax (k-3|kf|k-70|k-s)/, "aps-c"],
];

export function inferSensorFromCameraModel(
  camera: string | null,
): SensorPresetId | null {
  if (!camera) return null;
  const text = camera.toLowerCase().replace(/\s+/g, " ").trim();
  for (const [pattern, id] of RULES) {
    if (pattern.test(text)) return id;
  }
  return null;
}
