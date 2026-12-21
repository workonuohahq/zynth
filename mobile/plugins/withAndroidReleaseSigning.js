const { withAppBuildGradle } = require("@expo/config-plugins");

function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;

    // Build a phone-ready ARM64 APK instead of bundling four CPU architectures
    // into one oversized universal APK. This keeps the direct website download
    // compatible with the existing 50 MiB Supabase upload limit.
    if (process.env.ANDROID_RELEASE_SIGNING_ENABLED === "true" && !/\bsplits\s*\{/.test(contents)) {
      const androidBlock = /\bandroid\s*\{/;
      if (!androidBlock.test(contents)) throw new Error("Android configuration block not found.");
      const abiSplits = [
        "    splits {",
        "        abi {",
        "            enable true",
        "            reset()",
        '            include "arm64-v8a"',
        "            universalApk false",
        "        }",
        "    }",
        ""
      ].join("\n");
      contents = contents.replace(androidBlock, (match) => match + "\n" + abiSplits);
    }

    if (process.env.ANDROID_RELEASE_SIGNING_ENABLED === "true") {
      const required = ["ANDROID_KEYSTORE_FILE", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"];
      const missing = required.filter((key) => !process.env[key]);
      if (missing.length) throw new Error("Missing Android release signing variables: " + missing.join(", "));

      const releaseSigning = [
        "        release {",
        '            storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))',
        '            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")',
        '            keyAlias System.getenv("ANDROID_KEY_ALIAS")',
        '            keyPassword System.getenv("ANDROID_KEY_PASSWORD")',
        "        }",
        ""
      ].join("\n");

      if (!contents.includes('storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))')) {
        if (/\bsigningConfigs\s*\{/.test(contents)) {
          contents = contents.replace(/\bsigningConfigs\s*\{/, (match) => match + "\n" + releaseSigning);
        } else {
          const signingBlock = "    signingConfigs {\n" + releaseSigning + "    }\n\n";
          if (!/\bbuildTypes\s*\{/.test(contents)) throw new Error("Android buildTypes block not found.");
          contents = contents.replace(/\bbuildTypes\s*\{/, signingBlock + "    buildTypes {");
        }
      }

      const buildTypeRelease = /(buildTypes\s*\{[\s\S]*?\brelease\s*\{)/;
      if (!buildTypeRelease.test(contents)) throw new Error("Android release build type not found.");
      if (!/signingConfig\s+signingConfigs\.release/.test(contents)) {
        contents = contents.replace(buildTypeRelease, "$1\n            signingConfig signingConfigs.release");
      }
    }

    config.modResults.contents = contents;
    return config;
  });
}
module.exports = withAndroidReleaseSigning;
