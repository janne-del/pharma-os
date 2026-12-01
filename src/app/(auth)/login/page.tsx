import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth";
import { LoginForm } from "./form";

export const dynamic = "force-dynamic";
export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const locale = (await cookies()).get("locale")?.value === "en" ? "en" : "ar";
  return <LoginForm locale={locale} />;
}
