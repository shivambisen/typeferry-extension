#!/bin/sh
# Builds dist/typeferry-<version>.zip for upload to the Chrome Web Store.
set -e
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./extension/manifest.json').version")
node -e '
const m = require("./extension/manifest.json");
const fail = (msg) => { console.error("manifest check failed: " + msg); process.exit(1); };
if (m.description.length > 132) fail("description is " + m.description.length + " chars (max 132)");
if (m.name.length > 75) fail("name is " + m.name.length + " chars (max 75)");
if (m.host_permissions) fail("host_permissions must not be in the store build");
console.log("manifest ok: name " + m.name.length + "/75, description " + m.description.length + "/132");
'
mkdir -p dist
OUT="dist/typeferry-$VERSION.zip"
rm -f "$OUT"
(cd extension && zip -qr -X "../$OUT" . -x '*.DS_Store')
echo "Built $OUT"
unzip -l "$OUT"
