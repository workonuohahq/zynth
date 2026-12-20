import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { useRouter } from "expo-router";
import { supabase } from "@/lib/supabase";
import { deactivateNativeDevice } from "@/lib/api";

const LOCK_KEY = "zynth.native.biometric-lock.enabled";

export function NativeLockGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const appState = useRef(AppState.currentState);
  const checking = useRef(false);

  async function authenticate() {
    if (checking.current) return;
    checking.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setLocked(false);
        setReady(true);
        return;
      }
      const enabled = await SecureStore.getItemAsync(LOCK_KEY);
      if (enabled !== "true") {
        setLocked(false);
        setReady(true);
        return;
      }
      const enrolledLevel = await LocalAuthentication.getEnrolledLevelAsync();
      if (enrolledLevel === LocalAuthentication.SecurityLevel.NONE) {
        setLocked(true);
        setReady(true);
        setMessage("Set up Face ID, fingerprint or a device PIN/pattern to unlock ZYNTH. You can still sign out and use your password.");
        return;
      }
      setLocked(true);
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "Unlock your ZYNTH account",
        cancelLabel: "Cancel",
        disableDeviceFallback: false
      });
      if (result.success) {
        setLocked(false);
        setMessage("");
      } else {
        setMessage("Authenticate with your device to continue.");
      }
    } catch {
      setLocked(true);
      setReady(true);
      setMessage("Device authentication could not be completed. Try again or sign out.");
    } finally {
      setBusy(false);
      checking.current = false;
    }
  }

  useEffect(() => {
    void authenticate();
    const subscription = AppState.addEventListener("change", nextState => {
      const previous = appState.current;
      appState.current = nextState;
      if (checking.current) return;
      if (previous === "active" && (nextState === "inactive" || nextState === "background")) {
        void SecureStore.getItemAsync(LOCK_KEY).then(enabled => {
          if (enabled === "true") setLocked(true);
        });
      } else if ((previous === "inactive" || previous === "background") && nextState === "active") {
        void authenticate();
      }
    });
    return () => subscription.remove();
  }, []);

  async function signOut() {
    setBusy(true);
    try {
      await deactivateNativeDevice();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Unable to revoke this device. Check your connection and try again.");
      setBusy(false);
      return;
    }
    await supabase.auth.signOut();
    await SecureStore.deleteItemAsync(LOCK_KEY);
    setLocked(false);
    router.replace("/login");
    setBusy(false);
  }

  if (!ready) return <View style={styles.checking}><ActivityIndicator color="#c9a86a" /><Text style={styles.copy}>Checking device security…</Text></View>;
  if (!locked) return <>{children}</>;
  return (
    <View style={styles.overlay}>
      <View style={styles.card}>
        <View style={styles.mark}><Text style={styles.markText}>Z</Text></View>
        <Text style={styles.brand}>ZYNTH</Text>
        <Text style={styles.title}>Your workspace is locked</Text>
        <Text style={styles.copy}>Use Face ID, fingerprint or your device PIN/pattern to securely continue.</Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Pressable style={styles.button} onPress={() => void authenticate()} disabled={busy}>
          <Text style={styles.buttonText}>{busy ? "Checking…" : "Unlock ZYNTH"}</Text>
        </Pressable>
        <Pressable style={styles.signOut} onPress={() => void signOut()} disabled={busy}>
          <Text style={styles.signOutText}>Sign out instead</Text>
        </Pressable>
      </View>
    </View>
  );
}

export const NATIVE_BIOMETRIC_LOCK_KEY = LOCK_KEY;

const styles = StyleSheet.create({
  checking: { flex: 1, backgroundColor: "#080a0c", alignItems: "center", justifyContent: "center", gap: 14 },
  overlay: { flex: 1, backgroundColor: "#080a0c", alignItems: "center", justifyContent: "center", padding: 24 },
  card: { width: "100%", maxWidth: 420, borderRadius: 24, padding: 28, backgroundColor: "#121518", borderWidth: 1, borderColor: "#393126", alignItems: "center" },
  mark: { width: 56, height: 56, borderRadius: 17, backgroundColor: "#c9a86a", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  markText: { color: "#101010", fontSize: 30, fontWeight: "900" },
  brand: { color: "#e8dfcc", fontSize: 12, fontWeight: "800", letterSpacing: 4, marginBottom: 30 },
  title: { color: "#f7f4ed", fontSize: 23, fontWeight: "800", textAlign: "center" },
  copy: { color: "#9b9b9b", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 10 },
  message: { color: "#d7b979", fontSize: 12, textAlign: "center", marginTop: 16, lineHeight: 18 },
  button: { width: "100%", minHeight: 52, borderRadius: 13, backgroundColor: "#c9a86a", alignItems: "center", justifyContent: "center", marginTop: 26 },
  buttonText: { color: "#14110b", fontSize: 14, fontWeight: "900" },
  signOut: { padding: 14, marginTop: 8 },
  signOutText: { color: "#a8a8a8", fontSize: 13, fontWeight: "600" }
});
