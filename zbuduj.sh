#!/bin/sh
# Builds Kwadrat.app in this folder. Needs Rust (https://rustup.rs) and the Xcode command line tools.
set -e
cd "$(dirname "$0")"
PATH="$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
command -v cargo >/dev/null || { echo "Najpierw zainstaluj Rust: https://rustup.rs"; exit 1; }
cargo build --release --bin kwadrat
app=Kwadrat.app/Contents
mkdir -p "$app/MacOS" "$app/Resources"
cp target/release/kwadrat "$app/MacOS/kwadrat"
cp mac/Info.plist "$app/Info.plist"
cp mac/icon.icns "$app/Resources/icon.icns"
rm -rf "$app/Resources/gra"
cp -R ui/gra "$app/Resources/gra"
codesign --force --sign - Kwadrat.app
echo "Gotowe: $(pwd)/Kwadrat.app"
