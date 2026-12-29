#!/bin/bash
# Only fictional, offline demo screens can be captured in this job.
set -euo pipefail
mkdir -p screenshots
trap 'echo "iPhone checks stopped at line $LINENO"; exit 1' ERR
app_id=io.github.iharc-jordan.holalocal
derived="$RUNNER_TEMP/HolaBuild"
base=(-project ios/HolaLocal.xcodeproj -scheme HolaLocal -derivedDataPath "$derived")
plutil -lint ios/Info.plist ios/HolaLocal.entitlements ios/HolaLocal/PrivacyInfo.xcprivacy
xcrun simctl list devices available -j > "$RUNNER_TEMP/phones.json"
phone=$(python3 - "$RUNNER_TEMP/phones.json" <<'PY'
import json,sys,os
groups=json.load(open(sys.argv[1]))['devices']
pool=[d for r,ds in groups.items() if '.iOS-' in r for d in ds if d['name'].startswith('iPhone') and d['isAvailable']]
models = ('iPhone 17','iPhone 16','iPhone 16 Pro','iPhone 15')
if os.getenv('CHECK_LEVEL')=='large-type':
    models = ('iPhone SE (3rd generation)','iPhone 13 mini','iPhone 16e','iPhone 17e')+models
for name in models:
    found=next((d for d in pool if d['name']==name),None)
    if found: break
print('Testing ' + (found or pool[0])['name'], file=sys.stderr)
print((found or pool[0])['udid'])
PY
)
xcrun simctl boot "$phone" || xcrun simctl bootstatus "$phone" -b
echo "Building simulator application on $(date -u)"
xcodebuild -quiet "${base[@]}" -configuration Debug -destination "platform=iOS Simulator,id=$phone" CODE_SIGNING_ALLOWED=NO build
app="$derived/Build/Products/Debug-iphonesimulator/HolaLocal.app"
test -s "$app/art/tacos.png" && test -s "$app/demo.json" && test -s "$app/config.json"
echo "Debug app built, waiting for simulator $(date -u)"
xcrun simctl bootstatus "$phone" -b
xcrun simctl install "$phone" "$app"
if [[ "$CHECK_LEVEL" == large-type ]]; then
  xcrun simctl ui "$phone" content_size extra-extra-extra-large
fi
swiftc tools/verify-frame.swift -o "$RUNNER_TEMP/verify-frame"
for scene in es-home en-planner en-detail en-ticket en-counter en-repeat es-saved es-merchant en-welcome en-merchant-organizer es-merchant-owner; do
  launch=$(SIMCTL_CHILD_HOLA_SCENE="$scene" xcrun simctl launch --terminate-running-process "$phone" "$app_id")
  pid=$(echo "$launch" | awk '{print $NF}')
  echo "Opened $scene"
  if [[ "$scene" == en-welcome ]]; then sleep 8; else sleep 4; fi
  for attempt in {1..15}; do
    kill -0 "$pid"
    xcrun simctl io "$phone" screenshot "$RUNNER_TEMP/frame.png" 2>/dev/null
    if "$RUNNER_TEMP/verify-frame" "$RUNNER_TEMP/frame.png"; then
      mv "$RUNNER_TEMP/frame.png" "screenshots/$scene.png"
      echo "Inspected $scene on attempt $attempt"
      break
    fi
    echo "Waiting for $scene to render"
    sleep 2
  done
  test -s "screenshots/$scene.png" || { echo "Missing rendered frame for $scene"; exit 1; }
done
if [[ "$CHECK_LEVEL" == full ]]; then
  xcrun simctl terminate "$phone" "$app_id" || true
  echo "Exercising the interfaces $(date -u)"
  xcodebuild "${base[@]}" -configuration Debug -destination "platform=iOS Simulator,id=$phone" -parallel-testing-enabled NO -testLanguage en -testRegion US test >"$RUNNER_TEMP/ui.log" 2>&1 || {
    grep -E "error:|warning:|fatal|[Ff]ailed|Test Case|Testing cancelled" "$RUNNER_TEMP/ui.log" | tail -40 || true
    grep -B12 -A4 "error:.*DeskTests" "$RUNNER_TEMP/ui.log" | tail -90 || true
    tail -15 "$RUNNER_TEMP/ui.log"
    exit 1
  }
  grep -E "Test Case|Executed [[:digit:]]+ test|TEST SUCCEEDED" "$RUNNER_TEMP/ui.log"
fi
xcrun simctl shutdown "$phone"
if [[ "$CHECK_LEVEL" == full || "$CHECK_LEVEL" == large-type ]]; then
  echo "Checking the release build $(date -u)"
  xcodebuild -quiet "${base[@]}" -configuration Release -destination "generic/platform=iOS" CODE_SIGNING_ALLOWED=NO build
fi
