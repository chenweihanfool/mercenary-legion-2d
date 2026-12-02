"""Generate 424x632 RGBA Live2D auxiliary maps (R=Depth, G=Sway, B=Breath, A=Emissive)
for all 10 female heroes and output 5-panel visual debug sheets.

Usage:
  python scripts/generate_l2d_maps.py --debug-dir <scratch_dir>
"""

import argparse
import os
import cv2
import numpy as np
from PIL import Image

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
HEROES_DIR = os.path.join(ROOT_DIR, "public", "assets", "heroes")
OUT_DIR = os.path.join(HEROES_DIR, "l2d")

TARGET_W = 424
TARGET_H = 632


def ellipse_mask(h: int, w: int, cx: float, cy: float, rx: float, ry: float, angle_deg: float = 0.0) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = (xx / w) - cx
    dy = (yy / h) - cy
    if angle_deg != 0.0:
        rad = np.deg2rad(angle_deg)
        c, s = np.cos(rad), np.sin(rad)
        nx = dx * c + dy * s
        ny = -dx * s + dy * c
        dx, dy = nx, ny
    d2 = (dx / rx) ** 2 + (dy / ry) ** 2
    m = np.clip(1.0 - d2, 0.0, 1.0)
    return (m * m * (3.0 - 2.0 * m)).astype(np.float32)


def polygon_mask(h: int, w: int, pts_norm: list[tuple[float, float]], blur_sigma: float = 3.5) -> np.ndarray:
    canvas = np.zeros((h, w), dtype=np.float32)
    pts = np.array([[int(px * w), int(py * h)] for px, py in pts_norm], dtype=np.int32)
    cv2.fillPoly(canvas, [pts], 1.0)
    if blur_sigma > 0:
        k = int(blur_sigma * 4) | 1
        canvas = cv2.GaussianBlur(canvas, (k, k), blur_sigma)
    return np.clip(canvas, 0.0, 1.0)


def segment_subject_grabcut(
    rgb: np.ndarray,
    fg_rects: list[tuple[float, float, float, float]],
    bg_rects: list[tuple[float, float, float, float]],
    fg_polys: list[list[tuple[float, float]]] | None = None,
    bg_polys: list[list[tuple[float, float]]] | None = None,
    prior_rect: tuple[float, float, float, float] = (0.22, 0.12, 0.78, 0.99),
) -> np.ndarray:
    h, w = rgb.shape[:2]
    mask = np.full((h, w), cv2.GC_PR_BGD, dtype=np.uint8)
    x0, y0, x1, y1 = prior_rect
    cv2.rectangle(mask, (int(x0 * w), int(y0 * h)), (int(x1 * w), int(y1 * h)), cv2.GC_PR_FGD, -1)

    for rx, ry, rw, rh in bg_rects:
        cv2.rectangle(mask, (int(rx * w), int(ry * h)), (int((rx + rw) * w), int((ry + rh) * h)), cv2.GC_BGD, -1)
    if bg_polys:
        for poly in bg_polys:
            pts = np.array([[int(px * w), int(py * h)] for px, py in poly], dtype=np.int32)
            cv2.fillPoly(mask, [pts], cv2.GC_BGD)
    for rx, ry, rw, rh in fg_rects:
        cv2.rectangle(mask, (int(rx * w), int(ry * h)), (int((rx + rw) * w), int((ry + rh) * h)), cv2.GC_FGD, -1)
    if fg_polys:
        for poly in fg_polys:
            pts = np.array([[int(px * w), int(py * h)] for px, py in poly], dtype=np.int32)
            cv2.fillPoly(mask, [pts], cv2.GC_FGD)

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(rgb, mask, None, bgd_model, fgd_model, 7, cv2.GC_INIT_WITH_MASK)

    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1.0, 0.0).astype(np.float32)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, kernel)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, kernel)
    fg = cv2.GaussianBlur(fg, (5, 5), 1.2)
    return np.clip(fg, 0.0, 1.0)


def compute_emissive_base(
    rgb: np.ndarray,
    fg: np.ndarray,
    face_mask: np.ndarray,
    eye_cx: float,
    eye_cy: float,
    v_thresh: float = 0.80,
    s_weight: float = 0.65,
    extra_glow: np.ndarray | None = None,
) -> np.ndarray:
    h, w = rgb.shape[:2]
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32) / 255.0
    v, s = hsv[:, :, 2], hsv[:, :, 1]
    eye_glow = ellipse_mask(h, w, eye_cx, eye_cy, 0.07, 0.032) * np.clip((v - 0.58) * 2.8, 0.0, 1.0)
    spec_glow = np.clip((v - v_thresh) * 4.0, 0.0, 1.0) * ((1.0 - s_weight) + s_weight * s) * (1.0 - face_mask * 0.85)
    em = np.maximum(eye_glow * 0.88, spec_glow * (0.25 + 0.75 * fg))
    if extra_glow is not None:
        em = np.maximum(em, extra_glow)
    return np.clip(cv2.GaussianBlur(em.astype(np.float32), (5, 5), 1.2), 0.0, 1.0)


def finalize_depth(
    h: int,
    w: int,
    fg: np.ndarray,
    face_mask: np.ndarray,
    torso_cx: float,
    torso_cy: float,
    fg_weapons: np.ndarray,
    bg_min: float = 0.05,
    bg_max: float = 0.21,
) -> np.ndarray:
    yy = np.linspace(bg_min, bg_max, h, dtype=np.float32)[:, None]
    bg_depth = np.repeat(yy, w, axis=1)
    torso_vol = ellipse_mask(h, w, torso_cx, torso_cy, 0.27, 0.38) * 0.14
    subj_depth = (0.56 + torso_vol) * (1.0 - face_mask) + 0.77 * face_mask
    depth = bg_depth * (1.0 - fg) + subj_depth * fg
    depth = np.maximum(depth, fg_weapons * np.clip((fg - 0.22) / 0.50, 0.0, 1.0))
    depth = cv2.bilateralFilter(depth.astype(np.float32), d=7, sigmaColor=0.06, sigmaSpace=5.0)
    return np.clip(depth, 0.04, 0.99)


def build_valkyrie_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.42, 0.14, 0.17, 0.20), (0.32, 0.36, 0.34, 0.44), (0.34, 0.78, 0.34, 0.20), (0.60, 0.09, 0.15, 0.20)],
        bg_rects=[(0.0, 0.0, 0.04, 0.99), (0.84, 0.0, 0.16, 0.45), (0.16, 0.0, 0.24, 0.18), (0.0, 0.56, 0.16, 0.43)],
        fg_polys=[
            [(0.055, 0.04), (0.13, 0.13), (0.16, 0.27), (0.31, 0.81), (0.29, 0.82), (0.125, 0.29), (0.06, 0.15)],
            [(0.74, 0.56), (0.98, 0.51), (0.99, 0.97), (0.78, 0.98), (0.68, 0.72)],
        ],
        bg_polys=[
            [(0.18, 0.22), (0.35, 0.18), (0.34, 0.38), (0.21, 0.39)],
            [(0.22, 0.50), (0.26, 0.50), (0.29, 0.64), (0.24, 0.64)],
            [(0.83, 0.35), (0.99, 0.35), (0.99, 0.51), (0.83, 0.54)],
        ],
        prior_rect=(0.24, 0.12, 0.78, 0.99),
    )
    face = ellipse_mask(h, w, 0.51, 0.23, 0.13, 0.12)
    spear = polygon_mask(h, w, [(0.04, 0.02), (0.16, 0.11), (0.19, 0.31), (0.33, 0.84), (0.25, 0.85), (0.03, 0.40)], 3.0)
    shield = polygon_mask(h, w, [(0.71, 0.54), (1.0, 0.49), (1.0, 1.0), (0.74, 1.0), (0.66, 0.70)], 3.0)
    depth = finalize_depth(h, w, fg, face, 0.48, 0.55, np.maximum(spear * 0.92, shield * 0.96))

    sway = (
        ellipse_mask(h, w, 0.73, 0.22, 0.16, 0.19, -18) * 0.90
        + ellipse_mask(h, w, 0.28, 0.36, 0.14, 0.08) * 0.80
        + ellipse_mask(h, w, 0.19, 0.67, 0.20, 0.09, -15) * 0.90
        + ellipse_mask(h, w, 0.09, 0.34, 0.08, 0.08) * 0.75
    ) * (1.0 - face) * (1.0 - shield * 0.9) * np.clip(fg + 0.15, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.48, 0.49, 0.18, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    emissive = compute_emissive_base(rgb, fg, face, 0.50, 0.23, v_thresh=0.83)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_knight_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.47, 0.21, 0.16, 0.16), (0.35, 0.40, 0.30, 0.48), (0.11, 0.29, 0.16, 0.22)],
        bg_rects=[(0.0, 0.0, 0.42, 0.21), (0.58, 0.0, 0.34, 0.14), (0.86, 0.40, 0.14, 0.34), (0.0, 0.52, 0.07, 0.24)],
        fg_polys=[
            [(0.94, 0.05), (0.96, 0.06), (0.76, 0.99), (0.735, 0.99)],
            [(0.55, 0.19), (0.93, 0.10), (0.87, 0.22), (0.64, 0.20)],
        ],
        bg_polys=[
            [(0.28, 0.18), (0.45, 0.16), (0.45, 0.27), (0.28, 0.27)],
            [(0.66, 0.22), (0.87, 0.23), (0.80, 0.55), (0.64, 0.52)],
        ],
        prior_rect=(0.24, 0.14, 0.76, 0.99),
    )
    face = ellipse_mask(h, w, 0.56, 0.29, 0.12, 0.11)
    horse = polygon_mask(h, w, [(0.04, 0.25), (0.26, 0.24), (0.36, 0.40), (0.33, 0.62), (0.04, 0.59)], 5.0)
    knight_body = polygon_mask(h, w, [(0.28, 0.19), (0.72, 0.20), (0.79, 0.99), (0.04, 0.99), (0.03, 0.65), (0.25, 0.39)], 5.0)
    yy = np.linspace(0.05, 0.20, h, dtype=np.float32)[:, None]
    bg_depth = np.repeat(yy, w, axis=1)
    torso_vol = ellipse_mask(h, w, 0.52, 0.56, 0.25, 0.36) * 0.12
    subj_depth = np.where(knight_body > 0.4, 0.60 + torso_vol, 0.46 * horse + 0.54 * knight_body)
    subj_depth = subj_depth * (1.0 - face) + 0.78 * face
    lance = polygon_mask(h, w, [(0.91, 0.03), (0.98, 0.03), (0.85, 1.0), (0.71, 1.0), (0.79, 0.55)], 3.0)
    pennant = polygon_mask(h, w, [(0.53, 0.18), (0.94, 0.09), (0.89, 0.23), (0.62, 0.21)], 3.0)
    depth = bg_depth * (1.0 - fg) + subj_depth * fg
    depth = np.maximum(depth, np.maximum(lance * 0.95, pennant * 0.89) * np.clip((fg - 0.25) / 0.5, 0.0, 1.0))
    depth = np.clip(cv2.bilateralFilter(depth.astype(np.float32), d=7, sigmaColor=0.06, sigmaSpace=5.0), 0.04, 0.99)

    sway = (ellipse_mask(h, w, 0.34, 0.30, 0.18, 0.08) * 0.88 + ellipse_mask(h, w, 0.15, 0.72, 0.19, 0.21) * 0.80 + pennant * 0.92) * (1.0 - face) * np.clip(fg + 0.15, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.53, 0.51, 0.18, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    emissive = compute_emissive_base(rgb, fg, face, 0.56, 0.28, v_thresh=0.83)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_mage_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.44, 0.14, 0.18, 0.20), (0.28, 0.36, 0.44, 0.48), (0.20, 0.72, 0.62, 0.26)],
        bg_rects=[(0.0, 0.0, 0.36, 0.16), (0.68, 0.0, 0.32, 0.34), (0.0, 0.46, 0.12, 0.36), (0.86, 0.42, 0.14, 0.36)],
        fg_polys=[[(0.06, 0.18), (0.22, 0.18), (0.31, 0.45), (0.64, 0.99), (0.55, 0.99), (0.14, 0.44)]],
        bg_polys=[[(0.27, 0.20), (0.41, 0.18), (0.40, 0.36), (0.27, 0.35)]],
        prior_rect=(0.14, 0.10, 0.85, 0.99),
    )
    face = ellipse_mask(h, w, 0.53, 0.27, 0.12, 0.11)
    staff = polygon_mask(h, w, [(0.03, 0.15), (0.26, 0.17), (0.34, 0.46), (0.65, 1.0), (0.52, 1.0), (0.12, 0.44), (0.02, 0.35)], 3.0)
    depth = finalize_depth(h, w, fg, face, 0.50, 0.54, staff * 0.94)

    sway = (
        ellipse_mask(h, w, 0.20, 0.42, 0.14, 0.11) * 0.85
        + ellipse_mask(h, w, 0.68, 0.43, 0.12, 0.12) * 0.80
        + ellipse_mask(h, w, 0.18, 0.74, 0.15, 0.14) * 0.85
        + ellipse_mask(h, w, 0.75, 0.72, 0.16, 0.16) * 0.85
    ) * (1.0 - face) * np.clip(fg + 0.15, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.50, 0.49, 0.18, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    rune_glow = ellipse_mask(h, w, 0.15, 0.28, 0.14, 0.14) * 0.75
    emissive = compute_emissive_base(rgb, fg, face, 0.53, 0.27, v_thresh=0.77, extra_glow=rune_glow)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_archer_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.44, 0.13, 0.19, 0.21), (0.30, 0.34, 0.38, 0.52)],
        bg_rects=[(0.0, 0.0, 0.10, 0.20), (0.76, 0.0, 0.24, 0.27), (0.86, 0.46, 0.14, 0.36)],
        fg_polys=[
            [(0.10, 0.04), (0.16, 0.05), (0.17, 0.48), (0.36, 0.84), (0.98, 0.88), (0.98, 0.92), (0.30, 0.88), (0.09, 0.50)],
        ],
        bg_polys=[
            [(0.19, 0.06), (0.42, 0.06), (0.40, 0.28), (0.20, 0.29)],
            [(0.74, 0.74), (0.99, 0.74), (0.99, 0.86), (0.76, 0.85)],
        ],
        prior_rect=(0.14, 0.08, 0.86, 0.99),
    )
    face = ellipse_mask(h, w, 0.54, 0.24, 0.12, 0.11)
    bow = polygon_mask(h, w, [(0.08, 0.03), (0.19, 0.04), (0.20, 0.52), (0.42, 0.83), (0.99, 0.87), (0.99, 0.94), (0.28, 0.91), (0.07, 0.54)], 2.5)
    depth = finalize_depth(h, w, fg, face, 0.47, 0.54, bow * 0.94)

    sway = (
        ellipse_mask(h, w, 0.29, 0.34, 0.14, 0.09) * 0.85
        + ellipse_mask(h, w, 0.80, 0.31, 0.16, 0.09) * 0.88
        + ellipse_mask(h, w, 0.79, 0.65, 0.16, 0.22) * 0.82
    ) * (1.0 - face) * np.clip(fg + 0.15, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.46, 0.48, 0.18, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32) / 255.0
    arrow_glow = ellipse_mask(h, w, 0.20, 0.84, 0.11, 0.12) * np.clip((hsv[:, :, 2] - 0.55) * 2.5, 0.0, 1.0)
    emissive = compute_emissive_base(rgb, fg, face, 0.54, 0.24, v_thresh=0.80, extra_glow=arrow_glow)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_priest_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.39, 0.15, 0.22, 0.22), (0.26, 0.37, 0.48, 0.58)],
        bg_rects=[(0.0, 0.0, 0.27, 0.19), (0.73, 0.0, 0.27, 0.24)],
        fg_polys=[[(0.08, 0.21), (0.23, 0.22), (0.31, 0.48), (0.69, 0.99), (0.61, 0.99), (0.14, 0.45)]],
        bg_polys=[[(0.23, 0.20), (0.37, 0.18), (0.36, 0.40), (0.24, 0.39)]],
        prior_rect=(0.14, 0.08, 0.86, 0.99),
    )
    face = ellipse_mask(h, w, 0.50, 0.27, 0.12, 0.11)
    staff = polygon_mask(h, w, [(0.05, 0.18), (0.26, 0.20), (0.34, 0.48), (0.72, 1.0), (0.58, 1.0), (0.11, 0.45), (0.04, 0.36)], 3.0)
    depth = finalize_depth(h, w, fg, face, 0.50, 0.55, staff * 0.93)

    sway = (
        ellipse_mask(h, w, 0.21, 0.50, 0.12, 0.13) * 0.82
        + ellipse_mask(h, w, 0.81, 0.47, 0.14, 0.14) * 0.85
        + ellipse_mask(h, w, 0.16, 0.78, 0.18, 0.16) * 0.90
        + ellipse_mask(h, w, 0.84, 0.69, 0.16, 0.14) * 0.90
    ) * (1.0 - face) * np.clip(fg + 0.18, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.50, 0.50, 0.18, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    crystal_glow = ellipse_mask(h, w, 0.17, 0.31, 0.11, 0.11) * 0.85
    emissive = compute_emissive_base(rgb, fg, face, 0.50, 0.27, v_thresh=0.81, extra_glow=crystal_glow)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_assassin_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.41, 0.13, 0.18, 0.20), (0.30, 0.34, 0.38, 0.58), (0.58, 0.06, 0.18, 0.24)],
        bg_rects=[(0.0, 0.0, 0.40, 0.24), (0.78, 0.0, 0.22, 0.34), (0.0, 0.42, 0.13, 0.20), (0.86, 0.43, 0.14, 0.18)],
        fg_polys=[
            [(0.04, 0.66), (0.14, 0.65), (0.21, 0.85), (0.07, 0.86)],
            [(0.81, 0.64), (0.95, 0.64), (0.92, 0.87), (0.75, 0.87)],
        ],
        prior_rect=(0.14, 0.06, 0.86, 0.99),
    )
    face = ellipse_mask(h, w, 0.49, 0.25, 0.12, 0.11)
    daggers = np.maximum(
        polygon_mask(h, w, [(0.02, 0.63), (0.16, 0.63), (0.23, 0.88), (0.04, 0.89)], 2.5),
        polygon_mask(h, w, [(0.77, 0.62), (0.97, 0.62), (0.94, 0.90), (0.72, 0.89)], 2.5),
    )
    depth = finalize_depth(h, w, fg, face, 0.48, 0.55, daggers * 0.95)

    sway = (
        ellipse_mask(h, w, 0.68, 0.23, 0.16, 0.18, -15) * 0.88
        + ellipse_mask(h, w, 0.21, 0.43, 0.18, 0.10) * 0.92
        + ellipse_mask(h, w, 0.78, 0.39, 0.18, 0.09) * 0.92
    ) * (1.0 - face) * np.clip(fg + 0.18, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.49, 0.48, 0.17, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32) / 255.0
    blade_glow = daggers * np.clip((hsv[:, :, 2] - 0.52) * 2.6, 0.0, 1.0) * np.clip((hsv[:, :, 1] - 0.25) * 2.2, 0.0, 1.0)
    emissive = compute_emissive_base(rgb, fg, face, 0.49, 0.25, v_thresh=0.76, extra_glow=blade_glow)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_frost_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.38, 0.15, 0.22, 0.23), (0.24, 0.40, 0.54, 0.56)],
        bg_rects=[(0.0, 0.0, 0.35, 0.36), (0.64, 0.0, 0.36, 0.10), (0.85, 0.30, 0.15, 0.28)],
        fg_polys=[[(0.02, 0.72), (0.36, 0.46), (0.94, 0.11), (0.96, 0.16), (0.42, 0.56), (0.04, 0.82)]],
        prior_rect=(0.12, 0.12, 0.88, 0.99),
    )
    face = ellipse_mask(h, w, 0.48, 0.28, 0.12, 0.11)
    sword = polygon_mask(h, w, [(0.0, 0.70), (0.36, 0.44), (0.95, 0.10), (0.97, 0.17), (0.43, 0.58), (0.05, 0.84)], 2.5)
    depth = finalize_depth(h, w, fg, face, 0.49, 0.58, sword * 0.94)

    sway = (
        ellipse_mask(h, w, 0.37, 0.42, 0.09, 0.12) * 0.75
        + ellipse_mask(h, w, 0.57, 0.41, 0.09, 0.11) * 0.75
        + ellipse_mask(h, w, 0.13, 0.82, 0.14, 0.16) * 0.82
        + ellipse_mask(h, w, 0.85, 0.75, 0.14, 0.18) * 0.82
    ) * (1.0 - face) * np.clip(fg + 0.15, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.48, 0.54, 0.18, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32) / 255.0
    ice_glow = sword * np.clip((hsv[:, :, 2] - 0.62) * 2.8, 0.0, 1.0) * np.clip((hsv[:, :, 1] - 0.25) * 2.2, 0.0, 1.0)
    emissive = compute_emissive_base(rgb, fg, face, 0.48, 0.28, v_thresh=0.80, extra_glow=ice_glow)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_samurai_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.43, 0.13, 0.19, 0.21), (0.24, 0.35, 0.52, 0.58), (0.28, 0.10, 0.20, 0.28)],
        bg_rects=[(0.0, 0.0, 0.26, 0.34), (0.68, 0.0, 0.32, 0.34), (0.0, 0.38, 0.12, 0.20)],
        fg_polys=[[(0.03, 0.56), (0.58, 0.69), (0.99, 0.82), (0.99, 0.90), (0.48, 0.78), (0.02, 0.63)]],
        prior_rect=(0.14, 0.08, 0.88, 0.99),
    )
    face = ellipse_mask(h, w, 0.54, 0.27, 0.12, 0.11)
    katana = polygon_mask(h, w, [(0.02, 0.55), (0.60, 0.67), (1.0, 0.81), (1.0, 0.92), (0.46, 0.80), (0.01, 0.64)], 3.0)
    depth = finalize_depth(h, w, fg, face, 0.52, 0.56, katana * 0.95)

    sway = (
        ellipse_mask(h, w, 0.32, 0.25, 0.14, 0.16, 15) * 0.88
        + ellipse_mask(h, w, 0.76, 0.41, 0.17, 0.09) * 0.85
        + ellipse_mask(h, w, 0.14, 0.75, 0.16, 0.18) * 0.88
        + ellipse_mask(h, w, 0.87, 0.70, 0.14, 0.16) * 0.85
    ) * (1.0 - face) * np.clip(fg + 0.15, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.55, 0.51, 0.18, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    emissive = compute_emissive_base(rgb, fg, face, 0.54, 0.27, v_thresh=0.80)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_dancer_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.44, 0.11, 0.18, 0.18), (0.36, 0.30, 0.34, 0.66)],
        bg_rects=[(0.0, 0.0, 0.14, 0.16), (0.14, 0.23, 0.22, 0.19), (0.86, 0.22, 0.14, 0.26), (0.76, 0.05, 0.09, 0.09), (0.10, 0.61, 0.10, 0.09)],
        fg_polys=[[(0.05, 0.08), (0.48, 0.02), (0.42, 0.12), (0.10, 0.18)]],
        prior_rect=(0.14, 0.04, 0.88, 0.99),
    )
    face = ellipse_mask(h, w, 0.54, 0.21, 0.11, 0.10)
    ring_tr = ellipse_mask(h, w, 0.80, 0.10, 0.16, 0.10) * (1.0 - ellipse_mask(h, w, 0.80, 0.10, 0.08, 0.055))
    ring_bl = ellipse_mask(h, w, 0.16, 0.65, 0.15, 0.10) * (1.0 - ellipse_mask(h, w, 0.16, 0.65, 0.075, 0.055))
    chakrams = np.clip(np.maximum(ring_tr, ring_bl) * 1.4, 0.0, 1.0)
    front_ribbon = polygon_mask(h, w, [(0.06, 0.78), (0.58, 0.93), (0.56, 1.0), (0.05, 0.96)], 3.0)
    depth = finalize_depth(h, w, fg, face, 0.56, 0.52, np.maximum(chakrams * 0.94, front_ribbon * 0.95))

    sway = (
        ellipse_mask(h, w, 0.24, 0.10, 0.22, 0.09) * 0.92
        + ellipse_mask(h, w, 0.18, 0.45, 0.18, 0.14) * 0.90
        + ellipse_mask(h, w, 0.86, 0.45, 0.14, 0.20) * 0.92
        + ellipse_mask(h, w, 0.40, 0.34, 0.12, 0.12) * 0.82
        + ellipse_mask(h, w, 0.35, 0.86, 0.22, 0.14) * 0.88
    ) * (1.0 - face) * np.clip(fg + 0.20, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.58, 0.43, 0.17, 0.13) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32) / 255.0
    lotus_glow = (ellipse_mask(h, w, 0.09, 0.44, 0.08, 0.06) + ellipse_mask(h, w, 0.91, 0.55, 0.08, 0.06)) * np.clip((hsv[:, :, 2] - 0.6) * 2.5, 0.0, 1.0)
    emissive = compute_emissive_base(rgb, fg, face, 0.54, 0.21, v_thresh=0.81, extra_glow=lotus_glow)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def build_gunner_map(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    fg = segment_subject_grabcut(
        rgb,
        fg_rects=[(0.33, 0.05, 0.36, 0.27), (0.24, 0.34, 0.56, 0.62)],
        bg_rects=[(0.0, 0.0, 0.29, 0.38), (0.74, 0.0, 0.26, 0.35), (0.28, 0.0, 0.46, 0.035), (0.0, 0.72, 0.10, 0.28)],
        fg_polys=[[(0.16, 0.52), (0.56, 0.56), (0.99, 0.84), (0.99, 0.98), (0.52, 0.76), (0.14, 0.64)]],
        prior_rect=(0.14, 0.04, 0.86, 0.99),
    )
    face = ellipse_mask(h, w, 0.49, 0.22, 0.12, 0.10)
    cannon = polygon_mask(h, w, [(0.14, 0.50), (0.58, 0.54), (1.0, 0.82), (1.0, 0.99), (0.48, 0.78), (0.12, 0.65)], 2.5)
    depth = finalize_depth(h, w, fg, face, 0.50, 0.52, cannon * 0.95)

    sway = (
        ellipse_mask(h, w, 0.36, 0.29, 0.08, 0.08) * 0.82
        + ellipse_mask(h, w, 0.66, 0.29, 0.08, 0.08) * 0.82
        + ellipse_mask(h, w, 0.31, 0.43, 0.09, 0.08) * 0.78
        + ellipse_mask(h, w, 0.78, 0.43, 0.09, 0.08) * 0.78
    ) * (1.0 - face) * np.clip(fg + 0.15, 0.0, 1.0)
    sway = np.clip(cv2.GaussianBlur(sway, (11, 11), 3.0), 0.0, 1.0)
    breath = np.clip(cv2.GaussianBlur(ellipse_mask(h, w, 0.50, 0.46, 0.18, 0.14) * fg * (1.0 - face), (15, 15), 4.0), 0.0, 1.0)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32) / 255.0
    core_glow = ellipse_mask(h, w, 0.56, 0.73, 0.12, 0.09) * np.clip((hsv[:, :, 2] - 0.55) * 2.5, 0.0, 1.0)
    emissive = compute_emissive_base(rgb, fg, face, 0.49, 0.22, v_thresh=0.79, extra_glow=core_glow)
    return np.stack([depth, sway, breath, emissive], axis=-1)


def save_debug_sheet(rgb: np.ndarray, rgba: np.ndarray, out_path: str):
    h, w = rgb.shape[:2]
    thumb_w, thumb_h = w // 2, h // 2
    rgb_s = cv2.resize(rgb, (thumb_w, thumb_h))

    panels = [rgb_s]
    cmaps = [cv2.COLORMAP_INFERNO, cv2.COLORMAP_VIRIDIS, cv2.COLORMAP_OCEAN, cv2.COLORMAP_HOT]
    for ch in range(4):
        gray = (np.clip(rgba[:, :, ch], 0.0, 1.0) * 255).astype(np.uint8)
        gray_s = cv2.resize(gray, (thumb_w, thumb_h))
        colored = cv2.applyColorMap(gray_s, cmaps[ch])
        colored = cv2.cvtColor(colored, cv2.COLOR_BGR2RGB)
        panels.append(colored)

    sheet = np.concatenate(panels, axis=1)
    Image.fromarray(sheet).save(out_path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--debug-dir", default=None)
    args = parser.parse_args()

    os.makedirs(OUT_DIR, exist_ok=True)
    if args.debug_dir:
        os.makedirs(args.debug_dir, exist_ok=True)

    jobs = [
        ("valkyrie", "hero_valkyrie.jpg", build_valkyrie_map),
        ("knight", "hero_cavalry.jpg", build_knight_map),
        ("mage", "hero_mage.jpg", build_mage_map),
        ("archer", "hero_archer.jpg", build_archer_map),
        ("priest", "hero_priest.jpg", build_priest_map),
        ("assassin", "hero_assassin.jpg", build_assassin_map),
        ("frost", "hero_frost.jpg", build_frost_map),
        ("samurai", "hero_samurai.jpg", build_samurai_map),
        ("dancer", "hero_dancer.jpg", build_dancer_map),
        ("gunner", "hero_gunner.jpg", build_gunner_map),
    ]

    for hero_id, src_name, builder in jobs:
        src_path = os.path.join(HEROES_DIR, src_name)
        img = Image.open(src_path).convert("RGB").resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
        rgb = np.array(img, dtype=np.uint8)
        rgba_f = builder(rgb)
        rgba_u8 = (np.clip(rgba_f, 0.0, 1.0) * 255.0).round().astype(np.uint8)

        out_path = os.path.join(OUT_DIR, f"{hero_id}_l2d.webp")
        Image.fromarray(rgba_u8, mode="RGBA").save(out_path, format="WEBP", quality=90, method=6)
        size_kb = os.path.getsize(out_path) / 1024.0
        print(f"Generated {out_path} ({TARGET_W}x{TARGET_H}, {size_kb:.1f} KB)")

        if args.debug_dir:
            dbg_path = os.path.join(args.debug_dir, f"l2d_debug_{hero_id}.png")
            save_debug_sheet(rgb, rgba_f, dbg_path)
            print(f"Debug sheet: {dbg_path}")


if __name__ == "__main__":
    main()
