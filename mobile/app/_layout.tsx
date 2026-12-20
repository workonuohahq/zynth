import "react-native-gesture-handler";
import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { NativeLockGate } from "@/components/native-lock-gate";

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#0b0d0f" }}>
      <StatusBar style="light" />
      <NativeLockGate>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#0b0d0f" } }} />
      </NativeLockGate>
    </GestureHandlerRootView>
  );
}
