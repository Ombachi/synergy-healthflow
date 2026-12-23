export interface AttendanceEntry { user_id: string | null; clock_in: string | null; clock_out: string | null; department: string | null }
export interface StaffAttendance { userId: string; onShift: boolean; hours: number; entries: number; lastClockIn: string | null; department: string | null }

/**
 * One line per staff member for the team attendance view: whether they are on shift now, the hours
 * of their finished shifts and how many times they clocked in. Open shifts add no hours until closed.
 */
export function summariseTeamAttendance(rows: readonly AttendanceEntry[]): StaffAttendance[] {
  const byUser = new Map<string, StaffAttendance>();
  for (const row of rows) {
    if (!row.user_id || !row.clock_in) continue;
    const line = byUser.get(row.user_id) ?? { userId: row.user_id, onShift: false, hours: 0, entries: 0, lastClockIn: null, department: null };
    line.entries += 1;
    if (!row.clock_out) line.onShift = true;
    else line.hours += Math.max(0, new Date(row.clock_out).getTime() - new Date(row.clock_in).getTime()) / 3600000;
    if (!line.lastClockIn || row.clock_in > line.lastClockIn) { line.lastClockIn = row.clock_in; line.department = row.department ?? line.department; }
    else if (!line.department) line.department = row.department;
    byUser.set(row.user_id, line);
  }
  return Array.from(byUser.values()).sort((a, b) => Number(b.onShift) - Number(a.onShift) || b.hours - a.hours);
}
