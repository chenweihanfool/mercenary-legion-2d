"""Headless Blender 4.5 script to generate forged-metal PBR weapon .glb assets.

Upgrades over basic flat shading:
  - Box-projected UVs + procedural 256x256 brushed-metal Normal & Roughness maps (WebP)
  - Sharp-edge bevel normals via EDGE_SPLIT (38 deg) for crisp blade/rim/crystal glints
  - Calibrated forged-metal PBR metallic/roughness values

Outputs:
  - public/assets/models/weapons/valkyrie_spear.glb
  - public/assets/models/weapons/valkyrie_shield.glb

Usage:
  D:\Blender\blender.exe --background --python scripts/build_weapons.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector


OUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "public", "assets", "models", "weapons")
)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_brushed_metal_maps(size: int = 256) -> tuple[bpy.types.Image, bpy.types.Image]:
    """Generate tileable 256x256 brushed-steel + micro-hammered Normal & Roughness images."""
    heights = [[0.0] * size for _ in range(size)]
    rough_vals = [[0.20] * size for _ in range(size)]

    # Deterministic per-row brushed streaks + multi-frequency hammered ripples + battle nicks
    for y in range(size):
        row_seed = ((y * 1664525 + 1013904223) & 0xFFFF) / 65535.0
        streak_amp = (row_seed - 0.5) * 0.42
        ay = (2.0 * math.pi * y) / size
        for x in range(size):
            ax = (2.0 * math.pi * x) / size
            nick = 1.0 if ((x * 41 + y * 97) % 347 == 0) else 0.0
            fine = math.sin(ax * 6.0 + row_seed * 6.28) * 0.14 + math.sin(ax * 19.0 + ay * 2.0) * 0.08
            hammer = math.sin(ax * 4.0) * math.cos(ay * 4.0) * 0.18 + math.sin(ax * 9.0 - ay * 7.0) * 0.09
            h = streak_amp + fine + hammer - nick * 0.45
            heights[y][x] = h
            # High-contrast forged steel roughness (~0.13 raw scratch .. ~0.34 oil-quenched recess)
            r = 0.22 + (row_seed - 0.5) * 0.09 - hammer * 0.12 - nick * 0.08
            rough_vals[y][x] = max(0.12, min(0.36, r))

    norm_pixels = [0.0] * (size * size * 4)
    rough_pixels = [0.0] * (size * size * 4)
    strength = 1.65

    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            dx = (heights[y][xp] - heights[y][xm]) * strength
            dy = (heights[yp][x] - heights[ym][x]) * strength
            nx, ny, nz = -dx, -dy, 1.0
            inv_len = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            nx *= inv_len
            ny *= inv_len
            nz *= inv_len

            idx = (y * size + x) * 4
            norm_pixels[idx] = nx * 0.5 + 0.5
            norm_pixels[idx + 1] = ny * 0.5 + 0.5
            norm_pixels[idx + 2] = nz * 0.5 + 0.5
            norm_pixels[idx + 3] = 1.0

            rv = rough_vals[y][x]
            rough_pixels[idx] = rv
            rough_pixels[idx + 1] = rv
            rough_pixels[idx + 2] = rv
            rough_pixels[idx + 3] = 1.0

    norm_img = bpy.data.images.new("BrushedMetalNormal", width=size, height=size, alpha=False)
    norm_img.colorspace_settings.name = "Non-Color"
    norm_img.pixels.foreach_set(norm_pixels)
    norm_img.pack()

    rough_img = bpy.data.images.new("BrushedMetalRoughness", width=size, height=size, alpha=False)
    rough_img.colorspace_settings.name = "Non-Color"
    rough_img.pixels.foreach_set(rough_pixels)
    rough_img.pack()

    return norm_img, rough_img


def make_pbr_mat(
    name: str,
    color: tuple[float, float, float, float],
    metallic: float,
    roughness: float,
    norm_img: bpy.types.Image | None = None,
    rough_img: bpy.types.Image | None = None,
    normal_strength: float = 0.32,
    emission_color: tuple[float, float, float, float] | None = None,
    emission_strength: float = 0.0,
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

    if emission_color is not None and emission_strength > 0.0:
        em_in = bsdf.inputs.get("Emission Color")
        str_in = bsdf.inputs.get("Emission Strength")
        if em_in:
            em_in.default_value = emission_color
        if str_in:
            str_in.default_value = emission_strength

    return mat


def apply_box_uvs(bm: bmesh.types.BMesh, uv_scale: float = 3.2):
    """Assign clean box-projected UVs to every face loop."""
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


def finalize_and_export(obj: bpy.types.Object, mesh: bpy.types.Mesh, bm: bmesh.types.BMesh, out_path: str):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    apply_box_uvs(bm, uv_scale=3.4)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    # Split sharp edges (> 38 deg) so spear edges, gold bezels, and ruby facets catch crisp highlights
    edge_mod = obj.modifiers.new(name="SharpMetalEdges", type="EDGE_SPLIT")
    edge_mod.use_edge_angle = True
    edge_mod.split_angle = math.radians(38.0)
    bpy.ops.object.modifier_apply(modifier=edge_mod.name)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_image_format="WEBP",
        export_image_webp_fallback=False,
        export_image_quality=85,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes, {len(mesh.polygons)} polys)")


def add_lofted_rings(
    bm: bmesh.types.BMesh,
    rings: list[list[Vector]],
    mat_idx: int,
    cap_start: bool = True,
    cap_end: bool = True,
):
    vert_rings = []
    for ring in rings:
        v_ring = [bm.verts.new(p) for p in ring]
        vert_rings.append(v_ring)

    n = len(vert_rings[0])
    for r_i in range(len(vert_rings) - 1):
        r0 = vert_rings[r_i]
        r1 = vert_rings[r_i + 1]
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.material_index = mat_idx

    if cap_start and len(vert_rings[0]) >= 3:
        f = bm.faces.new(list(reversed(vert_rings[0])))
        f.material_index = mat_idx
    if cap_end and len(vert_rings[-1]) >= 3:
        f = bm.faces.new(vert_rings[-1])
        f.material_index = mat_idx


def circle_ring(y: float, rx: float, rz: float, segs: int = 12, cx: float = 0.0, cz: float = 0.0) -> list[Vector]:
    pts = []
    for i in range(segs):
        a = (2.0 * math.pi * i) / segs
        pts.append(Vector((cx + math.cos(a) * rx, y, cz + math.sin(a) * rz)))
    return pts


def diamond_ring(y: float, half_w: float, half_t: float) -> list[Vector]:
    return [
        Vector((half_w, y, 0.0)),
        Vector((0.0, y, half_t)),
        Vector((-half_w, y, 0.0)),
        Vector((0.0, y, -half_t)),
    ]


def build_valkyrie_spear(out_path: str):
    """Build Leina's forged-steel & burnished-gold winged spear with crimson tassel."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("ValkyrieSpearMesh")
    obj = bpy.data.objects.new("ValkyrieSpear", mesh)
    bpy.context.collection.objects.link(obj)

    mat_silver = make_pbr_mat(
        "SpearSilver",
        (0.84, 0.88, 0.95, 1.0),
        metallic=0.96,
        roughness=0.18,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.35,
    )
    mat_shaft = make_pbr_mat(
        "SpearShaft",
        (0.58, 0.63, 0.70, 1.0),
        metallic=0.92,
        roughness=0.25,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    mat_gold = make_pbr_mat(
        "SpearGold",
        (0.88, 0.62, 0.18, 1.0),
        metallic=0.96,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_tassel = make_pbr_mat(
        "SpearTassel",
        (0.72, 0.08, 0.14, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_silver, mat_shaft, mat_gold, mat_tassel):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Forged gunmetal-silver shaft (-0.80m .. +0.72m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.80, 0.015, 0.015, 12),
            circle_ring(-0.10, 0.017, 0.017, 12),
            circle_ring(0.10, 0.018, 0.018, 12),
            circle_ring(0.72, 0.017, 0.017, 12),
        ],
        mat_idx=1,
    )

    # 2. Gold butt pommel (-0.89m .. -0.75m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.89, 0.004, 0.004, 12),
            circle_ring(-0.84, 0.024, 0.024, 12),
            circle_ring(-0.80, 0.020, 0.020, 12),
            circle_ring(-0.77, 0.023, 0.023, 12),
            circle_ring(-0.75, 0.017, 0.017, 12),
        ],
        mat_idx=2,
    )

    # 3. Ornate gold collar & guard (+0.68m .. +0.88m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.68, 0.017, 0.017, 14),
            circle_ring(0.71, 0.029, 0.029, 14),
            circle_ring(0.73, 0.022, 0.022, 14),
            circle_ring(0.78, 0.025, 0.025, 14),
            circle_ring(0.83, 0.036, 0.026, 14),
            circle_ring(0.86, 0.044, 0.028, 14),
            circle_ring(0.88, 0.026, 0.018, 14),
        ],
        mat_idx=2,
    )

    # 4. Broad faceted cold-steel spearhead (+0.86m .. +1.22m)
    add_lofted_rings(
        bm,
        [
            diamond_ring(0.86, 0.034, 0.014),
            diamond_ring(0.92, 0.056, 0.018),
            diamond_ring(1.01, 0.048, 0.015),
            diamond_ring(1.12, 0.027, 0.010),
            diamond_ring(1.22, 0.003, 0.003),
        ],
        mat_idx=0,
    )

    # 5. Raised burnished gold central spine along spearhead
    add_lofted_rings(
        bm,
        [
            diamond_ring(0.86, 0.020, 0.020),
            diamond_ring(0.95, 0.018, 0.019),
            diamond_ring(1.05, 0.012, 0.013),
            diamond_ring(1.15, 0.003, 0.004),
        ],
        mat_idx=2,
    )

    # 6. Symmetrical winged side-flanges (+X and -X)
    for side in (1.0, -1.0):
        wing_rings = [
            [
                Vector((side * 0.024, 0.85, 0.007)),
                Vector((side * 0.024, 0.85, -0.007)),
                Vector((side * 0.024, 0.89, -0.007)),
                Vector((side * 0.024, 0.89, 0.007)),
            ],
            [
                Vector((side * 0.068, 0.88, 0.008)),
                Vector((side * 0.068, 0.88, -0.008)),
                Vector((side * 0.058, 0.93, -0.008)),
                Vector((side * 0.058, 0.93, 0.008)),
            ],
            [
                Vector((side * 0.095, 0.93, 0.005)),
                Vector((side * 0.095, 0.93, -0.005)),
                Vector((side * 0.072, 0.97, -0.005)),
                Vector((side * 0.072, 0.97, 0.005)),
            ],
            [
                Vector((side * 0.068, 0.985, 0.002)),
                Vector((side * 0.068, 0.985, -0.002)),
                Vector((side * 0.060, 0.995, -0.002)),
                Vector((side * 0.060, 0.995, 0.002)),
            ],
        ]
        add_lofted_rings(bm, wing_rings, mat_idx=0)

    # 7. Crimson silk tassel hanging from collar ring
    for strand_dx, strand_dz, length in [
        (0.0, -0.032, 0.24),
        (-0.016, -0.028, 0.21),
        (0.016, -0.028, 0.21),
    ]:
        t_rings = []
        steps = 5
        for s in range(steps):
            t = s / (steps - 1)
            yy = 0.695 - t * length
            zz = strand_dz - t * 0.06 - 0.015 * math.sin(t * math.pi)
            xx = strand_dx * (1.0 + t * 0.9)
            rad = 0.009 + 0.014 * math.sin(t * math.pi * 0.85)
            t_rings.append(circle_ring(yy, rad, rad, 8, cx=xx, cz=zz))
        add_lofted_rings(bm, t_rings, mat_idx=3)

    finalize_and_export(obj, mesh, bm, out_path)


def shield_curve_z(x: float, radius: float = 0.62) -> float:
    clamped = min(abs(x), radius * 0.85)
    return (math.sqrt(radius * radius - clamped * clamped) - radius) * 0.65


def build_curved_plate(
    bm: bmesh.types.BMesh,
    contour_fn,
    y_min: float,
    y_max: float,
    ny: int,
    nx: int,
    z_front: float,
    z_back: float,
    mat_front: int,
    mat_back: int,
    mat_rim: int,
):
    front_grid = []
    back_grid = []
    for iy in range(ny):
        ty = iy / (ny - 1)
        y = y_min + ty * (y_max - y_min)
        half_w = max(0.004, contour_fn(ty))
        f_row = []
        b_row = []
        for ix in range(nx):
            tx = -1.0 + 2.0 * (ix / (nx - 1))
            x = tx * half_w
            cz = shield_curve_z(x)
            f_row.append(bm.verts.new((x, y, cz + z_front)))
            b_row.append(bm.verts.new((x, y, cz + z_back)))
        front_grid.append(f_row)
        back_grid.append(b_row)

    for iy in range(ny - 1):
        for ix in range(nx - 1):
            ff = bm.faces.new(
                (front_grid[iy][ix], front_grid[iy][ix + 1], front_grid[iy + 1][ix + 1], front_grid[iy + 1][ix])
            )
            ff.material_index = mat_front
            fb = bm.faces.new(
                (back_grid[iy][ix], back_grid[iy + 1][ix], back_grid[iy + 1][ix + 1], back_grid[iy][ix + 1])
            )
            fb.material_index = mat_back

    for ix in range(nx - 1):
        f_bot = bm.faces.new((back_grid[0][ix], back_grid[0][ix + 1], front_grid[0][ix + 1], front_grid[0][ix]))
        f_bot.material_index = mat_rim
        f_top = bm.faces.new(
            (front_grid[-1][ix], front_grid[-1][ix + 1], back_grid[-1][ix + 1], back_grid[-1][ix])
        )
        f_top.material_index = mat_rim
    for iy in range(ny - 1):
        f_left = bm.faces.new((back_grid[iy][0], front_grid[iy][0], front_grid[iy + 1][0], back_grid[iy + 1][0]))
        f_left.material_index = mat_rim
        f_right = bm.faces.new(
            (front_grid[iy][-1], back_grid[iy][-1], back_grid[iy + 1][-1], front_grid[iy + 1][-1])
        )
        f_right.material_index = mat_rim


def shield_half_width(ty: float) -> float:
    if ty < 0.55:
        u = ty / 0.55
        return 0.27 * (u ** 0.72)
    elif ty < 0.84:
        u = (ty - 0.55) / 0.29
        return 0.27 + 0.015 * math.sin(u * math.pi)
    else:
        u = (ty - 0.84) / 0.16
        return 0.27 * math.sqrt(max(0.01, 1.0 - 0.82 * u * u))


def add_curved_rib(
    bm: bmesh.types.BMesh,
    pts: list[tuple[float, float, float]],
    half_w: float,
    thickness: float,
    mat_idx: int,
):
    rings = []
    for i, (px, py, z_off) in enumerate(pts):
        if i < len(pts) - 1:
            dx = pts[i + 1][0] - px
            dy = pts[i + 1][1] - py
        else:
            dx = px - pts[i - 1][0]
            dy = py - pts[i - 1][1]
        length = math.hypot(dx, dy) or 1.0
        nx_dir = -dy / length
        ny_dir = dx / length
        cz = shield_curve_z(px)
        p0 = Vector((px + nx_dir * half_w, py + ny_dir * half_w, cz + z_off))
        p1 = Vector((px - nx_dir * half_w, py - ny_dir * half_w, cz + z_off))
        p2 = Vector((px - nx_dir * half_w * 0.75, py - ny_dir * half_w * 0.75, cz + z_off + thickness))
        p3 = Vector((px + nx_dir * half_w * 0.75, py + ny_dir * half_w * 0.75, cz + z_off + thickness))
        rings.append([p0, p1, p2, p3])
    add_lofted_rings(bm, rings, mat_idx=mat_idx)


def add_diamond_gem(
    bm: bmesh.types.BMesh,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    rz: float,
    mat_bezel: int,
    mat_gem: int,
):
    cz = shield_curve_z(cx) + 0.054
    b_rings = [
        [
            Vector((cx, cy - ry * 1.32, cz - 0.012)),
            Vector((cx + rx * 1.32, cy, cz - 0.012)),
            Vector((cx, cy + ry * 1.32, cz - 0.012)),
            Vector((cx - rx * 1.32, cy, cz - 0.012)),
        ],
        [
            Vector((cx, cy - ry * 1.15, cz + rz * 0.45)),
            Vector((cx + rx * 1.15, cy, cz + rz * 0.45)),
            Vector((cx, cy + ry * 1.15, cz + rz * 0.45)),
            Vector((cx - rx * 1.15, cy, cz + rz * 0.45)),
        ],
    ]
    add_lofted_rings(bm, b_rings, mat_idx=mat_bezel)

    g_base = [
        bm.verts.new((cx, cy - ry, cz + rz * 0.35)),
        bm.verts.new((cx + rx, cy, cz + rz * 0.35)),
        bm.verts.new((cx, cy + ry, cz + rz * 0.35)),
        bm.verts.new((cx - rx, cy, cz + rz * 0.35)),
    ]
    g_mid = [
        bm.verts.new((cx, cy - ry * 0.55, cz + rz * 1.05)),
        bm.verts.new((cx + rx * 0.55, cy, cz + rz * 1.05)),
        bm.verts.new((cx, cy + ry * 0.55, cz + rz * 1.05)),
        bm.verts.new((cx - rx * 0.55, cy, cz + rz * 1.05)),
    ]
    g_tip = bm.verts.new((cx, cy, cz + rz * 1.40))
    for i in range(4):
        j = (i + 1) % 4
        f1 = bm.faces.new((g_base[i], g_base[j], g_mid[j], g_mid[i]))
        f1.material_index = mat_gem
        f2 = bm.faces.new((g_mid[i], g_mid[j], g_tip))
        f2.material_index = mat_gem


def build_valkyrie_shield(out_path: str):
    """Build Leina's anodized rose-steel, burnished gold, and faceted ruby kite shield."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("ValkyrieShieldMesh")
    obj = bpy.data.objects.new("ValkyrieShield", mesh)
    bpy.context.collection.objects.link(obj)

    mat_rose = make_pbr_mat(
        "ShieldRoseEnamel",
        (0.76, 0.24, 0.38, 1.0),
        metallic=0.82,
        roughness=0.25,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.28,
    )
    mat_gold = make_pbr_mat(
        "ShieldGold",
        (0.88, 0.62, 0.18, 1.0),
        metallic=0.96,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_ruby = make_pbr_mat(
        "ShieldRubyGem",
        (0.92, 0.06, 0.28, 1.0),
        metallic=0.05,
        roughness=0.06,
        emission_color=(1.0, 0.10, 0.35, 1.0),
        emission_strength=0.75,
    )
    mat_back = make_pbr_mat(
        "ShieldBackSteel",
        (0.22, 0.20, 0.23, 1.0),
        metallic=0.85,
        roughness=0.42,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    for m in (mat_rose, mat_gold, mat_ruby, mat_back):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Anodized rose-crimson metallic plate
    build_curved_plate(
        bm,
        shield_half_width,
        y_min=-0.37,
        y_max=0.37,
        ny=15,
        nx=11,
        z_front=0.044,
        z_back=0.022,
        mat_front=0,
        mat_back=3,
        mat_rim=1,
    )

    # 2. Thick beveled burnished gold outer rim
    left_pts = []
    right_pts = []
    for iy in range(17):
        ty = iy / 16.0
        y = -0.385 + ty * 0.775
        hw = shield_half_width(ty)
        right_pts.append((hw, y, 0.030))
        left_pts.append((-hw, y, 0.030))
    add_curved_rib(bm, right_pts, half_w=0.020, thickness=0.024, mat_idx=1)
    add_curved_rib(bm, left_pts, half_w=0.020, thickness=0.024, mat_idx=1)

    top_pts = []
    for ix in range(9):
        tx = -1.0 + 2.0 * (ix / 8.0)
        x = tx * 0.12
        y = 0.385 - 0.02 * (tx * tx)
        top_pts.append((x, y, 0.032))
    add_curved_rib(bm, top_pts, half_w=0.022, thickness=0.026, mat_idx=1)

    # 3. Symmetrical raised gold filigree ribs
    add_curved_rib(bm, [(0.0, -0.35, 0.042), (0.0, 0.37, 0.042)], half_w=0.011, thickness=0.014, mat_idx=1)
    for side in (1.0, -1.0):
        add_curved_rib(
            bm,
            [
                (side * 0.02, 0.06, 0.042),
                (side * 0.10, 0.16, 0.042),
                (side * 0.19, 0.25, 0.042),
                (side * 0.23, 0.31, 0.042),
            ],
            half_w=0.010,
            thickness=0.012,
            mat_idx=1,
        )
        add_curved_rib(
            bm,
            [
                (side * 0.02, -0.04, 0.042),
                (side * 0.12, -0.09, 0.042),
                (side * 0.18, -0.17, 0.042),
                (side * 0.12, -0.26, 0.042),
            ],
            half_w=0.009,
            thickness=0.011,
            mat_idx=1,
        )

    # 4. Faceted glowing ruby diamond gems
    add_diamond_gem(bm, 0.0, 0.03, rx=0.052, ry=0.088, rz=0.024, mat_bezel=1, mat_gem=2)
    add_diamond_gem(bm, 0.0, -0.27, rx=0.024, ry=0.042, rz=0.014, mat_bezel=1, mat_gem=2)

    # 5. Forged iron forearm straps behind shield
    for sy in (-0.10, 0.12):
        strap_rings = []
        for s in range(9):
            a = -math.pi * 0.15 + (math.pi * 1.30) * (s / 8.0)
            sx = math.cos(a) * 0.055
            sz = 0.022 - math.sin(a) * 0.055
            strap_rings.append(
                [
                    Vector((sx, sy - 0.022, sz)),
                    Vector((sx, sy + 0.022, sz)),
                    Vector((sx * 0.85, sy + 0.022, sz - 0.010)),
                    Vector((sx * 0.85, sy - 0.022, sz - 0.010)),
                ]
            )
        add_lofted_rings(bm, strap_rings, mat_idx=3)

    finalize_and_export(obj, mesh, bm, out_path)


def build_samurai_katana(out_path: str):
    """Build Chizuru's forged-steel & burnished-gold katana with crimson-wrapped tsuka."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("SamuraiKatanaMesh")
    obj = bpy.data.objects.new("SamuraiKatana", mesh)
    bpy.context.collection.objects.link(obj)

    mat_blade = make_pbr_mat(
        "KatanaBladeSteel",
        (0.86, 0.90, 0.96, 1.0),
        metallic=0.96,
        roughness=0.16,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.35,
    )
    mat_gold = make_pbr_mat(
        "KatanaGold",
        (0.88, 0.62, 0.18, 1.0),
        metallic=0.96,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_iron = make_pbr_mat(
        "KatanaDarkIron",
        (0.18, 0.16, 0.19, 1.0),
        metallic=0.88,
        roughness=0.28,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    mat_wrap = make_pbr_mat(
        "KatanaTsukaWrap",
        (0.24, 0.04, 0.06, 1.0),
        metallic=0.0,
        roughness=0.74,
    )
    for m in (mat_blade, mat_gold, mat_iron, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Burnished gold kashira (pommel cap: -0.228m .. -0.195m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.228, 0.008, 0.011, 12),
            circle_ring(-0.218, 0.016, 0.022, 12),
            circle_ring(-0.195, 0.015, 0.021, 12),
        ],
        mat_idx=1,
    )

    # 2. Tsuka (oval wrapped hilt: -0.195m .. +0.070m, grip centered near y=0)
    tsuka_rings = []
    n_tsuka = 14
    for i in range(n_tsuka):
        t = i / (n_tsuka - 1)
        yy = -0.195 + t * 0.265
        # Subtle tsuka-ito diamond wrap ripple
        ripple = 1.0 + 0.08 * math.sin(t * math.pi * 12.0)
        tsuka_rings.append(circle_ring(yy, 0.0135 * ripple, 0.0195 * ripple, 12))
    add_lofted_rings(bm, tsuka_rings, mat_idx=3)

    # 3. Gold fuchi collar (+0.068m .. +0.092m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.068, 0.015, 0.021, 12),
            circle_ring(0.080, 0.017, 0.024, 12),
            circle_ring(0.092, 0.016, 0.022, 12),
        ],
        mat_idx=1,
    )

    # 4. Sakura-inspired tsuba (handguard at +0.092m .. +0.106m): dark iron core + gold outer rim
    add_lofted_rings(
        bm,
        [
            circle_ring(0.092, 0.044, 0.044, 20),
            circle_ring(0.099, 0.046, 0.046, 20),
            circle_ring(0.106, 0.044, 0.044, 20),
        ],
        mat_idx=2,
    )
    tsuba_rim_rings = []
    for y_rim, r_out in [(0.091, 0.048), (0.095, 0.053), (0.103, 0.053), (0.107, 0.048)]:
        ring = []
        for s in range(20):
            a = (2.0 * math.pi * s) / 20
            lobe = 1.0 + 0.065 * math.cos(5.0 * a)
            ring.append(Vector((math.cos(a) * r_out * lobe, y_rim, math.sin(a) * r_out * lobe)))
        tsuba_rim_rings.append(ring)
    add_lofted_rings(bm, tsuba_rim_rings, mat_idx=1)

    # 5. Gold habaki blade collar (+0.106m .. +0.145m)
    def katana_section(y: float, half_t: float, half_w: float, cz: float) -> list[Vector]:
        # 5-point shinogi-zukuri cross-section: sharp edge (+Z) to flat spine (-Z)
        return [
            Vector((0.0, y, cz + half_w)),
            Vector((half_t, y, cz - half_w * 0.15)),
            Vector((half_t * 0.70, y, cz - half_w)),
            Vector((-half_t * 0.70, y, cz - half_w)),
            Vector((-half_t, y, cz - half_w * 0.15)),
        ]

    add_lofted_rings(
        bm,
        [
            katana_section(0.106, 0.0085, 0.020, 0.0),
            katana_section(0.145, 0.0075, 0.0185, 0.0),
        ],
        mat_idx=1,
    )

    # 6. Forged cold-steel curved nagasa blade (+0.145m .. +1.045m)
    blade_rings = []
    n_blade = 18
    for i in range(n_blade):
        t = i / (n_blade - 1)
        yy = 0.145 + t * 0.900
        cz = -0.058 * (t ** 1.85)
        if t < 0.86:
            # Gradual distal taper toward yokote
            u = t / 0.86
            half_t = 0.0072 * (1.0 - 0.25 * u)
            half_w = 0.0215 * (1.0 - 0.18 * u)
        else:
            # Kissaki point sweep to sharp tip
            u = (t - 0.86) / 0.14
            half_t = 0.0054 * (1.0 - 0.82 * (u ** 1.3))
            half_w = 0.0176 * (1.0 - 0.88 * (u ** 1.25))
            # Sweep cutting edge upward toward spine for authentic kissaki curve
            cz -= 0.010 * (u ** 1.6)
        blade_rings.append(katana_section(yy, max(0.0014, half_t), max(0.0020, half_w), cz))
    add_lofted_rings(bm, blade_rings, mat_idx=0)

    finalize_and_export(obj, mesh, bm, out_path)


def build_samurai_saya(out_path: str):
    """Build Chizuru's crimson-lacquer & burnished-gold katana scabbard (saya)."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("SamuraiSayaMesh")
    obj = bpy.data.objects.new("SamuraiSaya", mesh)
    bpy.context.collection.objects.link(obj)

    mat_lacquer = make_pbr_mat(
        "SayaCrimsonLacquer",
        (0.46, 0.05, 0.08, 1.0),
        metallic=0.80,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.24,
    )
    mat_gold = make_pbr_mat(
        "SayaGold",
        (0.88, 0.62, 0.18, 1.0),
        metallic=0.96,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_cord = make_pbr_mat(
        "SayaSageoCord",
        (0.18, 0.03, 0.05, 1.0),
        metallic=0.0,
        roughness=0.74,
    )
    for m in (mat_lacquer, mat_gold, mat_cord):
        mesh.materials.append(m)

    bm = bmesh.new()

    def saya_cz(y: float) -> float:
        # Match blade curvature across y in [-0.62 .. +0.28]
        t = max(0.0, min(1.0, (0.28 - y) / 0.90))
        return -0.052 * (t ** 1.85)

    # 1. Burnished gold kojiri (bottom cap: -0.62m .. -0.55m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.620, 0.008, 0.014, 12, cz=saya_cz(-0.620)),
            circle_ring(-0.600, 0.012, 0.020, 12, cz=saya_cz(-0.600)),
            circle_ring(-0.550, 0.013, 0.021, 12, cz=saya_cz(-0.550)),
        ],
        mat_idx=1,
    )

    # 2. Main crimson lacquered saya body (-0.55m .. +0.23m)
    body_rings = []
    n_body = 14
    for i in range(n_body):
        t = i / (n_body - 1)
        yy = -0.550 + t * 0.780
        rx = 0.0125 + 0.002 * t
        rz = 0.0205 + 0.003 * t
        body_rings.append(circle_ring(yy, rx, rz, 12, cz=saya_cz(yy)))
    add_lofted_rings(bm, body_rings, mat_idx=0)

    # 3. Burnished gold koiguchi (mouth collar: +0.23m .. +0.28m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.230, 0.0155, 0.0245, 12, cz=saya_cz(0.230)),
            circle_ring(0.258, 0.0175, 0.0265, 12, cz=saya_cz(0.258)),
            circle_ring(0.280, 0.0165, 0.0255, 12, cz=saya_cz(0.280)),
        ],
        mat_idx=1,
    )

    # 4. Gold kurikata band & dark crimson sageo cord wrap (+0.07m .. +0.17m)
    cord_rings = []
    for i in range(8):
        t = i / 7.0
        yy = 0.070 + t * 0.100
        ripple = 1.0 + 0.06 * math.sin(t * math.pi * 6.0)
        cord_rings.append(circle_ring(yy, 0.0165 * ripple, 0.0255 * ripple, 12, cz=saya_cz(yy)))
    add_lofted_rings(bm, cord_rings, mat_idx=2)

    add_lofted_rings(
        bm,
        [
            circle_ring(0.055, 0.016, 0.025, 12, cz=saya_cz(0.055)),
            circle_ring(0.070, 0.017, 0.026, 12, cz=saya_cz(0.070)),
        ],
        mat_idx=1,
    )

    finalize_and_export(obj, mesh, bm, out_path)


def add_faceted_gem_at(
    bm: bmesh.types.BMesh,
    center: Vector,
    rx: float,
    ry: float,
    rz: float,
    mat_idx: int,
):
    """Build a symmetrical 6-vertex octahedron/diamond crystal at center."""
    verts = [
        bm.verts.new(center + Vector((rx, 0.0, 0.0))),
        bm.verts.new(center + Vector((0.0, 0.0, rz))),
        bm.verts.new(center + Vector((-rx, 0.0, 0.0))),
        bm.verts.new(center + Vector((0.0, 0.0, -rz))),
    ]
    top = bm.verts.new(center + Vector((0.0, ry, 0.0)))
    bot = bm.verts.new(center + Vector((0.0, -ry, 0.0)))
    for i in range(4):
        j = (i + 1) % 4
        f_top = bm.faces.new((verts[i], verts[j], top))
        f_top.material_index = mat_idx
        f_bot = bm.faces.new((verts[j], verts[i], bot))
        f_bot.material_index = mat_idx


def add_torus_ring(
    bm: bmesh.types.BMesh,
    center: Vector,
    major_r: float,
    minor_r: float,
    major_segs: int,
    minor_segs: int,
    mat_idx: int,
    tilt_x: float = 0.0,
    tilt_y: float = 0.0,
    normal_axis: str = "X",
):
    """Build a closed beveled metallic ring around center."""
    from mathutils import Euler
    rot = Euler((tilt_x, tilt_y, 0.0), "XYZ").to_matrix()
    ring_verts = []
    for i in range(major_segs):
        theta = (2.0 * math.pi * i) / major_segs
        ct, st = math.cos(theta), math.sin(theta)
        if normal_axis == "X":
            p_c = Vector((0.0, ct * major_r, st * major_r))
            rad_dir = Vector((0.0, ct, st))
            binorm = Vector((1.0, 0.0, 0.0))
        elif normal_axis == "Y":
            p_c = Vector((ct * major_r, 0.0, st * major_r))
            rad_dir = Vector((ct, 0.0, st))
            binorm = Vector((0.0, 1.0, 0.0))
        else:
            p_c = Vector((ct * major_r, st * major_r, 0.0))
            rad_dir = Vector((ct, st, 0.0))
            binorm = Vector((0.0, 0.0, 1.0))

        loop = []
        for j in range(minor_segs):
            phi = (2.0 * math.pi * j) / minor_segs
            offset = rad_dir * (math.cos(phi) * minor_r) + binorm * (math.sin(phi) * minor_r)
            loop.append(bm.verts.new(center + rot @ (p_c + offset)))
        ring_verts.append(loop)

    for i in range(major_segs):
        ni = (i + 1) % major_segs
        for j in range(minor_segs):
            nj = (j + 1) % minor_segs
            f = bm.faces.new((
                ring_verts[i][j],
                ring_verts[ni][j],
                ring_verts[ni][nj],
                ring_verts[i][nj],
            ))
            f.material_index = mat_idx


def build_frost_greatsword(out_path: str):
    """Build Estelle's forged silver-steel & glacial-ice crystal greatsword."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("FrostGreatswordMesh")
    obj = bpy.data.objects.new("FrostGreatsword", mesh)
    bpy.context.collection.objects.link(obj)

    mat_steel = make_pbr_mat(
        "FrostSilverSteel",
        (0.84, 0.90, 0.98, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.35,
    )
    mat_dark_steel = make_pbr_mat(
        "FrostGuardSteel",
        (0.45, 0.56, 0.72, 1.0),
        metallic=0.92,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_ice = make_pbr_mat(
        "FrostGlacialCrystal",
        (0.28, 0.85, 1.00, 1.0),
        metallic=0.06,
        roughness=0.07,
        emission_color=(0.18, 0.82, 1.00, 1.0),
        emission_strength=0.85,
    )
    mat_wrap = make_pbr_mat(
        "FrostGripWrap",
        (0.08, 0.12, 0.22, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_steel, mat_dark_steel, mat_ice, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Faceted ice-crystal pommel (-0.31m .. -0.20m) + silver pommel collar
    add_faceted_gem_at(bm, Vector((0.0, -0.265, 0.0)), rx=0.022, ry=0.048, rz=0.026, mat_idx=2)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.220, 0.022, 0.026, 10),
            circle_ring(-0.205, 0.027, 0.031, 10),
            circle_ring(-0.190, 0.017, 0.021, 10),
        ],
        mat_idx=0,
    )

    # 2. Wrapped two-handed grip (-0.190m .. +0.110m, centered around y=0)
    grip_rings = []
    for i in range(13):
        t = i / 12.0
        yy = -0.190 + t * 0.300
        ripple = 1.0 + 0.07 * math.sin(t * math.pi * 10.0)
        grip_rings.append(circle_ring(yy, 0.0145 * ripple, 0.0195 * ripple, 12))
    add_lofted_rings(bm, grip_rings, mat_idx=3)

    # 3. Sculpted silver crossguard block (+0.110m .. +0.185m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.110, 0.020, 0.026, 12),
            circle_ring(0.125, 0.028, 0.048, 12),
            circle_ring(0.160, 0.026, 0.056, 12),
            circle_ring(0.185, 0.018, 0.040, 12),
        ],
        mat_idx=1,
    )

    # 4. Jagged frost-crystal guard wings flaring out along +-Z
    for side in (1.0, -1.0):
        # Upper primary crystal wing
        wing_rings = [
            diamond_ring(0.125, 0.018, 0.022),
            [
                Vector((0.014, 0.140, side * 0.040)),
                Vector((0.0, 0.168, side * 0.095)),
                Vector((-0.014, 0.140, side * 0.040)),
                Vector((0.0, 0.118, side * 0.085)),
            ],
            [
                Vector((0.008, 0.185, side * 0.125)),
                Vector((0.0, 0.215, side * 0.155)),
                Vector((-0.008, 0.185, side * 0.125)),
                Vector((0.0, 0.160, side * 0.145)),
            ],
            [
                Vector((0.002, 0.232, side * 0.168)),
                Vector((0.0, 0.242, side * 0.175)),
                Vector((-0.002, 0.232, side * 0.168)),
                Vector((0.0, 0.225, side * 0.172)),
            ],
        ]
        # Fix base ring position for side
        wing_rings[0] = [
            Vector((0.016, 0.145, side * 0.028)),
            Vector((0.0, 0.168, side * 0.042)),
            Vector((-0.016, 0.145, side * 0.028)),
            Vector((0.0, 0.122, side * 0.036)),
        ]
        add_lofted_rings(bm, wing_rings, mat_idx=2)

        # Lower icicle spur under guard
        spur_rings = [
            [
                Vector((0.012, 0.130, side * 0.045)),
                Vector((0.0, 0.142, side * 0.065)),
                Vector((-0.012, 0.130, side * 0.045)),
                Vector((0.0, 0.116, side * 0.058)),
            ],
            [
                Vector((0.004, 0.075, side * 0.105)),
                Vector((0.0, 0.085, side * 0.115)),
                Vector((-0.004, 0.075, side * 0.105)),
                Vector((0.0, 0.068, side * 0.110)),
            ],
        ]
        add_lofted_rings(bm, spur_rings, mat_idx=0)

    # Central glowing cyan diamond gem on both faces of guard
    add_faceted_gem_at(bm, Vector((0.0, 0.152, 0.0)), rx=0.034, ry=0.044, rz=0.026, mat_idx=2)

    # 5. Broad double-edged faceted greatsword blade (+0.175m .. +1.120m)
    # Central cold-steel core (narrower Z, thicker X ridge)
    core_rings = []
    edge_rings = []
    n_seg = 12
    for i in range(n_seg):
        t = i / (n_seg - 1)
        yy = 0.175 + t * 0.945
        if t < 0.78:
            u = t / 0.78
            w_edge = 0.074 * (1.0 - 0.16 * u)
            t_core = 0.016 * (1.0 - 0.22 * u)
            w_core = 0.042 * (1.0 - 0.18 * u)
        else:
            u = (t - 0.78) / 0.22
            w_edge = 0.062 * (1.0 - 0.95 * (u ** 1.25))
            t_core = 0.0125 * (1.0 - 0.85 * (u ** 1.3))
            w_core = 0.034 * (1.0 - 0.92 * (u ** 1.25))

        core_rings.append(diamond_ring(yy, max(0.002, t_core), max(0.003, w_core)))
        edge_rings.append(diamond_ring(yy, max(0.0014, t_core * 0.58), max(0.004, w_edge)))

    add_lofted_rings(bm, edge_rings, mat_idx=2)
    add_lofted_rings(bm, core_rings, mat_idx=0)

    finalize_and_export(obj, mesh, bm, out_path)


def build_assassin_dagger(out_path: str):
    """Build Yingli's dark-moon forged obsidian-steel & glowing amethyst curved dagger."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("AssassinDaggerMesh")
    obj = bpy.data.objects.new("AssassinDagger", mesh)
    bpy.context.collection.objects.link(obj)

    mat_dark_steel = make_pbr_mat(
        "DaggerObsidianSteel",
        (0.24, 0.20, 0.32, 1.0),
        metallic=0.94,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.35,
    )
    mat_silver = make_pbr_mat(
        "DaggerMoonSilver",
        (0.76, 0.78, 0.88, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_amethyst = make_pbr_mat(
        "DaggerAmethystEdge",
        (0.68, 0.20, 1.00, 1.0),
        metallic=0.06,
        roughness=0.07,
        emission_color=(0.74, 0.16, 1.00, 1.0),
        emission_strength=0.95,
    )
    mat_wrap = make_pbr_mat(
        "DaggerGripWrap",
        (0.10, 0.08, 0.14, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_dark_steel, mat_silver, mat_amethyst, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Crescent-silver pommel & glowing violet gem (-0.135m .. -0.090m)
    add_faceted_gem_at(bm, Vector((0.0, -0.118, -0.008)), rx=0.013, ry=0.018, rz=0.015, mat_idx=2)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.115, 0.014, 0.018, 10, cz=-0.004),
            circle_ring(-0.095, 0.015, 0.019, 10),
        ],
        mat_idx=1,
    )

    # 2. Dark wrapped hilt (-0.095m .. +0.065m, centered around y=0)
    hilt_rings = []
    for i in range(9):
        t = i / 8.0
        yy = -0.095 + t * 0.160
        ripple = 1.0 + 0.07 * math.sin(t * math.pi * 6.0)
        hilt_rings.append(circle_ring(yy, 0.0115 * ripple, 0.0155 * ripple, 10))
    add_lofted_rings(bm, hilt_rings, mat_idx=3)

    # 3. Moon-silver swept crossguard (+0.065m .. +0.110m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.065, 0.014, 0.019, 10),
            circle_ring(0.082, 0.017, 0.036, 10, cz=0.005),
            circle_ring(0.102, 0.014, 0.028, 10, cz=0.008),
        ],
        mat_idx=1,
    )
    # Guard wing tips along +Z and -Z
    for side in (1.0, -1.0):
        add_lofted_rings(
            bm,
            [
                [
                    Vector((0.009, 0.082, side * 0.026)),
                    Vector((0.0, 0.094, side * 0.028)),
                    Vector((-0.009, 0.082, side * 0.026)),
                    Vector((0.0, 0.072, side * 0.024)),
                ],
                [
                    Vector((0.003, 0.108, side * 0.068)),
                    Vector((0.0, 0.116, side * 0.072)),
                    Vector((-0.003, 0.108, side * 0.068)),
                    Vector((0.0, 0.100, side * 0.064)),
                ],
            ],
            mat_idx=1,
        )
    add_faceted_gem_at(bm, Vector((0.0, 0.086, 0.004)), rx=0.020, ry=0.020, rz=0.015, mat_idx=2)

    # 4. Curved crescent assassin blade (+0.100m .. +0.520m, sweeping forward in +Z)
    def dagger_sec(y: float, cz: float, half_t: float, w_front: float, w_back: float) -> list[Vector]:
        return [
            Vector((0.0, y, cz + w_front)),
            Vector((half_t, y, cz + w_front * 0.15)),
            Vector((half_t * 0.72, y, cz - w_back)),
            Vector((-half_t * 0.72, y, cz - w_back)),
            Vector((-half_t, y, cz + w_front * 0.15)),
        ]

    spine_rings = []
    edge_rings = []
    for i in range(14):
        t = i / 13.0
        yy = 0.100 + t * 0.420
        cz = 0.095 * (t ** 1.70)
        if t < 0.75:
            u = t / 0.75
            wf = 0.028 + 0.012 * math.sin(u * math.pi)
            wb = 0.014 * (1.0 - 0.15 * u)
            ht = 0.0075 * (1.0 - 0.20 * u)
        else:
            u = (t - 0.75) / 0.25
            wf = 0.028 * (1.0 - 0.90 * (u ** 1.3))
            wb = 0.012 * (1.0 - 0.90 * (u ** 1.3))
            ht = 0.0060 * (1.0 - 0.82 * (u ** 1.3))
            cz += 0.016 * (u ** 1.5)
        edge_rings.append(dagger_sec(yy, cz, max(0.0012, ht * 0.65), max(0.003, wf), max(0.002, wb * 0.6)))
        spine_rings.append(dagger_sec(yy, cz - 0.004, max(0.0016, ht), max(0.002, wf * 0.52), max(0.002, wb)))

    add_lofted_rings(bm, edge_rings, mat_idx=2)
    add_lofted_rings(bm, spine_rings, mat_idx=0)

    finalize_and_export(obj, mesh, bm, out_path)


def build_mage_staff(out_path: str):
    """Build Serina's crimson-enamel & burnished-gold flame archmage staff."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("MageStaffMesh")
    obj = bpy.data.objects.new("MageStaff", mesh)
    bpy.context.collection.objects.link(obj)

    mat_crimson = make_pbr_mat(
        "MageStaffCrimson",
        (0.56, 0.06, 0.10, 1.0),
        metallic=0.84,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.28,
    )
    mat_gold = make_pbr_mat(
        "MageStaffGold",
        (0.90, 0.64, 0.18, 1.0),
        metallic=0.96,
        roughness=0.19,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_ruby = make_pbr_mat(
        "MageFlameCrystal",
        (1.00, 0.16, 0.06, 1.0),
        metallic=0.05,
        roughness=0.06,
        emission_color=(1.00, 0.24, 0.04, 1.0),
        emission_strength=1.15,
    )
    for m in (mat_crimson, mat_gold, mat_ruby):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Pointed burnished gold butt cap (-0.96m .. -0.84m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.960, 0.003, 0.003, 12),
            circle_ring(-0.900, 0.022, 0.022, 12),
            circle_ring(-0.865, 0.018, 0.018, 12),
            circle_ring(-0.840, 0.021, 0.021, 12),
        ],
        mat_idx=1,
    )

    # 2. Anodized crimson metallic staff shaft (-0.84m .. +0.62m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.840, 0.015, 0.015, 12),
            circle_ring(-0.120, 0.017, 0.017, 12),
            circle_ring(0.120, 0.018, 0.018, 12),
            circle_ring(0.620, 0.019, 0.019, 12),
        ],
        mat_idx=0,
    )

    # Gold grip bands & mid-collar
    for gy0, gy1, gr in [(-0.14, -0.11, 0.021), (0.11, 0.14, 0.022), (0.59, 0.63, 0.025)]:
        add_lofted_rings(
            bm,
            [
                circle_ring(gy0, gr * 0.90, gr * 0.90, 12),
                circle_ring((gy0 + gy1) * 0.5, gr * 1.12, gr * 1.12, 12),
                circle_ring(gy1, gr * 0.90, gr * 0.90, 12),
            ],
            mat_idx=1,
        )

    # 3. Sculpted gold crown neck bezel (+0.63m .. +0.76m) + ruby accents
    add_lofted_rings(
        bm,
        [
            circle_ring(0.630, 0.022, 0.022, 14),
            circle_ring(0.675, 0.036, 0.044, 14),
            circle_ring(0.720, 0.030, 0.038, 14),
            circle_ring(0.760, 0.036, 0.046, 14),
        ],
        mat_idx=1,
    )
    add_faceted_gem_at(bm, Vector((0.0, 0.680, 0.0)), rx=0.042, ry=0.044, rz=0.030, mat_idx=2)

    # 4. Four sweeping gold flame-curved trident prongs cradling the crystal
    for side in (1.0, -1.0):
        # Main outer prongs in +-Z
        prong = [
            circle_ring(0.740, 0.013, 0.016, 8, cz=side * 0.034),
            circle_ring(0.810, 0.012, 0.018, 8, cz=side * 0.088),
            circle_ring(0.895, 0.010, 0.016, 8, cz=side * 0.098),
            circle_ring(0.975, 0.006, 0.010, 8, cz=side * 0.072),
            circle_ring(1.015, 0.002, 0.003, 8, cz=side * 0.056),
        ]
        add_lofted_rings(bm, prong, mat_idx=1)

        # Secondary lower gold hooks in +-X
        hook = [
            circle_ring(0.740, 0.011, 0.011, 8, cx=side * 0.028),
            circle_ring(0.810, 0.009, 0.009, 8, cx=side * 0.062),
            circle_ring(0.875, 0.004, 0.004, 8, cx=side * 0.048),
        ]
        add_lofted_rings(bm, hook, mat_idx=1)

    # 5. Large elongated faceted glowing flame ruby crystal (+0.78m .. +1.08m)
    add_faceted_gem_at(bm, Vector((0.0, 0.925, 0.0)), rx=0.044, ry=0.148, rz=0.050, mat_idx=2)

    # 6. Concentric tilted burnished-gold arcane halo ring around crystal
    add_torus_ring(
        bm,
        center=Vector((0.0, 0.920, 0.0)),
        major_r=0.118,
        minor_r=0.007,
        major_segs=24,
        minor_segs=8,
        mat_idx=1,
        tilt_x=math.radians(18.0),
        tilt_y=math.radians(65.0),
        normal_axis="Y",
    )

    finalize_and_export(obj, mesh, bm, out_path)


def build_priest_staff(out_path: str):
    """Build Seraphina's holy burnished-gold & white-enamel angelic sunburst staff."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("PriestStaffMesh")
    obj = bpy.data.objects.new("PriestStaff", mesh)
    bpy.context.collection.objects.link(obj)

    mat_gold = make_pbr_mat(
        "PriestStaffGold",
        (0.92, 0.70, 0.22, 1.0),
        metallic=0.96,
        roughness=0.18,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_white = make_pbr_mat(
        "PriestPearlEnamel",
        (0.92, 0.93, 0.95, 1.0),
        metallic=0.82,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.24,
    )
    mat_sun = make_pbr_mat(
        "PriestSunCrystal",
        (1.00, 0.76, 0.16, 1.0),
        metallic=0.05,
        roughness=0.06,
        emission_color=(1.00, 0.76, 0.18, 1.0),
        emission_strength=1.15,
    )
    for m in (mat_gold, mat_white, mat_sun):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Ornate holy-gold butt finial (-0.96m .. -0.84m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.960, 0.003, 0.003, 12),
            circle_ring(-0.910, 0.022, 0.022, 12),
            circle_ring(-0.875, 0.017, 0.017, 12),
            circle_ring(-0.840, 0.022, 0.022, 12),
        ],
        mat_idx=0,
    )

    # 2. Fluted gold shaft with pearl-white enamel grip & neck sleeves (-0.84m .. +0.62m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.840, 0.015, 0.015, 12),
            circle_ring(-0.150, 0.017, 0.017, 12),
            circle_ring(0.150, 0.017, 0.017, 12),
            circle_ring(0.620, 0.019, 0.019, 12),
        ],
        mat_idx=0,
    )
    # Pearl-white enamel sleeve sections
    for sy0, sy1 in [(-0.130, 0.130), (0.480, 0.590)]:
        add_lofted_rings(
            bm,
            [
                circle_ring(sy0, 0.018, 0.018, 12),
                circle_ring((sy0 + sy1) * 0.5, 0.019, 0.019, 12),
                circle_ring(sy1, 0.018, 0.018, 12),
            ],
            mat_idx=1,
        )

    # 3. Ornate gold diamond bezel collar (+0.59m .. +0.76m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.590, 0.022, 0.022, 14),
            circle_ring(0.650, 0.036, 0.044, 14),
            circle_ring(0.710, 0.028, 0.034, 14),
            circle_ring(0.755, 0.036, 0.046, 14),
        ],
        mat_idx=0,
    )
    add_faceted_gem_at(bm, Vector((0.0, 0.665, 0.0)), rx=0.040, ry=0.042, rz=0.028, mat_idx=2)

    # 4. Golden sunburst ring framing the head (+0.76m .. +1.08m, normal along X so broad face shows from side/front)
    add_torus_ring(
        bm,
        center=Vector((0.0, 0.915, 0.0)),
        major_r=0.112,
        minor_r=0.011,
        major_segs=24,
        minor_segs=8,
        mat_idx=0,
        normal_axis="X",
    )

    # Angelic winged gold filigree outer rays around the sunburst ring
    for side in (1.0, -1.0):
        wing = [
            circle_ring(0.745, 0.012, 0.016, 8, cz=side * 0.036),
            circle_ring(0.815, 0.012, 0.020, 8, cz=side * 0.098),
            circle_ring(0.905, 0.010, 0.018, 8, cz=side * 0.125),
            circle_ring(0.985, 0.006, 0.012, 8, cz=side * 0.105),
            circle_ring(1.035, 0.002, 0.003, 8, cz=side * 0.088),
        ]
        add_lofted_rings(bm, wing, mat_idx=0)

    # 8 cardinal/diagonal golden sunburst rays around ring
    ring_c = Vector((0.0, 0.915, 0.0))
    for k in range(8):
        ang = (2.0 * math.pi * k) / 8.0
        dir_yz = Vector((0.0, math.cos(ang), math.sin(ang)))
        perp_yz = Vector((0.0, -math.sin(ang), math.cos(ang)))
        r_in = 0.114
        r_out = 0.168 if (k % 2 == 0) else 0.146
        base_pt = ring_c + dir_yz * r_in
        tip_pt = ring_c + dir_yz * r_out
        ray_rings = [
            [
                base_pt + Vector((0.010, 0, 0)),
                base_pt + perp_yz * 0.016,
                base_pt + Vector((-0.010, 0, 0)),
                base_pt - perp_yz * 0.016,
            ],
            [
                tip_pt + Vector((0.002, 0, 0)),
                tip_pt + perp_yz * 0.002,
                tip_pt + Vector((-0.002, 0, 0)),
                tip_pt - perp_yz * 0.002,
            ],
        ]
        add_lofted_rings(bm, ray_rings, mat_idx=0)

    # 5. Central faceted glowing golden-amber sun crystal (+0.80m .. +1.03m)
    add_faceted_gem_at(bm, Vector((0.0, 0.915, 0.0)), rx=0.042, ry=0.118, rz=0.048, mat_idx=2)

    finalize_and_export(obj, mesh, bm, out_path)


def build_dancer_chakram(out_path: str):
    """Build Nishang's burnished-gold & cold-steel lotus chakram with glowing emerald gems."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("DancerChakramMesh")
    obj = bpy.data.objects.new("DancerChakram", mesh)
    bpy.context.collection.objects.link(obj)

    mat_gold = make_pbr_mat(
        "ChakramGold",
        (0.92, 0.68, 0.20, 1.0),
        metallic=0.96,
        roughness=0.19,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_steel = make_pbr_mat(
        "ChakramBladeSteel",
        (0.86, 0.90, 0.96, 1.0),
        metallic=0.96,
        roughness=0.16,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.34,
    )
    mat_emerald = make_pbr_mat(
        "ChakramEmeraldGem",
        (0.06, 0.85, 0.42, 1.0),
        metallic=0.05,
        roughness=0.06,
        emission_color=(0.08, 0.92, 0.44, 1.0),
        emission_strength=0.92,
    )
    mat_wrap = make_pbr_mat(
        "ChakramGripWrap",
        (0.56, 0.06, 0.08, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_gold, mat_steel, mat_emerald, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Ergonomic wrapped crescent grip bar centered at (0, 0, 0) along Z
    grip_rings = []
    for i in range(9):
        t = -1.0 + 2.0 * (i / 8.0)
        zz = t * 0.088
        yy = 0.036 * (t * t)
        rad_xy = 0.014 - 0.002 * (t * t)
        ring = []
        for s in range(10):
            a = (2.0 * math.pi * s) / 10
            ring.append(Vector((math.cos(a) * rad_xy * 0.85, yy + math.sin(a) * rad_xy, zz)))
        grip_rings.append(ring)
    add_lofted_rings(bm, grip_rings, mat_idx=3)

    # Gold end-sockets joining grip bar to outer chakram ring
    for side in (-1.0, 1.0):
        add_faceted_gem_at(bm, Vector((0.0, 0.036, side * 0.092)), rx=0.016, ry=0.018, rz=0.018, mat_idx=0)

    # 2. Ornate burnished-gold primary ring in Y-Z plane (centered at y = +0.155m)
    ring_center = Vector((0.0, 0.155, 0.0))
    add_torus_ring(
        bm,
        center=ring_center,
        major_r=0.142,
        minor_r=0.018,
        major_segs=32,
        minor_segs=10,
        mat_idx=0,
        normal_axis="X",
    )

    # 3. Sharpened cold-steel outer crescent blade flange along forward arc
    blade_rings = []
    n_arc = 25
    for i in range(n_arc):
        u = i / (n_arc - 1)
        # Span forward 260 degrees around the ring (avoiding the inner hand grip side)
        ang = math.radians(-130.0 + u * 260.0)
        dir_yz = Vector((0.0, math.cos(ang), math.sin(ang)))
        taper = math.sin(u * math.pi) ** 0.65
        r_in = 0.150
        r_out = 0.156 + 0.036 * taper
        p_in = ring_center + dir_yz * r_in
        p_out = ring_center + dir_yz * r_out
        blade_rings.append([
            p_in + Vector((0.006, 0.0, 0.0)),
            p_out,
            p_in + Vector((-0.006, 0.0, 0.0)),
            p_in - dir_yz * 0.008,
        ])
    add_lofted_rings(bm, blade_rings, mat_idx=1)

    # 4. Five inset faceted emerald gems & gold lotus tips around forward arc
    for deg in (-90.0, -45.0, 0.0, 45.0, 90.0):
        ang = math.radians(deg)
        pos = ring_center + Vector((0.0, math.cos(ang), math.sin(ang))) * 0.142
        g_size = 0.020 if deg == 0.0 else 0.015
        add_faceted_gem_at(bm, pos, rx=0.022, ry=g_size, rz=g_size, mat_idx=2)

    finalize_and_export(obj, mesh, bm, out_path)


def build_archer_bow(out_path: str):
    """Build Elia's emerald-steel & silver-filigree elven recurve bow."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("ArcherBowMesh")
    obj = bpy.data.objects.new("ArcherBow", mesh)
    bpy.context.collection.objects.link(obj)

    mat_silver = make_pbr_mat(
        "BowSilver",
        (0.84, 0.90, 0.96, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.34,
    )
    mat_emerald_metal = make_pbr_mat(
        "BowEmeraldSteel",
        (0.10, 0.54, 0.36, 1.0),
        metallic=0.84,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    mat_gem = make_pbr_mat(
        "BowEmeraldGem",
        (0.10, 0.95, 0.65, 1.0),
        metallic=0.05,
        roughness=0.06,
        emission_color=(0.12, 0.95, 0.68, 1.0),
        emission_strength=0.95,
    )
    mat_wrap = make_pbr_mat(
        "BowLeatherGrip",
        (0.16, 0.12, 0.08, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_silver, mat_emerald_metal, mat_gem, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Leather-wrapped grip riser (-0.085m .. +0.085m)
    grip_rings = []
    for i in range(9):
        t = i / 8.0
        yy = -0.085 + t * 0.170
        ripple = 1.0 + 0.06 * math.sin(t * math.pi * 6.0)
        grip_rings.append(circle_ring(yy, 0.015 * ripple, 0.020 * ripple, 12))
    add_lofted_rings(bm, grip_rings, mat_idx=3)

    # Central silver guard flange + glowing emerald gem on front (+Z)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.105, 0.018, 0.028, 12, cz=0.008),
            circle_ring(0.0, 0.022, 0.036, 12, cz=0.016),
            circle_ring(0.105, 0.018, 0.028, 12, cz=0.008),
        ],
        mat_idx=0,
    )
    add_faceted_gem_at(bm, Vector((0.0, 0.0, 0.044)), rx=0.016, ry=0.032, rz=0.016, mat_idx=2)

    # 2. Symmetrical upper (+Y) and lower (-Y) recurve limbs curving back toward -Z
    for side in (1.0, -1.0):
        limb_rings = []
        spine_rings = []
        n_limb = 16
        for i in range(n_limb):
            t = i / (n_limb - 1)
            yy = side * (0.095 + t * 0.625)
            # Graceful S-curve: sweeps forward slightly at shoulder, bends back toward -Z, recurves at tip
            zz = 0.026 * math.sin(t * math.pi * 0.65) - 0.245 * (t ** 1.45) + 0.055 * (max(0.0, t - 0.68) / 0.32) ** 1.6
            w_x = 0.017 * (1.0 - 0.68 * (t ** 1.2))
            w_z = 0.026 * (1.0 - 0.62 * (t ** 1.15))
            limb_rings.append([
                Vector((w_x, yy, zz)),
                Vector((0.0, yy, zz + w_z)),
                Vector((-w_x, yy, zz)),
                Vector((0.0, yy, zz - w_z * 0.75)),
            ])
            spine_rings.append([
                Vector((w_x * 0.55, yy, zz + w_z * 0.25)),
                Vector((0.0, yy, zz + w_z * 1.18)),
                Vector((-w_x * 0.55, yy, zz + w_z * 0.25)),
                Vector((0.0, yy, zz - w_z * 0.20)),
            ])
        add_lofted_rings(bm, limb_rings, mat_idx=1)
        add_lofted_rings(bm, spine_rings, mat_idx=0)

        # Limb shoulder emerald gem
        add_faceted_gem_at(bm, Vector((0.0, side * 0.24, 0.012)), rx=0.014, ry=0.024, rz=0.014, mat_idx=2)

        # Silver filigree tip horn
        tip_y = side * 0.720
        tip_z = -0.175
        add_lofted_rings(
            bm,
            [
                circle_ring(tip_y - side * 0.02, 0.008, 0.010, 8, cz=tip_z + 0.008),
                circle_ring(tip_y + side * 0.04, 0.003, 0.004, 8, cz=tip_z + 0.024),
            ],
            mat_idx=0,
        )

    # 3. Taut glowing cyan-emerald energy bowstring connecting limb tips along -Z
    string_rings = []
    for i in range(7):
        t = -1.0 + 2.0 * (i / 6.0)
        string_rings.append(circle_ring(t * 0.705, 0.0045, 0.0045, 6, cz=-0.184))
    add_lofted_rings(bm, string_rings, mat_idx=2)

    finalize_and_export(obj, mesh, bm, out_path)


def build_gunner_cannon(out_path: str):
    """Build Victoria's black-iron, burnished-brass & azure-crystal arcane rifle-cannon."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("GunnerCannonMesh")
    obj = bpy.data.objects.new("GunnerCannon", mesh)
    bpy.context.collection.objects.link(obj)

    mat_brass = make_pbr_mat(
        "CannonBrass",
        (0.88, 0.66, 0.24, 1.0),
        metallic=0.96,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_iron = make_pbr_mat(
        "CannonDarkIron",
        (0.18, 0.21, 0.26, 1.0),
        metallic=0.90,
        roughness=0.26,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.34,
    )
    mat_azure = make_pbr_mat(
        "CannonAzureCrystal",
        (0.12, 0.80, 1.00, 1.0),
        metallic=0.05,
        roughness=0.06,
        emission_color=(0.16, 0.82, 1.00, 1.0),
        emission_strength=1.25,
    )
    mat_wood = make_pbr_mat(
        "CannonWalnutStock",
        (0.24, 0.12, 0.07, 1.0),
        metallic=0.0,
        roughness=0.68,
    )
    for m in (mat_brass, mat_iron, mat_azure, mat_wood):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Pistol grip centered at (0, 0, 0) + brass trigger guard
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.024, 0.015, 0.020, 10, cz=-0.055),
            circle_ring(0.0, 0.016, 0.021, 10, cz=0.0),
            circle_ring(0.022, 0.016, 0.022, 10, cz=0.048),
        ],
        mat_idx=3,
    )

    # 2. Rear walnut rifle stock (-0.36m .. -0.02m) + burnished brass buttplate
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.360, 0.020, 0.056, 12, cz=0.042),
            circle_ring(-0.220, 0.022, 0.046, 12, cz=0.056),
            circle_ring(-0.040, 0.024, 0.042, 12, cz=0.068),
        ],
        mat_idx=3,
    )
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.382, 0.022, 0.060, 12, cz=0.040),
            circle_ring(-0.358, 0.022, 0.058, 12, cz=0.042),
        ],
        mat_idx=0,
    )

    # 3. Heavy dark-iron & brass receiver chassis (-0.04m .. +0.44m, cz=+0.085)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.040, 0.028, 0.048, 12, cz=0.082),
            circle_ring(0.160, 0.036, 0.056, 12, cz=0.088),
            circle_ring(0.380, 0.036, 0.054, 12, cz=0.088),
            circle_ring(0.450, 0.030, 0.044, 12, cz=0.088),
        ],
        mat_idx=1,
    )

    # Brass receiver bands & side steampunk gear wheel
    for by0, by1, r_band in [(0.02, 0.05, 0.040), (0.36, 0.40, 0.040), (0.64, 0.68, 0.032)]:
        add_lofted_rings(
            bm,
            [
                circle_ring(by0, r_band, r_band * 1.32, 12, cz=0.088),
                circle_ring(by1, r_band, r_band * 1.32, 12, cz=0.088),
            ],
            mat_idx=0,
        )

    # Side brass gear torus on both flanks
    for side in (-1.0, 1.0):
        add_torus_ring(
            bm,
            center=Vector((side * 0.036, 0.140, 0.088)),
            major_r=0.034,
            minor_r=0.007,
            major_segs=16,
            minor_segs=8,
            mat_idx=0,
            normal_axis="X",
        )

    # Glowing azure arcane energy core embedded inside receiver (+0.18m .. +0.34m)
    add_faceted_gem_at(bm, Vector((0.0, 0.260, 0.088)), rx=0.040, ry=0.072, rz=0.034, mat_idx=2)

    # 4. Heavy main cannon barrel (+0.44m .. +0.98m) + under-barrel stabilizer rod
    add_lofted_rings(
        bm,
        [
            circle_ring(0.440, 0.028, 0.028, 16, cz=0.094),
            circle_ring(0.880, 0.025, 0.025, 16, cz=0.094),
            circle_ring(0.920, 0.034, 0.034, 16, cz=0.094),
            circle_ring(0.990, 0.036, 0.036, 16, cz=0.094),
        ],
        mat_idx=1,
    )
    # Flared brass muzzle crown + glowing azure muzzle chamber
    add_lofted_rings(
        bm,
        [
            circle_ring(0.920, 0.037, 0.037, 16, cz=0.094),
            circle_ring(0.995, 0.040, 0.040, 16, cz=0.094),
            circle_ring(1.015, 0.030, 0.030, 16, cz=0.094),
        ],
        mat_idx=0,
    )
    add_faceted_gem_at(bm, Vector((0.0, 1.000, 0.094)), rx=0.018, ry=0.018, rz=0.018, mat_idx=2)

    # Under-barrel brass rod (+0.44m .. +0.86m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.440, 0.011, 0.011, 10, cz=0.052),
            circle_ring(0.860, 0.010, 0.010, 10, cz=0.052),
        ],
        mat_idx=0,
    )

    # 5. Top-mounted brass optical scope (+Z side, y=+0.06m .. +0.36m, cz=+0.170)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.050, 0.020, 0.020, 14, cz=0.170),
            circle_ring(0.110, 0.014, 0.014, 14, cz=0.170),
            circle_ring(0.280, 0.015, 0.015, 14, cz=0.170),
            circle_ring(0.365, 0.025, 0.025, 14, cz=0.170),
        ],
        mat_idx=0,
    )
    for my in (0.130, 0.270):
        add_lofted_rings(
            bm,
            [
                circle_ring(my - 0.014, 0.016, 0.032, 10, cz=0.145),
                circle_ring(my + 0.014, 0.016, 0.032, 10, cz=0.145),
            ],
            mat_idx=1,
        )
    add_faceted_gem_at(bm, Vector((0.0, 0.365, 0.170)), rx=0.018, ry=0.010, rz=0.018, mat_idx=2)
    add_faceted_gem_at(bm, Vector((0.0, 0.050, 0.170)), rx=0.014, ry=0.010, rz=0.014, mat_idx=2)

    finalize_and_export(obj, mesh, bm, out_path)


def build_knight_lance(out_path: str):
    """Build Freya's silver-wing royal jousting lance with sapphire crystal & blue pennant."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("KnightLanceMesh")
    obj = bpy.data.objects.new("KnightLance", mesh)
    bpy.context.collection.objects.link(obj)

    mat_silver = make_pbr_mat(
        "LanceSilverSteel",
        (0.86, 0.91, 0.98, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.35,
    )
    mat_gold = make_pbr_mat(
        "LanceGold",
        (0.90, 0.66, 0.20, 1.0),
        metallic=0.96,
        roughness=0.19,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_sapphire = make_pbr_mat(
        "LanceSapphireCrystal",
        (0.18, 0.65, 1.00, 1.0),
        metallic=0.05,
        roughness=0.06,
        emission_color=(0.24, 0.76, 1.00, 1.0),
        emission_strength=0.95,
    )
    mat_pennant = make_pbr_mat(
        "LanceRoyalPennant",
        (0.12, 0.38, 0.86, 1.0),
        metallic=0.0,
        roughness=0.70,
    )
    for m in (mat_silver, mat_gold, mat_sapphire, mat_pennant):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Rear silver-steel shaft (-0.68m .. +0.14m) & gold pommel finial (-0.78m .. -0.68m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.780, 0.004, 0.004, 12),
            circle_ring(-0.730, 0.025, 0.025, 12),
            circle_ring(-0.680, 0.018, 0.018, 12),
        ],
        mat_idx=1,
    )
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.680, 0.016, 0.016, 12),
            circle_ring(0.0, 0.018, 0.018, 12),
            circle_ring(0.140, 0.018, 0.018, 12),
        ],
        mat_idx=0,
    )

    # 2. Flared conical royal vamplate handguard (+0.12m .. +0.44m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.120, 0.022, 0.022, 16),
            circle_ring(0.165, 0.078, 0.078, 16),
            circle_ring(0.240, 0.058, 0.058, 16),
            circle_ring(0.350, 0.040, 0.040, 16),
            circle_ring(0.440, 0.028, 0.028, 16),
        ],
        mat_idx=0,
    )
    # Gold vamplate rim & collar filigree
    add_lofted_rings(
        bm,
        [
            circle_ring(0.155, 0.082, 0.082, 16),
            circle_ring(0.175, 0.084, 0.084, 16),
            circle_ring(0.190, 0.072, 0.072, 16),
        ],
        mat_idx=1,
    )
    add_faceted_gem_at(bm, Vector((0.0, 0.275, 0.054)), rx=0.018, ry=0.032, rz=0.014, mat_idx=2)

    # 3. Long fluted silver jousting lance cone (+0.44m .. +1.28m)
    add_lofted_rings(
        bm,
        [
            diamond_ring(0.440, 0.034, 0.034),
            diamond_ring(0.680, 0.028, 0.028),
            diamond_ring(1.020, 0.018, 0.018),
            diamond_ring(1.280, 0.008, 0.008),
        ],
        mat_idx=0,
    )
    # Gold central lance collar
    add_lofted_rings(
        bm,
        [
            circle_ring(0.435, 0.032, 0.032, 14),
            circle_ring(0.460, 0.035, 0.035, 14),
            circle_ring(0.480, 0.030, 0.030, 14),
        ],
        mat_idx=1,
    )

    # 4. Glowing ice-blue crystal spear tip (+1.26m .. +1.48m)
    add_lofted_rings(
        bm,
        [
            diamond_ring(1.260, 0.012, 0.012),
            diamond_ring(1.330, 0.018, 0.018),
            diamond_ring(1.480, 0.002, 0.002),
        ],
        mat_idx=2,
    )

    # 5. Royal cobalt-blue silk swallowtail pennant near upper shaft (+1.10m .. +1.24m)
    p_rings = []
    for s in range(6):
        t = s / 5.0
        zz = -0.012 - t * 0.24
        xx = 0.012 * math.sin(t * math.pi * 1.4)
        y_top = 1.245 - 0.018 * t
        y_bot = 1.115 + 0.022 * t
        p_rings.append([
            Vector((xx + 0.003, y_top, zz)),
            Vector((xx + 0.003, y_bot, zz)),
            Vector((xx - 0.003, y_bot, zz)),
            Vector((xx - 0.003, y_top, zz)),
        ])
    add_lofted_rings(bm, p_rings, mat_idx=3)

    finalize_and_export(obj, mesh, bm, out_path)


def build_knight_shield(out_path: str):
    """Build Freya's royal cobalt-blue, silver-wing & burnished-gold kite shield."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("KnightShieldMesh")
    obj = bpy.data.objects.new("KnightShield", mesh)
    bpy.context.collection.objects.link(obj)

    mat_cobalt = make_pbr_mat(
        "ShieldCobaltEnamel",
        (0.12, 0.34, 0.80, 1.0),
        metallic=0.84,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.28,
    )
    mat_silver = make_pbr_mat(
        "ShieldSilverWing",
        (0.86, 0.91, 0.98, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_gold = make_pbr_mat(
        "ShieldRoyalGold",
        (0.90, 0.66, 0.20, 1.0),
        metallic=0.96,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_sapphire = make_pbr_mat(
        "ShieldSapphireGem",
        (0.18, 0.65, 1.00, 1.0),
        metallic=0.05,
        roughness=0.06,
        emission_color=(0.20, 0.72, 1.00, 1.0),
        emission_strength=0.90,
    )
    mat_back = make_pbr_mat(
        "ShieldBackSteel",
        (0.20, 0.22, 0.27, 1.0),
        metallic=0.85,
        roughness=0.40,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    for m in (mat_cobalt, mat_silver, mat_gold, mat_sapphire, mat_back):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Curved cobalt-blue steel plate
    build_curved_plate(
        bm,
        shield_half_width,
        y_min=-0.37,
        y_max=0.37,
        ny=15,
        nx=11,
        z_front=0.044,
        z_back=0.022,
        mat_front=0,
        mat_back=4,
        mat_rim=2,
    )

    # 2. Burnished gold beveled outer rim
    left_pts = []
    right_pts = []
    for iy in range(17):
        ty = iy / 16.0
        y = -0.385 + ty * 0.775
        hw = shield_half_width(ty)
        right_pts.append((hw, y, 0.030))
        left_pts.append((-hw, y, 0.030))
    add_curved_rib(bm, right_pts, half_w=0.020, thickness=0.024, mat_idx=2)
    add_curved_rib(bm, left_pts, half_w=0.020, thickness=0.024, mat_idx=2)

    top_pts = []
    for ix in range(9):
        tx = -1.0 + 2.0 * (ix / 8.0)
        x = tx * 0.12
        y = 0.385 - 0.02 * (tx * tx)
        top_pts.append((x, y, 0.032))
    add_curved_rib(bm, top_pts, half_w=0.022, thickness=0.026, mat_idx=2)

    # 3. Sculpted silver angel-wing relief ribs + central gold spine
    add_curved_rib(bm, [(0.0, -0.35, 0.042), (0.0, 0.37, 0.042)], half_w=0.011, thickness=0.014, mat_idx=2)
    for side in (1.0, -1.0):
        add_curved_rib(
            bm,
            [
                (side * 0.025, 0.04, 0.042),
                (side * 0.11, 0.15, 0.042),
                (side * 0.21, 0.26, 0.042),
                (side * 0.24, 0.33, 0.042),
            ],
            half_w=0.012,
            thickness=0.014,
            mat_idx=1,
        )
        add_curved_rib(
            bm,
            [
                (side * 0.025, -0.02, 0.042),
                (side * 0.12, 0.05, 0.042),
                (side * 0.20, 0.14, 0.042),
            ],
            half_w=0.010,
            thickness=0.012,
            mat_idx=1,
        )
        add_curved_rib(
            bm,
            [
                (side * 0.02, -0.08, 0.042),
                (side * 0.12, -0.14, 0.042),
                (side * 0.15, -0.24, 0.042),
            ],
            half_w=0.009,
            thickness=0.011,
            mat_idx=1,
        )

    # 4. Faceted glowing sapphire diamond gems
    add_diamond_gem(bm, 0.0, 0.03, rx=0.050, ry=0.086, rz=0.024, mat_bezel=2, mat_gem=3)
    add_diamond_gem(bm, 0.0, -0.26, rx=0.024, ry=0.040, rz=0.014, mat_bezel=2, mat_gem=3)

    # 5. Forged steel forearm straps behind shield
    for sy in (-0.10, 0.12):
        strap_rings = []
        for s in range(9):
            a = -math.pi * 0.15 + (math.pi * 1.30) * (s / 8.0)
            sx = math.cos(a) * 0.055
            sz = 0.022 - math.sin(a) * 0.055
            strap_rings.append(
                [
                    Vector((sx, sy - 0.022, sz)),
                    Vector((sx, sy + 0.022, sz)),
                    Vector((sx * 0.85, sy + 0.022, sz - 0.010)),
                    Vector((sx * 0.85, sy - 0.022, sz - 0.010)),
                ]
            )
        add_lofted_rings(bm, strap_rings, mat_idx=4)

    finalize_and_export(obj, mesh, bm, out_path)


def build_soldier_shortsword(out_path: str):
    """Build ally shield-soldier's forged cold-steel broad shortsword."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("SoldierShortswordMesh")
    obj = bpy.data.objects.new("SoldierShortsword", mesh)
    bpy.context.collection.objects.link(obj)

    mat_blade = make_pbr_mat(
        "ShortswordSteel",
        (0.84, 0.89, 0.96, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.34,
    )
    mat_guard = make_pbr_mat(
        "ShortswordGuardSteel",
        (0.56, 0.61, 0.70, 1.0),
        metallic=0.92,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    mat_wrap = make_pbr_mat(
        "ShortswordLeatherGrip",
        (0.24, 0.14, 0.08, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_blade, mat_guard, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Steel pommel (-0.16m .. -0.105m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.160, 0.008, 0.010, 10),
            circle_ring(-0.135, 0.020, 0.024, 10),
            circle_ring(-0.105, 0.014, 0.018, 10),
        ],
        mat_idx=1,
    )

    # 2. Wrapped brown leather grip (-0.105m .. +0.065m)
    grip_rings = []
    for i in range(7):
        t = i / 6.0
        yy = -0.105 + t * 0.170
        ripple = 1.0 + 0.06 * math.sin(t * math.pi * 5.0)
        grip_rings.append(circle_ring(yy, 0.012 * ripple, 0.016 * ripple, 10))
    add_lofted_rings(bm, grip_rings, mat_idx=2)

    # 3. Straight forged-steel crossguard (+0.065m .. +0.105m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.065, 0.015, 0.042, 10),
            circle_ring(0.085, 0.018, 0.082, 10),
            circle_ring(0.105, 0.014, 0.064, 10),
        ],
        mat_idx=1,
    )

    # 4. Broad double-edged cold-steel blade (+0.100m .. +0.680m)
    add_lofted_rings(
        bm,
        [
            diamond_ring(0.100, 0.012, 0.036),
            diamond_ring(0.320, 0.011, 0.033),
            diamond_ring(0.550, 0.009, 0.028),
            diamond_ring(0.680, 0.002, 0.003),
        ],
        mat_idx=0,
    )

    finalize_and_export(obj, mesh, bm, out_path)


def build_soldier_kite_shield(out_path: str):
    """Build ally shield-soldier & cavalry cobalt-blue & silver-cross kite shield."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("SoldierKiteShieldMesh")
    obj = bpy.data.objects.new("SoldierKiteShield", mesh)
    bpy.context.collection.objects.link(obj)

    mat_blue = make_pbr_mat(
        "SoldierShieldBlue",
        (0.12, 0.36, 0.78, 1.0),
        metallic=0.84,
        roughness=0.24,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.28,
    )
    mat_silver = make_pbr_mat(
        "SoldierShieldSilver",
        (0.84, 0.89, 0.96, 1.0),
        metallic=0.96,
        roughness=0.18,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_back = make_pbr_mat(
        "SoldierShieldBack",
        (0.20, 0.22, 0.26, 1.0),
        metallic=0.85,
        roughness=0.40,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    for m in (mat_blue, mat_silver, mat_back):
        mesh.materials.append(m)

    bm = bmesh.new()

    build_curved_plate(
        bm,
        shield_half_width,
        y_min=-0.35,
        y_max=0.35,
        ny=13,
        nx=9,
        z_front=0.042,
        z_back=0.020,
        mat_front=0,
        mat_back=2,
        mat_rim=1,
    )

    # Silver beveled outer rim
    left_pts, right_pts = [], []
    for iy in range(15):
        ty = iy / 14.0
        y = -0.365 + ty * 0.735
        hw = shield_half_width(ty) * 0.96
        right_pts.append((hw, y, 0.028))
        left_pts.append((-hw, y, 0.028))
    add_curved_rib(bm, right_pts, half_w=0.020, thickness=0.024, mat_idx=1)
    add_curved_rib(bm, left_pts, half_w=0.020, thickness=0.024, mat_idx=1)

    top_pts = []
    for ix in range(7):
        tx = -1.0 + 2.0 * (ix / 6.0)
        top_pts.append((tx * 0.11, 0.365 - 0.018 * (tx * tx), 0.030))
    add_curved_rib(bm, top_pts, half_w=0.022, thickness=0.025, mat_idx=1)

    # Bold silver cross emblem & central boss matching chibi_soldier_shield.png
    add_curved_rib(bm, [(0.0, -0.33, 0.040), (0.0, 0.35, 0.040)], half_w=0.022, thickness=0.016, mat_idx=1)
    add_curved_rib(bm, [(-0.23, 0.08, 0.040), (0.0, 0.08, 0.040), (0.23, 0.08, 0.040)], half_w=0.022, thickness=0.016, mat_idx=1)
    add_diamond_gem(bm, 0.0, 0.08, rx=0.044, ry=0.062, rz=0.022, mat_bezel=1, mat_gem=1)

    # Forearm straps on back
    for sy in (-0.10, 0.12):
        strap_rings = []
        for s in range(9):
            a = -math.pi * 0.15 + (math.pi * 1.30) * (s / 8.0)
            sx = math.cos(a) * 0.055
            sz = 0.020 - math.sin(a) * 0.055
            strap_rings.append([
                Vector((sx, sy - 0.022, sz)),
                Vector((sx, sy + 0.022, sz)),
                Vector((sx * 0.85, sy + 0.022, sz - 0.010)),
                Vector((sx * 0.85, sy - 0.022, sz - 0.010)),
            ])
        add_lofted_rings(bm, strap_rings, mat_idx=2)

    finalize_and_export(obj, mesh, bm, out_path)


def build_soldier_halberd(out_path: str):
    """Build ally imperial spearman's forged steel & burnished-gold halberd."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("SoldierHalberdMesh")
    obj = bpy.data.objects.new("SoldierHalberd", mesh)
    bpy.context.collection.objects.link(obj)

    mat_steel = make_pbr_mat(
        "HalberdBladeSteel",
        (0.84, 0.89, 0.96, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.35,
    )
    mat_shaft = make_pbr_mat(
        "HalberdShaft",
        (0.42, 0.46, 0.54, 1.0),
        metallic=0.92,
        roughness=0.25,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    mat_gold = make_pbr_mat(
        "HalberdGold",
        (0.90, 0.66, 0.18, 1.0),
        metallic=0.96,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_tassel = make_pbr_mat(
        "HalberdGoldTassel",
        (0.86, 0.54, 0.10, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_steel, mat_shaft, mat_gold, mat_tassel):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Forged shaft (-0.78m .. +0.88m) & gold butt finial
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.860, 0.004, 0.004, 10),
            circle_ring(-0.815, 0.022, 0.022, 10),
            circle_ring(-0.780, 0.017, 0.017, 10),
        ],
        mat_idx=2,
    )
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.780, 0.016, 0.016, 12),
            circle_ring(0.0, 0.017, 0.017, 12),
            circle_ring(0.880, 0.017, 0.017, 12),
        ],
        mat_idx=1,
    )

    # 2. Gold collar (+0.84m .. +0.96m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.840, 0.019, 0.019, 12),
            circle_ring(0.890, 0.028, 0.028, 12),
            circle_ring(0.960, 0.022, 0.022, 12),
        ],
        mat_idx=2,
    )

    # 3. Top faceted spearhead (+0.95m .. +1.34m)
    add_lofted_rings(
        bm,
        [
            diamond_ring(0.950, 0.014, 0.024),
            diamond_ring(1.060, 0.016, 0.042),
            diamond_ring(1.200, 0.011, 0.028),
            diamond_ring(1.340, 0.002, 0.003),
        ],
        mat_idx=0,
    )

    # 4. Broad crescent axe blade (+Z side) + piercing back spike (-Z side)
    axe_rings = [
        [Vector((0.010, 0.94, 0.016)), Vector((0.010, 1.07, 0.016)), Vector((-0.010, 1.07, 0.016)), Vector((-0.010, 0.94, 0.016))],
        [Vector((0.008, 0.91, 0.095)), Vector((0.008, 1.11, 0.095)), Vector((-0.008, 1.11, 0.095)), Vector((-0.008, 0.91, 0.095))],
        [Vector((0.002, 0.87, 0.165)), Vector((0.002, 1.15, 0.160)), Vector((-0.002, 1.15, 0.160)), Vector((-0.002, 0.87, 0.165))],
    ]
    add_lofted_rings(bm, axe_rings, mat_idx=0)

    spike_rings = [
        [Vector((0.008, 0.97, -0.016)), Vector((0.008, 1.03, -0.016)), Vector((-0.008, 1.03, -0.016)), Vector((-0.008, 0.97, -0.016))],
        [Vector((0.002, 1.01, -0.105)), Vector((0.002, 1.02, -0.105)), Vector((-0.002, 1.02, -0.105)), Vector((-0.002, 1.01, -0.105))],
    ]
    add_lofted_rings(bm, spike_rings, mat_idx=0)

    # 5. Golden-ochre tassel
    t_rings = []
    for s in range(5):
        t = s / 4.0
        yy = 0.865 - t * 0.22
        zz = -0.026 - t * 0.04
        rad = 0.009 + 0.013 * math.sin(t * math.pi * 0.85)
        t_rings.append(circle_ring(yy, rad, rad, 8, cz=zz))
    add_lofted_rings(bm, t_rings, mat_idx=3)

    finalize_and_export(obj, mesh, bm, out_path)


def build_soldier_greatsword(out_path: str):
    """Build ally crimson heavy swordsman's broad steel & gold greatsword."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("SoldierGreatswordMesh")
    obj = bpy.data.objects.new("SoldierGreatsword", mesh)
    bpy.context.collection.objects.link(obj)

    mat_blade = make_pbr_mat(
        "GreatswordSteel",
        (0.86, 0.90, 0.96, 1.0),
        metallic=0.96,
        roughness=0.16,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.35,
    )
    mat_spine = make_pbr_mat(
        "GreatswordDarkSpine",
        (0.32, 0.36, 0.44, 1.0),
        metallic=0.92,
        roughness=0.24,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_gold = make_pbr_mat(
        "GreatswordGold",
        (0.90, 0.66, 0.18, 1.0),
        metallic=0.96,
        roughness=0.20,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_wrap = make_pbr_mat(
        "GreatswordCrimsonGrip",
        (0.46, 0.06, 0.10, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_blade, mat_spine, mat_gold, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Gold pommel (-0.27m .. -0.21m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.270, 0.010, 0.012, 10),
            circle_ring(-0.240, 0.025, 0.029, 10),
            circle_ring(-0.210, 0.016, 0.020, 10),
        ],
        mat_idx=2,
    )

    # 2. Two-handed crimson leather grip (-0.21m .. +0.10m)
    grip_rings = []
    for i in range(11):
        t = i / 10.0
        yy = -0.210 + t * 0.310
        ripple = 1.0 + 0.06 * math.sin(t * math.pi * 8.0)
        grip_rings.append(circle_ring(yy, 0.014 * ripple, 0.019 * ripple, 10))
    add_lofted_rings(bm, grip_rings, mat_idx=3)

    # 3. Wide gold crossguard (+0.10m .. +0.15m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.100, 0.018, 0.056, 10),
            circle_ring(0.125, 0.022, 0.125, 10),
            circle_ring(0.150, 0.016, 0.095, 10),
        ],
        mat_idx=2,
    )

    # 4. Heavy broad greatsword blade (+0.145m .. +1.06m)
    edge_rings, spine_rings = [], []
    for i in range(10):
        t = i / 9.0
        yy = 0.145 + t * 0.915
        if t < 0.80:
            u = t / 0.80
            we = 0.064 * (1.0 - 0.14 * u)
            ws = 0.034 * (1.0 - 0.18 * u)
            ht = 0.014 * (1.0 - 0.20 * u)
        else:
            u = (t - 0.80) / 0.20
            we = 0.055 * (1.0 - 0.94 * (u ** 1.25))
            ws = 0.028 * (1.0 - 0.92 * (u ** 1.25))
            ht = 0.011 * (1.0 - 0.84 * (u ** 1.25))
        edge_rings.append(diamond_ring(yy, max(0.0014, ht * 0.58), max(0.003, we)))
        spine_rings.append(diamond_ring(yy, max(0.0020, ht), max(0.002, ws)))
    add_lofted_rings(bm, edge_rings, mat_idx=0)
    add_lofted_rings(bm, spine_rings, mat_idx=1)

    finalize_and_export(obj, mesh, bm, out_path)


def build_soldier_lance(out_path: str):
    """Build ally heavy cavalry trooper's fluted silver-steel jousting lance."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("SoldierLanceMesh")
    obj = bpy.data.objects.new("SoldierLance", mesh)
    bpy.context.collection.objects.link(obj)

    mat_silver = make_pbr_mat(
        "SoldierLanceSilver",
        (0.86, 0.91, 0.97, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.35,
    )
    mat_blue = make_pbr_mat(
        "SoldierLanceCobalt",
        (0.14, 0.36, 0.80, 1.0),
        metallic=0.84,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.28,
    )
    mat_wrap = make_pbr_mat(
        "SoldierLanceGrip",
        (0.10, 0.16, 0.32, 1.0),
        metallic=0.0,
        roughness=0.72,
    )
    for m in (mat_silver, mat_blue, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Rear shaft + pommel (-0.66m .. +0.10m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.660, 0.005, 0.005, 10),
            circle_ring(-0.620, 0.023, 0.023, 10),
            circle_ring(-0.580, 0.016, 0.016, 10),
            circle_ring(-0.100, 0.017, 0.017, 10),
        ],
        mat_idx=0,
    )
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.100, 0.018, 0.018, 10),
            circle_ring(0.100, 0.018, 0.018, 10),
        ],
        mat_idx=2,
    )

    # 2. Flared silver & cobalt vamplate handguard (+0.10m .. +0.38m)
    add_lofted_rings(
        bm,
        [
            circle_ring(0.100, 0.020, 0.020, 14),
            circle_ring(0.145, 0.072, 0.072, 14),
            circle_ring(0.240, 0.050, 0.050, 14),
            circle_ring(0.380, 0.028, 0.028, 14),
        ],
        mat_idx=0,
    )
    add_lofted_rings(
        bm,
        [
            circle_ring(0.138, 0.075, 0.075, 14),
            circle_ring(0.158, 0.076, 0.076, 14),
        ],
        mat_idx=1,
    )

    # 3. Long tapered steel lance tip (+0.38m .. +1.38m)
    add_lofted_rings(
        bm,
        [
            diamond_ring(0.380, 0.032, 0.032),
            diamond_ring(0.750, 0.024, 0.024),
            diamond_ring(1.120, 0.014, 0.014),
            diamond_ring(1.380, 0.002, 0.002),
        ],
        mat_idx=0,
    )

    finalize_and_export(obj, mesh, bm, out_path)


def build_soldier_longbow(out_path: str):
    """Build ally emerald ranger's wood-and-emerald-steel recurve bow."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)

    mesh = bpy.data.meshes.new("SoldierLongbowMesh")
    obj = bpy.data.objects.new("SoldierLongbow", mesh)
    bpy.context.collection.objects.link(obj)

    mat_wood = make_pbr_mat(
        "LongbowDarkWood",
        (0.26, 0.16, 0.09, 1.0),
        metallic=0.0,
        roughness=0.68,
    )
    mat_emerald = make_pbr_mat(
        "LongbowEmeraldSteel",
        (0.10, 0.56, 0.34, 1.0),
        metallic=0.84,
        roughness=0.22,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.30,
    )
    mat_silver = make_pbr_mat(
        "LongbowSilverTip",
        (0.84, 0.90, 0.96, 1.0),
        metallic=0.96,
        roughness=0.17,
        norm_img=norm_img,
        rough_img=rough_img,
        normal_strength=0.32,
    )
    mat_string = make_pbr_mat(
        "LongbowString",
        (0.16, 0.92, 0.58, 1.0),
        metallic=0.05,
        roughness=0.08,
        emission_color=(0.14, 0.94, 0.56, 1.0),
        emission_strength=0.95,
    )
    for m in (mat_wood, mat_emerald, mat_silver, mat_string):
        mesh.materials.append(m)

    bm = bmesh.new()

    # 1. Grip riser (-0.08m .. +0.08m)
    add_lofted_rings(
        bm,
        [
            circle_ring(-0.080, 0.015, 0.020, 10),
            circle_ring(0.0, 0.017, 0.024, 10),
            circle_ring(0.080, 0.015, 0.020, 10),
        ],
        mat_idx=1,
    )

    # 2. Symmetrical recurve wooden limbs + silver tips
    for side in (1.0, -1.0):
        limb_rings = []
        for i in range(13):
            t = i / 12.0
            yy = side * (0.085 + t * 0.595)
            zz = 0.020 * math.sin(t * math.pi * 0.65) - 0.220 * (t ** 1.45) + 0.045 * (max(0.0, t - 0.70) / 0.30) ** 1.6
            wx = 0.015 * (1.0 - 0.66 * (t ** 1.2))
            wz = 0.022 * (1.0 - 0.60 * (t ** 1.15))
            limb_rings.append([
                Vector((wx, yy, zz)),
                Vector((0.0, yy, zz + wz)),
                Vector((-wx, yy, zz)),
                Vector((0.0, yy, zz - wz * 0.75)),
            ])
        add_lofted_rings(bm, limb_rings, mat_idx=0)

        tip_y = side * 0.680
        tip_z = -0.165
        add_lofted_rings(
            bm,
            [
                circle_ring(tip_y - side * 0.02, 0.008, 0.010, 8, cz=tip_z + 0.006),
                circle_ring(tip_y + side * 0.03, 0.003, 0.004, 8, cz=tip_z + 0.020),
            ],
            mat_idx=2,
        )

    # 3. Taut bowstring along -Z
    s_rings = [circle_ring((-1.0 + 2.0 * (i / 6.0)) * 0.665, 0.004, 0.004, 6, cz=-0.172) for i in range(7)]
    add_lofted_rings(bm, s_rings, mat_idx=3)

    finalize_and_export(obj, mesh, bm, out_path)


def build_enemy_axe(out_path: str):
    """Build enemy orc/goblin warrior's dark bearded iron battleaxe."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)
    mesh = bpy.data.meshes.new("EnemyAxeMesh")
    obj = bpy.data.objects.new("EnemyAxe", mesh)
    bpy.context.collection.objects.link(obj)

    mat_iron = make_pbr_mat("EnemyAxeIron", (0.28, 0.30, 0.34, 1.0), 0.92, 0.26, norm_img, rough_img, 0.38)
    mat_edge = make_pbr_mat("EnemyAxeEdge", (0.72, 0.75, 0.80, 1.0), 0.96, 0.16, norm_img, rough_img, 0.32)
    mat_wood = make_pbr_mat("EnemyAxeWood", (0.18, 0.11, 0.07, 1.0), 0.0, 0.78)
    mat_crimson = make_pbr_mat("EnemyAxeWrap", (0.42, 0.06, 0.08, 1.0), 0.0, 0.76)
    for m in (mat_iron, mat_edge, mat_wood, mat_crimson):
        mesh.materials.append(m)

    bm = bmesh.new()
    # Shaft + iron spike pommel
    add_lofted_rings(bm, [circle_ring(-0.22, 0.015, 0.015, 10), circle_ring(0.54, 0.018, 0.018, 10)], mat_idx=2)
    add_lofted_rings(bm, [circle_ring(-0.14, 0.018, 0.018, 10), circle_ring(0.08, 0.019, 0.019, 10)], mat_idx=3)
    add_lofted_rings(bm, [circle_ring(-0.22, 0.018, 0.018, 8), circle_ring(-0.34, 0.002, 0.002, 8)], mat_idx=0)
    # Socket head + top spike
    add_lofted_rings(bm, [circle_ring(0.46, 0.028, 0.032, 8), circle_ring(0.62, 0.026, 0.030, 8)], mat_idx=0)
    add_lofted_rings(bm, [diamond_ring(0.61, 0.012, 0.018), diamond_ring(0.78, 0.002, 0.002)], mat_idx=1)
    # Curved bearded axe blade (+Z) & back spike (-Z)
    axe_body = [
        [Vector((0.014, 0.45, 0.02)), Vector((0.014, 0.60, 0.02)), Vector((-0.014, 0.60, 0.02)), Vector((-0.014, 0.45, 0.02))],
        [Vector((0.010, 0.39, 0.14)), Vector((0.010, 0.64, 0.14)), Vector((-0.010, 0.64, 0.14)), Vector((-0.010, 0.39, 0.14))],
    ]
    add_lofted_rings(bm, axe_body, mat_idx=0)
    axe_edge = [
        [Vector((0.010, 0.39, 0.14)), Vector((0.010, 0.64, 0.14)), Vector((-0.010, 0.64, 0.14)), Vector((-0.010, 0.39, 0.14))],
        [Vector((0.002, 0.32, 0.22)), Vector((0.002, 0.68, 0.21)), Vector((-0.002, 0.68, 0.21)), Vector((-0.002, 0.32, 0.22))],
    ]
    add_lofted_rings(bm, axe_edge, mat_idx=1)
    add_lofted_rings(bm, [
        [Vector((0.009, 0.50, -0.02)), Vector((0.009, 0.57, -0.02)), Vector((-0.009, 0.57, -0.02)), Vector((-0.009, 0.50, -0.02))],
        [Vector((0.002, 0.54, -0.14)), Vector((0.002, 0.56, -0.14)), Vector((-0.002, 0.56, -0.14)), Vector((-0.002, 0.54, -0.14))],
    ], mat_idx=0)
    finalize_and_export(obj, mesh, bm, out_path)


def build_enemy_spiked_shield(out_path: str):
    """Build enemy spiked dark-iron war shield with crimson warpaint sigil."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)
    mesh = bpy.data.meshes.new("EnemySpikedShieldMesh")
    obj = bpy.data.objects.new("EnemySpikedShield", mesh)
    bpy.context.collection.objects.link(obj)

    mat_iron = make_pbr_mat("EnemyShieldIron", (0.24, 0.26, 0.30, 1.0), 0.90, 0.28, norm_img, rough_img, 0.40)
    mat_rim = make_pbr_mat("EnemyShieldRim", (0.58, 0.62, 0.68, 1.0), 0.95, 0.20, norm_img, rough_img, 0.34)
    mat_crimson = make_pbr_mat("EnemyShieldSigil", (0.52, 0.06, 0.08, 1.0), 0.20, 0.52)
    for m in (mat_iron, mat_rim, mat_crimson):
        mesh.materials.append(m)

    bm = bmesh.new()
    # Slightly domed circular iron buckler/warshield in XY plane (+Z outward)
    rings = []
    segs = 16
    for r_i, (rad, zz) in enumerate([(0.05, 0.06), (0.16, 0.045), (0.26, 0.02), (0.29, 0.0), (0.29, -0.025)]):
        ring = []
        for s in range(segs):
            a = (2.0 * math.pi * s) / segs
            ring.append(Vector((math.cos(a) * rad, math.sin(a) * rad, zz)))
        rings.append(ring)
    add_lofted_rings(bm, rings, mat_idx=0)
    # Central iron spike boss
    boss = [
        [Vector((math.cos(2 * math.pi * i / 8) * 0.065, math.sin(2 * math.pi * i / 8) * 0.065, 0.055)) for i in range(8)],
        [Vector((math.cos(2 * math.pi * i / 8) * 0.015, math.sin(2 * math.pi * i / 8) * 0.015, 0.155)) for i in range(8)],
        [Vector((math.cos(2 * math.pi * i / 8) * 0.002, math.sin(2 * math.pi * i / 8) * 0.002, 0.195)) for i in range(8)],
    ]
    add_lofted_rings(bm, boss, mat_idx=1)
    # 8 rim spikes
    for k in range(8):
        a = (2.0 * math.pi * k) / 8.0
        ca, sa = math.cos(a), math.sin(a)
        sp_base = [
            Vector((ca * 0.28 + sa * 0.016, sa * 0.28 - ca * 0.016, 0.0)),
            Vector((ca * 0.28, sa * 0.28, 0.016)),
            Vector((ca * 0.28 - sa * 0.016, sa * 0.28 + ca * 0.016, 0.0)),
            Vector((ca * 0.28, sa * 0.28, -0.016)),
        ]
        sp_tip = [
            Vector((ca * 0.36 + sa * 0.002, sa * 0.36 - ca * 0.002, 0.005)),
            Vector((ca * 0.36, sa * 0.36, 0.007)),
            Vector((ca * 0.36 - sa * 0.002, sa * 0.36 + ca * 0.002, 0.005)),
            Vector((ca * 0.36, sa * 0.36, 0.003)),
        ]
        add_lofted_rings(bm, [sp_base, sp_tip], mat_idx=1)
    # Crimson warpaint cross bands
    add_lofted_rings(bm, [
        [Vector((-0.025, -0.22, 0.032)), Vector((0.025, -0.22, 0.032)), Vector((0.025, 0.22, 0.032)), Vector((-0.025, 0.22, 0.032))],
        [Vector((-0.020, -0.22, 0.046)), Vector((0.020, -0.22, 0.046)), Vector((0.020, 0.22, 0.046)), Vector((-0.020, 0.22, 0.046))],
    ], mat_idx=2)
    finalize_and_export(obj, mesh, bm, out_path)


def build_enemy_jagged_halberd(out_path: str):
    """Build enemy serrated dark-iron polearm / goblin halberd."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)
    mesh = bpy.data.meshes.new("EnemyHalberdMesh")
    obj = bpy.data.objects.new("EnemyHalberd", mesh)
    bpy.context.collection.objects.link(obj)
    mat_iron = make_pbr_mat("EnemyHalbIron", (0.28, 0.30, 0.33, 1.0), 0.92, 0.26, norm_img, rough_img, 0.36)
    mat_edge = make_pbr_mat("EnemyHalbEdge", (0.76, 0.79, 0.84, 1.0), 0.96, 0.16, norm_img, rough_img, 0.30)
    mat_wood = make_pbr_mat("EnemyHalbWood", (0.17, 0.11, 0.07, 1.0), 0.0, 0.78)
    for m in (mat_iron, mat_edge, mat_wood):
        mesh.materials.append(m)

    bm = bmesh.new()
    add_lofted_rings(bm, [circle_ring(-0.75, 0.015, 0.015, 10), circle_ring(0.86, 0.017, 0.017, 10)], mat_idx=2)
    add_lofted_rings(bm, [circle_ring(0.82, 0.022, 0.022, 10), circle_ring(0.95, 0.022, 0.022, 10)], mat_idx=0)
    add_lofted_rings(bm, [diamond_ring(0.94, 0.014, 0.026), diamond_ring(1.12, 0.016, 0.044), diamond_ring(1.36, 0.002, 0.003)], mat_idx=1)
    add_lofted_rings(bm, [
        [Vector((0.010, 0.88, 0.016)), Vector((0.010, 1.06, 0.016)), Vector((-0.010, 1.06, 0.016)), Vector((-0.010, 0.88, 0.016))],
        [Vector((0.003, 0.82, 0.155)), Vector((0.003, 1.14, 0.150)), Vector((-0.003, 1.14, 0.150)), Vector((-0.003, 0.82, 0.155))],
    ], mat_idx=1)
    finalize_and_export(obj, mesh, bm, out_path)


def build_enemy_blackiron_greatsword(out_path: str):
    """Build enemy notched black-iron executioner greatsword."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)
    mesh = bpy.data.meshes.new("EnemyGreatswordMesh")
    obj = bpy.data.objects.new("EnemyGreatsword", mesh)
    bpy.context.collection.objects.link(obj)
    mat_iron = make_pbr_mat("BlackIron", (0.22, 0.24, 0.28, 1.0), 0.92, 0.26, norm_img, rough_img, 0.38)
    mat_edge = make_pbr_mat("BlackIronEdge", (0.74, 0.78, 0.83, 1.0), 0.96, 0.16, norm_img, rough_img, 0.32)
    mat_wrap = make_pbr_mat("BlackIronWrap", (0.28, 0.05, 0.07, 1.0), 0.0, 0.74)
    for m in (mat_iron, mat_edge, mat_wrap):
        mesh.materials.append(m)

    bm = bmesh.new()
    add_lofted_rings(bm, [circle_ring(-0.26, 0.022, 0.026, 8), circle_ring(-0.20, 0.015, 0.018, 8)], mat_idx=0)
    add_lofted_rings(bm, [circle_ring(-0.20, 0.014, 0.018, 8), circle_ring(0.11, 0.015, 0.019, 8)], mat_idx=2)
    add_lofted_rings(bm, [circle_ring(0.10, 0.020, 0.115, 8), circle_ring(0.14, 0.018, 0.135, 8)], mat_idx=0)
    blade = [diamond_ring(0.14 + (i / 8.0) * 0.96, 0.008 * (1 - i * 0.09), 0.058 * (1 - i * 0.08)) for i in range(9)]
    blade[-1] = diamond_ring(1.12, 0.002, 0.003)
    add_lofted_rings(bm, blade, mat_idx=1)
    finalize_and_export(obj, mesh, bm, out_path)


def build_enemy_dread_lance(out_path: str):
    """Build enemy obsidian-steel jagged cavalry lance."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)
    mesh = bpy.data.meshes.new("EnemyDreadLanceMesh")
    obj = bpy.data.objects.new("EnemyDreadLance", mesh)
    bpy.context.collection.objects.link(obj)
    mat_iron = make_pbr_mat("DreadIron", (0.22, 0.22, 0.26, 1.0), 0.92, 0.25, norm_img, rough_img, 0.36)
    mat_edge = make_pbr_mat("DreadEdge", (0.75, 0.78, 0.84, 1.0), 0.96, 0.16, norm_img, rough_img, 0.30)
    mat_crimson = make_pbr_mat("DreadCrimson", (0.48, 0.07, 0.09, 1.0), 0.0, 0.72)
    for m in (mat_iron, mat_edge, mat_crimson):
        mesh.materials.append(m)

    bm = bmesh.new()
    add_lofted_rings(bm, [circle_ring(-0.68, 0.015, 0.015, 10), circle_ring(0.10, 0.018, 0.018, 10)], mat_idx=2)
    add_lofted_rings(bm, [circle_ring(0.10, 0.022, 0.022, 12), circle_ring(0.16, 0.076, 0.076, 12), circle_ring(0.36, 0.032, 0.032, 12)], mat_idx=0)
    add_lofted_rings(bm, [diamond_ring(0.36, 0.034, 0.034), diamond_ring(0.86, 0.022, 0.022), diamond_ring(1.42, 0.002, 0.002)], mat_idx=1)
    finalize_and_export(obj, mesh, bm, out_path)


def build_enemy_dark_crossbow(out_path: str):
    """Build enemy shadow dark-iron recurve warbow/crossbow."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)
    mesh = bpy.data.meshes.new("EnemyDarkBowMesh")
    obj = bpy.data.objects.new("EnemyDarkBow", mesh)
    bpy.context.collection.objects.link(obj)
    mat_wood = make_pbr_mat("DarkBowWood", (0.14, 0.10, 0.12, 1.0), 0.0, 0.72)
    mat_iron = make_pbr_mat("DarkBowIron", (0.34, 0.36, 0.42, 1.0), 0.90, 0.24, norm_img, rough_img, 0.34)
    mat_string = make_pbr_mat("DarkBowString", (0.76, 0.24, 0.46, 1.0), 0.05, 0.20, emission_color=(0.72, 0.14, 0.44, 1.0), emission_strength=0.65)
    for m in (mat_wood, mat_iron, mat_string):
        mesh.materials.append(m)

    bm = bmesh.new()
    add_lofted_rings(bm, [circle_ring(-0.08, 0.016, 0.022, 8), circle_ring(0.08, 0.016, 0.022, 8)], mat_idx=1)
    for side in (1.0, -1.0):
        limb_rings = []
        for i in range(11):
            t = i / 10.0
            yy = side * (0.085 + t * 0.56)
            zz = 0.018 * math.sin(t * math.pi * 0.65) - 0.20 * (t ** 1.4)
            wx = 0.015 * (1.0 - 0.62 * t)
            wz = 0.022 * (1.0 - 0.58 * t)
            limb_rings.append([Vector((wx, yy, zz)), Vector((0, yy, zz + wz)), Vector((-wx, yy, zz)), Vector((0, yy, zz - wz * 0.75))])
        add_lofted_rings(bm, limb_rings, mat_idx=0)
    add_lofted_rings(bm, [circle_ring((-1.0 + 2.0 * (i / 6.0)) * 0.63, 0.004, 0.004, 6, cz=-0.185) for i in range(7)], mat_idx=2)
    finalize_and_export(obj, mesh, bm, out_path)


def build_enemy_demon_greatsword(out_path: str):
    """Build enemy boss's massive abyssal runeblade greatsword."""
    reset_scene()
    norm_img, rough_img = create_brushed_metal_maps(256)
    mesh = bpy.data.meshes.new("EnemyDemonSwordMesh")
    obj = bpy.data.objects.new("EnemyDemonSword", mesh)
    bpy.context.collection.objects.link(obj)
    mat_iron = make_pbr_mat("DemonDarkIron", (0.20, 0.20, 0.24, 1.0), 0.92, 0.24, norm_img, rough_img, 0.40)
    mat_edge = make_pbr_mat("DemonSteelEdge", (0.76, 0.78, 0.84, 1.0), 0.96, 0.16, norm_img, rough_img, 0.32)
    mat_ember = make_pbr_mat("DemonEmberRune", (0.90, 0.16, 0.12, 1.0), 0.05, 0.15, emission_color=(0.95, 0.18, 0.10, 1.0), emission_strength=1.3)
    for m in (mat_iron, mat_edge, mat_ember):
        mesh.materials.append(m)

    bm = bmesh.new()
    add_lofted_rings(bm, [circle_ring(-0.30, 0.026, 0.032, 8), circle_ring(-0.22, 0.016, 0.020, 8)], mat_idx=0)
    add_lofted_rings(bm, [circle_ring(-0.22, 0.015, 0.020, 8), circle_ring(0.12, 0.017, 0.022, 8)], mat_idx=0)
    # Winged spiked crossguard
    add_lofted_rings(bm, [circle_ring(0.10, 0.024, 0.16, 8), circle_ring(0.16, 0.020, 0.19, 8)], mat_idx=0)
    # Broad jagged edge + inner glowing fuller
    edge_r = [diamond_ring(0.16 + (i / 9.0) * 1.10, 0.012 * (1 - i * 0.07), 0.078 * (1 - i * 0.07)) for i in range(10)]
    edge_r[-1] = diamond_ring(1.30, 0.002, 0.003)
    add_lofted_rings(bm, edge_r, mat_idx=1)
    core_r = [diamond_ring(0.20 + (i / 7.0) * 0.85, 0.015 * (1 - i * 0.08), 0.022 * (1 - i * 0.08)) for i in range(8)]
    add_lofted_rings(bm, core_r, mat_idx=2)
    finalize_and_export(obj, mesh, bm, out_path)


def main():
    build_valkyrie_spear(os.path.join(OUT_DIR, "valkyrie_spear.glb"))
    build_valkyrie_shield(os.path.join(OUT_DIR, "valkyrie_shield.glb"))
    build_samurai_katana(os.path.join(OUT_DIR, "samurai_katana.glb"))
    build_samurai_saya(os.path.join(OUT_DIR, "samurai_saya.glb"))
    build_frost_greatsword(os.path.join(OUT_DIR, "frost_greatsword.glb"))
    build_assassin_dagger(os.path.join(OUT_DIR, "assassin_dagger.glb"))
    build_mage_staff(os.path.join(OUT_DIR, "mage_staff.glb"))
    build_priest_staff(os.path.join(OUT_DIR, "priest_staff.glb"))
    build_dancer_chakram(os.path.join(OUT_DIR, "dancer_chakram.glb"))
    build_archer_bow(os.path.join(OUT_DIR, "archer_bow.glb"))
    build_gunner_cannon(os.path.join(OUT_DIR, "gunner_cannon.glb"))
    build_knight_lance(os.path.join(OUT_DIR, "knight_lance.glb"))
    build_knight_shield(os.path.join(OUT_DIR, "knight_shield.glb"))
    build_soldier_shortsword(os.path.join(OUT_DIR, "soldier_shortsword.glb"))
    build_soldier_kite_shield(os.path.join(OUT_DIR, "soldier_kite_shield.glb"))
    build_soldier_halberd(os.path.join(OUT_DIR, "soldier_halberd.glb"))
    build_soldier_greatsword(os.path.join(OUT_DIR, "soldier_greatsword.glb"))
    build_soldier_lance(os.path.join(OUT_DIR, "soldier_lance.glb"))
    build_soldier_longbow(os.path.join(OUT_DIR, "soldier_longbow.glb"))
    build_enemy_axe(os.path.join(OUT_DIR, "enemy_axe.glb"))
    build_enemy_spiked_shield(os.path.join(OUT_DIR, "enemy_spiked_shield.glb"))
    build_enemy_jagged_halberd(os.path.join(OUT_DIR, "enemy_jagged_halberd.glb"))
    build_enemy_blackiron_greatsword(os.path.join(OUT_DIR, "enemy_blackiron_greatsword.glb"))
    build_enemy_dread_lance(os.path.join(OUT_DIR, "enemy_dread_lance.glb"))
    build_enemy_dark_crossbow(os.path.join(OUT_DIR, "enemy_dark_crossbow.glb"))
    build_enemy_demon_greatsword(os.path.join(OUT_DIR, "enemy_demon_greatsword.glb"))


if __name__ == "__main__":
    main()
