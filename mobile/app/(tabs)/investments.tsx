import { useCallback, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { zynthApi } from "@/lib/api";

const money = (value: unknown) => "₦" + Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function InvestmentsScreen() {
  const [items, setItems] = useState<any[]>([]);
  const [redemptions, setRedemptions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    setError("");
    try {
      const data = await zynthApi<{ investments?: any[]; redemptions?: any[] }>("/api/investments/mine");
      setItems(data.investments || []);
      setRedemptions(data.redemptions || []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load investments.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor="#c9a86a"/>}>
      <Text style={styles.eyebrow}>ZYNTH / PORTFOLIO</Text>
      <Text style={styles.title}>Investments</Text>
      <Text style={styles.subtitle}>Your active and historical strategy positions.</Text>
      {loading ? <ActivityIndicator color="#c9a86a" style={{ marginTop: 28 }} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && !items.length ? <Text style={styles.empty}>No investments found for this account.</Text> : null}
      {items.map(item => (
        <View key={item.id} style={styles.card}>
          <View style={styles.row}><Text style={styles.name}>{item.zynth_strategies?.name || "ZYNTH strategy"}</Text><Text style={styles.status}>{String(item.status || "").replaceAll("_", " ")}</Text></View>
          <View style={styles.values}>
            <Value label="Principal" value={money(item.principal)} />
            <Value label="Current value" value={money(item.current_value)} />
          </View>
          <Text style={styles.meta}>Units {Number(item.units || 0).toLocaleString("en-NG")} · NAV {Number(item.zynth_strategies?.nav || 0).toFixed(4)}</Text>
        </View>
      ))}
      <Text style={styles.section}>Redemption requests</Text>
      {!redemptions.length ? <Text style={styles.empty}>No redemption requests.</Text> : null}
      {redemptions.map(item => (
        <View key={item.id} style={styles.card}>
          <View style={styles.row}><Text style={styles.name}>{item.zynth_strategies?.name || "Redemption"}</Text><Text style={styles.status}>{String(item.status || "").replaceAll("_", " ")}</Text></View>
          <View style={styles.values}><Value label="Gross" value={money(item.gross_amount)} /><Value label="Net" value={money(item.net_amount)} /></View>
        </View>
      ))}
    </ScrollView>
  );
}

function Value({ label, value }: { label: string; value: string }) {
  return <View><Text style={styles.meta}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b0d0f" },
  content: { padding: 20, paddingTop: 26, paddingBottom: 40 },
  eyebrow: { color: "#c9a86a", fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  title: { color: "#f6f2e9", fontSize: 26, fontWeight: "800", marginTop: 9 },
  subtitle: { color: "#8e9698", fontSize: 12, marginTop: 6, marginBottom: 20 },
  card: { padding: 15, borderRadius: 14, backgroundColor: "#131719", borderWidth: 1, borderColor: "#2a3234", marginBottom: 10 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  name: { color: "#ece8df", fontSize: 13, fontWeight: "800" },
  status: { color: "#d7b979", fontSize: 10, textTransform: "uppercase" },
  values: { flexDirection: "row", gap: 30, marginTop: 17 },
  meta: { color: "#818a8c", fontSize: 10, marginTop: 10 },
  value: { color: "#e7d5ad", fontSize: 14, fontWeight: "800", marginTop: 5 },
  section: { color: "#f1ede4", fontSize: 16, fontWeight: "800", marginTop: 22, marginBottom: 12 },
  empty: { color: "#818a8c", fontSize: 12, paddingVertical: 10 },
  error: { color: "#f0b6b6", fontSize: 12, marginTop: 16 }
});
