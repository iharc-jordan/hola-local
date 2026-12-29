#!/bin/bash
# Only fictional screens from the simulator fixtures and local test database.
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
debug_flags=('OTHER_SWIFT_FLAGS=$(inherited)')
if [[ "$CHECK_LEVEL" == full ]]; then
  debug_flags=('OTHER_SWIFT_FLAGS=$(inherited) -D HOLA_SQL_CHECK')
fi
echo "Building simulator application on $(date -u)"
xcodebuild -quiet "${base[@]}" -configuration Debug "${debug_flags[@]}" -destination "platform=iOS Simulator,id=$phone" CODE_SIGNING_ALLOWED=NO build
app="$derived/Build/Products/Debug-iphonesimulator/HolaLocal.app"
test -s "$app/art/tacos.png" && test -s "$app/demo.json" && test -s "$app/config.json"
echo "Debug app built, waiting for simulator $(date -u)"
xcrun simctl bootstatus "$phone" -b
xcrun simctl install "$phone" "$app"
if [[ "$CHECK_LEVEL" == large-type ]]; then
  xcrun simctl ui "$phone" content_size extra-extra-extra-large
fi
if [[ "$CHECK_LEVEL" == full ]]; then
  # Use the clean runner's browser in a disposable context. On an image
  # without Chrome, install only the pinned Playwright Chromium shell.
  if [[ "${GITHUB_ACTIONS:-}" == true && -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]]; then
    export HOLA_RUNNER_CHROME=1
  else
    node supabase/tests/node_modules/playwright-core/cli.js install chromium --only-shell
  fi
  # Neither of these tests uses signing inputs or remote credentials.
  register_log="$RUNNER_TEMP/register-check.log"
  HOLA_PHONE_CHECK=1 node supabase/tests/phone-register.mjs >"$register_log" 2>&1 &
  register_pid=$!
  stop_register() {
    kill "$register_pid" 2>/dev/null || true
    wait "$register_pid" 2>/dev/null || true
  }
  trap stop_register EXIT
  for tick in {1..45}; do
    if grep -q 'Private register ready' "$register_log"; then break; fi
    kill -0 "$register_pid" || { tail -12 "$register_log"; exit 1; }
    sleep 1
  done
  grep -q 'Private register ready' "$register_log" || { tail -12 "$register_log"; exit 1; }
  echo "Exercising the interfaces $(date -u)"
  xcodebuild "${base[@]}" -configuration Debug "${debug_flags[@]}" -destination "platform=iOS Simulator,id=$phone" -parallel-testing-enabled NO -testLanguage en -testRegion US -resultBundlePath "$RUNNER_TEMP/HolaTests.xcresult" test 2>&1 | tee "$RUNNER_TEMP/ui.log" | awk '/Test Case|Executed [0-9]+ test|TEST SUCCEEDED|error:|fatal error/ {print substr($0,1,420); fflush()}' || {
    grep -E "error:|warning:|fatal|[Ff]ailed|Test Case|Testing cancelled" "$RUNNER_TEMP/ui.log" | tail -40 || true
    grep -B12 -A4 "error:.*DeskTests" "$RUNNER_TEMP/ui.log" | tail -90 || true
    tail -15 "$RUNNER_TEMP/ui.log"
    tail -20 "$register_log"
    # Debug tests use fictional profiles with an offline service. Save only
    # their rendered failure screenshots, never a simulator state bundle.
    if [[ -d "$RUNNER_TEMP/HolaTests.xcresult" ]]; then
      xcrun xcresulttool export attachments --path "$RUNNER_TEMP/HolaTests.xcresult" --output-path "$RUNNER_TEMP/TestFrames" --only-failures || true
      if [[ -d "$RUNNER_TEMP/TestFrames" ]]; then
        find "$RUNNER_TEMP/TestFrames" -type f -name '*.png' -exec cp {} screenshots/ \;
      fi
    fi
    exit 1
  }
  grep -E "Test Case|Executed [[:digit:]]+ test|TEST SUCCEEDED" "$RUNNER_TEMP/ui.log"
  grep -F 'iPhone QR verified in the mobile web owner desk' "$register_log" || { tail -24 "$register_log"; exit 1; }
  grep -F 'Register verified from opening to weekly report' "$register_log" || { tail -20 "$register_log"; exit 1; }
  stop_register
  trap - EXIT
fi
swiftc tools/verify-frame.swift -o "$RUNNER_TEMP/verify-frame"
for scene in es-home en-planner en-detail en-ticket en-counter en-repeat es-saved es-merchant en-welcome en-merchant-organizer es-merchant-owner; do
  launch=$(SIMCTL_CHILD_HOLA_SCENE="$scene" xcrun simctl launch --terminate-running-process "$phone" "$app_id")
  pid=$(echo "$launch" | awk '{print $NF}')
  echo "Opened $scene"
  sheet=0
  if [[ "$scene" == *merchant* ]]; then sheet=1; fi
  if [[ "$scene" == en-welcome || "$sheet" == 1 ]]; then sleep 8; else sleep 4; fi
  for attempt in {1..30}; do
    if [[ "$attempt" == 16 ]]; then
      echo "Retrying cold simulator launch for $scene"
      launch=$(SIMCTL_CHILD_HOLA_SCENE="$scene" xcrun simctl launch --terminate-running-process "$phone" "$app_id")
      pid=$(echo "$launch" | awk '{print $NF}')
      sleep 6
    fi
    kill -0 "$pid"
    xcrun simctl io "$phone" screenshot "$RUNNER_TEMP/frame.png" 2>/dev/null
    if EXPECT_BUSINESS_SHEET="$sheet" "$RUNNER_TEMP/verify-frame" "$RUNNER_TEMP/frame.png"; then
      mv "$RUNNER_TEMP/frame.png" "screenshots/$scene.png"
      echo "Inspected $scene on attempt $attempt"
      break
    fi
    echo "Waiting for $scene to render"
    sleep 2
  done
  if [[ ! -s "screenshots/$scene.png" ]]; then
    cp "$RUNNER_TEMP/frame.png" "screenshots/failed-$scene.png"
    echo "Missing rendered frame for $scene"
    exit 1
  fi
done
xcrun simctl shutdown "$phone"
if [[ "$CHECK_LEVEL" == full || "$CHECK_LEVEL" == large-type ]]; then
  echo "Checking the release build $(date -u)"
  xcodebuild -quiet "${base[@]}" -configuration Release -destination "generic/platform=iOS" CODE_SIGNING_ALLOWED=NO build
fi
