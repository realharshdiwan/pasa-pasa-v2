#!/usr/bin/env bash
# Reproducible headless build for the Pasa miniature sprite atlases.
#
# Requires Blender 4.x/5.x on PATH (or set BLENDER to the app binary).
# On macOS the Homebrew wrapper /opt/homebrew/bin/blender works; a raw symlink
# to the bundled binary can break Blender's Python, so use the wrapper or the
# full path /Applications/Blender.app/Contents/MacOS/Blender.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BLENDER="${BLENDER:-blender}"

# Byte-reproducible by default: no adaptive sampling, no denoiser, one thread.
# Override PASA_DETERMINISTIC=0 / PASA_THREADS=<n> for faster preview renders.
export PASA_DETERMINISTIC="${PASA_DETERMINISTIC:-1}"
export PASA_THREADS="${PASA_THREADS:-1}"

cd "$ROOT"

echo "[pasa] rendering atlases with ${BLENDER} (deterministic=${PASA_DETERMINISTIC}, threads=${PASA_THREADS})"
"${BLENDER}" -b --factory-startup --python-exit-code 1 \
  --python scripts/blender/build_miniatures.py

echo "[pasa] generating manifest"
python3 scripts/blender/generate_manifest.py

echo "[pasa] validating atlases"
python3 scripts/blender/validate_miniatures.py

echo "[pasa] done"
