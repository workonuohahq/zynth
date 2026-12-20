import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const CLIENT_ID_KEY = "zynth.native.client-id";
const DEVICE_TOKEN_KEY = "zynth.native.device-token";
const DEVICE_ID_KEY = "zynth.native.security-device-id";

export async function getNativeClientId(): Promise<string> {
  let id = await SecureStore.getItemAsync(CLIENT_ID_KEY);
  if (!id) {
    id = Crypto.randomUUID();
    await SecureStore.setItemAsync(CLIENT_ID_KEY, id);
  }
  return id;
}

export function getNativePlatform(): "ios" | "android" {
  return Platform.OS === "ios" ? "ios" : "android";
}

export const getNativeDeviceToken = () => SecureStore.getItemAsync(DEVICE_TOKEN_KEY);
export const setNativeDeviceToken = (token: string) => SecureStore.setItemAsync(DEVICE_TOKEN_KEY, token);
export const clearNativeDeviceToken = () => SecureStore.deleteItemAsync(DEVICE_TOKEN_KEY);
export const getNativeSecurityDeviceId = () => SecureStore.getItemAsync(DEVICE_ID_KEY);
export const setNativeSecurityDeviceId = (id: string) => SecureStore.setItemAsync(DEVICE_ID_KEY, id);
export const clearNativeSecurityDeviceId = () => SecureStore.deleteItemAsync(DEVICE_ID_KEY);
