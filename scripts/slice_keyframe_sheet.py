import argparse
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image


def flood_fill_background(rgba: np.ndarray, rgb_thresh: int = 230, sat_thresh: int = 28) -> np.ndarray:
    """Flood-fill near-white low-saturation background from quadrant borders while keeping interior whites."""
    h, w, _ = rgba.shape
    rgb = rgba[:, :, :3].astype(np.int16)
    max_c = rgb.max(axis=2)
    min_c = rgb.min(axis=2)
    sat = max_c - min_c
    is_bg_candidate = (min_c >= rgb_thresh) & (sat <= sat_thresh)

    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        if is_bg_candidate[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if is_bg_candidate[h - 1, x] and not visited[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_candidate[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_bg_candidate[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg_candidate[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    out = rgba.copy()
    out[visited, 3] = 0

    # Soft 1px edge feathering & white-halo decontamination for pixels touching removed background
    bg_up = np.zeros_like(visited)
    bg_down = np.zeros_like(visited)
    bg_left = np.zeros_like(visited)
    bg_right = np.zeros_like(visited)
    bg_up[1:, :] = visited[:-1, :]
    bg_down[:-1, :] = visited[1:, :]
    bg_left[:, 1:] = visited[:, :-1]
    bg_right[:, :-1] = visited[:, 1:]
    adj_bg = (~visited) & (bg_up | bg_down | bg_left | bg_right)

    # Reduce alpha gently on bright low-sat boundary fringe pixels
    lum = rgb.mean(axis=2)
    fringe = adj_bg & (lum >= 205) & (sat <= 42)
    if np.any(fringe):
        factor = np.clip((245.0 - lum[fringe]) / 55.0, 0.12, 0.85)
        out[fringe, 3] = (out[fringe, 3].astype(np.float32) * factor).astype(np.uint8)
        # Slightly darken fringe RGB to remove white halo
        out[fringe, :3] = np.clip(out[fringe, :3].astype(np.float32) * 0.86, 0, 255).astype(np.uint8)

    return out


def remove_dust_speckles(rgba: np.ndarray, min_ratio: float = 0.00025) -> np.ndarray:
    """Keep main character and intentional VFX petals/sparks while removing tiny dust specks."""
    h, w, _ = rgba.shape
    fg = rgba[:, :, 3] > 20
    visited = np.zeros((h, w), dtype=bool)
    min_pixels = max(12, int(h * w * min_ratio))
    keep = np.zeros((h, w), dtype=bool)

    ys, xs = np.where(fg)
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if visited[sy, sx]:
            continue
        comp: list[tuple[int, int]] = []
        q: deque[tuple[int, int]] = deque([(sy, sx)])
        visited[sy, sx] = True
        while q:
            cy, cx = q.popleft()
            comp.append((cy, cx))
            for ny in range(max(0, cy - 1), min(h, cy + 2)):
                for nx in range(max(0, cx - 1), min(w, cx + 2)):
                    if not visited[ny, nx] and fg[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
        if len(comp) >= min_pixels:
            for cy, cx in comp:
                keep[cy, cx] = True

    out = rgba.copy()
    out[~keep, 3] = 0
    return out


def process_quadrant(cell: Image.Image, flip: bool) -> Image.Image:
    w, h = cell.size
    mx = max(2, int(w * 0.01))
    my = max(2, int(h * 0.01))
    cropped = cell.crop((mx, my, w - mx, h - my)).convert("RGBA")
    arr = np.array(cropped)
    arr = flood_fill_background(arr)
    arr = remove_dust_speckles(arr)
    img = Image.fromarray(arr, mode="RGBA")
    if flip:
        img = img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    return img


def find_split_gutter(arr_rgb: np.ndarray, axis: int, start_frac: float = 0.42, end_frac: float = 0.58) -> int:
    """Find the cleanest near-white row/col gutter near the center so extended weapons don't clip."""
    non_white = (arr_rgb.min(axis=2) < 236) | ((arr_rgb.max(axis=2) - arr_rgb.min(axis=2)) > 24)
    counts = non_white.sum(axis=1 if axis == 0 else 0)
    n = len(counts)
    lo = int(n * start_frac)
    hi = int(n * end_frac)
    sub = counts[lo:hi]
    min_val = int(sub.min())
    best_indices = np.where(sub == min_val)[0] + lo
    # Prefer the gutter position closest to exact center
    center = n // 2
    return int(min(best_indices, key=lambda idx: abs(idx - center)))


def normalize_frames(frames: list[Image.Image], frame_size: int = 256) -> list[Image.Image]:
    """Scale all 4 frames with a unified ratio anchored to foot baseline y=238."""
    boxes = []
    max_h = 1
    for f in frames:
        arr = np.array(f)
        ys, xs = np.where(arr[:, :, 3] > 24)
        if len(ys) == 0:
            boxes.append((0, 0, f.width, f.height, f.width / 2))
            continue
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        # Use bottom 15% of opaque pixels for foot center stability
        foot_mask = ys >= (y1 - max(4, int((y1 - y0) * 0.15)))
        cx = float(np.mean(xs[foot_mask])) if np.any(foot_mask) else float(np.mean(xs))
        boxes.append((x0, y0, x1, y1, cx))
        max_h = max(max_h, y1 - y0)

    # Unified height target so character proportions match across idle/run/attack/skill
    base_scale = 204.0 / max_h
    normalized: list[Image.Image] = []
    baseline_y = 238

    for f, (x0, y0, x1, y1, cx) in zip(frames, boxes):
        tight = f.crop((x0, y0, x1, y1))
        cw, ch = tight.size
        if cw == 0 or ch == 0:
            normalized.append(Image.new("RGBA", (frame_size, frame_size), (0, 0, 0, 0)))
            continue
        scale = min(base_scale, 236.0 / cw, 232.0 / ch)
        nw = max(1, int(round(cw * scale)))
        nh = max(1, int(round(ch * scale)))
        resized = tight.resize((nw, nh), Image.Resampling.LANCZOS)

        local_cx = (cx - x0) * scale
        paste_x = int(round(frame_size * 0.5 - local_cx))
        paste_x = max(4, min(frame_size - nw - 4, paste_x))
        paste_y = baseline_y - nh
        paste_y = max(4, min(frame_size - nh - 2, paste_y))

        canvas = Image.new("RGBA", (frame_size, frame_size), (0, 0, 0, 0))
        canvas.paste(resized, (paste_x, paste_y), resized)
        normalized.append(canvas)

    return normalized


def main():
    parser = argparse.ArgumentParser(description="Slice 2x2 keyframe sheet into 1024x256 RGBA strip.")
    parser.add_argument("input_path")
    parser.add_argument("output_path")
    parser.add_argument("--idle-out", default="")
    parser.add_argument("--flip", action="store_true")
    args = parser.parse_args()

    src = Image.open(args.input_path).convert("RGBA")
    w, h = src.size
    rgb = np.array(src.convert("RGB"), dtype=np.int16)
    hy = find_split_gutter(rgb, axis=0)
    # Split each row independently at its cleanest vertical gutter so wide poses never clip
    top_x = find_split_gutter(rgb[:hy, :, :], axis=1)
    bot_x = find_split_gutter(rgb[hy:, :, :], axis=1)
    quadrants = [
        src.crop((0, 0, top_x, hy)),      # TL: idle
        src.crop((top_x, 0, w, hy)),      # TR: run
        src.crop((0, hy, bot_x, h)),      # BL: attack
        src.crop((bot_x, hy, w, h)),      # BR: skill
    ]

    cleaned = [process_quadrant(q, args.flip) for q in quadrants]
    frames = normalize_frames(cleaned, 256)

    strip = Image.new("RGBA", (1024, 256), (0, 0, 0, 0))
    for i, frame in enumerate(frames):
        strip.paste(frame, (i * 256, 0), frame)

    out_path = Path(args.output_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    strip.save(out_path, "PNG")

    if args.idle_out:
        idle_path = Path(args.idle_out)
        idle_path.parent.mkdir(parents=True, exist_ok=True)
        frames[0].save(idle_path, "PNG")

    print(f"Saved 1024x256 keyframe strip to {out_path}")


if __name__ == "__main__":
    main()
