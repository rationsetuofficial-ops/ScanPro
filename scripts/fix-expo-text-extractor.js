
const fs = require("fs");
const path = require("path");

const filePath = path.join(
  __dirname,
  "..",
  "node_modules",
  "@zhanziyang",
  "expo-text-extractor",
  "android",
  "src",
  "main",
  "java",
  "expo",
  "modules",
  "textextractor",
  "ExpoTextExtractorModule.kt"
);

if (!fs.existsSync(filePath)) {
  throw new Error("OCR Kotlin source file not found.");
}

let source = fs.readFileSync(filePath, "utf8");

if (
  source.includes("OnDestroy {") &&
  source.includes("latinRecognizerDelegate")
) {
  console.log("OCR lifecycle fix already applied.");
  process.exit(0);
}

const names = [
  "latinRecognizer",
  "chineseRecognizer",
  "devanagariRecognizer",
  "japaneseRecognizer",
  "koreanRecognizer"
];

let converted = 0;

const lazyPattern =
  /  private val (latinRecognizer|chineseRecognizer|devanagariRecognizer|japaneseRecognizer|koreanRecognizer) by lazy \{([\s\S]*?)\n  \}/g;

source = source.replace(lazyPattern, (match, name, body) => {
  converted++;

  return (
    `  private val ${name}Delegate = lazy {${body}\n  }\n` +
    `  private val ${name} by ${name}Delegate`
  );
});

if (converted !== 5) {
  throw new Error(
    `Expected 5 recognizers, found ${converted}. No file saved.`
  );
}

const oldLifecycle =
  /\n  \/\*\*\n   \* Clean up recognizers when the module is destroyed\.\n   \*\/\n  override fun onDestroy\(\) \{[\s\S]*?\n  \}\n(?=\})/;

if (!oldLifecycle.test(source)) {
  throw new Error(
    "Original onDestroy method not found. No file saved."
  );
}

source = source.replace(oldLifecycle, "\n");

const marker = '    Name("ExpoTextExtractor")';

if (!source.includes(marker)) {
  throw new Error("Expo module definition not found.");
}

const destroyBlock = `
    OnDestroy {
      if (latinRecognizerDelegate.isInitialized()) {
        runCatching { latinRecognizerDelegate.value.close() }
      }
      if (chineseRecognizerDelegate.isInitialized()) {
        runCatching { chineseRecognizerDelegate.value.close() }
      }
      if (devanagariRecognizerDelegate.isInitialized()) {
        runCatching { devanagariRecognizerDelegate.value.close() }
      }
      if (japaneseRecognizerDelegate.isInitialized()) {
        runCatching { japaneseRecognizerDelegate.value.close() }
      }
      if (koreanRecognizerDelegate.isInitialized()) {
        runCatching { koreanRecognizerDelegate.value.close() }
      }
    }
`;

source = source.replace(marker, marker + destroyBlock);

fs.writeFileSync(filePath, source, "utf8");

console.log("OCR lifecycle fix applied successfully.");
