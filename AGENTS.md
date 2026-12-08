# Architecture rules
- Facility selection is provided once beneath AuthProvider; workspace query keys include the selected facility to avoid cross-branch cache reuse.
- Operational records are branch-scoped in `operationalScope` by plain owner lookups after the rows load (own facility, then visit, then patient; untagged owners stay visible), never by filters on embedded relations; this keeps requests valid on databases whose schema differs.
- Order inserts go through `insertWithFacility`, which retries untagged only when the table has no facility column, so tagging can never block ordering.
- Lab, radiology and pharmacy worklists default to all unfinished work regardless of date plus today's finished work; rules live in `src/lib/worklist-rules.ts`.
- Facility administration uses authenticated server functions and database-side administrator checks; subscription flags never grant clinical permissions.
- Facility query-filter construction lives in a browser-safe pure helper so ownership rules can be tested without session or database access.
- HR onboarding and final leave decisions use authenticated server wrappers over database-authorized transactional RPCs; one BEFORE trigger owns leave accounting so neither approval screen can deduct twice.
- Unapplied HR SQL lives under docs/staged-migrations, outside the managed migration journal, until the migration tool can apply it; unavailable database writes must fail visibly rather than simulate success.
- HR workspace reads and writes use direct facility ownership; roster assignments inherit the shift's scope, and roster leave actions use the canonical HR leave page to avoid parallel approval accounting.
- Sidebar visibility rules live in a browser-safe helper and use active-facility roles; personal HR pages default to self-service so management privileges do not expose team payroll by default.
- Lab viewer panic detection recognizes persisted summary and parameter flags through the browser-safe lab panic helper; this keeps legacy and current result formats consistent.
- Departmental stock pickers use a shared category filter with pharmacy/pharmaceutical aliases so inventory naming differences do not hide medication stock.
- Branch staff administration has a concrete protected landing route; departmental changes use a database-authorized RPC that updates only existing facility memberships, never global roles, to prevent cross-branch escalation.
- Missing-page sign-out cancels queries and clears cached data before local session removal and replace-navigation to auth, so an unavailable landing page cannot trap a session.

- Service catalog and inventory audit are facility-admin branch operations, not platform-admin pages; superadmin governs facilities and users only.
- Inpatient lists, pickers and encounter classification share the browser-safe admission lifecycle helper and encounter-owned facility scope, so legacy status imports cannot diverge across workspaces.
- Patient-only workspace roles are resolved without staff membership; patient record ownership and database access rules remain responsible for private self-service data.
- Inpatient/outpatient classification of orders and lab search matching live in the browser-safe `src/lib/encounter-type.ts`; an order is inpatient by admission visit or by currently admitted patient, so admissions saved without a visit still classify correctly, and worklist encounter tabs default to "all".
