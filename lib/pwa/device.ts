export type DeviceFamily = "android" | "ios" | "mac" | "windows" | "chromeos" | "linux" | "other";

export type DeviceInfo = {
  family: DeviceFamily;
  browser: string;
  standalone: boolean;
};

export type DetectedDevice = Pick<DeviceInfo, "family" | "browser">;

export function detectDeviceInfo(userAgent: string, platform: string, maxTouchPoints: number): DetectedDevice {
  const touchMac = platform === "MacIntel" && maxTouchPoints > 1;
  const ios = /iPhone|iPad|iPod/i.test(userAgent) || touchMac;
  const android = /Android/i.test(userAgent);
  const family: DeviceFamily = ios ? "ios" : android ? "android" : /CrOS/i.test(userAgent) ? "chromeos" : /Windows/i.test(userAgent) ? "windows" : /Macintosh|Mac OS X/i.test(userAgent) ? "mac" : /Linux/i.test(userAgent) ? "linux" : "other";
  const browser = /EdgiOS\x2f|EdgA?\x2f/i.test(userAgent) ? "Edge"
    : /OPiOS\x2f|OPR\x2f/i.test(userAgent) ? "Opera"
    : /DuckDuckGo/i.test(userAgent) ? "DuckDuckGo"
    : /Brave/i.test(userAgent) ? "Brave"
    : /SamsungBrowser\x2f/i.test(userAgent) ? "Samsung Internet"
    : /CriOS\x2f/i.test(userAgent) ? "Chrome"
    : /FxiOS\x2f/i.test(userAgent) ? "Firefox"
    : /Chrome\x2f/i.test(userAgent) && !/Edg\x2f/i.test(userAgent) ? "Chrome"
    : /Safari\x2f/i.test(userAgent) && !/Chrome|Chromium|CriOS|Edg|OPR/i.test(userAgent) ? "Safari"
    : /Firefox\x2f/i.test(userAgent) ? "Firefox"
    : "your browser";

  return { family, browser };
}
