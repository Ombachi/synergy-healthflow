// Social Health Authority (SHA) electronic claim payload.
// Built as a FHIR R4 Bundle (Organization, Patient, Coverage, Claim), the
// structure SHA's health information exchange is based on. Pure and testable.

export interface ShaClaimInput {
  claimId: string;
  createdAt: string;
  facility: { name: string; mflCode: string | null; regulatoryLevel?: string | null; county?: string | null };
  patient: {
    id: string; fullName: string; gender?: string | null; dateOfBirth?: string | null;
    shaNumber: string | null; upi?: string | null; nationalId?: string | null;
  };
  visit: { id: string | null; type: "outpatient" | "inpatient"; start?: string | null; end?: string | null };
  preauthCode?: string | null;
  diagnoses: { icdCode: string | null; text: string; primary?: boolean }[];
  items: { description: string; quantity: number; unitPriceCents: number; totalCents: number; code?: string | null }[];
  invoiceNumber: string;
}

const SYS = {
  mfl: "https://kmhfr.health.go.ke/mfl-code",
  sha: "https://sha.go.ke/identifier/member-number",
  upi: "https://cr.dha.go.ke/identifier/upi",
  nid: "https://identity.go.ke/national-id",
  icd11: "http://id.who.int/icd/release/11/mms",
} as const;

const kes = (cents: number) => ({ value: Math.round(cents) / 100, currency: "KES" });

/** What stops a claim from being sent; an empty list means it is ready. */
export function shaClaimProblems(c: ShaClaimInput): string[] {
  const out: string[] = [];
  if (!String(c.facility.mflCode ?? "").trim()) out.push("The facility has no MFL code.");
  if (!String(c.patient.shaNumber ?? "").trim()) out.push("The patient has no SHA number.");
  if (c.diagnoses.length === 0) out.push("No diagnosis is recorded for this visit.");
  else if (!c.diagnoses.some((d) => String(d.icdCode ?? "").trim())) out.push("No diagnosis carries an ICD-11 code.");
  if (c.items.length === 0) out.push("The invoice has no items.");
  if (c.items.some((i) => i.totalCents < 0 || i.quantity <= 0)) out.push("An invoice item has an invalid quantity or amount.");
  if (c.visit.type === "inpatient" && !String(c.preauthCode ?? "").trim()) out.push("Inpatient claims need a pre-authorization code.");
  return out;
}

export const shaClaimTotalCents = (c: ShaClaimInput) => c.items.reduce((a, i) => a + i.totalCents, 0);

export function buildShaClaim(c: ShaClaimInput): Record<string, unknown> {
  const orgId = `org-${c.facility.mflCode ?? "unknown"}`;
  const covId = `cov-${c.patient.id}`;
  const organization = {
    resourceType: "Organization", id: orgId, name: c.facility.name,
    identifier: c.facility.mflCode ? [{ system: SYS.mfl, value: c.facility.mflCode }] : [],
    ...(c.facility.regulatoryLevel ? { type: [{ text: c.facility.regulatoryLevel }] } : {}),
    ...(c.facility.county ? { address: [{ district: c.facility.county, country: "KE" }] } : {}),
  };
  const patient = {
    resourceType: "Patient", id: c.patient.id, name: [{ text: c.patient.fullName }],
    identifier: [
      c.patient.shaNumber ? { system: SYS.sha, value: c.patient.shaNumber } : null,
      c.patient.upi ? { system: SYS.upi, value: c.patient.upi } : null,
      c.patient.nationalId ? { system: SYS.nid, value: c.patient.nationalId } : null,
    ].filter(Boolean),
    ...(c.patient.gender ? { gender: c.patient.gender } : {}),
    ...(c.patient.dateOfBirth ? { birthDate: c.patient.dateOfBirth.slice(0, 10) } : {}),
  };
  const coverage = {
    resourceType: "Coverage", id: covId, status: "active",
    subscriberId: c.patient.shaNumber ?? undefined,
    beneficiary: { reference: `Patient/${c.patient.id}` },
    payor: [{ display: "Social Health Authority" }],
  };
  const claim = {
    resourceType: "Claim", id: c.claimId, status: "active", use: "claim",
    type: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/claim-type", code: c.visit.type === "inpatient" ? "institutional" : "professional" }] },
    identifier: [{ value: c.invoiceNumber }],
    patient: { reference: `Patient/${c.patient.id}` },
    created: c.createdAt,
    provider: { reference: `Organization/${orgId}` },
    priority: { coding: [{ code: "normal" }] },
    billablePeriod: { start: c.visit.start ?? undefined, end: c.visit.end ?? undefined },
    insurance: [{
      sequence: 1, focal: true, coverage: { reference: `Coverage/${covId}` },
      ...(c.preauthCode ? { preAuthRef: [c.preauthCode] } : {}),
    }],
    diagnosis: c.diagnoses.map((d, i) => ({
      sequence: i + 1,
      diagnosisCodeableConcept: { coding: d.icdCode ? [{ system: SYS.icd11, code: d.icdCode, display: d.text }] : [], text: d.text },
      ...(d.primary ? { type: [{ coding: [{ code: "principal" }] }] } : {}),
    })),
    item: c.items.map((it, i) => ({
      sequence: i + 1,
      productOrService: { coding: it.code ? [{ code: it.code }] : [], text: it.description },
      quantity: { value: it.quantity },
      unitPrice: kes(it.unitPriceCents),
      net: kes(it.totalCents),
      ...(c.visit.id ? { encounter: [{ reference: `Encounter/${c.visit.id}` }] } : {}),
    })),
    total: kes(shaClaimTotalCents(c)),
  };
  return {
    resourceType: "Bundle", type: "message", timestamp: c.createdAt,
    entry: [organization, patient, coverage, claim].map((resource) => ({
      fullUrl: `urn:uuid:${resource.id}`, resource,
    })),
  };
}

export const SHA_CLAIM_STATUSES = ["draft", "submitted", "acknowledged", "in_review", "approved", "partially_approved", "rejected", "paid"] as const;
