import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Constants from "expo-constants";

const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN || Constants.expoConfig?.extra?.apiOrigin || "https://zynth.devs.surf";
const INSTALL_URL = "https://zynth.devs.surf/install?update=1";

type ReleaseStatus = {
  available?: boolean;
  release?: { version?: string; versionCode?: number; buildNumber?: number } | null;
};

export function NativeReleaseGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"checking" | "ready" | "update">("checking");
  const [latestVersion, setLatestVersion] = useState("");
  const [message, setMessage] = useState("");
  const checking = useRef(false);
  const installedBuild = Number(Constants.expoConfig?.extra?.androidBuildNumber || (Constants.expoConfig?.android as { versionCode?: number } | undefined)?.versionCode || 1);

  const checkRelease = useCallback(async () => {
    if (Platform.OS !== "android" || checking.current) {
      if (Platform.OS !== "android") setState("ready");
      return;
    }
    checking.current = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(new URL("/api/pwa/android", API_ORIGIN), {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Release check unavailable");
      const payload = await response.json() as ReleaseStatus;
      const latestBuild = Number(payload.release?.versionCode || payload.release?.buildNumber || 0);
      if (payload.available && latestBuild > installedBuild) {
        setLatestVersion(String(payload.release?.version || "latest"));
        setMessage("");
        setState("update");
      } else {
        setState("ready");
        setMessage("");
      }
    } catch {
      // A temporary network outage must not lock a valid installed app.
      setState(current => current === "update" ? "update" : "ready");
    } finally {
      clearTimeout(timeout);
      checking.current = false;
    }
  }, [installedBuild]);

  async function openInstallPage() {
    try {
      await Linking.openURL(INSTALL_URL);
      setMessage("");
    } catch {
      setMessage("Unable to open the ZYNTH install page. Open your browser and visit zynth.devs.surf/install.");
    }
  }

  useEffect(() => {
    void checkRelease();
    const subscription = AppState.addEventListener("change", next => {
      if (next === "active") void checkRelease();
    });
    return () => subscription.remove();
  }, [checkRelease]);

  if (state === "checking") {
    return <View style={styles.page}><ActivityIndicator color="#c9a86a"/><Text style={styles.copy}>Checking your ZYNTH app version…</Text></View>;
  }
  if (state === "update") {
    return (
      <View style={styles.page}>
        <View style={styles.mark}><Text style={styles.markText}>Z</Text></View>
        <Text style={styles.brand}>ZYNTH</Text>
        <Text style={styles.title}>A new version is required</Text>
        <Text style={styles.copy}>Your installed version is no longer supported. Update to ZYNTH {latestVersion} to continue using your secure workspace.</Text>
        <Pressable style={styles.button} onPress={() => void openInstallPage()}>
          <Text style={styles.buttonText}>Download latest ZYNTH</Text>
        </Pressable>
        {message ? <Text style={styles.error}>{message}</Text> : null}
        <Pressable style={styles.secondary} onPress={() => void checkRelease()}>
          <Text style={styles.secondaryText}>Check again</Text>
        </Pressable>
        <Text style={styles.footnote}>After installing the update, reopen ZYNTH. Your account and app data remain unchanged.</Text>
      </View>
    );
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#080a0c", alignItems: "center", justifyContent: "center", padding: 28 },
  mark: { width: 58, height: 58, borderRadius: 18, backgroundColor: "#c9a86a", alignItems: "center", justifyContent: "center", marginBottom: 15 },
  markText: { color: "#101010", fontSize: 31, fontWeight: "900" },
  brand: { color: "#e8dfcc", fontSize: 12, fontWeight: "800", letterSpacing: 4, marginBottom: 30 },
  title: { color: "#f7f4ed", fontSize: 23, fontWeight: "800", textAlign: "center" },
  copy: { color: "#a4a4a4", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 12, maxWidth: 380 },
  button: { width: "100%", maxWidth: 360, minHeight: 52, borderRadius: 13, backgroundColor: "#c9a86a", alignItems: "center", justifyContent: "center", marginTop: 28 },
  buttonText: { color: "#14110b", fontSize: 14, fontWeight: "900" },
  secondary: { padding: 14, marginTop: 7 },
  secondaryText: { color: "#d7b979", fontSize: 13, fontWeight: "700" },
  error: { color: "#e6a2a2", fontSize: 11, lineHeight: 16, textAlign: "center", marginTop: 10 },
  footnote: { color: "#777d81", fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 22, maxWidth: 350 },
});
