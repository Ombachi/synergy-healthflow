// MOH 705A (under 5 years) and 705B (5 years and over) outpatient morbidity
// tallies built from recorded diagnoses. Pure: no database access.

export type Moh705Form = "705A" | "705B";

interface Rule { label: string; codes: string[]; words: string[] }

// Order matters: the first matching line wins, so specific lines sit above broad ones.
// `codes` are ICD-11 code prefixes; `words` match the written diagnosis when no code fits.
export const MOH705_LINES: Rule[] = [
  { label: "Cholera", codes: ["1A00"], words: ["cholera"] },
  { label: "Typhoid fever", codes: ["1A07"], words: ["typhoid", "enteric fever"] },
  { label: "Dysentery (bloody diarrhoea)", codes: ["1A02", "1A36"], words: ["dysentery", "shigell", "amoebiasis"] },
  { label: "Diarrhoea", codes: ["1A0", "1A1", "1A2", "1A3", "1A40", "ME05.1", "DA90"], words: ["diarrh", "gastroenteritis"] },
  { label: "Tuberculosis", codes: ["1B1"], words: ["tubercul"] },
  { label: "Meningococcal meningitis", codes: ["1C1C"], words: ["meningococc"] },
  { label: "Other meningitis", codes: ["1D01", "1D00"], words: ["meningitis"] },
  { label: "Tetanus", codes: ["1C13", "1C14", "1C15"], words: ["tetanus"] },
  { label: "Poliomyelitis (AFP)", codes: ["1C81"], words: ["polio", "acute flaccid"] },
  { label: "Chicken pox", codes: ["1E90"], words: ["chicken pox", "chickenpox", "varicella"] },
  { label: "Measles", codes: ["1F03"], words: ["measles"] },
  { label: "Hepatitis", codes: ["1E50", "1E51"], words: ["hepatitis"] },
  { label: "Mumps", codes: ["1D80"], words: ["mumps"] },
  { label: "Confirmed malaria", codes: ["1F40", "1F41", "1F42", "1F43", "1F44", "1F45"], words: ["confirmed malaria", "malaria positive"] },
  { label: "Suspected malaria", codes: ["1F4Z"], words: ["malaria"] },
  { label: "Urinary tract infection", codes: ["GC08"], words: ["urinary tract infection", "uti", "cystitis"] },
  { label: "Bilharzia", codes: ["1F86"], words: ["bilharzia", "schistosom"] },
  { label: "Intestinal worms", codes: ["1F6", "1F9"], words: ["worm", "helminth", "ascari"] },
  { label: "Malnutrition", codes: ["5B5", "5B7"], words: ["malnutrition", "kwashiorkor", "marasmus"] },
  { label: "Anaemia", codes: ["3A"], words: ["anaemia", "anemia"] },
  { label: "Eye infections", codes: ["9A60", "9A02"], words: ["conjunctivitis", "eye infection"] },
  { label: "Other eye conditions", codes: ["9A", "9B", "9C", "9D"], words: ["cataract", "glaucoma"] },
  { label: "Ear infections / conditions", codes: ["AA", "AB"], words: ["otitis", "ear infection"] },
  { label: "Tonsillitis", codes: ["CA03"], words: ["tonsillitis"] },
  { label: "Pneumonia", codes: ["CA40"], words: ["pneumonia"] },
  { label: "Asthma", codes: ["CA23"], words: ["asthma"] },
  { label: "Upper respiratory tract infections", codes: ["CA0"], words: ["upper respiratory", "urti", "common cold", "pharyngitis", "rhinitis", "sinusitis"] },
  { label: "Other diseases of the respiratory system", codes: ["CA", "CB"], words: ["bronchitis", "copd"] },
  { label: "Mental disorders", codes: ["6A", "6B", "6C", "6D", "6E"], words: ["depress", "psychosis", "schizophren", "anxiety disorder"] },
  { label: "Dental disorders", codes: ["DA0"], words: ["dental", "caries", "toothache", "gingivitis"] },
  { label: "Diseases of the skin", codes: ["EA", "EB", "EC", "ED", "EE", "EF", "EG", "EH", "EJ", "EK", "EL", "EM", "1F28"], words: ["dermatitis", "eczema", "scabies", "ringworm", "skin infection"] },
  { label: "Epilepsy", codes: ["8A6"], words: ["epilep", "seizure disorder"] },
  { label: "Diabetes", codes: ["5A1"], words: ["diabetes"] },
  { label: "Hypertension", codes: ["BA0"], words: ["hypertens"] },
  { label: "Arthritis, joint pains", codes: ["FA"], words: ["arthritis", "joint pain"] },
  { label: "Burns", codes: [], words: ["burn", "scald"] },
  { label: "Bites (animal, snake)", codes: [], words: ["bite"] },
  { label: "Poisoning", codes: [], words: ["poison"] },
  { label: "Road traffic injuries", codes: [], words: ["road traffic", "rta"] },
  { label: "Sexual assault", codes: [], words: ["sexual assault", "rape", "defilement"] },
  { label: "Other injuries", codes: ["NA", "NB", "NC", "ND"], words: ["fracture", "laceration", "injury", "wound"] },
];

export const MOH705_OTHER = "All other diseases";

export interface Moh705Diagnosis {
  icd_code: string | null;
  diagnosis: string | null;
  /** ISO date the diagnosis was recorded. */
  recorded_at: string;
  /** Patient date of birth; unknown ages are reported on 705B. */
  date_of_birth: string | null;
}

export function moh705Line(icdCode: string | null | undefined, diagnosis: string | null | undefined): string {
  const code = String(icdCode ?? "").trim().toUpperCase();
  if (code) {
    for (const rule of MOH705_LINES) if (rule.codes.some((c) => code.startsWith(c))) return rule.label;
  }
  const text = ` ${String(diagnosis ?? "").toLowerCase()} `;
  if (text.trim()) {
    for (const rule of MOH705_LINES) {
      if (rule.words.some((w) => (w.length <= 3 ? new RegExp(`\\b${w}\\b`).test(text) : text.includes(w)))) return rule.label;
    }
  }
  return MOH705_OTHER;
}

export function moh705FormFor(dateOfBirth: string | null, recordedAt: string): Moh705Form {
  if (!dateOfBirth) return "705B";
  const dob = new Date(dateOfBirth).getTime();
  const at = new Date(recordedAt).getTime();
  if (!Number.isFinite(dob) || !Number.isFinite(at)) return "705B";
  const fifth = new Date(dateOfBirth);
  fifth.setUTCFullYear(fifth.getUTCFullYear() + 5);
  return at < fifth.getTime() ? "705A" : "705B";
}

export interface Moh705Row { label: string; days: number[]; total: number }

/** Tallies one month (`YYYY-MM`) of diagnoses into the lines of the chosen form. */
export function tallyMoh705(rows: Moh705Diagnosis[], month: string, form: Moh705Form): Moh705Row[] {
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y ?? 1970, m ?? 1, 0)).getUTCDate();
  const labels = [...MOH705_LINES.map((r) => r.label), MOH705_OTHER];
  const table = new Map<string, number[]>(labels.map((l) => [l, Array<number>(daysInMonth).fill(0)]));
  for (const r of rows) {
    if (!r.recorded_at.startsWith(month)) continue;
    if (moh705FormFor(r.date_of_birth, r.recorded_at) !== form) continue;
    const day = Number(r.recorded_at.slice(8, 10));
    const days = table.get(moh705Line(r.icd_code, r.diagnosis));
    if (!days || !(day >= 1 && day <= daysInMonth)) continue;
    days[day - 1] = (days[day - 1] ?? 0) + 1;
  }
  return labels.map((label) => {
    const days = table.get(label) ?? [];
    return { label, days, total: days.reduce((a, b) => a + b, 0) };
  });
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function moh705Csv(rows: Moh705Row[], meta: { form: Moh705Form; month: string; facility: string; mflCode?: string | null }): string {
  const dayCount = rows[0]?.days.length ?? 31;
  const head = [
    [`MOH ${meta.form} Outpatient summary — ${meta.form === "705A" ? "under 5 years" : "5 years and over"}`],
    ["Facility", meta.facility], ["MFL code", meta.mflCode ?? ""], ["Month", meta.month], [],
    ["No.", "Disease", ...Array.from({ length: dayCount }, (_, i) => i + 1), "Total"],
  ];
  const body = rows.map((r, i) => [i + 1, r.label, ...r.days, r.total]);
  const grand = ["", "TOTAL NEW CASES", ...Array.from({ length: dayCount }, (_, d) => rows.reduce((a, r) => a + (r.days[d] ?? 0), 0)), rows.reduce((a, r) => a + r.total, 0)];
  return [...head, ...body, grand].map((line) => line.map(csvCell).join(",")).join("\n");
}

/** A month's return is due by the 5th of the following month. */
export function moh705DueDate(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, m ?? 1, 5)).toISOString().slice(0, 10);
}

export function previousMonth(todayISO: string): string {
  const d = new Date(`${todayISO.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}
