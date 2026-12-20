import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "@/lib/supabase";
import { ensureNativeDevice } from "@/lib/api";
import { applyPendingAttribution } from "@/lib/attribution";

export default function IndexRoute() {
  const router = useRouter();
  const [message, setMessage] = useState("Preparing your secure workspace…");
  const [failed, setFailed] = useState(false);

  async function boot() {
    setFailed(false);
    setMessage("Checking your secure session…");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.replace("/login");
        return;
      }
      try { await applyPendingAttribution(session.access_token); } catch { /* Retain the pending code and retry on the next launch. */ }
      setMessage("Verifying this device…");
      await ensureNativeDevice();
      router.replace("/(tabs)");
    } catch {
      setFailed(true);
      setMessage("We couldn't verify this device. Please retry or sign in again.");
    }
  }

  useEffect(() => { void boot(); }, []);

  return (
    <View style={styles.page}>
      <View style={styles.mark}><Text style={styles.markText}>Z</Text></View>
      <Text style={styles.brand}>ZYNTH</Text>
      <ActivityIndicator color="#c9a86a" size="small" />
      <Text style={styles.message}>{message}</Text>
      {failed ? <Text onPress={() => void boot()} style={styles.retry}>Try again</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b0d0f", alignItems: "center", justifyContent: "center", padding: 28 },
  mark: { width: 62, height: 62, borderRadius: 19, backgroundColor: "#c9a86a", alignItems: "center", justifyContent: "center", marginBottom: 18 },
  markText: { color: "#0b0d0f", fontSize: 34, fontWeight: "900" },
  brand: { color: "#f5f1e8", fontSize: 16, fontWeight: "900", letterSpacing: 5, marginBottom: 32 },
  message: { color: "#a8a8a8", fontSize: 13, marginTop: 16, textAlign: "center" },
  retry: { color: "#d7b979", fontSize: 14, fontWeight: "700", marginTop: 22, padding: 10 }
});
