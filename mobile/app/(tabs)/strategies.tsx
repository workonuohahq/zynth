import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { zynthApi } from "@/lib/api";

const money = (value: unknown) => "₦" + Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function StrategiesScreen() {
  const [strategies, setStrategies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    setError("");
    try {
      const data = await zynthApi<{ strategies?: any[] }>("/api/strategies");
      setStrategies(data.strategies || []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load strategies.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor="#c9a86a"/>}>
      <Text style={styles.eyebrow}>ZYNTH / MARKETS</Text>
      <Text style={styles.title}>Strategies</Text>
      <Text style={styles.subtitle}>Available strategies and their current published terms.</Text>
      {loading ? <ActivityIndicator color="#c9a86a" style={{ marginTop: 28 }} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && !strategies.length ? <Text style={styles.empty}>No strategies are currently available.</Text> : null}
      {strategies.map(item => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.name}>{item.name || "ZYNTH strategy"}</Text>
          <Text style={styles.description}>{item.description || "Strategy details are available in your ZYNTH workspace."}</Text>
          <View style={styles.metrics}>
            <Metric label="Current NAV" value={Number(item.nav || 0).toFixed(4)} />
            <Metric label="Minimum" value={money(item.minimum_investment)} />
          </View>
          <Text style={styles.meta}>Maximum investment: {money(item.maximum_investment)}</Text>
          <Text style={styles.disclaimer}>Strategy performance is variable. Review the published terms before investing.</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View><Text style={styles.meta}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b0d0f" },
  content: { padding: 20, paddingTop: 26, paddingBottom: 40 },
  eyebrow: { color: "#c9a86a", fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  title: { color: "#f6f2e9", fontSize: 26, fontWeight: "800", marginTop: 9 },
  subtitle: { color: "#8e9698", fontSize: 12, marginTop: 6, marginBottom: 20 },
  card: { padding: 17, borderRadius: 14, backgroundColor: "#131719", borderWidth: 1, borderColor: "#2a3234", marginBottom: 11 },
  name: { color: "#ece8df", fontSize: 16, fontWeight: "800" },
  description: { color: "#9ba3a4", fontSize: 12, lineHeight: 18, marginTop: 8 },
  metrics: { flexDirection: "row", gap: 35, marginTop: 17 },
  meta: { color: "#818a8c", fontSize: 10, marginTop: 10 },
  value: { color: "#e7d5ad", fontSize: 14, fontWeight: "800", marginTop: 5 },
  disclaimer: { color: "#777f80", fontSize: 10, lineHeight: 15, marginTop: 12 },
  empty: { color: "#818a8c", fontSize: 12, paddingVertical: 10 },
  error: { color: "#f0b6b6", fontSize: 12, marginTop: 16 }
});
