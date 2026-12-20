import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { ensureNativeDevice } from "@/lib/api";
import { getNativeClientId } from "@/lib/native-device";
import { applyPendingAttribution, getPendingAttribution, storePendingAttribution } from "@/lib/attribution";
import { loadHumanCheck, verifyHumanCheck, type HumanCheckChallenge } from "@/lib/human-check";

const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN || "https://zynth.devs.surf";

export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ ref?: string; zpa?: string }>();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [referralCode, setReferralCode] = useState("");
  const [zpaCode, setZpaCode] = useState("");
  const [challenge, setChallenge] = useState<HumanCheckChallenge | null>(null);
  const [answer, setAnswer] = useState("");
  const [loadingChallenge, setLoadingChallenge] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refreshChallenge() {
    setLoadingChallenge(true);
    setAnswer("");
    try {
      setChallenge(await loadHumanCheck("visual"));
    } catch (reason) {
      setChallenge(null);
      setError(reason instanceof Error ? reason.message : "Human verification is unavailable.");
    } finally {
      setLoadingChallenge(false);
    }
  }

  useEffect(() => {
    void storePendingAttribution({ zpaCode: params.zpa, referralCode: params.ref });
    void refreshChallenge();
  }, [params.ref, params.zpa]);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const pending = await getPendingAttribution();
      const finalZpaCode = zpaCode.trim() || pending.zpaCode;
      const finalReferralCode = finalZpaCode ? "" : referralCode.trim() || pending.referralCode;
      if (finalZpaCode || finalReferralCode) await storePendingAttribution({ zpaCode: finalZpaCode, referralCode: finalReferralCode });

      if (mode === "login") {
        await verifyHumanCheck(challenge?.id || "", answer);
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
      } else {
        const clientId = await getNativeClientId();
        const response = await fetch(new URL("/api/register", API_ORIGIN), {
          method: "POST",
          credentials: "omit",
          cache: "no-store",
          headers: { "content-type": "application/json", "x-zynth-client-id": clientId },
          body: JSON.stringify({
            email: email.trim(),
            password,
            fullName: fullName.trim(),
            referralCode: finalReferralCode,
            zpaCode: finalZpaCode,
            challengeId: challenge?.id || "",
            answer
          })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(String(data.error || "We could not create your account."));
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw new Error("Your account has been created. Sign in with your email and password to continue.");
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session && (finalReferralCode || finalZpaCode)) {
        try {
          await applyPendingAttribution(sessionData.session.access_token, {
            zpaCode: finalZpaCode,
            referralCode: finalReferralCode
          });
        } catch {
          // Keep the pending code in secure storage; the app retries on next launch.
        }
      }
      await ensureNativeDevice();
      router.replace("/(tabs)");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in to ZYNTH.");
      void refreshChallenge();
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}>
          <View style={styles.mark}><Text style={styles.markText}>Z</Text></View>
          <Text style={styles.brand}>ZYNTH</Text>
        </View>
        <Text style={styles.eyebrow}>{mode === "login" ? "SECURE NATIVE ACCESS" : "CREATE YOUR ACCOUNT"}</Text>
        <Text style={styles.title}>{mode === "login" ? "Welcome back." : "Start with ZYNTH."}</Text>
        <Text style={styles.subtitle}>{mode === "login" ? "Sign in to your secure ZYNTH workspace." : "One account. Clear visibility. Capital managed with structure."}</Text>

        <View style={styles.form}>
          {mode === "register" ? <Field label="Full name" value={fullName} onChangeText={setFullName} placeholder="Your full name" autoCapitalize="words" /> : null}
          <Field label="Email address" value={email} onChangeText={setEmail} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" />
          <View style={styles.field}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter your password"
                placeholderTextColor="#777"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry={!showPassword}
                style={[styles.input, styles.passwordInput]}
              />
              <Pressable
                style={styles.passwordToggle}
                onPress={() => setShowPassword(visible => !visible)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                accessibilityState={{ selected: showPassword }}
              >
                <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color="#c9a86a" />
              </Pressable>
            </View>
          </View>
          {mode === "register" ? (
            <>
              <Field label="Referral code (optional)" value={referralCode} onChangeText={setReferralCode} placeholder="Referral code" autoCapitalize="characters" />
              <Field label="ZPA code (optional)" value={zpaCode} onChangeText={setZpaCode} placeholder="ZPA code" autoCapitalize="characters" />
            </>
          ) : null}
        </View>

        <View style={styles.challenge}>
          <View style={styles.challengeHeader}>
            <Text style={styles.challengeTitle}>ZYNTH Human Check</Text>
            <Pressable onPress={() => void refreshChallenge()}><Text style={styles.refresh}>Refresh</Text></Pressable>
          </View>
          {loadingChallenge ? <ActivityIndicator color="#c9a86a" /> : challenge ? (
            <>
              <Text style={styles.challengePrompt}>{challenge.prompt}</Text>
              <View style={styles.sequence}>
                {challenge.sequence.map((item, index) => <View key={index} style={styles.symbol}><Text style={styles.glyph}>{item.glyph}</Text><Text style={styles.symbolLabel}>{item.label}</Text></View>)}
                {challenge.type === "pattern" ? <View style={styles.symbol}><Text style={styles.glyph}>?</Text></View> : null}
              </View>
              <View style={styles.options}>
                {challenge.options.map(option => (
                  <Pressable key={option.id} onPress={() => setAnswer(option.id)} style={[styles.option, answer === option.id && styles.optionSelected]}>
                    <Text style={styles.optionGlyph}>{option.glyph}</Text>
                    <Text style={styles.optionLabel}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : <Text style={styles.challengeError}>Human verification could not be loaded. Refresh to try again.</Text>}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={[styles.primary, (busy || loadingChallenge || !email.trim() || !password || (challenge?.id && !answer)) && styles.disabled]} onPress={() => void submit()} disabled={busy || loadingChallenge || !email.trim() || !password || Boolean(challenge?.id && !answer)}>
          {busy ? <ActivityIndicator color="#15110a" /> : <Text style={styles.primaryText}>{mode === "login" ? "Sign in securely" : "Create account"}</Text>}
        </Pressable>
        <Pressable style={styles.switch} onPress={() => { setMode(mode === "login" ? "register" : "login"); setError(""); setAnswer(""); void refreshChallenge(); }}>
          <Text style={styles.switchText}>{mode === "login" ? "New to ZYNTH? Create an account" : "Already registered? Sign in"}</Text>
        </Pressable>
        {mode === "register" ? <Text style={styles.signupNote}>By creating an account, you agree to use ZYNTH responsibly and keep your sign-in details secure.</Text> : null}
        <Text style={styles.foot}>Protected by ZYNTH authentication and device verification.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, ...props }: any) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput {...props} style={styles.input} placeholderTextColor="#777" autoCorrect={false} /></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b0d0f" },
  scroll: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingTop: 40, paddingBottom: 44 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 38 },
  mark: { width: 42, height: 42, borderRadius: 13, backgroundColor: "#c9a86a", alignItems: "center", justifyContent: "center" },
  markText: { color: "#0b0d0f", fontSize: 25, fontWeight: "900" },
  brand: { color: "#f5f1e8", fontSize: 17, fontWeight: "900", letterSpacing: 5 },
  eyebrow: { color: "#c9a86a", fontSize: 10, fontWeight: "800", letterSpacing: 2.2 },
  title: { color: "#f6f2e9", fontSize: 34, fontWeight: "800", letterSpacing: -1.1, marginTop: 10 },
  subtitle: { color: "#a4a4a4", fontSize: 14, lineHeight: 21, marginTop: 9, marginBottom: 24 },
  form: { gap: 14 },
  field: { gap: 7 },
  label: { color: "#b9b9b9", fontSize: 12, fontWeight: "700" },
  input: { minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: "#34383a", backgroundColor: "#121619", color: "#f5f1e8", paddingHorizontal: 15, fontSize: 14 },
  passwordWrap: { position: "relative", justifyContent: "center" },
  passwordInput: { paddingRight: 54 },
  passwordToggle: { position: "absolute", right: 6, top: 5, width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  challenge: { marginTop: 20, padding: 15, borderRadius: 14, borderWidth: 1, borderColor: "#383126", backgroundColor: "#111416" },
  challengeHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  challengeTitle: { color: "#e8dfcc", fontSize: 12, fontWeight: "800" },
  refresh: { color: "#d7b979", fontSize: 12, fontWeight: "700" },
  challengePrompt: { color: "#d4d0c7", fontSize: 12, marginTop: 14, lineHeight: 18 },
  sequence: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginVertical: 12 },
  symbol: { minWidth: 42, minHeight: 48, borderRadius: 9, backgroundColor: "#1c2021", alignItems: "center", justifyContent: "center", padding: 5 },
  glyph: { color: "#e8d3a2", fontSize: 22 },
  symbolLabel: { color: "#aaa", fontSize: 8, marginTop: 2 },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { flex: 1, minWidth: "28%", minHeight: 62, borderRadius: 10, borderWidth: 1, borderColor: "#33383a", backgroundColor: "#171b1d", alignItems: "center", justifyContent: "center", padding: 6 },
  optionSelected: { borderColor: "#c9a86a", backgroundColor: "#2a2419" },
  optionGlyph: { color: "#f0e3c5", fontSize: 20 },
  optionLabel: { color: "#a8a8a8", fontSize: 9, marginTop: 2 },
  challengeError: { color: "#e0a6a6", fontSize: 11, marginTop: 12 },
  error: { color: "#f2aaaa", fontSize: 12, lineHeight: 18, marginTop: 16 },
  primary: { minHeight: 54, borderRadius: 13, backgroundColor: "#c9a86a", alignItems: "center", justifyContent: "center", marginTop: 20 },
  primaryText: { color: "#171108", fontSize: 14, fontWeight: "900" },
  disabled: { opacity: 0.45 },
  switch: { alignItems: "center", padding: 16, marginTop: 8 },
  switchText: { color: "#d7b979", fontSize: 12, fontWeight: "700" },
  signupNote: { color: "#8e9698", fontSize: 10, lineHeight: 15, textAlign: "center", marginTop: 12 },
  foot: { color: "#777", fontSize: 10, textAlign: "center", marginTop: 18 }
});
