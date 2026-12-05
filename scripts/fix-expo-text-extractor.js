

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
const gradlePath = path.join(
  __dirname,
  "..",
  "node_modules",
  "@zhanziyang",
  "expo-text-extractor",
  "android",
  "build.gradle"
);

if (!fs.existsSync(gradlePath)) {
  throw new Error("OCR Android build.gradle not found.");
}

let gradleSource = fs.readFileSync(gradlePath, "utf8");

const replacements = [
  [
    "com.google.android.gms:play-services-mlkit-text-recognition:19.0.1",
    "com.google.mlkit:text-recognition:16.0.1"
  ],
  [
    "com.google.android.gms:play-services-mlkit-text-recognition-devanagari:16.0.1",
    "com.google.mlkit:text-recognition-devanagari:16.0.1"
  ]
];

let gradleChanged = false;

for (const [oldDep, newDep] of replacements) {
  if (gradleSource.includes(oldDep)) {
    gradleSource = gradleSource.replace(oldDep, newDep);
    gradleChanged = true;
  } else if (!gradleSource.includes(newDep)) {
    throw new Error("OCR dependency not found: " + oldDep);
  }
}

if (gradleChanged) {
  fs.writeFileSync(gradlePath, gradleSource, "utf8");
}
if (!fs.existsSync(filePath)) {
  throw new Error("OCR Kotlin source file not found.");
}

let source = fs.readFileSync(filePath, "utf8");
let changed = false;

const lifecycleApplied =
  source.includes("OnDestroy {") &&
  source.includes("latinRecognizerDelegate");

if (!lifecycleApplied) {
  const lazyPattern =
    /  private val (latinRecognizer|chineseRecognizer|devanagariRecognizer|japaneseRecognizer|koreanRecognizer) by lazy \{([\s\S]*?)\n  \}/g;

  let converted = 0;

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
  changed = true;
}

if (!source.includes('uriString.startsWith("file://")')) {
  const oldUriPattern =
    /val uri = if \(uriString\.startsWith\("content:\/\/"\)\) \{\s*Uri\.parse\(uriString\)\s*\} else \{\s*val file = File\(uriString\)\s*if \(!file\.exists\(\)\) \{\s*throw Exception\("File not found: \$uriString"\)\s*\}\s*Uri\.fromFile\(file\)\s*\}/;

  const newUriBlock = `val uri = if (
          uriString.startsWith("content://") ||
          uriString.startsWith("file://")
        ) {
          Uri.parse(uriString)
        } else {
          val file = File(uriString)
          if (!file.exists()) {
            throw Exception("File not found: $uriString")
          }
          Uri.fromFile(file)
        }`;

  if (!oldUriPattern.test(source)) {
    throw new Error(
      "Original URI code not found. No file saved."
    );
  }

  source = source.replace(oldUriPattern, newUriBlock);
  changed = true;
}

if (changed) {
  fs.writeFileSync(filePath, source, "utf8");
  console.log("OCR lifecycle and URI fixes applied successfully.");
} else {
  console.log("OCR lifecycle and URI fixes already applied.");
}
