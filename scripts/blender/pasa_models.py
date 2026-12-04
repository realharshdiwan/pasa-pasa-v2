"""Deterministic Blender geometry for the five Pasa Chaturaji divisions.

Coordinate convention: Z is up, X is right, and the front of every piece faces
negative Y (toward the camera). All geometry is authored in world units and
joined into one object per piece so material slots stay consistent.
"""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector

from pasa_config import MATERIAL_ROLES


def _activate_only(obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def _link(obj: bpy.types.Object, collection: bpy.types.Collection) -> None:
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    collection.objects.link(obj)


def _apply_transforms(obj: bpy.types.Object) -> None:
    _activate_only(obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def _apply_bevel(obj: bpy.types.Object, width: float, segments: int = 2) -> None:
    if width <= 0:
        return
    _activate_only(obj)
    modifier = obj.modifiers.new("EdgeBevel", "BEVEL")
    modifier.width = width
    modifier.segments = segments
    modifier.limit_method = "ANGLE"
    modifier.angle_limit = math.radians(40.0)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def _recalc_normals(mesh: bpy.types.Mesh) -> None:
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def _finish_object(
    obj: bpy.types.Object,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    smooth: str = "none",
    bevel: float = 0.0,
) -> bpy.types.Object:
    _link(obj, collection)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    _apply_transforms(obj)
    _apply_bevel(obj, bevel)
    if smooth == "all":
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    elif smooth == "side":
        for polygon in obj.data.polygons:
            polygon.use_smooth = abs(polygon.normal.z) < 0.85
    return obj


def _mesh_object(
    name: str,
    verts: list[tuple[float, float, float]],
    faces: list[tuple[int, ...]],
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    smooth: str = "all",
    bevel: float = 0.0,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(f"{name}_mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    _recalc_normals(mesh)
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return _finish_object(obj, material, collection, smooth=smooth, bevel=bevel)


def add_lathe(
    name: str,
    profile: list[tuple[float, float]],
    segments: int,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    bevel: float = 0.0,
    smooth: str = "all",
    offset_x: float = 0.0,
    offset_y: float = 0.0,
) -> bpy.types.Object:
    verts: list[tuple[float, float, float]] = []
    for radius, z in profile:
        for index in range(segments):
            angle = (index / segments) * math.tau
            verts.append(
                (
                    offset_x + math.cos(angle) * radius,
                    offset_y + math.sin(angle) * radius,
                    z,
                )
            )
    faces: list[tuple[int, ...]] = []
    for ring in range(len(profile) - 1):
        base = ring * segments
        next_base = (ring + 1) * segments
        for index in range(segments):
            nxt = (index + 1) % segments
            faces.append((base + index, base + nxt, next_base + nxt, next_base + index))

    if profile[0][0] > 0.0005:
        bottom_center = len(verts)
        verts.append((offset_x, offset_y, profile[0][1]))
        for index in range(segments):
            nxt = (index + 1) % segments
            faces.append((bottom_center, nxt, index))
    if profile[-1][0] > 0.0005:
        top_center = len(verts)
        verts.append((offset_x, offset_y, profile[-1][1]))
        last = (len(profile) - 1) * segments
        for index in range(segments):
            nxt = (index + 1) % segments
            faces.append((top_center, last + index, last + nxt))

    return _mesh_object(name, verts, faces, material, collection, smooth=smooth, bevel=bevel)


def add_extruded_polygon(
    name: str,
    points_xz: list[tuple[float, float]],
    thickness_y: float,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    bevel: float = 0.004,
    smooth: str = "none",
) -> bpy.types.Object:
    half = thickness_y * 0.5
    count = len(points_xz)
    verts: list[tuple[float, float, float]] = []
    for x, z in points_xz:
        verts.append((x, -half, z))
    for x, z in points_xz:
        verts.append((x, half, z))
    faces: list[tuple[int, ...]] = []
    faces.append(tuple(range(count - 1, -1, -1)))
    faces.append(tuple(range(count, count * 2)))
    for index in range(count):
        nxt = (index + 1) % count
        faces.append((index, nxt, count + nxt, count + index))
    return _mesh_object(name, verts, faces, material, collection, smooth=smooth, bevel=bevel)


def add_tube(
    name: str,
    points: list[tuple[float, float, float]],
    radius: float,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    resolution: int = 12,
    bevel_resolution: int = 6,
) -> bpy.types.Object:
    curve = bpy.data.curves.new(f"{name}_curve", "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = resolution
    curve.bevel_depth = radius
    curve.bevel_resolution = bevel_resolution
    curve.use_fill_caps = True

    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, co in zip(spline.bezier_points, points):
        point.co = co
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"

    obj = bpy.data.objects.new(name, curve)
    collection.objects.link(obj)
    _activate_only(obj)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.object
    return _finish_object(obj, material, collection, smooth="all", bevel=0.0)


def add_box(
    name: str,
    location: tuple[float, float, float],
    size: tuple[float, float, float],
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    bevel: float = 0.006,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    return _finish_object(obj, material, collection, smooth="none", bevel=bevel)


def add_cylinder(
    name: str,
    location: tuple[float, float, float],
    radius: float,
    depth: float,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    vertices: int = 24,
    bevel: float = 0.0,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=depth, location=location, rotation=rotation
    )
    obj = bpy.context.object
    obj.name = name
    return _finish_object(obj, material, collection, smooth="side", bevel=bevel)


def add_cone(
    name: str,
    location: tuple[float, float, float],
    radius1: float,
    radius2: float,
    depth: float,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    vertices: int = 24,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.name = name
    return _finish_object(obj, material, collection, smooth="side", bevel=0.0)


def add_sphere(
    name: str,
    location: tuple[float, float, float],
    radius: float,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0),
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=32, ring_count=16, radius=radius, location=location, rotation=rotation
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    return _finish_object(obj, material, collection, smooth="all", bevel=0.0)


def add_torus(
    name: str,
    location: tuple[float, float, float],
    major_radius: float,
    minor_radius: float,
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    major_segments: int = 32,
    minor_segments: int = 12,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_radius,
        minor_radius=minor_radius,
        major_segments=major_segments,
        minor_segments=minor_segments,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.name = name
    return _finish_object(obj, material, collection, smooth="all", bevel=0.0)


def _add_shared_base(
    parts: list[bpy.types.Object],
    mats: dict[str, bpy.types.Material],
    collection: bpy.types.Collection,
    prefix: str,
    radius: float = 0.40,
) -> None:
    parts.append(
        add_lathe(
            f"{prefix}_plinth",
            [
                (radius, 0.0),
                (radius * 1.005, 0.018),
                (radius * 0.995, 0.038),
                (radius * 0.925, 0.055),
                (radius * 0.905, 0.075),
            ],
            36,
            mats["plinth"],
            collection,
            bevel=0.004,
        )
    )
    parts.append(
        add_torus(
            f"{prefix}_plinth_rim",
            (0.0, 0.0, 0.056),
            radius * 0.94,
            0.011,
            mats["accent"],
            collection,
        )
    )
    parts.append(
        add_lathe(
            f"{prefix}_origin_collar",
            [
                (radius * 0.89, 0.072),
                (radius * 0.895, 0.09),
                (radius * 0.875, 0.108),
                (radius * 0.83, 0.124),
                (radius * 0.78, 0.145),
            ],
            36,
            mats["body"],
            collection,
            bevel=0.003,
        )
    )
    parts.append(
        add_torus(
            f"{prefix}_origin_ring",
            (0.0, 0.0, 0.106),
            radius * 0.874,
            0.009,
            mats["origin_collar"],
            collection,
        )
    )
    parts.append(
        add_lathe(
            f"{prefix}_deck",
            [
                (radius * 0.78, 0.14),
                (radius * 0.79, 0.16),
                (radius * 0.72, 0.175),
            ],
            36,
            mats["body"],
            collection,
            bevel=0.003,
        )
    )
    for index in range(4):
        angle = math.radians(45 + index * 90)
        parts.append(
            add_sphere(
                f"{prefix}_stud_{index}",
                (math.cos(angle) * radius * 0.95, math.sin(angle) * radius * 0.95, 0.048),
                0.014,
                mats["accent"],
                collection,
            )
        )


def _build_raja(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    _add_shared_base(parts, mats, collection, "raja", 0.40)

    parts.append(
        add_lathe(
            "raja_column",
            [
                (0.205, 0.17),
                (0.19, 0.24),
                (0.17, 0.32),
                (0.185, 0.40),
                (0.225, 0.46),
                (0.245, 0.50),
            ],
            32,
            mats["body"],
            collection,
            bevel=0.003,
        )
    )
    for index in range(8):
        angle = (index / 8.0) * math.tau
        parts.append(
            add_cylinder(
                f"raja_flute_{index}",
                (math.cos(angle) * 0.185, math.sin(angle) * 0.185, 0.31),
                0.011,
                0.26,
                mats["armor_trim"],
                collection,
                vertices=12,
            )
        )

    parts.append(add_torus("raja_pavilion_ring", (0, 0, 0.50), 0.252, 0.02, mats["accent"], collection))
    parts.append(
        add_cylinder("raja_sanctum", (0, 0, 0.585), 0.17, 0.17, mats["body"], collection, vertices=32)
    )

    # Gold arch frame with a dark inset doorway on the front face.
    arch_outer = [
        (-0.075, 0.50),
        (0.075, 0.50),
        (0.075, 0.575),
        (0.045, 0.615),
        (-0.045, 0.615),
        (-0.075, 0.575),
    ]
    arch_inner = [
        (-0.052, 0.515),
        (0.052, 0.515),
        (0.052, 0.57),
        (0.032, 0.596),
        (-0.032, 0.596),
        (-0.052, 0.57),
    ]
    parts.append(
        add_extruded_polygon(
            "raja_door_frame", arch_outer, 0.012, mats["accent"], collection, bevel=0.002
        )
    )
    parts.append(
        add_extruded_polygon(
            "raja_door_inset", arch_inner, 0.018, mats["dark"], collection, bevel=0.001
        )
    )
    for door in (parts[-2], parts[-1]):
        door.location.y = -0.168

    for index in range(6):
        angle = (index / 6.0) * math.tau + math.radians(30)
        parts.append(
            add_cylinder(
                f"raja_pillar_{index}",
                (math.cos(angle) * 0.218, math.sin(angle) * 0.218, 0.585),
                0.017,
                0.17,
                mats["accent"],
                collection,
                vertices=12,
            )
        )

    parts.append(
        add_lathe(
            "raja_dome",
            [
                (0.245, 0.645),
                (0.24, 0.69),
                (0.215, 0.745),
                (0.17, 0.80),
                (0.105, 0.845),
                (0.045, 0.875),
                (0.022, 0.90),
            ],
            36,
            mats["body"],
            collection,
            bevel=0.002,
        )
    )
    for index in range(8):
        angle = (index / 8.0) * math.tau
        parts.append(
            add_tube(
                f"raja_dome_rib_{index}",
                [
                    (math.cos(angle) * 0.235, math.sin(angle) * 0.235, 0.655),
                    (math.cos(angle) * 0.19, math.sin(angle) * 0.19, 0.755),
                    (math.cos(angle) * 0.095, math.sin(angle) * 0.095, 0.845),
                    (math.cos(angle) * 0.025, math.sin(angle) * 0.025, 0.895),
                ],
                0.006,
                mats["armor_trim"],
                collection,
                resolution=8,
                bevel_resolution=3,
            )
        )

    # Amalaka-style neck and a compact chhatri cap crown the onion dome.
    parts.append(
        add_lathe(
            "raja_amalaka",
            [
                (0.085, 0.862),
                (0.092, 0.872),
                (0.085, 0.882),
                (0.065, 0.89),
            ],
            28,
            mats["armor_trim"],
            collection,
            bevel=0.002,
        )
    )
    parts.append(add_torus("raja_canopy_rim", (0, 0, 0.884), 0.078, 0.009, mats["accent"], collection))
    parts.append(
        add_lathe(
            "raja_chhatri_canopy",
            [
                (0.058, 0.888),
                (0.062, 0.894),
                (0.045, 0.900),
                (0.02, 0.906),
            ],
            24,
            mats["accent"],
            collection,
            bevel=0.001,
        )
    )

    parts.append(add_sphere("raja_finial_orb", (0, 0, 0.925), 0.034, mats["crest"], collection))
    parts.append(
        add_lathe(
            "raja_finial_spire",
            [
                (0.03, 0.945),
                (0.024, 0.962),
                (0.011, 0.985),
                (0.004, 1.0),
            ],
            24,
            mats["crest"],
            collection,
            bevel=0.001,
        )
    )
    parts.append(add_sphere("raja_crest_gem", (0, -0.205, 0.755), 0.032, mats["crest"], collection))
    return parts


def _build_gaja(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    _add_shared_base(parts, mats, collection, "gaja", 0.40)

    for index, (x, y) in enumerate(((-0.14, -0.10), (0.14, -0.10), (-0.14, 0.10), (0.14, 0.10))):
        parts.append(
            add_cone(
                f"gaja_leg_{index}",
                (x, y, 0.27),
                0.078,
                0.06,
                0.20,
                mats["body"],
                collection,
                vertices=20,
            )
        )
        parts.append(
            add_torus(
                f"gaja_anklet_{index}",
                (x, y, 0.205),
                0.073,
                0.012,
                mats["accent"],
                collection,
            )
        )

    parts.append(
        add_sphere("gaja_torso", (0, 0, 0.46), 1.0, mats["body"], collection, scale=(0.24, 0.17, 0.20))
    )
    parts.append(
        add_box(
            "gaja_caparison",
            (0, 0, 0.555),
            (0.36, 0.27, 0.10),
            mats["armor_trim"],
            collection,
            bevel=0.02,
        )
    )
    for side in (-1, 1):
        for index in range(4):
            parts.append(
                add_box(
                    f"gaja_fringe_{side}_{index}",
                    (-0.12 + index * 0.08, side * 0.142, 0.505),
                    (0.035, 0.015, 0.055),
                    mats["accent"],
                    collection,
                    bevel=0.004,
                )
            )

    parts.append(
        add_sphere("gaja_head", (0.21, -0.01, 0.61), 1.0, mats["body"], collection, scale=(0.135, 0.13, 0.14))
    )
    for side in (-1, 1):
        parts.append(
            add_sphere(
                f"gaja_ear_{side}",
                (0.17, side * 0.135, 0.635),
                1.0,
                mats["body"],
                collection,
                scale=(0.075, 0.024, 0.10),
                rotation=(math.radians(side * 14), 0, 0),
            )
        )

    parts.append(
        add_tube(
            "gaja_trunk",
            [
                (0.30, -0.015, 0.585),
                (0.375, -0.02, 0.52),
                (0.415, -0.02, 0.43),
                (0.405, -0.02, 0.36),
                (0.36, -0.02, 0.385),
            ],
            0.035,
            mats["body"],
            collection,
        )
    )
    for side in (-1, 1):
        parts.append(
            add_tube(
                f"gaja_tusk_{side}",
                [
                    (0.27, side * 0.07, 0.50),
                    (0.36, side * 0.105, 0.47),
                    (0.445, side * 0.115, 0.515),
                ],
                0.017,
                mats["ivory"],
                collection,
                resolution=8,
                bevel_resolution=4,
            )
        )
        parts.append(
            add_sphere(f"gaja_eye_{side}", (0.315, side * 0.075, 0.645), 0.012, mats["dark"], collection)
        )

    for side in (-1, 1):
        parts.append(
            add_sphere(
                f"gaja_ear_rim_{side}",
                (0.17, side * 0.150, 0.635),
                1.0,
                mats["accent"],
                collection,
                scale=(0.083, 0.008, 0.109),
            )
        )
    parts.append(add_sphere("gaja_forehead_gem", (0.33, -0.005, 0.675), 0.028, mats["crest"], collection))

    parts.append(
        add_box("gaja_howdah_base", (-0.04, 0, 0.71), (0.25, 0.23, 0.16), mats["body"], collection, bevel=0.018)
    )
    parts.append(
        add_box("gaja_howdah_rim", (-0.04, 0, 0.795), (0.27, 0.25, 0.025), mats["accent"], collection, bevel=0.006)
    )
    howdah_arch_outer = [
        (-0.13, 0.635),
        (0.05, 0.635),
        (0.05, 0.715),
        (0.02, 0.75),
        (-0.10, 0.75),
        (-0.13, 0.715),
    ]
    howdah_arch_inner = [
        (-0.105, 0.65),
        (0.025, 0.65),
        (0.025, 0.71),
        (0.005, 0.732),
        (-0.085, 0.732),
        (-0.105, 0.71),
    ]
    parts.append(
        add_extruded_polygon(
            "gaja_howdah_arch_frame", howdah_arch_outer, 0.012, mats["accent"], collection, bevel=0.002
        )
    )
    parts.append(
        add_extruded_polygon(
            "gaja_howdah_arch_inset", howdah_arch_inner, 0.018, mats["dark"], collection, bevel=0.001
        )
    )
    for door in (parts[-2], parts[-1]):
        door.location.y = -0.118
    for index in range(4):
        angle = (index / 4.0) * math.tau + math.radians(45)
        parts.append(
            add_cylinder(
                f"gaja_howdah_post_{index}",
                (-0.04 + math.cos(angle) * 0.10, math.sin(angle) * 0.10, 0.72),
                0.014,
                0.16,
                mats["accent"],
                collection,
                vertices=10,
            )
        )
    for index in range(8):
        angle = (index / 8.0) * math.tau
        parts.append(
            add_box(
                f"gaja_crenellation_{index}",
                (-0.04 + math.cos(angle) * 0.115, math.sin(angle) * 0.105, 0.795),
                (0.045, 0.04, 0.05),
                mats["armor_trim"],
                collection,
                bevel=0.004,
            )
        )
    parts.append(
        add_lathe(
            "gaja_howdah_dome",
            [
                (0.125, 0.805),
                (0.12, 0.835),
                (0.09, 0.87),
                (0.045, 0.90),
                (0.012, 0.925),
            ],
            28,
            mats["crest"],
            collection,
            bevel=0.002,
            offset_x=-0.04,
        )
    )
    parts.append(add_sphere("gaja_howdah_finial", (-0.04, 0, 0.94), 0.028, mats["crest"], collection))
    return parts


def _build_ashva(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    _add_shared_base(parts, mats, collection, "ashva", 0.39)

    # A sculpted knight-bust profile: chest, arched neck, long muzzle, ears.
    bust_profile = [
        (-0.18, 0.16),
        (0.18, 0.16),
        (0.24, 0.34),
        (0.22, 0.50),
        (0.18, 0.58),
        (0.27, 0.66),
        (0.40, 0.70),
        (0.42, 0.77),
        (0.32, 0.85),
        (0.27, 0.95),
        (0.20, 0.88),
        (0.10, 0.82),
        (0.02, 0.70),
        (-0.18, 0.50),
        (-0.22, 0.30),
        (-0.20, 0.20),
    ]
    parts.append(
        add_extruded_polygon(
            "ashva_bust", bust_profile, 0.22, mats["body"], collection, bevel=0.018
        )
    )

    mane_points = [
        (0.10, 0.82),
        (0.02, 0.72),
        (-0.02, 0.78),
        (-0.06, 0.66),
        (-0.10, 0.70),
        (-0.13, 0.56),
        (-0.16, 0.60),
        (-0.18, 0.48),
        (0.0, 0.50),
        (0.06, 0.62),
        (0.10, 0.74),
    ]
    parts.append(
        add_extruded_polygon(
            "ashva_mane", mane_points, 0.25, mats["armor_trim"], collection, bevel=0.007
        )
    )
    parts.append(
        add_tube(
            "ashva_mane_edge",
            [
                (0.10, -0.13, 0.82),
                (-0.02, -0.13, 0.78),
                (-0.10, -0.13, 0.70),
                (-0.16, -0.13, 0.60),
                (-0.18, -0.13, 0.48),
            ],
            0.009,
            mats["accent"],
            collection,
            resolution=8,
            bevel_resolution=3,
        )
    )

    for side in (-1, 1):
        parts.append(
            add_cone(
                f"ashva_ear_{side}",
                (0.245, side * 0.10, 0.91),
                0.032,
                0.0,
                0.10,
                mats["armor_trim"],
                collection,
                vertices=12,
            )
        )
        parts.append(
            add_sphere(f"ashva_eye_{side}", (0.315, side * 0.115, 0.80), 0.013, mats["dark"], collection)
        )
        parts.append(
            add_sphere(f"ashva_nostril_{side}", (0.405, side * 0.065, 0.745), 0.009, mats["dark"], collection)
        )

    parts.append(
        add_torus(
            "ashva_bridle",
            (0.355, 0, 0.745),
            0.072,
            0.012,
            mats["accent"],
            collection,
            rotation=(0, math.radians(90), 0),
        )
    )
    parts.append(
        add_box("ashva_saddle", (0.0, 0, 0.505), (0.24, 0.28, 0.07), mats["armor_trim"], collection, bevel=0.012)
    )
    parts.append(
        add_box("ashva_saddle_trim", (0.0, 0, 0.542), (0.25, 0.29, 0.015), mats["accent"], collection, bevel=0.004)
    )
    parts.append(
        add_box("ashva_breastplate", (0.15, 0, 0.42), (0.09, 0.25, 0.13), mats["armor_trim"], collection, bevel=0.01)
    )
    parts.append(add_sphere("ashva_plume", (0.23, 0, 0.955), 0.032, mats["crest"], collection))
    parts.append(
        add_cone("ashva_plume_tip", (0.23, 0, 0.99), 0.022, 0.0, 0.06, mats["crest"], collection, vertices=12)
    )

    parts.append(
        add_tube(
            "ashva_tail",
            [
                (-0.20, 0.0, 0.50),
                (-0.30, 0.02, 0.38),
                (-0.35, 0.04, 0.25),
            ],
            0.05,
            mats["body"],
            collection,
            resolution=10,
            bevel_resolution=4,
        )
    )
    parts.append(add_sphere("ashva_tail_tuft", (-0.36, 0.05, 0.19), 1.0, mats["crest"], collection, scale=(0.05, 0.045, 0.10)))

    for side in (-1, 1):
        parts.append(
            add_cone(
                f"ashva_leg_{side}",
                (0.12, side * 0.08, 0.26),
                0.06,
                0.048,
                0.22,
                mats["body"],
                collection,
                vertices=16,
            )
        )
        parts.append(
            add_cylinder(
                f"ashva_hoof_{side}",
                (0.12, side * 0.08, 0.16),
                0.064,
                0.045,
                mats["dark"],
                collection,
                vertices=16,
            )
        )
    return parts


def _build_nauka(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    _add_shared_base(parts, mats, collection, "nauka", 0.40)

    sections = [
        (-0.38, 0.005, 0.30, 0.35),
        (-0.30, 0.085, 0.25, 0.365),
        (-0.12, 0.15, 0.215, 0.375),
        (0.10, 0.15, 0.215, 0.375),
        (0.30, 0.085, 0.25, 0.365),
        (0.40, 0.005, 0.30, 0.35),
    ]
    verts: list[tuple[float, float, float]] = []
    for x, half_width, bottom_z, top_z in sections:
        verts.append((x, -half_width, top_z))
        verts.append((x, 0.0, bottom_z))
        verts.append((x, half_width, top_z))
    faces: list[tuple[int, ...]] = []
    for index in range(len(sections) - 1):
        a = index * 3
        b = (index + 1) * 3
        faces.append((a, b, b + 1, a + 1))
        faces.append((a + 1, b + 1, b + 2, a + 2))
    faces.append((0, 1, 2))
    last = (len(sections) - 1) * 3
    faces.append((last, last + 2, last + 1))
    parts.append(
        _mesh_object("nauka_hull", verts, faces, mats["body"], collection, smooth="none", bevel=0.008)
    )

    # Deck planks
    deck_verts: list[tuple[float, float, float]] = []
    for x, half_width, _bottom_z, top_z in sections:
        deck_verts.append((x, -half_width, top_z))
        deck_verts.append((x, half_width, top_z))
    deck_faces: list[tuple[int, ...]] = []
    for index in range(len(sections) - 1):
        a = index * 2
        b = (index + 1) * 2
        deck_faces.append((a, a + 1, b + 1, b))
    parts.append(
        _mesh_object("nauka_deck", deck_verts, deck_faces, mats["ivory"], collection, smooth="none", bevel=0.004)
    )

    for side in (-1, 1):
        parts.append(
            add_tube(
                f"nauka_gunwale_{side}",
                [
                    (x, side * half_width, top_z + 0.006)
                    for x, half_width, _bottom_z, top_z in sections
                ],
                0.012,
                mats["accent"],
                collection,
                resolution=8,
                bevel_resolution=3,
            )
        )
    for x, label in ((-0.395, "bow"), (0.415, "stern")):
        parts.append(add_sphere(f"nauka_{label}_finial", (x, 0, 0.35), 0.035, mats["crest"], collection))
        parts.append(
            add_cone(
                f"nauka_{label}_spire",
                (x, 0, 0.39),
                0.028,
                0.0,
                0.07,
                mats["crest"],
                collection,
                vertices=12,
            )
        )

    parts.append(
        add_cylinder("nauka_mast", (0, 0, 0.60), 0.022, 0.46, mats["accent"], collection, vertices=16)
    )
    parts.append(add_torus("nauka_crows_nest", (0, 0, 0.80), 0.045, 0.009, mats["accent"], collection))
    parts.append(
        add_extruded_polygon(
            "nauka_main_sail",
            [(-0.02, 0.42), (0.30, 0.46), (0.22, 0.68), (0.02, 0.83)],
            0.03,
            mats["ivory"],
            collection,
            bevel=0.008,
        )
    )
    parts.append(
        add_extruded_polygon(
            "nauka_aft_sail",
            [(-0.30, 0.42), (-0.04, 0.42), (-0.04, 0.72), (-0.22, 0.60)],
            0.026,
            mats["crest"],
            collection,
            bevel=0.007,
        )
    )
    for index, (z, half) in enumerate(((0.47, 0.14), (0.55, 0.12), (0.63, 0.09), (0.71, 0.055))):
        parts.append(
            add_cylinder(
                f"nauka_batten_{index}",
                (0.08 + half * 0.45, -0.018, z),
                0.007,
                half * 2.0,
                mats["accent"],
                collection,
                rotation=(0, math.radians(90), math.radians(-12)),
                vertices=8,
            )
        )
    parts.append(
        add_extruded_polygon(
            "nauka_pennant",
            [(0.0, 0.86), (0.10, 0.835), (0.0, 0.81)],
            0.012,
            mats["crest"],
            collection,
            bevel=0.002,
        )
    )
    for side in (-1, 1):
        parts.append(
            add_cylinder(
                f"nauka_oar_{side}",
                (-0.12, side * 0.20, 0.29),
                0.011,
                0.30,
                mats["armor_trim"],
                collection,
                rotation=(math.radians(90), 0, math.radians(side * 24)),
                vertices=10,
            )
        )
    return parts


def _build_padati(collection: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    _add_shared_base(parts, mats, collection, "padati", 0.37)

    parts.append(
        add_lathe(
            "padati_torso",
            [
                (0.165, 0.17),
                (0.19, 0.25),
                (0.185, 0.34),
                (0.16, 0.40),
                (0.125, 0.45),
            ],
            28,
            mats["body"],
            collection,
            bevel=0.003,
        )
    )
    parts.append(add_torus("padati_shoulder_ring", (0, 0, 0.405), 0.15, 0.022, mats["armor_trim"], collection))
    for side in (-1, 1):
        parts.append(
            add_sphere(
                f"padati_shoulder_{side}",
                (side * 0.15, 0, 0.405),
                0.055,
                mats["armor_trim"],
                collection,
                scale=(1.0, 0.9, 0.8),
            )
        )

    parts.append(add_sphere("padati_head", (0, 0, 0.525), 0.098, mats["body"], collection))
    parts.append(
        add_lathe(
            "padati_helmet",
            [
                (0.105, 0.56),
                (0.115, 0.59),
                (0.095, 0.625),
                (0.055, 0.65),
                (0.02, 0.665),
            ],
            24,
            mats["crest"],
            collection,
            bevel=0.002,
        )
    )
    parts.append(add_torus("padati_turban", (0, 0, 0.575), 0.105, 0.014, mats["armor_trim"], collection))
    parts.append(
        add_cone("padati_plume", (0, 0, 0.70), 0.035, 0.0, 0.11, mats["crest"], collection, vertices=12)
    )
    parts.append(add_sphere("padati_plume_orb", (0, 0, 0.66), 0.026, mats["accent"], collection))
    parts.append(add_box("padati_visor", (0, -0.088, 0.532), (0.105, 0.018, 0.024), mats["dark"], collection, bevel=0.003))

    shield_points = [
        (-0.03, 0.23),
        (0.13, 0.27),
        (0.155, 0.40),
        (0.065, 0.49),
        (-0.035, 0.44),
        (-0.085, 0.34),
    ]
    shield = add_extruded_polygon(
        "padati_shield", shield_points, 0.045, mats["armor_trim"], collection, bevel=0.006
    )
    shield.location.y = -0.165
    parts.append(shield)
    parts.append(add_sphere("padati_shield_boss", (0.05, -0.195, 0.36), 0.037, mats["crest"], collection))
    parts.append(
        add_cylinder(
            "padati_spear",
            (-0.20, -0.10, 0.43),
            0.012,
            0.54,
            mats["armor_trim"],
            collection,
            vertices=10,
        )
    )
    parts.append(
        add_cone(
            "padati_spearhead",
            (-0.20, -0.10, 0.73),
            0.032,
            0.0,
            0.09,
            mats["ivory"],
            collection,
            vertices=12,
        )
    )
    parts.append(add_sphere("padati_spear_tassel", (-0.20, -0.10, 0.675), 0.024, mats["crest"], collection))
    parts.append(
        add_cylinder(
            "padati_arm_shield",
            (-0.10, -0.07, 0.36),
            0.03,
            0.18,
            mats["body"],
            collection,
            rotation=(math.radians(70), 0, math.radians(-25)),
            vertices=12,
        )
    )
    parts.append(
        add_cylinder(
            "padati_arm_spear",
            (-0.15, -0.06, 0.40),
            0.028,
            0.17,
            mats["body"],
            collection,
            rotation=(math.radians(30), 0, math.radians(-35)),
            vertices=12,
        )
    )
    return parts


_BUILDERS = {
    "raja": _build_raja,
    "gaja": _build_gaja,
    "ashva": _build_ashva,
    "nauka": _build_nauka,
    "padati": _build_padati,
}


def build_master_pieces(
    collection: bpy.types.Collection,
    mats: dict[str, bpy.types.Material],
) -> dict[str, bpy.types.Object]:
    masters: dict[str, bpy.types.Object] = {}
    for piece, builder in _BUILDERS.items():
        parts = builder(collection, mats)
        bpy.ops.object.select_all(action="DESELECT")
        for part in parts:
            part.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        bpy.ops.object.join()
        joined = bpy.context.object
        joined.name = f"MASTER_{piece}"
        joined.data.name = f"MASTER_{piece}_mesh"

        # Guarantee every role has a slot so variant assignment is stable.
        present = {material.name.replace("MASTER_", "") for material in joined.data.materials}
        for role in MATERIAL_ROLES:
            if role not in present:
                joined.data.materials.append(mats[role])

        masters[piece] = joined
    return masters
