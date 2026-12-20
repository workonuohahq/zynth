import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "@/lib/supabase";
import { storePendingAttribution, applyPendingAttribution } from "@/lib/attribution";

export default function ZpaReferralRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    async function capture() {
      const normalized = String(code || "").trim().toUpperCase();
      if (!/^ZPA-[A-Z0-9]{10}$/.test(normalized)) {
        router.replace("/login");
        return;
      }
      await storePendingAttribution({ zpaCode: normalized });
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        try { await applyPendingAttribution(session.access_token, { zpaCode: normalized }); } catch {}
        if (active) router.replace("/(tabs)");
      } else if (active) {
        router.replace("/login");
      }
    }
    void capture();
    return () => { active = false; };
  }, [code, router]);

  return <View style={styles.page}><ActivityIndicator color="#c9a86a"/><Text style={styles.text}>Securing your ZYNTH referral…</Text></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b0d0f", alignItems: "center", justifyContent: "center", gap: 14 },
  text: { color: "#a5a5a5", fontSize: 12 }
});
