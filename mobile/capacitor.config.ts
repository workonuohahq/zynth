import type { CapacitorConfig } from "@capacitor/cli";

const appOrigin = process.env.ZYNTH_APP_ORIGIN ?? "https://zynth.devs.surf";
const parsedOrigin = new URL(appOrigin);

if (parsedOrigin.protocol !== "https:" || parsedOrigin.hostname !== "zynth.devs.surf" || parsedOrigin.port) {
  throw new Error("ZYNTH native builds may only load the verified production origin https://zynth.devs.surf.");
}

const config: CapacitorConfig = {
  appId: "surf.devs.zynth",
  appName: "ZYNTH",
  webDir: "www",
  server: {
    url: parsedOrigin.origin,
    cleartext: false,
    allowNavigation: ["zynth.devs.surf"]
  },
  android: {
    allowMixedContent: false
  },
  ios: {
    contentInset: "automatic"
  }
};

export default config;
