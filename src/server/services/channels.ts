/**
 * External notification channels. Integrations are optional and only active when configured
 * through environment variables. Nothing is assumed to be configured.
 *   SMTP_URL               e.g. smtps://user:pass@smtp.example.com:465   (email)
 *   SMS_PROVIDER_URL       HTTPS endpoint of an approved SMS gateway       (sms)
 *   WHATSAPP_PROVIDER_URL  HTTPS endpoint of an approved WhatsApp BSP      (whatsapp)
 */
export function channelStatus() {
  return { email: !!process.env.SMTP_URL, sms: !!process.env.SMS_PROVIDER_URL, whatsapp: !!process.env.WHATSAPP_PROVIDER_URL };
}

export async function sendEmail(to: string, subject: string, body: string): Promise<boolean> {
  if (!process.env.SMTP_URL) return false;
  // Integration point: install an SMTP client (e.g. nodemailer) and send here. Until then we report
  // "not sent" so callers fall back to in-app notifications — we never claim delivery that did not happen.
  console.warn(`[channels] SMTP_URL is set but no SMTP client is installed; email not sent (subject=${subject}, ${body.length}B, to=${to.replace(/(.).+@/, "$1***@")})`);
  return false;
}

export async function sendSms(to: string, text: string): Promise<boolean> {
  const url = process.env.SMS_PROVIDER_URL;
  if (!url) return false;
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.SMS_PROVIDER_TOKEN ?? ""}` }, body: JSON.stringify({ to, text }) });
  return res.ok;
}

export async function sendWhatsApp(to: string, text: string): Promise<boolean> {
  const url = process.env.WHATSAPP_PROVIDER_URL;
  if (!url) return false;
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.WHATSAPP_PROVIDER_TOKEN ?? ""}` }, body: JSON.stringify({ to, text }) });
  return res.ok;
}
