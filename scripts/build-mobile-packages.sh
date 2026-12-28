#!/usr/bin/env bash
set -euo pipefail

echo "=== Staging OneNetwork Mail Mobile Capacitor Build on /tmp/cap ==="
rm -rf /tmp/cap
mkdir -p /tmp/cap/dist
cp /project/mobile/package.json /tmp/cap/package.json
cp /project/mobile/capacitor.config.json /tmp/cap/capacitor.config.json
cp -r /project/out/mobile/* /tmp/cap/dist/
cp /project/build/icon.png /tmp/cap/icon.png

cd /tmp/cap
npm install --no-audit --no-fund

echo "=== Adding Capacitor Android & iOS Native Projects ==="
npx cap add android
npx cap add ios

echo "=== Patching AndroidManifest.xml (usesCleartextTraffic + versionName 2.0.0) ==="
node -e '
const fs = require("fs");
const manifestPath = "android/app/src/main/AndroidManifest.xml";
let m = fs.readFileSync(manifestPath, "utf8");
if (!m.includes("usesCleartextTraffic")) {
  m = m.replace("<application", "<application\n        android:usesCleartextTraffic=\"true\"");
}
fs.writeFileSync(manifestPath, m, "utf8");

const gradlePath = "android/app/build.gradle";
let g = fs.readFileSync(gradlePath, "utf8");
g = g.replace(/versionCode\s+\d+/, "versionCode 20000");
g = g.replace(/versionName\s+"[^"]+"/, "versionName \"2.0.0\"");
fs.writeFileSync(gradlePath, g, "utf8");
'

echo "=== Copying OneNetwork Mail Launcher Icons into Android & iOS ==="
for dir in android/app/src/main/res/mipmap-*; do
  if [ -d "$dir" ]; then
    cp /tmp/cap/icon.png "$dir/ic_launcher.png"
    cp /tmp/cap/icon.png "$dir/ic_launcher_round.png"
    cp /tmp/cap/icon.png "$dir/ic_launcher_foreground.png"
  fi
done
rm -rf android/app/src/main/res/mipmap-anydpi-v26

IOS_ICON_DIR="ios/App/App/Assets.xcassets/AppIcon.appiconset"
if [ -d "$IOS_ICON_DIR" ]; then
  cp /tmp/cap/icon.png "$IOS_ICON_DIR/AppIcon-512@2x.png"
fi

echo "=== Patching iOS Info.plist (NSAllowsLocalNetworking + version 2.0.0) ==="
node -e '
const fs = require("fs");
const plistPath = "ios/App/App/Info.plist";
let p = fs.readFileSync(plistPath, "utf8");
if (!p.includes("NSAppTransportSecurity")) {
  const ats = `\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n\t</dict>\n</dict>`;
  p = p.replace(/<\/dict>\s*<\/plist>/, ats + "\n</plist>");
}
p = p.replace(/(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]+(<\/string>)/, "$12.0.0$2");
p = p.replace(/(<key>CFBundleVersion<\/key>\s*<string>)[^<]+(<\/string>)/, "$120000$2");
if (!p.includes("NSHumanReadableCopyright")) {
  const copy = `\t<key>NSHumanReadableCopyright</key>\n\t<string>Copyright © 2026 Salman Yahya — OneNetwork Tech (Sweden)</string>\n</dict>`;
  p = p.replace(/<\/dict>\s*<\/plist>/, copy + "\n</plist>");
}
fs.writeFileSync(plistPath, p, "utf8");
'

echo "=== Syncing Web Bundle to Android & iOS ==="
npx cap sync

echo "=== Building Release Android APK via Gradle ==="
cd /tmp/cap/android
chmod +x gradlew
./gradlew assembleRelease --no-daemon

echo "=== Signing Release APK with OneNetwork Mail Community Keystore ==="
KEYSTORE="/tmp/cap/onenetwork-community.jks"
keytool -genkeypair -v \
  -keystore "$KEYSTORE" \
  -alias onenetwork \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass onenetwork2026 -keypass onenetwork2026 \
  -dname "CN=Salman Yahya, OU=OneNetwork Mail, O=OneNetwork Tech, L=Stockholm, ST=Stockholm, C=SE"

BUILD_TOOLS="$(ls -d "${ANDROID_HOME:-$ANDROID_SDK_ROOT}"/build-tools/* | sort -V | tail -n 1)"
UNSIGNED_APK="app/build/outputs/apk/release/app-release-unsigned.apk"
ALIGNED_APK="/tmp/cap/aligned.apk"
SIGNED_APK="/tmp/cap/OneNetwork-Mail-2.0.0-android.apk"

"$BUILD_TOOLS/zipalign" -v -p 4 "$UNSIGNED_APK" "$ALIGNED_APK"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias onenetwork \
  --ks-pass pass:onenetwork2026 \
  --key-pass pass:onenetwork2026 \
  --out "$SIGNED_APK" \
  "$ALIGNED_APK"

echo "=== Verifying Signed APK Signature ==="
"$BUILD_TOOLS/apksigner" verify --verbose "$SIGNED_APK"

echo "=== Packaging iOS Xcode Project Archive ==="
cd /tmp/cap
mkdir -p /project/release/OneNetwork-Mail-2.0.0/android /project/release/OneNetwork-Mail-2.0.0/iphone
cp "$SIGNED_APK" /project/release/OneNetwork-Mail-2.0.0/android/OneNetwork-Mail-2.0.0-android.apk

zip -qr /project/release/OneNetwork-Mail-2.0.0/iphone/OneNetwork-Mail-2.0.0-ios-xcode-project.zip \
  ios capacitor.config.json package.json dist

ls -lh /project/release/OneNetwork-Mail-2.0.0/android/OneNetwork-Mail-2.0.0-android.apk
ls -lh /project/release/OneNetwork-Mail-2.0.0/iphone/OneNetwork-Mail-2.0.0-ios-xcode-project.zip
echo "=== MOBILE PACKAGING COMPLETE ==="
