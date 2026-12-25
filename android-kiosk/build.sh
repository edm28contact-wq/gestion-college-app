#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Android SDK requis}}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
OUT="$PWD/build"
rm -rf "$OUT"; mkdir -p "$OUT/classes" "$OUT/dex" "$OUT/dist" "$OUT/test" "$OUT/assets/tablet"
javac --release 8 -encoding UTF-8 -d "$OUT/test" src/fr/chambertin/temperatures/PasswordKdf.java test/fr/chambertin/temperatures/PasswordKdfTest.java
java -cp "$OUT/test" fr.chambertin.temperatures.PasswordKdfTest
javac --release 8 -encoding UTF-8 -d "$OUT/test" src/fr/chambertin/temperatures/TabletApiPolicy.java test/fr/chambertin/temperatures/TabletApiPolicyTest.java
java -cp "$OUT/test" fr.chambertin.temperatures.TabletApiPolicyTest
javac --release 8 -encoding UTF-8 -d "$OUT/test" src/fr/chambertin/temperatures/PowerPlan.java test/fr/chambertin/temperatures/PowerPlanTest.java
java -cp "$OUT/test" fr.chambertin.temperatures.PowerPlanTest
for asset in index.html core.js style.css manifest.webmanifest icon-192.png icon-512.png alarme.mp3; do
  cp "../cuisine/tablette/$asset" "$OUT/assets/tablet/$asset"
done
cp app-native.js "$OUT/assets/tablet/app.js"
"$BT/aapt2" compile --dir res -o "$OUT/resources.zip"
"$BT/aapt2" link -I "$PLATFORM" --manifest AndroidManifest.xml --version-code 7 --version-name 1.6 --min-sdk-version 23 --target-sdk-version 35 -A "$OUT/assets" -o "$OUT/unsigned-raw.apk" "$OUT/resources.zip"
javac --release 8 -encoding UTF-8 -classpath "$PLATFORM" -d "$OUT/classes" $(find src -name '*.java')
"$BT/d8" --min-api 23 --lib "$PLATFORM" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex"; zip -q -j "$OUT/unsigned-raw.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/unsigned-raw.apk" "$OUT/dist/Chambertin_Temperatures_unsigned.apk"
cp "$BT/lib/apksigner.jar" "$OUT/dist/apksigner.jar"
"$BT/zipalign" -c -v 4 "$OUT/dist/Chambertin_Temperatures_unsigned.apk"
