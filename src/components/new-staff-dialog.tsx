import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createFacilityStaff } from "@/lib/facility-staff.functions";
import { DEPARTMENT_ROLES, MIN_TEMP_PASSWORD_LENGTH, newStaffSchema, roleLabel, temporaryPasswordFrom } from "@/lib/facility-staff-rules";

const EMPTY = { fullName: "", email: "", role: "", password: "" };

/** Facility Admin creates a staff login for the active branch with a temporary password to hand over. */
export function NewStaffDialog({ facilityId, facilityName, onCreated }: { facilityId: string; facilityName: string; onCreated: () => void }) {
  const create = useServerFn(createFacilityStaff);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const mutation = useMutation({
    mutationFn: () => {
      const parsed = newStaffSchema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form and try again.");
      return create({ data: { ...parsed.data, facilityId } });
    },
    onSuccess: () => { toast.success(`Account created for ${form.fullName.trim()}. Share the temporary password with them.`); setOpen(false); setForm(EMPTY); onCreated(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const generate = () => setForm((f) => ({ ...f, password: temporaryPasswordFrom(crypto.getRandomValues(new Uint8Array(14))) }));
  return (
    <>
      <Button onClick={() => setOpen(true)}><UserPlus /> New staff member</Button>
      <Dialog open={open} onOpenChange={(v) => { if (!mutation.isPending) setOpen(v); }}>
        <DialogContent>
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
              <p className="mt-1 text-xs text-muted-foreground">At least {MIN_TEMP_PASSWORD_LENGTH} characters. It is not shown again after you close this window.</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Creating…" : "Create account"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
