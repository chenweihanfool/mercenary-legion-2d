"""Verify all 002 structure renders and generate docs/art/previews/002-structures.png.

Usage:
    python docs/art/blender/002/make_preview.py
"""

import json
import math
import os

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
STRUCT_KEYS = ["banner", "tower", "supply", "keep", "camp", "camp_ruined"]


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
    with open(ANCHORS_PATH, "r", encoding="utf-8") as f:
        anchors = json.load(f)

    missing = [k for k in STRUCT_KEYS if k not in anchors]
    if missing:
        raise RuntimeError(f"anchors.json missing keys: {missing}")

    images = {}
    for key in STRUCT_KEYS:
        png_path = os.path.join(STRUCT_DIR, f"{key}.png")
        if not os.path.exists(png_path):
            raise FileNotFoundError(f"Missing {png_path}")
        images[key] = verify_png(png_path)

    # Canvas: 6 * 512 + 160 = 3232 x 512
    panel_w = 512
    soldier_w = 160
    canvas_w = len(STRUCT_KEYS) * panel_w + soldier_w
    canvas_h = 512
    bg = make_checkerboard(canvas_w, canvas_h, cell=16)

    for idx, key in enumerate(STRUCT_KEYS):
        bg.alpha_composite(images[key], (idx * panel_w, 0))

    # Scale soldier_spear frame 1 (256x256, feet at y=240) to 1.7m world height
    soldier_sheet = Image.open(SOLDIER_PATH).convert("RGBA")
    cell_0 = soldier_sheet.crop((0, 0, 256, 256))
    s_alpha = np.array(cell_0)[:, :, 3]
    s_ys, _ = np.where(s_alpha > 10)
    scale_px_per_m = math.cos(math.radians(CAM_PITCH_DEG)) * 512.0 / ORTHO_SCALE
    target_body_h = 1.7 * scale_px_per_m  # ~77.5 px
    raw_h = int(s_ys.max() - s_ys.min() + 1)
    scale = target_body_h / max(1, raw_h * 0.89)
    new_w = max(1, int(round(256 * scale)))
    new_h = max(1, int(round(256 * scale)))
    soldier_scaled = cell_0.resize((new_w, new_h), Image.Resampling.LANCZOS)
    foot_y_in_scaled = int(round(240.0 * scale))
    sx_pos = len(STRUCT_KEYS) * panel_w + (soldier_w - new_w) // 2
    sy_pos = 448 - foot_y_in_scaled
    bg.alpha_composite(soldier_scaled, (sx_pos, sy_pos))
    print(f"[SOLDIER] raw_h={raw_h}px, target_body={target_body_h:.1f}px, scaled_cell=({new_w},{new_h})")

    # Draw y=448 red ground line, panel dividers, and anchor markers
    draw = ImageDraw.Draw(bg)
    draw.line([(0, 448), (canvas_w - 1, 448)], fill=(235, 55, 55, 255), width=1)
    for idx in range(1, len(STRUCT_KEYS) + 1):
        dx = idx * panel_w
        draw.line([(dx, 0), (dx, canvas_h - 1)], fill=(90, 90, 90, 200), width=1)

    for idx, key in enumerate(STRUCT_KEYS):
        ox = idx * panel_w
        entry = anchors[key]
        fx, fy = entry["foot"]
        draw_cross(draw, ox + fx, fy, (60, 235, 90, 255), r=6)      # green = foot
        for flx, fly, _ in entry["flags"]:
            draw_cross(draw, ox + flx, fly, (50, 225, 245, 255), r=6)  # cyan = flag
        for frx, fry in entry.get("fire", []):
            draw_cross(draw, ox + frx, fry, (255, 145, 30, 255), r=6)  # orange = fire
        lx, ly = entry["label"]
        draw_cross(draw, ox + lx, ly, (250, 220, 60, 255), r=5)      # yellow = label

    os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)
    bg.save(PREVIEW_PATH)
    print(f"[PREVIEW] Saved {PREVIEW_PATH} ({canvas_w}x{canvas_h})")


if __name__ == "__main__":
    main()
