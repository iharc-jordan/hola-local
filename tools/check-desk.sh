#!/bin/bash
set -euo pipefail
# A disposable validator for the isolated SQL suite. No account or target URL.
tmp="$(mktemp -d)"
trap 'rm -f "$tmp/validate-desk" && rmdir "$tmp"' EXIT
swiftc ios/HolaLocal/Market.swift ios/HolaLocal/StandSetupProfile.swift \
  ios/HolaLocal/SalesBook.swift ios/HolaLocal/DeskModels.swift \
  ios/Checks/DeskChecks.swift -o "$tmp/validate-desk"
HOLA_DESK_CHECK="$tmp/validate-desk" node --test supabase/tests/desk.mjs
