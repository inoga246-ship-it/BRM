#!/bin/bash
# BRM Pace Manager APK ビルドスクリプト（Gradle不使用、Android SDK build-tools のみ）
# 前提: JAVA_HOME（JDK17）と ANDROID_SDK_ROOT が設定されていること
# 署名キーはリポジトリ外（$KEYSTORE）に置く。紛失すると更新インストールができなくなるので必ず保管すること。
set -euo pipefail

cd "$(dirname "$0")"
REPO_ROOT="$(cd .. && pwd)"
BUILD_DIR="$PWD/build"
ASSETS_DIR="$BUILD_DIR/assets"
KEYSTORE="${KEYSTORE:-$HOME/workspace/android-tools/brm-release.keystore}"
KEYSTORE_PASS_FILE="${KEYSTORE_PASS_FILE:-$HOME/workspace/android-tools/keystore-password.txt}"
VERSION_NAME="${VERSION_NAME:-1.0}"
OUTPUT_APK="${OUTPUT_APK:-$REPO_ROOT/BRM-Pace-v${VERSION_NAME}.apk}"

export PATH="$JAVA_HOME/bin:$PATH"
BUILD_TOOLS="$ANDROID_SDK_ROOT/build-tools/34.0.0"
ANDROID_JAR="$ANDROID_SDK_ROOT/platforms/android-34/android.jar"

rm -rf "$BUILD_DIR"
mkdir -p "$ASSETS_DIR" "$BUILD_DIR/classes" "$BUILD_DIR/compiled-res"

# --- Webアプリ本体を assets にコピー ---
cp "$REPO_ROOT/index.html" "$ASSETS_DIR/"
cp -r "$REPO_ROOT/css" "$REPO_ROOT/js" "$REPO_ROOT/icons" "$ASSETS_DIR/"
cp "$REPO_ROOT/manifest.json" "$ASSETS_DIR/"
# Cordova用スクリプト参照はAPKでは不要
sed -i '/cordova\.js/d' "$ASSETS_DIR/index.html"
# 過去イベント用のデフォルトデータ（淡路BRM0711）はAPKには含めない
cat > "$ASSETS_DIR/js/default-data.js" <<'EOF'
// APK版ではデフォルトデータを埋め込まない（初回は空の状態で起動する）
const DEFAULT_BACKUP_DATA = "PASTE_YOUR_BACKUP_JSON_HERE";
EOF

# アイコンはリポジトリの icons/icon-512.png を使う
mkdir -p res/mipmap-xxxhdpi
cp "$REPO_ROOT/icons/icon-512.png" res/mipmap-xxxhdpi/ic_launcher.png

# --- リソース・コンパイルとリンク ---
"$BUILD_TOOLS/aapt2" compile --dir res -o "$BUILD_DIR/compiled-res/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD_DIR/unsigned.apk" \
  --manifest AndroidManifest.xml \
  -I "$ANDROID_JAR" \
  -A "$ASSETS_DIR" \
  "$BUILD_DIR/compiled-res/res.zip"

# --- JavaコンパイルとDEX化 ---
find src -name '*.java' > "$BUILD_DIR/sources.txt"
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$ANDROID_JAR" \
  -d "$BUILD_DIR/classes" @"$BUILD_DIR/sources.txt" 2>/dev/null || \
javac -encoding UTF-8 --release 8 -classpath "$ANDROID_JAR" \
  -d "$BUILD_DIR/classes" @"$BUILD_DIR/sources.txt"
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 26 \
  --output "$BUILD_DIR" $(find "$BUILD_DIR/classes" -name '*.class')

# --- APKにDEXを追加して整列・署名 ---
cd "$BUILD_DIR"
zip -q unsigned.apk classes.dex
"$BUILD_TOOLS/zipalign" -f 4 unsigned.apk aligned.apk
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass "file:$KEYSTORE_PASS_FILE" \
  --key-pass "file:$KEYSTORE_PASS_FILE" \
  --out "$OUTPUT_APK" aligned.apk

"$BUILD_TOOLS/apksigner" verify --verbose "$OUTPUT_APK" | head -5 || true
"$BUILD_TOOLS/aapt2" dump badging "$OUTPUT_APK" | head -5 || true
echo "APK: $OUTPUT_APK"
