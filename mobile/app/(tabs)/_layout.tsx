import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet } from "react-native";

export default function TabLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarStyle: styles.bar,
      tabBarActiveTintColor: "#d7b979",
      tabBarInactiveTintColor: "#7f8587",
      tabBarLabelStyle: { fontSize: 10, fontWeight: "700", marginBottom: 5 }
    }}>
      <Tabs.Screen name="index" options={{ title: "Overview", tabBarIcon: ({ focused, size }) => <Ionicons name="grid-outline" color={focused ? "#d7b979" : "#7f8587"} size={size} /> }} />
      <Tabs.Screen name="investments" options={{ title: "Investments", tabBarIcon: ({ focused, size }) => <Ionicons name="wallet-outline" color={focused ? "#d7b979" : "#7f8587"} size={size} /> }} />
      <Tabs.Screen name="strategies" options={{ title: "Strategies", tabBarIcon: ({ focused, size }) => <Ionicons name="analytics-outline" color={focused ? "#d7b979" : "#7f8587"} size={size} /> }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: ({ focused, size }) => <Ionicons name="person-circle-outline" color={focused ? "#d7b979" : "#7f8587"} size={size} /> }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { height: 70, paddingTop: 8, paddingBottom: 7, backgroundColor: "#111517", borderTopColor: "#303638" }
});
