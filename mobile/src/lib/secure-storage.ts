import * as SecureStore from "expo-secure-store";

// SecureStore values are deliberately chunked below the historical ~2 KB
// per-item limit on iOS. Session JSON can be larger than a single key/value.
const CHUNK_LENGTH = 420;
const COUNT_SUFFIX = ".chunk-count";
const chunkKey = (key: string, index: number) => `${key}.chunk.${index}`;

async function removeSecureItem(key: string): Promise<void> {
  const countValue = await SecureStore.getItemAsync(key + COUNT_SUFFIX);
  const count = Number(countValue || 0);
  if (Number.isInteger(count) && count > 0 && count <= 64) {
    for (let index = 0; index < count; index += 1) {
      await SecureStore.deleteItemAsync(chunkKey(key, index));
    }
  } else {
    // Remove any partial chunks left by an interrupted write with no count marker.
    for (let index = 0; index < 64; index += 1) {
      await SecureStore.deleteItemAsync(chunkKey(key, index));
    }
  }
  await SecureStore.deleteItemAsync(key + COUNT_SUFFIX);
  await SecureStore.deleteItemAsync(key);
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const countValue = await SecureStore.getItemAsync(key + COUNT_SUFFIX);
    if (!countValue) return SecureStore.getItemAsync(key);
    const count = Number(countValue);
    if (!Number.isInteger(count) || count < 1 || count > 64) {
      await removeSecureItem(key);
      return null;
    }
    const chunks: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const value = await SecureStore.getItemAsync(chunkKey(key, index));
      if (value === null) {
        await removeSecureItem(key);
        return null;
      }
      chunks.push(value);
    }
    return chunks.join("");
  },

  async setItem(key: string, value: string): Promise<void> {
    await removeSecureItem(key);
    const count = Math.max(1, Math.ceil(value.length / CHUNK_LENGTH));
    if (count > 64) throw new Error("Secure session data is too large to store safely.");
    // Write the count first so a partial write can always be cleaned up.
    await SecureStore.setItemAsync(key + COUNT_SUFFIX, String(count));
    for (let index = 0; index < count; index += 1) {
      await SecureStore.setItemAsync(chunkKey(key, index), value.slice(index * CHUNK_LENGTH, (index + 1) * CHUNK_LENGTH));
    }
  },

  async removeItem(key: string): Promise<void> {
    await removeSecureItem(key);
  }
};
