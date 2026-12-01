/** Triage closes only through clinical staff, so front-desk "Done" cannot hide a patient from nurses. */
const TRIAGE_CLOSERS = ["nurse", "doctor", "admin"];

export function canCompleteQueueEntry(roles: readonly string[], queueType: string): boolean {
  if (queueType === "triage") return roles.some((role) => TRIAGE_CLOSERS.includes(role));
  return true;
}
