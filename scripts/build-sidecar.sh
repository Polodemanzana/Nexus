#!/usr/bin/env bash
# Builds the NEXUS local service as a single executable that the Tauri shell
# starts. Two supported options:
#
#   A (recommended): Bun compiles the server and the runtime into one binary.
#   B: ship a Node runtime next to server/index.ts and start it with a wrapper.
#
# Usage: ./scripts/build-sidecar.sh [bun|node]
set -euo pipefail

MODE="${1:-bun}"
OUT_DIR="server-dist"
mkdir -p "$OUT_DIR"

if [ "$MODE" = "bun" ]; then
  command -v bun >/dev/null || { echo "bun is required for this mode: https://bun.sh"; exit 1; }
  bun build server/index.ts \
    --compile \
    --outfile "$OUT_DIR/nexus-server" \
    --define process.env.NODE_ENV='"production"'
  echo "built $OUT_DIR/nexus-server"
  exit 0
fi

if [ "$MODE" = "node" ]; then
  # Option B: keep the TypeScript sources and run them with tsx from a bundled
  # Node runtime. Simple, but the folder is larger.
  cp -r server src package.json package-lock.json tsconfig.json "$OUT_DIR"/
  mkdir -p "$OUT_DIR/server-dist-runtime"
  cat > "$OUT_DIR/nexus-server" <<'LAUNCHER'
#!/usr/bin/env bash
cd "$(dirname "$0")"
exec ./server-dist-runtime/node/bin/node --import tsx server/index.ts
LAUNCHER
  chmod +x "$OUT_DIR/nexus-server"
  echo "prepare $OUT_DIR/server-dist-runtime/node with a Node runtime (22.5 or newer)"
  exit 0
fi

echo "Unknown mode: $MODE (use bun or node)" >&2
exit 1
