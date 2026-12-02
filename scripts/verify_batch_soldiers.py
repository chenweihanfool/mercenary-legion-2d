"""Batch calibration & headless Blender Cycles verification for 5 ally soldiers:
  - soldier_shield  (spear_shield + soldier_shortsword.glb + soldier_kite_shield.glb)
  - soldier_spear   (spear_shield + soldier_halberd.glb)
  - soldier_sword   (blade_melee  + soldier_greatsword.glb)
  - soldier_cavalry (spear_shield + soldier_lance.glb + soldier_kite_shield.glb)
  - soldier_archer  (ranged       + soldier_longbow.glb)

Matches ThreeGltfRegistry.retargetClip() and Three.js intrinsic XYZ Euler (Rx @ Ry @ Rz) 1:1.

Usage:
  D:\Blender\blender.exe --background --python scripts/verify_batch_soldiers.py -- --solve
  D:\Blender\blender.exe --background --python scripts/verify_batch_soldiers.py -- --render <out_dir> [soldier_id]
"""

import json
import os
import sys
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from verify_batch_heroes import (
    ANIMS_DIR,
    MODELS_DIR,
    ROOT_DIR,
    WEAPONS_DIR,
    render_view,
    solve_hero_sockets,
)

SOLDIER_CONFIGS = {
    "soldier_shield": {
        "hero_glb": os.path.join(MODELS_DIR, "soldier_shield.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_spear_shield.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "soldier_shortsword.glb"),
                "url": "/assets/models/weapons/soldier_shortsword.glb",
                "blade_dir": (-0.22, -0.78, 0.58),
                "edge_dir": (0.10, -0.58, -0.81),
                "palm_offset": (0.0, -0.025, -0.015),
                "scale": 0.94,
            },
            {
                "bone": "LeftForeArm",
                "weapon_glb": os.path.join(WEAPONS_DIR, "soldier_kite_shield.glb"),
                "url": "/assets/models/weapons/soldier_kite_shield.glb",
                "blade_dir": (0.22, -0.22, 0.95),
                "edge_dir": (0.55, -0.80, -0.24),
                "palm_offset": (0.160, -0.215, -0.082),
                "scale": 0.88,
            },
        ],
    },
    "soldier_spear": {
        "hero_glb": os.path.join(MODELS_DIR, "soldier_spear.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_spear_shield.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "soldier_halberd.glb"),
                "url": "/assets/models/weapons/soldier_halberd.glb",
                "blade_dir": (-0.14, -0.56, 0.82),
                "edge_dir": (0.0, -0.82, -0.57),
                "palm_offset": (-0.012, -0.030, -0.018),
                "scale": 0.94,
            }
        ],
    },
    "soldier_sword": {
        "hero_glb": os.path.join(MODELS_DIR, "soldier_sword.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_blade_melee.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "soldier_greatsword.glb"),
                "url": "/assets/models/weapons/soldier_greatsword.glb",
                "blade_dir": (-0.28, -0.78, 0.56),
                "edge_dir": (0.10, -0.58, -0.81),
                "palm_offset": (0.0, -0.025, -0.015),
                "scale": 0.94,
            }
        ],
    },
    "soldier_cavalry": {
        "hero_glb": os.path.join(MODELS_DIR, "soldier_cavalry.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_spear_shield.glb"),
        "aims": [
            {
                "bone": "RightHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "soldier_lance.glb"),
                "url": "/assets/models/weapons/soldier_lance.glb",
                "blade_dir": (-0.14, -0.56, 0.82),
                "edge_dir": (0.0, -0.82, -0.57),
                "palm_offset": (-0.012, -0.030, -0.018),
                "scale": 0.94,
            },
            {
                "bone": "LeftForeArm",
                "weapon_glb": os.path.join(WEAPONS_DIR, "soldier_kite_shield.glb"),
                "url": "/assets/models/weapons/soldier_kite_shield.glb",
                "blade_dir": (0.22, -0.22, 0.95),
                "edge_dir": (0.55, -0.80, -0.24),
                "palm_offset": (0.160, -0.215, -0.082),
                "scale": 0.80,
            },
        ],
    },
    "soldier_archer": {
        "hero_glb": os.path.join(MODELS_DIR, "soldier_archer.glb"),
        "pack_glb": os.path.join(ANIMS_DIR, "pack_ranged.glb"),
        "aims": [
            {
                "bone": "LeftHand",
                "weapon_glb": os.path.join(WEAPONS_DIR, "soldier_longbow.glb"),
                "url": "/assets/models/weapons/soldier_longbow.glb",
                "blade_dir": (0.08, -0.10, 0.99),
                "edge_dir": (0.20, -0.98, -0.08),
                "palm_offset": (0.015, -0.025, 0.005),
                "scale": 0.94,
            }
        ],
    },
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    mode_render = "--render" in argv

    solved = {}
    for sid, cfg in SOLDIER_CONFIGS.items():
        if not os.path.exists(cfg["hero_glb"]):
            continue
        solved[sid] = solve_hero_sockets(sid, cfg)

    print("SOLVED_SOLDIER_SOCKETS_JSON_START")
    print(json.dumps(solved, indent=2))
    print("SOLVED_SOLDIER_SOCKETS_JSON_END")

    if mode_render:
        idx = argv.index("--render")
        out_dir = argv[idx + 1] if len(argv) > idx + 1 else os.path.join(ROOT_DIR, "scratch")
        only_id = argv[idx + 2] if len(argv) > idx + 2 else None

        for sid, cfg in SOLDIER_CONFIGS.items():
            if sid not in solved:
                continue
            if only_id and sid != only_id:
                continue
            specs = solved[sid]["attachments"]
            tag = sid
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
        print("BATCH_SOLDIERS_RENDER_DONE")


if __name__ == "__main__":
    main()
