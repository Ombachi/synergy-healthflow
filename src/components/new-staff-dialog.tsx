import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Copy, KeyRound, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createFacilityStaff } from "@/lib/facility-staff.functions";
import { DEPARTMENT_ROLES, MIN_TEMP_PASSWORD_LENGTH, newStaffSchema, onboardingMessage, roleLabel, temporaryPasswordFrom } from "@/lib/facility-staff-rules";

const EMPTY = { fullName: "", email: "", role: "", password: "" };
interface Created { fullName: string; email: string; role: string; password: string }

/** Facility Admin creates a staff login for the active branch, then copies the sign-in details to hand over. */
export function NewStaffDialog({ facilityId, facilityName, onCreated }: { facilityId: string; facilityName: string; onCreated: () => void }) {
  const create = useServerFn(createFacilityStaff);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  // Held in memory only, until the window is closed.
  const [created, setCreated] = useState<Created | null>(null);
  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = newStaffSchema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form and try again.");
      await create({ data: { ...parsed.data, facilityId } });
      return parsed.data;
    },
    onSuccess: (data) => { setCreated(data); setForm(EMPTY); onCreated(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const generate = () => setForm((f) => ({ ...f, password: temporaryPasswordFrom(crypto.getRandomValues(new Uint8Array(14))) }));
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`); }
    catch { toast.error("Copying is blocked in this browser. Select the text and copy it manually."); }
  };
  const close = () => { setOpen(false); setCreated(null); };
  const signInUrl = typeof window === "undefined" ? "" : `${window.location.origin}/auth`;
  const message = created ? onboardingMessage({ ...created, facilityName, signInUrl }) : "";
  return (
    <>
      <Button onClick={() => setOpen(true)}><UserPlus /> New staff member</Button>
      <Dialog open={open} onOpenChange={(v) => { if (mutation.isPending) return; if (v) setOpen(true); else close(); }}>
        <DialogContent>
          {created ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-primary" /> Staff login created</DialogTitle>
                <DialogDescription>Share these details with {created.fullName} now. The password is not shown again after you close this window.</DialogDescription>
              </DialogHeader>
              <dl className="grid gap-3 rounded-md border bg-muted/40 p-3 text-sm">
                <div><dt className="text-xs text-muted-foreground">Name and role</dt><dd className="font-medium capitalize">{created.fullName} · {roleLabel(created.role)}</dd></div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className="min-w-0"><dt className="text-xs text-muted-foreground">Sign-in email</dt><dd className="truncate font-mono">{created.email}</dd></div><Button type="button" variant="outline" size="sm" onClick={() => void copy(created.email, "Email")}><Copy /> Copy</Button></div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className="min-w-0"><dt className="text-xs text-muted-foreground">Temporary password</dt><dd className="break-all font-mono">{created.password}</dd></div><Button type="button" variant="outline" size="sm" onClick={() => void copy(created.password, "Password")}><Copy /> Copy</Button></div>
              </dl>
              <div>
                <Label htmlFor="new-staff-message">Welcome message</Label>
                <textarea id="new-staff-message" readOnly rows={8} className="mt-1 w-full rounded-md border border-input bg-background p-2 font-mono text-xs" value={message} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close}>Done</Button>
                <Button type="button" onClick={() => void copy(message, "Welcome message")}><Copy /> Copy welcome message</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>New staff member</DialogTitle>
                <DialogDescription>Creates a login for {facilityName}. The person signs in with this email and temporary password.</DialogDescription>
              </DialogHeader>
              <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }}>
                <div><Label htmlFor="new-staff-name">Full name</Label><Input id="new-staff-name" required maxLength={120} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
                <div><Label htmlFor="new-staff-email">Email</Label><Input id="new-staff-email" type="email" required maxLength={255} autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                <div>
                  <Label htmlFor="new-staff-role">Department role</Label>
                  <select id="new-staff-role" required className="mt-1 w-full rounded-md border border-input bg-background p-2 capitalize" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                    <option value="">Select role</option>
                    {DEPARTMENT_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                  </select>
                </div>
                <div>
                  <Label htmlFor="new-staff-password">Temporary password</Label>
                  <div className="mt-1 flex gap-2">
                    <Input id="new-staff-password" required minLength={MIN_TEMP_PASSWORD_LENGTH} maxLength={72} autoComplete="new-password" className="font-mono" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                    <Button type="button" variant="outline" onClick={generate}><KeyRound /> Generate</Button>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">At least {MIN_TEMP_PASSWORD_LENGTH} characters. You can copy it on the next screen.</p>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" disabled={mutation.isPending} onClick={close}>Cancel</Button>
                  <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Creating…" : "Create account"}</Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
