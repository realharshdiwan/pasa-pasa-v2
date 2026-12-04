"""Validate rendered miniature atlases and their manifest.

Checks are intentionally strict and independent of Blender: they decode the
PNG pixels directly, so a stale render, a truncated file, a shifted sprite, or
a manifest edited by hand all fail the build.

Usage:
    python3 scripts/blender/validate_miniatures.py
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
    ARMY_ORDER,
    ATLAS_HEIGHT,
    ATLAS_WIDTH,
    CELL_SIZE,
    COLUMNS,
    FINISH_ORDER,
    MANIFEST_PATH,
    OUTPUT_DIR,
    PIECE_ORDER,
    ROWS,
    SCHEMA_VERSION,
)
from png_utils import alpha_at, alpha_bbox, alpha_coverage, read_png_rgba

ALPHA_THRESHOLD = 8
MIN_CONTENT_MARGIN = 2
MIN_COVERAGE = 0.02
MAX_COVERAGE = 0.95

failures: list[str] = []


def fail(message: str) -> None:
    failures.append(message)


def check(condition: bool, message: str) -> None:
    if not condition:
        fail(message)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def validate_manifest_shape(manifest: dict) -> None:
    check(manifest.get("schemaVersion") == SCHEMA_VERSION, "manifest schemaVersion mismatch")
    atlas = manifest.get("atlas", {})
    check(atlas.get("width") == ATLAS_WIDTH, "manifest atlas width mismatch")
    check(atlas.get("height") == ATLAS_HEIGHT, "manifest atlas height mismatch")
    check(atlas.get("cellSize") == CELL_SIZE, "manifest cellSize mismatch")
    check(atlas.get("columns") == COLUMNS, "manifest columns mismatch")
    check(atlas.get("rows") == ROWS, "manifest rows mismatch")
    check(manifest.get("pieces") == list(PIECE_ORDER), "manifest piece order mismatch")

    expected = {(finish, army) for finish in FINISH_ORDER for army in ARMY_ORDER}
    seen: set[tuple[str, str]] = set()
    for entry in manifest.get("atlases", []):
        key = (entry.get("finish"), entry.get("army"))
        check(key in expected, f"unexpected atlas entry {key}")
        check(key not in seen, f"duplicate atlas entry {key}")
        seen.add(key)
    check(seen == expected, f"manifest missing atlas entries: {sorted(expected - seen)}")


def validate_budgets(manifest: dict) -> None:
    budgets = manifest.get("budgets", {})
    per_atlas = ATLAS_WIDTH * ATLAS_HEIGHT * 4
    per_finish = per_atlas * len(ARMY_ORDER)
    total = per_atlas * len(FINISH_ORDER) * len(ARMY_ORDER)
    check(budgets.get("decodedBytesPerAtlas") == per_atlas, "budget decodedBytesPerAtlas wrong")
    check(budgets.get("decodedBytesPerFinish") == per_finish, "budget decodedBytesPerFinish wrong")
    check(budgets.get("decodedBytesAllAtlases") == total, "budget decodedBytesAllAtlases wrong")
    check(
        budgets.get("gpuBytesPerAtlasWithMipmaps") == int(per_atlas * 4 / 3),
        "budget gpuBytesPerAtlasWithMipmaps wrong",
    )
    check(
        budgets.get("gpuBytesAllAtlasesWithMipmaps") == int(total * 4 / 3),
        "budget gpuBytesAllAtlasesWithMipmaps wrong",
    )


def validate_atlas(entry: dict) -> None:
    name = entry.get("file", "<missing file>")
    path = OUTPUT_DIR / name
    if not path.exists():
        fail(f"{name}: file missing")
        return

    if path.stat().st_size != entry.get("bytes"):
        fail(f"{name}: byte size {path.stat().st_size} != manifest {entry.get('bytes')}")
    if sha256_file(path) != entry.get("sha256"):
        fail(f"{name}: sha256 mismatch")

    try:
        width, height, rows = read_png_rgba(path)
    except Exception as error:  # noqa: BLE001 - report every decode failure
        fail(f"{name}: PNG decode failed: {error}")
        return

    check(width == ATLAS_WIDTH, f"{name}: width {width} != {ATLAS_WIDTH}")
    check(height == ATLAS_HEIGHT, f"{name}: height {height} != {ATLAS_HEIGHT}")
    if width != ATLAS_WIDTH or height != ATLAS_HEIGHT:
        return

    # Atlas corners must be transparent; sprites are isolated cells.
    for x, y in ((0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1)):
        check(alpha_at(rows, x, y) <= ALPHA_THRESHOLD, f"{name}: corner ({x},{y}) is not transparent")

    opaque_seen = False
    transparent_seen = False
    for y in range(0, height, 4):
        row = rows[y]
        for x in range(0, width, 4):
            alpha = row[x * 4 + 3]
            if alpha > ALPHA_THRESHOLD:
                opaque_seen = True
            elif alpha == 0:
                transparent_seen = True
    check(opaque_seen, f"{name}: no opaque pixels")
    check(transparent_seen, f"{name}: no transparent pixels")

    cells = entry.get("cells", [])
    check(len(cells) == len(PIECE_ORDER), f"{name}: {len(cells)} cells != {len(PIECE_ORDER)}")
    for expected_index, piece in enumerate(PIECE_ORDER):
        if expected_index >= len(cells):
            break
        cell = cells[expected_index]
        check(cell.get("piece") == piece, f"{name}: cell {expected_index} piece mismatch")
        check(cell.get("index") == expected_index, f"{name}: cell {expected_index} index mismatch")
        sprite = cell.get("sprite", {})
        expected_x = expected_index * CELL_SIZE
        check(sprite.get("x") == expected_x, f"{name}: cell {expected_index} sprite x mismatch")
        check(sprite.get("y") == 0, f"{name}: cell {expected_index} sprite y mismatch")
        check(sprite.get("width") == CELL_SIZE, f"{name}: cell {expected_index} sprite width mismatch")
        check(sprite.get("height") == CELL_SIZE, f"{name}: cell {expected_index} sprite height mismatch")

        bbox = alpha_bbox(
            rows, expected_x, 0, expected_x + CELL_SIZE, CELL_SIZE, ALPHA_THRESHOLD
        )
        if bbox is None:
            fail(f"{name}: cell {expected_index} ({piece}) is empty")
            continue
        min_x, min_y, max_x, max_y = bbox
        content = cell.get("content", {})
        check(content.get("x") == min_x - expected_x, f"{name}: cell {piece} content x mismatch")
        check(content.get("y") == min_y, f"{name}: cell {piece} content y mismatch")
        check(
            content.get("width") == max_x - min_x + 1,
            f"{name}: cell {piece} content width mismatch",
        )
        check(
            content.get("height") == max_y - min_y + 1,
            f"{name}: cell {piece} content height mismatch",
        )

        left = min_x - expected_x
        right = (expected_x + CELL_SIZE - 1) - max_x
        top = min_y
        bottom = (CELL_SIZE - 1) - max_y
        margin = min(left, right, top, bottom)
        check(
            margin >= MIN_CONTENT_MARGIN,
            f"{name}: cell {piece} content margin {margin}px < {MIN_CONTENT_MARGIN}px",
        )

        count, total = alpha_coverage(
            rows, expected_x, 0, expected_x + CELL_SIZE, CELL_SIZE, ALPHA_THRESHOLD
        )
        coverage = count / total
        check(
            MIN_COVERAGE <= coverage <= MAX_COVERAGE,
            f"{name}: cell {piece} coverage {coverage:.3f} outside "
            f"[{MIN_COVERAGE}, {MAX_COVERAGE}]",
        )
        check(
            abs(coverage - cell.get("coverage", -1)) < 0.001,
            f"{name}: cell {piece} coverage mismatch",
        )


def main() -> int:
    if not MANIFEST_PATH.exists():
        print(f"FAIL: manifest missing at {MANIFEST_PATH}")
        return 1

    try:
        manifest = json.loads(MANIFEST_PATH.read_text())
    except json.JSONDecodeError as error:
        print(f"FAIL: manifest is not valid JSON: {error}")
        return 1

    validate_manifest_shape(manifest)
    validate_budgets(manifest)

    for entry in manifest.get("atlases", []):
        validate_atlas(entry)

    expected_files = {
        f"pasa_miniatures_{finish}_{army}.png"
        for finish in FINISH_ORDER
        for army in ARMY_ORDER
    }
    actual_files = {path.name for path in OUTPUT_DIR.glob("*.png")}
    missing = expected_files - actual_files
    extra = actual_files - expected_files
    for name in sorted(missing):
        fail(f"expected atlas missing from disk: {name}")
    for name in sorted(extra):
        fail(f"unexpected atlas on disk: {name}")

    if failures:
        print(f"FAIL: {len(failures)} validation error(s)")
        for message in failures:
            print(f"  - {message}")
        return 1

    atlases = manifest["atlases"]
    budgets = manifest["budgets"]
    print("PASS: miniature atlases validated")
    print(f"  atlases: {len(atlases)}")
    print(f"  atlas size: {ATLAS_WIDTH}x{ATLAS_HEIGHT} RGBA")
    print(f"  decoded per atlas: {budgets['decodedBytesPerAtlas']} bytes")
    print(f"  decoded per finish: {budgets['decodedBytesPerFinish']} bytes")
    print(f"  decoded all atlases: {budgets['decodedBytesAllAtlases']} bytes")
    print(f"  gpu all with mipmaps: {budgets['gpuBytesAllAtlasesWithMipmaps']} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
