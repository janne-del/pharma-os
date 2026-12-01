// Hosts such as Vercel reserve the TZ variable; set the business time zone at startup instead.
export function register() {
  process.env.TZ = process.env.APP_TZ || process.env.TZ || "Africa/Cairo";
}
