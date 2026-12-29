#!/bin/bash
# Only fictional, offline demo screens can be captured in this job.
set -euo pipefail
mkdir -p screenshots
app_id=io.github.iharc-jordan.holalocal
derived="$RUNNER_TEMP/HolaBuild"
base=(-project ios/HolaLocal.xcodeproj -scheme HolaLocal -derivedDataPath "$derived")
plutil -lint ios/Info.plist ios/HolaLocal.entitlements ios/HolaLocal/PrivacyInfo.xcprivacy
xcrun simctl list devices available -j > "$RUNNER_TEMP/phones.json"
phone=$(python3 - "$RUNNER_TEMP/phones.json" <<'PY'
import json,sys
groups=json.load(open(sys.argv[1]))['devices']
pool=[d for r,ds in groups.items() if '.iOS-' in r for d in ds if d['name'].startswith('iPhone') and d['isAvailable']]
for name in ('iPhone 17','iPhone 16','iPhone 16 Pro','iPhone 15'):
    found=next((d for d in pool if d['name']==name),None)
    if found: break
print((found or pool[0])['udid'])
PY
)
xcrun simctl boot "$phone" || xcrun simctl bootstatus "$phone" -b
xcodebuild -quiet "${base[@]}" -configuration Debug -destination "platform=iOS Simulator,id=$phone" CODE_SIGNING_ALLOWED=NO build
app="$derived/Build/Products/Debug-iphonesimulator/HolaLocal.app"
test -s "$app/art/tacos.png" && test -s "$app/demo.json" && test -s "$app/config.json"
xcrun simctl bootstatus "$phone" -b
xcrun simctl install "$phone" "$app"
for scene in es-home en-planner en-detail en-ticket en-counter es-saved es-merchant en-welcome; do
  launch=$(SIMCTL_CHILD_HOLA_SCENE="$scene" xcrun simctl launch --terminate-running-process "$phone" "$app_id")
  pid=$(echo "$launch" | awk '{print $NF}')
  echo "Opened $scene"
  if [[ "$scene" == "es-home" ]]; then sleep 5; else sleep 2.2; fi
  kill -0 "$pid"
  xcrun simctl io "$phone" screenshot "screenshots/$scene.png"
done
xcrun simctl shutdown "$phone"
if [[ "$CHECK_LEVEL" == full ]]; then
  xcodebuild -quiet "${base[@]}" -configuration Release -destination "generic/platform=iOS" CODE_SIGNING_ALLOWED=NO build
fi
