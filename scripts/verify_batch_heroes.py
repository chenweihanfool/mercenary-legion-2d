"""Batch calibration & headless Blender Cycles verification for 4 heroes:
  - hero_frost    (blade_melee + frost_greatsword.glb)
  - hero_assassin (dual_blade  + assassin_dagger.glb x2)
  - hero_mage     (caster      + mage_staff.glb)
  - hero_priest   (caster      + priest_staff.glb)

Matches ThreeGltfRegistry.retargetClip() and Three.js intrinsic XYZ Euler (Rx @ Ry @ Rz) 1:1.

Usage:
  D:\Blender\blender.exe --background --python scripts/verify_batch_heroes.py -- --solve
  D:\Blender\blender.exe --background --python scripts/verify_batch_heroes.py -- --render <out_dir>
"""

import json
import math
import os
import sys
import bpy
from mathutils import Matrix, Vector

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS_DIR = os.path.join(ROOT_DIR, "public", "assets", "models")
ANIMS_DIR = os.path.join(MODELS_DIR, "anims")
WEAPONS_DIR = os.path.join(MODELS_DIR, "weapons")

# Desired world-space weapon axes in Idle@0 (+X=left, -Y=forward, +Z=up):
# - blade_dir: direction weapon +Y (blade/staff length) points
# - edge_dir:  direction weapon +Z (cutting edge / guard flare / staff face) points
HERO_CONFIGS = {
    "hero_frost": {
        "hero_glb": os.path.join(MODELS_DIR, "hero_frost.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_blade_melee.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "frost_greatsword.glb"),
                "url": "/assets/models/weapons/frost_greatsword.glb",
                "blade_dir": (-0.28, -0.78, 0.56),  # forward, angled up & slightly outward
                "edge_dir": (0.10, -0.58, -0.81),   # forward-downward cutting edge
                "palm_offset": (0.0, -0.025, -0.015),
                "scale": 0.96,
            }
        ],
        "specs": None,
    },
    "hero_assassin": {
        "hero_glb": os.path.join(MODELS_DIR, "hero_assassin.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_dual_blade.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "assassin_dagger.glb"),
                "url": "/assets/models/weapons/assassin_dagger.glb",
                "blade_dir": (-0.48, -0.76, 0.44),
                "edge_dir": (-0.65, -0.48, 0.59),
                "palm_offset": (-0.012, -0.028, -0.008),
                "scale": 0.90,
            },
            {
                "bone": "LeftHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "assassin_dagger.glb"),
                "url": "/assets/models/weapons/assassin_dagger.glb",
                "blade_dir": (0.48, -0.76, 0.44),
                "edge_dir": (0.65, -0.48, 0.59),
                "palm_offset": (0.018, -0.028, -0.008),
                "scale": 0.90,
            },
        ],
        "specs": None,
    },
    "hero_mage": {
        "hero_glb": os.path.join(MODELS_DIR, "hero_mage.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_caster.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "mage_staff.glb"),
                "url": "/assets/models/weapons/mage_staff.glb",
                "blade_dir": (0.06, -0.32, 0.94),
                "edge_dir": (0.0, -0.95, -0.32),
                "palm_offset": (-0.014, -0.044, -0.030),
                "scale": 0.88,
            }
        ],
        "specs": None,
    },
    "hero_priest": {
        "hero_glb": os.path.join(MODELS_DIR, "hero_priest.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_caster.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "priest_staff.glb"),
                "url": "/assets/models/weapons/priest_staff.glb",
                "blade_dir": (0.06, -0.32, 0.94),
                "edge_dir": (0.0, -0.95, -0.32),
                "palm_offset": (-0.014, -0.044, -0.030),
                "scale": 0.88,
            }
        ],
        "specs": None,
    },
}


def import_single_mesh(filepath: str) -> bpy.types.Object:
    prev = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=filepath)
    added = [o for o in bpy.data.objects if o not in prev and o.type == "MESH"]
    return added[0]


def attach_in_gltf_bone_space(arm_obj: bpy.types.Object, weapon_obj: bpy.types.Object, spec: dict):
    pb = arm_obj.pose.bones[spec["bone"]]
    m_bone = arm_obj.matrix_world @ pb.matrix
    bone_scale = m_bone.to_scale().x
    inv_bone_scale = 1.0 / bone_scale if bone_scale > 1e-6 else 1.0

    rx, ry, rz = spec["rotation"]
    m_meter = Matrix.Scale(inv_bone_scale, 4)
    m_pos = Matrix.Translation(Vector(spec["position"]))
    # Three.js default Euler('XYZ') is intrinsic XYZ: Rx @ Ry @ Rz
    m_rot = (
        Matrix.Rotation(rx, 4, "X")
        @ Matrix.Rotation(ry, 4, "Y")
        @ Matrix.Rotation(rz, 4, "Z")
    )
    m_scl = Matrix.Scale(spec["scale"], 4)
    m_z2y = Matrix.Rotation(math.radians(-90.0), 4, "X")
    weapon_obj.matrix_world = m_bone @ m_meter @ m_pos @ m_rot @ m_scl @ m_z2y


def build_world_rest_rotations(arm_obj: bpy.types.Object) -> dict[str, Matrix]:
    arm_rot = arm_obj.matrix_world.to_3x3().normalized()
    return {
        b.name: (arm_rot @ b.matrix_local.to_3x3()).normalized()
        for b in arm_obj.data.bones
    }


def retarget_pose(src_arm: bpy.types.Object, dst_arm: bpy.types.Object):
    """Apply src_arm's world pose deltas onto dst_arm (matching ThreeGltfRegistry.retargetClip)."""
    rest_src = build_world_rest_rotations(src_arm)
    rest_dst = build_world_rest_rotations(dst_arm)
    src_world_rot = src_arm.matrix_world.to_3x3().normalized()
    dst_world_rot = dst_arm.matrix_world.to_3x3().normalized()

    for pb in dst_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    ordered = []
    visited = set()

    def visit(b: bpy.types.Bone):
        if b.name in visited:
            return
        if b.parent:
            visit(b.parent)
        visited.add(b.name)
        ordered.append(b.name)

    for b in dst_arm.data.bones:
        visit(b)

    accum_dst_world: dict[str, Matrix] = {}
    for bname in ordered:
        pb_dst = dst_arm.pose.bones.get(bname)
        pb_src = src_arm.pose.bones.get(bname)
        if not pb_dst or not pb_src:
            continue

        src_posed_world = (src_world_rot @ pb_src.matrix.to_3x3()).normalized()
        delta_world = src_posed_world @ rest_src[bname].inverted()
        r_target_world = delta_world @ rest_dst[bname]

        parent_name = pb_dst.parent.name if pb_dst.parent else None
        r_parent_world = accum_dst_world.get(parent_name, dst_world_rot)
        r_parent_rest = rest_dst[parent_name] if parent_name and parent_name in rest_dst else dst_world_rot
        r_rest_rel = r_parent_rest.inverted() @ rest_dst[bname]

        pb_dst.rotation_quaternion = (
            r_rest_rel.inverted() @ r_parent_world.inverted() @ r_target_world
        ).to_quaternion()
        accum_dst_world[bname] = r_target_world

    pb_src_hips = src_arm.pose.bones.get("Hips")
    pb_dst_hips = dst_arm.pose.bones.get("Hips")
    if pb_src_hips and pb_dst_hips:
        src_hips_rest_pos = (src_arm.matrix_world @ src_arm.data.bones["Hips"].matrix_local).to_translation()
        src_hips_posed_pos = (src_arm.matrix_world @ pb_src_hips.matrix).to_translation()
        dst_hips_rest_pos = (dst_arm.matrix_world @ dst_arm.data.bones["Hips"].matrix_local).to_translation()

        hip_ratio = (
            dst_hips_rest_pos.z / src_hips_rest_pos.z
            if src_hips_rest_pos.z > 0.05 and dst_hips_rest_pos.z > 0.05
            else 1.0
        )
        world_delta = (src_hips_posed_pos - src_hips_rest_pos) * hip_ratio
        dst_hips_rest_mat = dst_arm.matrix_world @ dst_arm.data.bones["Hips"].matrix_local
        pb_dst_hips.location = dst_hips_rest_mat.to_3x3().inverted() @ world_delta


def setup_posed_hero(hero_glb: str, pack_glb: str, action_name: str, frame: int) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=hero_glb)
    dst_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    if dst_arm.animation_data:
        dst_arm.animation_data.action = None
        for tr in list(dst_arm.animation_data.nla_tracks):
            dst_arm.animation_data.nla_tracks.remove(tr)

    prev_objs = set(bpy.data.objects)
    prev_acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=pack_glb)
    new_objs = [o for o in bpy.data.objects if o not in prev_objs]
    new_acts = [a for a in bpy.data.actions if a not in prev_acts]
    src_arm = next(o for o in new_objs if o.type == "ARMATURE")

    target_act = next(a for a in new_acts if a.name.startswith(action_name))
    if src_arm.animation_data is None:
        src_arm.animation_data_create()
    for tr in list(src_arm.animation_data.nla_tracks):
        src_arm.animation_data.nla_tracks.remove(tr)
    src_arm.animation_data.action = target_act
    if hasattr(target_act, "slots") and len(target_act.slots) > 0:
        src_arm.animation_data.action_slot = target_act.slots[0]

    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()

    retarget_pose(src_arm, dst_arm)
    for o in new_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()
    return dst_arm


def get_posed_bone_mesh_centroid(arm_obj: bpy.types.Object, bone_name: str) -> Vector | None:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh_objs = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm_obj]
    if not mesh_objs:
        mesh_objs = [o for o in bpy.data.objects if o.type == "MESH"]
    total_w = 0.0
    weighted_pos = Vector((0.0, 0.0, 0.0))
    for obj in mesh_objs:
        vg = obj.vertex_groups.get(bone_name)
        if not vg:
            continue
        vg_idx = vg.index
        eval_obj = obj.evaluated_get(depsgraph)
        eval_mesh = eval_obj.to_mesh()
        for v in eval_mesh.vertices:
            for g in v.groups:
                if g.group == vg_idx and g.weight > 0.35:
                    w = g.weight
                    weighted_pos += (eval_obj.matrix_world @ v.co) * w
                    total_w += w
                    break
        eval_obj.to_mesh_clear()
    if total_w > 1e-4:
        return weighted_pos / total_w
    return None


def get_mesh_z_bounds(arm_obj: bpy.types.Object) -> tuple[float, float]:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    min_z, max_z = 1e9, -1e9
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        eval_mesh = eval_obj.to_mesh()
        for v in eval_mesh.vertices:
            wz = (eval_obj.matrix_world @ v.co).z
            if wz < min_z:
                min_z = wz
            if wz > max_z:
                max_z = wz
        eval_obj.to_mesh_clear()
    return min_z, max_z


def solve_hero_sockets(hero_id: str, cfg: dict) -> dict:
    arm_obj = setup_posed_hero(cfg["hero_glb"], cfg["pack_glb"], "Idle", 0)
    min_z, max_z = get_mesh_z_bounds(arm_obj)
    head_z = (arm_obj.matrix_world @ arm_obj.pose.bones["Head"].matrix).to_translation().z
    results = []

    m_rx90 = Matrix.Rotation(math.radians(90.0), 3, "X")
    for aim in cfg["aims"]:
        bone_name = aim["bone"]
        pb = arm_obj.pose.bones[bone_name]
        m_bone = arm_obj.matrix_world @ pb.matrix
        r_bone = m_bone.to_3x3().normalized()
        bone_pos = m_bone.to_translation()

        hand_center = get_posed_bone_mesh_centroid(arm_obj, bone_name)
        if hand_center is None:
            hand_center = bone_pos + r_bone.col[1] * 0.05
        target_pos = hand_center + Vector(aim["palm_offset"])
        pos_local = r_bone.inverted() @ (target_pos - bone_pos)

        w_up = Vector(aim["blade_dir"]).normalized()
        w_edge_hint = Vector(aim["edge_dir"]).normalized()
        # Orthonormal frame [w_side, w_up, w_edge] where w_side = w_up x w_edge
        w_side = w_up.cross(w_edge_hint).normalized()
        w_edge = w_side.cross(w_up).normalized()
        r_target_world = Matrix((w_side, w_up, w_edge)).transposed()

        # R_bone @ R_three @ Rx(-90) = R_target_world  =>  R_three = R_bone^T @ R_target_world @ Rx(+90)
        r_three = r_bone.inverted() @ r_target_world @ m_rx90
        euler_zyx = r_three.to_euler("ZYX")

        results.append({
            "url": aim["url"],
            "weapon_glb": aim["weapon_glb"],
            "bone": bone_name,
            "position": [round(pos_local.x, 4), round(pos_local.y, 4), round(pos_local.z, 4)],
            "rotation": [round(euler_zyx.x, 4), round(euler_zyx.y, 4), round(euler_zyx.z, 4)],
            "scale": aim["scale"],
        })

    return {
        "hero_id": hero_id,
        "mesh_min_z": round(min_z, 4),
        "mesh_max_z": round(max_z, 4),
        "mesh_height": round(max_z - min_z, 4),
        "head_z": round(head_z, 4),
        "attachments": results,
    }


def render_view(
    hero_glb: str,
    pack_glb: str,
    specs: list[dict],
    action_name: str,
    frame: int,
    cam_loc: Vector,
    out_path: str,
    focus_bone: str | None = None,
    cam_offset: Vector | None = None,
):
    dst_arm = setup_posed_hero(hero_glb, pack_glb, action_name, frame)
    for spec in specs:
        w_obj = import_single_mesh(spec["weapon_glb"])
        attach_in_gltf_bone_space(dst_arm, w_obj, spec)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.render.resolution_x = 480
    scene.render.resolution_y = 480
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.18, 0.24, 1.0)
        bg.inputs[1].default_value = 0.9

    sun_data = bpy.data.lights.new(name="Sun", type="SUN")
    sun_data.energy = 3.2
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = (math.radians(45), math.radians(15), math.radians(-30))
    bpy.context.collection.objects.link(sun)

    rim_data = bpy.data.lights.new(name="Rim", type="SUN")
    rim_data.energy = 1.6
    rim = bpy.data.objects.new("Rim", rim_data)
    rim.rotation_euler = (math.radians(-40), 0.0, math.radians(150))
    bpy.context.collection.objects.link(rim)

    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    if focus_bone and focus_bone in dst_arm.pose.bones:
        target_pt = (dst_arm.matrix_world @ dst_arm.pose.bones[focus_bone].matrix).to_translation()
        cam.location = target_pt + (cam_offset if cam_offset is not None else Vector((-0.55, -0.75, 0.35)))
    else:
        target_pt = Vector((0.0, 0.0, 0.90))
        cam.location = cam_loc
    direction = target_pt - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    mode_solve = "--solve" in argv
    mode_render = "--render" in argv

    # Check if samurai reference is requested too
    solved = {}
    for hero_id, cfg in HERO_CONFIGS.items():
        solved[hero_id] = solve_hero_sockets(hero_id, cfg)

    # Also measure samurai baseline height for comparison
    samurai_arm = setup_posed_hero(
        os.path.join(MODELS_DIR, "hero_samurai.glb"),
        os.path.join(ANIMS_DIR, "pack_blade_melee.glb"),
        "Idle",
        0,
    )
    s_min, s_max = get_mesh_z_bounds(samurai_arm)
    s_head = (samurai_arm.matrix_world @ samurai_arm.pose.bones["Head"].matrix).to_translation().z
    print(f"SAMURAI_BASELINE: height={s_max - s_min:.4f}, head_z={s_head:.4f}")
    print("SOLVED_SOCKETS_JSON_START")
    print(json.dumps(solved, indent=2))
    print("SOLVED_SOCKETS_JSON_END")

    if mode_render:
        idx = argv.index("--render")
        out_dir = argv[idx + 1] if len(argv) > idx + 1 else os.path.join(ROOT_DIR, "scratch")
        only_hero = argv[idx + 2] if len(argv) > idx + 2 else None

        for hero_id, cfg in HERO_CONFIGS.items():
            if only_hero and hero_id != only_hero:
                continue
            specs = solved[hero_id]["attachments"]
            tag = hero_id.replace("hero_", "")
            render_view(cfg["hero_glb"], cfg["pack_glb"], specs, "Idle", 0, Vector((0.65, -2.65, 1.48)), os.path.join(out_dir, f"verify_{tag}_idle.png"))
            render_view(cfg["hero_glb"], cfg["pack_glb"], specs, "Run", 0, Vector((-1.45, -2.45, 1.45)), os.path.join(out_dir, f"verify_{tag}_run.png"))
            render_view(cfg["hero_glb"], cfg["pack_glb"], specs, "Attack", 7, Vector((-1.45, -2.40, 1.50)), os.path.join(out_dir, f"verify_{tag}_attack.png"))
            render_view(
                cfg["hero_glb"],
                cfg["pack_glb"],
                specs,
                "Idle",
                0,
                Vector((0.0, 0.0, 0.0)),
                os.path.join(out_dir, f"verify_{tag}_rhand.png"),
                focus_bone="RightHand",
                cam_offset=Vector((-0.50, -0.70, 0.30)),
            )
            if hero_id == "hero_assassin":
                render_view(
                    cfg["hero_glb"],
                    cfg["pack_glb"],
                    specs,
                    "Idle",
                    0,
                    Vector((0.0, 0.0, 0.0)),
                    os.path.join(out_dir, "verify_assassin_lhand.png"),
                    focus_bone="LeftHand",
                    cam_offset=Vector((0.50, -0.70, 0.30)),
                )
        print("BATCH_RENDER_DONE")


if __name__ == "__main__":
    main()
