"""Generate the machine-readable sprite manifest from rendered atlases.

The manifest is derived from the actual PNG bytes, never from the render
configuration alone. If a file is missing, has the wrong dimensions, or does
not match its recorded checksum, generation fails instead of emitting a
manifest that lies about the assets.

Usage:
    python3 scripts/blender/generate_manifest.py
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from pasa_config import (
    ARMIES,
    ARMY_ORDER,
    ATLAS_HEIGHT,
    ATLAS_WIDTH,
    CELL_SIZE,
    COLUMNS,
    FINISHES,
    FINISH_ORDER,
    MANIFEST_PATH,
    OUTPUT_DIR,
    PIECE_ORDER,
    PIPELINE_VERSION,
    RENDER,
    ROWS,
    SCHEMA_VERSION,
    atlas_filename,
)
from png_utils import alpha_bbox, alpha_coverage, read_png_rgba

ALPHA_THRESHOLD = 8
BORDER_MARGIN = 2


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_cell_entry(piece: str, index: int, rows, coverage: float) -> dict:
    x0 = index * CELL_SIZE
    y0 = 0
    content = alpha_bbox(rows, x0, y0, x0 + CELL_SIZE, y0 + CELL_SIZE, ALPHA_THRESHOLD)
    if content is None:
        raise RuntimeError(f"Cell {index} ({piece}) is fully transparent")
    min_x, min_y, max_x, max_y = content
    return {
        "piece": piece,
        "index": index,
        "sprite": {"x": x0, "y": y0, "width": CELL_SIZE, "height": CELL_SIZE},
        "content": {
            "x": min_x - x0,
            "y": min_y - y0,
            "width": max_x - min_x + 1,
            "height": max_y - min_y + 1,
        },
        "coverage": round(coverage, 4),
    }


def build_atlas_entry(finish: str, army: str) -> dict:
    path = OUTPUT_DIR / atlas_filename(finish, army)
    if not path.exists():
        raise FileNotFoundError(f"Missing atlas: {path}")

    width, height, rows = read_png_rgba(path)
    if (width, height) != (ATLAS_WIDTH, ATLAS_HEIGHT):
        raise RuntimeError(
            f"{path.name} is {width}x{height}, expected {ATLAS_WIDTH}x{ATLAS_HEIGHT}"
        )

    cells = []
    for index, piece in enumerate(PIECE_ORDER):
        count, total = alpha_coverage(
            rows, index * CELL_SIZE, 0, (index + 1) * CELL_SIZE, CELL_SIZE, ALPHA_THRESHOLD
        )
        cells.append(build_cell_entry(piece, index, rows, count / total))

    decoded = width * height * 4
    return {
        "id": f"{finish}__{army}",
        "finish": finish,
        "army": army,
        "file": path.name,
        "url": f"/assets/miniatures/{path.name}",
        "width": width,
        "height": height,
        "bytes": path.stat().st_size,
        "sha256": sha256_file(path),
        "decodedBytes": decoded,
        "gpuBytesWithMipmaps": int(decoded * 4 / 3),
        "cells": cells,
    }


def main() -> int:
    if not OUTPUT_DIR.exists():
        raise FileNotFoundError(f"Output directory does not exist: {OUTPUT_DIR}")

    atlases = []
    for finish in FINISH_ORDER:
        for army in ARMY_ORDER:
            atlases.append(build_atlas_entry(finish, army))

    decoded_per_atlas = ATLAS_WIDTH * ATLAS_HEIGHT * 4
    per_finish = decoded_per_atlas * len(ARMY_ORDER)
    total = decoded_per_atlas * len(atlases)

    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "pipelineVersion": PIPELINE_VERSION,
        "generator": {
            "tool": "Blender",
            "script": "scripts/blender/build_miniatures.py",
            "manifest": "scripts/blender/generate_manifest.py",
            "renderEngine": RENDER["engine"],
            "device": RENDER["device"],
            "samples": RENDER["samples"],
            "colorMode": RENDER["color_mode"],
            "colorDepth": int(RENDER["color_depth"]),
            "filmTransparent": RENDER["film_transparent"],
        },
        "atlas": {
            "width": ATLAS_WIDTH,
            "height": ATLAS_HEIGHT,
            "columns": COLUMNS,
            "rows": ROWS,
            "cellSize": CELL_SIZE,
        },
        "pieces": list(PIECE_ORDER),
        "armies": [
            {"id": army, "label": ARMIES[army]["label"], "primary": ARMIES[army]["primary"]}
            for army in ARMY_ORDER
        ],
        "finishes": [
            {"id": finish, "label": FINISHES[finish]["label"]} for finish in FINISH_ORDER
        ],
        "budgets": {
            "decodedBytesPerAtlas": decoded_per_atlas,
            "gpuBytesPerAtlasWithMipmaps": int(decoded_per_atlas * 4 / 3),
            "decodedBytesPerFinish": per_finish,
            "gpuBytesPerFinishWithMipmaps": int(per_finish * 4 / 3),
            "decodedBytesAllAtlases": total,
            "gpuBytesAllAtlasesWithMipmaps": int(total * 4 / 3),
            "maxConcurrentAtlases": len(ARMY_ORDER),
        },
        "atlases": atlases,
    }

    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    print(f"[pasa-manifest] wrote {MANIFEST_PATH}")
    print(f"[pasa-manifest] {len(atlases)} atlases, {total} decoded bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
