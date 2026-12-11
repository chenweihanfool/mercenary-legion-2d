"""Verify 002 structure renders and generate docs/art/previews/002-structures.png.

Usage:
    python docs/art/blender/002/make_preview.py
"""

import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", ".."))
STRUCT_DIR = os.path.join(REPO_ROOT, "public", "assets", "battle", "structures")
ANCHORS_PATH = os.path.join(STRUCT_DIR, "anchors.json")
SOLDIER_PATH = os.path.join(REPO_ROOT, "public", "assets", "battle", "soldier_spear", "idle.png")
PREVIEW_PATH = os.path.join(REPO_ROOT, "docs", "art", "previews", "002-structures.png")

ORTHO_SCALE = 9.2
CAM_PITCH_DEG = 35.0


def make_checkerboard(width: int, height: int, cell: int = 16) -> Image.Image:
    y, x = np.mgrid[0:height, 0:width]
    pattern = ((x // cell) + (y // cell)) % 2
    arr = np.zeros((height, width, 4), dtype=np.uint8)
    arr[pattern == 0] = [0x2B, 0x2B, 0x2B, 255]
    arr[pattern == 1] = [0x36, 0x36, 0x36, 255]
    return Image.fromarray(arr, mode="RGBA")


def verify_png(path: str):
    im = Image.open(path)
    if im.size != (512, 512):
        raise RuntimeError(f"{path}: expected 512x512, got {im.size}")
    if im.mode != "RGBA":
        raise RuntimeError(f"{path}: expected RGBA, got {im.mode}")
    alpha = np.array(im)[:, :, 3]
    ys, xs = np.where(alpha > 8)
    if len(xs) == 0:
        raise RuntimeError(f"{path}: image is completely transparent!")
    left = int(xs.min())
    right = 511 - int(xs.max())
    top = int(ys.min())
    bottom = 511 - int(ys.max())
    min_margin = min(left, right, top, bottom)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))
    height = int(ys.max() - ys.min() + 1)
    width = int(xs.max() - xs.min() + 1)
    print(
        f"[VERIFY] {os.path.basename(path)}: size={im.size}, mode={im.mode}, "
        f"bbox={bbox}, w={width}px, h={height}px, "
        f"margins(L/R/T/B)=({left}/{right}/{top}/{bottom})"
    )
    if min_margin < 8:
        raise RuntimeError(f"{path}: margin < 8 px (min={min_margin})")
    return im


def draw_cross(draw: ImageDraw.ImageDraw, x: int, y: int, color, r: int = 5):
    draw.line([(x - r, y), (x + r, y)], fill=color, width=2)
    draw.line([(x, y - r), (x, y + r)], fill=color, width=2)
    draw.ellipse([(x - 2, y - 2), (x + 2, y + 2)], fill=color)


def main():
    tower_path = os.path.join(STRUCT_DIR, "tower.png")
    if not os.path.exists(tower_path):
        raise FileNotFoundError(f"Missing {tower_path}")
    tower_im = verify_png(tower_path)

    with open(ANCHORS_PATH, "r", encoding="utf-8") as f:
        anchors = json.load(f)
    tower_anchor = anchors["tower"]

    # Canvas: 820 x 512 (512 tower | 150 soldier scale ref | 158 130px mini tower)
    canvas_w, canvas_h = 820, 512
    bg = make_checkerboard(canvas_w, canvas_h, cell=16)

    # 1. Paste tower at (0, 0)
    bg.alpha_composite(tower_im, (0, 0))

    # 2. Scale soldier_spear frame 1 (256x256, feet at y=240) to 1.7m world height
    # Projected vertical factor = sin(55 deg) = cos(35 deg) = 0.81915
    # 1.7m in 512px ortho_scale=9.2 -> 1.7 * 0.81915 * 512 / 9.2 = 77.5 px (~78 px)
    soldier_sheet = Image.open(SOLDIER_PATH).convert("RGBA")
    cell_0 = soldier_sheet.crop((0, 0, 256, 256))
    s_alpha = np.array(cell_0)[:, :, 3]
    s_ys, s_xs = np.where(s_alpha > 10)
    # Use foot row y=240 and top of sprite (plume extends ~18% above helmet)
    # 182 px sprite height corresponds to ~1.7m body + ~0.2m plume -> scale factor by 78 / 160
    scale_px_per_m = math.cos(math.radians(CAM_PITCH_DEG)) * 512.0 / ORTHO_SCALE
    target_body_h = 1.7 * scale_px_per_m  # ~77.5 px
    # In soldier_spear frame 1, body without top plume is ~162 px out of 182 px
    raw_h = int(s_ys.max() - s_ys.min() + 1)
    scale = target_body_h / max(1, raw_h * 0.89)
    new_w = max(1, int(round(256 * scale)))
    new_h = max(1, int(round(256 * scale)))
    soldier_scaled = cell_0.resize((new_w, new_h), Image.Resampling.LANCZOS)
    foot_y_in_scaled = int(round(240.0 * scale))
    sx_pos = 512 + (150 - new_w) // 2
    sy_pos = 448 - foot_y_in_scaled
    bg.alpha_composite(soldier_scaled, (sx_pos, sy_pos))
    print(f"[SOLDIER] raw_h={raw_h}px, target_body={target_body_h:.1f}px, scaled_cell=({new_w},{new_h})")

    # 3. Downscaled tower (~130 px height) on the right to check battle-scale readability
    t_alpha = np.array(tower_im)[:, :, 3]
    t_ys, t_xs = np.where(t_alpha > 8)
    t_h = int(t_ys.max() - t_ys.min() + 1)
    mini_scale = 130.0 / t_h
    mw = int(round(512 * mini_scale))
    mh = int(round(512 * mini_scale))
    tower_mini = tower_im.resize((mw, mh), Image.Resampling.LANCZOS)
    mini_foot_y = int(round(448 * mini_scale))
    mx_pos = 662 + (158 - mw) // 2
    my_pos = 448 - mini_foot_y
    bg.alpha_composite(tower_mini, (mx_pos, my_pos))

    # 4. Draw y=448 red ground line and anchor markers
    draw = ImageDraw.Draw(bg)
    draw.line([(0, 448), (canvas_w - 1, 448)], fill=(235, 55, 55, 255), width=1)
    # Panel dividers
    draw.line([(512, 0), (512, canvas_h - 1)], fill=(90, 90, 90, 200), width=1)
    draw.line([(662, 0), (662, canvas_h - 1)], fill=(90, 90, 90, 200), width=1)

    # Markers on tower panel
    fx, fy = tower_anchor["foot"]
    draw_cross(draw, fx, fy, (60, 235, 90, 255), r=6)  # green = foot
    for flx, fly, _ in tower_anchor["flags"]:
        draw_cross(draw, flx, fly, (50, 225, 245, 255), r=6)  # cyan = flag
    lx, ly = tower_anchor["label"]
    draw_cross(draw, lx, ly, (250, 220, 60, 255), r=5)  # yellow = label

    os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)
    bg.save(PREVIEW_PATH)
    print(f"[PREVIEW] Saved {PREVIEW_PATH}")


if __name__ == "__main__":
    main()
