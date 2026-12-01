"""Slice the ChatGPT sprite sheets into individual trimmed sprites.

Usage: python3 tools/slice_sprites.py
Reads tools/source/*_sheet.png, writes single frames to tools/build/frames/<sheet>/<name>.png
(tools/pack_atlas.py then packs them into the game atlases).
Each sheet is split by connected components of its alpha channel (with a dilation so
small detached bits such as Mia's "!" marks stay with their pose), sorted row by row.
Semi-transparent fringe pixels are cleaned (alpha floor + colour bleed from opaque core).

Optional animation sheets (one row of frames, from ChatGPT) are picked up when present:
  tools/source/anim_climb.png, anim_hang.png, anim_walk.png, anim_rappel.png, anim_clip.png
They become frames climb_1..n etc. Their anchor points (hand / feet) are detected per frame
and written to tools/build/frames/arjun/anchors.json, which pack_atlas.py copies into the atlas.
"""
import json
import os
import numpy as np
import cv2
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'tools', 'source')

SHEETS = {
    'arjun_sheet.png': ('characters', 'arjun', ['idle', 'climb', 'walk', 'rappel', 'hang', 'dangle', 'slip', 'cheer'], 4),
    'mia_sheet.png': ('characters', 'mia', ['wave', 'worried', 'hopeful', 'cheer', 'highfive', 'gasp'], 3),
    'kit_sheet.png': ('kit', 'kit', ['ice_a', 'ice_b', 'snowcap', 'icicles', 'ring', 'ring_red', 'rope', 'coil', 'scaffold', 'rocks'], None),
}


def defringe(rgba):
    a = rgba[:, :, 3].astype(np.float32)
    a[a < 40] = 0
    core = (a > 230).astype(np.uint8)
    rgb = rgba[:, :, :3].copy()
    # colour bleed: replace edge colours by the nearest opaque-core colour
    if core.any():
        dist, labels = cv2.distanceTransformWithLabels(1 - core, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        ys, xs = np.nonzero(core)
        lut = np.zeros((labels.max() + 1, 3), np.uint8)
        lut[labels[ys, xs]] = rgb[ys, xs]
        bled = lut[labels]
        edge = (a > 0) & (a < 230)
        rgb[edge] = bled[edge]
    out = np.dstack([rgb, a.astype(np.uint8)])
    out[out[:, :, 3] == 0, :3] = 0
    return out


def components(alpha, dilate):
    mask = (alpha > 40).astype(np.uint8)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (dilate, dilate))
    grown = cv2.dilate(mask, k)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(grown, 8)
    boxes = []
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if area < 2500:
            continue
        sub = mask[y:y + h, x:x + w]
        ys, xs = np.nonzero(sub)
        boxes.append((x + xs.min(), y + ys.min(), x + xs.max() + 1, y + ys.max() + 1))
    return boxes


def order(boxes):
    boxes = sorted(boxes, key=lambda b: (b[1] + b[3]) / 2)
    rows, cur = [], []
    for b in boxes:
        cy = (b[1] + b[3]) / 2
        if cur and abs(cy - np.mean([(c[1] + c[3]) / 2 for c in cur])) > 140:
            rows.append(cur)
            cur = []
        cur.append(b)
    rows.append(cur)
    out = []
    for r in rows:
        out += sorted(r, key=lambda b: b[0])
    return out


ANIM_SHEETS = {
    'anim_climb.png': 'climb',
    'anim_hang.png': 'hang',
    'anim_walk.png': 'walk',
    'anim_rappel.png': 'rappel',
    'anim_clip.png': 'clip',
}


def auto_anchors(action, rgba):
    """hand/feet points (normalised) found from the silhouette of one frame"""
    a = rgba[:, :, 3] > 60
    h, w = a.shape
    ys, xs = np.nonzero(a)
    top = ys.min()
    top_x = xs[ys < top + max(4, h * 0.04)].mean()
    bottom = ys.max()
    bot_x = xs[ys > bottom - max(4, h * 0.03)].mean()
    mid = (ys > h * 0.3) & (ys < h * 0.65)
    right = xs[mid].max() if mid.any() else xs.max()
    right_y = ys[mid][xs[mid] > right - 6].mean() if mid.any() else h / 2
    low = ys > h * 0.55
    feet_r = xs[low].max() if low.any() else xs.max()
    feet_r_y = ys[low][xs[low] > feet_r - 6].mean() if low.any() else bottom
    if action in ('climb', 'hang', 'clip'):
        hand = [top_x / w, (top + h * 0.035) / h]
        feet = [bot_x / w, bottom / h]
    elif action == 'walk':
        hand = [right / w, right_y / h]
        feet = [bot_x / w, bottom / h]
    else:  # rappel: boots touch the wall on the right
        hand = [right / w, right_y / h]
        feet = [feet_r / w, feet_r_y / h]
    return {'hand': [round(float(v), 3) for v in hand], 'feet': [round(float(v), 3) for v in feet]}


def slice_anims():
    outdir = os.path.join(ROOT, 'tools', 'build', 'frames', 'arjun')
    anchors = {}
    for fname, action in ANIM_SHEETS.items():
        path = os.path.join(SRC, fname)
        if not os.path.exists(path):
            continue
        im = np.array(Image.open(path).convert('RGBA'))
        boxes = sorted(components(im[:, :, 3], 25), key=lambda b: b[0])
        clean = defringe(im)
        # all frames of one action share the same box height so they stay aligned
        y0 = min(b[1] for b in boxes)
        y1 = max(b[3] for b in boxes)
        # match Arjun's size in the base sheet (same-named single pose, or 'climb' for new actions)
        ref = Image.open(os.path.join(outdir, (action if action != 'clip' else 'climb') + '.png'))
        heights = [b[3] - b[1] for b in boxes]
        k = (ref.height - 12) / float(np.median(heights))
        for i, (x0, _, x1, _) in enumerate(boxes):
            pad = 6
            crop = clean[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad]
            img = Image.fromarray(crop)
            if abs(k - 1) > 0.02:
                img = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
            name = '%s_%d' % (action, i + 1)
            img.save(os.path.join(outdir, name + '.png'), optimize=True)
            anchors[name] = auto_anchors(action, np.array(img))
        print(fname, len(boxes), 'frames')
    with open(os.path.join(outdir, 'anchors.json'), 'w') as fh:
        json.dump(anchors, fh, indent=1)


def main():
    for fname, (folder, prefix, names, _) in SHEETS.items():
        im = np.array(Image.open(os.path.join(SRC, fname)).convert('RGBA'))
        boxes = order(components(im[:, :, 3], 31 if prefix != 'kit' else 15))
        print(fname, len(boxes), 'parts')
        if len(boxes) != len(names):
            for b in boxes:
                print('  ', b)
            raise SystemExit('unexpected part count for ' + fname)
        clean = defringe(im)
        outdir = os.path.join(ROOT, 'tools', 'build', 'frames', prefix)
        os.makedirs(outdir, exist_ok=True)
        for name, (x0, y0, x1, y1) in zip(names, boxes):
            pad = 6
            crop = clean[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad]
            path = os.path.join(outdir, f'{name}.png')
            Image.fromarray(crop).save(path, optimize=True)
            print('  ', name, crop.shape[1], 'x', crop.shape[0])
    slice_anims()


if __name__ == '__main__':
    main()
