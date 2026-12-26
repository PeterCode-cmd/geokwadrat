#!/bin/sh
# Puts the browser version together in the folder "strona", ready for any host of static files.
# The core of the app comes as kwadrat.wasm. With Rust and its target wasm32-unknown-unknown it is built anew, otherwise the ready one is used.
set -e
cd "$(dirname "$0")"
if [ "$1" = "--rdzen" ]; then
  RUSTFLAGS="-C target-feature=+simd128" cargo build --profile strona --target wasm32-unknown-unknown -p kwadrat-wasm
  cp target/wasm32-unknown-unknown/strona/kwadrat_wasm.wasm wasm/kwadrat.wasm
fi
rm -rf strona
mkdir -p strona
cp -R ui/. strona/
cp wasm/kwadrat.wasm strona/kwadrat.wasm
touch strona/.nojekyll
# a new version of the page never meets old scripts from the browser's store
V=$(cat strona/*.js strona/index.html strona/kwadrat.wasm | cksum | cut -d' ' -f1)
echo "$V" > strona/wersja.txt
# for Apache and LiteSpeed: compressed data, and the big files stay in the browser for a week
cat > strona/.htaccess <<'KONIEC'
AddType image/webp .webp
AddType font/ttf .ttf
AddType application/wasm .wasm
<IfModule mod_deflate.c>
AddOutputFilterByType DEFLATE text/html text/javascript application/javascript application/json font/ttf application/wasm
</IfModule>
<IfModule mod_headers.c>
<FilesMatch "\.(webp|png|jpg|ttf)$">
Header set Cache-Control "public, max-age=604800"
</FilesMatch>
<FilesMatch "\.(html|js|json|wasm)$">
Header set Cache-Control "no-cache"
</FilesMatch>
</IfModule>
KONIEC
echo "Gotowe: folder strona ($(du -sh strona | cut -f1)). Podgląd: python3 -m http.server -d strona"
