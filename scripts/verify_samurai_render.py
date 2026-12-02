"""Headless Blender verification render for Chizuru + pack_blade_melee + katana & saya sockets.

Uses exact Three.js intrinsic XYZ Euler multiplication (Rx @ Ry @ Rz) AND
rest-pose-aware skeleton retargeting matching ThreeGltfRegistry.retargetClip() 1:1.
"""

import math
import os
import sys
import bpy
from mathutils import Matrix, Vector

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
HERO_GLB = os.path.join(ROOT_DIR, "public", "assets", "models", "hero_samurai.glb")
PACK_GLB = os.path.join(ROOT_DIR, "public", "assets", "models", "anims", "pack_blade_melee.glb")
KATANA_GLB = os.path.join(ROOT_DIR, "public", "assets", "models", "weapons", "samurai_katana.glb")
SAYA_GLB = os.path.join(ROOT_DIR, "public", "assets", "models", "weapons", "samurai_saya.glb")

OUT_IMG = (
    sys.argv[sys.argv.index("--") + 1]
    if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 1
    else os.path.join(ROOT_DIR, "verify_samurai.png")
)

# Exact Three.js attachment specs (position in meters, intrinsic XYZ Euler rad, scale)
KATANA_SPEC = {
    "bone": "RightHand",
    "position": (-0.0105, 0.0866, 0.0201),
    "rotation": (2.2186, -0.4166, -0.5730),
    "scale": 0.96,
}

SAYA_SPEC = {
    "bone": "Hips",
    "position": (0.222, -0.045, 0.022),
    "rotation": (2.6779, 0.1612, -3.0615),
    "scale": 0.92,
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
    # glTF weapon root coordinates = Rx(-90 deg) * Blender imported weapon vertices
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

    # Clear dst_arm pose first
    for pb in dst_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    # Hierarchical traversal from roots down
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

    # Retarget Hips world translation delta scaled by hip height ratio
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


def log_bone_axes(arm_obj: bpy.types.Object, action_name: str):
    for bname in ("Head", "RightHand", "Hips"):
        pb = arm_obj.pose.bones[bname]
        m = arm_obj.matrix_world @ pb.matrix
        rot = m.to_3x3().normalized()
        pos = m.to_translation()
        print(
            f"[{action_name}] {bname} pos=({pos.x:.3f},{pos.y:.3f},{pos.z:.3f}) "
            f"X=({rot.col[0].x:.2f},{rot.col[0].y:.2f},{rot.col[0].z:.2f}) "
            f"Y=({rot.col[1].x:.2f},{rot.col[1].y:.2f},{rot.col[1].z:.2f}) "
            f"Z=({rot.col[2].x:.2f},{rot.col[2].y:.2f},{rot.col[2].z:.2f})"
        )


def setup_scene_and_render(
    action_name: str,
    frame: int,
    cam_loc: Vector,
    out_path: str,
    focus_bone: str | None = None,
    cam_offset: Vector | None = None,
):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=HERO_GLB)
    dst_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    if dst_arm.animation_data:
        dst_arm.animation_data.action = None
        for tr in list(dst_arm.animation_data.nla_tracks):
            dst_arm.animation_data.nla_tracks.remove(tr)

    prev_objs = set(bpy.data.objects)
    prev_acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=PACK_GLB)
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
    log_bone_axes(dst_arm, f"{action_name}@{frame}")

    katana_obj = import_single_mesh(KATANA_GLB)
    saya_obj = import_single_mesh(SAYA_GLB)
    attach_in_gltf_bone_space(dst_arm, katana_obj, KATANA_SPEC)
    attach_in_gltf_bone_space(dst_arm, saya_obj, SAYA_SPEC)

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
    base, ext = os.path.splitext(OUT_IMG)
    run_img = f"{base}_run{ext}"
    idle_img = f"{base}_idle{ext}"
    atk_img = f"{base}_attack{ext}"
    hand_img = f"{base}_hand{ext}"
    setup_scene_and_render("Run", 0, Vector((-1.45, -2.40, 1.45)), run_img)
    setup_scene_and_render("Idle", 0, Vector((0.65, -2.60, 1.48)), idle_img)
    setup_scene_and_render("Attack", 7, Vector((-1.45, -2.35, 1.50)), atk_img)
    setup_scene_and_render(
        "Idle",
        0,
        Vector((0.0, 0.0, 0.0)),
        hand_img,
        focus_bone="RightHand",
        cam_offset=Vector((-0.55, -0.75, 0.35)),
    )
    print("RENDERED:", run_img, idle_img, atk_img, hand_img)


if __name__ == "__main__":
    main()
