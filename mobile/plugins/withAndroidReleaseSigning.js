const { withAppBuildGradle } = require("@expo/config-plugins");

function findBlock(contents, keyword, fromIndex = 0) {
  const match = new RegExp("\\b" + keyword + "\\s*\\{", "g");
  match.lastIndex = fromIndex;
  const found = match.exec(contents);
  if (!found) return null;

  const openBrace = contents.indexOf("{", found.index);
  let depth = 0;
  for (let index = openBrace; index < contents.length; index += 1) {
    if (contents[index] === "{") depth += 1;
    if (contents[index] === "}") {
      depth -= 1;
      if (depth === 0) return { start: found.index, openBrace, closeBrace: index };
    }
  }
  throw new Error("Unclosed Android Gradle block: " + keyword);
}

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
      const signingConfigs = findBlock(contents, "signingConfigs");
      if (signingConfigs) {
        contents = contents.slice(0, signingConfigs.closeBrace) + "\n" + releaseSigning + contents.slice(signingConfigs.closeBrace);
      } else {
        const buildTypes = findBlock(contents, "buildTypes");
        if (!buildTypes) throw new Error("Android buildTypes block not found.");
        const signingBlock = "    signingConfigs {\n" + releaseSigning + "    }\n\n";
        contents = contents.slice(0, buildTypes.start) + signingBlock + contents.slice(buildTypes.start);
      }
    }

    const buildTypes = findBlock(contents, "buildTypes");
    if (!buildTypes) throw new Error("Android buildTypes block not found.");
    const release = findBlock(contents, "release", buildTypes.openBrace + 1);
    if (!release || release.start >= buildTypes.closeBrace) throw new Error("Android release build type not found.");

    const releaseBody = contents.slice(release.openBrace + 1, release.closeBrace);
    const cleanedBody = releaseBody.replace(/^\s*signingConfig\s+signingConfigs\.(?:debug|release)\s*;?\s*$/gm, "");
    const signingLine = "\n            signingConfig signingConfigs.release";
    const updatedBody = signingLine + cleanedBody;
    contents = contents.slice(0, release.openBrace + 1) + updatedBody + contents.slice(release.closeBrace);

    const updatedBuildTypes = findBlock(contents, "buildTypes");
    const updatedRelease = findBlock(contents, "release", updatedBuildTypes.openBrace + 1);
    const finalReleaseBody = contents.slice(updatedRelease.openBrace + 1, updatedRelease.closeBrace);
    if (!/signingConfig\s+signingConfigs\.release/.test(finalReleaseBody) || /signingConfig\s+signingConfigs\.debug/.test(finalReleaseBody)) {
      throw new Error("Failed to enforce the official signing configuration for Android release builds.");
    }

    config.modResults.contents = contents;
    return config;
  });
}

module.exports = withAndroidReleaseSigning;
