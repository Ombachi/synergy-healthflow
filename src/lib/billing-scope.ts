/** Default billing list: every unsettled bill regardless of date, plus today's settled ones. */
export function defaultInvoiceFilter(todayISO: string): string {
  return `status.not.in.(paid,void),created_at.gte.${todayISO}`;
}

export function isUnsettledInvoice(status: string): boolean {
  return status !== "paid" && status !== "void";
}
