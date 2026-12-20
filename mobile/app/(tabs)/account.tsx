import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { zynthApi, deactivateNativeDevice } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { NATIVE_BIOMETRIC_LOCK_KEY } from "@/components/native-lock-gate";

export default function AccountScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [account, enrolledLevel, enabled] = await Promise.all([
        zynthApi<{ profile?: any }>("/api/account/profile"),
        LocalAuthentication.getEnrolledLevelAsync(),
        SecureStore.getItemAsync(NATIVE_BIOMETRIC_LOCK_KEY)
      ]);
      setProfile(account.profile || null);
      setBiometricAvailable(enrolledLevel !== LocalAuthentication.SecurityLevel.NONE);
      setBiometricEnabled(enabled === "true");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load account details.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function toggleBiometric(value: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (value) {
        if (!biometricAvailable) throw new Error("Set up Face ID, fingerprint or device authentication in your phone settings first.");
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: "Confirm ZYNTH device lock",
          cancelLabel: "Cancel",
          disableDeviceFallback: false
        });
        if (!result.success) throw new Error("Device authentication was not completed.");
        await SecureStore.setItemAsync(NATIVE_BIOMETRIC_LOCK_KEY, "true");
        setBiometricEnabled(true);
      } else {
        await SecureStore.deleteItemAsync(NATIVE_BIOMETRIC_LOCK_KEY);
        setBiometricEnabled(false);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update device lock.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await deactivateNativeDevice();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to revoke this device. Check your connection and try again.");
      setBusy(false);
      return;
    }
    await supabase.auth.signOut();
    await SecureStore.deleteItemAsync(NATIVE_BIOMETRIC_LOCK_KEY);
    setBusy(false);
    router.replace("/login");
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color="#c9a86a"/><Text style={styles.muted}>Loading account…</Text></View>;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>ZYNTH / ACCOUNT</Text>
      <Text style={styles.title}>Account & security</Text>
      <View style={styles.card}>
        <Text style={styles.label}>ACCOUNT HOLDER</Text>
        <Text style={styles.name}>{profile?.full_name || "ZYNTH member"}</Text>
        <Text style={styles.email}>{profile?.email || ""}</Text>
        <Text style={styles.meta}>Account created {profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : "—"}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.section}>Device security</Text>
        <View style={styles.setting}>
          <View style={{ flex: 1 }}>
            <Text style={styles.settingTitle}>Biometric / device unlock</Text>
            <Text style={styles.meta}>{biometricAvailable ? "Require Face ID, fingerprint or your device PIN/pattern when ZYNTH returns to the foreground." : "Set up Face ID, fingerprint or a secure device PIN/pattern to enable this feature."}</Text>
          </View>
          <Switch value={biometricEnabled} onValueChange={toggleBiometric} disabled={!biometricAvailable || busy} trackColor={{ false: "#394043", true: "#9a7b45" }} thumbColor={biometricEnabled ? "#f0d59b" : "#b7b7b7"}/>
        </View>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable style={[styles.signOut, busy && { opacity: 0.5 }]} onPress={() => void signOut()} disabled={busy}>
        <Text style={styles.signOutText}>{busy ? "Please wait…" : "Sign out securely"}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b0d0f" },
  content: { padding: 20, paddingTop: 26, paddingBottom: 40 },
  center: { flex: 1, backgroundColor: "#0b0d0f", alignItems: "center", justifyContent: "center", gap: 12 },
  eyebrow: { color: "#c9a86a", fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  title: { color: "#f6f2e9", fontSize: 26, fontWeight: "800", marginTop: 9, marginBottom: 20 },
  card: { padding: 17, borderRadius: 14, backgroundColor: "#131719", borderWidth: 1, borderColor: "#2a3234", marginBottom: 12 },
  label: { color: "#9ca2a2", fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  name: { color: "#f1ede4", fontSize: 18, fontWeight: "800", marginTop: 9 },
  email: { color: "#c9a86a", fontSize: 12, marginTop: 5 },
  meta: { color: "#818a8c", fontSize: 10, lineHeight: 16, marginTop: 7 },
  section: { color: "#f1ede4", fontSize: 15, fontWeight: "800", marginBottom: 15 },
  setting: { flexDirection: "row", alignItems: "center", gap: 12 },
  settingTitle: { color: "#e9e5dc", fontSize: 13, fontWeight: "700" },
  error: { color: "#f0b6b6", fontSize: 12, marginVertical: 12 },
  signOut: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: "#734141", alignItems: "center", justifyContent: "center", marginTop: 8 },
  signOutText: { color: "#e4a4a4", fontSize: 13, fontWeight: "800" },
  muted: { color: "#858e90", fontSize: 11 }
});
