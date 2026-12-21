const { withAppBuildGradle } = require("@expo/config-plugins");

function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    if (process.env.ANDROID_RELEASE_SIGNING_ENABLED !== "true") return config;
    const required = ["ANDROID_KEYSTORE_FILE", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"];
    const missing = required.filter((key) => !process.env[key]);
    if (missing.length) throw new Error("Missing Android release signing variables: " + missing.join(", "));

    let contents = config.modResults.contents;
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
    contents = contents.replace(buildTypeRelease, (releaseBlock) => {
      const lines = releaseBlock.split("\n");
      const signingLine = "            signingConfig signingConfigs.release";
      const existingSigningLine = /^\s*signingConfig\s+signingConfigs\.(debug|release)\s*$/;
      const signingIndex = lines.findIndex((line) => existingSigningLine.test(line));
      if (signingIndex >= 0) {
        lines[signingIndex] = signingLine;
      } else {
        lines.splice(1, 0, signingLine);
      }
      return lines.join("\n");
    });
    config.modResults.contents = contents;
    return config;
  });
}
module.exports = withAndroidReleaseSigning;
