"""Material construction for the Pasa Blender miniature pipeline."""

from __future__ import annotations

import bpy

from pasa_config import ARMIES, DARK_INK, FINISHES, MATERIAL_ROLES


def _srgb_channel_to_linear(value: float) -> float:
    if value <= 0.04045:
        return value / 12.92
    return ((value + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgba(hex_value: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    clean = hex_value.lstrip("#")
    if len(clean) != 6:
        raise ValueError(f"Expected 6-digit hex colour, got {hex_value!r}")
    srgb = tuple(int(clean[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    linear = tuple(_srgb_channel_to_linear(c) for c in srgb)
    return (linear[0], linear[1], linear[2], alpha)


def _set_input(node: bpy.types.Node, name: str, value) -> None:
    socket = node.inputs.get(name)
    if socket is not None:
        socket.default_value = value


def _body_colour(finish_id: str, army_id: str) -> str:
    finish = FINISHES[finish_id]
    army = ARMIES[army_id]
    mode = finish["body_mode"]
    if mode == "obsidian":
        return finish["body"]
    if mode == "terracotta":
        return army["terracotta"]
    return army["primary"]


def _crest_colour(finish_id: str, army_id: str) -> str:
    finish = FINISHES[finish_id]
    army = ARMIES[army_id]
    mode = finish["crest_mode"]
    if mode == "accent":
        return finish["accent"]
    if mode == "army":
        return army["primary"]
    return army["highlight"]


def _role_colour(finish_id: str, army_id: str, role: str) -> str:
    finish = FINISHES[finish_id]
    army = ARMIES[army_id]
    if role == "body":
        return _body_colour(finish_id, army_id)
    if role == "plinth":
        return army["rim"]
    if role == "origin_collar":
        return army["origin_ring"]
    if role == "armor_trim":
        return finish["trim"]
    if role == "ivory":
        return finish["ivory"]
    if role == "crest":
        return _crest_colour(finish_id, army_id)
    if role == "accent":
        return finish["accent"]
    if role == "dark":
        return DARK_INK
    raise KeyError(role)


def _role_surface(finish_id: str, role: str) -> tuple[float, float]:
    finish = FINISHES[finish_id]
    if role == "body":
        return finish["body_metallic"], finish["body_roughness"]
    if role == "plinth":
        return 0.08, 0.48
    if role == "origin_collar":
        return 0.18, 0.36
    if role == "armor_trim":
        return finish["trim_metallic"], finish["trim_roughness"]
    if role == "ivory":
        return 0.0, 0.38
    if role == "crest":
        return 0.35, 0.3
    if role == "accent":
        return finish["accent_metallic"], finish["accent_roughness"]
    if role == "dark":
        return 0.0, 0.62
    raise KeyError(role)


def _build_material(name: str, colour: str, metallic: float, roughness: float,
                    bump_strength: float, bump_scale: float) -> bpy.types.Material:
    material = bpy.data.materials.get(name)
    if material is not None:
        bpy.data.materials.remove(material)
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.diffuse_color = hex_to_linear_rgba(colour)

    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        output = nodes.get("Material Output")
        links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

    _set_input(bsdf, "Base Color", hex_to_linear_rgba(colour))
    _set_input(bsdf, "Metallic", metallic)
    _set_input(bsdf, "Roughness", roughness)
    _set_input(bsdf, "IOR", 1.45)

    # Subtle procedural relief keeps close-up sprites from looking like flat
    # vector art while remaining deterministic and texture-free.
    if bump_strength > 0.0:
        tex = nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = bump_scale
        tex.inputs["Detail"].default_value = 3.0
        tex.inputs["Roughness"].default_value = 0.55
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.018
        links.new(tex.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return material


def build_master_materials() -> dict[str, bpy.types.Material]:
    """Neutral master materials; each piece references these by role."""
    masters: dict[str, bpy.types.Material] = {}
    neutral = {
        "body": ("#B8B8B8", 0.0, 0.5),
        "plinth": ("#707070", 0.0, 0.5),
        "origin_collar": ("#D8D8D8", 0.0, 0.5),
        "armor_trim": ("#E0C070", 0.8, 0.3),
        "ivory": ("#F5F0E6", 0.0, 0.4),
        "crest": ("#C0A060", 0.4, 0.35),
        "accent": ("#E8C860", 0.8, 0.3),
        "dark": (DARK_INK, 0.0, 0.6),
    }
    for role in MATERIAL_ROLES:
        colour, metallic, roughness = neutral[role]
        masters[role] = _build_material(
            f"MASTER_{role}", colour, metallic, roughness, 0.0, 20.0
        )
    return masters


def build_variant_materials(finish_id: str, army_id: str) -> dict[str, bpy.types.Material]:
    finish = FINISHES[finish_id]
    materials: dict[str, bpy.types.Material] = {}
    for role in MATERIAL_ROLES:
        metallic, roughness = _role_surface(finish_id, role)
        materials[role] = _build_material(
            f"VAR_{finish_id}_{army_id}_{role}",
            _role_colour(finish_id, army_id, role),
            metallic,
            roughness,
            finish["bump_strength"] if role in {"body", "plinth"} else 0.0,
            finish["bump_scale"],
        )
    return materials


def clear_variant_materials() -> None:
    for material in list(bpy.data.materials):
        if material.name.startswith("VAR_"):
            bpy.data.materials.remove(material)
