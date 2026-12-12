import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { checkValue, usableRows } from "@/lib/value-safety";
import { classifyResult } from "@/lib/report-analysis";
import { ValueAlerts } from "@/components/value-alerts";
import { readUsage, takeOne } from "@/lib/usage";

afterEach(cleanup);
const row = (test_name: string, value_numeric: number | null, unit: string | null, test_key = test_name.toLowerCase().replace(/\W+/g, "_")) => ({ test_key, test_name, value_numeric, unit });

describe("Dangerous and misread values", () => {
  it("flags critical levels in common units", () => {
    expect(checkValue(row("Haemoglobin", 6.2, "g/dL")).critical).toBe("low");
    expect(checkValue(row("Potassium", 6.8, "mmol/L")).critical).toBe("high");
    expect(checkValue(row("Fasting Blood Sugar", 45, "mg/dL")).critical).toBe("low");
    expect(checkValue(row("Glucose Random", 25, "mmol/L")).critical).toBe("high");
    expect(checkValue(row("Platelet Count", 0.15, "lakh/cumm")).critical).toBe("low");
    expect(checkValue(row("Platelet Count", 15000, "/cumm")).critical).toBe("low");
    expect(checkValue(row("Sodium", 138, "mmol/L")).critical).toBeNull();
  });
  it("calls values impossible for the unit misread", () => {
    expect(checkValue(row("Haemoglobin", 115, "g/dL")).implausible).toBe(true);
    expect(checkValue(row("Haemoglobin", 115, "g/L")).implausible).toBe(false);
    expect(checkValue(row("HbA1c", 58, "%")).implausible).toBe(true);
    expect(checkValue(row("Potassium", 42, "mEq/L")).implausible).toBe(true);
  });
  it("leaves unknown tests, unknown units and look-alike tests alone", () => {
    expect(checkValue(row("Vitamin D", 9999, "ng/mL"))).toEqual({ test: null, implausible: false, critical: null });
    expect(checkValue(row("Haemoglobin", 115, "mystery")).implausible).toBe(false);
    expect(checkValue(row("Mean Corpuscular Haemoglobin (MCH)", 28, "pg")).test).toBeNull();
    expect(checkValue(row("Urine Glucose", 500, "mg/dL")).test).toBeNull();
    expect(checkValue(row("Mean Platelet Volume", 9, "fL")).test).toBeNull();
  });
  it("sets the stored status by code and drops misread values from shared data", () => {
    const base = { value_raw: "x", ref_low: 12, ref_high: 15, confidence: 0.99, critical_flag: false };
    expect(classifyResult({ ...base, ...row("Haemoglobin", 6, "g/dL") } as never)).toBe("red");
    expect(classifyResult({ ...base, ...row("Haemoglobin", 115, "g/dL") } as never)).toBe("needs_review");
    expect(classifyResult({ ...base, ...row("Haemoglobin", 13, "g/dL") } as never)).toBe("green");
    expect(usableRows([row("Haemoglobin", 115, "g/dL"), row("Haemoglobin", 13, "g/dL")])).toHaveLength(1);
  });
  it("shows an urgent box with a call button, and a misread box", () => {
    const r = (id: string, name: string, v: number, unit: string, status = "yellow") => ({ id, ...row(name, v, unit), value_raw: String(v), status });
    render(<ValueAlerts results={[r("1", "Potassium", 6.8, "mmol/L"), r("2", "HbA1c", 58, "%"), r("3", "TSH", 3, "uIU/mL", "green")]} />);
    expect(screen.getByRole("heading", { name: "This result needs a doctor's attention today" })).toBeInTheDocument();
    expect(screen.getByText(/Potassium: 6.8 mmol\/L/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call 112/ })).toHaveAttribute("href", "tel:112");
    expect(screen.getByRole("heading", { name: "One value looks misread" })).toBeInTheDocument();
    expect(screen.getByText("HbA1c: 58 %")).toBeInTheDocument();
  });
  it("shows nothing when every value is fine", () => {
    const { container } = render(<ValueAlerts results={[{ id: "1", ...row("Sodium", 138, "mmol/L"), value_raw: "138", status: "green" }]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Daily limits", () => {
  it("counts per day, refuses at the limit and resets the next day", () => {
    let u = readUsage({}, "2026-12-10");
    for (let i = 0; i < 3; i++) u = takeOne(u, "read", { detect: 1, read: 3, explain: 1, question: 1, insights: 1, doctors: 1, chat: 1 })!;
    expect(u.counts.read).toBe(3);
    expect(takeOne(u, "read", { detect: 1, read: 3, explain: 1, question: 1, insights: 1, doctors: 1, chat: 1 })).toBeNull();
    expect(readUsage({ usage: u }, "2026-12-10").counts.read).toBe(3);
    expect(readUsage({ usage: u }, "2026-12-11").counts).toEqual({});
    expect(readUsage({ usage: "junk" }, "2026-12-10").counts).toEqual({});
  });
});
