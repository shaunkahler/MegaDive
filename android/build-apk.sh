#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${ANDROID_JAR:?Set ANDROID_JAR to Android 35 android.jar}"
: "${BUILD_TOOLS:?Set BUILD_TOOLS to Android 35 build-tools directory}"
: "${ECJ_JAR:?Set ECJ_JAR to Eclipse ECJ 3.38+ compiler jar}"
WORK="${BUILD_WORK:-$ROOT/android/build}"
OUT="${1:-$WORK/MegaDive-Spatial-Browser.apk}"
mkdir -p "$WORK" "$(dirname "$OUT")"
rm -rf "$WORK/classes" "$WORK/dex"
mkdir -p "$WORK/classes" "$WORK/dex"
java -jar "$ECJ_JAR" -1.8 -proc:none -warn:none -classpath "$ANDROID_JAR" -d "$WORK/classes" "$ROOT"/android/src/main/java/xr/megadive/browser/*.java
mapfile -t CLASSES < <(find "$WORK/classes" -name '*.class')
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$WORK/dex" "${CLASSES[@]}"
"$BUILD_TOOLS/aapt2" compile --dir "$ROOT/android/src/main/res" -o "$WORK/resources.zip"
"$BUILD_TOOLS/aapt2" link -o "$WORK/unsigned.apk" -I "$ANDROID_JAR" --manifest "$ROOT/android/src/main/AndroidManifest.xml" -A "$ROOT/dist" "$WORK/resources.zip"
(cd "$WORK/dex" && zip -q -j "$WORK/unsigned.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -f 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
KEYSTORE="${MEGADIVE_KEYSTORE:-$WORK/debug.keystore}"
if [[ ! -f "$KEYSTORE" ]]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=MegaDive Development,O=MegaDive,C=US' >/dev/null 2>&1
fi
"$BUILD_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out "$OUT" "$WORK/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose "$OUT"
"$BUILD_TOOLS/aapt2" dump badging "$OUT" | head -15
