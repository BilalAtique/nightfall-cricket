#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BT="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-35/android.jar"
if [[ -x /usr/libexec/java_home ]]; then export JAVA_HOME="$(/usr/libexec/java_home -v 17)"; export PATH="$JAVA_HOME/bin:$PATH"; fi
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT
mkdir -p "$BUILD"/{classes,dex,assets}
cp dist/index.html "$BUILD/assets/"
"$BT/aapt2" compile --dir android/res -o "$BUILD/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest android/AndroidManifest.xml -A "$BUILD/assets" -o "$BUILD/base.apk" "$BUILD/res.zip"
javac --release 8 -classpath "$JAR" -d "$BUILD/classes" android/GameActivity.java
"$BT/d8" --min-api 26 --lib "$JAR" --output "$BUILD/dex" "$BUILD"/classes/games/nightfall/cricket/*.class
(cd "$BUILD/dex" && zip -q "$BUILD/base.apk" classes.dex)
"$BT/zipalign" -f 4 "$BUILD/base.apk" "$BUILD/aligned.apk"
KEY="$HOME/.android/debug.keystore"
if [[ ! -f "$KEY" ]]; then
  mkdir -p "$HOME/.android"
  keytool -genkeypair -keystore "$KEY" -storepass android -alias androiddebugkey -keypass android -keyalg RSA -validity 10000 -dname 'CN=Android Debug,O=Android,C=US'
fi
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias androiddebugkey --ks-pass pass:android --out dist/Nightfall-Cricket.apk "$BUILD/aligned.apk"
"$BT/apksigner" verify --verbose dist/Nightfall-Cricket.apk
