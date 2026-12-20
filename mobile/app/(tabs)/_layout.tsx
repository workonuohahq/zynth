import { Tabs } from "expo-router";
import { StyleSheet, Text } from "react-native";

export default function TabLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarStyle: styles.bar,
      tabBarActiveTintColor: "#d7b979",
      tabBarInactiveTintColor: "#7f8587",
      tabBarLabelStyle: { fontSize: 10, fontWeight: "700", marginBottom: 5 },
      tabBarIcon: ({ focused }) => <Text style={{ color: focused ? "#d7b979" : "#7f8587", fontSize: 15 }}>◆</Text>
    }}>
      <Tabs.Screen name="index" options={{ title: "Overview" }} />
      <Tabs.Screen name="investments" options={{ title: "Investments" }} />
      <Tabs.Screen name="strategies" options={{ title: "Strategies" }} />
      <Tabs.Screen name="account" options={{ title: "Account" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { height: 70, paddingTop: 8, paddingBottom: 7, backgroundColor: "#111517", borderTopColor: "#303638" }
});
