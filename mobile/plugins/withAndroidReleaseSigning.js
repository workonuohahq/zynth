const { withAppBuildGradle } = require("@expo/config-plugins");

function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    if (process.env.ANDROID_RELEASE_SIGNING_ENABLED !== "true") return config;

    const required = [
      "ANDROID_KEYSTORE_FILE",
      "ANDROID_KEYSTORE_PASSWORD",
      "ANDROID_KEY_ALIAS",
      "ANDROID_KEY_PASSWORD"
    ];
    const missing = required.filter((key) => !process.env[key]);
    if (missing.length) {
      throw new Error("Android release signing is enabled but required environment variables are missing: " + missing.join(", "));
    }

    let contents = config.modResults.contents;
    if (!contents.includes("signingConfigs {")) {
      const signingConfig = `
    signingConfigs {
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }

`;
      if (!/\bbuildTypes\s*\{/.test(contents)) {
        throw new Error("Could not find the Android app buildTypes block to configure release signing.");
      }
      contents = contents.replace(/\bbuildTypes\s*\{/, signingConfig + "    buildTypes {");
    }

    const releaseBlock = /(release\s*\{)/;
    if (!releaseBlock.test(contents)) {
      throw new Error("Could not find the Android release build type.");
    }
    contents = contents.replace(releaseBlock, "$1\n            signingConfig signingConfigs.release");

    config.modResults.contents = contents;
    return config;
  });
}

module.exports = withAndroidReleaseSigning;
