import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, KeyRound, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createFacilityStaff } from "@/lib/facility-staff.functions";
import { DEPARTMENT_ROLES, MIN_TEMP_PASSWORD_LENGTH, newStaffSchema, roleLabel, temporaryPasswordFrom } from "@/lib/facility-staff-rules";
import { LoginDetailsCard } from "@/components/login-details-card";

const EMPTY = { fullName: "", email: "", role: "", password: "" };
interface Created { fullName: string; email: string; role: string; password: string; emailed: boolean }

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
      const result = await create({ data: { ...parsed.data, facilityId } });
      return { ...parsed.data, emailed: result.emailed };
    },
    onSuccess: (data) => { setCreated(data); setForm(EMPTY); onCreated(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const generate = () => setForm((f) => ({ ...f, password: temporaryPasswordFrom(crypto.getRandomValues(new Uint8Array(14))) }));
  const close = () => { setOpen(false); setCreated(null); };
  return (
    <>
      <Button onClick={() => setOpen(true)}><UserPlus /> New staff member</Button>
      <Dialog open={open} onOpenChange={(v) => { if (mutation.isPending) return; if (v) setOpen(true); else close(); }}>
        <DialogContent>
          {created ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-primary" /> Staff login created</DialogTitle>
                <DialogDescription>Keep these details for {created.fullName}. The password is not shown again after you close this window.</DialogDescription>
              </DialogHeader>
              <LoginDetailsCard details={{ ...created, facilityName }} />
              <DialogFooter><Button type="button" variant="outline" onClick={close}>Done</Button></DialogFooter>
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
