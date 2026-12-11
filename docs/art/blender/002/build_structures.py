"""Headless Blender 4.5 script to build and render 2D stronghold structures (Req 002).

Usage:
    D:\\Blender\\blender.exe --background --python docs/art/blender/002/build_structures.py -- --only tower
    D:\\Blender\\blender.exe --background --python docs/art/blender/002/build_structures.py -- --only banner,supply,keep,camp,camp_ruined
    D:\\Blender\\blender.exe --background --python docs/art/blender/002/build_structures.py -- --only all
"""

import argparse
import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector


# ---------------------------------------------------------------------------
# Paths & Constants (Locked to accepted tower.png settings)
# ---------------------------------------------------------------------------
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "assets", "battle", "structures")
ANCHORS_PATH = os.path.join(OUT_DIR, "anchors.json")

IMG_SIZE = 512
ORTHO_SCALE = 9.2
CAM_PITCH_DEG = 35.0  # Camera looks down 35 deg -> Rotation X = 55 deg
CAM_ROT_X = math.radians(90.0 - CAM_PITCH_DEG)
CAM_DIST = 25.0
CAM_SHIFT_Y = 0.375  # Maps world (0,0,0) to pixel (256, 448) on 512x512 canvas
STRUCT_ROT_Z = math.radians(-18.0)  # Reveals right side slightly (same as tower.png)

OUTLINE_HEX = "#2a1a14"
ALL_STRUCTURES = ["tower", "banner", "supply", "keep", "camp", "camp_ruined"]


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


def project_px(scene, cam_obj, root, local_xyz):
    world_pt = root.matrix_world @ Vector(local_xyz)
    co = world_to_camera_view(scene, cam_obj, world_pt)
    return [int(round(co.x * IMG_SIZE)), int(round((1.0 - co.y) * IMG_SIZE))]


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

    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 32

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

    bpy.context.view_layer.update()
    co = world_to_camera_view(scene, cam_obj, Vector((0.0, 0.0, 0.0)))
    px = co.x * IMG_SIZE
    py = (1.0 - co.y) * IMG_SIZE
    if abs(px - 256.0) > 0.1 or abs(py - 448.0) > 0.1:
        raise RuntimeError(f"Anchor projection mismatch: ({px:.3f}, {py:.3f}) != (256, 448)")
    print(f"[CAM] Verified origin (0,0,0) -> ({px:.2f}, {py:.2f})")
    return cam_obj


def setup_lighting(scene):
    world = bpy.data.worlds.new("CelWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_linear_rgba("#fff0d4")
        bg.inputs["Strength"].default_value = 0.16

    main_data = bpy.data.lights.new("MainSun", type="SUN")
    main_data.color = hex_to_linear_rgb("#ffe6b0")
    main_data.energy = 3.2
    main_data.angle = math.radians(4.0)
    main_data.use_shadow = True
    main_obj = bpy.data.objects.new("MainSun", main_data)
    scene.collection.objects.link(main_obj)
    main_dir = Vector((0.7, 0.5, -0.85)).normalized()
    main_obj.rotation_euler = main_dir.to_track_quat("-Z", "Y").to_euler()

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

    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.location = (520, 100)
    cr = ramp.color_ramp
    cr.interpolation = "CONSTANT"

    cr.elements[0].position = 0.0
    cr.elements[0].color = hex_to_linear_rgba(shadow_hex)
    cr.elements[1].position = 0.34
    cr.elements[1].color = hex_to_linear_rgba(mid_hex)
    e_hi = cr.elements.new(0.70)
    e_hi.color = hex_to_linear_rgba(hi_hex)

    links.new(lit_final.outputs["Value"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], out.inputs["Surface"])

    return mat


def make_ally_palette():
    return {
        "timber": make_toon_mat("AllyTimber", "#5a3420", "#8f5732", "#be814d", grain_scale=8.0, grain_amt=0.08),
        "plank": make_toon_mat("AllyPlank", "#6e4326", "#a8703f", "#d49d62", grain_scale=9.0, grain_amt=0.07),
        "roof": make_toon_mat("AllyRoof", "#6c2f1c", "#b4542a", "#df8142", grain_scale=7.0, grain_amt=0.08),
        "stone": make_toon_mat("AllyStone", "#4d4642", "#7d746b", "#aba194", grain_scale=10.0, grain_amt=0.10),
        "stone_dark": make_toon_mat("AllyStoneDark", "#36312e", "#59524c", "#7c736b", grain_scale=10.0, grain_amt=0.09),
        "iron": make_toon_mat("AllyIron", "#2c2728", "#4d474a", "#756f73", grain_scale=12.0, grain_amt=0.04),
        "gold": make_toon_mat("AllyGold", "#7a4d14", "#c98826", "#f0bd4d", grain_scale=10.0, grain_amt=0.04),
        "canvas": make_toon_mat("AllyCanvas", "#8c7d6b", "#cabba3", "#ece1cd", grain_scale=7.0, grain_amt=0.07),
        "red_mark": make_toon_mat("AllyRedMark", "#781f1b", "#bd342d", "#e8544a", grain_scale=9.0, grain_amt=0.05),
        "dark_interior": make_toon_mat("AllyDarkInt", "#1c120d", "#291b14", "#38261c", grain_scale=8.0, grain_amt=0.02),
    }


def make_enemy_palette():
    return {
        "crimson": make_toon_mat("EnemyCrimson", "#3b0e13", "#731c23", "#a83238", grain_scale=7.0, grain_amt=0.08),
        "crimson_dark": make_toon_mat("EnemyCrimsonDark", "#29090d", "#4f1318", "#752026", grain_scale=7.0, grain_amt=0.07),
        "iron": make_toon_mat("EnemyIron", "#1a171c", "#322c36", "#504754", grain_scale=11.0, grain_amt=0.05),
        "wood": make_toon_mat("EnemyWood", "#291e1a", "#47352e", "#664e44", grain_scale=9.0, grain_amt=0.09),
        "bone": make_toon_mat("EnemyBone", "#7a7064", "#bfb4a4", "#ebe2d3", grain_scale=10.0, grain_amt=0.06),
        "ember": make_toon_mat("EnemyEmber", "#94250d", "#de5816", "#ffb733", grain_scale=12.0, grain_amt=0.10),
        "ash": make_toon_mat("EnemyAsh", "#1f1b1d", "#362f33", "#52494e", grain_scale=11.0, grain_amt=0.08),
        "smoke": make_toon_mat("EnemySmoke", "#524e57", "#7f7a85", "#b5b0bd", grain_scale=5.0, grain_amt=0.05),
        "dark_interior": make_toon_mat("EnemyDarkInt", "#120b0d", "#1c1215", "#26191d", grain_scale=8.0, grain_amt=0.02),
    }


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


def make_root(col, name: str):
    root = bpy.data.objects.new(name, None)
    root.location = (0.0, 0.0, 0.0)
    root.rotation_euler = Euler((0.0, 0.0, STRUCT_ROT_Z), "XYZ")
    col.objects.link(root)
    return root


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
    v0 = Vector(p0)
    v1 = Vector(p1)
    direction = v1 - v0
    length = direction.length
    mid = (v0 + v1) * 0.5

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    mesh = obj.data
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


def make_sphere(name, radius, loc_xyz, mat, parent, col, segs=12, rings=8, scale_xyz=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc_xyz)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale_xyz
    obj.data.materials.append(mat)
    obj.parent = parent
    link_to_collection(obj, col)
    return obj


def make_pyramid_roof(name, base_w, base_d, top_w, top_d, height, loc_xyz, mat, parent, col, rot_xyz=(0, 0, 0), bevel=0.03):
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
    obj.rotation_euler = Euler(rot_xyz, "XYZ")
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    obj.parent = parent
    link_to_collection(obj, col)
    return obj


def make_prism_tent(name, width, depth, ridge_h, eave_h, ridge_w, loc_xyz, mat, parent, col, rot_xyz=(0, 0, 0), bevel=0.03):
    """Create a pitched tent body along X (width) with ridge running along X at top."""
    mesh = bpy.data.meshes.new(name + "_mesh")
    obj = bpy.data.objects.new(name, mesh)
    hw, hd, hrw = width * 0.5, depth * 0.5, ridge_w * 0.5

    verts = [
        (-hw, -hd, 0.0),      # 0 front-left bottom
        (hw, -hd, 0.0),       # 1 front-right bottom
        (hw, hd, 0.0),        # 2 back-right bottom
        (-hw, hd, 0.0),       # 3 back-left bottom
        (-hw, -hd, eave_h),   # 4 front-left eave
        (hw, -hd, eave_h),    # 5 front-right eave
        (hw, hd, eave_h),     # 6 back-right eave
        (-hw, hd, eave_h),    # 7 back-left eave
        (-hrw, 0.0, ridge_h), # 8 left ridge
        (hrw, 0.0, ridge_h),  # 9 right ridge
    ]
    faces = [
        (0, 3, 2, 1),  # bottom
        (0, 1, 5, 4),  # front wall
        (2, 3, 7, 6),  # back wall
        (4, 5, 9, 8),  # front roof slope
        (6, 7, 8, 9),  # back roof slope
        (0, 4, 8, 7, 3),  # left gable
        (1, 2, 6, 9, 5),  # right gable
    ]
    mesh.from_pydata(verts, [], faces)
    mesh.update()

    obj.location = loc_xyz
    obj.rotation_euler = Euler(rot_xyz, "XYZ")
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    obj.parent = parent
    link_to_collection(obj, col)
    return obj


# ---------------------------------------------------------------------------
# 1. Scout Watchtower (tower.png, ~7.0 m + pole)
# ---------------------------------------------------------------------------
def build_tower(scene, cam_obj):
    col = ensure_collection("tower")
    root = make_root(col, "tower_root")
    p = make_ally_palette()
    mat_timber, mat_plank, mat_roof = p["timber"], p["plank"], p["roof"]
    mat_stone, mat_iron, mat_gold = p["stone"], p["iron"], p["gold"]

    bot_xy = 0.98
    top_xy = 0.80
    corners_bot = [(-bot_xy, -bot_xy), (bot_xy, -bot_xy), (bot_xy, bot_xy), (-bot_xy, bot_xy)]
    corners_top = [(-top_xy, -top_xy), (top_xy, -top_xy), (top_xy, top_xy), (-top_xy, top_xy)]

    for i, (bx, by) in enumerate(corners_bot):
        make_pyramid_roof(f"Plinth_{i}", 0.58, 0.58, 0.44, 0.44, 0.56, (bx, by, 0.0), mat_stone, root, col, bevel=0.035)
        make_box(f"Collar_{i}", (0.34, 0.34, 0.12), (bx * 0.94, by * 0.94, 0.62), mat_iron, root, col, bevel=0.015)

    make_box("LadderStone", (0.54, 0.38, 0.20), (-0.40, -1.20, 0.10), mat_stone, root, col, bevel=0.03)

    for i, ((bx, by), (tx, ty)) in enumerate(zip(corners_bot, corners_top)):
        make_taper_beam(f"Leg_{i}", (bx, by, 0.48), (tx, ty, 3.45), 0.28, 0.24, mat_timber, root, col, bevel=0.03)

    for z_lvl, xy_span, lbl in [(1.75, 0.90, "Mid"), (3.15, 0.82, "Top")]:
        make_box(f"Beam_{lbl}_F", (xy_span * 2.0, 0.18, 0.20), (0, -xy_span, z_lvl), mat_timber, root, col, bevel=0.025)
        make_box(f"Beam_{lbl}_B", (xy_span * 2.0, 0.18, 0.20), (0, xy_span, z_lvl), mat_timber, root, col, bevel=0.025)
        make_box(f"Beam_{lbl}_L", (0.18, xy_span * 2.0, 0.20), (-xy_span, 0, z_lvl), mat_timber, root, col, bevel=0.025)
        make_box(f"Beam_{lbl}_R", (0.18, xy_span * 2.0, 0.20), (xy_span, 0, z_lvl), mat_timber, root, col, bevel=0.025)

    make_taper_beam("Brace_F1", (-0.92, -0.90, 0.65), (0.82, -0.80, 3.05), 0.12, 0.12, mat_plank, root, col, bevel=0.015)
    make_taper_beam("Brace_F2", (0.92, -0.90, 0.65), (-0.82, -0.80, 3.05), 0.12, 0.12, mat_plank, root, col, bevel=0.015)
    make_taper_beam("Brace_R1", (0.90, -0.92, 0.65), (0.80, 0.82, 3.05), 0.12, 0.12, mat_plank, root, col, bevel=0.015)
    make_taper_beam("Brace_R2", (0.90, 0.92, 0.65), (0.80, -0.82, 3.05), 0.12, 0.12, mat_plank, root, col, bevel=0.015)

    rail_x_off = 0.23
    for side, sx in [("L", -0.40 - rail_x_off), ("R", -0.40 + rail_x_off)]:
        make_taper_beam(f"LadderRail_{side}", (sx, -1.20, 0.16), (sx, -0.84, 3.60), 0.10, 0.10, mat_plank, root, col, bevel=0.015)
    for r in range(7):
        t = (r + 0.7) / 7.2
        ry = -1.20 + t * (-0.84 - (-1.20))
        rz = 0.16 + t * (3.60 - 0.16)
        make_box(f"LadderRung_{r}", (rail_x_off * 2.0 + 0.08, 0.08, 0.09), (-0.40, ry, rz), mat_plank, root, col, bevel=0.015)

    deck_w = 2.48
    make_box("DeckBase", (deck_w, deck_w, 0.24), (0, 0, 3.57), mat_timber, root, col, bevel=0.03)
    n_planks = 6
    plank_w = (deck_w + 0.12) / n_planks
    for pk in range(n_planks):
        px = -(deck_w + 0.12) * 0.5 + (pk + 0.5) * plank_w
        make_box(f"DeckPlank_{pk}", (plank_w * 0.88, deck_w + 0.14, 0.14), (px, 0, 3.74), mat_plank, root, col, bevel=0.02)

    for i, (tx, ty) in enumerate(corners_top):
        sx = 1 if tx > 0 else -1
        sy = 1 if ty > 0 else -1
        make_taper_beam(f"DeckStrut_{i}", (tx * 0.9, ty * 0.9, 3.00), (tx + sx * 0.30, ty + sy * 0.30, 3.50), 0.14, 0.14, mat_timber, root, col, bevel=0.015)

    p_dist = 1.12
    make_box("Parapet_F", (2.38, 0.20, 0.56), (0, -p_dist, 4.08), mat_timber, root, col, bevel=0.025)
    make_box("Parapet_B", (2.38, 0.20, 0.56), (0, p_dist, 4.08), mat_timber, root, col, bevel=0.025)
    make_box("Parapet_L", (0.20, 2.38, 0.56), (-p_dist, 0, 4.08), mat_timber, root, col, bevel=0.025)
    make_box("Parapet_R", (0.20, 2.38, 0.56), (p_dist, 0, 4.08), mat_timber, root, col, bevel=0.025)

    for m_pos in (-0.65, 0.0, 0.65):
        make_box(f"Merlon_F_{m_pos:.1f}", (0.42, 0.22, 0.30), (m_pos, -p_dist, 4.50), mat_plank, root, col, bevel=0.025)
        make_box(f"Merlon_B_{m_pos:.1f}", (0.42, 0.22, 0.30), (m_pos, p_dist, 4.50), mat_plank, root, col, bevel=0.025)
        make_box(f"Merlon_L_{m_pos:.1f}", (0.22, 0.42, 0.30), (-p_dist, m_pos, 4.50), mat_plank, root, col, bevel=0.025)
        make_box(f"Merlon_R_{m_pos:.1f}", (0.22, 0.42, 0.30), (p_dist, m_pos, 4.50), mat_plank, root, col, bevel=0.025)

    for i, (sx, sy) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        make_box(f"ParapetIron_{i}", (0.28, 0.28, 0.60), (sx * p_dist, sy * p_dist, 4.08), mat_iron, root, col, bevel=0.02)

    make_box("FrontShieldRim", (0.56, 0.14, 0.56), (0.40, -1.23, 4.10), mat_iron, root, col, rot_xyz=(0, math.radians(45.0), 0), bevel=0.025)
    make_box("FrontShieldCore", (0.40, 0.14, 0.40), (0.40, -1.26, 4.10), mat_gold, root, col, rot_xyz=(0, math.radians(45.0), 0), bevel=0.02)

    post_xy = 0.96
    for i, (px, py) in enumerate([(-post_xy, -post_xy), (post_xy, -post_xy), (post_xy, post_xy), (-post_xy, post_xy)]):
        make_box(f"UpperPost_{i}", (0.24, 0.24, 1.92), (px, py, 4.76), mat_timber, root, col, bevel=0.025)

    make_box("RoofFascia", (2.68, 2.68, 0.20), (0, 0, 5.68), mat_timber, root, col, bevel=0.03)
    make_pyramid_roof("RoofTier1", 3.16, 3.16, 2.08, 2.08, 0.58, (0, 0, 5.74), mat_roof, root, col, bevel=0.035)
    make_pyramid_roof("RoofTier2", 2.18, 2.18, 0.44, 0.44, 0.80, (0, 0, 6.28), mat_roof, root, col, bevel=0.035)
    for i, (sx, sy) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        make_taper_beam(f"HipRafter_{i}", (sx * 1.56, sy * 1.56, 5.74), (sx * 0.22, sy * 0.22, 7.06), 0.12, 0.09, mat_timber, root, col, bevel=0.015)
    make_pyramid_roof("RoofCap", 0.58, 0.58, 0.34, 0.34, 0.20, (0, 0, 7.02), mat_iron, root, col, bevel=0.02)

    make_cylinder("Flagpole", 0.095, 0.075, 0.88, (0, 0, 7.56), mat_iron, root, col, verts=10, bevel=0.01)
    make_sphere("FlagFinial", 0.14, (0, 0, 8.04), mat_gold, root, col, segs=12, rings=8)

    flag_xy = project_px(scene, cam_obj, root, (0.0, 0.0, 7.90))
    top_xy_px = project_px(scene, cam_obj, root, (0.0, 0.0, 8.20))
    return {
        "foot": [256, 448],
        "flags": [[flag_xy[0], flag_xy[1], 0.85]],
        "label": [256, max(18, top_xy_px[1] - 20)],
    }


# ---------------------------------------------------------------------------
# 2. Vanguard War Banner Dais (banner.png, ~6.5 m tall)
# ---------------------------------------------------------------------------
def build_banner(scene, cam_obj):
    col = ensure_collection("banner")
    root = make_root(col, "banner_root")
    p = make_ally_palette()

    # Two-tier stone dais + front carved steps
    make_pyramid_roof("DaisLower", 2.45, 2.05, 2.25, 1.85, 0.36, (0, 0, 0.0), p["stone"], root, col, bevel=0.035)
    make_pyramid_roof("DaisUpper", 1.80, 1.48, 1.62, 1.32, 0.34, (0, 0, 0.34), p["stone"], root, col, bevel=0.035)
    make_box("DaisStep", (1.15, 0.42, 0.22), (0, -1.04, 0.11), p["stone_dark"], root, col, bevel=0.03)

    # Central stone pedestal + iron corner straps + front gold crest
    make_pyramid_roof("PedestalBase", 1.05, 1.05, 0.82, 0.82, 0.86, (0, 0, 0.66), p["stone_dark"], root, col, bevel=0.035)
    make_box("PedestalCap", (0.98, 0.98, 0.20), (0, 0, 1.56), p["stone"], root, col, bevel=0.03)
    make_box("PedestalSocket", (0.46, 0.46, 0.24), (0, 0, 1.72), p["iron"], root, col, bevel=0.025)
    make_box("PedestalCrestRim", (0.56, 0.14, 0.56), (0, -0.50, 1.12), p["iron"], root, col, rot_xyz=(0, math.radians(45.0), 0), bevel=0.025)
    make_box("PedestalCrestCore", (0.40, 0.14, 0.40), (0, -0.53, 1.12), p["gold"], root, col, rot_xyz=(0, math.radians(45.0), 0), bevel=0.02)

    # Tall flagpole (z=1.75 -> 6.50 m) + iron collars + top crossbar (NO flag cloth!)
    make_cylinder("MainPole", 0.12, 0.085, 4.75, (0, 0, 4.12), p["timber"], root, col, verts=12, bevel=0.01)
    for z_ring in (2.30, 3.60, 4.90, 5.95):
        make_cylinder(f"PoleBand_{z_ring:.1f}", 0.125, 0.125, 0.14, (0, 0, z_ring), p["iron"], root, col, verts=12, bevel=0.01)

    # Horizontal banner crossbar at z=6.15 (ready for programmatic flag)
    make_cylinder("Crossbar", 0.065, 0.065, 1.15, (0.42, 0, 6.15), p["iron"], root, col, verts=10, rot_xyz=(0, math.radians(90.0), 0), bevel=0.01)
    make_sphere("CrossbarCap", 0.10, (1.02, 0, 6.15), p["gold"], root, col, segs=10, rings=8)

    # Golden spearhead finial on top (z=6.48 -> 7.05)
    make_sphere("PoleCollar", 0.14, (0, 0, 6.46), p["gold"], root, col, segs=12, rings=8)
    make_pyramid_roof("SpearFinial", 0.24, 0.16, 0.04, 0.04, 0.52, (0, 0, 6.52), p["gold"], root, col, bevel=0.02)

    # Left prop: chunky War Drum on crossed timber stand
    for sx in (-0.98, -0.66):
        make_taper_beam(f"DrumStand_{sx:.2f}", (sx, -0.45, 0.34), (sx, 0.05, 0.92), 0.10, 0.10, p["timber"], root, col, bevel=0.015)
        make_taper_beam(f"DrumStandB_{sx:.2f}", (sx, 0.05, 0.34), (sx, -0.45, 0.92), 0.10, 0.10, p["timber"], root, col, bevel=0.015)
    make_cylinder("WarDrumBody", 0.34, 0.34, 0.58, (-0.82, -0.20, 0.95), p["roof"], root, col, verts=14, rot_xyz=(math.radians(52.0), 0, 0), bevel=0.02)
    make_cylinder("WarDrumHead", 0.31, 0.31, 0.62, (-0.82, -0.20, 0.95), p["canvas"], root, col, verts=14, rot_xyz=(math.radians(52.0), 0, 0), bevel=0.015)
    make_cylinder("WarDrumBand", 0.36, 0.36, 0.12, (-0.82, -0.20, 0.95), p["gold"], root, col, verts=14, rot_xyz=(math.radians(52.0), 0, 0), bevel=0.01)

    # Right prop: Weapon Rack with 2 spears & round shield
    make_box("RackPostL", (0.12, 0.12, 1.15), (0.62, -0.10, 0.92), p["timber"], root, col, bevel=0.015)
    make_box("RackPostR", (0.12, 0.12, 1.15), (1.06, -0.10, 0.92), p["timber"], root, col, bevel=0.015)
    make_box("RackBar", (0.58, 0.12, 0.12), (0.84, -0.10, 1.38), p["timber"], root, col, bevel=0.015)
    for idx, rx in enumerate((0.74, 0.94)):
        make_cylinder(f"RackSpear_{idx}", 0.045, 0.045, 1.65, (rx, -0.22, 1.15), p["plank"], root, col, verts=8, rot_xyz=(math.radians(10.0), 0, 0), bevel=0.005)
        make_pyramid_roof(f"RackTip_{idx}", 0.11, 0.06, 0.02, 0.02, 0.24, (rx, -0.36, 1.94), p["iron"], root, col, rot_xyz=(math.radians(10.0), 0, 0), bevel=0.01)
    make_cylinder("RackShield", 0.32, 0.32, 0.10, (0.85, -0.40, 0.68), p["gold"], root, col, verts=14, rot_xyz=(math.radians(72.0), 0, math.radians(-12.0)), bevel=0.015)
    make_sphere("RackShieldBoss", 0.11, (0.85, -0.45, 0.68), p["iron"], root, col, segs=10, rings=6)

    flag_xy = project_px(scene, cam_obj, root, (0.0, 0.0, 6.20))
    top_xy = project_px(scene, cam_obj, root, (0.0, 0.0, 7.05))
    return {
        "foot": [256, 448],
        "flags": [[flag_xy[0], flag_xy[1], 1.0]],
        "label": [256, max(18, top_xy[1] - 20)],
    }


# ---------------------------------------------------------------------------
# 3. Field Supply Camp (supply.png, ~3.5 m tall)
# ---------------------------------------------------------------------------
def build_supply(scene, cam_obj):
    col = ensure_collection("supply")
    root = make_root(col, "supply_root")
    p = make_ally_palette()

    # Main pitched cream-canvas tent (W=2.70, D=1.80, ridge_h=3.15)
    make_prism_tent("TentBody", 2.70, 1.80, 3.15, 1.48, 2.25, (0, 0.05, 0.0), p["canvas"], root, col, bevel=0.035)
    # Terracotta red eaves band wrapping around tent
    make_box("TentEaveF", (2.78, 0.14, 0.22), (0, -0.86, 1.44), p["roof"], root, col, bevel=0.025)
    make_box("TentEaveL", (0.14, 1.86, 0.22), (-1.36, 0.05, 1.44), p["roof"], root, col, bevel=0.025)
    make_box("TentEaveR", (0.14, 1.86, 0.22), (1.36, 0.05, 1.44), p["roof"], root, col, bevel=0.025)
    # Ridge timber cap
    make_box("TentRidgeBeam", (2.34, 0.16, 0.16), (0, 0.05, 3.16), p["timber"], root, col, bevel=0.025)

    # Dark entrance doorway + raised front canopy flap on 2 poles
    make_box("TentDoorVoid", (0.98, 0.18, 1.38), (0, -0.82, 0.70), p["dark_interior"], root, col, bevel=0.02)
    make_box("TentAwning", (1.28, 0.72, 0.10), (0, -1.16, 1.56), p["canvas"], root, col, rot_xyz=(math.radians(-14.0), 0, 0), bevel=0.02)
    make_box("TentAwningTrim", (1.32, 0.12, 0.14), (0, -1.48, 1.48), p["roof"], root, col, bevel=0.02)
    for sx in (-0.56, 0.56):
        make_cylinder(f"AwningPole_{sx:.2f}", 0.06, 0.05, 1.52, (sx, -1.42, 0.76), p["timber"], root, col, verts=8, bevel=0.01)

    # Short flagpole at ridge center (NO flag cloth!)
    make_cylinder("SupplyPole", 0.075, 0.055, 0.75, (0, 0.05, 3.55), p["iron"], root, col, verts=10, bevel=0.01)
    make_sphere("SupplyFinial", 0.11, (0, 0.05, 3.94), p["gold"], root, col, segs=10, rings=8)

    # Left props: wooden supply crates + medicine chest with bold red cross
    make_box("CrateBig", (0.76, 0.68, 0.58), (-1.45, -0.58, 0.29), p["plank"], root, col, rot_xyz=(0, 0, math.radians(12.0)), bevel=0.025)
    make_box("CrateSmall", (0.56, 0.50, 0.44), (-1.35, -0.05, 0.78), p["timber"], root, col, rot_xyz=(0, 0, math.radians(-8.0)), bevel=0.025)
    # Medicine chest front-left
    make_box("MedChest", (0.68, 0.48, 0.44), (-1.02, -0.96, 0.22), p["canvas"], root, col, rot_xyz=(0, 0, math.radians(6.0)), bevel=0.025)
    make_box("MedChestLid", (0.72, 0.52, 0.10), (-1.02, -0.96, 0.45), p["plank"], root, col, rot_xyz=(0, 0, math.radians(6.0)), bevel=0.02)
    # Red herb/cloth cross emblem on front of medicine chest
    make_box("MedCrossV", (0.12, 0.08, 0.30), (-1.00, -1.21, 0.23), p["red_mark"], root, col, rot_xyz=(0, 0, math.radians(6.0)), bevel=0.01)
    make_box("MedCrossH", (0.30, 0.08, 0.12), (-1.00, -1.21, 0.23), p["red_mark"], root, col, rot_xyz=(0, 0, math.radians(6.0)), bevel=0.01)

    # Right props: wooden water barrel with iron hoops + water bucket (clear of tent wall)
    make_cylinder("WaterBarrel", 0.30, 0.27, 0.76, (1.58, -0.36, 0.38), p["plank"], root, col, verts=12, bevel=0.02)
    for bz in (0.18, 0.58):
        make_cylinder(f"BarrelHoop_{bz:.2f}", 0.31, 0.31, 0.08, (1.58, -0.36, bz), p["iron"], root, col, verts=12, bevel=0.008)
    make_cylinder("WaterBucket", 0.20, 0.25, 0.36, (1.06, -1.00, 0.18), p["timber"], root, col, verts=10, bevel=0.015)
    make_cylinder("BucketHoop", 0.23, 0.23, 0.06, (1.06, -1.00, 0.28), p["iron"], root, col, verts=10, bevel=0.005)

    flag_xy = project_px(scene, cam_obj, root, (0.0, 0.05, 3.82))
    top_xy = project_px(scene, cam_obj, root, (0.0, 0.05, 4.05))
    return {
        "foot": [256, 448],
        "flags": [[flag_xy[0], flag_xy[1], 0.8]],
        "label": [256, max(18, top_xy[1] - 20)],
    }


# ---------------------------------------------------------------------------
# 4. Frontline Stone Keep (keep.png, ~4.5 m tall)
# ---------------------------------------------------------------------------
def build_keep(scene, cam_obj):
    col = ensure_collection("keep")
    root = make_root(col, "keep_root")
    p = make_ally_palette()

    # Low stone foundation plinth under fort
    make_box("KeepFoundation", (4.05, 1.75, 0.26), (0, 0, 0.13), p["stone_dark"], root, col, bevel=0.03)

    # Central stone gatehouse (W=2.10, D=1.45, z=0.22 -> 3.15)
    make_box("GatehouseBody", (2.10, 1.45, 2.95), (0, 0.05, 1.68), p["stone"], root, col, bevel=0.04)
    make_box("GateTrim", (2.16, 1.50, 0.16), (0, 0.05, 2.92), p["stone_dark"], root, col, bevel=0.025)
    # Recessed dark arched doorway + visible timber gate + stone arch frame + iron portcullis bars
    make_box("GateVoid", (0.94, 0.18, 1.46), (0, -0.56, 0.96), p["dark_interior"], root, col, bevel=0.02)
    make_box("GateDoorWood", (0.88, 0.12, 1.38), (0, -0.64, 0.92), p["timber"], root, col, bevel=0.02)
    make_box("GateArchL", (0.24, 0.26, 1.45), (-0.54, -0.68, 0.95), p["stone_dark"], root, col, bevel=0.025)
    make_box("GateArchR", (0.24, 0.26, 1.45), (0.54, -0.68, 0.95), p["stone_dark"], root, col, bevel=0.025)
    make_box("GateArchTop", (1.32, 0.28, 0.30), (0, -0.68, 1.72), p["stone_dark"], root, col, bevel=0.03)
    for bx in (-0.28, 0.0, 0.28):
        make_cylinder(f"Portcullis_{bx:.2f}", 0.035, 0.035, 0.85, (bx, -0.71, 1.25), p["iron"], root, col, verts=8, bevel=0.005)
    make_box("PortcullisBar", (0.90, 0.07, 0.08), (0, -0.71, 1.35), p["iron"], root, col, bevel=0.01)

    # Golden shield crest above gate
    make_box("KeepCrestRim", (0.52, 0.14, 0.52), (0, -0.70, 2.38), p["iron"], root, col, rot_xyz=(0, math.radians(45.0), 0), bevel=0.02)
    make_box("KeepCrestGold", (0.36, 0.14, 0.36), (0, -0.73, 2.38), p["gold"], root, col, rot_xyz=(0, math.radians(45.0), 0), bevel=0.015)

    # Gatehouse battlements (3 merlons front & back)
    for mx in (-0.65, 0.0, 0.65):
        make_box(f"GateMerlonF_{mx:.1f}", (0.38, 0.24, 0.38), (mx, -0.58, 3.30), p["stone"], root, col, bevel=0.025)
        make_box(f"GateMerlonB_{mx:.1f}", (0.38, 0.24, 0.38), (mx, 0.68, 3.30), p["stone"], root, col, bevel=0.025)

    # Flanking twin square stone turrets (x = +-1.38, z = 0.22 -> 4.20)
    turret_flags = []
    for side, tx in [("L", -1.38), ("R", 1.38)]:
        make_pyramid_roof(f"TurretBase_{side}", 1.24, 1.24, 1.10, 1.10, 3.55, (tx, 0.02, 0.22), p["stone"], root, col, bevel=0.035)
        # Corbelled wider crown
        make_box(f"TurretCrown_{side}", (1.30, 1.30, 0.38), (tx, 0.02, 3.92), p["stone_dark"], root, col, bevel=0.03)
        # 4 corner merlons on turret
        for cx, cy in [(-0.46, -0.46), (0.46, -0.46), (0.46, 0.46), (-0.46, 0.46)]:
            make_box(f"TurretMerlon_{side}_{cx:.1f}_{cy:.1f}", (0.34, 0.34, 0.36), (tx + cx, 0.02 + cy, 4.26), p["stone"], root, col, bevel=0.025)
        # Arrow slit windows (front & outer side)
        make_box(f"SlitF_{side}", (0.14, 0.14, 0.62), (tx, -0.56, 2.45), p["dark_interior"], root, col, bevel=0.01)
        make_box(f"SlitF2_{side}", (0.14, 0.14, 0.52), (tx, -0.58, 1.35), p["dark_interior"], root, col, bevel=0.01)
        if tx > 0:
            make_box(f"SlitSide_{side}", (0.14, 0.14, 0.62), (tx + 0.56, 0.02, 2.45), p["dark_interior"], root, col, bevel=0.01)
        # Low pyramid turret cap + flagpole (NO flag cloth!)
        make_pyramid_roof(f"TurretRoof_{side}", 0.86, 0.86, 0.32, 0.32, 0.34, (tx, 0.02, 4.10), p["roof"], root, col, bevel=0.025)
        make_cylinder(f"KeepPole_{side}", 0.07, 0.05, 0.78, (tx, 0.02, 4.78), p["iron"], root, col, verts=10, bevel=0.01)
        make_sphere(f"KeepFinial_{side}", 0.11, (tx, 0.02, 5.18), p["gold"], root, col, segs=10, rings=8)

        f_px = project_px(scene, cam_obj, root, (tx, 0.02, 5.05))
        turret_flags.append([f_px[0], f_px[1], 0.75])

    top_xy = project_px(scene, cam_obj, root, (0.0, 0.02, 5.30))
    return {
        "foot": [256, 448],
        "flags": turret_flags,
        "label": [256, max(18, top_xy[1] - 20)],
    }


# ---------------------------------------------------------------------------
# 5. Enemy War Camp (camp.png, ~4.0 m tall, ~6.2 m wide)
# ---------------------------------------------------------------------------
def build_camp(scene, cam_obj):
    col = ensure_collection("camp")
    root = make_root(col, "camp_root")
    p = make_enemy_palette()

    # Elliptical spiked wooden palisade arc (back + sides, open front)
    rx, ry = 2.95, 1.12
    n_stakes = 21
    for i in range(n_stakes):
        # Angle from -40 deg (front-right) around back to 220 deg (front-left)
        ang = math.radians(-38.0 + (256.0 * i / (n_stakes - 1)))
        sx = rx * math.cos(ang)
        sy = ry * math.sin(ang)
        # Slight alternating height for ferocious jagged silhouette
        h = 1.65 + (0.28 if i % 2 == 0 else 0.0)
        lean = math.radians(8.0)
        make_cylinder(
            f"PalisadeStake_{i}", 0.14, 0.02, h, (sx, sy, h * 0.48),
            p["wood"], root, col, verts=8,
            rot_xyz=(-lean * math.sin(ang), lean * math.cos(ang), 0), bevel=0.01
        )
        # Iron collar band on every second stake
        if i % 2 == 0:
            make_cylinder(f"StakeBand_{i}", 0.145, 0.145, 0.12, (sx, sy, 0.72), p["iron"], root, col, verts=8, bevel=0.008)

    # Palisade horizontal iron binding rail segments
    for i in range(n_stakes - 1):
        a0 = math.radians(-38.0 + (256.0 * i / (n_stakes - 1)))
        a1 = math.radians(-38.0 + (256.0 * (i + 1) / (n_stakes - 1)))
        p0 = (rx * math.cos(a0), ry * math.sin(a0), 0.72)
        p1 = (rx * math.cos(a1), ry * math.sin(a1), 0.72)
        make_taper_beam(f"PalisadeRail_{i}", p0, p1, 0.09, 0.09, p["iron"], root, col, bevel=0.01)

    # Imposing dark-crimson command tent (W=3.10, D=1.80, ridge_h=3.85)
    make_prism_tent("EnemyTentMain", 3.10, 1.80, 3.85, 1.55, 2.35, (0, 0.12, 0.0), p["crimson"], root, col, bevel=0.04)
    # Dark roof trim / ridge spine with iron spikes
    make_box("EnemyRidgeSpine", (2.50, 0.22, 0.22), (0, 0.12, 3.86), p["iron"], root, col, bevel=0.025)
    for sp_x in (-1.05, 0.0, 1.05):
        make_pyramid_roof(f"RoofSpike_{sp_x:.1f}", 0.24, 0.24, 0.02, 0.02, 0.62, (sp_x, 0.12, 3.92), p["iron"], root, col, bevel=0.01)
    # Jagged crimson canopy flaps & dark entrance
    make_box("EnemyDoorVoid", (1.10, 0.24, 1.48), (0, -0.74, 0.74), p["dark_interior"], root, col, bevel=0.02)
    make_box("EnemyCanopy", (1.42, 0.65, 0.12), (0, -1.04, 1.64), p["crimson_dark"], root, col, rot_xyz=(math.radians(-16.0), 0, 0), bevel=0.02)

    # Giant curved bone tusks/horns flanking the tent entrance
    for side, sx in [("L", -0.78), ("R", 0.78)]:
        sign = -1 if sx < 0 else 1
        make_taper_beam(f"BoneHornLow_{side}", (sx, -0.78, 0.0), (sx + sign * 0.28, -0.92, 1.05), 0.18, 0.13, p["bone"], root, col, bevel=0.02)
        make_taper_beam(f"BoneHornTip_{side}", (sx + sign * 0.28, -0.92, 1.00), (sx + sign * 0.10, -0.96, 1.95), 0.13, 0.03, p["bone"], root, col, bevel=0.015)

    # Two spiked enemy banner poles (NO flag cloth!)
    flag_anchors = []
    for side, px in [("L", -2.25), ("R", 2.25)]:
        make_cylinder(f"CampPole_{side}", 0.10, 0.075, 3.30, (px, -0.18, 1.65), p["iron"], root, col, verts=10, bevel=0.01)
        make_cylinder(f"CampCross_{side}", 0.055, 0.055, 0.78, (px + 0.28, -0.18, 2.95), p["iron"], root, col, verts=8, rot_xyz=(0, math.radians(90.0), 0), bevel=0.01)
        make_pyramid_roof(f"CampSpike_{side}", 0.20, 0.20, 0.02, 0.02, 0.48, (px, -0.18, 3.28), p["bone"], root, col, bevel=0.01)
        f_px = project_px(scene, cam_obj, root, (px, -0.18, 2.95))
        flag_anchors.append([f_px[0], f_px[1], 0.9])

    # Two iron fire braziers with glowing ember coals
    fire_anchors = []
    for side, bx in [("L", -1.48), ("R", 1.48)]:
        by = -0.62
        for leg_i in range(3):
            la = math.radians(120 * leg_i + 30)
            make_taper_beam(
                f"BrazierLeg_{side}_{leg_i}",
                (bx + 0.24 * math.cos(la), by + 0.24 * math.sin(la), 0.0),
                (bx + 0.14 * math.cos(la), by + 0.14 * math.sin(la), 0.56),
                0.07, 0.06, p["iron"], root, col, bevel=0.01
            )
        make_cylinder(f"BrazierBowl_{side}", 0.18, 0.34, 0.30, (bx, by, 0.68), p["iron"], root, col, verts=10, bevel=0.015)
        make_sphere(f"BrazierCoals_{side}", 0.24, (bx, by, 0.80), p["ember"], root, col, segs=10, rings=6, scale_xyz=(1.0, 1.0, 0.65))
        fire_anchors.append(project_px(scene, cam_obj, root, (bx, by, 0.95)))

    top_xy = project_px(scene, cam_obj, root, (0.0, 0.12, 4.55))
    return {
        "foot": [256, 448],
        "flags": flag_anchors,
        "fire": fire_anchors,
        "label": [256, max(18, top_xy[1] - 20)],
    }


# ---------------------------------------------------------------------------
# 6. Enemy War Camp — Ruined (camp_ruined.png, same camp breached)
# ---------------------------------------------------------------------------
def build_camp_ruined(scene, cam_obj):
    col = ensure_collection("camp_ruined")
    root = make_root(col, "camp_ruined_root")
    p = make_enemy_palette()

    # Same elliptical footprint, broken/tilted/fallen palisade stakes
    rx, ry = 2.95, 1.12
    n_stakes = 21
    for i in range(n_stakes):
        ang = math.radians(-38.0 + (256.0 * i / (n_stakes - 1)))
        sx = rx * math.cos(ang)
        sy = ry * math.sin(ang)
        if i % 4 == 1:
            # Knocked flat / fallen outward
            make_cylinder(
                f"RuinedStakeFall_{i}", 0.13, 0.02, 1.45,
                (sx + 0.25 * math.cos(ang), sy + 0.15 * math.sin(ang), 0.14),
                p["ash"], root, col, verts=8,
                rot_xyz=(math.radians(82.0), math.radians(15.0 * ((i % 3) - 1)), ang), bevel=0.01
            )
        elif i % 3 == 0:
            # Snapped short jagged stump
            make_cylinder(f"RuinedStakeStump_{i}", 0.14, 0.10, 0.72, (sx, sy, 0.35), p["ash"], root, col, verts=8, bevel=0.01)
        else:
            # Tilted surviving stake
            tilt = math.radians(18.0 * (1 if i % 2 == 0 else -1))
            make_cylinder(
                f"RuinedStakeTilt_{i}", 0.14, 0.02, 1.45, (sx, sy, 0.68),
                p["wood"], root, col, verts=8,
                rot_xyz=(tilt * 0.6, tilt, 0), bevel=0.01
            )

    # Collapsed/slumped crimson command tent (same location & palette, flattened & crooked)
    make_prism_tent("RuinedTentLeft", 1.75, 1.65, 1.65, 0.45, 1.10, (-0.55, 0.10, 0.0), p["crimson_dark"], root, col, rot_xyz=(math.radians(8.0), math.radians(14.0), math.radians(5.0)), bevel=0.035)
    make_prism_tent("RuinedTentRight", 1.65, 1.55, 1.25, 0.35, 1.00, (0.68, 0.18, 0.0), p["crimson"], root, col, rot_xyz=(math.radians(-6.0), math.radians(-18.0), math.radians(-8.0)), bevel=0.035)
    # Snapped fallen ridge beam lying across slumped canvas
    make_taper_beam("SnappedRidge", (-1.10, 0.05, 1.55), (0.85, -0.35, 0.42), 0.14, 0.12, p["iron"], root, col, bevel=0.015)
    # Scorched rubble & dark charcoal interior patch
    make_box("ScorchFloor", (2.10, 1.20, 0.12), (0, -0.10, 0.06), p["ash"], root, col, bevel=0.02)

    # Broken bone horns: left leaning crookedly, right snapped on the ground
    make_taper_beam("RuinedHornL", (-0.82, -0.78, 0.0), (-1.18, -0.95, 1.15), 0.17, 0.04, p["bone"], root, col, bevel=0.015)
    make_taper_beam("RuinedHornR", (0.72, -0.78, 0.12), (1.35, -1.02, 0.18), 0.16, 0.04, p["bone"], root, col, bevel=0.015)

    # Left banner pole tilted crookedly (~26 deg), right pole snapped short
    make_taper_beam("RuinedPoleL", (-2.25, -0.18, 0.0), (-2.65, -0.35, 2.75), 0.10, 0.075, p["iron"], root, col, bevel=0.01)
    make_pyramid_roof("RuinedPoleSpikeL", 0.18, 0.18, 0.02, 0.02, 0.42, (-2.65, -0.35, 2.72), p["bone"], root, col, rot_xyz=(math.radians(-6.0), math.radians(-10.0), 0), bevel=0.01)
    make_taper_beam("RuinedPoleR", (2.25, -0.18, 0.0), (2.40, -0.25, 0.95), 0.10, 0.08, p["iron"], root, col, bevel=0.01)

    # Overturned braziers lying on their sides + spilled ash/dim coals + stylized cel smoke puffs
    make_cylinder("OverturnedBrazierL", 0.18, 0.34, 0.30, (-1.45, -0.62, 0.24), p["iron"], root, col, verts=10, rot_xyz=(math.radians(78.0), math.radians(22.0), 0), bevel=0.015)
    make_cylinder("OverturnedBrazierR", 0.18, 0.34, 0.30, (1.42, -0.58, 0.26), p["iron"], root, col, verts=10, rot_xyz=(math.radians(65.0), math.radians(-30.0), 0), bevel=0.015)
    make_sphere("SpilledCoalsL", 0.22, (-1.30, -0.76, 0.12), p["ember"], root, col, segs=8, rings=6, scale_xyz=(1.2, 1.0, 0.4))
    make_sphere("SpilledAshR", 0.24, (1.28, -0.74, 0.10), p["ash"], root, col, segs=8, rings=6, scale_xyz=(1.3, 1.0, 0.35))

    # Stylized billowing cartoon smoke cloud clusters rising from brazier & ruined tent
    smoke_puffs = [
        # Cluster 1 above spilled coals
        (-1.24, -0.70, 0.58, 0.18, (1.1, 0.9, 0.85)),
        (-1.12, -0.65, 0.72, 0.22, (1.2, 0.9, 0.85)),
        (-1.00, -0.60, 0.98, 0.26, (1.25, 0.95, 0.85)),
        (-0.85, -0.55, 1.10, 0.20, (1.15, 0.9, 0.85)),
        # Cluster 2 above collapsed tent ridge
        (0.05, 0.02, 1.82, 0.24, (1.2, 0.95, 0.85)),
        (0.24, 0.06, 1.94, 0.30, (1.3, 1.0, 0.85)),
        (0.42, 0.10, 2.02, 0.22, (1.1, 0.9, 0.85)),
        (0.32, 0.08, 2.38, 0.24, (1.2, 0.95, 0.85)),
    ]
    for idx, (sx, sy, sz, sr, sc) in enumerate(smoke_puffs):
        make_sphere(f"Smoke_{idx}", sr, (sx, sy, sz), p["smoke"], root, col, segs=18, rings=12, scale_xyz=sc)

    flag_px = project_px(scene, cam_obj, root, (-2.60, -0.32, 2.52))
    top_xy = project_px(scene, cam_obj, root, (-0.5, 0.0, 2.85))
    return {
        "foot": [256, 448],
        "flags": [[flag_px[0], flag_px[1], 0.75]],
        "label": [256, max(18, top_xy[1] - 20)],
    }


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
    parser.add_argument("--only", type=str, default="all", help="Comma-separated structure keys or 'all'")
    return parser.parse_args(argv)


def main():
    args = parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)

    targets = [t.strip() for t in args.only.split(",") if t.strip()]
    if "all" in targets:
        targets = list(ALL_STRUCTURES)

    anchors = {}
    if os.path.exists(ANCHORS_PATH):
        with open(ANCHORS_PATH, "r", encoding="utf-8") as f:
            anchors = json.load(f)

    builders = {
        "tower": build_tower,
        "banner": build_banner,
        "supply": build_supply,
        "keep": build_keep,
        "camp": build_camp,
        "camp_ruined": build_camp_ruined,
    }

    for name in targets:
        if name not in builders:
            raise ValueError(f"Unknown structure '{name}'. Available: {list(builders.keys())}")

        clear_scene()
        scene = bpy.context.scene
        setup_render_and_freestyle(scene)
        cam_obj = setup_camera(scene)
        setup_lighting(scene)

        anchor = builders[name](scene, cam_obj)
        anchors[name] = anchor

        out_path = os.path.join(OUT_DIR, f"{name}.png")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[RENDER] Saved {out_path}")

    # Keep canonical order in anchors.json
    ordered = {k: anchors[k] for k in ALL_STRUCTURES if k in anchors}
    for k, v in anchors.items():
        if k not in ordered:
            ordered[k] = v

    with open(ANCHORS_PATH, "w", encoding="utf-8") as f:
        json.dump(ordered, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"[ANCHORS] Saved {ANCHORS_PATH}")


if __name__ == "__main__":
    main()
