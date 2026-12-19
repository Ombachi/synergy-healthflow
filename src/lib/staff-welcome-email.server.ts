import { getRequest } from "@tanstack/react-start/server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { staffWelcomeEmail } from "@/lib/email-templates";
import { sendEmail } from "@/lib/email.server";

/** Address of the app for links in emails: APP_BASE_URL when set, otherwise the address this request came to. */
export function appBaseUrl(): string {
  const configured = process.env["APP_BASE_URL"];
  if (configured) return configured.replace(/\/$/, "");
  const req = getRequest();
  const host = req.headers.get("x-forwarded-host");
  return host ? `https://${host}` : new URL(req.url).origin;
}

/** Emails a newly created login its sign-in details. Returns whether the email went out; never throws. */
export async function emailStaffWelcome(i: { facilityId: string; email: string; fullName: string; password: string; role: string }): Promise<boolean> {
  try {
    const facility = await supabaseAdmin.from("facilities").select("name").eq("id", i.facilityId).maybeSingle();
    const result = await sendEmail(i.email, staffWelcomeEmail({
      fullName: i.fullName, email: i.email, password: i.password, role: i.role,
      facilityName: facility.data?.name ?? "your facility", signInUrl: `${appBaseUrl()}/auth`,
    }));
    return result.sent;
  } catch (e) {
    console.error("[staff-welcome-email] failed:", e instanceof Error ? e.message : "unknown");
    return false;
  }
}
