import { ALL_ROLES, type AppRole } from "@/hooks/use-auth";
import { isModuleEnabled, type ModuleKey } from "@/lib/facilities";

/**
 * Canonical set of clinical roles — anyone directly involved in delivering
 * care at an encounter. Non-clinical roles (procurement, store_keeper,
 * hr_*, cashier-only, billing_officer, insurance_officer) are deliberately
 * excluded and must not appear in clinical route allow-lists below.
 */
export const CLINICAL_ROLES: AppRole[] = [
  "doctor",
  "nurse",
  "physio",
  "nutritionist",
  "lab_tech",
  "pharmacist",
  "radiologist",
  "receptionist",
  "admissions_officer",
];

export const STAFF_ROLES: AppRole[] = ALL_ROLES.filter(
  (role) => role !== "patient" && role !== "athlete" && role !== "superadmin",
);
export const HR_MANAGEMENT_ROLES: AppRole[] = ["hr_officer", "hr_manager", "dept_manager"];

// Sub-domain role sets for gated inpatient areas.
const THEATRE_ROLES: AppRole[] = ["doctor", "nurse"];
const ICU_ROLES: AppRole[] = ["doctor", "nurse", "physio"];
const MATERNITY_ROLES: AppRole[] = ["doctor", "nurse"];
const EMERGENCY_ROLES: AppRole[] = ["doctor", "nurse", "receptionist"];

// Shared administration boundaries for route access, sidebar and user management.
export const PLATFORM_ADMIN_PATHS = [
  "/dashboard",
  "/messages",
  "/admin/facilities",
  "/users",
  "/audit",
  "/sla",
  "/admin/errors",
  "/admin/access-reviews",
  "/admin/breaches",
  "/admin/consent",
  "/admin/soft-deleted",
  "/admin/portal-invitations",
];
export const FACILITY_OPERATION_PATHS = [
  "/dashboard",
  "/messages",
  "/facility/staff",
  "/department",
  "/inventory",
  "/store",
  "/procurement",
  "/tenders",
  "/orders/stock-requests",
  "/audit-inventory",
  "/beds",
  "/nursing-station",
  "/ward-analytics",
  "/service-catalog",
  "/lab-templates",
  "/instruments",
  "/completed",
  "/visits",
  "/my-inpatients",
  "/admissions",
  "/discharge-planning",
  "/billing",
  "/cash-reconciliation",
  "/credit-notes",
  "/lab",
  "/radiology",
  "/pharmacy",
  "/critical-results",
  "/audit",
  "/sla",
  "/admin-kpi",
  "/admin/access-reviews",
  "/admin/breaches",
  "/admin/consent",
  "/admin/soft-deleted",
  "/admin/portal-invitations",
];
// Facility Admin oversees every branch department, including encounter detail pages.
const FACILITY_OPERATION_PREFIXES = ["/department/", "/visits/"];
export const ADMIN_ACCOUNT_ROLES: AppRole[] = ["superadmin", "admin", "facility_admin"];
const HR_MANAGEMENT_PATHS = new Set(["/hr/admin", "/leave-inbox", "/roster"]);
const PERSONAL_STAFF_PATHS = new Set([
  "/hr/me",
  "/hr/leave",
  "/hr/payslips",
  "/hr/documents",
  "/requests",
  "/attendance",
  "/announcements",
]);

export function isAdministratorAccount(roles: readonly string[]): boolean {
  return roles.some((role) => ADMIN_ACCOUNT_ROLES.some((adminRole) => adminRole === role));
}

// Global role replacement must preserve departmental roles not edited here.
export function mergeAdministratorRoles(existing: readonly string[], selected: readonly AppRole[]): string[] {
  return [
    ...new Set([
      ...existing.filter((role) => !ADMIN_ACCOUNT_ROLES.some((adminRole) => adminRole === role)),
      ...selected.filter((role) => ADMIN_ACCOUNT_ROLES.includes(role)),
    ]),
  ];
}

// Empty arrays remain legacy-admin-only, except for explicit boundaries below.

export const ROUTE_ROLES: Record<string, AppRole[]> = {
  // Front desk / patient flow
  "/reception": ["receptionist"],
  "/patients": ["receptionist"],
  "/appointments": ["receptionist", "doctor"],
  // Queue is a clinical/front-desk board only — no pharmacist/lab_tech/cashier/billing.
  "/queue": ["receptionist", "nurse", "doctor"],

  // Patient/athlete self-service portal — both land here after sign-in.
  "/me": ["patient", "athlete"],

  // Mobility — healthcare transportation
  "/mobility/request": ["patient", "athlete", "doctor", "nurse", "receptionist", "admissions_officer", "fleet_manager"],
  "/mobility/trips": [
    "patient",
    "athlete",
    "doctor",
    "nurse",
    "receptionist",
    "admissions_officer",
    "fleet_manager",
    "driver",
  ],
  "/mobility/dispatch": ["fleet_manager"],
  "/mobility/fleet": ["fleet_manager"],
  "/mobility/driver": ["driver"],

  "/my-vaccines": ["patient", "athlete"],
  // Patient self-service assessments — patient/athlete portal only.
  "/assessments": ["patient", "athlete"],

  // Clinical — reception/nursing open visits; doctors/therapists continue consultations.
  "/visits": ["nurse", "doctor", "physio", "nutritionist"],
  "/lab": ["lab_tech"],
  "/lab-order": ["doctor", "physio", "nurse"],
  "/pharmacy": ["pharmacist"],
  // Prescribers only — pharmacists dispense at /pharmacy, they do not prescribe.
  "/prescribe": ["doctor", "physio"],
  "/radiology": ["radiologist"],
  // Laboratory quality & safety
  "/critical-results": ["lab_tech", "doctor", "nurse"],
  "/instruments": ["lab_tech", "radiologist", "facility_admin"],

  // Billing & insurance
  "/billing": ["cashier", "billing_officer"],
  "/insurance": ["insurance_officer", "billing_officer", "cashier"],
  "/service-catalog": ["facility_admin"],

  // Sports & Athletes
  "/sports": ["physio", "nutritionist"],
  "/physio": ["physio"],
  "/nutrition": ["nutritionist"],

  // Inventory / store
  "/inventory": ["store_keeper", "facility_admin"],
  "/store": ["store_keeper"],
  "/audit-inventory": ["store_keeper", "facility_admin"],

  // Procurement
  "/procurement": ["procurement"],

  // Admin-only
  "/audit": [],
  "/users": [],
  "/department": ["facility_admin"],
  "/lab-templates": ["facility_admin"],
  "/admin-kpi": [],
  "/roster": ["hr_officer", "hr_manager"],

  // Removed from clinical-staff nav — kept for admins only.
  "/beds": ["nurse", "doctor", "receptionist", "admissions_officer"],
  "/my-inpatients": ["doctor", "nurse", "admissions_officer"],

  // ========= HAIMS (Hospital Admission & Inpatient Management) =========
  "/haims": [], // admin only
  "/admissions": ["receptionist", "nurse", "doctor", "admissions_officer"],
  "/nursing-station": ["nurse", "doctor", "admissions_officer"],
  "/ward-rounds": ["doctor", "physio", "nurse"],
  "/emar": ["nurse", "pharmacist", "doctor"],
  "/monitoring": ["nurse", "doctor", "physio"],
  "/care-plans": ["nurse", "doctor", "physio", "nutritionist"],
  "/inpatient-procedures": ["doctor", "nurse", "physio"],
  "/allied-health": ["physio", "nutritionist", "doctor"],
  "/infection-control": ["doctor", "nurse"],
  "/surgery": ["doctor", "nurse"],
  "/discharge-planning": ["doctor", "nurse", "billing_officer"],
  "/ward-analytics": ["doctor", "nurse"],
  "/preauth": ["insurance_officer", "billing_officer"],
  "/sla": [],
  "/immunization": ["nurse", "doctor"],
  "/sports-medicine": ["physio"],
  "/anti-doping": ["physio"],

  // Orders (stock requests live globally for lab/pharmacy/ward/store)
  "/orders/stock-requests": ["lab_tech", "pharmacist", "store_keeper", "nurse", "facility_admin"],

  // Personal staff pages never grant HR administration privileges.
  "/hr/me": STAFF_ROLES,
  "/hr/leave": STAFF_ROLES,
  "/hr/payslips": STAFF_ROLES,
  "/hr/documents": STAFF_ROLES,
  "/hr/admin": ["hr_officer", "hr_manager"],
  "/requests": STAFF_ROLES,
  "/attendance": STAFF_ROLES,
  "/leave-inbox": ["hr_officer", "hr_manager", "dept_manager"],
  "/announcements": STAFF_ROLES,
  // Tenders & bids remain in the procurement dashboard.
  "/tenders": ["procurement"],

  // Clinical safety additions
  "/controlled-drugs": ["pharmacist"],
  "/pharmacy-safety": ["pharmacist"],
  "/referrals": ["doctor", "physio", "nurse", "nutritionist"],
  "/chronic-care": ["pharmacist", "patient", "athlete"],

  // Finance ops
  "/cash-reconciliation": ["cashier", "billing_officer"],
  "/credit-notes": ["cashier", "billing_officer"],

  // Completed reports archive (searchable, all clinical + finance roles)
  "/completed": ["pharmacist", "lab_tech", "radiologist"],

  // Compliance & audit (admin-only)
  "/admin/soft-deleted": [],
  "/admin/consent": [],
  "/admin/breaches": [],
  "/admin/access-reviews": [],
  "/admin/errors": [],
  "/admin/portal-invitations": [],
  "/admin/facilities": [],
  "/facility/staff": ["facility_admin"],
};

// Prefix-based rules for dynamic routes (path starts with key).
export const ROUTE_PREFIX_ROLES: Record<string, AppRole[]> = {
  "/visits/": ["nurse", "doctor", "physio", "nutritionist"],
  "/department/": ["facility_admin"],
  "/orders/": ["lab_tech", "pharmacist", "store_keeper", "nurse"],
  "/print/wristband/": ["receptionist", "nurse", "doctor"],
  "/print/sample/": ["lab_tech", "nurse", "doctor"],
  "/print/drug/": ["pharmacist", "store_keeper"],
  "/print/prescription/": ["doctor", "pharmacist"],
  // Sub-domain coming-soon prefixes — MUST be listed before the generic
  // "/coming-soon/" catch-all so canAccess() matches them first.
  "/coming-soon/theatre-": THEATRE_ROLES,
  "/coming-soon/surgical-": THEATRE_ROLES,
  "/coming-soon/anaesthesia-": THEATRE_ROLES,
  "/coming-soon/recovery": THEATRE_ROLES,
  "/coming-soon/icu-": ICU_ROLES,
  "/coming-soon/critical-care-": ICU_ROLES,
  "/coming-soon/ventilator-": ICU_ROLES,
  "/coming-soon/sedation": ICU_ROLES,
  "/coming-soon/maternity-": MATERNITY_ROLES,
  "/coming-soon/antenatal": MATERNITY_ROLES,
  "/coming-soon/labour-": MATERNITY_ROLES,
  "/coming-soon/postnatal": MATERNITY_ROLES,
  "/coming-soon/newborn-": MATERNITY_ROLES,
  "/coming-soon/emergency": EMERGENCY_ROLES,
  "/coming-soon/resuscitation": EMERGENCY_ROLES,
  "/coming-soon/observation-unit": EMERGENCY_ROLES,
  // Remaining stub / coming-soon service-line pages visible to every signed-in user.
  "/coming-soon/": CLINICAL_ROLES.concat([
    "cashier",
    "insurance_officer",
    "store_keeper",
    "procurement",
    "billing_officer",
    "hr_officer",
    "hr_manager",
    "dept_manager",
    "patient",
    "athlete",
  ]),
};

// Always visible to all signed-in users.
// Queue display moved off ALWAYS_VISIBLE — surfaces on admin-only kiosk config.
export const ALWAYS_VISIBLE = new Set<string>(["/dashboard", "/messages"]);

export function canAccess(path: string, roles: AppRole[], modules?: Partial<Record<ModuleKey, boolean>>): boolean {
  const [pathname = "", query = ""] = path.split("?");
  path = pathname;
  // Platform ownership never inherits branch access from stale extra roles.
  if (roles.includes("superadmin")) return PLATFORM_ADMIN_PATHS.includes(path);
  if (!isModuleEnabled(path, modules)) return false;
  if (ALWAYS_VISIBLE.has(path)) return true;
  if (path === "/admin/facilities" || path === "/users" || path === "/admin/errors") return false;
  const view = new URLSearchParams(query).get("view");
  const managementView = PERSONAL_STAFF_PATHS.has(path) && (view === "manage" || view === "team");
  if (HR_MANAGEMENT_PATHS.has(path) || managementView) {
    if (roles.includes("facility_admin")) return false;
    return (ROUTE_ROLES[path] ?? HR_MANAGEMENT_ROLES).some(
      (role) => HR_MANAGEMENT_ROLES.includes(role) && roles.includes(role),
    );
  }
  if (roles.includes("facility_admin")) {
    return (
      FACILITY_OPERATION_PATHS.includes(path) ||
      FACILITY_OPERATION_PREFIXES.some((prefix) => path.startsWith(prefix)) ||
      PERSONAL_STAFF_PATHS.has(path)
    );
  }
  if (path === "/service-catalog" || path === "/lab-templates") return false;
  if (path === "/audit-inventory") return roles.includes("store_keeper");
  // Preserve legacy branch workflows outside the explicit administrative boundaries.
  if (roles.includes("admin")) return true;
  const allowed = ROUTE_ROLES[path];
  if (allowed) {
    if (allowed.length === 0) return false;
    return allowed.some((r) => roles.includes(r));
  }
  for (const [prefix, prefixRoles] of Object.entries(ROUTE_PREFIX_ROLES)) {
    if (path.startsWith(prefix)) {
      if (prefixRoles.length === 0) return false;
      return prefixRoles.some((r) => roles.includes(r));
    }
  }
  return false;
}

// Where each role should land after sign-in.
export const ROLE_HOME: Partial<Record<AppRole, string>> = {
  superadmin: "/admin/facilities",
  facility_admin: "/dashboard",
  admissions_officer: "/admissions",
  hr_officer: "/hr/admin",
  hr_manager: "/hr/admin",
  dept_manager: "/hr/me",
  patient: "/me",
  receptionist: "/reception",
  nurse: "/dashboard",
  doctor: "/dashboard",
  lab_tech: "/lab",
  pharmacist: "/pharmacy",
  radiologist: "/radiology",
  cashier: "/billing",
  billing_officer: "/billing",
  insurance_officer: "/insurance",
  store_keeper: "/store",
  procurement: "/procurement",
  physio: "/physio",
  nutritionist: "/nutrition",
  athlete: "/me",
  fleet_manager: "/mobility/dispatch",
  driver: "/mobility/driver",
};
