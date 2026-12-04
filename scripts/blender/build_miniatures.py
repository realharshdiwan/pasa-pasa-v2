"""Render the 16 Pasa miniature atlases headlessly with Blender.

Usage:
    blender -b --factory-startup --python-exit-code 1 \
        --python scripts/blender/build_miniatures.py

Each atlas is 1600x320 RGBA (five 320px cells) and is written to
public/assets/miniatures/. The manifest is generated separately from the
rendered pixels by generate_manifest.py so it can never drift from the files.
"""

from __future__ import annotations

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy
from mathutils import Vector

from pasa_config import (
    ARMY_ORDER,
    ATLAS_HEIGHT,
    ATLAS_WIDTH,
    CAMERA,
    CELL_SIZE,
    COLUMNS,
    FINISH_ORDER,
    MASTER_COLLECTION,
    OUTPUT_DIR,
    PIECE_ORDER,
    RENDER_COLLECTION,
    RENDER,
    VIEW_WIDTH,
    atlas_path,
)
from pasa_materials import build_master_materials, build_variant_materials, clear_variant_materials
from pasa_models import build_master_pieces
from png_utils import strip_text_chunks


def log(message: str) -> None:
    print(f"[pasa-blender] {message}", flush=True)


def reset_scene() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def make_collections() -> tuple[bpy.types.Collection, bpy.types.Collection]:
    scene = bpy.context.scene
    master = bpy.data.collections.new(MASTER_COLLECTION)
    render = bpy.data.collections.new(RENDER_COLLECTION)
    scene.collection.children.link(master)
    scene.collection.children.link(render)
    return master, render


def look_at(obj: bpy.types.Object, target: tuple[float, float, float]) -> None:
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def setup_camera(scene: bpy.types.Scene) -> bpy.types.Object:
    camera_data = bpy.data.cameras.new("PASA_Camera")
    camera = bpy.data.objects.new("PASA_Camera", camera_data)
    scene.collection.objects.link(camera)

    elevation = math.radians(CAMERA["elevation_deg"])
    azimuth = math.radians(CAMERA["azimuth_deg"])
    distance = CAMERA["distance"]
    target = (0.0, 0.0, CAMERA["target_z"])
    camera.location = (
        distance * math.cos(elevation) * math.sin(azimuth),
        -distance * math.cos(elevation) * math.cos(azimuth),
        target[2] + distance * math.sin(elevation),
    )
    look_at(camera, target)

    camera_data.type = "ORTHO"
    camera_data.ortho_scale = CAMERA["ortho_scale"]
    camera_data.lens = 50.0
    camera_data.clip_start = 0.05
    camera_data.clip_end = 100.0
    scene.camera = camera
    return camera


def add_area_light(
    scene: bpy.types.Scene,
    name: str,
    location: tuple[float, float, float],
    energy: float,
    size: float,
    colour: tuple[float, float, float],
    shape: str = "DISK",
) -> bpy.types.Object:
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = energy
    data.shape = shape
    if shape == "RECTANGLE":
        data.size = size
        data.size_y = size * 0.7
    else:
        data.size = size
    data.color = colour
    data.use_shadow = True
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    look_at(obj, (0.0, 0.0, CAMERA["target_z"]))
    return obj


def setup_lighting(scene: bpy.types.Scene) -> None:
    world = bpy.data.worlds.new("PASA_World")
    world.use_nodes = True
    scene.world = world
    background = world.node_tree.nodes.get("Background")
    if background is not None:
        background.inputs["Color"].default_value = (0.030, 0.026, 0.022, 1.0)
        background.inputs["Strength"].default_value = 0.22

    add_area_light(
        scene,
        "PASA_Key",
        (-2.2, -3.0, 3.5),
        110.0,
        3.2,
        (1.0, 0.925, 0.82),
        shape="DISK",
    )
    add_area_light(
        scene,
        "PASA_Fill",
        (3.0, -2.1, 2.1),
        35.0,
        4.0,
        (0.78, 0.86, 1.0),
        shape="RECTANGLE",
    )
    add_area_light(
        scene,
        "PASA_Rim",
        (0.8, 3.0, 3.0),
        70.0,
        2.4,
        (1.0, 0.80, 0.52),
        shape="DISK",
    )
    add_area_light(
        scene,
        "PASA_Top",
        (0.0, 0.2, 4.2),
        25.0,
        2.6,
        (1.0, 0.97, 0.92),
        shape="DISK",
    )


def setup_render(scene: bpy.types.Scene) -> None:
    scene.render.engine = RENDER["engine"]
    scene.cycles.device = RENDER["device"]
    scene.cycles.samples = RENDER["samples"]
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = RENDER["adaptive_threshold"]
    scene.cycles.seed = RENDER["seed"]
    scene.cycles.use_animated_seed = False
    scene.cycles.use_denoising = RENDER["denoise"]
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except TypeError:
        pass
    threads = int(os.environ.get("PASA_THREADS", "0"))
    if threads > 0:
        # Pinning threads removes floating-point accumulation order variance,
        # which is the main source of byte-level drift on CPU Cycles.
        scene.render.threads_mode = "FIXED"
        scene.render.threads = threads
    if os.environ.get("PASA_DETERMINISTIC") == "1":
        # Denoising and adaptive sampling can vary by a few LSBs between runs
        # on some CPUs; disabling them makes rebuilt atlases byte-identical.
        scene.cycles.use_adaptive_sampling = False
        scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.render.threads_mode = "AUTO"

    scene.render.resolution_x = RENDER["resolution_x"]
    scene.render.resolution_y = RENDER["resolution_y"]
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = 1.0
    scene.render.pixel_aspect_y = 1.0
    scene.render.film_transparent = RENDER["film_transparent"]
    scene.render.use_file_extension = True

    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = RENDER["color_mode"]
    scene.render.image_settings.color_depth = RENDER["color_depth"]
    scene.render.image_settings.compression = RENDER["compression"]

    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.35
    scene.view_settings.gamma = 1.0
    scene.display_settings.display_device = "sRGB"


def assign_variant_materials(
    duplicate: bpy.types.Object,
    master: bpy.types.Object,
    variant_materials: dict[str, bpy.types.Material],
) -> None:
    roles = [material.name.replace("MASTER_", "") for material in master.data.materials]
    if len(duplicate.material_slots) != len(roles):
        raise RuntimeError(
            f"Material slot mismatch for {master.name}: "
            f"{len(duplicate.material_slots)} slots vs {len(roles)} roles"
        )
    for index, role in enumerate(roles):
        slot = duplicate.material_slots[index]
        slot.link = "OBJECT"
        slot.material = variant_materials[role]


def render_variant(
    scene: bpy.types.Scene,
    render_collection: bpy.types.Collection,
    masters: dict[str, bpy.types.Object],
    finish: str,
    army: str,
) -> str:
    variant_materials = build_variant_materials(finish, army)
    duplicates: list[bpy.types.Object] = []
    cell_world = VIEW_WIDTH / COLUMNS
    center_offset = (len(PIECE_ORDER) - 1) / 2.0
    azimuth = math.radians(CAMERA["azimuth_deg"])
    right_x = math.cos(azimuth)
    right_y = math.sin(azimuth)

    for index, piece in enumerate(PIECE_ORDER):
        master = masters[piece]
        duplicate = master.copy()
        duplicate.data = master.data
        render_collection.objects.link(duplicate)
        duplicate.name = f"RENDER_{finish}_{army}_{piece}"
        duplicate.hide_render = False
        duplicate.hide_viewport = False
        offset = (index - center_offset) * cell_world
        # Move along the camera's horizontal axis, not world X, so the yawed
        # three-quarter view keeps all five cells on the same screen baseline.
        duplicate.location.x = offset * right_x
        duplicate.location.y = offset * right_y
        assign_variant_materials(duplicate, master, variant_materials)
        duplicates.append(duplicate)

    output_path = atlas_path(finish, army)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(output_path)
    log(f"rendering {finish} / {army} -> {output_path.name}")
    bpy.ops.render.render(write_still=True)
    strip_text_chunks(output_path)

    for duplicate in duplicates:
        bpy.data.objects.remove(duplicate, do_unlink=True)

    clear_variant_materials()
    return str(output_path)


def main() -> None:
    finishes = tuple(
        item.strip()
        for item in os.environ.get("PASA_FINISHES", ",".join(FINISH_ORDER)).split(",")
        if item.strip()
    )
    armies = tuple(
        item.strip()
        for item in os.environ.get("PASA_ARMIES", ",".join(ARMY_ORDER)).split(",")
        if item.strip()
    )
    if os.environ.get("PASA_SAMPLES"):
        RENDER["samples"] = int(os.environ["PASA_SAMPLES"])

    scene = reset_scene()
    master_collection, render_collection = make_collections()
    log(f"Blender {bpy.app.version_string}; {ATLAS_WIDTH}x{ATLAS_HEIGHT} atlases")

    master_materials = build_master_materials()
    masters = build_master_pieces(master_collection, master_materials)
    for master in masters.values():
        master.hide_render = True
        master.hide_viewport = True

    setup_camera(scene)
    setup_lighting(scene)
    setup_render(scene)

    total = len(finishes) * len(armies)
    completed = 0
    for finish in finishes:
        for army in armies:
            render_variant(scene, render_collection, masters, finish, army)
            completed += 1
            log(f"completed {completed}/{total}")

    log("all atlases rendered")
    log(f"cell={CELL_SIZE}px atlas={ATLAS_WIDTH}x{ATLAS_HEIGHT}px")


if __name__ == "__main__":
    main()
