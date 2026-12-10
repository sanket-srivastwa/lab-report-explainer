/**
 * Browser-side: turns whatever the user picks (a PDF, a Word .docx, or one or more photos/scans)
 * into a single PDF, so the rest of the pipeline only ever reads PDFs.
 * - PDF: kept as it is.
 * - Images: each becomes one page (downscaled to keep the file small).
 * - DOCX: its paragraphs and table rows become a text PDF, which keeps a readable text layer.
 * Output dates are fixed so the same input gives the same bytes (used to spot repeat uploads).
 */
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from "@/lib/upload-rules";

export type PickedKind = "pdf" | "docx" | "image";
export const ACCEPT = "application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,image/png,image/jpeg,image/webp,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.heic,.heif";
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
export const MAX_IMAGES = 10;

export function kindOf(file: { name: string; type: string }): PickedKind | null {
  const n = file.name.toLowerCase();
  if (file.type === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || n.endsWith(".docx")) return "docx";
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|heic|heif)$/.test(n)) return "image";
  return null;
}

export const MAX_FILES = 20;
export const MAX_REPORTS = 10;

/** An error message for the selection, or null when it can be converted. Any mix of PDFs, Word files and photos is fine. */
export function checkSelection(files: { name: string; type: string; size: number }[]): string | null {
  if (!files.length) return "Choose a file to upload.";
  const bad = files.find(f => kindOf(f) == null);
  if (bad) return /\.doc$/i.test(bad.name) ? `"${bad.name}" is an old Word file (.doc). Save it as .docx or PDF and try again.` : `"${bad.name}" can't be read. Please choose PDFs, Word files (.docx) or photos (JPG, PNG).`;
  if (files.length > MAX_FILES) return `Please pick up to ${MAX_FILES} files at a time.`;
  const big = files.find(f => f.size > MAX_SOURCE_BYTES);
  if (big) return `"${big.name}" is larger than 15 MB. Please choose a smaller file.`;
  return null;
}

/**
 * Splits a selection into reports: every PDF and Word file is its own report; photos are pages of one
 * report unless `separatePhotos` is set (then each photo is a report).
 */
export function groupIntoReports<T extends { name: string; type: string }>(files: T[], separatePhotos: boolean): T[][] {
  const photos = files.filter(f => kindOf(f) === "image");
  const docs = files.filter(f => kindOf(f) !== "image").map(f => [f]);
  const photoGroups = !photos.length ? [] : separatePhotos ? photos.map(f => [f]) : photos.length > MAX_IMAGES ? chunk(photos, MAX_IMAGES) : [photos];
  return [...docs, ...photoGroups];
}
const chunk = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

const FIXED_DATE = new Date(Date.UTC(2000, 0, 1));
async function fixed(doc: import("pdf-lib").PDFDocument) {
  doc.setCreationDate(FIXED_DATE); doc.setModificationDate(FIXED_DATE); doc.setProducer("AI Lab Report Explainer"); doc.setCreator("AI Lab Report Explainer");
  return doc.save();
}

// ---------- images ----------

const MAX_SIDE = 2000;
async function imageToJpeg(file: File): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new ConvertError(`"${file.name}" couldn't be opened. Save it as JPG or PNG and try again.`); }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale), height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ConvertError("Your browser couldn't prepare this photo.");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) throw new ConvertError("Your browser couldn't prepare this photo.");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
}

async function imagesToPdf(files: File[]): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const f of files) {
    const img = await imageToJpeg(f);
    const jpg = await doc.embedJpg(img.bytes);
    // Points at 150 dpi keep pages a sensible printed size.
    const w = img.width * 72 / 150, h = img.height * 72 / 150;
    doc.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
  }
  return fixed(doc);
}

// ---------- DOCX ----------

/** Reads one file out of a .docx (a zip) using the browser's own decompression. */
export async function unzipEntry(zip: Uint8Array, wanted: string): Promise<Uint8Array | null> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  for (let n = 0; n < count && p + 46 <= zip.length; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) return null;
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen));
    if (name === wanted) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = zip.subarray(start, start + size);
      if (method === 0) return data;
      if (method !== 8) return null;
      const stream = new Response(data.slice()).body!.pipeThrough(new DecompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** Paragraphs and table rows (cells joined with " | ") from word/document.xml. */
export function docxLines(xml: string): string[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const textOf = (el: Element): string => {
    let out = "";
    const walk = (n: Element) => {
      for (const c of Array.from(n.children)) {
        if (c.namespaceURI === W && c.localName === "t") out += c.textContent ?? "";
        else if (c.namespaceURI === W && c.localName === "tab") out += "\t";
        else if (c.namespaceURI === W && (c.localName === "br" || c.localName === "cr")) out += "\n";
        else walk(c);
      }
    };
    walk(el);
    return out;
  };
  const lines: string[] = [];
  const body = doc.getElementsByTagNameNS(W, "body")[0];
  if (!body) return lines;
  const visit = (el: Element) => {
    for (const c of Array.from(el.children)) {
      if (c.namespaceURI !== W) continue;
      if (c.localName === "p") lines.push(...textOf(c).split("\n"));
      else if (c.localName === "tbl") {
        for (const row of Array.from(c.children).filter(r => r.localName === "tr")) {
          const cells = Array.from(row.children).filter(x => x.localName === "tc").map(tc => textOf(tc).replace(/\s+/g, " ").trim());
          if (cells.some(Boolean)) lines.push(cells.join(" | "));
        }
      } else if (c.localName === "sdt" || c.localName === "sdtContent") visit(c);
    }
  };
  visit(body);
  return lines.map(l => l.replace(/\s+$/, ""));
}

const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const SWAP: Record<string, string> = { "≥": ">=", "≤": "<=", "→": "->", "↑": "^", "↓": "v", "≈": "~", "−": "-", " ": " ", "\t": "    " };
/** Standard PDF fonts can't show every character; keep what they can and swap common symbols. */
export function pdfSafe(s: string): string {
  return Array.from(s).map(ch => {
    if (SWAP[ch] != null) return SWAP[ch];
    const c = ch.codePointAt(0)!;
    return (c >= 0x20 && c <= 0x7e) || (c >= 0xa1 && c <= 0xff) || WIN_ANSI_EXTRA.includes(ch) ? ch : "?";
  }).join("");
}

async function docxToPdf(file: File): Promise<Uint8Array> {
  const zip = await readBytes(file);
  const xml = await unzipEntry(zip, "word/document.xml").catch(() => null);
  if (!xml) throw new ConvertError("This Word file couldn't be opened. Save it as PDF and try again.");
  const lines = docxLines(new TextDecoder().decode(xml));
  if (!lines.some(l => l.trim())) throw new ConvertError("This Word file has no text we can read. If it only has pictures, save it as PDF.");
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const size = 10, lead = 13, margin = 48, [W, H] = [595, 842];
  const maxW = W - margin * 2;
  let page = doc.addPage([W, H]), y = H - margin;
  const put = (t: string) => {
    if (y < margin) { page = doc.addPage([W, H]); y = H - margin; }
    page.drawText(t, { x: margin, y, size, font });
    y -= lead;
  };
  for (const raw of lines) {
    const line = pdfSafe(raw);
    if (!line.trim()) { y -= lead / 2; continue; }
    // Wrap long lines on spaces.
    let rest = line;
    while (font.widthOfTextAtSize(rest, size) > maxW) {
      let cut = rest.length;
      while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxW) cut = rest.lastIndexOf(" ", cut - 1) > 0 ? rest.lastIndexOf(" ", cut - 1) : cut - 1;
      put(rest.slice(0, cut));
      rest = rest.slice(cut).trimStart();
    }
    put(rest);
  }
  return fixed(doc);
}

// ---------- entry point ----------

export class ConvertError extends Error {}
/** Works in every browser and in tests (some File implementations lack arrayBuffer()). */
async function readBytes(f: Blob): Promise<Uint8Array> {
  if (typeof f.arrayBuffer === "function") return new Uint8Array(await f.arrayBuffer());
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(f);
  });
}

/** Converts the selection to one PDF and checks it fits the reading limits. */
export async function toPdf(files: File[]): Promise<{ bytes: Uint8Array; pages: number; kind: PickedKind }> {
  const problem = checkSelection(files);
  if (problem) throw new ConvertError(problem);
  const kind = kindOf(files[0]!)!;
  if (files.length > 1 && (kind !== "image" || files.some(f => kindOf(f) !== "image") || files.length > MAX_IMAGES)) throw new ConvertError("Only photos can be joined into one report.");
  const bytes = kind === "pdf" ? await readBytes(files[0]!) : kind === "docx" ? await docxToPdf(files[0]!) : await imagesToPdf(files);
  if (bytes.length > MAX_PDF_BYTES) throw new ConvertError(kind === "image" ? "These photos make a file larger than 10 MB. Try fewer photos." : "This file is larger than 10 MB. Please choose a smaller one.");
  const { PDFDocument } = await import("pdf-lib");
  let pages: number;
  try { pages = (await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })).getPageCount(); }
  catch { throw new ConvertError("This PDF couldn't be opened. Please choose another file."); }
  if (pages > MAX_PDF_PAGES) throw new ConvertError(`"${files[0]!.name}" has ${pages} pages. Please choose a report with ${MAX_PDF_PAGES} pages or fewer.`);
  return { bytes, pages, kind };
}
