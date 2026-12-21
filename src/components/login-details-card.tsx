import { Copy, MailCheck, MailWarning } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { onboardingMessage, roleLabel } from "@/lib/facility-staff-rules";

export interface LoginDetails { fullName: string; email: string; password: string; role: string; facilityName: string; emailed: boolean }

/** Sign-in details of a login that was just created, with copy buttons. The password lives in memory only. */
export function LoginDetailsCard({ details }: { details: LoginDetails }) {
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`); }
    catch { toast.error("Copying is blocked in this browser. Select the text and copy it manually."); }
  };
  const signInUrl = typeof window === "undefined" ? "" : `${window.location.origin}/auth`;
  const message = onboardingMessage({ ...details, signInUrl });
  return (
    <div className="grid gap-3">
      <p className="flex items-start gap-2 rounded-md border p-2 text-sm" role="status">
        {details.emailed
          ? <><MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>These details were emailed to {details.email}.</span></>
          : <><MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /><span>The email could not be sent. Copy the details below and share them yourself.</span></>}
      </p>
      <dl className="grid gap-3 rounded-md border bg-muted/40 p-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">Name and role</dt><dd className="font-medium capitalize">{details.fullName} · {roleLabel(details.role)}</dd></div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className="min-w-0"><dt className="text-xs text-muted-foreground">Sign-in email</dt><dd className="truncate font-mono">{details.email}</dd></div><Button type="button" variant="outline" size="sm" onClick={() => void copy(details.email, "Email")}><Copy /> Copy</Button></div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className="min-w-0"><dt className="text-xs text-muted-foreground">Temporary password</dt><dd className="break-all font-mono">{details.password}</dd></div><Button type="button" variant="outline" size="sm" onClick={() => void copy(details.password, "Password")}><Copy /> Copy</Button></div>
      </dl>
      <div>
        <Label htmlFor="login-details-message">Welcome message</Label>
        <textarea id="login-details-message" readOnly rows={8} className="mt-1 w-full rounded-md border border-input bg-background p-2 font-mono text-xs" value={message} />
      </div>
      <Button type="button" onClick={() => void copy(message, "Welcome message")}><Copy /> Copy welcome message</Button>
    </div>
  );
}
