"""Headless Blender 4.5 script to build rigged, armored 3D warhorse mounts (.glb).

Generates 3 battle-ready warhorse variants sharing an 18-bone quadruped armature
with a dedicated `Saddle` socket bone for mounted riders (Freya, Ally Cavalry, Enemy Cavalry):
  - public/assets/models/mount_warhorse_royal.glb   (Freya's dappled silver-white armored charger)
  - public/assets/models/mount_warhorse_cavalry.glb (Ally steel-bay armored destrier)
  - public/assets/models/mount_warhorse_abyss.glb   (Enemy obsidian-iron horned warhorse)

Usage:
  D:\Blender\blender.exe --background --python scripts/build_mounts.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "assets", "models"))


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_mount_textures(
    coat_rgb: tuple[float, float, float],
    dapple_rgb: tuple[float, float, float],
    cloth_rgb: tuple[float, float, float],
    size: int = 256,
) -> tuple[bpy.types.Image, bpy.types.Image, bpy.types.Image, bpy.types.Image]:
    """Create procedural equine coat, cloth weave, brushed metal normal & battle-wear roughness maps."""
    coat_px = [0.0] * (size * size * 4)
    cloth_px = [0.0] * (size * size * 4)
    norm_px = [0.0] * (size * size * 4)
    rgh_px = [0.0] * (size * size * 4)

    heights = [[0.0] * size for _ in range(size)]
    for y in range(size):
        row_seed = ((y * 1664525 + 1013904223) & 0xFFFF) / 65535.0
        ay = (2.0 * math.pi * y) / size
        for x in range(size):
            ax = (2.0 * math.pi * x) / size
            idx = (y * size + x) * 4

            # Equine short hair & dapple shading
            hair = math.sin(ax * 28.0 + row_seed * 6.28) * 0.03 + (row_seed - 0.5) * 0.035
            dapple = 0.5 + 0.5 * math.sin(ax * 5.0 + math.cos(ay * 4.0)) * math.cos(ay * 5.0)
            mix = max(0.0, min(1.0, dapple * 0.65 + hair))
            cr = coat_rgb[0] * (1.0 - mix) + dapple_rgb[0] * mix + hair * 0.10
            cg = coat_rgb[1] * (1.0 - mix) + dapple_rgb[1] * mix + hair * 0.10
            cb = coat_rgb[2] * (1.0 - mix) + dapple_rgb[2] * mix + hair * 0.10
            mud = max(0.0, (y / size - 0.72) / 0.28) * 0.32
            coat_px[idx] = max(0.02, min(1.0, cr * (1.0 - mud) + 0.15 * mud))
            coat_px[idx + 1] = max(0.02, min(1.0, cg * (1.0 - mud) + 0.11 * mud))
            coat_px[idx + 2] = max(0.02, min(1.0, cb * (1.0 - mud) + 0.08 * mud))
            coat_px[idx + 3] = 1.0

            # Woven caparison cloth with mud hem
            weave = ((x // 3 + y // 3) % 2) * 0.04 + math.sin(ax * 4.0) * 0.04
            cl_mud = max(0.0, (y / size - 0.76) / 0.24) * 0.38
            cloth_px[idx] = max(0.02, min(1.0, (cloth_rgb[0] + weave) * (1.0 - cl_mud) + 0.14 * cl_mud))
            cloth_px[idx + 1] = max(0.02, min(1.0, (cloth_rgb[1] + weave) * (1.0 - cl_mud) + 0.11 * cl_mud))
            cloth_px[idx + 2] = max(0.02, min(1.0, (cloth_rgb[2] + weave) * (1.0 - cl_mud) + 0.08 * cl_mud))
            cloth_px[idx + 3] = 1.0

            # Subtle brushed steel (fine grain, NO heavy horizontal corrugation)
            nick = 1.0 if ((x * 37 + y * 91) % 313 == 0) else 0.0
            h = (row_seed - 0.5) * 0.16 + math.sin(ax * 12.0) * 0.08 + math.sin(ax * 4.0) * math.cos(ay * 4.0) * 0.10 - nick * 0.35
            heights[y][x] = h
            rv = max(0.14, min(0.38, 0.22 + (row_seed - 0.5) * 0.08 - nick * 0.08))
            rgh_px[idx] = rv
            rgh_px[idx + 1] = rv
            rgh_px[idx + 2] = rv
            rgh_px[idx + 3] = 1.0

    strength = 0.85
    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            dx = (heights[y][xp] - heights[y][xm]) * strength
            dy = (heights[yp][x] - heights[ym][x]) * strength
            nx, ny, nz = -dx, -dy, 1.0
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            idx = (y * size + x) * 4
            norm_px[idx] = nx * inv * 0.5 + 0.5
            norm_px[idx + 1] = ny * inv * 0.5 + 0.5
            norm_px[idx + 2] = nz * inv * 0.5 + 0.5
            norm_px[idx + 3] = 1.0

    def mk_img(name: str, px: list[float], srgb: bool) -> bpy.types.Image:
        im = bpy.data.images.new(name, width=size, height=size, alpha=False)
        im.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
        im.pixels.foreach_set(px)
        im.pack()
        return im

    return (
        mk_img("HorseCoatAlbedo", coat_px, True),
        mk_img("CaparisonAlbedo", cloth_px, True),
        mk_img("BardingNormal", norm_px, False),
        mk_img("BardingRoughness", rgh_px, False),
    )


def make_mat(
    name: str,
    color: tuple[float, float, float, float],
    metallic: float,
    roughness: float,
    albedo_img: bpy.types.Image | None = None,
    norm_img: bpy.types.Image | None = None,
    rough_img: bpy.types.Image | None = None,
    normal_strength: float = 0.35,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if not bsdf:
        return mat
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness

    if albedo_img is not None:
        a_tex = nt.nodes.new("ShaderNodeTexImage")
        a_tex.image = albedo_img
        nt.links.new(a_tex.outputs["Color"], bsdf.inputs["Base Color"])
    if rough_img is not None:
        r_tex = nt.nodes.new("ShaderNodeTexImage")
        r_tex.image = rough_img
        nt.links.new(r_tex.outputs["Color"], bsdf.inputs["Roughness"])
    if norm_img is not None:
        n_tex = nt.nodes.new("ShaderNodeTexImage")
        n_tex.image = norm_img
        n_map = nt.nodes.new("ShaderNodeNormalMap")
        n_map.space = "TANGENT"
        n_map.inputs["Strength"].default_value = normal_strength
        nt.links.new(n_tex.outputs["Color"], n_map.inputs["Color"])
        nt.links.new(n_map.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def add_lofted_tube(
    bm: bmesh.types.BMesh,
    rings: list[list[Vector]],
    mat_idx: int,
    vg_layer,
    group_weights: list[tuple[int, float]],
    cap_start: bool = True,
    cap_end: bool = True,
):
    v_rings = []
    for ring in rings:
        vr = []
        for p in ring:
            v = bm.verts.new(p)
            for gid, w in group_weights:
                v[vg_layer][gid] = w
            vr.append(v)
        v_rings.append(vr)

    n = len(v_rings[0])
    for ri in range(len(v_rings) - 1):
        r0 = v_rings[ri]
        r1 = v_rings[ri + 1]
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.material_index = mat_idx

    if cap_start and n >= 3:
        f = bm.faces.new(list(reversed(v_rings[0])))
        f.material_index = mat_idx
    if cap_end and n >= 3:
        f = bm.faces.new(v_rings[-1])
        f.material_index = mat_idx


def add_weighted_loft(
    bm: bmesh.types.BMesh,
    station_rings: list[tuple[list[Vector], list[tuple[int, float]]]],
    mat_idx: int,
    vg_layer,
    cap_start: bool = True,
    cap_end: bool = True,
):
    v_rings = []
    for ring, weights in station_rings:
        vr = []
        for p in ring:
            v = bm.verts.new(p)
            for gid, w in weights:
                v[vg_layer][gid] = w
            vr.append(v)
        v_rings.append(vr)

    n = len(v_rings[0])
    for ri in range(len(v_rings) - 1):
        r0 = v_rings[ri]
        r1 = v_rings[ri + 1]
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.material_index = mat_idx

    if cap_start and n >= 3:
        f = bm.faces.new(list(reversed(v_rings[0])))
        f.material_index = mat_idx
    if cap_end and n >= 3:
        f = bm.faces.new(v_rings[-1])
        f.material_index = mat_idx


def ellipse_ring_yz(cx: float, cy: float, cz: float, rx: float, rz: float, segs: int = 14, tilt_x: float = 0.0) -> list[Vector]:
    rot = Matrix.Rotation(tilt_x, 3, "X")
    pts = []
    for i in range(segs):
        a = (2.0 * math.pi * i) / segs
        local = Vector((math.cos(a) * rx, 0.0, math.sin(a) * rz))
        pts.append(Vector((cx, cy, cz)) + (rot @ local))
    return pts


def ellipse_ring_xy(cx: float, cy: float, cz: float, rx: float, ry: float, segs: int = 10, tilt_x: float = 0.0) -> list[Vector]:
    rot = Matrix.Rotation(tilt_x, 3, "X")
    pts = []
    for i in range(segs):
        a = (2.0 * math.pi * i) / segs
        local = Vector((math.cos(a) * rx, math.sin(a) * ry, 0.0))
        pts.append(Vector((cx, cy, cz)) + (rot @ local))
    return pts


def apply_box_uvs(bm: bmesh.types.BMesh, uv_scale: float = 1.6):
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        fn = face.normal
        ax, ay, az = abs(fn.x), abs(fn.y), abs(fn.z)
        for loop in face.loops:
            co = loop.vert.co
            if ax >= ay and ax >= az:
                u, v = co.y * uv_scale, co.z * uv_scale
            elif ay >= ax and ay >= az:
                u, v = co.x * uv_scale, co.z * uv_scale
            else:
                u, v = co.x * uv_scale, co.y * uv_scale
            loop[uv_layer].uv = (u, v)


def build_warhorse_armature() -> tuple[bpy.types.Object, dict[str, int]]:
    """Create clean 18-bone quadruped warhorse armature with Saddle rider socket."""
    arm_data = bpy.data.armatures.new("WarhorseArmature")
    arm_obj = bpy.data.objects.new("WarhorseRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def add_bone(name: str, head: tuple[float, float, float], tail: tuple[float, float, float], parent=None, roll: float = 0.0):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent is not None:
            b.parent = parent
        return b

    root = add_bone("HorseRoot", (0, 0, 0), (0, -0.35, 0))
    spine = add_bone("Spine", (0, 0.10, 1.08), (0, -0.45, 1.12), root)
    saddle = add_bone("Saddle", (0, 0.02, 1.29), (0, -0.20, 1.29), spine)
    neck = add_bone("Neck", (0, -0.58, 1.14), (0, -0.98, 1.62), spine)
    head = add_bone("Head", (0, -0.98, 1.62), (0, -1.36, 1.32), neck)
    tail = add_bone("Tail", (0, 0.88, 1.22), (0, 1.20, 0.85), spine)

    # Front legs
    fl_up = add_bone("FrontLeftUpper", (0.17, -0.58, 1.00), (0.17, -0.56, 0.56), spine)
    fl_lo = add_bone("FrontLeftLower", (0.17, -0.56, 0.56), (0.17, -0.58, 0.14), fl_up)
    add_bone("FrontLeftHoof", (0.17, -0.58, 0.14), (0.17, -0.66, 0.0), fl_lo)

    fr_up = add_bone("FrontRightUpper", (-0.17, -0.58, 1.00), (-0.17, -0.56, 0.56), spine)
    fr_lo = add_bone("FrontRightLower", (-0.17, -0.56, 0.56), (-0.17, -0.58, 0.14), fr_up)
    add_bone("FrontRightHoof", (-0.17, -0.58, 0.14), (-0.17, -0.66, 0.0), fr_lo)

    # Hind legs
    bl_up = add_bone("BackLeftUpper", (0.18, 0.62, 1.04), (0.18, 0.72, 0.56), spine)
    bl_lo = add_bone("BackLeftLower", (0.18, 0.72, 0.56), (0.18, 0.66, 0.14), bl_up)
    add_bone("BackLeftHoof", (0.18, 0.66, 0.14), (0.18, 0.58, 0.0), bl_lo)

    br_up = add_bone("BackRightUpper", (-0.18, 0.62, 1.04), (-0.18, 0.72, 0.56), spine)
    br_lo = add_bone("BackRightLower", (-0.18, 0.72, 0.56), (-0.18, 0.66, 0.14), br_up)
    add_bone("BackRightHoof", (-0.18, 0.66, 0.14), (-0.18, 0.58, 0.0), br_lo)

    bpy.ops.object.mode_set(mode="OBJECT")
    bone_names = [b.name for b in arm_data.bones]
    return arm_obj, {name: i for i, name in enumerate(bone_names)}


def build_warhorse_mesh(
    arm_obj: bpy.types.Object,
    b_idx: dict[str, int],
    coat_rgb: tuple[float, float, float],
    dapple_rgb: tuple[float, float, float],
    cloth_rgb: tuple[float, float, float],
    armor_rgb: tuple[float, float, float],
    trim_rgb: tuple[float, float, float],
    mane_rgb: tuple[float, float, float],
    is_abyss: bool,
) -> bpy.types.Object:
    coat_img, cloth_img, norm_img, rgh_img = create_mount_textures(coat_rgb, dapple_rgb, cloth_rgb, 256)

    mesh = bpy.data.meshes.new("WarhorseMesh")
    obj = bpy.data.objects.new("Warhorse", mesh)
    bpy.context.collection.objects.link(obj)

    for bname in b_idx:
        obj.vertex_groups.new(name=bname)

    mat_coat = make_mat("HorseCoat", (*coat_rgb, 1.0), 0.02, 0.72, albedo_img=coat_img)
    mat_steel = make_mat("HorseBardingSteel", (*armor_rgb, 1.0), 0.94, 0.22, norm_img=norm_img, rough_img=rgh_img, normal_strength=0.14)
    mat_trim = make_mat("HorseBardingTrim", (*trim_rgb, 1.0), 0.95, 0.20, norm_img=norm_img, rough_img=rgh_img, normal_strength=0.12)
    mat_cloth = make_mat("HorseCaparison", (*cloth_rgb, 1.0), 0.02, 0.84, albedo_img=cloth_img)
    mat_leather = make_mat("HorseLeather", (0.20, 0.12, 0.07, 1.0), 0.04, 0.66)
    mat_mane = make_mat("HorseMane", (*mane_rgb, 1.0), 0.04, 0.62)
    mat_hoof = make_mat("HorseHoofIron", (0.14, 0.14, 0.16, 1.0), 0.82, 0.34, norm_img=norm_img, rough_img=rgh_img, normal_strength=0.12)

    for m in (mat_coat, mat_steel, mat_trim, mat_cloth, mat_leather, mat_mane, mat_hoof):
        mesh.materials.append(m)

    bm = bmesh.new()
    deform = bm.verts.layers.deform.verify()
    sp = [(b_idx["Spine"], 1.0)]
    nk = [(b_idx["Neck"], 1.0)]
    hd = [(b_idx["Head"], 1.0)]
    tl = [(b_idx["Tail"], 1.0)]

    # 1. Muscular Equine Barrel & Hindquarters (rounded chest & croup, zero flat caps)
    torso_stations = [
        (ellipse_ring_yz(0, -0.94, 1.04, 0.03, 0.04, 14), sp),
        (ellipse_ring_yz(0, -0.84, 1.06, 0.15, 0.20, 14), sp),
        (ellipse_ring_yz(0, -0.62, 1.08, 0.24, 0.29, 14), sp),
        (ellipse_ring_yz(0, -0.32, 1.06, 0.26, 0.31, 14), sp),
        (ellipse_ring_yz(0, 0.04, 1.03, 0.22, 0.25, 14), sp),   # narrow saddle waist
        (ellipse_ring_yz(0, 0.42, 1.07, 0.25, 0.29, 14), sp),
        (ellipse_ring_yz(0, 0.72, 1.08, 0.22, 0.25, 14), sp),
        (ellipse_ring_yz(0, 0.90, 1.08, 0.11, 0.14, 14), sp),
        (ellipse_ring_yz(0, 0.96, 1.07, 0.02, 0.03, 14), sp),
    ]
    add_weighted_loft(bm, torso_stations, mat_idx=0, vg_layer=deform)

    # 2. Broad Muscular Arched Neck (deep chest-shoulder junction tapering smoothly up to poll)
    neck_stations = [
        (ellipse_ring_yz(0, -0.52, 1.12, 0.22, 0.28, 12, tilt_x=0.35), [(b_idx["Spine"], 0.65), (b_idx["Neck"], 0.35)]),
        (ellipse_ring_yz(0, -0.68, 1.28, 0.18, 0.25, 12, tilt_x=0.50), nk),
        (ellipse_ring_yz(0, -0.85, 1.46, 0.145, 0.21, 12, tilt_x=0.60), nk),
        (ellipse_ring_yz(0, -0.99, 1.61, 0.112, 0.155, 12, tilt_x=0.68), [(b_idx["Neck"], 0.45), (b_idx["Head"], 0.55)]),
    ]
    add_weighted_loft(bm, neck_stations, mat_idx=0, vg_layer=deform)

    # 3. Sculpted Horse Skull & Rounded Muzzle
    head_stations = [
        (ellipse_ring_yz(0, -0.98, 1.63, 0.11, 0.13, 12, tilt_x=0.68), hd),
        (ellipse_ring_yz(0, -1.14, 1.52, 0.10, 0.12, 12, tilt_x=0.75), hd),
        (ellipse_ring_yz(0, -1.28, 1.38, 0.072, 0.088, 12, tilt_x=0.78), hd),
        (ellipse_ring_yz(0, -1.39, 1.29, 0.055, 0.064, 12, tilt_x=0.80), hd),
        (ellipse_ring_yz(0, -1.43, 1.26, 0.022, 0.026, 12, tilt_x=0.80), hd),
    ]
    add_weighted_loft(bm, head_stations, mat_idx=0, vg_layer=deform)

    # Ears (and horns for Abyssal Dread Steed)
    for sx in (-1.0, 1.0):
        ear_rings = [
            ellipse_ring_xy(sx * 0.065, -1.01, 1.71, 0.024, 0.032, 6),
            ellipse_ring_xy(sx * 0.075, -0.99, 1.82, 0.015, 0.020, 6),
            ellipse_ring_xy(sx * 0.080, -0.97, 1.89, 0.004, 0.005, 6),
        ]
        add_lofted_tube(bm, ear_rings, mat_idx=0, vg_layer=deform, group_weights=hd)

        if is_abyss:
            horn_rings = [
                ellipse_ring_xy(sx * 0.08, -1.03, 1.70, 0.026, 0.026, 8),
                ellipse_ring_xy(sx * 0.14, -1.10, 1.82, 0.018, 0.018, 8),
                ellipse_ring_xy(sx * 0.17, -1.22, 1.92, 0.004, 0.004, 8),
            ]
            add_lofted_tube(bm, horn_rings, mat_idx=6, vg_layer=deform, group_weights=hd)

    # 4. Flowing Mane & Tail
    mane_rings = [
        ellipse_ring_yz(0, -0.58, 1.34, 0.04, 0.09, 8),
        ellipse_ring_yz(0, -0.74, 1.50, 0.05, 0.11, 8),
        ellipse_ring_yz(0, -0.92, 1.66, 0.045, 0.10, 8),
        ellipse_ring_yz(0, -1.02, 1.74, 0.03, 0.07, 8),
    ]
    add_lofted_tube(bm, mane_rings, mat_idx=5, vg_layer=deform, group_weights=nk)

    tail_rings = [
        ellipse_ring_yz(0, 0.88, 1.22, 0.05, 0.06, 8),
        ellipse_ring_yz(0, 1.04, 1.12, 0.08, 0.10, 8),
        ellipse_ring_yz(0, 1.16, 0.90, 0.10, 0.12, 8),
        ellipse_ring_yz(0, 1.24, 0.66, 0.06, 0.08, 8),
        ellipse_ring_yz(0, 1.29, 0.48, 0.02, 0.03, 8),
    ]
    add_lofted_tube(bm, tail_rings, mat_idx=5, vg_layer=deform, group_weights=tl)

    # 5. Four Articulated Equine Legs (Shoulder/Thigh -> Knee/Hock -> Cannon -> Iron-shod Hoof)
    leg_defs = [
        ("FrontLeft", 0.17, -0.58, 1.00, -0.56, 0.56, -0.58, 0.14, -0.64, 0.0, 0.088),
        ("FrontRight", -0.17, -0.58, 1.00, -0.56, 0.56, -0.58, 0.14, -0.64, 0.0, 0.088),
        ("BackLeft", 0.18, 0.62, 1.04, 0.72, 0.56, 0.66, 0.14, 0.60, 0.0, 0.105),
        ("BackRight", -0.18, 0.62, 1.04, 0.72, 0.56, 0.66, 0.14, 0.60, 0.0, 0.105),
    ]
    for prefix, lx, y0, z0, y1, z1, y2, z2, y3, z3, top_r in leg_defs:
        w_up = [(b_idx[f"{prefix}Upper"], 1.0)]
        w_mid = [(b_idx[f"{prefix}Upper"], 0.45), (b_idx[f"{prefix}Lower"], 0.55)]
        w_lo = [(b_idx[f"{prefix}Lower"], 1.0)]
        w_hf = [(b_idx[f"{prefix}Hoof"], 1.0)]

        leg_st = [
            (ellipse_ring_xy(lx, y0, z0 + 0.04, top_r, top_r * 1.35, 10), w_up),
            (ellipse_ring_xy(lx, (y0 + y1) * 0.5, (z0 + z1) * 0.5, top_r * 0.72, top_r * 0.92, 10), w_up),
            (ellipse_ring_xy(lx, y1, z1, 0.056, 0.064, 10), w_mid),
            (ellipse_ring_xy(lx, (y1 + y2) * 0.5, (z1 + z2) * 0.5, 0.044, 0.050, 10), w_lo),
            (ellipse_ring_xy(lx, y2, z2, 0.046, 0.054, 10), w_lo),
        ]
        add_weighted_loft(bm, leg_st, mat_idx=0, vg_layer=deform)

        # Iron-shod hoof
        hoof_st = [
            (ellipse_ring_xy(lx, y2, z2, 0.046, 0.054, 10), w_lo),
            (ellipse_ring_xy(lx, (y2 + y3) * 0.5, (z2 + z3) * 0.5 + 0.02, 0.052, 0.062, 10), w_hf),
            (ellipse_ring_xy(lx, y3, z3, 0.060, 0.072, 10), w_hf),
        ]
        add_weighted_loft(bm, hoof_st, mat_idx=6, vg_layer=deform)

    # 6. Forged Steel Warhorse Armor (Chamfron, Neck Crinet, Breast Peytral, Crupper, Caparison Cloth & Saddle)
    # 6a. Chamfron headplate
    chamfron = [
        (ellipse_ring_yz(0, -1.02, 1.66, 0.118, 0.138, 10, tilt_x=0.68), hd),
        (ellipse_ring_yz(0, -1.16, 1.54, 0.108, 0.128, 10, tilt_x=0.75), hd),
        (ellipse_ring_yz(0, -1.31, 1.40, 0.076, 0.092, 10, tilt_x=0.78), hd),
    ]
    add_weighted_loft(bm, chamfron, mat_idx=1, vg_layer=deform)
    # Gold brow crest ridge
    crest = [
        ellipse_ring_yz(0, -1.03, 1.72, 0.022, 0.038, 6, tilt_x=0.70),
        ellipse_ring_yz(0, -1.24, 1.51, 0.016, 0.026, 6, tilt_x=0.78),
    ]
    add_lofted_tube(bm, crest, mat_idx=2, vg_layer=deform, group_weights=hd)

    # 6b. Articulated Neck Crinet plates
    for k in range(4):
        t = k / 3.0
        cy = -0.62 - t * 0.30
        cz = 1.22 + t * 0.34
        crinet = [
            ellipse_ring_yz(0, cy + 0.04, cz - 0.03, 0.165 - t * 0.04, 0.205 - t * 0.05, 10, tilt_x=0.55),
            ellipse_ring_yz(0, cy - 0.04, cz + 0.03, 0.155 - t * 0.04, 0.195 - t * 0.05, 10, tilt_x=0.58),
        ]
        add_lofted_tube(bm, crinet, mat_idx=1 if k % 2 == 0 else 2, vg_layer=deform, group_weights=nk)

    # 6c. Heavy Rounded Chest Peytral (breastplate barding with smooth nose)
    peytral = [
        (ellipse_ring_yz(0, -0.96, 1.04, 0.04, 0.05, 14), sp),
        (ellipse_ring_yz(0, -0.88, 1.06, 0.16, 0.21, 14), sp),
        (ellipse_ring_yz(0, -0.70, 1.08, 0.255, 0.295, 14), sp),
        (ellipse_ring_yz(0, -0.50, 1.07, 0.275, 0.315, 14), sp),
    ]
    add_weighted_loft(bm, peytral, mat_idx=1, vg_layer=deform)
    # Trim border on breastplate
    add_lofted_tube(
        bm,
        [ellipse_ring_yz(0, -0.52, 1.07, 0.282, 0.322, 14), ellipse_ring_yz(0, -0.47, 1.07, 0.280, 0.320, 14)],
        mat_idx=2,
        vg_layer=deform,
        group_weights=sp,
    )

    # 6d. Draped Heraldic Caparison Cloth + Rear Steel Crupper Plate (cleanly wrapped outside barrel)
    caparison = [
        (ellipse_ring_yz(0, -0.48, 0.94, 0.280, 0.31, 14), sp),
        (ellipse_ring_yz(0, -0.15, 0.91, 0.275, 0.33, 14), sp),
        (ellipse_ring_yz(0, 0.32, 0.93, 0.295, 0.34, 14), sp),
        (ellipse_ring_yz(0, 0.72, 0.96, 0.285, 0.32, 14), sp),
        (ellipse_ring_yz(0, 0.94, 1.00, 0.140, 0.20, 14), sp),
    ]
    add_weighted_loft(bm, caparison, mat_idx=3, vg_layer=deform)

    # Steel crupper armor plate over hindquarters (offset cleanly outside caparison)
    crupper = [
        (ellipse_ring_yz(0, 0.42, 1.08, 0.286, 0.305, 12), sp),
        (ellipse_ring_yz(0, 0.76, 1.08, 0.260, 0.280, 12), sp),
    ]
    add_weighted_loft(bm, crupper, mat_idx=1, vg_layer=deform)

    # 6e. Stitched Leather Saddle & High Cantle/Pommel + Steel Stirrups
    saddle_seat = [
        (ellipse_ring_yz(0, -0.24, 1.30, 0.16, 0.08, 10), sp),
        (ellipse_ring_yz(0, 0.02, 1.25, 0.22, 0.07, 10), sp),
        (ellipse_ring_yz(0, 0.26, 1.32, 0.18, 0.10, 10), sp),
    ]
    add_weighted_loft(bm, saddle_seat, mat_idx=4, vg_layer=deform)
    for sx in (-0.27, 0.27):
        strap = [
            ellipse_ring_xy(sx, 0.02, 1.22, 0.022, 0.032, 6),
            ellipse_ring_xy(sx, 0.02, 0.78, 0.018, 0.026, 6),
        ]
        add_lofted_tube(bm, strap, mat_idx=4, vg_layer=deform, group_weights=sp)
        stirrup = [
            ellipse_ring_xy(sx, 0.02, 0.78, 0.036, 0.052, 8),
            ellipse_ring_xy(sx, 0.02, 0.70, 0.044, 0.062, 8),
        ]
        add_lofted_tube(bm, stirrup, mat_idx=2, vg_layer=deform, group_weights=sp)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    apply_box_uvs(bm, uv_scale=1.6)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True

    obj.parent = arm_obj

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    edge_mod = obj.modifiers.new(name="SharpBarding", type="EDGE_SPLIT")
    edge_mod.use_edge_angle = True
    edge_mod.split_angle = math.radians(38.0)
    bpy.ops.object.modifier_apply(modifier=edge_mod.name)

    arm_mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj

    return obj


def set_horse_pose(arm_obj: bpy.types.Object, rots: dict[str, tuple[float, float, float]], spine_loc: tuple[float, float, float] = (0, 0, 0)):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        rx, ry, rz = rots.get(pb.name, (0.0, 0.0, 0.0))
        pb.rotation_quaternion = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_quaternion()
        pb.location = Vector(spine_loc) if pb.name == "Spine" else Vector((0.0, 0.0, 0.0))


def build_horse_animations(arm_obj: bpy.types.Object) -> list[bpy.types.Action]:
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()

    def make_act(name: str, frames: list[tuple[int, dict[str, tuple[float, float, float]], tuple[float, float, float]]]):
        act = bpy.data.actions.new(name=name)
        act.use_fake_user = True
        arm_obj.animation_data.action = act
        for f, rots, loc in frames:
            set_horse_pose(arm_obj, rots, loc)
            for pb in arm_obj.pose.bones:
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f)
                if pb.name == "Spine":
                    pb.keyframe_insert(data_path="location", frame=f)
        if hasattr(act, "layers"):
            for lyr in act.layers:
                for st in lyr.strips:
                    for cb in st.channelbags:
                        for fc in cb.fcurves:
                            for kp in fc.keyframe_points:
                                kp.interpolation = "BEZIER"
                                kp.handle_left_type = "AUTO_CLAMPED"
                                kp.handle_right_type = "AUTO_CLAMPED"
        return act

    # Note: In bone local space for our bones pointing along -Z (legs) / -Y (spine), +X rotation swings leg forward/up!
    idle = make_act("Idle", [
        (0, {"Neck": (0, 0, 0), "Head": (0, 0, 0), "Tail": (0, 0, 0)}, (0, 0, 0)),
        (24, {"Neck": (4, 0, 0), "Head": (-5, 0, 4), "Tail": (4, 0, 6)}, (0, 0, -0.015)),
        (48, {"Neck": (0, 0, 0), "Head": (0, 0, 0), "Tail": (0, 0, 0)}, (0, 0, 0)),
    ])

    # 4-beat gallop cycle (16f)
    run = make_act("Run", [
        (0, {
            "Spine": (6, 0, 0), "Neck": (-8, 0, 0), "Head": (10, 0, 0), "Tail": (-18, 0, 0),
            "FrontLeftUpper": (-36, 0, 0), "FrontLeftLower": (48, 0, 0),
            "FrontRightUpper": (-18, 0, 0), "FrontRightLower": (28, 0, 0),
            "BackLeftUpper": (34, 0, 0), "BackLeftLower": (-32, 0, 0),
            "BackRightUpper": (20, 0, 0), "BackRightLower": (-22, 0, 0),
        }, (0, 0, 0.04)),
        (4, {
            "Spine": (-7, 0, 0), "Neck": (4, 0, 0), "Head": (-4, 0, 0), "Tail": (-22, 0, 0),
            "FrontLeftUpper": (32, 0, 0), "FrontLeftLower": (12, 0, 0),
            "FrontRightUpper": (16, 0, 0), "FrontRightLower": (22, 0, 0),
            "BackLeftUpper": (-34, 0, 0), "BackLeftLower": (24, 0, 0),
            "BackRightUpper": (-22, 0, 0), "BackRightLower": (16, 0, 0),
        }, (0, 0, 0.09)),
        (8, {
            "Spine": (-4, 0, 0), "Neck": (-2, 0, 0), "Head": (6, 0, 0), "Tail": (-14, 0, 0),
            "FrontLeftUpper": (18, 0, 0), "FrontLeftLower": (44, 0, 0),
            "FrontRightUpper": (-28, 0, 0), "FrontRightLower": (52, 0, 0),
            "BackLeftUpper": (22, 0, 0), "BackLeftLower": (-40, 0, 0),
            "BackRightUpper": (38, 0, 0), "BackRightLower": (-28, 0, 0),
        }, (0, 0, -0.02)),
        (12, {
            "Spine": (5, 0, 0), "Neck": (-6, 0, 0), "Head": (8, 0, 0), "Tail": (-20, 0, 0),
            "FrontLeftUpper": (-24, 0, 0), "FrontLeftLower": (56, 0, 0),
            "FrontRightUpper": (26, 0, 0), "FrontRightLower": (16, 0, 0),
            "BackLeftUpper": (-18, 0, 0), "BackLeftLower": (18, 0, 0),
            "BackRightUpper": (-32, 0, 0), "BackRightLower": (22, 0, 0),
        }, (0, 0, 0.06)),
        (16, {
            "Spine": (6, 0, 0), "Neck": (-8, 0, 0), "Head": (10, 0, 0), "Tail": (-18, 0, 0),
            "FrontLeftUpper": (-36, 0, 0), "FrontLeftLower": (48, 0, 0),
            "FrontRightUpper": (-18, 0, 0), "FrontRightLower": (28, 0, 0),
            "BackLeftUpper": (34, 0, 0), "BackLeftLower": (-32, 0, 0),
            "BackRightUpper": (20, 0, 0), "BackRightLower": (-22, 0, 0),
        }, (0, 0, 0.04)),
    ])

    attack = make_act("Attack", [
        (0, {"Spine": (0, 0, 0), "Neck": (0, 0, 0)}, (0, 0, 0)),
        (4, {"Spine": (10, 0, 0), "Neck": (-10, 0, 0), "FrontLeftUpper": (24, 0, 0), "FrontRightUpper": (24, 0, 0)}, (0, 0.08, 0.06)),
        (8, {"Spine": (-8, 0, 0), "Neck": (12, 0, 0), "Head": (-14, 0, 0), "FrontLeftUpper": (-28, 0, 0), "FrontRightUpper": (-22, 0, 0)}, (0, -0.14, 0.02)),
        (12, {"Spine": (0, 0, 0), "Neck": (0, 0, 0)}, (0, 0, 0)),
    ])

    # Rear up on hind legs then slam forward
    skill = make_act("Skill", [
        (0, {"Spine": (0, 0, 0)}, (0, 0, 0)),
        (7, {
            "Spine": (28, 0, 0), "Neck": (-18, 0, 0), "Head": (-12, 0, 0),
            "FrontLeftUpper": (48, 0, 0), "FrontLeftLower": (52, 0, 0),
            "FrontRightUpper": (42, 0, 0), "FrontRightLower": (58, 0, 0),
            "BackLeftUpper": (-24, 0, 0), "BackRightUpper": (-24, 0, 0),
        }, (0, 0.08, 0.24)),
        (15, {
            "Spine": (-12, 0, 0), "Neck": (14, 0, 0), "Head": (-12, 0, 0),
            "FrontLeftUpper": (-30, 0, 0), "FrontRightUpper": (-26, 0, 0),
        }, (0, -0.16, 0.02)),
        (23, {"Spine": (0, 0, 0)}, (0, 0, 0)),
    ])

    death = make_act("Death", [
        (0, {"Spine": (0, 0, 0)}, (0, 0, 0)),
        (5, {"Spine": (12, 22, 0), "Neck": (-14, 15, 0)}, (0, 0, -0.18)),
        (12, {"Spine": (6, 86, 0), "Neck": (8, 25, 0), "FrontLeftUpper": (15, 0, 25), "BackLeftUpper": (15, 0, 25)}, (0, 0, -0.82)),
    ])

    return [idle, run, attack, skill, death]


def bind_nla(arm_obj: bpy.types.Object, actions: list[bpy.types.Action]):
    ad = arm_obj.animation_data
    ad.action = None
    for tr in list(ad.nla_tracks):
        ad.nla_tracks.remove(tr)
    for act in actions:
        tr = ad.nla_tracks.new()
        tr.name = act.name
        st = tr.strips.new(act.name, int(round(act.frame_range[0])), act)
        st.name = act.name
        if hasattr(act, "slots") and len(act.slots) > 0:
            slot = next((s for s in act.slots if getattr(s, "target_id_type", "") == "OBJECT"), act.slots[0])
            st.action_slot = slot


def build_variant(filename: str, **kwargs):
    reset_scene()
    arm_obj, b_idx = build_warhorse_armature()
    mesh_obj = build_warhorse_mesh(arm_obj, b_idx, **kwargs)
    actions = build_horse_animations(arm_obj)
    bind_nla(arm_obj, actions)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    out_path = os.path.join(OUT_DIR, filename)
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_image_format="WEBP",
        export_image_webp_fallback=False,
        export_image_quality=85,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_optimize_animation_size=True,
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes)")


def main():
    build_variant(
        "mount_warhorse_royal.glb",
        coat_rgb=(0.82, 0.84, 0.87),
        dapple_rgb=(0.64, 0.68, 0.74),
        cloth_rgb=(0.14, 0.34, 0.56),
        armor_rgb=(0.76, 0.80, 0.86),
        trim_rgb=(0.84, 0.64, 0.24),
        mane_rgb=(0.88, 0.90, 0.94),
        is_abyss=False,
    )
    build_variant(
        "mount_warhorse_cavalry.glb",
        coat_rgb=(0.36, 0.21, 0.13),
        dapple_rgb=(0.24, 0.14, 0.08),
        cloth_rgb=(0.16, 0.30, 0.48),
        armor_rgb=(0.66, 0.71, 0.78),
        trim_rgb=(0.72, 0.56, 0.24),
        mane_rgb=(0.14, 0.10, 0.08),
        is_abyss=False,
    )
    build_variant(
        "mount_warhorse_abyss.glb",
        coat_rgb=(0.12, 0.11, 0.13),
        dapple_rgb=(0.06, 0.06, 0.08),
        cloth_rgb=(0.42, 0.09, 0.12),
        armor_rgb=(0.28, 0.30, 0.34),
        trim_rgb=(0.58, 0.18, 0.18),
        mane_rgb=(0.08, 0.07, 0.08),
        is_abyss=True,
    )


if __name__ == "__main__":
    main()
