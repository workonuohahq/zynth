const app = require("./app.json");

module.exports = ({ config }) => {
  const base = config || app.expo;
  const projectId = process.env.EAS_PROJECT_ID || base.extra?.eas?.projectId;
  return {
    ...base,
    extra: {
      ...(base.extra || {}),
      ...(projectId ? { eas: { ...(base.extra?.eas || {}), projectId } } : {})
    }
  };
};
