
import React, { useEffect, useRef, useState } from "react";
import {
  Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text,
  TouchableOpacity, View, Linking, Share, Modal, TextInput
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CameraView, Camera } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as Clipboard from "expo-clipboard";
import * as Print from "expo-print";

const HISTORY_KEY = "scanpro.history.v1";
const PREMIUM_KEY = "scanpro.premium.v1";
const FREE_HISTORY_LIMIT = 50;
const FORMATS = [
  "qr", "ean13", "ean8", "upc_a", "upc_e", "code39", "code93",
  "code128", "codabar", "itf14", "aztec", "pdf417", "datamatrix"
];

const isWebLink = (value) => /^https?:\/\/\S+/i.test(value || "");
const dateLabel = (value) => new Date(value).toLocaleString();

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

export default function App() {
  const [screen, setScreen] = useState("home");
  const [permission, setPermission] = useState(null);
  const [history, setHistory] = useState([]);
  const [premium, setPremium] = useState(false);
  const [lastResult, setLastResult] = useState(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [language, setLanguage] = useState("en");
  const [pdfModal, setPdfModal] = useState(false);
  const [pdfName, setPdfName] = useState("");
  const [pdfItems, setPdfItems] = useState([]);
  const lastScanRef = useRef({ value: "", at: 0 });

  const hi = language === "hi";
  const t = (en, hindi) => hi ? hindi : en;

  useEffect(() => {
    (async () => {
      const [savedHistory, savedPremium] = await Promise.all([
        AsyncStorage.getItem(HISTORY_KEY),
        AsyncStorage.getItem(PREMIUM_KEY)
      ]);
      if (savedHistory) {
        try { setHistory(JSON.parse(savedHistory)); } catch {}
      }
      setPremium(savedPremium === "true");
    })();
  }, []);

  const saveHistory = async (items) => {
    setHistory(items);
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  };

  const requestCamera = async () => {
    const result = await Camera.requestCameraPermissionsAsync();
    setPermission(result.status === "granted");
    if (result.status === "granted") setScreen("scanner");
    else Alert.alert(
      t("Camera permission needed", "कैमरा अनुमति चाहिए"),
      t("Allow camera access to scan codes.", "स्कैन करने के लिए कैमरा अनुमति दें।")
    );
  };

  const addResult = async (data, type = "unknown") => {
    const value = String(data || "").trim();
    if (!value) return;
    const now = Date.now();
    if (
      lastScanRef.current.value === value &&
      now - lastScanRef.current.at < 1800
    ) return;

    lastScanRef.current = { value, at: now };

    const item = {
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      value,
      type,
      createdAt: new Date(now).toISOString()
    };

    const next = [item, ...history];
    const capped = premium ? next : next.slice(0, FREE_HISTORY_LIMIT);
    await saveHistory(capped);
    setLastResult(item);
    if (!bulkMode) setScreen("result");
  };

  const scanGallery = async () => {
    const permissionResult =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permissionResult.granted) {
      Alert.alert(
        t("Gallery permission needed", "गैलरी अनुमति चाहिए"),
        t("Allow photo access to scan an image.", "फोटो स्कैन करने के लिए अनुमति दें।")
      );
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1
    });

    if (picked.canceled || !picked.assets?.[0]?.uri) return;

    try {
      const results = await Camera.scanFromURLAsync(
        picked.assets[0].uri,
        FORMATS
      );

      if (!results.length) {
        Alert.alert(
          t("No code found", "कोई कोड नहीं मिला"),
          t("Try a clearer image with the code fully visible.", "कोड साफ और पूरा दिखने वाली फोटो चुनें।")
        );
        return;
      }

      await addResult(results[0].data, results[0].type || "image");
    } catch (e) {
      Alert.alert(
        t("Could not scan image", "फोटो स्कैन नहीं हो सकी"),
        String(e?.message || e)
      );
    }
  };

  // COPY: वास्तविक Clipboard सुविधा
  const copyResult = async (value) => {
    try {
      await Clipboard.setStringAsync(String(value ?? ""));
      Alert.alert(
        t("Copied", "कॉपी हो गया"),
        t("Scan result copied to clipboard.", "स्कैन रिजल्ट क्लिपबोर्ड में कॉपी हो गया।")
      );
    } catch (error) {
      Alert.alert(
        t("Copy failed", "कॉपी नहीं हुआ"),
        String(error?.message || error)
      );
    }
  };

  // SHARE: Android का असली Native Share Menu
  const shareResult = async (value) => {
    try {
      await Share.share(
        {
          message: String(value ?? ""),
          title: t("Scan result", "स्कैन रिजल्ट")
        },
        {
          dialogTitle: t("Share scan result", "स्कैन रिजल्ट शेयर करें")
        }
      );
    } catch (error) {
      Alert.alert(
        t("Share failed", "शेयर नहीं हुआ"),
        String(error?.message || error)
      );
    }
  };

  // PDF: एक या कई स्कैन के लिए PDF नाम माँगें
  const startPdf = (items) => {
    if (!items || items.length === 0) {
      Alert.alert(
        t("No scans", "कोई स्कैन नहीं"),
        t("There are no scan results to export.", "PDF बनाने के लिए कोई स्कैन उपलब्ध नहीं है।")
      );
      return;
    }

    setPdfItems(items);
    setPdfName(
      items.length === 1
        ? `scanpro-${Date.now()}`
        : `scanpro-history-${Date.now()}`
    );
    setPdfModal(true);
  };

  // PDF: HTML बनाकर PDF फाइल तैयार करें
  const createPdf = async () => {
    const cleanName = pdfName.trim().replace(/[\\/:*?"<>|]/g, "-");

    if (!cleanName) {
      Alert.alert(
        t("Enter PDF name", "PDF का नाम लिखें"),
        t("Please enter a file name.", "कृपया PDF का नाम लिखें।")
      );
      return;
    }

    try {
      const rows = pdfItems.map((item, index) => `
        <section class="item">
          <div class="number">${index + 1}</div>
          <div class="type">${escapeHtml(String(item.type || "unknown").toUpperCase())}</div>
          <div class="date">${escapeHtml(dateLabel(item.createdAt))}</div>
          <div class="value">${escapeHtml(item.value)}</div>
        </section>
      `).join("");

      const title = t("ScanPro Scan Report", "ScanPro स्कैन रिपोर्ट");
      const total = t("Total scans", "कुल स्कैन");

      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <style>
            body {
              font-family: Arial, "Noto Sans Devanagari", sans-serif;
              padding: 24px;
              color: #18345E;
            }
            h1 {
              color: #174A9C;
              font-size: 24px;
              margin-bottom: 8px;
            }
            .summary {
              color: #68768D;
              margin-bottom: 22px;
              font-size: 13px;
            }
            .item {
              border: 1px solid #DCE5F2;
              border-radius: 10px;
              padding: 14px;
              margin-bottom: 12px;
              page-break-inside: avoid;
            }
            .number {
              color: #174A9C;
              font-weight: bold;
              font-size: 13px;
            }
            .type {
              font-size: 11px;
              font-weight: bold;
              color: #68768D;
              margin-top: 6px;
            }
            .date {
              font-size: 10px;
              color: #8190A5;
              margin-top: 4px;
            }
            .value {
              font-size: 14px;
              margin-top: 12px;
              line-height: 1.6;
              overflow-wrap: anywhere;
              white-space: pre-wrap;
            }
            footer {
              margin-top: 24px;
              color: #8190A5;
              font-size: 10px;
              text-align: center;
            }
          </style>
        </head>
        <body>
          <h1>${escapeHtml(title)}</h1>
          <div class="summary">${escapeHtml(total)}: ${pdfItems.length}</div>
          ${rows}
          <footer>Generated by ScanPro</footer>
        </body>
        </html>
      `;

      const result = await Print.printToFileAsync({ html });

      setPdfModal(false);

      Alert.alert(
        t("PDF ready", "PDF तैयार है"),
        t("Your PDF has been created. Choose what to do next.", "आपकी PDF बन गई है। अब चुनें कि क्या करना है।"),
        [
          {
            text: t("Share PDF", "PDF शेयर करें"),
            onPress: async () => {
              try {
                if (await Sharing.isAvailableAsync()) {
                  await Sharing.shareAsync(result.uri, {
                    mimeType: "application/pdf",
                    dialogTitle: t("Share PDF", "PDF शेयर करें"),
                    UTI: "com.adobe.pdf"
                  });
                } else {
                  Alert.alert(
                    t("Sharing unavailable", "शेयर सुविधा उपलब्ध नहीं"),
                    result.uri
                  );
                }
              } catch (error) {
                Alert.alert(
                  t("Share failed", "शेयर नहीं हुआ"),
                  String(error?.message || error)
                );
              }
            }
          },
          {
            text: t("Save to phone", "फोन में सेव करें"),
            onPress: () => savePdfToPhone(result.uri, cleanName)
          },
          {
            text: t("Close", "बंद करें"),
            style: "cancel"
          }
        ]
      );
    } catch (error) {
      setPdfModal(false);
      Alert.alert(
        t("PDF creation failed", "PDF नहीं बन सकी"),
        String(error?.message || error)
      );
    }
  };

  // PDF: Android में चुने हुए फोल्डर में सेव करें
  const savePdfToPhone = async (sourceUri, fileName) => {
    try {
      const SAF = FileSystem.StorageAccessFramework;

      if (!SAF) {
        throw new Error("Android folder saving is not available on this device.");
      }

      const permissionResult =
        await SAF.requestDirectoryPermissionsAsync();

      if (!permissionResult.granted) {
        Alert.alert(
          t("Permission not granted", "अनुमति नहीं मिली"),
          t("Choose a folder to save your PDF.", "PDF सेव करने के लिए फोल्डर चुनें।")
        );
        return;
      }

      const base64 = await FileSystem.readAsStringAsync(sourceUri, {
        encoding: FileSystem.EncodingType.Base64
      });

      const destinationUri = await SAF.createFileAsync(
        permissionResult.directoryUri,
        `${fileName}.pdf`,
        "application/pdf"
      );

      await SAF.writeAsStringAsync(destinationUri, base64, {
        encoding: FileSystem.EncodingType.Base64
      });

      Alert.alert(
        t("PDF saved", "PDF सेव हो गई"),
        t("Your PDF has been saved in the selected folder.", "आपकी PDF चुने हुए फोल्डर में सेव हो गई है।")
      );
    } catch (error) {
      Alert.alert(
        t("Save failed", "सेव नहीं हुआ"),
        String(error?.message || error)
      );
    }
  };

  const openResult = (value) => {
    if (!isWebLink(value)) {
      Alert.alert(
        t("Not a web link", "यह वेब लिंक नहीं है"),
        value
      );
      return;
    }

    Alert.alert(
      t("Open website?", "वेबसाइट खोलें?"),
      t(
        "Only open links you trust. ScanPro cannot guarantee that a website is safe.",
        "केवल भरोसेमंद लिंक खोलें। ScanPro किसी वेबसाइट की सुरक्षा की गारंटी नहीं देता।"
      ),
      [
        { text: t("Cancel", "रद्द करें"), style: "cancel" },
        {
          text: t("Open", "खोलें"),
          onPress: () => Linking.openURL(value).catch(() => {})
        }
      ]
    );
  };

  const exportCsv = async () => {
    if (!premium) {
      Alert.alert(
        t("Premium feature", "प्रीमियम सुविधा"),
        t("CSV export is available with ScanPro Premium.", "CSV एक्सपोर्ट ScanPro Premium में उपलब्ध है।")
      );
      return;
    }

    const quote = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

    const csv = [
      "Date,Type,Value",
      ...history.map(x =>
        [quote(x.createdAt), quote(x.type), quote(x.value)].join(",")
      )
    ].join("\n");

    const uri = FileSystem.cacheDirectory + "scanpro-history.csv";

    await FileSystem.writeAsStringAsync(uri, csv, {
      encoding: FileSystem.EncodingType.UTF8
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: "text/csv" });
    } else {
      Alert.alert(t("Export ready", "एक्सपोर्ट तैयार"), uri);
    }
  };

  const clearHistory = () => Alert.alert(
    t("Clear scan history?", "स्कैन हिस्ट्री मिटाएँ?"),
    t("This removes saved scans from this phone.", "इस फोन से सेव स्कैन हट जाएँगे।"),
    [
      { text: t("Cancel", "रद्द करें"), style: "cancel" },
      {
        text: t("Clear", "मिटाएँ"),
        style: "destructive",
        onPress: () => saveHistory([])
      }
    ]
  );

  const toggleLanguage = () =>
    setLanguage(v => v === "en" ? "hi" : "en");

  const Header = ({ title }) => (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => setScreen("home")}>
        <Text style={styles.back}>‹</Text>
      </TouchableOpacity>
      <Text style={styles.headerTitle}>{title}</Text>
      <TouchableOpacity onPress={toggleLanguage}>
        <Text style={styles.lang}>{hi ? "EN" : "हिं"}</Text>
      </TouchableOpacity>
    </View>
  );

  const Action = ({ title, subtitle, onPress, accent = false }) => (
    <TouchableOpacity
      style={[styles.action, accent && styles.actionAccent]}
      onPress={onPress}
    >
      <Text style={[styles.actionTitle, accent && styles.white]}>
        {title}
      </Text>
      {!!subtitle && (
        <Text style={[styles.actionSub, accent && styles.whiteMuted]}>
          {subtitle}
        </Text>
      )}
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#F5F8FF" />

      {screen === "scanner" ? (
        <View style={styles.scannerScreen}>
          <Header title={t("Scan code", "कोड स्कैन करें")} />

          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: FORMATS }}
              onBarcodeScanned={({ data, type }) => addResult(data, type)}
            />
            <View pointerEvents="none" style={styles.scanFrame} />
          </View>

          <Text style={styles.hint}>
            {t(
              "Point your camera at a QR code or barcode.",
              "कैमरा QR कोड या बारकोड की ओर रखें।"
            )}
          </Text>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => setBulkMode(v => !v)}
          >
            <Text style={styles.secondaryText}>
              {bulkMode
                ? t("Bulk mode: ON", "बल्क मोड: चालू")
                : t("Enable bulk scanning", "बल्क स्कैनिंग चालू करें")}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.textBtn}
            onPress={() => setScreen("home")}
          >
            <Text style={styles.link}>{t("Done", "पूरा हुआ")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>

          {screen === "home" && <>
            <View style={styles.topline}>
              <View>
                <Text style={styles.brand}>ScanPro</Text>
                <Text style={styles.tagline}>
                  {t("Scan Fast. Scan Smart.", "तेज़ स्कैन। स्मार्ट स्कैन।")}
                </Text>
              </View>
              <TouchableOpacity
                onPress={toggleLanguage}
                style={styles.languagePill}
              >
                <Text style={styles.languageText}>
                  {hi ? "EN" : "हिंदी"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.hero}>
              <Text style={styles.heroIcon}>▦</Text>
              <Text style={styles.heroTitle}>
                {t("One scanner for everyday", "हर दिन के लिए एक स्कैनर")}
              </Text>
              <Text style={styles.heroSub}>
                {t(
                  "QR codes, barcodes and saved images — fast and offline.",
                  "QR कोड, बारकोड और फोटो — तेज़ और ऑफलाइन।"
                )}
              </Text>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={requestCamera}
              >
                <Text style={styles.primaryText}>
                  {t("Start scanning", "स्कैन शुरू करें")}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.grid}>
              <Action
                title={t("Scan from gallery", "गैलरी से स्कैन")}
                subtitle={t("Use an existing image", "पहले से मौजूद फोटो")}
                onPress={scanGallery}
              />
              <Action
                title={t("Scan history", "स्कैन हिस्ट्री")}
                subtitle={`${history.length} ${t("saved scans", "सेव स्कैन")}`}
                onPress={() => setScreen("history")}
              />
            </View>

            <Action
              title={t("ScanPro Premium", "ScanPro प्रीमियम")}
              subtitle={t(
                "Ad-free • Unlimited history • CSV export",
                "विज्ञापन-मुक्त • अनलिमिटेड हिस्ट्री • CSV"
              )}
              onPress={() => setScreen("premium")}
              accent
            />

            <Text style={styles.privacy}>
              {t(
                "Your scan history stays on this device. No account or server required.",
                "आपकी स्कैन हिस्ट्री इसी फोन में रहती है। अकाउंट या सर्वर जरूरी नहीं।"
              )}
            </Text>
          </>}

          {screen === "history" && <>
            <Header title={t("Scan history", "स्कैन हिस्ट्री")} />

            <View style={styles.row}>
              <TouchableOpacity onPress={exportCsv}>
                <Text style={styles.link}>{t("Export CSV", "CSV एक्सपोर्ट")}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={clearHistory}>
                <Text style={styles.danger}>{t("Clear all", "सब मिटाएँ")}</Text>
              </TouchableOpacity>
            </View>

            {history.length > 0 && (
              <TouchableOpacity
                style={styles.pdfAllBtn}
                onPress={() => startPdf(history)}
              >
                <Text style={styles.pdfAllText}>
                  {t("Create PDF of all scans", "सभी स्कैन की PDF बनाएँ")}
                </Text>
              </TouchableOpacity>
            )}

            {history.length === 0 ? (
              <Text style={styles.empty}>
                {t("No scans yet.", "अभी कोई स्कैन नहीं है।")}
              </Text>
            ) : history.map(item => (
              <View key={item.id} style={styles.historyItem}>
                <Text style={styles.historyType}>
                  {String(item.type).toUpperCase()} · {dateLabel(item.createdAt)}
                </Text>
                <Text selectable style={styles.historyValue}>
                  {item.value}
                </Text>
                <View style={styles.row}>
                  <TouchableOpacity onPress={() => copyResult(item.value)}>
                    <Text style={styles.link}>{t("Copy", "कॉपी")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => shareResult(item.value)}>
                    <Text style={styles.link}>{t("Share", "शेयर")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => startPdf([item])}>
                    <Text style={styles.link}>{t("PDF", "PDF")}</Text>
                  </TouchableOpacity>
                  {isWebLink(item.value) && (
                    <TouchableOpacity onPress={() => openResult(item.value)}>
                      <Text style={styles.link}>{t("Open", "खोलें")}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))}
          </>}

          {screen === "result" && lastResult && <>
            <Header title={t("Scan result", "स्कैन रिजल्ट")} />

            <View style={styles.resultCard}>
              <Text style={styles.resultLabel}>
                {String(lastResult.type).toUpperCase()}
              </Text>
              <Text selectable style={styles.resultValue}>
                {lastResult.value}
              </Text>

              <View style={styles.grid}>
                <Action
                  title={t("Copy", "कॉपी")}
                  onPress={() => copyResult(lastResult.value)}
                />
                <Action
                  title={t("Share", "शेयर")}
                  onPress={() => shareResult(lastResult.value)}
                />
              </View>

              <TouchableOpacity
                style={styles.pdfAllBtn}
                onPress={() => startPdf([lastResult])}
              >
                <Text style={styles.pdfAllText}>
                  {t("Create PDF", "PDF बनाएँ")}
                </Text>
              </TouchableOpacity>

              {isWebLink(lastResult.value) && (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => openResult(lastResult.value)}
                >
                  <Text style={styles.primaryText}>
                    {t("Open link safely", "लिंक सावधानी से खोलें")}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => setScreen("scanner")}
              >
                <Text style={styles.secondaryText}>
                  {t("Scan next", "अगला स्कैन")}
                </Text>
              </TouchableOpacity>
            </View>
          </>}

          {screen === "premium" && <>
            <Header title={t("ScanPro Premium", "ScanPro प्रीमियम")} />

            <View style={styles.hero}>
              <Text style={styles.heroIcon}>✦</Text>
              <Text style={styles.heroTitle}>
                {t("Unlock more", "और सुविधाएँ पाएँ")}
              </Text>
              <Text style={styles.heroSub}>
                {t(
                  "No ads, unlimited history, bulk scanning and CSV export.",
                  "विज्ञापन नहीं, अनलिमिटेड हिस्ट्री, बल्क स्कैनिंग और CSV एक्सपोर्ट।"
                )}
              </Text>
            </View>

            <View style={styles.priceCard}>
              <Text style={styles.price}>₹49 / month</Text>
              <Text style={styles.muted}>Monthly</Text>
            </View>
            <View style={styles.priceCard}>
              <Text style={styles.price}>₹199 / year</Text>
              <Text style={styles.muted}>Yearly</Text>
            </View>
            <View style={styles.priceCard}>
              <Text style={styles.price}>₹299</Text>
              <Text style={styles.muted}>Lifetime</Text>
            </View>

            <Text style={styles.notice}>
              {t(
                "Purchases will be enabled after Google Play product IDs and billing verification are configured. Prices are proposed India base prices; local market prices must be configured in Play Console for global sales.",
                "Google Play उत्पाद ID और बिलिंग सत्यापन पूरा होने के बाद खरीद चालू होगी। ये भारत की प्रस्तावित मूल कीमतें हैं; वैश्विक बिक्री के लिए Play Console में स्थानीय कीमतें तय करनी होंगी।"
              )}
            </Text>
          </>}
        </ScrollView>
      )}

      <Modal
        visible={pdfModal}
        transparent
        animationType="fade"
        onRequestClose={() => setPdfModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.pdfModalCard}>
            <Text style={styles.pdfModalTitle}>
              {t("Create PDF", "PDF बनाएँ")}
            </Text>
            <Text style={styles.pdfModalSub}>
              {t(
                `${pdfItems.length} scan(s) will be added to this PDF.`,
                `इस PDF में ${pdfItems.length} स्कैन जोड़े जाएँगे।`
              )}
            </Text>
            <TextInput
              style={styles.pdfInput}
              value={pdfName}
              onChangeText={setPdfName}
              placeholder={t("Enter PDF file name", "PDF फाइल का नाम लिखें")}
              autoCapitalize="none"
              selectTextOnFocus
            />
            <View style={styles.pdfModalActions}>
              <TouchableOpacity
                style={styles.pdfCancelBtn}
                onPress={() => setPdfModal(false)}
              >
                <Text style={styles.pdfCancelText}>
                  {t("Cancel", "रद्द करें")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.pdfCreateBtn}
                onPress={createPdf}
              >
                <Text style={styles.pdfCreateText}>
                  {t("Create PDF", "PDF बनाएँ")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F8FF" },
  content: { padding: 20, paddingBottom: 40 },
  topline: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", marginBottom: 24, marginTop: 12
  },
  brand: {
    fontSize: 30, fontWeight: "900", color: "#123B83", letterSpacing: -0.8
  },
  tagline: { color: "#6D7890", marginTop: 2, fontSize: 13 },
  languagePill: {
    backgroundColor: "#E5EDFC", borderRadius: 20,
    paddingVertical: 9, paddingHorizontal: 14
  },
  languageText: { color: "#17458F", fontWeight: "800" },
  hero: {
    backgroundColor: "#174A9C", borderRadius: 24, padding: 22,
    alignItems: "center", marginBottom: 16
  },
  heroIcon: { color: "#FFFFFF", fontSize: 52, fontWeight: "300" },
  heroTitle: {
    color: "#FFFFFF", fontSize: 21, fontWeight: "800",
    textAlign: "center", marginTop: 8
  },
  heroSub: {
    color: "#D8E6FF", fontSize: 14, textAlign: "center",
    lineHeight: 21, marginTop: 8, marginBottom: 18
  },
  primaryBtn: {
    backgroundColor: "#FFFFFF", borderRadius: 14,
    paddingVertical: 14, paddingHorizontal: 22,
    alignItems: "center", width: "100%"
  },
  primaryText: { color: "#174A9C", fontWeight: "900", fontSize: 16 },
  grid: { flexDirection: "row", gap: 12, marginBottom: 12 },
  action: {
    flex: 1, backgroundColor: "#FFFFFF", borderRadius: 18,
    padding: 17, marginBottom: 12,
    borderWidth: 1, borderColor: "#E5EBF5"
  },
  actionAccent: { backgroundColor: "#102F65", borderColor: "#102F65" },
  actionTitle: { color: "#17345F", fontSize: 16, fontWeight: "800" },
  actionSub: { color: "#78859A", fontSize: 12, marginTop: 6, lineHeight: 17 },
  white: { color: "#FFFFFF" },
  whiteMuted: { color: "#D4E2FA" },
  privacy: {
    color: "#7B8799", fontSize: 12, textAlign: "center",
    lineHeight: 18, marginTop: 12
  },
  header: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", marginBottom: 20, paddingTop: 8
  },
  back: { color: "#174A9C", fontSize: 32, width: 35 },
  headerTitle: { flex: 1, color: "#17345F", fontWeight: "900", fontSize: 21 },
  lang: { color: "#174A9C", fontWeight: "800" },
  scannerScreen: { flex: 1, padding: 18 },
  cameraWrap: {
    flex: 1, minHeight: 360, overflow: "hidden",
    borderRadius: 24, backgroundColor: "#172B49"
  },
  scanFrame: {
    position: "absolute", width: 230, height: 230,
    borderWidth: 3, borderColor: "#FFFFFF",
    borderRadius: 22, alignSelf: "center", top: "22%"
  },
  hint: { color: "#68768D", textAlign: "center", marginVertical: 14 },
  secondaryBtn: {
    backgroundColor: "#E5EDFC", padding: 14,
    borderRadius: 14, alignItems: "center", marginTop: 10
  },
  secondaryText: { color: "#174A9C", fontWeight: "800" },
  textBtn: { alignItems: "center", padding: 15 },
  link: {
    color: "#1B58B5", fontWeight: "800",
    paddingVertical: 8, paddingRight: 16
  },
  danger: { color: "#B43A42", fontWeight: "800", paddingVertical: 8 },
  row: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", marginBottom: 8
  },
  empty: { textAlign: "center", color: "#8290A4", padding: 40 },
  historyItem: {
    backgroundColor: "#FFFFFF", borderRadius: 16,
    padding: 15, marginBottom: 10,
    borderWidth: 1, borderColor: "#E5EBF5"
  },
  historyType: {
    color: "#8190A5", fontSize: 10,
    fontWeight: "800", marginBottom: 7
  },
  historyValue: { color: "#18345E", fontSize: 15, lineHeight: 21 },
  resultCard: {
    backgroundColor: "#FFFFFF", borderRadius: 22,
    padding: 20, borderWidth: 1, borderColor: "#E5EBF5"
  },
  resultLabel: { color: "#8290A4", fontWeight: "800", fontSize: 11 },
  resultValue: {
    color: "#16365F", fontSize: 19,
    fontWeight: "700", marginVertical: 18
  },
  priceCard: {
    backgroundColor: "#FFFFFF", borderRadius: 16,
    padding: 18, marginBottom: 10,
    borderWidth: 1, borderColor: "#E5EBF5"
  },
  price: { color: "#174A9C", fontWeight: "900", fontSize: 22 },
  muted: { color: "#7B8799", marginTop: 4 },
  notice: { color: "#69788E", fontSize: 12, lineHeight: 19, marginTop: 12 },

  // PDF styles
  pdfAllBtn: {
    backgroundColor: "#174A9C",
    borderRadius: 14,
    padding: 14,
    alignItems: "center",
    marginBottom: 14
  },
  pdfAllText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    padding: 22
  },
  pdfModalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20
  },
  pdfModalTitle: {
    color: "#17345F",
    fontSize: 21,
    fontWeight: "900"
  },
  pdfModalSub: {
    color: "#78859A",
    fontSize: 13,
    marginTop: 8,
    marginBottom: 16
  },
  pdfInput: {
    borderWidth: 1,
    borderColor: "#DCE5F2",
    borderRadius: 12,
    padding: 13,
    color: "#17345F",
    fontSize: 15
  },
  pdfModalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 18
  },
  pdfCancelBtn: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#E5EDFC"
  },
  pdfCancelText: { color: "#174A9C", fontWeight: "800" },
  pdfCreateBtn: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#174A9C"
  },
  pdfCreateText: { color: "#FFFFFF", fontWeight: "800" }
});

