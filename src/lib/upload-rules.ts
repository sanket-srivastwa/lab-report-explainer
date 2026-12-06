export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Returns an error message, or null when the file is an acceptable PDF. */
export function validatePdf(file: { name: string; type: string; size: number }): string | null {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) return "Please choose a PDF file.";
  if (file.size > MAX_PDF_BYTES) return "This file is larger than 10 MB. Please choose a smaller PDF.";
  return null;
}

export const MAX_PDF_PAGES = 25;
/** Returns an error message, or null when the page count is acceptable. */
export function validatePageCount(pages: number): string | null {
  return pages > MAX_PDF_PAGES ? `This PDF has ${pages} pages. Please choose a report with ${MAX_PDF_PAGES} pages or fewer.` : null;
}

export async function sha256Hex(data: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), b => b.toString(16).padStart(2, "0")).join("");
}
