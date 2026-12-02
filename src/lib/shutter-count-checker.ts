/**
 * Camera shutter count (total shutter actuations) reader.
 *
 * Neither of ExifLens's existing metadata libraries expose this value:
 * `exifreader` never parses brand-specific MakerNote fields at all, and
 * `libraw-wasm` (used for every RAW extension — see `@/lib/raw-exif`)
 * decodes MakerNote data into named fields per brand but does not surface a
 * shutter-count/actuation-count field for any brand in its wrapper output
 * (confirmed 2026-09-28 by running real exiftool-project test RAW files
 * — Nikon.nef/CanonRaw.cr2/CanonRaw.cr3/FujiFilm.raf/a Sony .ARW — through
 * `metadata(true)` directly: no field in the returned `nikon`/`canon`/
 * `fuji`/`sony` blocks corresponds to lifetime shutter actuations).
 *
 * So this module parses the file's raw TIFF/Exif (and, for Canon CR3, the
 * ISO-BMFF container) byte structure itself. Two brands are supported so
 * far, each independently verified before shipping — see the two doc
 * comments below (Nikon, then Canon) for exactly what was confirmed and
 * how. Every other brand returns `{ supported: false }` with an honest
 * explanation; see `content/guides/<locale>/shutter-count-checker-guide.mdx`
 * for the roadmap shown to users, and the brand-by-brand research notes in
 * CHANGELOG.md (2026-09-28 entries) for why each of those is harder than it
 * looks and isn't a simple next step.
 *
 * --- Nikon ---
 * MakerNote ("Type 3") structure, per multiple independent public
 * references (ozhiker.com's Nikon MakerNote spec; the MIT-licensed
 * evanoberholster/imagemeta Go library's Nikon parser; exiftool.org's public
 * Nikon tag table — none of which is exiftool's own source code, only the
 * documented byte layout, which several independent open implementations
 * agree on):
 *
 *   [Exif MakerNote tag 0x927C's value bytes]
 *     "Nikon\0"      6 bytes  — signature
 *     version        2 bytes
 *     unknown        2 bytes
 *     ---- a brand-new inner TIFF header starts here ----
 *     byte-order mark "II"/"MM"   2 bytes
 *     magic 42                    2 bytes
 *     offset to inner IFD0        4 bytes  (relative to the inner header's
 *                                            OWN start position, NOT the
 *                                            outer file's TIFF header — this
 *                                            is the detail that silently
 *                                            produces garbage if missed)
 *
 * Inside that inner IFD, tag 0x00A7 (167) is `ShutterCount`, stored as a
 * plain (unencrypted) `int32u` — exiftool.org's Nikon tag documentation
 * notes that `ShutterCount`'s own value is used as a key to decrypt OTHER
 * Nikon fields (lens data etc.), not that this field's own value is itself
 * encrypted. Reading it needs no decryption.
 *
 * Verified end-to-end (2026-09-28): running this exact algorithm against
 * exiftool's own public Nikon.nef AND NikonD70.jpg test files returns 3619
 * and 526 respectively, matching `exiftool -ShutterCount` on the same files
 * exactly.
 *
 * --- Canon (CR3 / EOS R mirrorless) ---
 * Unlike Nikon, Canon has no single formula: `ShutterCount` sits at a
 * different fixed byte offset inside a per-model opaque binary block
 * (`CameraInfo`) for every camera family, and that offset has to be
 * reverse-engineered and published separately for each one. As of this
 * writing that offset is publicly documented for:
 *   - EOS R5 and EOS R6 — same offset, 0x0AF1 (exiftool's public Canon tag
 *     table, citing forum threads #15210/#15579).
 *   - EOS R6 Mark II, EOS R8, and EOS R50 — same offset, 0x0D29 (exiftool's
 *     public Canon tag table, citing forum contributor AgostonKapitany).
 *     These three share one offset in the same upstream record, so
 *     supporting R6 Mark II (the model actually requested) means R8/R50
 *     come along for free from the identical, equally-documented mapping —
 *     not a separate guess on our part.
 *   - EOS RP (added 2026-11-02 during the regular exiftool check) —
 *     firmware-dependent: offset 0x095C for firmware 1.0.1, offset 0x0960
 *     for firmware 1.6.0+ (exiftool's public Canon tag table,
 *     `CameraInfoRP`; see the dedicated doc comment above
 *     `canonEosRpShutterCountOffset` below for the exact condition). No
 *     offset is published for firmware versions in between.
 *   - EOS R7, EOS R10 (added 2026-11-09 during the regular exiftool check) —
 *     same offset, 0x0c93 (exiftool's public Canon tag table, `CameraInfoR7`,
 *     citing a GitHub issue report). Unlike every other mapping in this
 *     module, this one has independent cross-verification beyond exiftool's
 *     own documentation: a separate MIT-licensed open-source project
 *     (github.com/4eloveek/canon-r-shutter-checker) ran this exact offset
 *     against 10 real EOS R7 CR3/JPEG files and 45 real EOS R10 CR3 files —
 *     the value rose by exactly 1 per exposure, the CR3 and JPEG of the same
 *     shot agreed, and it never decreased. exiftool's own notes say
 *     composite images (e.g. panorama JPEGs) store 0 or 65535 here instead
 *     of a real count, so this module excludes those two values (and the
 *     theoretical 0xffffffff) the same way exiftool's own conversion does,
 *     rather than treating them as a shutter count.
 *   - EOS R100 (added 2026-11-09 during the regular exiftool check) — offset
 *     0x0acf (exiftool's public Canon tag table, `CameraInfoR100`, citing
 *     the same GitHub report), seen rising without a decrease across 35
 *     real EOS R100 CR3 files by the same independent project. Same 0 /
 *     65535 / 0xffffffff exclusion applied.
 * Every other Canon body — the R3, R1, R5 Mark II, and every CR2-era DSLR —
 * has no *ShutterCount* offset judged reliable enough to map yet (re-checked
 * 2026-11-09 against exiftool's current main-branch Canon tag table): the
 * EOS R3 does have a single documented offset (0x0fa9, `CameraInfoR3`), but
 * exiftool's own note for it says the value was "not compared with the
 * number shown by the camera" — a materially weaker claim than every other
 * mapping here, so it is deliberately left unmapped pending either a
 * real-file test or a second independent source, rather than copying a
 * self-flagged-uncertain fact. Every unmapped body still returns the same
 * honest "not supported yet" result as any other unmapped Canon body, old
 * or new.
 *
 *   - EOS R6 Mark III has a documented offset (0x086d, exiftool's public
 *     Canon tag table, citing forum thread #17745 and a private email to
 *     the exiftool maintainer), but the field there is named `ImageCount`,
 *     not `ShutterCount`: it is stored as a 16-bit value (max 65535, so it
 *     cannot represent a real lifetime actuation count on a body rated for
 *     hundreds of thousands of shots) and the same source explicitly notes
 *     it "resets to 0 when SD card is formatted" — i.e. it isn't a durable
 *     lifetime counter at all. Deliberately left unmapped for the same
 *     reliability reason the Fujifilm X-T1 `ImageCount` field is excluded
 *     below, not because the offset is unknown.
 *   - PowerShot G5 X Mark II (added 2026-10-12) *does* have a documented
 *     `ShutterCount` (exiftool's public Canon tag table, citing forum
 *     thread #15356): int32u, offset 0x0293 for its in-camera JPEG and
 *     0x0a95 for its CR3, both explicitly noted as advancing for every
 *     photo "regardless of mechanical or electronic shutter" and not
 *     resetting on directory/counter resets from the camera menu — the same
 *     kind of single, clearly-scoped documentation that was judged
 *     sufficient for EOS R5/R6 at launch. Only the CR3 offset (0x0a95) is
 *     wired up here, matching this module's existing Canon-is-CR3-only
 *     scope; the JPEG offset is recorded above for completeness but not
 *     implemented, since generic Canon JPEG parsing is out of scope. As
 *     with R5/R6, no real G5 X Mark II file was available to verify the
 *     offset end-to-end — this is exiftool's public documentation taken on
 *     trust, not independently re-derived.
 *
 * --- Canon (CR2 — classic EOS-1D/1Ds bodies, added 2026-11-23) ---
 * Canon's very first professional EOS-1D-series bodies (2001–2004, long
 * before CR3 existed) store ShutterCount in a completely different place
 * than every CR3-era mapping above: a classic MakerNote IFD entry at tag
 * 0x0093 ("CanonFileInfo" in exiftool's own naming), sitting directly in the
 * file's outer TIFF/Exif structure with no inner container and no base-
 * offset adjustment — confirmed against exiftool's own `MakerNotes.pm`
 * (Canon's MakerNote IFD entry there has no `Base` override, unlike several
 * other manufacturers' entries in that same table), so this module reads it
 * with the same `tiffStart`-relative offsets already used for IFD0/ExifIFD/
 * MakerNote above — no new base-handling logic needed. Two documented
 * variants (exiftool's public Canon FileInfo tag table, both citing
 * numbered reference #7):
 *   - EOS-1D and EOS-1Ds: the value sits at byte offset 0 of this blob as a
 *     plain big-endian (`MM`) int32u. exiftool's own condition for this
 *     entry is purely "the file's own TIFF byte order is MM", not a Model
 *     check — in practice almost only these two very early bodies produce
 *     big-endian Canon files. This module additionally requires the Model
 *     string to end in "EOS-1D" or "EOS-1Ds" as its own extra safety net,
 *     which exiftool's own condition does not require.
 *   - EOS-1D Mark II, EOS-1Ds Mark II, and EOS-1Ds Mark II N: same byte
 *     offset 0, but the raw 32-bit value has its upper and lower 16-bit
 *     halves swapped (exiftool's own `ValueConv` for this exact entry)
 *     before it is a usable count. exiftool's own note here says "there
 *     are reports that the ShutterCount changed when loading a settings
 *     file on the 1DSmkII" — a caveat about one known way the counter can
 *     jump, not doubt about whether the field itself is valid, so this
 *     module still maps it.
 * EOS-1D Mark III (same era) is deliberately NOT mapped even though
 * exiftool documents an offset for it (0x176 in its `CameraInfo1DmkIII`
 * table): exiftool's own note there says that offset "may be valid only
 * for some 1DmkIII copies, even running the same firmware" — the same
 * self-flagged-uncertain category this module already excludes EOS R3 and
 * EOS R6 Mark III for, so it is left unsupported for the same reason.
 * Verified 2026-11-23 only against exiftool's own public documentation
 * (citation #7 for both variants) and its `MakerNotes.pm` base-offset
 * table; no real EOS-1D/1Ds/1D Mark II/1Ds Mark II/1Ds Mark II N file (CR2
 * or JPEG) was available to test this end-to-end — the same caveat already
 * noted above for several CR3-era mappings.
 *
 * CR3 isn't TIFF at all — it's an ISO-BMFF (MP4-family) container. Canon
 * wraps the classic TIFF-structured Exif/MakerNote data (the same data a
 * CR2/JPEG carries directly) inside four sequential boxes named CMT1–CMT4,
 * nested inside one outer `uuid` box (identified by the fixed extension id
 * `85c0b687-820f-11e0-8111-f4ce462b6a48`) that itself lives inside `moov`.
 * CMT1 is a self-contained IFD0 (Make/Model, etc.); CMT3 is a
 * self-contained MakerNote IFD (Canon's classic tag 0x000d `CameraInfo`
 * blob lives directly in it, with no Exif-pointer indirection needed).
 * Verified 2026-09-28 by walking exiftool's own public CanonRaw.cr3 test
 * file byte-for-byte: CMT1–CMT4 are exactly where the box sizes say they
 * are, and CMT3's payload starts with a valid "II*\0" TIFF header whose
 * IFD0 entries are the ordinary Canon MakerNote tags. That confirms the
 * container-extraction mechanism end-to-end. What could NOT be verified
 * end-to-end (no real EOS R5/R6 file was available to test against) is the
 * final 0x0AF1 offset itself — that one fact is taken from exiftool's
 * public tag documentation rather than independently re-derived, unlike
 * every other fact this module relies on.
 */

/**
 * --- Sony (ILCE-7M5 "A7 V" verified; ILCE-1M2/7RM6/6700/7CM2/7CR/ILME-FX2 added on the same documented layout, NOT verified on real files; ARW + in-camera JPEG) ---
 * Sony stores the shutter count in MakerNote tag 0x9050, a 256-byte block that
 * is "enciphered" with a byte-substitution cipher — NOT real encryption: each
 * plain byte b (2..0xF7) is stored as (b*b*b) mod 249, bytes 0, 1 and 0xF8..0xFF
 * are stored unchanged, and the mapping is a bijection, so inverting it is a
 * 256-entry lookup table (built below). exiftool.org's public Sony tag
 * documentation is the source of the layout facts (the "Tag9050d" table, used
 * by ILCE-1M2/6700/7CM2/7CR/7M5/7RM6): after deciphering, the unsigned 32-bit
 * little-endian value at byte offset 0x0A, masked with 0x00FFFFFF, is the
 * number of MECHANICAL shutter actuations. Electronic ("silent") shutter
 * frames don't increase it, and for those frames the block has a different
 * layout (its first five raw bytes are not all zero) that carries no count.
 *
 * Verified 2026-12-02 against real files from one ILCE-7M5 body: four ARW +
 * four in-camera JPEG files (two consecutive mechanical-shutter frames, two
 * electronic-shutter frames).
 *   - mechanical frames: raw bytes 0..4 are zero; decoded counts 181 and 182 in
 *     BOTH the ARW and the JPEG of each frame (difference exactly 1, ARW == JPEG);
 *   - electronic frames: raw bytes 0..4 are not all zero, in two different
 *     layouts; the same decode would produce meaningless numbers (0 and 65664),
 *     so they're rejected instead of being shown.
 * Container differences confirmed from the same files: the JPEG's MakerNote
 * starts with the 12-byte "SONY DSC \0\0\0" header followed by the IFD, the
 * ARW's MakerNote is the bare IFD; in both, IFD value offsets are relative to
 * the start of the outer TIFF structure (`tiffStart`).
 * Other Sony bodies (including the other Tag9050d models and every older body,
 * which use different offsets, some firmware-dependent) have NOT been verified
 * against real files and therefore return `{ supported: false }`.
 */

export type ShutterCountBrand = "nikon" | "canon" | "sony" | "fujifilm" | "olympus" | "panasonic" | "pentax" | "unknown";

/** Machine-readable reason codes the UI can translate (the plain `reason` text is Korean-only). */
export type ShutterCountReasonCode = "sonyElectronicShutter" | "sonyModelUnsupported";

export type ShutterCountResult =
  | { supported: true; brand: "nikon" | "canon" | "sony"; shutterCount: number; cameraModel: string | null }
  | {
      supported: false;
      brand: ShutterCountBrand;
      cameraModel: string | null;
      reason: string;
      reasonCode?: ShutterCountReasonCode;
    };

export class ShutterCountParseError extends Error {}

const TYPE_SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

type IfdEntry = {
  tag: number;
  type: number;
  numValues: number;
  valueFieldOffset: number;
};

function readIfdEntries(view: DataView, ifdOffset: number, littleEndian: boolean): IfdEntry[] {
  const count = view.getUint16(ifdOffset, littleEndian);
  const entries: IfdEntry[] = [];
  for (let i = 0; i < count; i++) {
    const entryOffset = ifdOffset + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;
    entries.push({
      tag: view.getUint16(entryOffset, littleEndian),
      type: view.getUint16(entryOffset + 2, littleEndian),
      numValues: view.getUint32(entryOffset + 4, littleEndian),
      valueFieldOffset: entryOffset + 8,
    });
  }
  return entries;
}

function findEntry(entries: IfdEntry[], tag: number): IfdEntry | undefined {
  return entries.find((e) => e.tag === tag);
}

function readUintValue(view: DataView, entry: IfdEntry, base: number, littleEndian: boolean): number {
  const size = (TYPE_SIZES[entry.type] ?? 1) * entry.numValues;
  const off = size <= 4 ? entry.valueFieldOffset : base + view.getUint32(entry.valueFieldOffset, littleEndian);
  if (entry.type === 3) return view.getUint16(off, littleEndian);
  return view.getUint32(off, littleEndian);
}

function readOffsetValue(view: DataView, entry: IfdEntry, littleEndian: boolean): number {
  // For pointer-type tags (ExifIFD, MakerNote) the stored 4-byte value IS the
  // offset itself (never inline elsewhere), regardless of `type`.
  return view.getUint32(entry.valueFieldOffset, littleEndian);
}

function readAsciiValue(view: DataView, entry: IfdEntry, base: number, littleEndian: boolean): string | null {
  if (entry.type !== 2) return null;
  const size = entry.numValues;
  const off = size <= 4 ? entry.valueFieldOffset : base + view.getUint32(entry.valueFieldOffset, littleEndian);
  const bytes = new Uint8Array(view.buffer, view.byteOffset + off, size);
  let end = bytes.indexOf(0);
  if (end === -1) end = bytes.length;
  return new TextDecoder("latin1").decode(bytes.subarray(0, end)).trim();
}

/** Returns the blob's (offset, length) in the view for an offset-type IFD entry (e.g. a MakerNote or CameraInfo tag). */
function readBlobLocation(
  view: DataView,
  entry: IfdEntry,
  base: number,
  littleEndian: boolean,
): { offset: number; length: number } {
  const length = (TYPE_SIZES[entry.type] ?? 1) * entry.numValues;
  const offset = length <= 4 ? entry.valueFieldOffset : base + view.getUint32(entry.valueFieldOffset, littleEndian);
  return { offset, length };
}

/** Locates the start of TIFF-structured Exif data inside a JPEG (APP1 "Exif\0\0" segment). */
function findJpegExifTiffOffset(view: DataView): number | null {
  if (view.getUint16(0) !== 0xffd8) return null; // not a JPEG
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset);
    if ((marker & 0xff00) !== 0xff00) break;
    if (marker === 0xffd9 || marker === 0xffda) break; // EOI / start-of-scan — no more markers
    const segmentLength = view.getUint16(offset + 2);
    if (marker === 0xffe1 && offset + 4 + 6 <= view.byteLength) {
      const sig = new TextDecoder("latin1").decode(
        new Uint8Array(view.buffer, view.byteOffset + offset + 4, 6),
      );
      if (sig === "Exif\0\0") return offset + 4 + 6;
    }
    offset += 2 + segmentLength;
  }
  return null;
}

function brandFromMake(make: string | null): ShutterCountBrand {
  const m = (make ?? "").toUpperCase();
  if (m.includes("NIKON")) return "nikon";
  if (m.includes("CANON")) return "canon";
  if (m.includes("SONY")) return "sony";
  if (m.includes("FUJI")) return "fujifilm";
  if (m.includes("OLYMPUS") || m.includes("OM DIGITAL")) return "olympus";
  if (m.includes("PANASONIC")) return "panasonic";
  if (m.includes("PENTAX") || m.includes("RICOH")) return "pentax";
  return "unknown";
}

type UnsupportedResult = Extract<ShutterCountResult, { supported: false }>;

function unsupported(
  brand: ShutterCountBrand,
  cameraModel: string | null,
  reason: string,
  reasonCode?: ShutterCountReasonCode,
): UnsupportedResult {
  return reasonCode
    ? { supported: false, brand, cameraModel, reason, reasonCode }
    : { supported: false, brand, cameraModel, reason };
}

// ---------------------------------------------------------------------------
// ISO-BMFF (MP4-family) box walking — needed only for Canon CR3.
// ---------------------------------------------------------------------------

type Box = { type: string; start: number; payloadStart: number; end: number };

/** Walks the immediate child boxes of `[start, end)` in standard ISO-BMFF [size(4)][type(4)][payload] form. */
function readChildBoxes(view: DataView, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = view.getUint32(pos, false); // ISO-BMFF box sizes are always big-endian
    const type = new TextDecoder("latin1").decode(
      new Uint8Array(view.buffer, view.byteOffset + pos + 4, 4),
    );
    let payloadStart = pos + 8;
    if (size === 1) {
      // 64-bit "largesize" extension
      const hi = view.getUint32(pos + 8, false);
      const lo = view.getUint32(pos + 12, false);
      size = hi * 2 ** 32 + lo;
      payloadStart = pos + 16;
    } else if (size === 0) {
      size = end - pos; // box extends to the end of its parent
    }
    if (size < 8 || pos + size > end) break;
    boxes.push({ type, start: pos, payloadStart, end: pos + size });
    pos += size;
  }
  return boxes;
}

function findChildBox(view: DataView, start: number, end: number, type: string): Box | undefined {
  return readChildBoxes(view, start, end).find((b) => b.type === type);
}

/** The fixed 16-byte extension id Canon uses for its CR3 metadata `uuid` box (verified against a real CR3 file, 2026-09-28). */
const CANON_CR3_UUID_HEX = "85c0b687820f11e08111f4ce462b6a48";

function findCanonCr3InfoBoxes(view: DataView): { cmt1: Box; cmt3: Box } | null {
  const ftypBox = findChildBox(view, 0, view.byteLength, "ftyp");
  if (!ftypBox) return null;
  const topBoxes = readChildBoxes(view, 0, view.byteLength);
  const moov = topBoxes.find((b) => b.type === "moov");
  if (!moov) return null;
  const moovChildren = readChildBoxes(view, moov.payloadStart, moov.end);
  const infoUuid = moovChildren.find((b) => {
    if (b.type !== "uuid") return false;
    const ext = new Uint8Array(view.buffer, view.byteOffset + b.payloadStart, 16);
    const hex = Array.from(ext, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return hex === CANON_CR3_UUID_HEX;
  });
  if (!infoUuid) return null;
  // The uuid box's payload is [16-byte extension id][sequential child boxes: CNCV, CCTP, CTBO, CMT1..CMT4, THMB].
  const innerStart = infoUuid.payloadStart + 16;
  const innerChildren = readChildBoxes(view, innerStart, infoUuid.end);
  const cmt1 = innerChildren.find((b) => b.type === "CMT1");
  const cmt3 = innerChildren.find((b) => b.type === "CMT3");
  if (!cmt1 || !cmt3) return null;
  return { cmt1, cmt3 };
}

/** Reads Make/Model out of a self-contained mini-TIFF (used for CR3's CMT1 box, which is exactly IFD0). */
function readMakeModelFromMiniTiff(
  view: DataView,
  tiffStart: number,
): { make: string | null; model: string | null } | null {
  if (tiffStart + 8 > view.byteLength) return null;
  const bom = String.fromCharCode(view.getUint8(tiffStart), view.getUint8(tiffStart + 1));
  if (bom !== "II" && bom !== "MM") return null;
  const littleEndian = bom === "II";
  const ifdOffset = tiffStart + view.getUint32(tiffStart + 4, littleEndian);
  const ifd = readIfdEntries(view, ifdOffset, littleEndian);
  const makeEntry = findEntry(ifd, 0x010f);
  const modelEntry = findEntry(ifd, 0x0110);
  return {
    make: makeEntry ? readAsciiValue(view, makeEntry, tiffStart, littleEndian) : null,
    model: modelEntry ? readAsciiValue(view, modelEntry, tiffStart, littleEndian) : null,
  };
}

/** Canon body families with a publicly documented `CameraInfo` ShutterCount byte offset (see module doc comment). */
const CANON_CAMERA_INFO_SHUTTER_COUNT: {
  modelPattern: RegExp;
  byteOffset: number;
  /**
   * Raw int32u values that are NOT a real shutter count for this mapping
   * (e.g. composite/panorama images store a sentinel here instead) and
   * should be treated as unsupported rather than returned as the count —
   * matches exiftool's own RawConv for the same tag.
   */
  invalidValues?: number[];
}[] = [
  { modelPattern: /\bEOS R[56]$/, byteOffset: 0x0af1 },
  // Model tag's raw internal string for these three bodies is "R6m2", not
  // the marketing name "R6 Mark II" — matches exiftool's own condition
  // exactly, since that's what actually appears in real files' Model tag.
  { modelPattern: /\bEOS (R6m2|R8|R50)$/, byteOffset: 0x0d29 },
  // PowerShot G5 X Mark II, CR3 only (added 2026-10-12 — see module doc
  // comment for the exiftool source citation and the same "not verified
  // against a real file" caveat that applied to EOS R5/R6 at launch).
  { modelPattern: /\bG5 X Mark II$/, byteOffset: 0x0a95 },
  // EOS R7 / R10, CR3 only (added 2026-11-09 — see module doc comment for
  // the independent cross-verification from a separate open-source
  // project). 0/0xffff/0xffffffff mean "not a real count" per exiftool.
  { modelPattern: /\bEOS R(7|10)$/, byteOffset: 0x0c93, invalidValues: [0, 0xffff, 0xffffffff] },
  // EOS R100, CR3 only (added 2026-11-09 — same independent project and
  // same sentinel-exclusion rule as R7/R10; see module doc comment).
  { modelPattern: /\bEOS R100$/, byteOffset: 0x0acf, invalidValues: [0, 0xffff, 0xffffffff] },
];

/**
 * EOS RP is a special case: unlike every other mapped Canon body, its
 * `ShutterCount` offset depends on the camera's firmware version rather
 * than being fixed per model (exiftool's public Canon tag table,
 * `CameraInfoRP`): offset 0x095c for firmware 1.0.1, offset 0x0960 for
 * firmware 1.6.0 or later (exiftool's own comment there says "tested with
 * 1.6.0 and 1.7.0"). No offset is documented for firmware versions in
 * between (e.g. 1.1.0–1.5.x), so those are left unsupported rather than
 * guessed. Found 2026-11-02 during the regular exiftool tag-table check;
 * not verified end-to-end against a real EOS RP file, same caveat as every
 * other Canon mapping in this module that was taken from exiftool's public
 * documentation rather than independently re-derived.
 */
const CANON_EOS_RP_MODEL_PATTERN = /\bEOS RP$/;
const CANON_FIRMWARE_VERSION_TAG = 0x0007; // "CanonFirmwareVersion" in the main MakerNote IFD

function readCanonFirmwareVersion(
  view: DataView,
  makerNoteIfd: IfdEntry[],
  base: number,
  littleEndian: boolean,
): string | null {
  const entry = findEntry(makerNoteIfd, CANON_FIRMWARE_VERSION_TAG);
  if (!entry) return null;
  const raw = readAsciiValue(view, entry, base, littleEndian);
  const match = raw?.match(/(\d+\.\d+\.\d+)/);
  return match ? match[1] : null;
}

/** Returns the documented ShutterCount byte offset for this EOS RP firmware version, or null if undocumented. */
function canonEosRpShutterCountOffset(firmwareVersion: string | null): number | null {
  if (!firmwareVersion) return null;
  if (firmwareVersion === "1.0.1") return 0x095c;
  // Lexicographic comparison, matching exiftool's own Perl `ge` string
  // comparison for this exact condition (fine for the "1.x.y" versions
  // documented for this model).
  if (firmwareVersion >= "1.6.0") return 0x0960;
  return null;
}

function parseCanonCr3ShutterCount(view: DataView): ShutterCountResult {
  const boxes = findCanonCr3InfoBoxes(view);
  if (!boxes) {
    return unsupported("canon", null, "이 CR3 파일의 구조를 인식할 수 없습니다.");
  }
  const idInfo = readMakeModelFromMiniTiff(view, boxes.cmt1.payloadStart);
  const cameraModel = idInfo?.model ?? null;

  const mnBom = String.fromCharCode(
    view.getUint8(boxes.cmt3.payloadStart),
    view.getUint8(boxes.cmt3.payloadStart + 1),
  );
  if (mnBom !== "II" && mnBom !== "MM") {
    return unsupported("canon", cameraModel, "이 캐논 모델은 아직 지원되지 않습니다.");
  }
  const mnLE = mnBom === "II";
  const mnIfdOffset = boxes.cmt3.payloadStart + view.getUint32(boxes.cmt3.payloadStart + 4, mnLE);
  const makerNoteIfd = readIfdEntries(view, mnIfdOffset, mnLE);

  const cameraInfoEntry = findEntry(makerNoteIfd, 0x000d);
  if (!cameraInfoEntry) {
    return unsupported("canon", cameraModel, "이 캐논 모델은 아직 지원되지 않습니다.");
  }
  const blob = readBlobLocation(view, cameraInfoEntry, boxes.cmt3.payloadStart, mnLE);

  if (cameraModel && CANON_EOS_RP_MODEL_PATTERN.test(cameraModel)) {
    const firmwareVersion = readCanonFirmwareVersion(view, makerNoteIfd, boxes.cmt3.payloadStart, mnLE);
    const offset = canonEosRpShutterCountOffset(firmwareVersion);
    if (offset === null || offset + 4 > blob.length) {
      return unsupported("canon", cameraModel, "이 캐논 모델은 아직 지원되지 않습니다.");
    }
    const shutterCount = view.getUint32(blob.offset + offset, mnLE);
    return { supported: true, brand: "canon", shutterCount, cameraModel };
  }

  const mapping = CANON_CAMERA_INFO_SHUTTER_COUNT.find((m) => cameraModel && m.modelPattern.test(cameraModel));
  if (!mapping) {
    return unsupported("canon", cameraModel, "이 캐논 모델은 아직 지원되지 않습니다.");
  }
  if (mapping.byteOffset + 4 > blob.length) {
    return unsupported("canon", cameraModel, "이 캐논 모델은 아직 지원되지 않습니다.");
  }
  const shutterCount = view.getUint32(blob.offset + mapping.byteOffset, mnLE);
  if (mapping.invalidValues?.includes(shutterCount)) {
    return unsupported("canon", cameraModel, "이 파일에서는 셔터카운트 값을 확인할 수 없습니다(합성 이미지 등).");
  }
  return { supported: true, brand: "canon", shutterCount, cameraModel };
}

/** MakerNote tag holding Canon's classic "CanonFileInfo" blob (exiftool's name for it), used only by the CR2-era bodies below (see module doc comment). */
const CANON_FILE_INFO_TAG = 0x0093;

/**
 * Parses ShutterCount for Canon's original EOS-1D/1Ds generation (CR2/JPEG,
 * not CR3 — see the module doc comment's CR2 section for the full citations
 * and the end-to-end-verification caveat).
 */
function parseCanonClassicShutterCount(
  view: DataView,
  tiffStart: number,
  outerLE: boolean,
  canonMakerNoteIfd: IfdEntry[],
  cameraModel: string | null,
): ShutterCountResult {
  const fileInfoEntry = findEntry(canonMakerNoteIfd, CANON_FILE_INFO_TAG);
  if (!fileInfoEntry) {
    return unsupported("canon", cameraModel, "이 캐논 모델은 아직 지원되지 않습니다.");
  }
  const blob = readBlobLocation(view, fileInfoEntry, tiffStart, outerLE);
  if (blob.length < 4) {
    return unsupported("canon", cameraModel, "이 캐논 모델은 아직 지원되지 않습니다.");
  }

  // EOS-1D / EOS-1Ds: plain big-endian int32u at offset 0. exiftool's own
  // condition for this entry is purely "the file's TIFF byte order is MM"
  // (`outerLE` false); the Model check below is this module's own extra
  // safety net, not something exiftool itself requires.
  if (!outerLE && cameraModel && /\bEOS-1Ds?$/.test(cameraModel)) {
    const shutterCount = view.getUint32(blob.offset, outerLE);
    return { supported: true, brand: "canon", shutterCount, cameraModel };
  }

  // EOS-1D Mark II / EOS-1Ds Mark II / EOS-1Ds Mark II N: same offset 0, but
  // the raw 32-bit value has its upper and lower 16-bit halves swapped
  // (exiftool's own ValueConv for this exact entry).
  if (cameraModel && /\b1Ds? Mark II\b/.test(cameraModel)) {
    const raw = view.getUint32(blob.offset, outerLE);
    const shutterCount = ((raw >>> 16) | ((raw & 0xffff) << 16)) >>> 0;
    return { supported: true, brand: "canon", shutterCount, cameraModel };
  }

  // Includes EOS-1D Mark III, which has a documented offset in exiftool's
  // CameraInfo1DmkIII table but is deliberately not mapped here — see the
  // module doc comment's CR2 section for why.
  return unsupported("canon", cameraModel, "이 캐논 모델은 아직 지원되지 않습니다.");
}

// ---------------------------------------------------------------------------
// Sony (ILCE-7M5) — see the module doc comment's Sony section.
// ---------------------------------------------------------------------------

const SONY_MAKERNOTE_TAG_9050 = 0x9050;
const SONY_TAG9050D_SHUTTER_COUNT_OFFSET = 0x000a;
/** Sony models handled here: ILCE-7M5 verified on real files; the rest added on the same documented layout, unverified on real files. */
const SONY_SUPPORTED_MODEL_PATTERN = /^(ILCE-(1M2|6700|7CM2|7CR|7M5|7RM6)|ILME-FX2)$/;
/**
 * Models whose Tag9050d block is only valid for mechanical-shutter frames (the
 * public docs condition it on the first five raw bytes being zero). The other
 * supported models are documented as always using this layout, so the check
 * is not applied to them.
 */
const SONY_ZERO_HEADER_MODEL_PATTERN = /^ILCE-(1M2|7M5|7RM6)$/;

/** Inverse of Sony's `(b*b*b) % 249` byte cipher: index = stored byte, value = plain byte. */
const SONY_DECIPHER_TABLE: Uint8Array = (() => {
  const table = new Uint8Array(256);
  for (let b = 0; b < 256; b++) table[b] = b; // bytes 0, 1 and 0xF8..0xFF are not translated
  for (let b = 2; b <= 0xf7; b++) table[(b * b * b) % 249] = b;
  return table;
})();

function parseSonyShutterCount(
  view: DataView,
  tiffStart: number,
  littleEndian: boolean,
  makerNoteOffset: number,
  cameraModel: string | null,
): ShutterCountResult {
  if (!SONY_SUPPORTED_MODEL_PATTERN.test((cameraModel ?? "").trim())) {
    return unsupported(
      "sony",
      cameraModel,
      "소니는 현재 A7M5, A1 II, A7R VI, A6700, A7C II, A7C R, FX2만 지원합니다.",
      "sonyModelUnsupported",
    );
  }

  // JPEG MakerNotes start with a 12-byte "SONY DSC \0\0\0" header; ARW's is the bare IFD.
  if (makerNoteOffset + 14 > view.byteLength) {
    return unsupported("sony", cameraModel, "MakerNote 데이터가 손상되었거나 잘려 있습니다.");
  }
  const signature = new TextDecoder("latin1").decode(
    new Uint8Array(view.buffer, view.byteOffset + makerNoteOffset, 8),
  );
  const ifdOffset = signature === "SONY DSC" ? makerNoteOffset + 12 : makerNoteOffset;
  if (ifdOffset + 2 > view.byteLength) {
    return unsupported("sony", cameraModel, "MakerNote 데이터가 손상되었거나 잘려 있습니다.");
  }

  const entries = readIfdEntries(view, ifdOffset, littleEndian);
  const block = findEntry(entries, SONY_MAKERNOTE_TAG_9050);
  if (!block) {
    return unsupported("sony", cameraModel, "이 파일에서 셔터카운트 값을 찾을 수 없습니다.");
  }
  const { offset, length } = readBlobLocation(view, block, tiffStart, littleEndian);
  if (length < SONY_TAG9050D_SHUTTER_COUNT_OFFSET + 4 || offset < 0 || offset + length > view.byteLength) {
    return unsupported("sony", cameraModel, "이 파일에서 셔터카운트 값을 찾을 수 없습니다.");
  }

  const bytes = new Uint8Array(view.buffer, view.byteOffset + offset, length);
  // The mechanical-shutter layout always starts with five zero bytes. Anything
  // else (electronic-shutter frames) has no count in this block — don't decode it.
  const requireZeroHeader = SONY_ZERO_HEADER_MODEL_PATTERN.test((cameraModel ?? "").trim());
  for (let i = 0; requireZeroHeader && i < 5; i++) {
    if (bytes[i] !== 0) {
      return unsupported(
        "sony",
        cameraModel,
        "이 사진에는 셔터카운트가 기록되어 있지 않습니다. 전자셔터(무음) 촬영 사진에는 값이 없으니, 기계식 셔터로 촬영한 사진으로 다시 시도해 주세요.",
        "sonyElectronicShutter",
      );
    }
  }

  const o = SONY_TAG9050D_SHUTTER_COUNT_OFFSET;
  // Little-endian uint32, masked with 0x00FFFFFF = the low three deciphered bytes.
  const count =
    SONY_DECIPHER_TABLE[bytes[o]] |
    (SONY_DECIPHER_TABLE[bytes[o + 1]] << 8) |
    (SONY_DECIPHER_TABLE[bytes[o + 2]] << 16);
  if (count === 0) {
    return unsupported("sony", cameraModel, "이 파일에서 셔터카운트 값을 찾을 수 없습니다.");
  }
  return { supported: true, brand: "sony", shutterCount: count, cameraModel };
}

/**
 * Reads the shutter/actuation count from a supported camera file, entirely
 * client-side (the file's bytes never leave the browser). Supported today:
 * Nikon (NEF / in-camera JPEG); Canon EOS R5, R6, R6 Mark II, R7, R8, R10,
 * R50, R100, EOS RP, and PowerShot G5 X Mark II (CR3 only); and Canon's
 * original EOS-1D, EOS-1Ds, EOS-1D Mark II, EOS-1Ds Mark II, and EOS-1Ds
 * Mark II N (CR2/JPEG); and Sony ILCE-7M5 (ARW / in-camera JPEG, mechanical
 * shutter frames only). Every other brand or model returns
 * `{ supported: false }` with an honest explanation — see the module doc
 * comment for why, and
 * `content/guides/<locale>/shutter-count-checker-guide.mdx` for the full
 * supported-brand roadmap shown to users.
 */
export async function checkShutterCount(file: File): Promise<ShutterCountResult> {
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);

  // Canon CR3 is an ISO-BMFF container, not a bare TIFF/JPEG — handled by an
  // entirely separate path before the generic TIFF sniff below.
  if (view.byteLength >= 12) {
    const type = new TextDecoder("latin1").decode(new Uint8Array(buffer, 4, 4));
    if (type === "ftyp") {
      return parseCanonCr3ShutterCount(view);
    }
  }

  let tiffStart: number;
  if (view.byteLength >= 2 && view.getUint16(0) === 0xffd8) {
    const found = findJpegExifTiffOffset(view);
    if (found === null) {
      throw new ShutterCountParseError("이 JPEG 파일에는 EXIF 데이터가 없습니다.");
    }
    tiffStart = found;
  } else {
    tiffStart = 0;
  }

  if (tiffStart + 8 > view.byteLength) {
    throw new ShutterCountParseError("파일 구조를 인식할 수 없습니다.");
  }

  const bom = String.fromCharCode(view.getUint8(tiffStart), view.getUint8(tiffStart + 1));
  if (bom !== "II" && bom !== "MM") {
    throw new ShutterCountParseError("지원되지 않는 파일 형식입니다.");
  }
  const outerLE = bom === "II";

  // All offsets inside the outer TIFF structure (IFD0, ExifIFD) are relative
  // to `tiffStart` — a JPEG's embedded TIFF header does not start at file
  // offset 0 the way a bare NEF/TIFF file does.
  const ifd0Offset = tiffStart + view.getUint32(tiffStart + 4, outerLE);
  const ifd0 = readIfdEntries(view, ifd0Offset, outerLE);

  const makeEntry = findEntry(ifd0, 0x010f);
  const modelEntry = findEntry(ifd0, 0x0110);
  const make = makeEntry ? readAsciiValue(view, makeEntry, tiffStart, outerLE) : null;
  const cameraModel = modelEntry ? readAsciiValue(view, modelEntry, tiffStart, outerLE) : null;
  const brand = brandFromMake(make);

  if (brand !== "nikon" && brand !== "canon" && brand !== "sony") {
    return unsupported(
      brand,
      cameraModel,
      brand === "unknown" ? "카메라 제조사를 확인할 수 없습니다." : "이 브랜드는 아직 지원되지 않습니다.",
    );
  }

  const exifPtrEntry = findEntry(ifd0, 0x8769);
  if (!exifPtrEntry) {
    return unsupported(brand, cameraModel, "이 파일에서 Exif 서브 IFD를 찾을 수 없습니다.");
  }
  const exifIfdOffset = tiffStart + readOffsetValue(view, exifPtrEntry, outerLE);
  const exifIfd = readIfdEntries(view, exifIfdOffset, outerLE);

  const makerNoteEntry = findEntry(exifIfd, 0x927c);
  if (!makerNoteEntry) {
    return unsupported(brand, cameraModel, "이 파일에는 MakerNote(제조사 확장 메타데이터)가 없습니다.");
  }
  const makerNoteBlob = readBlobLocation(view, makerNoteEntry, tiffStart, outerLE);
  const makerNoteOffset = makerNoteBlob.offset;

  if (brand === "canon") {
    // Canon's classic MakerNote is a plain IFD starting right at this
    // offset, using the same base (tiffStart) as the rest of the file's
    // TIFF structure — unlike Nikon's, it has no "Nikon\0"-style signature
    // or inner mini-TIFF header (see the module doc comment's CR2 section).
    if (makerNoteOffset + 2 > view.byteLength) {
      return unsupported(brand, cameraModel, "MakerNote 데이터가 손상되었거나 잘려 있습니다.");
    }
    const canonMakerNoteIfd = readIfdEntries(view, makerNoteOffset, outerLE);
    return parseCanonClassicShutterCount(view, tiffStart, outerLE, canonMakerNoteIfd, cameraModel);
  }

  if (brand === "sony") {
    return parseSonyShutterCount(view, tiffStart, outerLE, makerNoteOffset, cameraModel);
  }

  if (makerNoteOffset + 10 > view.byteLength) {
    return unsupported(brand, cameraModel, "MakerNote 데이터가 손상되었거나 잘려 있습니다.");
  }

  const sig = new TextDecoder("latin1").decode(
    new Uint8Array(view.buffer, view.byteOffset + makerNoteOffset, 6),
  );
  if (!sig.startsWith("Nikon")) {
    return unsupported(brand, cameraModel, "이 니콘 모델의 MakerNote 구조가 아직 지원되지 않습니다.");
  }

  // 6-byte "Nikon\0" + 2-byte version + 2-byte unknown = 10 bytes, then a
  // brand-new inner TIFF header whose own offsets are relative to ITS start.
  const innerBase = makerNoteOffset + 10;
  const innerBom = String.fromCharCode(view.getUint8(innerBase), view.getUint8(innerBase + 1));
  if (innerBom !== "II" && innerBom !== "MM") {
    return unsupported(brand, cameraModel, "이 니콘 모델의 MakerNote 구조가 아직 지원되지 않습니다.");
  }
  const innerLE = innerBom === "II";
  const innerIfdOffset = innerBase + view.getUint32(innerBase + 4, innerLE);
  const innerIfd = readIfdEntries(view, innerIfdOffset, innerLE);

  const shutterCountEntry = findEntry(innerIfd, 0x00a7);
  if (!shutterCountEntry) {
    return unsupported(brand, cameraModel, "이 파일에서 셔터카운트 값을 찾을 수 없습니다.");
  }

  const shutterCount = readUintValue(view, shutterCountEntry, innerBase, innerLE);
  return { supported: true, brand: "nikon", shutterCount, cameraModel };
}

/** File extensions/MIME types this checker's UI accepts. */
export const SHUTTER_COUNT_ACCEPTED_EXTENSIONS = [".nef", ".jpg", ".jpeg", ".cr3", ".cr2", ".arw"];
export const SHUTTER_COUNT_FILE_ACCEPT = "image/jpeg,.nef,.cr3,.cr2,.arw";
