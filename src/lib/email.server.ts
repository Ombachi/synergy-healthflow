import type { EmailContent } from "@/lib/email-templates";

export interface EmailResult { sent: boolean; reason?: string }

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend/emails";
const DIRECT_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "Litu Vault <noreply@lituvault.co.ke>";

/**
 * Sends one email through Resend. Never throws: callers decide what a failed send means.
 * A key issued by Resend itself (re_...) is sent straight to Resend, so a deployment
 * outside Lovable only needs RESEND_API_KEY; the linked connection goes through the gateway.
 */
export async function sendEmail(to: string, content: EmailContent): Promise<EmailResult> {
  const key = process.env["RESEND_API_KEY"];
  if (!key) return { sent: false, reason: "email_not_configured" };
  const direct = key.startsWith("re_");
  const lovableKey = process.env["LOVABLE_API_KEY"];
  if (!direct && !lovableKey) return { sent: false, reason: "email_not_configured" };
  const headers: Record<string, string> = direct
    ? { "Content-Type": "application/json", Authorization: `Bearer ${key}` }
    : { "Content-Type": "application/json", Authorization: `Bearer ${lovableKey ?? ""}`, "X-Connection-Api-Key": key };
  try {
    const response = await fetch(direct ? DIRECT_URL : GATEWAY_URL, {
      method: "POST", headers,
      body: JSON.stringify({ from: process.env["EMAIL_FROM"] ?? DEFAULT_FROM, to: [to], subject: content.subject, html: content.html, text: content.text }),
    });
    if (!response.ok) {
      console.error(`[email] send failed [${response.status}]: ${await response.text()}`);
      return { sent: false, reason: `email_failed_${response.status}` };
    }
    return { sent: true };
  } catch (e) {
    console.error("[email] send error:", e instanceof Error ? e.message : "unknown");
    return { sent: false, reason: "email_error" };
  }
}
