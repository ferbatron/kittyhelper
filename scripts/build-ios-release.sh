#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "iPhone native builds require macOS and Xcode (the GitHub runner supplies them)." >&2
  exit 1
fi
if [[ "${APP_VARIANT:-production}" != "production" ]]; then
  echo "Expected APP_VARIANT=production to preserve the installed app identifier." >&2
  exit 1
fi

export NODE_BINARY="$(command -v node)"
archive="$PWD/.tmp/KittyHelper.xcarchive"
mkdir -p .tmp artifacts

# Keep pipefail: tee must never turn a failed archive into a successful CI job.
xcodebuild archive \
  -workspace ios/KittyHelper.xcworkspace \
  -scheme KittyHelper \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -archivePath "$archive" \
  -derivedDataPath .tmp/ios-release \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY= \
  DEVELOPMENT_TEAM= \
  | tee .tmp/ios-release.log

# No exportArchive: App Store / Ad Hoc export would require paid Apple credentials.
python3 scripts/package-ios.py "$archive" artifacts/KittyHelper-ios-unsigned.ipa
node scripts/record-build.cjs ios artifacts/KittyHelper-ios-unsigned.ipa
