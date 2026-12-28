#!/usr/bin/env bash
# Build and sign the Android app with Ubuntu's Android tools (no Google SDK download needed):
#   apt-get install aapt apksigner zipalign dalvik-exchange
# usage: ANDROID_JAR=<robolectric android-all 14 jar> KS=<keystore> KS_PASS=<password> android/build.sh <versionCode> <versionName>
# Writes dist/Bitches.apk and dist/version.json; publish both to lostak/powder-report bitches-dice/.
set -euo pipefail
cd "$(dirname "$0")/.."
VC="$1"; VN="$2"; W=build; OUT="${OUT:-dist}"; rm -rf $W "$OUT"; mkdir -p $W/{assets/www,gen,classes} "$OUT"
node build.mjs; cp www/* $W/assets/www/
cp android/AndroidManifest.xml $W/
# test builds only: UPDATE_BASE=http://10.0.2.2:8765 points the updater at a local server
URL="${UPDATE_BASE:-https://raw.githubusercontent.com/lostak/powder-report/main/bitches-dice}"
[ -z "${UPDATE_BASE:-}" ] || sed -i "s#https://raw[^\"]*/version.json#$URL/version.json#; s#<application#<application android:usesCleartextTraffic=\"true\"#" $W/AndroidManifest.xml
aapt2 compile --dir android/res -o $W/res.zip
aapt2 link -o $W/app.apk -I "$ANDROID_JAR" --manifest $W/AndroidManifest.xml -A $W/assets --java $W/gen \
  --min-sdk-version 26 --target-sdk-version 35 --version-code "$VC" --version-name "$VN" $W/res.zip
javac -nowarn -Xlint:-options --release 8 -encoding UTF-8 -d $W/classes -cp "$ANDROID_JAR" $(find android/src $W/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=$W/classes.dex $W/classes
(cd $W && zip -q app.apk classes.dex)
zipalign -f -p 4 $W/app.apk $W/aligned.apk
apksigner sign --ks "$KS" --ks-pass "pass:$KS_PASS" --v4-signing-enabled false --out "$OUT/Bitches.apk" $W/aligned.apk
apksigner verify --min-sdk-version 26 --print-certs "$OUT/Bitches.apk"
echo "{\"versionCode\":$VC,\"versionName\":\"$VN\",\"url\":\"$URL/Bitches.apk\",\"sha256\":\"$(sha256sum "$OUT/Bitches.apk" | cut -d' ' -f1)\"}" > "$OUT/version.json"
