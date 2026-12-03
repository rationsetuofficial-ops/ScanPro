# ScanPro monetization integration checklist

The following commercial plan is recorded as the project target:
- Free: QR scanner, barcode scanner, gallery scan, copy/share, scan history, offline operation; ad-supported.
- Premium: ad-free, unlimited history, bulk scanning, CSV history export.
- Proposed India pricing: ₹49/month, ₹199/year, ₹299 lifetime.
- Global distribution through Google Play; configure country-specific local prices in Play Console.

## Not enabled in this source baseline
AdMob and Google Play Billing are not yet integrated. Do not advertise that purchases or ads are live until all items below are completed and tested.

## Required before release
1. Create Google Play subscription products and one-time lifetime product. Use stable product IDs and verify the exact IDs in the app.
2. Add a maintained React Native Google Play Billing library compatible with the selected Expo SDK; configure its Expo config plugin and native build.
3. Implement purchase, acknowledgement, restore/query purchases, cancellation handling, and entitlement verification. Since there is no backend, understand that local-only entitlement checks are less resistant to tampering.
4. Create AdMob app ID and ad unit IDs, add the native plugin/config, and implement consent/privacy handling for applicable regions.
5. Ensure Premium removes all ads and enforces unlimited history/export/bulk features only after verified entitlement.
6. Test with Play internal testing and license tester accounts before production.
