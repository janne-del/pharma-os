import { cookies } from "next/headers";
import { ForgotForm } from "./form";
export default async function Page() {
  const locale = (await cookies()).get("locale")?.value === "en" ? "en" : "ar";
  return <ForgotForm locale={locale} />;
}
