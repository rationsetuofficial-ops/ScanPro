# ScanPro — QR Scanner & Barcode Reader

ScanPro is an offline-first Android QR/barcode scanner project intended for a global Google Play launch.

## Included in this source package
- Live camera QR and barcode scanning
- Scan a QR/barcode from a gallery image (device/API support should be verified on the target Android build)
- Local scan history using AsyncStorage
- Result display and share action
- Website-link confirmation warning before opening scanned URLs
- Bulk scanning mode switch
- Hindi/English UI toggle
- CSV export flow and premium feature screen
- Expo Android configuration and EAS build profiles

## Important implementation status
This is the first runnable source baseline, **not a store-ready release**. Before publishing:
1. Install dependencies and run `npx expo-doctor`.
2. Build and test camera and gallery scanning on physical Android devices.
3. Test clipboard copy and native share on supported Android versions.
4. Integrate Google Play Billing and verify purchase/restore flows. The Premium screen currently displays the planned price points but does not process payments or unlock entitlements.
5. Integrate AdMob with real app/ad unit IDs and a consent flow appropriate for global distribution. AdMob is not active in this baseline.
6. Configure Play Console regional pricing and product IDs. The proposed India prices are ₹49 monthly, ₹199 yearly, ₹299 lifetime; regional prices must be set in Play Console.
7. Complete privacy policy, Data safety, content rating, store listing, and testing.

## Technical decisions
- No custom backend, Supabase, Firebase, Render, Node server, login, or OTP.
- Scan history is stored locally on the device. Clearing app data or uninstalling removes it.
- Package ID: `com.scanpro.global` (must remain unchanged after first Play Store release).
- App version: `1.0.0`, Android versionCode: `1`.

## Run locally
```bash
npm install
npx expo start
```
For a native Android build:
```bash
npx expo prebuild --platform android
npx expo run:android
```
For EAS:
```bash
npm install -g eas-cli
eas build --platform android --profile preview
```

## Repository
`https://github.com/rationsetuofficial-ops/ScanPro`
