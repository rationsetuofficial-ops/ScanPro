

import React, { useEffect, useRef, useState } from "react";
import {
  Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text,
  TouchableOpacity, View, Linking, Share, Modal, TextInput,
  Image, ActivityIndicator
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CameraView, Camera } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as IntentLauncher from "expo-intent-launcher";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as Clipboard from "expo-clipboard";
import * as Print from "expo-print";
import {
  extractTextFromImage,
  TextRecognitionScript
} from "@zhanziyang/expo-text-extractor";
import mobileAds, {
  BannerAd,
  BannerAdSize
} from "react-native-google-mobile-ads";

const HISTORY_KEY = "scanpro.history.v1";
const PDF_KEY = "scanpro.saved-pdfs.v1";
const FREE_HISTORY_LIMIT = 50;
const BANNER_ID = "ca-app-pub-9439724074086822/3943429953";

const FORMATS = [
  "qr", "ean13", "ean8", "upc_a", "upc_e", "code39", "code93",
  "code128", "codabar", "itf14", "aztec", "pdf417", "datamatrix"
];

const isWebLink = value => /^https?:\/\/\S+/i.test(value || "");
const dateLabel = value => new Date(value).toLocaleString();

const escapeHtml = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  }[char]));

export default function App() {
  const [screen, setScreen] = useState("home");
  const [permission, setPermission] = useState(null);
  const [history, setHistory] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [language, setLanguage] = useState("en");
  const [pdfModal, setPdfModal] = useState(false);
  const [pdfName, setPdfName] = useState("");
  const [pdfItems, setPdfItems] = useState([]);
  const [savedPdfs, setSavedPdfs] = useState([]);
  const [bookPages, setBookPages] = useState([]);
  const [ocrText, setOcrText] = useState("");
  const [busy, setBusy] = useState(false);
  const lastScanRef = useRef({ value: "", at: 0 });

  const hi = language === "hi";
  const t = (en, hindi) => hi ? hindi : en;

  useEffect(() => {
    (async () => {
      try {
        const [savedHistory, savedPdfList] = await Promise.all([
          AsyncStorage.getItem(HISTORY_KEY),
          AsyncStorage.getItem(PDF_KEY)
        ]);
        if (savedHistory) setHistory(JSON.parse(savedHistory));
        if (savedPdfList) setSavedPdfs(JSON.parse(savedPdfList));
      } catch (e) {
        console.log("Load error:", e);
      }

      try {
        await mobileAds().initialize();
      } catch (e) {
        console.log("AdMob initialization:", e);
      }
    })();
  }, []);

  const saveHistory = async items => {
    setHistory(items);
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  };

  const savePdfList = async items => {
    setSavedPdfs(items);
    await AsyncStorage.setItem(PDF_KEY, JSON.stringify(items));
  };

  const requestCamera = async () => {
    const result = await Camera.requestCameraPermissionsAsync();
    setPermission(result.status === "granted");
    if (result.status === "granted") setScreen("scanner");
    else Alert.alert(
      t("Camera permission needed", "कैमरा अनुमति चाहिए"),
      t("Allow camera access to scan.", "स्कैन करने के लिए कैमरा अनुमति दें।")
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

    await saveHistory([item, ...history].slice(0, FREE_HISTORY_LIMIT));
    setLastResult(item);
    if (!bulkMode) setScreen("result");
  };

  const scanGallery = async () => {
    const permissionResult =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permissionResult.granted) {
      Alert.alert(
        t("Gallery permission needed", "गैलरी अनुमति चाहिए"),
        t("Allow photo access.", "फोटो की अनुमति दें।")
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
        picked.assets[0].uri, FORMATS
      );
      if (!results.length) {
        Alert.alert(
          t("No code found", "कोई कोड नहीं मिला"),
          t("Try a clearer image.", "साफ फोटो चुनें।")
        );
        return;
      }
      await addResult(results[0].data, results[0].type || "image");
    } catch (e) {
      Alert.alert(t("Could not scan image", "फोटो स्कैन नहीं हुई"), String(e?.message || e));
    }
  };

  const copyResult = async value => {
    try {
      await Clipboard.setStringAsync(String(value ?? ""));
      Alert.alert(t("Copied", "कॉपी हो गया"), t("Text copied.", "टेक्स्ट कॉपी हो गया।"));
    } catch (e) {
      Alert.alert(t("Copy failed", "कॉपी नहीं हुआ"), String(e?.message || e));
    }
  };

  const shareResult = async value => {
    try {
      await Share.share({
        message: String(value ?? ""),
        title: t("Scan result", "स्कैन रिजल्ट")
      });
    } catch (e) {
      Alert.alert(t("Share failed", "शेयर नहीं हुआ"), String(e?.message || e));
    }
  };

  const openResult = value => {
    if (!isWebLink(value)) {
      Alert.alert(t("Not a web link", "यह वेब लिंक नहीं है"), value);
      return;
    }
    Alert.alert(
      t("Open website?", "वेबसाइट खोलें?"),
      t("Only open links you trust.", "केवल भरोसेमंद लिंक खोलें।"),
      [
        { text: t("Cancel", "रद्द करें"), style: "cancel" },
        { text: t("Open", "खोलें"), onPress: () => Linking.openURL(value).catch(() => {}) }
      ]
    );
  };

  const startPdf = items => {
    if (!items?.length) {
      Alert.alert(t("No scans", "कोई स्कैन नहीं"), t("Nothing to export.", "PDF के लिए कुछ नहीं है।"));
      return;
    }
    setPdfItems(items);
    setPdfName(`scanpro-${Date.now()}`);
    setPdfModal(true);
  };

  const savePdfInternally = async (sourceUri, name) => {
    const folder = FileSystem.documentDirectory + "ScanProPDFs/";
    await FileSystem.makeDirectoryAsync(folder, { intermediates: true }).catch(() => {});
    const destination = folder + name + ".pdf";
    await FileSystem.copyAsync({ from: sourceUri, to: destination });

    const entry = {
      id: `${Date.now()}`,
      name: name + ".pdf",
      uri: destination,
      createdAt: new Date().toISOString()
    };
    await savePdfList([entry, ...savedPdfs]);
    return destination;
  };

  const createPdf = async () => {
    const cleanName = pdfName.trim().replace(/[\\/:*?"<>|]/g, "-");
    if (!cleanName) {
      Alert.alert(t("Enter PDF name", "PDF का नाम लिखें"));
      return;
    }

    try {
      const rows = pdfItems.map((item, index) => `
        <section class="item">
          <b>${index + 1}. ${escapeHtml(String(item.type || "SCAN").toUpperCase())}</b>
          <div class="date">${escapeHtml(dateLabel(item.createdAt))}</div>
          <div class="value">${escapeHtml(item.value)}</div>
        </section>
      `).join("");

      const html = `
        <!DOCTYPE html><html><head><meta charset="utf-8"/>
        <style>
          body{font-family:Arial,"Noto Sans Devanagari",sans-serif;padding:24px;color:#18345E}
          h1{color:#174A9C}.item{border:1px solid #DCE5F2;border-radius:10px;padding:14px;margin:12px 0;page-break-inside:avoid}
          .date{font-size:11px;color:#8190A5;margin-top:5px}
          .value{font-size:14px;margin-top:12px;line-height:1.6;overflow-wrap:anywhere;white-space:pre-wrap}
        </style></head><body>
        <h1>ScanPro Scan Report</h1>
        <p>Total scans: ${pdfItems.length}</p>${rows}
        <footer>Generated by ScanPro</footer></body></html>`;

      const result = await Print.printToFileAsync({ html });
      const internalUri = await savePdfInternally(result.uri, cleanName);
      setPdfModal(false);

      Alert.alert(
        t("PDF saved", "PDF सेव हो गई"),
        t("Saved in ScanPro PDF Manager.", "ScanPro PDF Manager में सेव हो गई।"),
        [
          {
            text: t("Share PDF", "PDF शेयर करें"),
            onPress: async () => {
              if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(internalUri, { mimeType: "application/pdf" });
              }
            }
          },
          { text: t("Save to phone", "फोन में सेव करें"), onPress: () => savePdfToPhone(internalUri, cleanName) },
          { text: t("Close", "बंद करें"), style: "cancel" }
        ]
      );
    } catch (e) {
      setPdfModal(false);
      Alert.alert(t("PDF creation failed", "PDF नहीं बनी"), String(e?.message || e));
    }
  };

  const savePdfToPhone = async (sourceUri, fileName) => {
    try {
      const SAF = FileSystem.StorageAccessFramework;
      const permissionResult = await SAF.requestDirectoryPermissionsAsync();
      if (!permissionResult.granted) return;

      const base64 = await FileSystem.readAsStringAsync(sourceUri, {
        encoding: FileSystem.EncodingType.Base64
      });
      const destinationUri = await SAF.createFileAsync(
        permissionResult.directoryUri, `${fileName}.pdf`, "application/pdf"
      );
      await SAF.writeAsStringAsync(destinationUri, base64, {
        encoding: FileSystem.EncodingType.Base64
      });
      Alert.alert(t("PDF saved", "PDF सेव हो गई"), t("Saved to selected folder.", "चुने हुए फोल्डर में सेव हो गई।"));
    } catch (e) {
      Alert.alert(t("Save failed", "सेव नहीं हुआ"), String(e?.message || e));
    }
  };

    const openPdf = async item => {
    try {
      const contentUri = await FileSystem.getContentUriAsync(item.uri);
      await IntentLauncher.startActivityAsync(
        "android.intent.action.VIEW",
        {
          data: contentUri,
          type: "application/pdf",
          flags: 1
        }
      );
    } catch (e) {
      Alert.alert(
        t("Cannot open PDF", "PDF नहीं खुली"),
        String(e?.message || e)
      );
    }
  };
    const sharePdf = async item => {
    try {
      await Sharing.shareAsync(item.uri, {
        mimeType: "application/pdf"
      });
    } catch (e) {
      Alert.alert(
        t("Cannot share PDF", "PDF शेयर नहीं हुई"),
        String(e?.message || e)
      );
    }
  };
  const deletePdf = item => Alert.alert(
    t("Delete PDF?", "PDF डिलीट करें?"),
    item.name,
    [
      { text: t("Cancel", "रद्द करें"), style: "cancel" },
      {
        text: t("Delete", "डिलीट करें"),
        style: "destructive",
        onPress: async () => {
          await FileSystem.deleteAsync(item.uri, { idempotent: true }).catch(() => {});
          await savePdfList(savedPdfs.filter(pdf => pdf.id !== item.id));
        }
      }
    ]
  );

  const exportCsv = async () => {
    const quote = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [
      "Date,Type,Value",
      ...history.map(x => [quote(x.createdAt), quote(x.type), quote(x.value)].join(","))
    ].join("\n");

    const uri = FileSystem.cacheDirectory + "scanpro-history.csv";
    await FileSystem.writeAsStringAsync(uri, csv, {
      encoding: FileSystem.EncodingType.UTF8
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: "text/csv" });
    }
  };

  const clearHistory = () => Alert.alert(
    t("Clear scan history?", "स्कैन हिस्ट्री मिटाएँ?"),
    t("This removes saved scans from this phone.", "इस फोन से सेव स्कैन हट जाएँगे।"),
    [
      { text: t("Cancel", "रद्द करें"), style: "cancel" },
      { text: t("Clear", "मिटाएँ"), style: "destructive", onPress: () => saveHistory([]) }
    ]
  );

  const addBookPage = async () => {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"], quality: 1
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      setBookPages(old => [...old, result.assets[0]]);
    }
  };

  const addBookPagesFromGallery = async () => {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permissionResult.granted) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: 30,
      quality: 1
    });
    if (!result.canceled && result.assets?.length) {
      setBookPages(old => [...old, ...result.assets]);
    }
  };

  const recognizeBook = async () => {
    if (!bookPages.length) {
      Alert.alert(t("Add pages first", "पहले पेज जोड़ें"));
      return;
    }

    setBusy(true);
    try {
      const allText = [];
      for (let i = 0; i < bookPages.length; i++) {
        const uri = bookPages[i].uri;
        let devanagari = [];
        let latin = [];

        try {
          devanagari = await extractTextFromImage(uri, {
            script: TextRecognitionScript.DEVANAGARI
          });
        } catch (e) {
  console.error("Hindi OCR error:", e);
}

        try {
          latin = await extractTextFromImage(uri, {
            script: TextRecognitionScript.LATIN
          });
        } catch (e) {
  console.error("English OCR error:", e);
}

        const pageText = [...(devanagari || []), ...(latin || [])]
          .map(x => typeof x === "string" ? x : String(x?.text || ""))
          .filter(Boolean)
          .join("\n");

        allText.push(`--- ${t("Page", "पेज")} ${i + 1} ---\n${pageText}`);
      }

      setOcrText(allText.join("\n\n"));
      setScreen("ocrResult");
    } catch (e) {
      Alert.alert(t("OCR failed", "टेक्स्ट नहीं पढ़ा जा सका"), String(e?.message || e));
    } finally {
      setBusy(false);
    }
  };

  const createBookPdf = async () => {
    if (!bookPages.length) return;

    setBusy(true);
    try {
      const pageHtml = [];
      for (let i = 0; i < bookPages.length; i++) {
        const base64 = await FileSystem.readAsStringAsync(bookPages[i].uri, {
          encoding: FileSystem.EncodingType.Base64
        });
        const mime = bookPages[i].mimeType || "image/jpeg";
        pageHtml.push(`
          <section class="page">
            <h3>${t("Page", "पेज")} ${i + 1}</h3>
            <img src="data:${mime};base64,${base64}" />
          </section>
        `);
      }

      const html = `
        <!DOCTYPE html><html><head><meta charset="utf-8"/>
        <style>
          body{font-family:Arial,"Noto Sans Devanagari",sans-serif;padding:18px;color:#17345F}
          h1{color:#174A9C}img{width:100%;height:auto;object-fit:contain}
          .page{page-break-after:always;margin-bottom:20px}
          .ocr{white-space:pre-wrap;line-height:1.6;font-size:13px}
        </style></head><body>
        <h1>ScanPro Book Scanner</h1>
        ${pageHtml.join("")}
        <h2>Recognized Text</h2>
        <div class="ocr">${escapeHtml(ocrText)}</div>
        </body></html>`;

      const result = await Print.printToFileAsync({ html });
      const name = `scanpro-book-${Date.now()}`;
      const internalUri = await savePdfInternally(result.uri, name);
      Alert.alert(
        t("Book PDF saved", "बुक PDF सेव हो गई"),
        t("Your pages and recognized text were saved in PDF Manager.", "पेज और पहचाना गया टेक्स्ट PDF Manager में सेव हो गया।"),
        [
          {
            text: t("Share", "शेयर"),
            onPress: async () => {
              if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(internalUri, { mimeType: "application/pdf" });
              }
            }
          },
          { text: t("Close", "बंद करें"), style: "cancel" }
        ]
      );
    } catch (e) {
      Alert.alert(t("PDF creation failed", "PDF नहीं बनी"), String(e?.message || e));
    } finally {
      setBusy(false);
    }
  };

  const toggleLanguage = () => setLanguage(v => v === "en" ? "hi" : "en");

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
      <Text style={[styles.actionTitle, accent && styles.white]}>{title}</Text>
      {!!subtitle && (
        <Text style={[styles.actionSub, accent && styles.whiteMuted]}>{subtitle}</Text>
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
            {t("Point your camera at a QR code or barcode.", "कैमरा QR कोड या बारकोड की ओर रखें।")}
          </Text>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => setBulkMode(v => !v)}>
            <Text style={styles.secondaryText}>
              {bulkMode ? t("Bulk mode: ON", "बल्क मोड: चालू") : t("Enable bulk scanning", "बल्क स्कैनिंग चालू करें")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.textBtn} onPress={() => setScreen("home")}>
            <Text style={styles.link}>{t("Done", "पूरा हुआ")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {screen === "home" && <>
            <View style={styles.topline}>
              <View>
                <Text style={styles.brand}>ScanPro</Text>
                <Text style={styles.tagline}>Smart Document Scanner</Text>
              </View>
              <TouchableOpacity onPress={toggleLanguage} style={styles.languagePill}>
                <Text style={styles.languageText}>{hi ? "EN" : "हिंदी"}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.hero}>
              <Text style={styles.heroIcon}>▦</Text>
              <Text style={styles.heroTitle}>{t("One scanner for everyday", "हर दिन के लिए एक स्कैनर")}</Text>
              <Text style={styles.heroSub}>
                {t("QR codes, barcodes, books and documents.", "QR कोड, बारकोड, किताबें और दस्तावेज़।")}
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={requestCamera}>
                <Text style={styles.primaryText}>{t("Start scanning", "स्कैन शुरू करें")}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.grid}>
              <Action title={t("Scan from gallery", "गैलरी से स्कैन")} subtitle={t("QR / Barcode", "QR / बारकोड")} onPress={scanGallery} />
              <Action title={t("Scan history", "स्कैन हिस्ट्री")} subtitle={`${history.length} ${t("saved scans", "सेव स्कैन")}`} onPress={() => setScreen("history")} />
            </View>

            <View style={styles.grid}>
              <Action title={t("Book Scanner + OCR", "बुक स्कैनर + OCR")} subtitle={t("Multi-page Hindi / English", "कई पेज हिंदी / अंग्रेज़ी")} onPress={() => setScreen("book")} accent />
              <Action title={t("Saved PDFs", "सेव PDF")} subtitle={`${savedPdfs.length} ${t("PDF files", "PDF फाइलें")}`} onPress={() => setScreen("pdfManager")} />
            </View>

            <View style={styles.adBox}>
              <Text style={styles.adLabel}>Advertisement</Text>
              <BannerAd
                unitId={BANNER_ID}
                size={BannerAdSize.BANNER}
                requestOptions={{ requestNonPersonalizedAdsOnly: true }}
                onAdFailedToLoad={error => console.log("Ad failed:", error)}
              />
            </View>

            <Text style={styles.privacy}>
              {t("Your scan history stays on this device.", "आपकी स्कैन हिस्ट्री इसी फोन में रहती है।")}
            </Text>
          </>}

          {screen === "history" && <>
            <Header title={t("Scan history", "स्कैन हिस्ट्री")} />
            <View style={styles.row}>
              <TouchableOpacity onPress={exportCsv}><Text style={styles.link}>{t("Export CSV", "CSV एक्सपोर्ट")}</Text></TouchableOpacity>
              <TouchableOpacity onPress={clearHistory}><Text style={styles.danger}>{t("Clear all", "सब मिटाएँ")}</Text></TouchableOpacity>
            </View>
            {history.length > 0 && (
              <TouchableOpacity style={styles.pdfAllBtn} onPress={() => startPdf(history)}>
                <Text style={styles.pdfAllText}>{t("Create PDF of all scans", "सभी स्कैन की PDF बनाएँ")}</Text>
              </TouchableOpacity>
            )}
            {history.length === 0 ? (
              <Text style={styles.empty}>{t("No scans yet.", "अभी कोई स्कैन नहीं है।")}</Text>
            ) : history.map(item => (
              <View key={item.id} style={styles.historyItem}>
                <Text style={styles.historyType}>{String(item.type).toUpperCase()} · {dateLabel(item.createdAt)}</Text>
                <Text selectable style={styles.historyValue}>{item.value}</Text>
                <View style={styles.row}>
                  <TouchableOpacity onPress={() => copyResult(item.value)}><Text style={styles.link}>{t("Copy", "कॉपी")}</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => shareResult(item.value)}><Text style={styles.link}>{t("Share", "शेयर")}</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => startPdf([item])}><Text style={styles.link}>PDF</Text></TouchableOpacity>
                  {isWebLink(item.value) && <TouchableOpacity onPress={() => openResult(item.value)}><Text style={styles.link}>{t("Open", "खोलें")}</Text></TouchableOpacity>}
                </View>
              </View>
            ))}
          </>}

          {screen === "result" && lastResult && <>
            <Header title={t("Scan result", "स्कैन रिजल्ट")} />
            <View style={styles.resultCard}>
              <Text style={styles.resultLabel}>{String(lastResult.type).toUpperCase()}</Text>
              <Text selectable style={styles.resultValue}>{lastResult.value}</Text>
              <View style={styles.grid}>
                <Action title={t("Copy", "कॉपी")} onPress={() => copyResult(lastResult.value)} />
                <Action title={t("Share", "शेयर")} onPress={() => shareResult(lastResult.value)} />
              </View>
              <TouchableOpacity style={styles.pdfAllBtn} onPress={() => startPdf([lastResult])}>
                <Text style={styles.pdfAllText}>{t("Create PDF", "PDF बनाएँ")}</Text>
              </TouchableOpacity>
              {isWebLink(lastResult.value) && (
                <TouchableOpacity style={styles.primaryBtn} onPress={() => openResult(lastResult.value)}>
                  <Text style={styles.primaryText}>{t("Open link safely", "लिंक खोलें")}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setScreen("scanner")}>
                <Text style={styles.secondaryText}>{t("Scan next", "अगला स्कैन")}</Text>
              </TouchableOpacity>
            </View>
          </>}

          {screen === "book" && <>
            <Header title={t("Book Scanner + OCR", "बुक स्कैनर + OCR")} />
            <View style={styles.hero}>
              <Text style={styles.heroTitle}>{t("Scan book pages", "किताब के पेज स्कैन करें")}</Text>
              <Text style={styles.heroSub}>{t("Add multiple pages, recognize Hindi and English text, then create a PDF.", "कई पेज जोड़ें, हिंदी और अंग्रेज़ी टेक्स्ट पहचानें और PDF बनाएँ।")}</Text>
            </View>
            <View style={styles.grid}>
              <Action title={t("Take page photo", "पेज की फोटो लें")} onPress={addBookPage} />
              <Action title={t("Add from gallery", "गैलरी से जोड़ें")} onPress={addBookPagesFromGallery} />
            </View>
            <Text style={styles.sectionTitle}>{t("Pages added", "जोड़े गए पेज")}: {bookPages.length}</Text>
            <View style={styles.pageGrid}>
              {bookPages.map((page, index) => (
                <View key={`${page.uri}-${index}`} style={styles.pageThumb}>
                  <Image source={{ uri: page.uri }} style={styles.pageImage} />
                  <Text style={styles.pageNumber}>{index + 1}</Text>
                  <TouchableOpacity onPress={() => setBookPages(old => old.filter((_, i) => i !== index))}>
                    <Text style={styles.danger}>{t("Remove", "हटाएँ")}</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
            <TouchableOpacity style={styles.primaryBtn} disabled={busy || !bookPages.length} onPress={recognizeBook}>
              {busy ? <ActivityIndicator color="#174A9C" /> : <Text style={styles.primaryText}>{t("Recognize Hindi + English text", "हिंदी + अंग्रेज़ी टेक्स्ट पहचानें")}</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.pdfAllBtn} disabled={busy || !bookPages.length} onPress={createBookPdf}>
              <Text style={styles.pdfAllText}>{t("Create pages + text PDF", "पेज + टेक्स्ट PDF बनाएँ")}</Text>
            </TouchableOpacity>
          </>}

          {screen === "ocrResult" && <>
            <Header title={t("Recognized text", "पहचाना गया टेक्स्ट")} />
            <View style={styles.resultCard}>
              <Text selectable style={styles.ocrText}>{ocrText || t("No text found.", "कोई टेक्स्ट नहीं मिला।")}</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => copyResult(ocrText)}>
                <Text style={styles.primaryText}>{t("Copy recognized text", "पहचाना टेक्स्ट कॉपी करें")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.pdfAllBtn} onPress={createBookPdf}>
                <Text style={styles.pdfAllText}>{t("Create book PDF", "बुक PDF बनाएँ")}</Text>
              </TouchableOpacity>
            </View>
          </>}

          {screen === "pdfManager" && <>
            <Header title={t("Saved PDFs", "सेव PDF")} />
            <Text style={styles.sectionTitle}>{t("All PDFs created in ScanPro", "ScanPro में बनाई गई सभी PDF")}</Text>
            {savedPdfs.length === 0 ? (
              <Text style={styles.empty}>{t("No saved PDFs yet.", "अभी कोई PDF सेव नहीं है।")}</Text>
            ) : savedPdfs.map(item => (
              <View key={item.id} style={styles.historyItem}>
                <Text style={styles.historyValue}>{item.name}</Text>
                <Text style={styles.historyType}>{dateLabel(item.createdAt)}</Text>
                <View style={styles.row}>
               <TouchableOpacity onPress={() => openPdf(item)}>
  <Text style={styles.link}>{t("Open", "खोलें")}</Text>
</TouchableOpacity>

<TouchableOpacity onPress={() => sharePdf(item)}>
  <Text style={styles.link}>{t("Share", "शेयर")}</Text>
</TouchableOpacity>

<TouchableOpacity onPress={() => deletePdf(item)}>
  <Text style={styles.danger}>{t("Delete", "डिलीट")}</Text>
</TouchableOpacity> 
              </View>
              </View>
            ))}
          </>}
        </ScrollView>
      )}

      <Modal visible={pdfModal} transparent animationType="fade" onRequestClose={() => setPdfModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.pdfModalCard}>
            <Text style={styles.pdfModalTitle}>{t("Create PDF", "PDF बनाएँ")}</Text>
            <Text style={styles.pdfModalSub}>{t(`${pdfItems.length} scan(s) will be added.`, `इस PDF में ${pdfItems.length} स्कैन जुड़ेंगे।`)}</Text>
            <TextInput
              style={styles.pdfInput}
              value={pdfName}
              onChangeText={setPdfName}
              placeholder={t("Enter PDF file name", "PDF का नाम लिखें")}
              autoCapitalize="none"
              selectTextOnFocus
            />
            <View style={styles.pdfModalActions}>
              <TouchableOpacity style={styles.pdfCancelBtn} onPress={() => setPdfModal(false)}>
                <Text style={styles.pdfCancelText}>{t("Cancel", "रद्द करें")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.pdfCreateBtn} onPress={createPdf}>
                <Text style={styles.pdfCreateText}>{t("Create PDF", "PDF बनाएँ")}</Text>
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
  topline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 24, marginTop: 12 },
  brand: { fontSize: 30, fontWeight: "900", color: "#123B83", letterSpacing: -0.8 },
  tagline: { color: "#6D7890", marginTop: 2, fontSize: 13 },
  languagePill: { backgroundColor: "#E5EDFC", borderRadius: 20, paddingVertical: 9, paddingHorizontal: 14 },
  languageText: { color: "#17458F", fontWeight: "800" },
  hero: { backgroundColor: "#174A9C", borderRadius: 24, padding: 22, alignItems: "center", marginBottom: 16 },
  heroIcon: { color: "#FFFFFF", fontSize: 52, fontWeight: "300" },
  heroTitle: { color: "#FFFFFF", fontSize: 21, fontWeight: "800", textAlign: "center", marginTop: 8 },
  heroSub: { color: "#D8E6FF", fontSize: 14, textAlign: "center", lineHeight: 21, marginTop: 8, marginBottom: 18 },
  primaryBtn: { backgroundColor: "#FFFFFF", borderRadius: 14, paddingVertical: 14, paddingHorizontal: 22, alignItems: "center", width: "100%", marginTop: 10 },
  primaryText: { color: "#174A9C", fontWeight: "900", fontSize: 15 },
  grid: { flexDirection: "row", gap: 12, marginBottom: 12 },
  action: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 18, padding: 17, marginBottom: 12, borderWidth: 1, borderColor: "#E5EBF5" },
  actionAccent: { backgroundColor: "#102F65", borderColor: "#102F65" },
  actionTitle: { color: "#17345F", fontSize: 15, fontWeight: "800" },
  actionSub: { color: "#78859A", fontSize: 12, marginTop: 6, lineHeight: 17 },
  white: { color: "#FFFFFF" },
  whiteMuted: { color: "#D4E2FA" },
  privacy: { color: "#7B8799", fontSize: 12, textAlign: "center", lineHeight: 18, marginTop: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 20, paddingTop: 8 },
  back: { color: "#174A9C", fontSize: 32, width: 35 },
  headerTitle: { flex: 1, color: "#17345F", fontWeight: "900", fontSize: 20 },
  lang: { color: "#174A9C", fontWeight: "800" },
  scannerScreen: { flex: 1, padding: 18 },
  cameraWrap: { flex: 1, minHeight: 360, overflow: "hidden", borderRadius: 24, backgroundColor: "#172B49" },
  scanFrame: { position: "absolute", width: 230, height: 230, borderWidth: 3, borderColor: "#FFFFFF", borderRadius: 22, alignSelf: "center", top: "22%" },
  hint: { color: "#68768D", textAlign: "center", marginVertical: 14 },
  secondaryBtn: { backgroundColor: "#E5EDFC", padding: 14, borderRadius: 14, alignItems: "center", marginTop: 10 },
  secondaryText: { color: "#174A9C", fontWeight: "800" },
  textBtn: { alignItems: "center", padding: 15 },
  link: { color: "#1B58B5", fontWeight: "800", paddingVertical: 8, paddingRight: 16 },
  danger: { color: "#B43A42", fontWeight: "800", paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  empty: { textAlign: "center", color: "#8290A4", padding: 40 },
  historyItem: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 15, marginBottom: 10, borderWidth: 1, borderColor: "#E5EBF5" },
  historyType: { color: "#8190A5", fontSize: 10, fontWeight: "800", marginBottom: 7 },
  historyValue: { color: "#18345E", fontSize: 15, lineHeight: 21 },
  resultCard: { backgroundColor: "#FFFFFF", borderRadius: 22, padding: 20, borderWidth: 1, borderColor: "#E5EBF5" },
  resultLabel: { color: "#8290A4", fontWeight: "800", fontSize: 11 },
  resultValue: { color: "#16365F", fontSize: 19, fontWeight: "700", marginVertical: 18 },
  pdfAllBtn: { backgroundColor: "#174A9C", borderRadius: 14, padding: 14, alignItems: "center", marginTop: 12, marginBottom: 14 },
  pdfAllText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: 22 },
  pdfModalCard: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 20 },
  pdfModalTitle: { color: "#17345F", fontSize: 21, fontWeight: "900" },
  pdfModalSub: { color: "#78859A", fontSize: 13, marginTop: 8, marginBottom: 16 },
  pdfInput: { borderWidth: 1, borderColor: "#DCE5F2", borderRadius: 12, padding: 13, color: "#17345F", fontSize: 15 },
  pdfModalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 18 },
  pdfCancelBtn: { padding: 12, borderRadius: 10, backgroundColor: "#E5EDFC" },
  pdfCancelText: { color: "#174A9C", fontWeight: "800" },
  pdfCreateBtn: { padding: 12, borderRadius: 10, backgroundColor: "#174A9C" },
  pdfCreateText: { color: "#FFFFFF", fontWeight: "800" },
  adBox: { alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 12, padding: 8, marginTop: 8, borderWidth: 1, borderColor: "#E5EBF5" },
  adLabel: { fontSize: 9, color: "#8A96A8", marginBottom: 4 },
  sectionTitle: { color: "#17345F", fontSize: 16, fontWeight: "800", marginVertical: 12 },
  pageGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 },
  pageThumb: { width: "30%", backgroundColor: "#FFFFFF", padding: 6, borderRadius: 10, borderWidth: 1, borderColor: "#DCE5F2" },
  pageImage: { width: "100%", height: 105, resizeMode: "cover", borderRadius: 6 },
  pageNumber: { color: "#174A9C", fontWeight: "800", textAlign: "center", marginTop: 4 },
  ocrText: { color: "#18345E", fontSize: 15, lineHeight: 23, marginBottom: 15 }
});
