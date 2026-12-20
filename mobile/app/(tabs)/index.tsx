import { useCallback, useState } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { zynthApi } from "@/lib/api";

type DashboardData = {
  profile?: { full_name?: string };
  roles?: string[];
  investments?: Array<{ id: string; principal?: number; current_value?: number; status?: string; zynth_strategies?: { name?: string } | null }>;
  transactions?: Array<{ id: string; type?: string; amount?: number; status?: string; created_at?: string }>;
  summary?: { cash?: number; invested?: number; profit?: number; realized_profit?: number; unrealized_profit?: number };
};

const money = (value: unknown) => "₦" + Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function OverviewScreen() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const result = await zynthApi<DashboardData>("/api/account/dashboard");
      setData(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load your account.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (loading && !data) return <View style={styles.center}><ActivityIndicator color="#c9a86a"/><Text style={styles.muted}>Loading your portfolio…</Text></View>;
  const summary = data?.summary || {};
  const total = Number(summary.cash || 0) + Number(summary.invested || 0);
  const roles = data?.roles || [];
  const specializedRole = roles.find(role => ["admin", "trader", "zpa", "lead_zpa"].includes(role));
  const workspacePath = specializedRole === "admin" ? "/admin" : specializedRole === "trader" ? "/trader" : specializedRole === "zpa" ? "/dashboard/zpa" : specializedRole === "lead_zpa" ? "/dashboard/lead-zpa" : "/dashboard";

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor="#c9a86a"/>}>
      <View style={styles.header}>
        <View><Text style={styles.eyebrow}>ZYNTH / PORTFOLIO</Text><Text style={styles.title}>Welcome back, {(data?.profile?.full_name || "there").split(" ")[0]}.</Text><Text style={styles.subtitle}>Your secure financial workspace.</Text></View>
        <Pressable style={styles.refresh} onPress={() => void load(true)}><Text style={styles.refreshText}>↻</Text></Pressable>
      </View>
      {error ? <View style={styles.errorCard}><Text style={styles.errorText}>{error}</Text><Pressable onPress={() => void load()}><Text style={styles.retry}>Try again</Text></Pressable></View> : null}
      <View style={styles.hero}>
        <Text style={styles.label}>TOTAL PORTFOLIO VALUE</Text>
        <Text style={styles.total}>{money(total)}</Text>
        <View style={styles.breakdown}>
          <View><Text style={styles.label}>AVAILABLE CASH</Text><Text style={styles.amount}>{money(summary.cash)}</Text></View>
          <View><Text style={styles.label}>INVESTED</Text><Text style={styles.amount}>{money(summary.invested)}</Text></View>
        </View>
      </View>
      <View style={styles.metrics}>
        <Metric label="Total P&L" value={money(summary.profit)} />
        <Metric label="Realised P&L" value={money(summary.realized_profit)} />
        <Metric label="Unrealised P&L" value={money(summary.unrealized_profit)} />
      </View>
      {specializedRole ? (
        <View style={styles.roleCard}>
          <Text style={styles.roleTitle}>{specializedRole.replace("_", " ").toUpperCase()} WORKSPACE</Text>
          <Text style={styles.roleCopy}>Your role has additional tools and permissions. Open the full workspace while the native role screens are being completed.</Text>
          <Pressable style={styles.secondary} onPress={() => void Linking.openURL(`https://zynth.devs.surf${workspacePath}`)}><Text style={styles.secondaryText}>Open full web workspace</Text></Pressable>
        </View>
      ) : null}
      <SectionHeader title="Active investments" action="View all" onPress={() => router.push("/(tabs)/investments")}/>
      {(data?.investments || []).length ? data!.investments!.slice(0, 4).map(item => (
        <View style={styles.listCard} key={item.id}>
          <View style={styles.listTop}><Text style={styles.itemTitle}>{item.zynth_strategies?.name || "ZYNTH strategy"}</Text><Text style={styles.status}>{item.status || "active"}</Text></View>
          <View style={styles.listBottom}><Text style={styles.muted}>Principal {money(item.principal)}</Text><Text style={styles.amount}>{money(item.current_value)}</Text></View>
        </View>
      )) : <Text style={styles.empty}>No active investments to display yet.</Text>}
      <SectionHeader title="Recent activity" />
      {(data?.transactions || []).length ? data!.transactions!.slice(0, 4).map(item => (
        <View style={styles.activity} key={item.id}>
          <View><Text style={styles.itemTitle}>{String(item.type || "Account activity").replaceAll("_", " ")}</Text><Text style={styles.muted}>{item.created_at ? new Date(item.created_at).toLocaleDateString() : ""}</Text></View>
          <Text style={styles.amount}>{money(item.amount)}</Text>
        </View>
      )) : <Text style={styles.empty}>Your recent account activity will appear here.</Text>}
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.label}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
}
function SectionHeader({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{title}</Text>{action ? <Pressable onPress={onPress}><Text style={styles.link}>{action}</Text></Pressable> : null}</View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b0d0f" },
  content: { padding: 20, paddingTop: 26, paddingBottom: 38 },
  center: { flex: 1, backgroundColor: "#0b0d0f", alignItems: "center", justifyContent: "center", gap: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 22 },
  eyebrow: { color: "#c9a86a", fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  title: { color: "#f6f2e9", fontSize: 25, fontWeight: "800", marginTop: 9 },
  subtitle: { color: "#8e9698", fontSize: 12, marginTop: 6 },
  refresh: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: "#343a3b", alignItems: "center", justifyContent: "center" },
  refreshText: { color: "#d7b979", fontSize: 23 },
  hero: { padding: 22, borderRadius: 19, backgroundColor: "#171c1d", borderWidth: 1, borderColor: "#3b3428" },
  label: { color: "#9ca2a2", fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  total: { color: "#f5f1e8", fontSize: 30, fontWeight: "900", marginTop: 10 },
  breakdown: { flexDirection: "row", gap: 30, marginTop: 24, paddingTop: 18, borderTopWidth: 1, borderTopColor: "#303738" },
  amount: { color: "#e9d7ad", fontSize: 14, fontWeight: "800", marginTop: 7 },
  metrics: { flexDirection: "row", gap: 8, marginTop: 12 },
  metric: { flex: 1, minHeight: 76, padding: 11, borderRadius: 12, backgroundColor: "#131719", borderWidth: 1, borderColor: "#272e30" },
  metricValue: { color: "#e8dfcc", fontSize: 11, fontWeight: "800", marginTop: 9 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 26, marginBottom: 12 },
  sectionTitle: { color: "#f1ede4", fontSize: 16, fontWeight: "800" },
  link: { color: "#d7b979", fontSize: 12, fontWeight: "700" },
  listCard: { padding: 15, borderRadius: 13, backgroundColor: "#131719", borderWidth: 1, borderColor: "#283032", marginBottom: 9 },
  listTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  itemTitle: { color: "#ece8df", fontSize: 13, fontWeight: "700", textTransform: "capitalize" },
  status: { color: "#a9c8a9", fontSize: 10, textTransform: "uppercase" },
  listBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 13 },
  muted: { color: "#858e90", fontSize: 11 },
  empty: { color: "#7f888a", fontSize: 12, paddingVertical: 10 },
  activity: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#22292b" },
  errorCard: { backgroundColor: "#2b1919", borderRadius: 12, padding: 14, marginBottom: 14 },
  errorText: { color: "#f0b6b6", fontSize: 12 },
  retry: { color: "#e7c47d", fontWeight: "800", fontSize: 12, marginTop: 9 },
  roleCard: { backgroundColor: "#171c1d", borderWidth: 1, borderColor: "#393126", borderRadius: 14, padding: 15, marginTop: 14 },
  roleTitle: { color: "#d7b979", fontSize: 11, fontWeight: "900", letterSpacing: 1.4 },
  roleCopy: { color: "#9ca2a2", fontSize: 12, lineHeight: 18, marginTop: 8 },
  secondary: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#4b4231", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, marginTop: 12 },
  secondaryText: { color: "#e4d1a7", fontSize: 11, fontWeight: "700" }
});
