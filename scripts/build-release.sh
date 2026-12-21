#!/bin/bash
# Cross-build SubnetSweep for Windows from WSL2 per BUILD_INSTRUCTIONS.md. Log: scripts/build.log
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
echo "== $(date) start"
[ -d node_modules ] || npm ci
npm run build
# Keep the cargo target directory outside any cloud-synced folder.
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/subnetsweep-target}"
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=x86_64-w64-mingw32-gcc
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_AR=x86_64-w64-mingw32-ar
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_RUSTFLAGS="-C link-arg=-fuse-ld=lld"
cargo build --release --target x86_64-pc-windows-gnu --manifest-path src-tauri/Cargo.toml
mkdir -p dist-windows/1.0.1
cp "$CARGO_TARGET_DIR/x86_64-pc-windows-gnu/release/subnetsweep.exe" dist-windows/1.0.1/subnetsweep.exe
cp "$CARGO_TARGET_DIR/x86_64-pc-windows-gnu/release/WebView2Loader.dll" dist-windows/1.0.1/WebView2Loader.dll
ls -la dist-windows/1.0.1/
sha256sum dist-windows/1.0.1/subnetsweep.exe
echo "== $(date) BUILD OK"