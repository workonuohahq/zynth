const app = require("./app.json");

module.exports = ({ config }) => {
  const base = config || app.expo;
  const versionCode = Number(process.env.ANDROID_VERSION_CODE || base.android?.versionCode || 1);
  if (!Number.isSafeInteger(versionCode) || versionCode < 1) {
    throw new Error("ANDROID_VERSION_CODE must be a positive integer.");
  }

  return {
    ...base,
    android: {
      ...(base.android || {}),
      versionCode
    },
    extra: {
      ...(base.extra || {}),
      androidBuildNumber: versionCode
    }
  };
};
