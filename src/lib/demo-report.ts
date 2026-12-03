import type { ResultStatus } from "./result-status";

type DemoRow = {
  test_name: string; value_raw: string; value_numeric: number | null; unit: string;
  ref_low: number | null; ref_high: number | null; status: ResultStatus; confidence: number;
  explanation: { what_it_measures: string; meaning: string; possible_factors: string; lifestyle_tips: string; talk_to_doctor: string } | null;
};

export const DEMO_LAB_NAME = "Demo Lab (synthetic)";

export const DEMO_RESULTS: DemoRow[] = [
  { test_name: "Hemoglobin", value_raw: "14.2", value_numeric: 14.2, unit: "g/dL", ref_low: 13.5, ref_high: 17.5, status: "green", confidence: 0.98,
    explanation: { what_it_measures: "The protein in red blood cells that carries oxygen around your body.", meaning: "Your level is within the usual range.", possible_factors: "Diet, hydration, altitude and blood loss can affect it.", lifestyle_tips: "Keep eating iron-rich foods such as leafy greens, beans and lean meat.", talk_to_doctor: "Only if you feel unusually tired or short of breath." } },
  { test_name: "White blood cell count", value_raw: "7.1", value_numeric: 7.1, unit: "×10³/µL", ref_low: 4.0, ref_high: 11.0, status: "green", confidence: 0.97,
    explanation: { what_it_measures: "Cells that help your body fight infection.", meaning: "Your count is within the usual range.", possible_factors: "Infections, stress and some medicines can change it.", lifestyle_tips: "Sleep well and keep up regular activity.", talk_to_doctor: "If you have frequent infections or fevers." } },
  { test_name: "Platelets", value_raw: "250", value_numeric: 250, unit: "×10³/µL", ref_low: 150, ref_high: 400, status: "green", confidence: 0.97,
    explanation: { what_it_measures: "Small cells that help your blood clot.", meaning: "Your level is within the usual range.", possible_factors: "Infections, medicines and bone marrow health can affect it.", lifestyle_tips: "No changes needed based on this result.", talk_to_doctor: "If you bruise easily or bleed for a long time." } },
  { test_name: "Fasting glucose", value_raw: "92", value_numeric: 92, unit: "mg/dL", ref_low: 70, ref_high: 99, status: "green", confidence: 0.96,
    explanation: { what_it_measures: "The sugar level in your blood after not eating for several hours.", meaning: "Your level is within the usual range.", possible_factors: "Recent meals, stress, illness and some medicines.", lifestyle_tips: "Balanced meals and regular exercise help keep it steady.", talk_to_doctor: "If you notice strong thirst or frequent urination." } },
  { test_name: "LDL cholesterol", value_raw: "142", value_numeric: 142, unit: "mg/dL", ref_low: 0, ref_high: 129, status: "yellow", confidence: 0.94,
    explanation: { what_it_measures: "The 'bad' cholesterol that can build up in blood vessels.", meaning: "Your level is a little above the usual range.", possible_factors: "Diet high in saturated fat, low activity, genetics and weight.", lifestyle_tips: "Eat more fibre, vegetables and whole grains, and less fried or processed food.", talk_to_doctor: "At your next visit, to discuss your overall heart health." } },
  { test_name: "Vitamin D (25-OH)", value_raw: "22", value_numeric: 22, unit: "ng/mL", ref_low: 30, ref_high: 100, status: "yellow", confidence: 0.95,
    explanation: { what_it_measures: "The vitamin that helps keep bones and muscles healthy.", meaning: "Your level is a little below the usual range.", possible_factors: "Little time in sunlight, diet and skin tone.", lifestyle_tips: "Safe sun exposure and foods like oily fish, eggs and fortified milk.", talk_to_doctor: "Ask whether a supplement is right for you." } },
  { test_name: "Potassium", value_raw: "6.4", value_numeric: 6.4, unit: "mmol/L", ref_low: 3.5, ref_high: 5.1, status: "red", confidence: 0.93,
    explanation: { what_it_measures: "A mineral that helps your nerves, muscles and heart work properly.", meaning: "Your level is well above the usual range, which can affect your heart rhythm.", possible_factors: "Kidney function, some medicines, or a sample handling issue.", lifestyle_tips: "Don't change your diet or medicines on your own before speaking to a doctor.", talk_to_doctor: "Contact a doctor promptly, today if possible." } },
  { test_name: "TSH", value_raw: "see note", value_numeric: null, unit: "mIU/L", ref_low: 0.4, ref_high: 4.0, status: "needs_review", confidence: 0.42,
    explanation: { what_it_measures: "A hormone that controls how your thyroid works.", meaning: "The value couldn't be read clearly from the report.", possible_factors: "The printed value may be unclear or written as a note.", lifestyle_tips: "Check the original report for the exact value.", talk_to_doctor: "Ask your doctor to go over this result with you." } },
];
