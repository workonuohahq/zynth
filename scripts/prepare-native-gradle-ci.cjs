"use strict";

const fs = require("node:fs");
const path = require("node:path");

const mobileRoot = process.cwd();
const reactNativeSettings = path.join(
  mobileRoot,
  "node_modules",
  "@react-native",
  "gradle-plugin",
  "settings.gradle.kts",
);
const androidGradleProperties = path.join(mobileRoot, "android", "gradle.properties");

if (!fs.existsSync(reactNativeSettings)) {
  throw new Error("React Native Gradle settings were not found after dependency installation.");
}
if (!fs.existsSync(androidGradleProperties)) {
  throw new Error("Generated Android gradle.properties was not found after Expo prebuild.");
}

let settings = fs.readFileSync(reactNativeSettings, "utf8");
const resolverId = "org.gradle.toolchains.foojay-resolver-convention";
const resolverBlock = /^\s*plugins\s*\{\s*id\("org\\.gradle\\.toolchains\\.foojay-resolver-convention"\)\.version\("1\\.0\\.0"\)\s*\}\s*$/m;

if (settings.includes(resolverId)) {
  if (!resolverBlock.test(settings)) {
    throw new Error("Unexpected Foojay resolver declaration; refusing to modify an unknown React Native Gradle configuration.");
  }
  settings = settings.replace(
    resolverBlock,
    "// CI uses the preinstalled JDK 17; remote Foojay toolchain downloads are unnecessary.",
  );
  fs.writeFileSync(reactNativeSettings, settings);
}

if (settings.includes(resolverId)) {
  throw new Error("Foojay resolver declaration remains after CI preparation.");
}

const javaHome = process.env.JAVA_HOME;
if (!javaHome || !fs.existsSync(javaHome)) {
  throw new Error("JAVA_HOME must point to the installed JDK 17 before preparing Gradle.");
}

const properties = fs.readFileSync(androidGradleProperties, "utf8");
const propertyLines = properties
  .split(/\r?\n/)
  .filter((line) => !/^org\.gradle\.java\.installations\.(auto-download|paths)=/.test(line));
propertyLines.push("org.gradle.java.installations.auto-download=false");
propertyLines.push("org.gradle.java.installations.paths=" + javaHome.replace(/\\/g, "/"));
fs.writeFileSync(androidGradleProperties, propertyLines.join("\n").replace(/\n*$/, "\n"));

console.log("Gradle CI configured to use the preinstalled JDK 17 without remote Foojay resolution.");
