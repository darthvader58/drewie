#!/bin/zsh
# Builds mac/build/Drewie.app for this Mac. Usage: mac/build.sh [--open]
set -euo pipefail
cd "${0:A:h}"
xcrun swift build -c release --product Drewie
app=build/Drewie.app/Contents
rm -rf build/Drewie.app
mkdir -p $app/MacOS $app/Resources
cp .build/release/Drewie $app/MacOS/Drewie
cp Resources/* ../extension/renderer.js $app/Resources/
cp Info.plist $app/Info.plist
plutil -replace DrewieProject -string "${PWD:h}" $app/Info.plist
plutil -replace DrewieNode -string "$(command -v node)" $app/Info.plist
# Set DREWIE_SIGN_IDENTITY to a certificate name to keep permissions between builds.
codesign --force --sign "${DREWIE_SIGN_IDENTITY:--}" build/Drewie.app
echo "Built $PWD/build/Drewie.app"
if [[ "${1:-}" == --open ]]; then open build/Drewie.app; fi
