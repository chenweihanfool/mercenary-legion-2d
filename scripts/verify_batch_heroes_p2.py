"""Batch calibration & headless Blender Cycles verification for Phase 1 remaining 4 heroes:
  - hero_dancer (caster       + dancer_chakram.glb x2)
  - hero_archer (ranged       + archer_bow.glb)
  - hero_gunner (ranged       + gunner_cannon.glb)
  - hero_knight (spear_shield + knight_lance.glb + knight_shield.glb)

Matches ThreeGltfRegistry.retargetClip() and Three.js intrinsic XYZ Euler (Rx @ Ry @ Rz) 1:1.

Usage:
  D:\Blender\blender.exe --background --python scripts/verify_batch_heroes_p2.py -- --solve
  D:\Blender\blender.exe --background --python scripts/verify_batch_heroes_p2.py -- --render <out_dir> [hero_id]
"""

import json
import math
import os
import sys
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from verify_batch_heroes import (
    ANIMS_DIR,
    MODELS_DIR,
    ROOT_DIR,
    WEAPONS_DIR,
    get_mesh_z_bounds,
    render_view,
    setup_posed_hero,
    solve_hero_sockets,
)

HERO_CONFIGS_P2 = {
    "hero_dancer": {
        "hero_glb": os.path.join(MODELS_DIR, "hero_dancer.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_caster.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "dancer_chakram.glb"),
                "url": "/assets/models/weapons/dancer_chakram.glb",
                "blade_dir": (-0.35, -0.82, 0.45),
                "edge_dir": (-0.60, -0.10, 0.79),
                "palm_offset": (-0.046, -0.092, 0.032),
                "scale": 0.78,
            },
            {
                "bone": "LeftHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "dancer_chakram.glb"),
                "url": "/assets/models/weapons/dancer_chakram.glb",
                "blade_dir": (0.35, -0.82, 0.45),
                "edge_dir": (0.60, -0.10, 0.79),
                "palm_offset": (0.046, -0.092, 0.032),
                "scale": 0.78,
            },
        ],
    },
    "hero_archer": {
        "hero_glb": os.path.join(MODELS_DIR, "hero_archer.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_ranged.glb"),
        "aims": [
            {
                "bone": "LeftHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "archer_bow.glb"),
                "url": "/assets/models/weapons/archer_bow.glb",
                "blade_dir": (0.08, -0.10, 0.99),
                "edge_dir": (0.20, -0.98, -0.08),
                "palm_offset": (0.015, -0.025, 0.005),
                "scale": 0.92,
            }
        ],
    },
    "hero_gunner": {
        "hero_glb": os.path.join(MODELS_DIR, "hero_gunner.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_ranged.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "gunner_cannon.glb"),
                "url": "/assets/models/weapons/gunner_cannon.glb",
                "blade_dir": (0.14, -0.98, 0.06),
                "edge_dir": (0.0, 0.06, 0.998),
                "palm_offset": (-0.022, -0.025, -0.032),
                "scale": 0.92,
            }
        ],
    },
    "hero_knight": {
        "hero_glb": os.path.join(MODELS_DIR, "hero_knight.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_spear_shield.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "knight_lance.glb"),
                "url": "/assets/models/weapons/knight_lance.glb",
                "blade_dir": (-0.14, -0.56, 0.82),
                "edge_dir": (0.0, -0.82, -0.57),
                "palm_offset": (-0.012, -0.030, -0.018),
                "scale": 0.92,
            },
            {
                "bone": "LeftForeArm",
                "weapon_glb": os.path.join(WEAPONS_DIR, "knight_shield.glb"),
                "url": "/assets/models/weapons/knight_shield.glb",
                "blade_dir": (0.22, -0.22, 0.95),
                "edge_dir": (0.55, -0.80, -0.24),
                "palm_offset": (0.160, -0.215, -0.082),
                "scale": 0.88,
            },
        ],
    },
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    mode_render = "--render" in argv

    solved = {}
    for hero_id, cfg in HERO_CONFIGS_P2.items():
        if not os.path.exists(cfg["hero_glb"]):
            continue
        solved[hero_id] = solve_hero_sockets(hero_id, cfg)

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

        for hero_id, cfg in HERO_CONFIGS_P2.items():
            if hero_id not in solved:
                continue
            if only_hero and hero_id != only_hero:
                continue
            specs = solved[hero_id]["attachments"]
            tag = hero_id.replace("hero_", "")
            render_view(cfg["hero_glb"], cfg["pack_glb"], specs, "Idle", 0, Vector((0.65, -2.65, 1.48)), os.path.join(out_dir, f"verify_{tag}_idle.png"))
            render_view(cfg["hero_glb"], cfg["pack_glb"], specs, "Run", 0, Vector((-1.45, -2.45, 1.45)), os.path.join(out_dir, f"verify_{tag}_run.png"))
            render_view(cfg["hero_glb"], cfg["pack_glb"], specs, "Attack", 7, Vector((-1.45, -2.40, 1.50)), os.path.join(out_dir, f"verify_{tag}_attack.png"))

            bones_used = {a["bone"] for a in cfg["aims"]}
            if "RightHand" in bones_used:
                render_view(
                    cfg["hero_glb"], cfg["pack_glb"], specs, "Idle", 0, Vector((0.0, 0.0, 0.0)),
                    os.path.join(out_dir, f"verify_{tag}_rhand.png"),
                    focus_bone="RightHand", cam_offset=Vector((-0.55, -0.75, 0.30)),
                )
            if "LeftHand" in bones_used:
                render_view(
                    cfg["hero_glb"], cfg["pack_glb"], specs, "Idle", 0, Vector((0.0, 0.0, 0.0)),
                    os.path.join(out_dir, f"verify_{tag}_lhand.png"),
                    focus_bone="LeftHand", cam_offset=Vector((0.55, -0.75, 0.30)),
                )
            if "LeftForeArm" in bones_used:
                render_view(
                    cfg["hero_glb"], cfg["pack_glb"], specs, "Idle", 0, Vector((0.0, 0.0, 0.0)),
                    os.path.join(out_dir, f"verify_{tag}_larm.png"),
                    focus_bone="LeftForeArm", cam_offset=Vector((0.65, -0.75, 0.28)),
                )
        print("BATCH_P2_RENDER_DONE")


if __name__ == "__main__":
    main()
