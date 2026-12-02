---
name: hero-3d-pipeline
description: Standard operating procedure for creating and upgrading 3D female hero models, forged-metal weapon attachments, and shared profession animation packs in Mygame using Meshy AI, Blender 4.5, and Three.js. Trigger whenever the user asks to create the next 3D hero, add a hero .glb, build hero weapons, or extend animPacks in this project.
---

# Mygame 3D Hero Production Skill

When the user asks to create or upgrade a 3D hero in this repository, **read [docs/HERO_3D_PIPELINE.md](../../../docs/HERO_3D_PIPELINE.md) first** and follow its 6-step SOP strictly.

## Key Operational Rules

1. **Always check hero metadata & portrait first**:
   - Read `public/assets/heroes/hero_<id>.jpg` and inspect `HERO_TEMPLATES` in `src/data/gameData.ts` so the T-Pose reference image and Blender weapons match the hero's exact CG outfit, palette, and class.
2. **Respect Meshy credit confirmation**:
   - Before calling paid Meshy tools (`image_to_3d`, `rig_model`), read the `meshy` skill (`C:\Users\USER\.gemini\config\plugins\meshy\skills\meshy\SKILL.md`) and explicitly confirm credit cost with the user before submitting jobs.
   - Generate a **weapon-free, symmetrical T-Pose** reference image first, and download **only 1 rigged base `.glb`** per hero into `raw_assets/models/` (never download separate walk/run mesh duplicates; heroes reuse `public/assets/models/anims/pack_*.glb`).
3. **Run Blender 4.5 (`D:\Blender\blender.exe`) with `BypassSandbox: true`**:
   - Optimize base hero `.glb` with `scripts/optimize_hero_glb.py` (`--target-tris 5500 --tex-size 1024 --webp-quality 82`).
   - Build weapons in `scripts/build_weapons.py` following all 4 anti-plastic forged-metal rules: Box UVs + `create_brushed_metal_maps(256)`, `EDGE_SPLIT` (`38°`), `metallic >= 0.82` for metals (avoid `0.4–0.6`), and `finalize_and_export(...)`.
4. **Never guess Three.js attachment rotations**:
   - Three.js `rotation.set(rx, ry, rz)` is intrinsic XYZ (`Rx @ Ry @ Rz`), which equals Blender's `R_local.to_euler('ZYX')`.
   - Always render both `Run` and `Idle` verification views with Blender Cycles (`Rx @ Ry @ Rz` simulation, e.g. via `scripts/verify_valkyrie_render.py` pattern) to `scratch/` and inspect them with `read_file` to confirm outward facing and zero hand/arm clipping before finalizing `public/assets/models/manifest.json`.
5. **Final checks**:
   - Update `public/assets/models/manifest.json` and mark the hero done in `docs/HERO_3D_PIPELINE.md`'s 10-Hero Tracker Table.
   - Run `npm.cmd run build` and verify exit code `0`.
