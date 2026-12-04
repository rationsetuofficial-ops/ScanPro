const { withAndroidManifest } = require("@expo/config-plugins");

const ADMOB_APP_ID = "ca-app-pub-9439724074086822~3153092467";

function withAdMob(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults;
    const application = manifest.manifest.application?.[0];

    if (!application) {
      throw new Error("Android application entry not found.");
    }

    application["meta-data"] = application["meta-data"] || [];

    application["meta-data"] = application["meta-data"].filter(
      (item) =>
        item.$?.["android:name"] !==
        "com.google.android.gms.ads.APPLICATION_ID"
    );

    application["meta-data"].push({
      $: {
        "android:name": "com.google.android.gms.ads.APPLICATION_ID",
        "android:value": ADMOB_APP_ID
      }
    });

    return config;
  });
}

module.exports = withAdMob;
