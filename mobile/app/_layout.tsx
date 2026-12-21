import "react-native-gesture-handler";
import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { NativeLockGate } from "@/components/native-lock-gate";
import { NativeReleaseGate } from "@/components/native-release-gate";

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#0b0d0f" }}>
      <StatusBar style="light" />
      <NativeReleaseGate>
        <NativeLockGate>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#0b0d0f" } }} />
        </NativeLockGate>
      </NativeReleaseGate>
    </GestureHandlerRootView>
  );
}
