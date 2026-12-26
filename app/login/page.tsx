import LoginForm from "@/components/login-form";

export default function LoginPage({ searchParams }: { searchParams?: { mode?: string; ref?: string; zpa?: string; reason?: string } }) {
  const initialMode = searchParams?.mode === "signup" ? "signup" : "login";
  return <LoginForm initialMode={initialMode} referralCode={searchParams?.ref || ""} zpaCode={searchParams?.zpa || ""} sessionReplaced={searchParams?.reason === "session_replaced"} />;
}
