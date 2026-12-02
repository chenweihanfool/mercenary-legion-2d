"""Headless Blender 4.5 script to optimize, merge animations, and compress hero .glb assets.

Usage:
  blender --background --python scripts/optimize_hero_glb.py -- \\
    --input raw_assets/models/hero_valkyrie_walk.glb \\
    --anim Running=raw_assets/models/hero_valkyrie_run.glb \\
    --output public/assets/models/hero_valkyrie.glb
"""

import argparse
import math
import os
import sys
import bpy
from mathutils import Matrix


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Optimize and merge hero GLB assets in Blender")
    parser.add_argument("--input", required=True, help="Primary .glb file (mesh, armature, base animation)")
    parser.add_argument("--output", required=True, help="Output optimized .glb path")
    parser.add_argument(
        "--anim",
        action="append",
        default=[],
        help="Additional animation source in ClipName=path.glb format (repeatable)",
    )
    parser.add_argument("--base-anim-name", default=None, help="Optional rename for primary GLB base animation")
    parser.add_argument("--target-tris", type=int, default=5500, help="Target triangle count per rigged mesh")
    parser.add_argument("--tex-size", type=int, default=1024, help="Max texture width/height in pixels")
    parser.add_argument("--webp-quality", type=int, default=82, help="WebP compression quality (1-100)")
    parser.add_argument("--roughness", type=float, default=0.55, help="Fallback roughness if unlinked and >= 0.95")
    parser.add_argument("--metallic", type=float, default=0.08, help="Fallback metallic if unlinked and == 0.0")
    parser.add_argument("--no-draco", action="store_true", help="Disable Draco mesh compression")
    parser.add_argument("--normalize-tpose", action="store_true", help="Lift A-pose arms into horizontal T-pose rest pose")
    return parser.parse_args(argv)


def find_rigged_meshes(armature: bpy.types.Object) -> list[bpy.types.Object]:
    rigged = []
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        is_parented = obj.parent == armature
        has_arm_mod = any(
            m.type == "ARMATURE" and m.object == armature for m in obj.modifiers
        )
        if is_parented or has_arm_mod:
            rigged.append(obj)
    return rigged


def collect_armature_actions(armature: bpy.types.Object, base_name_override: str | None) -> list[tuple[str, bpy.types.Action]]:
    collected: list[tuple[str, bpy.types.Action]] = []
    seen: set[bpy.types.Action] = set()
    anim_data = armature.animation_data
    if anim_data:
        if anim_data.action and anim_data.action not in seen:
            act = anim_data.action
            if base_name_override:
                act.name = base_name_override
            act.use_fake_user = True
            seen.add(act)
            collected.append((act.name, act))
        for track in anim_data.nla_tracks:
            for strip in track.strips:
                act = strip.action
                if act and act not in seen:
                    act.use_fake_user = True
                    seen.add(act)
                    collected.append((act.name, act))

    if not collected:
        for act in bpy.data.actions:
            if act not in seen:
                if base_name_override:
                    act.name = base_name_override
                act.use_fake_user = True
                seen.add(act)
                collected.append((act.name, act))
                break

    return collected


def remove_unused_datablocks(new_objs, new_meshes, new_arms, new_mats, new_imgs, keep_actions):
    for obj in new_objs:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in new_meshes:
        if mesh.name in bpy.data.meshes and mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for arm in new_arms:
        if arm.name in bpy.data.armatures and arm.users == 0:
            bpy.data.armatures.remove(arm)
    for mat in new_mats:
        if mat.name in bpy.data.materials and mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in new_imgs:
        if img.name in bpy.data.images and img.users == 0:
            bpy.data.images.remove(img)
    for act in list(bpy.data.actions):
        if act not in keep_actions and act.users == 0:
            bpy.data.actions.remove(act)


def import_extra_animations(anim_specs: list[str], collected: list[tuple[str, bpy.types.Action]]):
    keep_actions = {act for _, act in collected}

    for spec in anim_specs:
        if "=" not in spec:
            raise ValueError(f"Invalid --anim '{spec}'. Expected ClipName=path.glb")
        clip_name, raw_path = spec.split("=", 1)
        anim_path = os.path.abspath(raw_path)

        prev_objs = set(bpy.data.objects)
        prev_acts = set(bpy.data.actions)
        prev_meshes = set(bpy.data.meshes)
        prev_arms = set(bpy.data.armatures)
        prev_mats = set(bpy.data.materials)
        prev_imgs = set(bpy.data.images)

        bpy.ops.import_scene.gltf(filepath=anim_path)

        new_objs = [o for o in bpy.data.objects if o not in prev_objs]
        new_acts = [a for a in bpy.data.actions if a not in prev_acts]
        new_meshes = [m for m in bpy.data.meshes if m not in prev_meshes]
        new_arms = [a for a in bpy.data.armatures if a not in prev_arms]
        new_mats = [m for m in bpy.data.materials if m not in prev_mats]
        new_imgs = [i for i in bpy.data.images if i not in prev_imgs]

        chosen_act = None
        for obj in new_objs:
            if obj.type == "ARMATURE" and obj.animation_data and obj.animation_data.action:
                chosen_act = obj.animation_data.action
                break
        if chosen_act is None and new_acts:
            chosen_act = new_acts[0]

        if chosen_act is None:
            raise RuntimeError(f"No animation action found in '{anim_path}'")

        chosen_act.name = clip_name
        chosen_act.use_fake_user = True
        keep_actions.add(chosen_act)
        collected.append((clip_name, chosen_act))

        remove_unused_datablocks(new_objs, new_meshes, new_arms, new_mats, new_imgs, keep_actions)


def bind_actions_as_nla(armature: bpy.types.Object, actions: list[tuple[str, bpy.types.Action]]):
    if armature.animation_data is None:
        armature.animation_data_create()

    anim_data = armature.animation_data
    anim_data.action = None
    for track in list(anim_data.nla_tracks):
        anim_data.nla_tracks.remove(track)

    for clip_name, action in actions:
        track = anim_data.nla_tracks.new()
        track.name = clip_name
        start_frame = int(round(action.frame_range[0]))
        strip = track.strips.new(clip_name, start_frame, action)
        strip.name = clip_name
        # Blender 4.5+ Action Slots support
        if hasattr(action, "slots") and len(action.slots) > 0:
            chosen_slot = None
            for slot in action.slots:
                if getattr(slot, "target_id_type", "") == "OBJECT":
                    chosen_slot = slot
                    break
            if chosen_slot is None:
                chosen_slot = action.slots[0]
            strip.action_slot = chosen_slot


def count_tris(mesh_obj: bpy.types.Object) -> int:
    return sum(max(1, len(p.vertices) - 2) for p in mesh_obj.data.polygons)


def normalize_arms_to_tpose(armature: bpy.types.Object, rigged_meshes: list[bpy.types.Object]) -> bool:
    """Lift A-pose LeftArm/RightArm into a horizontal T-pose and bake into rest pose."""
    if "LeftArm" not in armature.data.bones or "RightArm" not in armature.data.bones:
        return False

    arm_rot = armature.matrix_world.to_3x3().normalized()
    v_l = (arm_rot @ armature.data.bones["LeftArm"].matrix_local.to_3x3()).col[1].normalized()
    v_r = (arm_rot @ armature.data.bones["RightArm"].matrix_local.to_3x3()).col[1].normalized()
    angle_l = math.atan2(-v_l.z, v_l.x)
    angle_r = math.atan2(-v_r.z, -v_r.x)

    if angle_l <= math.radians(12.0) and angle_r <= math.radians(12.0):
        print(f"T-Pose check: already horizontal (angle_l={math.degrees(angle_l):.1f}d, angle_r={math.degrees(angle_r):.1f}d)")
        return False

    print(f"Normalizing A-Pose arms to T-Pose (angle_l={math.degrees(angle_l):.1f}d, angle_r={math.degrees(angle_r):.1f}d)")
    if armature.animation_data:
        armature.animation_data.action = None
        for tr in list(armature.animation_data.nla_tracks):
            armature.animation_data.nla_tracks.remove(tr)

    armature.data.pose_position = "POSE"
    for pb in armature.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    if angle_l > math.radians(12.0):
        pb_l = armature.pose.bones["LeftArm"]
        r_rest = (arm_rot @ pb_l.bone.matrix_local.to_3x3()).normalized()
        r_world_delta = Matrix.Rotation(-angle_l, 3, "Y")
        pb_l.rotation_quaternion = (r_rest.inverted() @ r_world_delta @ r_rest).to_quaternion()

    if angle_r > math.radians(12.0):
        pb_r = armature.pose.bones["RightArm"]
        r_rest = (arm_rot @ pb_r.bone.matrix_local.to_3x3()).normalized()
        r_world_delta = Matrix.Rotation(angle_r, 3, "Y")
        pb_r.rotation_quaternion = (r_rest.inverted() @ r_world_delta @ r_rest).to_quaternion()

    bpy.context.view_layer.update()
    for bname in ("LeftArm", "LeftForeArm", "RightArm", "RightForeArm"):
        pb = armature.pose.bones.get(bname)
        if pb:
            dv = (armature.matrix_world @ pb.matrix).to_3x3().normalized().col[1]
            print(f"  Posed {bname}: dir=({dv.x:.3f}, {dv.y:.3f}, {dv.z:.3f})")

    for obj in rigged_meshes:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        for m in list(obj.modifiers):
            if m.type == "ARMATURE":
                bpy.ops.object.modifier_apply(modifier=m.name)

    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    for obj in rigged_meshes:
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = armature
        obj.parent = armature

    bpy.context.view_layer.update()
    for bname in ("LeftArm", "RightArm"):
        dv = (arm_rot @ armature.data.bones[bname].matrix_local.to_3x3()).col[1].normalized()
        print(f"  Baked rest {bname}: dir=({dv.x:.3f}, {dv.y:.3f}, {dv.z:.3f})")

    return True


def decimate_in_rest_pose(armature: bpy.types.Object, meshes: list[bpy.types.Object], target_tris: int) -> list[tuple[str, int, int]]:
    stats = []
    prev_pose_pos = armature.data.pose_position
    armature.data.pose_position = "REST"
    bpy.context.view_layer.update()

    try:
        for obj in meshes:
            # Weld split triangle vertices along UV seams so Decimate does not tear open cracks
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.mesh.remove_doubles(threshold=0.0001)
            bpy.ops.object.mode_set(mode="OBJECT")

            if getattr(obj.data, "has_custom_normals", False):
                try:
                    bpy.ops.mesh.customdata_custom_splitnormals_clear()
                except Exception:
                    pass
            for poly in obj.data.polygons:
                poly.use_smooth = True

            before = count_tris(obj)
            if before <= target_tris:
                stats.append((obj.name, before, before))
                continue

            arm_mods = [m for m in obj.modifiers if m.type == "ARMATURE"]
            prev_vis = [m.show_viewport for m in arm_mods]
            for m in arm_mods:
                m.show_viewport = False

            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj

            mod = obj.modifiers.new(name="OptimizeDecimate", type="DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = max(0.05, min(1.0, target_tris / float(before)))
            mod.use_collapse_triangulate = True
            bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
            bpy.ops.object.modifier_apply(modifier=mod.name)

            for m, vis in zip(arm_mods, prev_vis):
                m.show_viewport = vis

            after = count_tris(obj)
            stats.append((obj.name, before, after))
    finally:
        armature.data.pose_position = prev_pose_pos
        bpy.context.view_layer.update()

    return stats


def optimize_materials_and_textures(
    meshes: list[bpy.types.Object], tex_size: int, roughness: float, metallic: float
) -> list[tuple[str, tuple[int, int], tuple[int, int]]]:
    mats: set[bpy.types.Material] = set()
    for obj in meshes:
        for slot in obj.material_slots:
            if slot.material:
                mats.add(slot.material)

    images: set[bpy.types.Image] = set()
    for mat in mats:
        if not mat.use_nodes or not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                images.add(node.image)
            elif node.type == "BSDF_PRINCIPLED":
                r_in = node.inputs.get("Roughness")
                if r_in and not r_in.is_linked and r_in.default_value >= 0.95:
                    r_in.default_value = roughness
                m_in = node.inputs.get("Metallic")
                if m_in and not m_in.is_linked and m_in.default_value == 0.0:
                    m_in.default_value = metallic

    tex_stats = []
    for img in images:
        w, h = img.size[0], img.size[1]
        if w <= 0 or h <= 0:
            continue
        orig = (w, h)
        longest = max(w, h)
        if longest > tex_size:
            scale = tex_size / float(longest)
            nw = max(4, int(round(w * scale)))
            nh = max(4, int(round(h * scale)))
            img.scale(nw, nh)
        if not img.packed_file:
            img.pack()
        tex_stats.append((img.name, orig, (img.size[0], img.size[1])))
    return tex_stats


def main():
    args = parse_args()
    in_path = os.path.abspath(args.input)
    out_path = os.path.abspath(args.output)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=in_path)

    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not armatures:
        raise RuntimeError(f"No armature found in '{in_path}'")
    main_arm = armatures[0]

    rigged_meshes = find_rigged_meshes(main_arm)
    if not rigged_meshes:
        raise RuntimeError(f"No rigged meshes attached to '{main_arm.name}'")

    tpose_normalized = False
    if args.normalize_tpose:
        tpose_normalized = normalize_arms_to_tpose(main_arm, rigged_meshes)

    actions = [] if tpose_normalized else collect_armature_actions(main_arm, args.base_anim_name)
    if args.anim:
        import_extra_animations(args.anim, actions)

    bind_actions_as_nla(main_arm, actions)
    tri_stats = decimate_in_rest_pose(main_arm, rigged_meshes, args.target_tris)
    tex_stats = optimize_materials_and_textures(
        rigged_meshes, args.tex_size, args.roughness, args.metallic
    )

    bpy.ops.object.select_all(action="DESELECT")
    main_arm.select_set(True)
    for obj in rigged_meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = main_arm

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_image_format="WEBP",
        export_image_webp_fallback=False,
        export_image_quality=args.webp_quality,
        export_draco_mesh_compression_enable=not args.no_draco,
        export_draco_mesh_compression_level=6,
        export_animations=len(actions) > 0,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_optimize_animation_size=True,
    )

    out_bytes = os.path.getsize(out_path)
    print("=== OPTIMIZE_HERO_GLB_SUMMARY ===")
    print(f"Output: {out_path} ({out_bytes} bytes / {out_bytes / 1024:.1f} KB)")
    for name, b, a in tri_stats:
        print(f"Mesh '{name}': {b} -> {a} tris")
    for name, orig, res in tex_stats:
        print(f"Texture '{name}': {orig[0]}x{orig[1]} -> {res[0]}x{res[1]}")
    print(f"Animations ({len(actions)}): {[name for name, _ in actions]}")


if __name__ == "__main__":
    main()
