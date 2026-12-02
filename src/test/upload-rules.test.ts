import { describe, expect, it } from "vitest";
import { validatePdf } from "@/lib/upload-rules";

describe("validatePdf", () => {
  it("accepts a PDF up to 10 MB", () => {
    expect(validatePdf({ name: "a.pdf", type: "application/pdf", size: 10 * 1024 * 1024 })).toBeNull();
  });
  it("rejects a PDF over 10 MB", () => {
    expect(validatePdf({ name: "a.pdf", type: "application/pdf", size: 10 * 1024 * 1024 + 1 })).not.toBeNull();
  });
  it("rejects non-PDF files", () => {
    expect(validatePdf({ name: "a.png", type: "image/png", size: 100 })).not.toBeNull();
  });
});
