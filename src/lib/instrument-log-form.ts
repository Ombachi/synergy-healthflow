export type LogFieldType = "text" | "number" | "date" | "datetime" | "textarea" | "select";
export interface LogField {
  key: string;
  label: string;
  type: LogFieldType;
  options?: string[];
  default?: string | number;
  /** Prefill with the current date/time so the entry can be saved in one click. */
  defaultNow?: boolean;
  required?: boolean;
  /** A number typed in Kenyan Shillings and stored as cents. */
  money?: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localDateTime = (d: Date) => `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Values the form opens with: what each dropdown visibly shows, plus "now" for event timestamps. */
export function initialLogValues(fields: LogField[], now: Date = new Date()): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    if (f.default !== undefined) out[f.key] = String(f.default);
    else if (f.type === "select" && f.options?.[0] !== undefined) out[f.key] = f.options[0];
    else if (f.defaultNow && f.type === "datetime") out[f.key] = localDateTime(now);
    else if (f.defaultNow && f.type === "date") out[f.key] = localDate(now);
  }
  return out;
}

/** Converts form values to an insert payload; throws a readable message for missing required fields. */
export function buildLogPayload(fields: LogField[], values: Record<string, string>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = (values[f.key] ?? "").trim();
    if (raw === "") {
      if (f.required) throw new Error(`${f.label} is required.`);
      payload[f.key] = f.default ?? null;
      continue;
    }
    if (f.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new Error(`${f.label} must be a number.`);
      if (f.money && n < 0) throw new Error(`${f.label} cannot be negative.`);
      payload[f.key] = f.money ? Math.round(n * 100) : n;
    } else if (f.type === "datetime") {
      const t = new Date(raw);
      if (Number.isNaN(t.getTime())) throw new Error(`${f.label} is not a valid date and time.`);
      payload[f.key] = t.toISOString();
    } else payload[f.key] = raw;
  }
  return payload;
}
