#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
SDK_DIR="/opt/android-sdk"
BUILD_TOOLS="$SDK_DIR/build-tools/35.0.0"
PLATFORM_JAR="$SDK_DIR/platforms/android-35/android.jar"

BUILD_DIR="$ANDROID_DIR/build"
DIST_DIR="$ANDROID_DIR/dist"
KEYSTORE="$ANDROID_DIR/bunker-release.jks"

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$BUILD_DIR/compiled_res" "$DIST_DIR"
mkdir -p "$ANDROID_DIR/res/mipmap-xxxhdpi" "$ANDROID_DIR/res/mipmap-xhdpi"

cp "$ROOT_DIR/public/icon-512.png" "$ANDROID_DIR/res/mipmap-xxxhdpi/ic_launcher.png"
cp "$ROOT_DIR/public/icon-192.png" "$ANDROID_DIR/res/mipmap-xhdpi/ic_launcher.png"

# 1. Compile Android resources
"$BUILD_TOOLS/aapt2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/compiled_res/res.zip"

# 2. Link resources and generate R.java + base APK
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD_DIR/unsigned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  --java "$BUILD_DIR/gen" \
  "$BUILD_DIR/compiled_res/res.zip"

# 3. Compile Java sources
javac --release 11 \
  -cp "$PLATFORM_JAR" \
  -d "$BUILD_DIR/classes" \
  "$BUILD_DIR/gen/com/bunker/app/R.java" \
  "$ANDROID_DIR/src/com/bunker/app/ScreenCaptureService.java" \
  "$ANDROID_DIR/src/com/bunker/app/MainActivity.java"

# 4. Convert .class to Dalvik bytecode (classes.dex)
"$BUILD_TOOLS/d8" \
  --min-api 24 \
  --lib "$PLATFORM_JAR" \
  --output "$BUILD_DIR/dex" \
  $(find "$BUILD_DIR/classes" -name '*.class')

# 5. Add classes.dex into unsigned.apk
(cd "$BUILD_DIR/dex" && zip -q -u "$BUILD_DIR/unsigned.apk" classes.dex)

# 6. Align APK
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

# 7. Generate signing keystore once if missing
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass bunker123456 \
    -keypass bunker123456 \
    -alias bunker \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Bunker, OU=App, O=Bunker, L=Istanbul, C=TR" >/dev/null 2>&1
fi

# 8. Sign APK (v1 + v2 + v3)
OUT_APK="$DIST_DIR/Bunker-v1.1.apk"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias bunker \
  --ks-pass pass:bunker123456 \
  --key-pass pass:bunker123456 \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify "$OUT_APK"
ls -lh "$OUT_APK"
