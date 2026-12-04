"""Shared configuration for the Pasa Blender miniature pipeline.

All colours are sRGB hex values taken from DESIGN_SYSTEM.md / pieceArt.ts.
Blender expects linear values, so materials convert these at creation time.

The pipeline is intentionally deterministic: fixed camera, fixed lights, fixed
sample counts, fixed object order, and a fixed Cycles seed. Running the same
Blender version on the same machine should reproduce byte-identical PNGs.
"""

from __future__ import annotations

from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
OUTPUT_DIR = REPO_ROOT / "public" / "assets" / "miniatures"
MANIFEST_PATH = OUTPUT_DIR / "manifest.json"

PIPELINE_VERSION = "pasa-blender-miniatures-v1"
SCHEMA_VERSION = 1

PIECE_ORDER = ("raja", "gaja", "ashva", "nauka", "padati")
ARMY_ORDER = ("red", "blue", "yellow", "green")
FINISH_ORDER = (
    "traditional_carved",
    "gilded_royal",
    "ganga_terracotta",
    "minimal_war_room",
)

# 320 px per piece matches the largest existing sprite bucket (160 px) at 2x DPR.
CELL_SIZE = 320
COLUMNS = len(PIECE_ORDER)
ROWS = 1
ATLAS_WIDTH = CELL_SIZE * COLUMNS
ATLAS_HEIGHT = CELL_SIZE * ROWS

# One atlas is five cells wide. A 1.16-unit-tall camera view gives a 22 px
# top/bottom margin around a 1.0-unit-tall Raja and leaves room for the plinth.
VIEW_WIDTH = 6.2
VIEW_HEIGHT = VIEW_WIDTH / COLUMNS
PIXELS_PER_UNIT = ATLAS_WIDTH / VIEW_WIDTH

CAMERA = {
    "distance": 3.2,
    "elevation_deg": 28.0,
    "azimuth_deg": -12.0,
    "target_z": 0.42,
    "ortho_scale": VIEW_WIDTH,
}

RENDER = {
    "engine": "CYCLES",
    "device": "CPU",
    "samples": 64,
    "adaptive_threshold": 0.02,
    "seed": 0,
    "denoise": True,
    "resolution_x": ATLAS_WIDTH,
    "resolution_y": ATLAS_HEIGHT,
    "film_transparent": True,
    "color_mode": "RGBA",
    "color_depth": "8",
    "compression": 15,
}

# Army pigments are authoritative and must not be re-invented.
ARMIES = {
    "red": {
        "label": "Red Army",
        "primary": "#E04842",
        "highlight": "#FF7D77",
        "rim": "#8A231E",
        "origin_ring": "#FFA8A3",
        "terracotta": "#C25B3A",
    },
    "blue": {
        "label": "Blue Army",
        "primary": "#2F86EB",
        "highlight": "#6FB4FF",
        "rim": "#194B8B",
        "origin_ring": "#99CAFF",
        "terracotta": "#4A739C",
    },
    "yellow": {
        "label": "Yellow Army",
        "primary": "#EBB528",
        "highlight": "#FFE073",
        "rim": "#8F620A",
        "origin_ring": "#FFF0A8",
        "terracotta": "#CC8D34",
    },
    "green": {
        "label": "Green Army",
        "primary": "#2EB374",
        "highlight": "#68DF9F",
        "rim": "#155E3B",
        "origin_ring": "#9AEBC2",
        "terracotta": "#4B825D",
    },
}

# Four Atelier finishes. body_mode controls how the army pigment is applied.
FINISHES = {
    "traditional_carved": {
        "label": "Carved Enamel",
        "body_mode": "army",
        "trim": "#F3E5CA",
        "trim_metallic": 0.1,
        "trim_roughness": 0.5,
        "ivory": "#FFFDF7",
        "accent": "#F7C744",
        "accent_metallic": 0.85,
        "accent_roughness": 0.24,
        "body_roughness": 0.62,
        "body_metallic": 0.0,
        "crest_mode": "army_highlight",
        "bump_strength": 0.06,
        "bump_scale": 16.0,
    },
    "gilded_royal": {
        "label": "Matte Obsidian & Gold-Leaf",
        "body_mode": "obsidian",
        "body": "#232120",
        "trim": "#F7C744",
        "trim_metallic": 0.9,
        "trim_roughness": 0.22,
        "ivory": "#FFF2BD",
        "accent": "#F7C744",
        "accent_metallic": 0.92,
        "accent_roughness": 0.18,
        "body_roughness": 0.42,
        "body_metallic": 0.08,
        "crest_mode": "accent",
        "bump_strength": 0.02,
        "bump_scale": 34.0,
    },
    "ganga_terracotta": {
        "label": "Sun-Baked Clay",
        "body_mode": "terracotta",
        "trim": "#EBD5B3",
        "trim_metallic": 0.05,
        "trim_roughness": 0.72,
        "ivory": "#F8ECD8",
        "accent": "#D9A441",
        "accent_metallic": 0.55,
        "accent_roughness": 0.4,
        "body_roughness": 0.82,
        "body_metallic": 0.0,
        "crest_mode": "army",
        "bump_strength": 0.14,
        "bump_scale": 11.0,
    },
    "minimal_war_room": {
        "label": "War-Room Alloy",
        "body_mode": "army",
        "trim": "#E8ECF2",
        "trim_metallic": 0.55,
        "trim_roughness": 0.3,
        "ivory": "#F4F7FA",
        "accent": "#E8ECF2",
        "accent_metallic": 0.7,
        "accent_roughness": 0.26,
        "body_roughness": 0.4,
        "body_metallic": 0.2,
        "crest_mode": "army_highlight",
        "bump_strength": 0.015,
        "bump_scale": 42.0,
    },
}

DARK_INK = "#1A1410"

MATERIAL_ROLES = (
    "body",
    "plinth",
    "origin_collar",
    "armor_trim",
    "ivory",
    "crest",
    "accent",
    "dark",
)

# Master objects are authored once and shared across all 16 variants.
MASTER_COLLECTION = "PASA_MASTERS"
RENDER_COLLECTION = "PASA_RENDER"

# Height hierarchy in Blender units (Raja tallest, Padati shortest).
PIECE_HEIGHT = {
    "raja": 1.0,
    "gaja": 0.94,
    "ashva": 0.92,
    "nauka": 0.88,
    "padati": 0.74,
}


def atlas_filename(finish: str, army: str) -> str:
    return f"pasa_miniatures_{finish}_{army}.png"


def atlas_path(finish: str, army: str) -> Path:
    return OUTPUT_DIR / atlas_filename(finish, army)


def atlas_id(finish: str, army: str) -> str:
    return f"{finish}__{army}"
