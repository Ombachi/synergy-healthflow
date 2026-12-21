import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MIN_TEMP_PASSWORD_LENGTH, MUST_CHANGE_PASSWORD_KEY, mustChangePassword, newPasswordProblem } from "@/lib/facility-staff-rules";

/** Blocks the workspace until a login created with a temporary password has chosen its own. */
export function FirstLoginPasswordDialog({ user, onSignOut }: { user: User | null; onSignOut: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [doneFor, setDoneFor] = useState<string | null>(null);
  if (!user || doneFor === user.id || !mustChangePassword(user.user_metadata)) return null;

  async function save() {
    if (!user) return;
    const refused = newPasswordProblem(password, confirm);
    if (refused) { setProblem(refused); return; }
    setSaving(true); setProblem(null);
    const { error } = await supabase.auth.updateUser({ password, data: { [MUST_CHANGE_PASSWORD_KEY]: false } });
    setSaving(false);
    if (error) {
      setProblem(/different|same/i.test(error.message) ? "Choose a password that is different from the temporary one."
        : /weak|pwned|common|password/i.test(error.message) ? "That password was refused. Use a longer, less common one."
        : "Your password could not be saved. Check your connection and try again.");
      return;
    }
    setPassword(""); setConfirm(""); setDoneFor(user.id);
    toast.success("Your new password is saved.");
  }

  const stay = (e: Event) => e.preventDefault();
  return (
    <Dialog open onOpenChange={() => undefined}>
      <DialogContent className="[&>button]:hidden" onEscapeKeyDown={stay} onPointerDownOutside={stay} onInteractOutside={stay}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-primary" /> Choose your own password</DialogTitle>
          <DialogDescription>You signed in with a temporary password. Set a new one that only you know before you continue.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div><Label htmlFor="first-login-password">New password</Label><Input id="first-login-password" type="password" required autoComplete="new-password" maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">At least {MIN_TEMP_PASSWORD_LENGTH} characters.</p></div>
          <div><Label htmlFor="first-login-confirm">Repeat new password</Label><Input id="first-login-confirm" type="password" required autoComplete="new-password" maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onSignOut}>Sign out</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save password"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
