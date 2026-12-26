import type { Metadata } from "next";
import LoginForm from "@/components/login-form";

export const metadata: Metadata = {
  title: "Sign in or create an account",
  description: "Access your secure ZYNTH account.",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function LoginPage({ searchParams }: { searchParams?: { mode?: string; ref?: string; zpa?: string; reason?: string } }) {
  const initialMode = searchParams?.mode === "signup" ? "signup" : "login";
  return <LoginForm initialMode={initialMode} referralCode={searchParams?.ref || ""} zpaCode={searchParams?.zpa || ""} sessionReplaced={searchParams?.reason === "session_replaced"} />;
}
