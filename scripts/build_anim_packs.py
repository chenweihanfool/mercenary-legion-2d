"""Headless Blender 4.5 script to generate 5 shared profession animation packs (.glb).

All packs target the canonical 24-bone humanoid skeleton and ONLY keyframe
`rotation_quaternion` (plus `Hips.location` vertical/collapse deltas), ensuring
clean retargeting across future heroes of any height or proportion.

Outputs in public/assets/models/anims/:
  - pack_spear_shield.glb  (Leina / vanguard spear & shield)
  - pack_blade_melee.glb   (Chizuru / Estelle / greatsword & katana)
  - pack_dual_blade.glb    (Yingli / dual-dagger assassin)
  - pack_caster.glb        (Serina / Seraphina / Nishang / staff & dancer)
  - pack_ranged.glb        (Elia / Victoria / bow & cannon)

Usage:
  D:\Blender\blender.exe --background --python scripts/build_anim_packs.py
"""

import math
import os
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector


ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RUN_SOURCE_GLB = os.path.join(ROOT_DIR, "raw_assets", "models", "hero_valkyrie_run.glb")
OUT_DIR = os.path.join(ROOT_DIR, "public", "assets", "models", "anims")

UPPER_BODY_BONES = {
    "Spine02",
    "Spine01",
    "Spine",
    "neck",
    "Head",
    "head_end",
    "headfront",
    "LeftShoulder",
    "LeftArm",
    "LeftForeArm",
    "LeftHand",
    "RightShoulder",
    "RightArm",
    "RightForeArm",
    "RightHand",
}

LOWER_BODY_BONES = {
    "Hips",
    "LeftUpLeg",
    "LeftLeg",
    "LeftFoot",
    "LeftToeBase",
    "RightUpLeg",
    "RightLeg",
    "RightFoot",
    "RightToeBase",
}

# Hierarchical traversal order (parent before child)
BONE_ORDER = [
    "Hips",
    "Spine02",
    "Spine01",
    "Spine",
    "neck",
    "Head",
    "head_end",
    "headfront",
    "LeftShoulder",
    "LeftArm",
    "LeftForeArm",
    "LeftHand",
    "RightShoulder",
    "RightArm",
    "RightForeArm",
    "RightHand",
    "LeftUpLeg",
    "LeftLeg",
    "LeftFoot",
    "LeftToeBase",
    "RightUpLeg",
    "RightLeg",
    "RightFoot",
    "RightToeBase",
]


def rot_deg(rx: float = 0.0, ry: float = 0.0, rz: float = 0.0) -> Matrix:
    """Character-space rotation matrix (+X=left, -Y=forward, +Z=up).

    +rx: tilt up toward forward (-Y) / lean torso forward
    +ry: drop left arm down / lean torso toward left (+X)
    +rz: turn face toward left (+X) / swing right arm forward (-Y)
    """
    return Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_matrix()


def build_rest_matrices(arm_obj: bpy.types.Object) -> dict[str, Matrix]:
    arm_rot = arm_obj.matrix_world.to_3x3().normalized()
    rest: dict[str, Matrix] = {}
    for b in arm_obj.data.bones:
        rest[b.name] = (arm_rot @ b.matrix_local.to_3x3()).normalized()
    return rest


def set_pose_from_char_targets(
    arm_obj: bpy.types.Object,
    rest_mats: dict[str, Matrix],
    char_targets: dict[str, Matrix],
    hips_delta_m: tuple[float, float, float] = (0.0, 0.0, 0.0),
):
    """Apply character-space target orientations cleanly across parent-child chains."""
    accum_char: dict[str, Matrix] = {}
    inv_scale = 1.0 / (arm_obj.scale.x if abs(arm_obj.scale.x) > 1e-6 else 1.0)

    # Clear all pose transforms first
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.scale = Vector((1.0, 1.0, 1.0))

    for bname in BONE_ORDER:
        pb = arm_obj.pose.bones.get(bname)
        if not pb:
            continue
        parent_name = pb.parent.name if pb.parent else None
        c_parent = accum_char.get(parent_name, Matrix.Identity(3))
        # Default: keep bone inheriting parent's orientation (c_desired = c_parent)
        c_desired = char_targets.get(bname, c_parent)
        accum_char[bname] = c_desired

        r_rest = rest_mats[bname]
        c_rel = c_parent.inverted() @ c_desired
        q_local = (r_rest.inverted() @ c_rel @ r_rest).to_quaternion()
        pb.rotation_quaternion = q_local

    # Apply Hips character-space translation delta (in meters -> armature local)
    if any(abs(v) > 1e-6 for v in hips_delta_m):
        hips_pb = arm_obj.pose.bones.get("Hips")
        if hips_pb:
            r_hips = rest_mats["Hips"]
            delta_world = Vector(hips_delta_m) * inv_scale
            hips_pb.location = r_hips.inverted() @ delta_world


def keyframe_pose(arm_obj: bpy.types.Object, frame: int, bones_subset: set[str] | None = None, key_hips_loc: bool = True):
    for pb in arm_obj.pose.bones:
        if bones_subset is not None and pb.name not in bones_subset:
            continue
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        if pb.name == "Hips" and key_hips_loc:
            pb.keyframe_insert(data_path="location", frame=frame)


def set_bezier_handles(action: bpy.types.Action):
    """Smooth Bezier interpolation on all action fcurves."""
    if not hasattr(action, "layers"):
        return
    for layer in action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                for fc in cb.fcurves:
                    for kp in fc.keyframe_points:
                        kp.interpolation = "BEZIER"
                        kp.handle_left_type = "AUTO_CLAMPED"
                        kp.handle_right_type = "AUTO_CLAMPED"


def create_keyframed_action(
    arm_obj: bpy.types.Object,
    rest_mats: dict[str, Matrix],
    name: str,
    keyframes: list[tuple[int, dict[str, Matrix], tuple[float, float, float]]],
) -> bpy.types.Action:
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    act = bpy.data.actions.new(name=name)
    act.use_fake_user = True
    arm_obj.animation_data.action = act

    for frame, targets, hips_delta in keyframes:
        set_pose_from_char_targets(arm_obj, rest_mats, targets, hips_delta)
        keyframe_pose(arm_obj, frame, bones_subset=None, key_hips_loc=True)

    set_bezier_handles(act)
    return act


def strip_child_loc_scale_fcurves(action: bpy.types.Action):
    """Ensure only rotation_quaternion (plus Hips.location) exist for clean retargeting."""
    if not hasattr(action, "layers"):
        return
    for layer in action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                to_remove = []
                for fc in cb.fcurves:
                    dp = fc.data_path
                    if dp.endswith(".scale"):
                        to_remove.append(fc)
                    elif dp.endswith(".location") and 'pose.bones["Hips"]' not in dp:
                        to_remove.append(fc)
                for fc in to_remove:
                    cb.fcurves.remove(fc)


def delete_upper_body_fcurves(action: bpy.types.Action):
    if not hasattr(action, "layers"):
        return
    for layer in action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                to_remove = []
                for fc in cb.fcurves:
                    for bname in UPPER_BODY_BONES:
                        if f'pose.bones["{bname}"]' in fc.data_path:
                            to_remove.append(fc)
                            break
                for fc in to_remove:
                    cb.fcurves.remove(fc)


def create_armed_run_action(
    arm_obj: bpy.types.Object,
    rest_mats: dict[str, Matrix],
    base_run_action: bpy.types.Action,
    run_keyframes: list[tuple[int, dict[str, Matrix]]],
) -> bpy.types.Action:
    """Clone mocap lower-body Run stride and layer armed upper-body posture on top."""
    run_act = base_run_action.copy()
    run_act.name = "Run"
    run_act.use_fake_user = True
    strip_child_loc_scale_fcurves(run_act)
    delete_upper_body_fcurves(run_act)

    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = run_act

    for frame, targets in run_keyframes:
        set_pose_from_char_targets(arm_obj, rest_mats, targets, (0.0, 0.0, 0.0))
        keyframe_pose(arm_obj, frame, bones_subset=UPPER_BODY_BONES, key_hips_loc=False)

    set_bezier_handles(run_act)
    return run_act


def pose_chain(
    spine_lean: float = 0.0,
    spine_turn: float = 0.0,
    spine_tilt: float = 0.0,
    head_yaw: float = 0.0,
    head_pitch: float = 0.0,
    l_arm: tuple[float, float, float] = (0.0, 58.0, -10.0),
    l_fore: tuple[float, float, float] = (0.0, 52.0, -35.0),
    l_hand: tuple[float, float, float] | None = None,
    r_arm: tuple[float, float, float] = (0.0, -58.0, 10.0),
    r_fore: tuple[float, float, float] = (0.0, -52.0, 35.0),
    r_hand: tuple[float, float, float] | None = None,
    hips_rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    l_up_leg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    l_leg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    l_foot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    r_up_leg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    r_leg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    r_foot: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> dict[str, Matrix]:
    """Construct clean character-space target dictionary from intuitive angles."""
    c_hips = rot_deg(*hips_rot)
    c_sp02 = rot_deg(hips_rot[0] + spine_lean * 0.35, hips_rot[1] + spine_tilt * 0.35, hips_rot[2] + spine_turn * 0.35)
    c_sp01 = rot_deg(hips_rot[0] + spine_lean * 0.70, hips_rot[1] + spine_tilt * 0.70, hips_rot[2] + spine_turn * 0.70)
    c_sp = rot_deg(hips_rot[0] + spine_lean, hips_rot[1] + spine_tilt, hips_rot[2] + spine_turn)
    c_neck = rot_deg(spine_lean * 0.4 + head_pitch * 0.4, spine_tilt * 0.3, spine_turn * 0.5 + head_yaw * 0.4)
    c_head = rot_deg(head_pitch, 0.0, head_yaw)

    c_l_arm = rot_deg(*l_arm)
    c_l_fore = rot_deg(*l_fore)
    c_l_hand = rot_deg(*l_hand) if l_hand is not None else c_l_fore

    c_r_arm = rot_deg(*r_arm)
    c_r_fore = rot_deg(*r_fore)
    c_r_hand = rot_deg(*r_hand) if r_hand is not None else c_r_fore

    return {
        "Hips": c_hips,
        "Spine02": c_sp02,
        "Spine01": c_sp01,
        "Spine": c_sp,
        "neck": c_neck,
        "Head": c_head,
        "head_end": c_head,
        "headfront": c_head,
        "LeftShoulder": c_sp,
        "LeftArm": c_l_arm,
        "LeftForeArm": c_l_fore,
        "LeftHand": c_l_hand,
        "RightShoulder": c_sp,
        "RightArm": c_r_arm,
        "RightForeArm": c_r_fore,
        "RightHand": c_r_hand,
        "LeftUpLeg": rot_deg(*l_up_leg),
        "LeftLeg": rot_deg(*l_leg),
        "LeftFoot": rot_deg(*l_foot),
        "LeftToeBase": rot_deg(0.0, 0.0, l_foot[2]),
        "RightUpLeg": rot_deg(*r_up_leg),
        "RightLeg": rot_deg(*r_leg),
        "RightFoot": rot_deg(*r_foot),
        "RightToeBase": rot_deg(0.0, 0.0, r_foot[2]),
    }


def make_common_death_keyframes() -> list[tuple[int, dict[str, Matrix], tuple[float, float, float]]]:
    """Universal 12-frame (0.5s @ 24fps) stagger-to-ground collapse."""
    d0 = pose_chain(spine_lean=8, l_arm=(15, 50, -30), l_fore=(20, 30, -55), r_arm=(15, -50, 30), r_fore=(20, -30, 55))
    d4 = pose_chain(
        hips_rot=(-18, 0, -12),
        spine_lean=-28,
        head_pitch=-18,
        l_arm=(10, 35, -25),
        l_fore=(25, 25, -45),
        r_arm=(15, -35, 35),
        r_fore=(25, -25, 45),
        l_up_leg=(-28, 8, 0),
        l_leg=(35, 8, 0),
        r_up_leg=(-12, -8, 0),
        r_leg=(22, -8, 0),
    )
    d8 = pose_chain(
        hips_rot=(58, 8, -14),
        spine_lean=68,
        head_pitch=35,
        l_arm=(45, 25, -35),
        l_fore=(60, 15, -25),
        r_arm=(55, -20, 35),
        r_fore=(65, -15, 25),
        l_up_leg=(52, 8, 0),
        l_leg=(78, 8, 0),
        r_up_leg=(45, -8, 0),
        r_leg=(72, -8, 0),
    )
    d12 = pose_chain(
        hips_rot=(86, 6, -10),
        spine_lean=88,
        head_pitch=75,
        l_arm=(75, 20, -25),
        l_fore=(82, 12, -20),
        r_arm=(78, -22, 28),
        r_fore=(84, -14, 20),
        l_up_leg=(85, 6, 0),
        l_leg=(88, 6, 0),
        r_up_leg=(82, -6, 0),
        r_leg=(86, -6, 0),
    )
    return [
        (0, d0, (0.0, 0.0, 0.0)),
        (4, d4, (0.0, 0.05, -0.10)),
        (8, d8, (0.0, -0.12, -0.52)),
        (12, d12, (0.0, -0.22, -0.82)),
    ]


def build_spear_shield_spec():
    # Idle (48f loop): poised spear upright outside right shoulder, shield guarding left-forward
    idle_a = pose_chain(
        hips_rot=(2, 0, -10),
        spine_lean=4,
        spine_turn=6,
        head_yaw=4,
        head_pitch=2,
        l_arm=(14, 48, -36),
        l_fore=(16, 10, -64),
        l_hand=(12, 6, -68),
        r_arm=(10, -56, 10),
        r_fore=(22, 10, 42),
        r_hand=(12, 20, 46),
        l_up_leg=(-6, 4, 4),
        l_leg=(8, 4, 4),
        r_up_leg=(8, -5, -8),
        r_leg=(12, -5, -8),
    )
    idle_b = pose_chain(
        hips_rot=(4, 0, -10),
        spine_lean=7,
        spine_turn=8,
        head_yaw=4,
        head_pitch=4,
        l_arm=(17, 46, -38),
        l_fore=(19, 8, -66),
        l_hand=(14, 4, -70),
        r_arm=(13, -54, 12),
        r_fore=(25, 12, 44),
        r_hand=(14, 20, 48),
        l_up_leg=(-6, 4, 4),
        l_leg=(8, 4, 4),
        r_up_leg=(8, -5, -8),
        r_leg=(12, -5, -8),
    )
    idle = [(0, idle_a, (0, 0, 0)), (24, idle_b, (0, 0, -0.025)), (48, idle_a, (0, 0, 0))]

    # Run (15f loop): upper body leaning forward, shield raised across front-left, spear poised forward
    run_0 = pose_chain(
        spine_lean=16,
        spine_turn=8,
        head_pitch=4,
        l_arm=(18, 40, -42),
        l_fore=(20, 8, -64),
        l_hand=(14, 4, -68),
        r_arm=(12, -48, -12),
        r_fore=(20, -10, 22),
        r_hand=(18, 12, 32),
    )
    run_4 = pose_chain(
        spine_lean=18,
        spine_turn=4,
        head_pitch=5,
        l_arm=(20, 38, -46),
        l_fore=(22, 6, -66),
        l_hand=(15, 3, -70),
        r_arm=(14, -46, -8),
        r_fore=(22, -8, 26),
        r_hand=(20, 12, 34),
    )
    run_8 = pose_chain(
        spine_lean=16,
        spine_turn=11,
        head_pitch=4,
        l_arm=(16, 42, -40),
        l_fore=(18, 10, -62),
        l_hand=(12, 6, -66),
        r_arm=(10, -50, -15),
        r_fore=(18, -12, 18),
        r_hand=(16, 12, 30),
    )
    run = [(0, run_0), (4, run_4), (8, run_8), (12, run_4), (15, run_0)]

    # Attack (12f = 0.50s): windup pullback -> explosive forward spear thrust -> recover
    atk_0 = idle_a
    atk_4 = pose_chain(
        hips_rot=(4, 0, -28),
        spine_lean=6,
        spine_turn=-26,
        head_yaw=24,
        l_arm=(18, 34, -46),
        l_fore=(22, 8, -68),
        l_hand=(16, 4, -72),
        r_arm=(14, -36, -42),
        r_fore=(28, 4, 18),
        r_hand=(18, 18, 18),
        l_up_leg=(-12, 5, 6),
        l_leg=(16, 5, 6),
        r_up_leg=(18, -6, -14),
        r_leg=(22, -6, -14),
    )
    atk_7 = pose_chain(
        hips_rot=(10, 0, 22),
        spine_lean=20,
        spine_turn=30,
        head_yaw=-18,
        head_pitch=6,
        l_arm=(12, 46, -24),
        l_fore=(18, 18, -56),
        l_hand=(12, 12, -62),
        r_arm=(22, -14, 72),
        r_fore=(16, -4, 82),
        r_hand=(8, -68, 78),
        l_up_leg=(-26, 4, 8),
        l_leg=(32, 4, 8),
        r_up_leg=(24, -4, -10),
        r_leg=(14, -4, -10),
    )
    attack = [
        (0, atk_0, (0, 0, 0)),
        (4, atk_4, (0, 0.08, -0.04)),
        (7, atk_7, (0, -0.14, -0.06)),
        (12, atk_0, (0, 0, 0)),
    ]

    # Skill (23f = 0.96s): 聖光盾擊 — shield bash forward + high leap overhead spear slam
    sk_0 = idle_a
    sk_5 = pose_chain(
        hips_rot=(8, 0, 24),
        spine_lean=16,
        spine_turn=28,
        head_yaw=-16,
        l_arm=(18, 20, -76),
        l_fore=(18, 6, -86),
        l_hand=(14, 4, -88),
        r_arm=(12, -46, -24),
        r_fore=(28, -14, 28),
        r_hand=(20, -4, 40),
        l_up_leg=(-22, 4, 6),
        l_leg=(28, 4, 6),
        r_up_leg=(16, -5, -10),
        r_leg=(14, -5, -10),
    )
    sk_11 = pose_chain(
        hips_rot=(-10, 0, -12),
        spine_lean=-12,
        spine_turn=-18,
        head_pitch=-10,
        l_arm=(24, 38, -56),
        l_fore=(24, 12, -82),
        r_arm=(42, 48, 36),
        r_fore=(55, 58, 48),
        r_hand=(48, 52, 55),
        l_up_leg=(-34, 6, 4),
        l_leg=(58, 6, 4),
        r_up_leg=(-20, -6, -4),
        r_leg=(45, -6, -4),
    )
    sk_16 = pose_chain(
        hips_rot=(16, 0, 18),
        spine_lean=28,
        spine_turn=24,
        head_pitch=14,
        l_arm=(16, 46, -34),
        l_fore=(20, 18, -72),
        r_arm=(32, -24, 68),
        r_fore=(48, -14, 78),
        r_hand=(58, -6, 82),
        l_up_leg=(-32, 5, 6),
        l_leg=(42, 5, 6),
        r_up_leg=(22, -5, -8),
        r_leg=(26, -5, -8),
    )
    skill = [
        (0, sk_0, (0, 0, 0)),
        (5, sk_5, (0, -0.10, -0.05)),
        (11, sk_11, (0, -0.04, 0.34)),
        (16, sk_16, (0, -0.16, -0.09)),
        (23, sk_0, (0, 0, 0)),
    ]

    return {"Idle": idle, "Run": run, "Attack": attack, "Skill": skill, "Death": make_common_death_keyframes()}


def build_blade_melee_spec():
    idle_a = pose_chain(
        hips_rot=(2, 0, -14),
        spine_lean=5,
        spine_turn=10,
        l_arm=(16, 46, -24),
        l_fore=(22, 16, -64),
        r_arm=(16, -42, 24),
        r_fore=(28, -12, 62),
        l_up_leg=(-8, 4, 4),
        l_leg=(10, 4, 4),
        r_up_leg=(10, -4, -8),
        r_leg=(14, -4, -8),
    )
    idle_b = pose_chain(
        hips_rot=(4, 0, -14),
        spine_lean=8,
        spine_turn=12,
        l_arm=(18, 44, -26),
        l_fore=(24, 14, -66),
        r_arm=(18, -40, 26),
        r_fore=(30, -10, 64),
        l_up_leg=(-8, 4, 4),
        l_leg=(10, 4, 4),
        r_up_leg=(10, -4, -8),
        r_leg=(14, -4, -8),
    )
    idle = [(0, idle_a, (0, 0, 0)), (24, idle_b, (0, 0, -0.02)), (48, idle_a, (0, 0, 0))]

    run_0 = pose_chain(spine_lean=18, l_arm=(12, 48, -28), l_fore=(22, 22, -62), r_arm=(10, -48, -24), r_fore=(20, -24, 20))
    run_4 = pose_chain(spine_lean=20, l_arm=(16, 46, -34), l_fore=(24, 18, -68), r_arm=(14, -46, -18), r_fore=(24, -20, 26))
    run_8 = pose_chain(spine_lean=18, l_arm=(10, 50, -22), l_fore=(20, 24, -58), r_arm=(8, -50, -28), r_fore=(18, -26, 16))
    run = [(0, run_0), (4, run_4), (8, run_8), (12, run_4), (15, run_0)]

    atk_4 = pose_chain(
        hips_rot=(4, 0, -34),
        spine_lean=6,
        spine_turn=-32,
        l_arm=(18, 38, -36),
        l_fore=(26, 12, -72),
        r_arm=(32, 26, -34),
        r_fore=(44, 34, 12),
    )
    atk_7 = pose_chain(
        hips_rot=(12, 0, 32),
        spine_lean=22,
        spine_turn=38,
        l_arm=(10, 52, 18),
        l_fore=(16, 34, -28),
        r_arm=(28, -28, 72),
        r_fore=(36, -24, 84),
        l_up_leg=(-26, 4, 6),
        l_leg=(32, 4, 6),
    )
    attack = [(0, idle_a, (0, 0, 0)), (4, atk_4, (0, 0.06, -0.03)), (7, atk_7, (0, -0.14, -0.06)), (12, idle_a, (0, 0, 0))]

    sk_6 = pose_chain(hips_rot=(-6, 0, -45), spine_lean=-8, spine_turn=-45, r_arm=(38, 42, -32), r_fore=(52, 48, 8), l_arm=(26, 36, -48), l_fore=(34, 16, -74))
    sk_14 = pose_chain(hips_rot=(14, 0, 52), spine_lean=26, spine_turn=56, r_arm=(34, -22, 82), r_fore=(42, -18, 92), l_arm=(14, 48, 22), l_fore=(20, 28, -32))
    skill = [(0, idle_a, (0, 0, 0)), (6, sk_6, (0, 0.08, 0.16)), (14, sk_14, (0, -0.18, -0.08)), (23, idle_a, (0, 0, 0))]

    return {"Idle": idle, "Run": run, "Attack": attack, "Skill": skill, "Death": make_common_death_keyframes()}


def build_dual_blade_spec():
    idle_a = pose_chain(
        hips_rot=(8, 0, -18),
        spine_lean=16,
        spine_turn=14,
        l_arm=(18, 42, -46),
        l_fore=(24, 18, -82),
        r_arm=(18, -42, 46),
        r_fore=(24, -18, 82),
        l_up_leg=(-16, 6, 6),
        l_leg=(22, 6, 6),
        r_up_leg=(16, -6, -10),
        r_leg=(24, -6, -10),
    )
    idle_b = pose_chain(
        hips_rot=(10, 0, -18),
        spine_lean=19,
        spine_turn=16,
        l_arm=(20, 40, -48),
        l_fore=(26, 16, -84),
        r_arm=(20, -40, 48),
        r_fore=(26, -16, 84),
        l_up_leg=(-16, 6, 6),
        l_leg=(22, 6, 6),
        r_up_leg=(16, -6, -10),
        r_leg=(24, -6, -10),
    )
    idle = [(0, idle_a, (0, 0, -0.05)), (24, idle_b, (0, 0, -0.08)), (48, idle_a, (0, 0, -0.05))]

    run_0 = pose_chain(spine_lean=26, l_arm=(12, 48, 22), l_fore=(18, 36, 10), r_arm=(12, -48, -22), r_fore=(18, -36, -10))
    run_4 = pose_chain(spine_lean=28, l_arm=(14, 46, 26), l_fore=(20, 34, 14), r_arm=(14, -46, -26), r_fore=(20, -34, -14))
    run = [(0, run_0), (4, run_4), (8, run_0), (12, run_4), (15, run_0)]

    atk_4 = pose_chain(hips_rot=(12, 0, -24), spine_lean=18, spine_turn=-24, l_arm=(22, 30, -68), l_fore=(26, 12, -88), r_arm=(22, -30, 68), r_fore=(26, -12, 88))
    atk_7 = pose_chain(hips_rot=(16, 0, 28), spine_lean=28, spine_turn=32, l_arm=(28, 12, -86), l_fore=(32, 6, -92), r_arm=(28, -12, 86), r_fore=(32, -6, 92))
    attack = [(0, idle_a, (0, 0, -0.04)), (4, atk_4, (0, 0.06, -0.06)), (7, atk_7, (0, -0.15, -0.08)), (12, idle_a, (0, 0, -0.04))]

    sk_6 = pose_chain(hips_rot=(4, 0, -75), spine_lean=14, spine_turn=-65, l_arm=(16, 10, -75), r_arm=(16, -10, 75))
    sk_12 = pose_chain(hips_rot=(4, 0, 95), spine_lean=14, spine_turn=90, l_arm=(24, 6, -84), r_arm=(24, -6, 84))
    sk_17 = pose_chain(hips_rot=(14, 0, 180), spine_lean=22, spine_turn=175, l_arm=(20, 15, -72), r_arm=(20, -15, 72))
    skill = [(0, idle_a, (0, 0, -0.04)), (6, sk_6, (0, -0.05, 0.14)), (12, sk_12, (0, -0.10, 0.22)), (17, sk_17, (0, -0.14, 0.06)), (23, idle_a, (0, 0, -0.04))]

    return {"Idle": idle, "Run": run, "Attack": attack, "Skill": skill, "Death": make_common_death_keyframes()}


def build_caster_spec():
    idle_a = pose_chain(
        hips_rot=(0, 0, -6),
        spine_lean=2,
        l_arm=(12, 52, -26),
        l_fore=(22, 22, -66),
        r_arm=(14, -44, 24),
        r_fore=(26, -14, 58),
    )
    idle_b = pose_chain(
        hips_rot=(2, 0, -6),
        spine_lean=4,
        l_arm=(14, 48, -28),
        l_fore=(24, 18, -68),
        r_arm=(16, -40, 26),
        r_fore=(28, -10, 60),
    )
    idle = [(0, idle_a, (0, 0, 0)), (24, idle_b, (0, 0, -0.015)), (48, idle_a, (0, 0, 0))]

    run_0 = pose_chain(spine_lean=12, l_arm=(14, 48, -32), l_fore=(22, 18, -66), r_arm=(12, -46, -18), r_fore=(22, -16, 36))
    run_4 = pose_chain(spine_lean=14, l_arm=(16, 46, -36), l_fore=(24, 16, -70), r_arm=(14, -44, -14), r_fore=(24, -14, 40))
    run = [(0, run_0), (4, run_4), (8, run_0), (12, run_4), (15, run_0)]

    atk_4 = pose_chain(spine_lean=-4, spine_turn=-14, l_arm=(18, 42, -38), l_fore=(26, 16, -74), r_arm=(28, 12, 24), r_fore=(38, 18, 48))
    atk_7 = pose_chain(spine_lean=10, spine_turn=18, l_arm=(16, 48, -22), l_fore=(22, 24, -56), r_arm=(24, -12, 74), r_fore=(28, -6, 82))
    attack = [(0, idle_a, (0, 0, 0)), (4, atk_4, (0, 0.04, 0)), (7, atk_7, (0, -0.08, 0)), (12, idle_a, (0, 0, 0))]

    sk_8 = pose_chain(spine_lean=-12, head_pitch=-16, l_arm=(32, 34, -48), l_fore=(48, 42, -52), r_arm=(32, -34, 48), r_fore=(48, -42, 52))
    sk_15 = pose_chain(spine_lean=14, head_pitch=6, l_arm=(22, 14, -76), l_fore=(26, 8, -82), r_arm=(22, -14, 76), r_fore=(26, -8, 82))
    skill = [(0, idle_a, (0, 0, 0)), (8, sk_8, (0, 0, 0.22)), (15, sk_15, (0, -0.10, 0.08)), (23, idle_a, (0, 0, 0))]

    return {"Idle": idle, "Run": run, "Attack": attack, "Skill": skill, "Death": make_common_death_keyframes()}


def build_ranged_spec():
    idle_a = pose_chain(
        hips_rot=(2, 0, -24),
        spine_lean=4,
        spine_turn=20,
        head_yaw=-18,
        l_arm=(14, 16, -72),
        l_fore=(16, 8, -80),
        r_arm=(14, -28, 32),
        r_fore=(24, -10, 74),
    )
    idle_b = pose_chain(
        hips_rot=(3, 0, -24),
        spine_lean=6,
        spine_turn=20,
        head_yaw=-18,
        l_arm=(16, 14, -74),
        l_fore=(18, 6, -82),
        r_arm=(16, -26, 34),
        r_fore=(26, -8, 76),
    )
    idle = [(0, idle_a, (0, 0, 0)), (24, idle_b, (0, 0, -0.015)), (48, idle_a, (0, 0, 0))]

    run_0 = pose_chain(spine_lean=14, l_arm=(14, 38, -56), l_fore=(20, 12, -80), r_arm=(14, -40, 26), r_fore=(24, -14, 62))
    run_4 = pose_chain(spine_lean=16, l_arm=(16, 36, -58), l_fore=(22, 10, -82), r_arm=(16, -38, 28), r_fore=(26, -12, 64))
    run = [(0, run_0), (4, run_4), (8, run_0), (12, run_4), (15, run_0)]

    atk_4 = pose_chain(hips_rot=(2, 0, -28), spine_lean=4, spine_turn=24, head_yaw=-20, l_arm=(16, 10, -82), l_fore=(16, 6, -86), r_arm=(18, -14, 28), r_fore=(28, -4, 72))
    atk_7 = pose_chain(hips_rot=(-4, 0, -22), spine_lean=-6, spine_turn=18, head_yaw=-14, l_arm=(18, 6, -84), l_fore=(18, 4, -88), r_arm=(16, -24, 16), r_fore=(22, -14, 52))
    attack = [(0, idle_a, (0, 0, 0)), (4, atk_4, (0, 0.03, 0)), (7, atk_7, (0, 0.08, 0)), (12, idle_a, (0, 0, 0))]

    sk_6 = pose_chain(hips_rot=(4, 0, -24), spine_lean=-8, head_pitch=-10, l_arm=(28, 12, -78), l_fore=(30, 8, -82), r_arm=(24, -16, 34), r_fore=(32, -8, 74))
    sk_14 = pose_chain(hips_rot=(-8, 0, -20), spine_lean=-14, head_pitch=-6, l_arm=(32, 8, -82), l_fore=(34, 6, -86), r_arm=(22, -26, 20), r_fore=(26, -16, 56))
    skill = [(0, idle_a, (0, 0, 0)), (6, sk_6, (0, 0.04, 0.04)), (14, sk_14, (0, 0.12, 0.02)), (23, idle_a, (0, 0, 0))]

    return {"Idle": idle, "Run": run, "Attack": attack, "Skill": skill, "Death": make_common_death_keyframes()}


def build_cavalry_rider_spec():
    """Mounted lance-and-shield riding poses (straddling horse saddle, couched lance, no bipedal walk legs)."""
    # Straddling seated leg posture: thighs pitched forward (-70 deg) and splayed around saddle (-30 / +30 deg Y),
    # shins drop nearly straight down (+14 deg back) gripping horse flanks, feet level in stirrups.
    leg_pose = dict(
        l_up_leg=(-70, -30, 0),
        l_leg=(14, -28, 0),
        l_foot=(-10, -24, 0),
        r_up_leg=(-70, 30, 0),
        r_leg=(14, 28, 0),
        r_foot=(-10, 24, 0),
    )

    idle_a = pose_chain(
        hips_rot=(6, 0, -6),
        spine_lean=8,
        spine_turn=6,
        head_yaw=4,
        head_pitch=2,
        l_arm=(18, 44, -44),
        l_fore=(24, 14, -72),
        l_hand=(16, 8, -76),
        r_arm=(14, -46, 16),
        r_fore=(28, 6, 48),
        r_hand=(16, 18, 52),
        **leg_pose,
    )
    idle_b = pose_chain(
        hips_rot=(8, 0, -6),
        spine_lean=10,
        spine_turn=8,
        head_yaw=4,
        head_pitch=4,
        l_arm=(20, 42, -46),
        l_fore=(26, 12, -74),
        l_hand=(18, 6, -78),
        r_arm=(16, -44, 18),
        r_fore=(30, 8, 50),
        r_hand=(18, 18, 54),
        **leg_pose,
    )
    idle = [
        (0, idle_a, (0.0, 0.0, -0.22)),
        (24, idle_b, (0.0, 0.0, -0.24)),
        (48, idle_a, (0.0, 0.0, -0.22)),
    ]

    # Mounted Gallop (16f loop, pure keyframed lower+upper body so legs stay seated in saddle)
    run_0 = pose_chain(
        hips_rot=(12, 0, -4),
        spine_lean=22,
        spine_turn=8,
        head_pitch=6,
        l_arm=(20, 38, -50),
        l_fore=(24, 10, -74),
        l_hand=(16, 6, -78),
        r_arm=(16, -34, 24),
        r_fore=(24, -10, 56),
        r_hand=(16, -4, 68),
        l_up_leg=(-72, -31, 0),
        l_leg=(18, -28, 0),
        l_foot=(-12, -24, 0),
        r_up_leg=(-72, 31, 0),
        r_leg=(18, 28, 0),
        r_foot=(-12, 24, 0),
    )
    run_4 = pose_chain(
        hips_rot=(16, 0, -2),
        spine_lean=26,
        spine_turn=10,
        head_pitch=8,
        l_arm=(22, 36, -54),
        l_fore=(26, 8, -76),
        l_hand=(18, 4, -80),
        r_arm=(18, -30, 32),
        r_fore=(24, -10, 62),
        r_hand=(14, -12, 72),
        l_up_leg=(-76, -32, 0),
        l_leg=(22, -28, 0),
        l_foot=(-14, -24, 0),
        r_up_leg=(-76, 32, 0),
        r_leg=(22, 28, 0),
        r_foot=(-14, 24, 0),
    )
    run_8 = pose_chain(
        hips_rot=(10, 0, -6),
        spine_lean=20,
        spine_turn=6,
        head_pitch=5,
        l_arm=(18, 40, -48),
        l_fore=(22, 12, -72),
        l_hand=(14, 8, -76),
        r_arm=(14, -36, 20),
        r_fore=(22, -8, 52),
        r_hand=(16, 0, 64),
        **leg_pose,
    )
    run = [
        (0, run_0, (0.0, 0.0, -0.23)),
        (4, run_4, (0.0, -0.02, -0.19)),
        (8, run_8, (0.0, 0.0, -0.25)),
        (12, run_4, (0.0, -0.02, -0.20)),
        (16, run_0, (0.0, 0.0, -0.23)),
    ]

    # Attack (12f = 0.50s): pullback right lance along flank -> explosive forward couched thrust
    atk_4 = pose_chain(
        hips_rot=(8, 0, -22),
        spine_lean=12,
        spine_turn=-22,
        head_yaw=18,
        l_arm=(22, 34, -52),
        l_fore=(24, 10, -76),
        l_hand=(16, 6, -80),
        r_arm=(16, -34, -36),
        r_fore=(28, 4, 22),
        r_hand=(18, 16, 26),
        **leg_pose,
    )
    atk_7 = pose_chain(
        hips_rot=(16, 0, 22),
        spine_lean=28,
        spine_turn=28,
        head_yaw=-16,
        head_pitch=8,
        l_arm=(16, 44, -32),
        l_fore=(20, 16, -62),
        l_hand=(14, 12, -68),
        r_arm=(22, -12, 74),
        r_fore=(16, -4, 84),
        r_hand=(8, -68, 80),
        **leg_pose,
    )
    attack = [
        (0, idle_a, (0.0, 0.0, -0.22)),
        (4, atk_4, (0.0, 0.05, -0.22)),
        (7, atk_7, (0.0, -0.10, -0.20)),
        (12, idle_a, (0.0, 0.0, -0.22)),
    ]

    # Skill (23f = 0.96s): 銀翼聖槍貫陣 — raise lance high as horse rears, then full-charge piercing skewering thrust
    sk_6 = pose_chain(
        hips_rot=(-8, 0, -14),
        spine_lean=-8,
        spine_turn=-16,
        head_pitch=-12,
        l_arm=(24, 34, -56),
        l_fore=(26, 12, -80),
        r_arm=(42, 46, 36),
        r_fore=(54, 56, 48),
        r_hand=(48, 52, 55),
        **leg_pose,
    )
    sk_14 = pose_chain(
        hips_rot=(20, 0, 26),
        spine_lean=34,
        spine_turn=32,
        head_pitch=10,
        l_arm=(18, 44, -34),
        l_fore=(22, 16, -68),
        r_arm=(24, -14, 78),
        r_fore=(18, -6, 86),
        r_hand=(10, -68, 84),
        **leg_pose,
    )
    skill = [
        (0, idle_a, (0.0, 0.0, -0.22)),
        (6, sk_6, (0.0, 0.04, -0.12)),
        (14, sk_14, (0.0, -0.14, -0.21)),
        (23, idle_a, (0.0, 0.0, -0.22)),
    ]

    # Death (12f): rider thrown from saddle to the ground
    d_end = pose_chain(
        hips_rot=(82, 18, -28),
        spine_lean=84,
        head_pitch=70,
        l_arm=(72, 24, -30),
        l_fore=(80, 14, -20),
        r_arm=(76, -24, 32),
        r_fore=(82, -16, 22),
        l_up_leg=(62, -18, -10),
        l_leg=(78, -14, -10),
        r_up_leg=(54, 18, 10),
        r_leg=(74, 14, 10),
    )
    death = [
        (0, idle_a, (0.0, 0.0, -0.22)),
        (5, pose_chain(hips_rot=(18, 12, -24), spine_lean=-18, **leg_pose), (0.0, 0.14, -0.28)),
        (12, d_end, (0.0, 0.24, -0.78)),
    ]

    return {"Idle": idle, "Run": run, "Attack": attack, "Skill": skill, "Death": death}


PACK_BUILDERS = {
    "pack_spear_shield.glb": build_spear_shield_spec,
    "pack_blade_melee.glb": build_blade_melee_spec,
    "pack_dual_blade.glb": build_dual_blade_spec,
    "pack_caster.glb": build_caster_spec,
    "pack_ranged.glb": build_ranged_spec,
    "pack_cavalry_rider.glb": build_cavalry_rider_spec,
}


def bind_nla_tracks(arm_obj: bpy.types.Object, actions: list[bpy.types.Action]):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    anim_data = arm_obj.animation_data
    anim_data.action = None
    for tr in list(anim_data.nla_tracks):
        anim_data.nla_tracks.remove(tr)

    for act in actions:
        tr = anim_data.nla_tracks.new()
        tr.name = act.name
        start_f = int(round(act.frame_range[0]))
        strip = tr.strips.new(act.name, start_f, act)
        strip.name = act.name
        if hasattr(act, "slots") and len(act.slots) > 0:
            slot = next((s for s in act.slots if getattr(s, "target_id_type", "") == "OBJECT"), act.slots[0])
            strip.action_slot = slot


def build_single_pack(filename: str, spec_fn):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RUN_SOURCE_GLB)

    arm_obj = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm_obj is None:
        raise RuntimeError(f"No armature found in {RUN_SOURCE_GLB}")

    # Remove all meshes, materials, and images so pack is pure animation + skeleton
    for obj in list(bpy.data.objects):
        if obj != arm_obj:
            bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)

    base_run_act = arm_obj.animation_data.action if arm_obj.animation_data else None
    if base_run_act is None and bpy.data.actions:
        base_run_act = bpy.data.actions[0]
    if base_run_act is None:
        raise RuntimeError("No base Running action found in run source GLB")

    rest_mats = build_rest_matrices(arm_obj)
    spec = spec_fn()

    actions: list[bpy.types.Action] = []
    for clip_name in ("Idle", "Attack", "Skill", "Death"):
        act = create_keyframed_action(arm_obj, rest_mats, clip_name, spec[clip_name])
        actions.append(act)

    if len(spec["Run"][0]) == 3:
        run_act = create_keyframed_action(arm_obj, rest_mats, "Run", spec["Run"])
    else:
        run_act = create_armed_run_action(arm_obj, rest_mats, base_run_act, spec["Run"])
    actions.insert(1, run_act)

    # Remove original Running action if unused
    if base_run_act in list(bpy.data.actions) and base_run_act not in actions:
        base_run_act.use_fake_user = False
        bpy.data.actions.remove(base_run_act)

    bind_nla_tracks(arm_obj, actions)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    out_path = os.path.join(OUT_DIR, filename)
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_optimize_animation_size=True,
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes, actions={[a.name for a in actions]})")


def main():
    for fname, fn in PACK_BUILDERS.items():
        build_single_pack(fname, fn)


if __name__ == "__main__":
    main()
