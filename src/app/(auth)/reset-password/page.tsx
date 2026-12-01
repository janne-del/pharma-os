import { cookies } from "next/headers";
import { ResetForm } from "./form";
export default async function Page() {
  const locale = (await cookies()).get("locale")?.value === "en" ? "en" : "ar";
  return <ResetForm locale={locale} />;
}
