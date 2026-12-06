// Kenya Essential Medicines List (KEML) matching and Pharmacy & Poisons Board
// (PPB) schedules for stock items. Browser-safe and pure.
//
// KEML_STARTER is a starter subset of commonly stocked KEML medicines used to
// suggest the flag; the saved flag on each stock item is the record of truth.

export const PPB_SCHEDULES = [
  { value: "otc", label: "Over the counter (general sale)" },
  { value: "pharmacy", label: "Pharmacy only" },
  { value: "prescription", label: "Prescription only" },
  { value: "controlled", label: "Controlled (narcotic / psychotropic)" },
] as const;

export type PpbSchedule = (typeof PPB_SCHEDULES)[number]["value"];

export const KEML_LEVELS = ["1", "2", "3", "4", "5", "6"] as const;

const KEML_STARTER: Record<string, PpbSchedule> = {
  paracetamol: "otc", ibuprofen: "pharmacy", diclofenac: "pharmacy", "acetylsalicylic acid": "otc", aspirin: "otc",
  morphine: "controlled", pethidine: "controlled", tramadol: "prescription", diazepam: "controlled", phenobarbital: "controlled",
  amoxicillin: "prescription", "amoxicillin + clavulanic acid": "prescription", ampicillin: "prescription", benzylpenicillin: "prescription",
  flucloxacillin: "prescription", ceftriaxone: "prescription", cefixime: "prescription", azithromycin: "prescription",
  erythromycin: "prescription", ciprofloxacin: "prescription", doxycycline: "prescription", gentamicin: "prescription",
  metronidazole: "prescription", nitrofurantoin: "prescription", cotrimoxazole: "prescription",
  "artemether + lumefantrine": "prescription", artesunate: "prescription", quinine: "prescription",
  albendazole: "pharmacy", mebendazole: "pharmacy", praziquantel: "prescription",
  fluconazole: "prescription", nystatin: "pharmacy", clotrimazole: "pharmacy",
  metformin: "prescription", glibenclamide: "prescription", insulin: "prescription",
  amlodipine: "prescription", enalapril: "prescription", losartan: "prescription", hydrochlorothiazide: "prescription",
  atenolol: "prescription", furosemide: "prescription", nifedipine: "prescription", atorvastatin: "prescription",
  salbutamol: "prescription", beclometasone: "prescription", prednisolone: "prescription", hydrocortisone: "prescription",
  dexamethasone: "prescription", omeprazole: "pharmacy", "oral rehydration salts": "otc", zinc: "otc",
  "ferrous sulphate": "otc", "folic acid": "otc", oxytocin: "prescription", misoprostol: "prescription",
  "magnesium sulphate": "prescription", carbamazepine: "prescription", "sodium valproate": "prescription",
  phenytoin: "prescription", amitriptyline: "prescription", fluoxetine: "prescription", haloperidol: "prescription",
  chlorpheniramine: "pharmacy", cetirizine: "pharmacy", adrenaline: "prescription", lidocaine: "prescription",
  ketamine: "controlled", "tenofovir + lamivudine + dolutegravir": "prescription", isoniazid: "prescription", rifampicin: "prescription",
};

const norm = (s: string) => s.toLowerCase().replace(/\//g, " + ").replace(/[^a-z+ ]/g, " ").replace(/\s+/g, " ").trim();

/** Suggests the KEML flag and PPB schedule from an item name; null when the name is not recognised. */
export function suggestKeml(itemName: string | null | undefined): { medicine: string; schedule: PpbSchedule } | null {
  const name = ` ${norm(String(itemName ?? ""))} `;
  if (!name.trim()) return null;
  let best: string | null = null;
  for (const medicine of Object.keys(KEML_STARTER)) {
    if (name.includes(` ${medicine} `) && (!best || medicine.length > best.length)) best = medicine;
  }
  const schedule = best ? KEML_STARTER[best] : undefined;
  return best && schedule ? { medicine: best, schedule } : null;
}

export const ppbLabel = (value: string | null | undefined) =>
  PPB_SCHEDULES.find((s) => s.value === value)?.label ?? "Not classified";

/** Controlled and prescription-only stock must carry a PPB registration number. */
export function ppbProblem(schedule: string | null | undefined, registrationNo: string | null | undefined): string | null {
  if ((schedule === "controlled" || schedule === "prescription") && !String(registrationNo ?? "").trim()) {
    return "Enter the PPB registration number for prescription-only and controlled medicines.";
  }
  return null;
}
