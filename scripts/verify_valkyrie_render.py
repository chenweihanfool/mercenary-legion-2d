"""Headless Blender verification render for Leina + pack_spear_shield + spear & shield sockets.

Uses exact Three.js intrinsic XYZ Euler multiplication (Rx @ Ry @ Rz) so the
Blender preview matches ThreeGltfRegistry 1:1.
"""

import math
import os
import sys
import bpy
from mathutils import Matrix, Vector

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
HERO_GLB = os.path.join(ROOT_DIR, "public", "assets", "models", "hero_valkyrie.glb")
PACK_GLB = os.path.join(ROOT_DIR, "public", "assets", "models", "anims", "pack_spear_shield.glb")
SPEAR_GLB = os.path.join(ROOT_DIR, "public", "assets", "models", "weapons", "valkyrie_spear.glb")
SHIELD_GLB = os.path.join(ROOT_DIR, "public", "assets", "models", "weapons", "valkyrie_shield.glb")

OUT_IMG = (
    sys.argv[sys.argv.index("--") + 1]
    if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 1
    else os.path.join(ROOT_DIR, "verify_shield_fix.png")
)

# Exact Three.js attachment specs (position in meters, intrinsic XYZ Euler rad, scale)
SPEAR_SPEC = {
    "bone": "RightHand",
    "position": (-0.01, 0.06, -0.025),
    "rotation": (1.5708, -1.0208, 1.5708),
    "scale": 0.90,
}

SHIELD_SPEC = {
    "bone": "LeftForeArm",
    "position": (-0.016, 0.254, -0.136),
    "rotation": (-0.8674, 0.3771, 0.0945),
    "scale": 0.90,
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


def setup_scene_and_render(action_name: str, frame: int, cam_loc: Vector, out_path: str):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=HERO_GLB)
    arm_obj = next(o for o in bpy.data.objects if o.type == "ARMATURE")

    prev_objs = set(bpy.data.objects)
    prev_acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=PACK_GLB)
    new_acts = [a for a in bpy.data.actions if a not in prev_acts]
    for o in list(bpy.data.objects):
        if o not in prev_objs:
            bpy.data.objects.remove(o, do_unlink=True)

    target_act = next(a for a in new_acts if a.name.startswith(action_name))
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    for tr in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(tr)
    arm_obj.animation_data.action = target_act
    if hasattr(target_act, "slots") and len(target_act.slots) > 0:
        arm_obj.animation_data.action_slot = target_act.slots[0]

    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()

    spear_obj = import_single_mesh(SPEAR_GLB)
    shield_obj = import_single_mesh(SHIELD_GLB)
    attach_in_gltf_bone_space(arm_obj, spear_obj, SPEAR_SPEC)
    attach_in_gltf_bone_space(arm_obj, shield_obj, SHIELD_SPEC)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    scene.render.resolution_x = 420
    scene.render.resolution_y = 420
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
    cam.location = cam_loc
    direction = Vector((0.0, 0.0, 0.95)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)


def main():
    base, ext = os.path.splitext(OUT_IMG)
    run_img = f"{base}_run{ext}"
    idle_img = f"{base}_idle{ext}"
    setup_scene_and_render("Run", 0, Vector((1.45, -2.45, 1.50)), run_img)
    setup_scene_and_render("Idle", 0, Vector((0.35, -2.65, 1.55)), idle_img)
    print("RENDERED:", run_img, idle_img)


if __name__ == "__main__":
    main()
