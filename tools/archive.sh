#!/bin/bash
# Review the commit before dispatch. Only this step has access to signing material.
set -euo pipefail
umask 077
[[ "$BUILD_NUMBER" =~ ^[1-9][0-9]{0,3}$ ]] || exit 2
: "${DISTRIBUTION_P12:?}" "${SIGNING_PASSWORD:?}" "${APPSTORE_PROFILE:?}" "${TRANSFER_CERTIFICATE:?}"
test -n "$RUNNER_TEMP"
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
job=$(mktemp -d "$RUNNER_TEMP/hola.XXXXXX")
chain="$job/signing.keychain-db"
profile=''
cleanup() {
  if [[ -n "$profile" ]]; then rm -f "$profile"; fi
  security delete-keychain "$chain" >/dev/null 2>&1 || true
  rm -rf "$job"
}
trap cleanup EXIT
printf '%s' "$DISTRIBUTION_P12" | base64 -D > "$job/dist.p12"
printf '%s' "$APPSTORE_PROFILE" | base64 -D > "$job/store.mobileprovision"
printf '%s' "$TRANSFER_CERTIFICATE" | base64 -D > "$job/recipient.der"
unset DISTRIBUTION_P12 APPSTORE_PROFILE TRANSFER_CERTIFICATE
ssl=$(command -v openssl)
for option in /opt/homebrew/opt/openssl@3/bin/openssl /usr/local/opt/openssl@3/bin/openssl; do
  if [[ -x "$option" ]]; then ssl="$option"; break; fi
done
"$ssl" version | grep -q '^OpenSSL 3\.' || { echo "OpenSSL 3 required for private transfer"; exit 2; }
"$ssl" x509 -inform DER -in "$job/recipient.der" -out "$job/recipient.pem"
"$ssl" x509 -in "$job/recipient.pem" -noout -checkend 1200 >/dev/null
security cms -D -i "$job/store.mobileprovision" -o "$job/profile.plist"
get() { /usr/libexec/PlistBuddy -c "Print :$1" "$job/profile.plist"; }
team=$(get TeamIdentifier:0)
uuid=$(get UUID)
provision=$(get Name)
bundle=io.github.iharc-jordan.holalocal
[[ "$team" = 5K4C3BUFMT && "$(get Entitlements:application-identifier)" = "$team.$bundle" ]]
[[ "$(get Entitlements:get-task-allow)" = false && "$provision" = 'Hola Local TestFlight' ]]
[[ "$uuid" =~ ^[A-Fa-f0-9-]{36}$ ]]
dir="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$dir"
test ! -e "$dir/$uuid.mobileprovision"
profile="$dir/$uuid.mobileprovision"
cp "$job/store.mobileprovision" "$profile"
pass=$("$ssl" rand -hex 32)
security create-keychain -p "$pass" "$chain"
security set-keychain-settings -lut 1800 "$chain"
security unlock-keychain -p "$pass" "$chain"
security import "$job/dist.p12" -k "$chain" -P "$SIGNING_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security >/dev/null
unset SIGNING_PASSWORD
rm -f "$job/dist.p12"
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pass" "$chain" >/dev/null
unset pass
security list-keychains -d user -s "$chain"
security find-identity -v -p codesigning "$chain" | grep -Fq "($team)" || { echo "Signing identity unavailable in temporary keychain"; exit 2; }
echo 'Profile and signing identity verified'
xcodebuild -version
# Suppress distributor details from public logs. Diagnostics below are restricted to project errors.
run_xcode() {
  if ! xcodebuild "$@" >"$job/xcode.log" 2>&1; then
    grep -Ei '(error:|error exportArchive|failed to|requires a provisioning profile|not found|no profiles|provisioning profile .*doesn)' "$job/xcode.log" |
      sed -E 's/Apple Distribution:[^"]+/Apple Distribution/g; s/[[:alnum:]_.+-]+@[[:alnum:]_.-]+/[address]/g' | head -c 2200 || true
    exit 3
  fi
}
archive="$job/HolaLocal.xcarchive"
run_xcode archive -quiet -project ios/HolaLocal.xcodeproj -scheme HolaLocal \
  -configuration Release -destination 'generic/platform=iOS' -archivePath "$archive" \
  -derivedDataPath "$job/Derived" CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM="$team" \
  CODE_SIGN_IDENTITY='Apple Distribution' PROVISIONING_PROFILE_SPECIFIER="$provision" \
  CURRENT_PROJECT_VERSION="$BUILD_NUMBER"
echo 'Archive created'
python3 - "$job/Export.plist" "$team" "$bundle" "$provision" <<'PY'
import plistlib, sys
path, team, bundle, profile = sys.argv[1:]
with open(path,'wb') as stream:
    plistlib.dump(dict(method="app-store-connect", destination="export", teamID=team,
                       testFlightInternalTestingOnly=True, manageAppVersionAndBuildNumber=False,
                       signingStyle="manual", signingCertificate="Apple Distribution",
                       provisioningProfiles={bundle: profile}, uploadSymbols=False), stream)
PY
run_xcode -exportArchive -archivePath "$archive" -exportPath "$job/output" -exportOptionsPlist "$job/Export.plist"
ipa="$job/output/HolaLocal.ipa"
test -s "$ipa"
ditto -x -k "$ipa" "$job/check"
app="$job/check/Payload/HolaLocal.app"
codesign --verify --strict --deep "$app"
codesign --display --entitlements - --xml "$app" >"$job/entitlements.plist" 2>/dev/null
plutil -lint "$job/entitlements.plist" >/dev/null
python3 - "$app" "$job/entitlements.plist" "$team.$bundle" "$BUILD_NUMBER" <<'PY'
import pathlib, plistlib, sys
app = pathlib.Path(sys.argv[1])
ent = plistlib.loads(pathlib.Path(sys.argv[2]).read_bytes())
info = plistlib.loads((app/'Info.plist').read_bytes())
assert ent['application-identifier']==sys.argv[3] and not ent.get('get-task-allow')
assert 'applinks:hola-local-playa.vercel.app' in ent['com.apple.developer.associated-domains']
assert info['CFBundleVersion']==sys.argv[4] and info['ITSAppUsesNonExemptEncryption'] is False
assert info['CFBundleShortVersionString']=='1.0'
for filename in ['config.json','demo.json','PrivacyInfo.xcprivacy','art/tacos.png','embedded.mobileprovision']:
    assert (app/filename).stat().st_size
print('Release signature, universal link, bundled data, privacy and version checks passed')
PY
"$ssl" cms -encrypt -binary -aes-256-cbc -outform DER -in "$ipa" \
  -out "$RUNNER_TEMP/HolaLocal.p7m" -recip "$job/recipient.pem" -keyopt rsa_padding_mode:oaep -keyopt rsa_oaep_md:sha256 -keyopt rsa_mgf1_md:sha256
echo "Build $BUILD_NUMBER SHA256 $(shasum -a 256 "$ipa" | cut -d' ' -f1)"
