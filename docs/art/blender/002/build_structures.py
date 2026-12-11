"""Headless Blender 4.5 script to build and render 2D stronghold structures (Req 002).

Usage:
    D:\\Blender\\blender.exe --background --python docs/art/blender/002/build_structures.py -- --only tower
"""

import argparse
import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Matrix, Vector


# ---------------------------------------------------------------------------
# Paths & Constants
# ---------------------------------------------------------------------------
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "assets", "battle", "structures")
ANCHORS_PATH = os.path.join(OUT_DIR, "anchors.json")

IMG_SIZE = 512
ORTHO_SCALE = 9.2  # ~390-405 px height for 7m tower, >=8 px margin even for 8m camp
CAM_PITCH_DEG = 35.0  # Camera looks down 35 deg -> Rotation X = 55 deg
CAM_ROT_X = math.radians(90.0 - CAM_PITCH_DEG)
CAM_DIST = 25.0
CAM_SHIFT_Y = 0.375  # Maps world (0,0,0) to pixel (256, 448) on 512x512 canvas
STRUCT_ROT_Z = math.radians(-18.0)  # Reveals right side slightly

OUTLINE_HEX = "#2a1a14"


# ---------------------------------------------------------------------------
# Color & Math Helpers
# ---------------------------------------------------------------------------
def srgb_channel_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgba(hex_str: str, alpha: float = 1.0):
    h = hex_str.lstrip("#")
    r = srgb_channel_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_channel_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_channel_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def hex_to_linear_rgb(hex_str: str):
    r, g, b, _ = hex_to_linear_rgba(hex_str)
    return (r, g, b)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def ensure_collection(name: str):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_to_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


# ---------------------------------------------------------------------------
# Scene, Camera, Lighting, Freestyle Setup
# ---------------------------------------------------------------------------
def setup_render_and_freestyle(scene):
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = IMG_SIZE
    scene.render.resolution_y = IMG_SIZE
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True

    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    # EEVEE Next shadow settings for clean cel-shaded edges
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 32

    # Freestyle dark brown outline (#2a1a14, ~2.1 px on 512x512)
    scene.render.use_freestyle = True
    scene.render.line_thickness_mode = "ABSOLUTE"
    scene.render.line_thickness = 2.1

    view_layer = scene.view_layers[0]
    view_layer.use_freestyle = True
    fset = view_layer.freestyle_settings
    fset.crease_angle = math.radians(125.0)

    if len(fset.linesets) == 0:
        lineset = fset.linesets.new("OutlineSet")
    else:
        lineset = fset.linesets[0]

    lineset.select_silhouette = True
    lineset.select_border = True
    lineset.select_crease = True
    lineset.select_contour = True
    lineset.select_external_contour = True
    lineset.select_edge_mark = False
    lineset.select_material_boundary = False

    linestyle = lineset.linestyle
    if linestyle is None:
        linestyle = bpy.data.linestyles.new("OutlineStyle")
        lineset.linestyle = linestyle
    linestyle.color = hex_to_linear_rgb(OUTLINE_HEX)
    linestyle.alpha = 1.0
    linestyle.thickness = 2.1
    linestyle.caps = "ROUND"


def setup_camera(scene):
    cam_data = bpy.data.cameras.new("OrthoCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ORTHO_SCALE
    cam_data.sensor_fit = "AUTO"
    cam_data.shift_x = 0.0
    cam_data.shift_y = CAM_SHIFT_Y
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0

    cam_obj = bpy.data.objects.new("OrthoCam", cam_data)
    scene.collection.objects.link(cam_obj)

    cam_obj.location = (
        0.0,
        -CAM_DIST * math.sin(CAM_ROT_X),
        CAM_DIST * math.cos(CAM_ROT_X),
    )
    cam_obj.rotation_euler = Euler((CAM_ROT_X, 0.0, 0.0), "XYZ")
    scene.camera = cam_obj

    # Verify anchor (0, 0, 0) -> (256, 448)
    bpy.context.view_layer.update()
    co = world_to_camera_view(scene, cam_obj, Vector((0.0, 0.0, 0.0)))
    px = co.x * IMG_SIZE
    py = (1.0 - co.y) * IMG_SIZE
    if abs(px - 256.0) > 0.1 or abs(py - 448.0) > 0.1:
        raise RuntimeError(f"Anchor projection mismatch: ({px:.3f}, {py:.3f}) != (256, 448)")
    print(f"[CAM] Verified origin (0,0,0) -> ({px:.2f}, {py:.2f})")
    return cam_obj


def setup_lighting(scene):
    # Subtle warm ambient world
    world = bpy.data.worlds.new("CelWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_linear_rgba("#fff0d4")
        bg.inputs["Strength"].default_value = 0.16

    # Main sunset Sun light from upper-left-front (-0.7, -0.5, 0.85) -> origin
    main_data = bpy.data.lights.new("MainSun", type="SUN")
    main_data.color = hex_to_linear_rgb("#ffe6b0")
    main_data.energy = 3.2
    main_data.angle = math.radians(4.0)
    main_data.use_shadow = True
    main_obj = bpy.data.objects.new("MainSun", main_data)
    scene.collection.objects.link(main_obj)
    main_dir = Vector((0.7, 0.5, -0.85)).normalized()
    main_obj.rotation_euler = main_dir.to_track_quat("-Z", "Y").to_euler()

    # Cool rim/fill Sun from right-back (0.75, 0.65, 0.5) -> origin (25% energy)
    rim_data = bpy.data.lights.new("RimSun", type="SUN")
    rim_data.color = hex_to_linear_rgb("#8a7cc8")
    rim_data.energy = 0.8
    rim_data.use_shadow = False
    rim_obj = bpy.data.objects.new("RimSun", rim_data)
    scene.collection.objects.link(rim_obj)
    rim_dir = Vector((-0.75, -0.65, -0.5)).normalized()
    rim_obj.rotation_euler = rim_dir.to_track_quat("-Z", "Y").to_euler()


# ---------------------------------------------------------------------------
# 3-Step Cel-Shaded Material Builder
# ---------------------------------------------------------------------------
def make_toon_mat(
    name: str,
    shadow_hex: str,
    mid_hex: str,
    hi_hex: str,
    grain_scale: float = 7.0,
    grain_amt: float = 0.08,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (800, 0)

    diff = nodes.new("ShaderNodeBsdfDiffuse")
    diff.location = (-350, 120)
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    diff.inputs["Roughness"].default_value = 0.0

    s2rgb = nodes.new("ShaderNodeShaderToRGB")
    s2rgb.location = (-160, 120)
    links.new(diff.outputs["BSDF"], s2rgb.inputs["Shader"])

    rgb2bw = nodes.new("ShaderNodeRGBToBW")
    rgb2bw.location = (30, 120)
    links.new(s2rgb.outputs["Color"], rgb2bw.inputs["Color"])

    # Ambient occlusion in crevices
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.location = (-160, -80)
    ao.samples = 8
    ao.inputs["Distance"].default_value = 0.45

    ao_mix = nodes.new("ShaderNodeMath")
    ao_mix.location = (30, -40)
    ao_mix.operation = "MULTIPLY"
    links.new(ao.outputs["AO"], ao_mix.inputs[0])
    ao_mix.inputs[1].default_value = 0.35

    ao_base = nodes.new("ShaderNodeMath")
    ao_base.location = (180, -40)
    ao_base.operation = "ADD"
    ao_base.inputs[1].default_value = 0.65
    links.new(ao_mix.outputs["Value"], ao_base.inputs[0])

    lit_ao = nodes.new("ShaderNodeMath")
    lit_ao.location = (220, 120)
    lit_ao.operation = "MULTIPLY"
    lit_ao.use_clamp = True
    links.new(rgb2bw.outputs["Val"], lit_ao.inputs[0])
    links.new(ao_base.outputs["Value"], lit_ao.inputs[1])

    # Subtle hand-painted grain modulation before ramp
    tex_coord = nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-350, -260)

    noise = nodes.new("ShaderNodeTexNoise")
    noise.location = (-160, -260)
    noise.inputs["Scale"].default_value = grain_scale
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.55
    links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])

    grain_sub = nodes.new("ShaderNodeMath")
    grain_sub.location = (20, -260)
    grain_sub.operation = "SUBTRACT"
    links.new(noise.outputs["Fac"], grain_sub.inputs[0])
    grain_sub.inputs[1].default_value = 0.5

    grain_mul = nodes.new("ShaderNodeMath")
    grain_mul.location = (180, -260)
    grain_mul.operation = "MULTIPLY"
    links.new(grain_sub.outputs["Value"], grain_mul.inputs[0])
    grain_mul.inputs[1].default_value = grain_amt

    lit_final = nodes.new("ShaderNodeMath")
    lit_final.location = (360, 100)
    lit_final.operation = "ADD"
    lit_final.use_clamp = True
    links.new(lit_ao.outputs["Value"], lit_final.inputs[0])
    links.new(grain_mul.outputs["Value"], lit_final.inputs[1])

    # 3-step CONSTANT ColorRamp
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.location = (520, 100)
    cr = ramp.color_ramp
    cr.interpolation = "CONSTANT"

    # Element 0: shadow
    cr.elements[0].position = 0.0
    cr.elements[0].color = hex_to_linear_rgba(shadow_hex)
    # Element 1: mid
    cr.elements[1].position = 0.34
    cr.elements[1].color = hex_to_linear_rgba(mid_hex)
    # Element 2: highlight
    e_hi = cr.elements.new(0.70)
    e_hi.color = hex_to_linear_rgba(hi_hex)

    links.new(lit_final.outputs["Value"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], out.inputs["Surface"])

    return mat


# ---------------------------------------------------------------------------
# Geometry Primitives (Chunky Q-Style with Bevels)
# ---------------------------------------------------------------------------
def add_bevel(obj, width: float = 0.03, segments: int = 2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(30.0)
    mod.harden_normals = False


def make_box(name, size_xyz, loc_xyz, mat, parent, col, rot_xyz=(0, 0, 0), bevel=0.03):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size_xyz
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.location = loc_xyz
    obj.rotation_euler = Euler(rot_xyz, "XYZ")
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    obj.parent = parent
    link_to_collection(obj, col)
    return obj


def make_taper_beam(name, p0, p1, w0, w1, mat, parent, col, bevel=0.025):
    """Create a chunky tapered rectangular beam from p0 to p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    direction = v1 - v0
    length = direction.length
    mid = (v0 + v1) * 0.5

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    mesh = obj.data
    # Taper top vertices (+Z) vs bottom vertices (-Z)
    for v in mesh.vertices:
        if v.co.z > 0:
            v.co.x *= w1
            v.co.y *= w1
        else:
            v.co.x *= w0
            v.co.y *= w0
        v.co.z *= length

    obj.location = mid
    obj.rotation_euler = direction.normalized().to_track_quat("Z", "Y").to_euler()
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    obj.parent = parent
    link_to_collection(obj, col)
    return obj


def make_cylinder(name, radius_bottom, radius_top, depth, loc_xyz, mat, parent, col, verts=12, rot_xyz=(0, 0, 0), bevel=0.015):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts,
        radius1=radius_bottom,
        radius2=radius_top,
        depth=depth,
        end_fill_type="NGON",
        location=(0, 0, 0),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.location = loc_xyz
    obj.rotation_euler = Euler(rot_xyz, "XYZ")
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=1)
    obj.parent = parent
    link_to_collection(obj, col)
    return obj


def make_sphere(name, radius, loc_xyz, mat, parent, col, segs=12, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc_xyz)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    obj.parent = parent
    link_to_collection(obj, col)
    return obj


def make_pyramid_roof(name, base_w, base_d, top_w, top_d, height, loc_xyz, mat, parent, col, bevel=0.03):
    """Create a 4-sided truncated pyramid roof slab centered at bottom z=0."""
    mesh = bpy.data.meshes.new(name + "_mesh")
    obj = bpy.data.objects.new(name, mesh)
    hw0, hd0 = base_w * 0.5, base_d * 0.5
    hw1, hd1 = top_w * 0.5, top_d * 0.5

    verts = [
        (-hw0, -hd0, 0.0),
        (hw0, -hd0, 0.0),
        (hw0, hd0, 0.0),
        (-hw0, hd0, 0.0),
        (-hw1, -hd1, height),
        (hw1, -hd1, height),
        (hw1, hd1, height),
        (-hw1, hd1, height),
    ]
    faces = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ]
    mesh.from_pydata(verts, [], faces)
    mesh.update()

    obj.location = loc_xyz
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    obj.parent = parent
    link_to_collection(obj, col)
    return obj


# ---------------------------------------------------------------------------
# Structure Builders
# ---------------------------------------------------------------------------
def build_tower(scene, cam_obj):
    col = ensure_collection("tower")
    root = bpy.data.objects.new("tower_root", None)
    root.location = (0.0, 0.0, 0.0)
    root.rotation_euler = Euler((0.0, 0.0, STRUCT_ROT_Z), "XYZ")
    col.objects.link(root)

    # Materials harmonized with soldier_spear palette
    mat_timber = make_toon_mat("TowerTimber", "#5a3420", "#8f5732", "#be814d", grain_scale=8.0, grain_amt=0.08)
    mat_plank = make_toon_mat("TowerPlank", "#6e4326", "#a8703f", "#d49d62", grain_scale=9.0, grain_amt=0.07)
    mat_roof = make_toon_mat("TowerRoof", "#6c2f1c", "#b4542a", "#df8142", grain_scale=7.0, grain_amt=0.08)
    mat_stone = make_toon_mat("TowerStone", "#4d4642", "#7d746b", "#aba194", grain_scale=10.0, grain_amt=0.10)
    mat_iron = make_toon_mat("TowerIron", "#2c2728", "#4d474a", "#756f73", grain_scale=12.0, grain_amt=0.04)
    mat_gold = make_toon_mat("TowerGold", "#7a4d14", "#c98826", "#f0bd4d", grain_scale=10.0, grain_amt=0.04)

    # 1. Chunky Stone Plinths (4 corners) + small front ladder step stone
    bot_xy = 0.98
    top_xy = 0.80
    corners_bot = [(-bot_xy, -bot_xy), (bot_xy, -bot_xy), (bot_xy, bot_xy), (-bot_xy, bot_xy)]
    corners_top = [(-top_xy, -top_xy), (top_xy, -top_xy), (top_xy, top_xy), (-top_xy, top_xy)]

    for i, (bx, by) in enumerate(corners_bot):
        make_pyramid_roof(
            f"Plinth_{i}", 0.58, 0.58, 0.44, 0.44, 0.56,
            (bx, by, 0.0), mat_stone, root, col, bevel=0.035
        )
        # Iron collar around top of plinth
        make_box(f"Collar_{i}", (0.34, 0.34, 0.12), (bx * 0.94, by * 0.94, 0.62), mat_iron, root, col, bevel=0.015)

    # Small stone step for ladder
    make_box("LadderStone", (0.54, 0.38, 0.20), (-0.40, -1.20, 0.10), mat_stone, root, col, bevel=0.03)

    # 2. Four Sturdy Splayed Timber Legs (z=0.50 -> 3.45)
    for i, ((bx, by), (tx, ty)) in enumerate(zip(corners_bot, corners_top)):
        make_taper_beam(
            f"Leg_{i}", (bx, by, 0.48), (tx, ty, 3.45),
            0.28, 0.24, mat_timber, root, col, bevel=0.03
        )

    # 3. Horizontal Cross-Beams & Diagonal Bracing (z~1.85 and z~3.15)
    for z_lvl, xy_span, lbl in [(1.75, 0.90, "Mid"), (3.15, 0.82, "Top")]:
        make_box(f"Beam_{lbl}_F", (xy_span * 2.0, 0.18, 0.20), (0, -xy_span, z_lvl), mat_timber, root, col, bevel=0.025)
        make_box(f"Beam_{lbl}_B", (xy_span * 2.0, 0.18, 0.20), (0, xy_span, z_lvl), mat_timber, root, col, bevel=0.025)
        make_box(f"Beam_{lbl}_L", (0.18, xy_span * 2.0, 0.20), (-xy_span, 0, z_lvl), mat_timber, root, col, bevel=0.025)
        make_box(f"Beam_{lbl}_R", (0.18, xy_span * 2.0, 0.20), (xy_span, 0, z_lvl), mat_timber, root, col, bevel=0.025)

    # Diagonal X-braces on front and right faces (skip front-left where ladder leans)
    make_taper_beam("Brace_F1", (-0.92, -0.90, 0.65), (0.82, -0.80, 3.05), 0.12, 0.12, mat_plank, root, col, bevel=0.015)
    make_taper_beam("Brace_F2", (0.92, -0.90, 0.65), (-0.82, -0.80, 3.05), 0.12, 0.12, mat_plank, root, col, bevel=0.015)
    make_taper_beam("Brace_R1", (0.90, -0.92, 0.65), (0.80, 0.82, 3.05), 0.12, 0.12, mat_plank, root, col, bevel=0.015)
    make_taper_beam("Brace_R2", (0.90, 0.92, 0.65), (0.80, -0.82, 3.05), 0.12, 0.12, mat_plank, root, col, bevel=0.015)

    # 4. Chunky Wooden Ladder on Front-Left (x=-0.40, y=-1.20 -> -0.84, z=0.16 -> 3.55)
    rail_x_off = 0.23
    for side, sx in [("L", -0.40 - rail_x_off), ("R", -0.40 + rail_x_off)]:
        make_taper_beam(
            f"LadderRail_{side}", (sx, -1.20, 0.16), (sx, -0.84, 3.60),
            0.10, 0.10, mat_plank, root, col, bevel=0.015
        )
    for r in range(7):
        t = (r + 0.7) / 7.2
        ry = -1.20 + t * (-0.84 - (-1.20))
        rz = 0.16 + t * (3.60 - 0.16)
        make_box(f"LadderRung_{r}", (rail_x_off * 2.0 + 0.08, 0.08, 0.09), (-0.40, ry, rz), mat_plank, root, col, bevel=0.015)

    # 5. Overhanging Lookout Platform Deck + Corner Knee Struts (z=3.45 -> 3.82)
    deck_w = 2.48
    make_box("DeckBase", (deck_w, deck_w, 0.24), (0, 0, 3.57), mat_timber, root, col, bevel=0.03)
    # Chunky individual plank top layer for silhouette & detail
    n_planks = 6
    plank_w = (deck_w + 0.12) / n_planks
    for p in range(n_planks):
        px = -(deck_w + 0.12) * 0.5 + (p + 0.5) * plank_w
        make_box(f"DeckPlank_{p}", (plank_w * 0.88, deck_w + 0.14, 0.14), (px, 0, 3.74), mat_plank, root, col, bevel=0.02)

    # Under-deck diagonal knee struts
    for i, (tx, ty) in enumerate(corners_top):
        sx = 1 if tx > 0 else -1
        sy = 1 if ty > 0 else -1
        make_taper_beam(
            f"DeckStrut_{i}", (tx * 0.9, ty * 0.9, 3.00), (tx + sx * 0.30, ty + sy * 0.30, 3.50),
            0.14, 0.14, mat_timber, root, col, bevel=0.015
        )

    # 6. Crenellated Wooden Parapet Walls (z=3.80 -> 4.62)
    p_dist = 1.12
    # Lower solid waist wall on all 4 sides
    make_box("Parapet_F", (2.38, 0.20, 0.56), (0, -p_dist, 4.08), mat_timber, root, col, bevel=0.025)
    make_box("Parapet_B", (2.38, 0.20, 0.56), (0, p_dist, 4.08), mat_timber, root, col, bevel=0.025)
    make_box("Parapet_L", (0.20, 2.38, 0.56), (-p_dist, 0, 4.08), mat_timber, root, col, bevel=0.025)
    make_box("Parapet_R", (0.20, 2.38, 0.56), (p_dist, 0, 4.08), mat_timber, root, col, bevel=0.025)

    # Merlons (3 per side)
    for m_pos in (-0.65, 0.0, 0.65):
        make_box(f"Merlon_F_{m_pos:.1f}", (0.42, 0.22, 0.30), (m_pos, -p_dist, 4.50), mat_plank, root, col, bevel=0.025)
        make_box(f"Merlon_B_{m_pos:.1f}", (0.42, 0.22, 0.30), (m_pos, p_dist, 4.50), mat_plank, root, col, bevel=0.025)
        make_box(f"Merlon_L_{m_pos:.1f}", (0.22, 0.42, 0.30), (-p_dist, m_pos, 4.50), mat_plank, root, col, bevel=0.025)
        make_box(f"Merlon_R_{m_pos:.1f}", (0.22, 0.42, 0.30), (p_dist, m_pos, 4.50), mat_plank, root, col, bevel=0.025)

    # Iron corner straps on parapet
    for i, (sx, sy) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        make_box(f"ParapetIron_{i}", (0.28, 0.28, 0.60), (sx * p_dist, sy * p_dist, 4.08), mat_iron, root, col, bevel=0.02)

    # Front heraldic crest shield plaque (chunky diamond-heater shield in warm gold & iron)
    make_box("FrontShieldRim", (0.56, 0.14, 0.56), (0.40, -1.23, 4.10), mat_iron, root, col, rot_xyz=(0, math.radians(45.0), 0), bevel=0.025)
    make_box("FrontShieldCore", (0.40, 0.14, 0.40), (0.40, -1.26, 4.10), mat_gold, root, col, rot_xyz=(0, math.radians(45.0), 0), bevel=0.02)

    # 7. Four Upper Corner Roof Posts (z=3.80 -> 5.68)
    post_xy = 0.96
    for i, (px, py) in enumerate([(-post_xy, -post_xy), (post_xy, -post_xy), (post_xy, post_xy), (-post_xy, post_xy)]):
        make_box(f"UpperPost_{i}", (0.24, 0.24, 1.92), (px, py, 4.76), mat_timber, root, col, bevel=0.025)

    # 8. Chunky Layered Overhanging Roof (z=5.60 -> 7.12)
    # Eaves fascia frame
    make_box("RoofFascia", (2.68, 2.68, 0.20), (0, 0, 5.68), mat_timber, root, col, bevel=0.03)
    # Tier 1 lower roof skirt
    make_pyramid_roof("RoofTier1", 3.16, 3.16, 2.08, 2.08, 0.58, (0, 0, 5.74), mat_roof, root, col, bevel=0.035)
    # Tier 2 upper roof cap (more peaked Q-style silhouette)
    make_pyramid_roof("RoofTier2", 2.18, 2.18, 0.44, 0.44, 0.80, (0, 0, 6.28), mat_roof, root, col, bevel=0.035)
    # Corner hip rafters for chunky medieval detail
    for i, (sx, sy) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        make_taper_beam(
            f"HipRafter_{i}", (sx * 1.56, sy * 1.56, 5.74), (sx * 0.22, sy * 0.22, 7.06),
            0.12, 0.09, mat_timber, root, col, bevel=0.015
        )
    # Chamfered spire collar
    make_pyramid_roof("RoofCap", 0.58, 0.58, 0.34, 0.34, 0.20, (0, 0, 7.02), mat_iron, root, col, bevel=0.02)

    # 9. Flagpole ONLY (no flag cloth!) extending up to z=8.05
    make_cylinder("Flagpole", 0.095, 0.075, 0.88, (0, 0, 7.56), mat_iron, root, col, verts=10, bevel=0.01)
    make_sphere("FlagFinial", 0.14, (0, 0, 8.04), mat_gold, root, col, segs=12, rings=8)

    # Compute exact projected coordinates for anchors.json
    bpy.context.view_layer.update()
    flag_world = root.matrix_world @ Vector((0.0, 0.0, 7.90))
    co_flag = world_to_camera_view(scene, cam_obj, flag_world)
    fx = int(round(co_flag.x * IMG_SIZE))
    fy = int(round((1.0 - co_flag.y) * IMG_SIZE))

    # Label slightly above finial
    finial_world = root.matrix_world @ Vector((0.0, 0.0, 8.20))
    co_top = world_to_camera_view(scene, cam_obj, finial_world)
    top_y = int(round((1.0 - co_top.y) * IMG_SIZE))
    label_y = max(18, top_y - 20)

    anchor_entry = {
        "foot": [256, 448],
        "flags": [[fx, fy, 0.85]],
        "label": [256, label_y],
    }
    print(f"[ANCHOR] tower: {anchor_entry}")
    return col, anchor_entry


# ---------------------------------------------------------------------------
# Main Render Pipeline
# ---------------------------------------------------------------------------
def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", type=str, default="tower", help="Comma-separated structure keys or 'all'")
    return parser.parse_args(argv)


def main():
    args = parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)

    clear_scene()
    scene = bpy.context.scene
    setup_render_and_freestyle(scene)
    cam_obj = setup_camera(scene)
    setup_lighting(scene)

    targets = [t.strip() for t in args.only.split(",") if t.strip()]
    if "all" in targets:
        targets = ["tower"]

    # Load existing anchors if partial run
    anchors = {}
    if os.path.exists(ANCHORS_PATH):
        with open(ANCHORS_PATH, "r", encoding="utf-8") as f:
            anchors = json.load(f)

    builders = {
        "tower": build_tower,
    }

    for name in targets:
        if name not in builders:
            raise ValueError(f"Unknown structure '{name}'. Available: {list(builders.keys())}")
        col, anchor = builders[name](scene, cam_obj)
        anchors[name] = anchor

        out_path = os.path.join(OUT_DIR, f"{name}.png")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[RENDER] Saved {out_path}")

    with open(ANCHORS_PATH, "w", encoding="utf-8") as f:
        json.dump(anchors, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"[ANCHORS] Saved {ANCHORS_PATH}")


if __name__ == "__main__":
    main()
