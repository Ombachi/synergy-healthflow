import { onboardingMessage, roleLabel } from "@/lib/facility-staff-rules";

export interface EmailContent { subject: string; html: string; text: string }

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function layout(heading: string, body: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1a2530">
<div style="max-width:520px;margin:0 auto;padding:24px">
<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:24px;word-wrap:break-word;overflow-wrap:anywhere">
<p style="margin:0 0 4px;font-size:13px;color:#64748b">Litu Vault</p>
<h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(heading)}</h1>
${body}
</div>
<p style="margin:16px 0 0;font-size:12px;color:#64748b">If you were not expecting this email, you can ignore it.</p>
</div></body></html>`;
}

const button = (url: string, label: string) =>
  `<p style="margin:20px 0"><a href="${escapeHtml(url)}" style="background:#0f4c75;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block">${escapeHtml(label)}</a></p>`;

/** Welcome email for a login created with a temporary password. */
export function staffWelcomeEmail(i: { fullName: string; email: string; password: string; role: string; facilityName: string; signInUrl: string }): EmailContent {
  const row = (label: string, value: string) =>
    `<tr><td style="width:38%;padding:6px 12px 6px 0;font-size:13px;color:#64748b;vertical-align:top">${escapeHtml(label)}</td><td style="padding:6px 0;font-family:Consolas,monospace;font-size:14px;word-break:break-all;vertical-align:top">${escapeHtml(value)}</td></tr>`;
  const body = `<p style="margin:0 0 12px">Hello ${escapeHtml(i.fullName.trim())},</p>
<p style="margin:0 0 12px">Your Litu Vault account for ${escapeHtml(i.facilityName)} is ready (${escapeHtml(roleLabel(i.role))}).</p>
<table role="presentation" style="width:100%;border-collapse:collapse;table-layout:fixed">${row("Email", i.email)}${row("Temporary password", i.password)}</table>
${button(i.signInUrl, "Sign in")}
<p style="margin:0;font-size:13px;color:#64748b">You will be asked to choose your own password the first time you sign in. Do not share it with anyone.</p>`;
  return { subject: `Your Litu Vault account for ${i.facilityName}`, html: layout("Your account is ready", body), text: onboardingMessage(i) };
}

/** Patient portal activation link. */
export function portalActivationEmail(i: { name: string; activationUrl: string; validHours: number }): EmailContent {
  const body = `<p style="margin:0 0 12px">Hello ${escapeHtml(i.name.trim())},</p>
<p style="margin:0 0 12px">Your care team has invited you to the Litu Vault patient portal, where you can see your visits, results and bills.</p>
${button(i.activationUrl, "Activate my account")}
<p style="margin:0;font-size:13px;color:#64748b">This link works once and expires in ${i.validHours} hours.</p>`;
  const text = [`Hello ${i.name.trim()},`, "", "Your care team has invited you to the Litu Vault patient portal.", "", `Activate your account: ${i.activationUrl}`, "", `This link works once and expires in ${i.validHours} hours.`].join("\n");
  return { subject: "Activate your Litu Vault patient account", html: layout("Activate your patient account", body), text };
}
