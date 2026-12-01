"""Cut the layered environment art into separate parallax layers and props.

Usage: python3 tools/make_parallax.py      (then python3 tools/build_bundle.py)
Input : assets/images/new/   (layered art, each 1870x841, plus a props sheet)
          Smooth Blue Sky Gradient-1.png              -> sky gradient
          Painterly Blue Sky with Soft Clouds-2.png   -> a few small single clouds keyed out of the sky
          ChatGPT Image ... 02_58_28 PM-2.png         -> far snowy peaks (not used: kept the sky open)
          ChatGPT Image ... 02_58_30 PM-3.png         -> mid ice cliffs
          ChatGPT Image ... 02_58_32 PM-4.png         -> cave frame (walls + top icicles)
          ChatGPT Image ... 02_58_34 PM-5.png         -> ground: scaffold ledge + snowy rocks
          image.png                                   -> props sheet (pillars, platforms, rocks, crystals)
Output: assets/images/bg/sky.jpg, cloud_1..5.png, cliffs.png, cave.png, ground.png, fg_icicles.png
        assets/images/props/props.png + props.json   (Phaser JSON-hash atlas, one frame per prop)
        assets/images/bg/ground.json                 (where the scaffold deck is, so the game can line it up)
"""
import os
import json
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'images', 'new')
BG = os.path.join(ROOT, 'assets', 'images', 'bg')
PROPS = os.path.join(ROOT, 'assets', 'images', 'props')

FILES = {
    'sky': 'Smooth Blue Sky Gradient-1.png',
    'clouds': 'Painterly Blue Sky with Soft Clouds-2.png',
    'peaks': 'ChatGPT Image Dec 1, 2026, 02_58_28 PM-2.png',
    'cliffs': 'ChatGPT Image Dec 1, 2026, 02_58_30 PM-3.png',
    'cave': 'ChatGPT Image Dec 1, 2026, 02_58_32 PM-4.png',
    'ground': 'ChatGPT Image Dec 1, 2026, 02_58_34 PM-5.png',
    'props': 'image.png',
}
CAVE_EXT = 180   # rows mirrored under the cave frame
# a point inside each small, single cloud to keep from the painted sky (source pixels)
CLOUD_PICKS = [(838, 100), (1290, 612), (1024, 418), (360, 545), (1598, 285)]
CLOUDS = len(CLOUD_PICKS)
# old single-plate backdrop files this replaces
OLD = ['peaks.png', 'clouds.png', 'cloud_6.png', 'bg_far.jpg', 'bg_near.png', 'sky.png', 'cloud_1.png', 'cloud_2.png', 'cloud_3.png', 'cloud_4.png']

# props sheet rows, top to bottom, each sorted left to right
PROP_ROWS = [
    ['pillar_l', 'pillar_m', 'pillar_s'],
    ['plat_l', 'plat_m', 'plat_s'],
    ['rock_l', 'rock_m', 'rock_s', 'rock_xs'],
    ['crystal_l', 'crystal_m', 'crystal_s'],
    ['boulder_l', 'boulder_m', 'boulder_s', 'boulder_xs'],
]


def load(key, mode='RGBA'):
    return Image.open(os.path.join(SRC, FILES[key])).convert(mode)


def clean_alpha(im):
    """Zero the colour of fully transparent pixels so WebP edges don't pick up junk."""
    a = np.array(im)
    a[a[..., 3] < 3] = 0
    return Image.fromarray(a)


def make_sky():
    # smooth gradient: a narrow strip is enough, the game stretches it
    load('sky', 'RGB').resize((256, 512), Image.LANCZOS).save(os.path.join(BG, 'sky.jpg'), quality=92)


def make_clouds():
    """Key the white clouds off the painted sky, then keep a few small single puffs
    as separate sprites (cloud_1..N) so the sky stays calm and each can drift on its own."""
    src = np.asarray(load('clouds', 'RGB')).astype(np.float32) / 255
    h, w, _ = src.shape
    sky = ndimage.uniform_filter1d(np.percentile(src, 35, axis=1), 25, axis=0)   # per-row sky colour
    bg = np.repeat(sky[:, None, :], w, axis=1)
    lift = (src - bg)[..., :2].sum(-1) / np.maximum((1 - bg)[..., :2].sum(-1), 1e-3)
    a = ndimage.gaussian_filter(np.clip((np.clip(lift, 0, 1) - 0.04) / 0.75, 0, 1), 0.6)
    col = np.clip((src - (1 - a[..., None]) * bg) / np.maximum(a[..., None], 1e-3), 0, 1)
    col = np.where(a[..., None] > 0.02, col, 1)
    rgba = (np.dstack([col, a]) * 255).round().astype(np.uint8)
    # label each cloud separately (light dilation keeps one puff together without merging neighbours)
    lab, n = ndimage.label(ndimage.binary_dilation(a > 0.12, iterations=2))
    pad = 4
    for k, (px, py) in enumerate(CLOUD_PICKS):
        win = lab[py - 15:py + 16, px - 15:px + 16]
        idx = np.bincount(win[win > 0]).argmax()      # the cloud under (or right next to) the pick point
        sl = ndimage.find_objects(lab == idx)[0]
        y0, y1 = max(0, sl[0].start - pad), min(h, sl[0].stop + pad)
        x0, x1 = max(0, sl[1].start - pad), min(w, sl[1].stop + pad)
        piece = rgba[y0:y1, x0:x1].copy()
        piece[lab[y0:y1, x0:x1] != idx] = 0
        clean_alpha(Image.fromarray(piece)).save(os.path.join(BG, 'cloud_%d.png' % (k + 1)))


def make_layers():
    clean_alpha(load('cliffs')).save(os.path.join(BG, 'cliffs.png'))
    # ground: keep the scaffold ledge and the rocks Mia stands on; drop the separate
    # rock pile on the right so the floor stays uncluttered
    ground = np.asarray(load('ground')).copy()
    lab, n = ndimage.label(ground[..., 3] > 0)
    keep = lab[ground.shape[0] - 1, 5]                   # the piece touching the bottom-left corner
    ground[(lab != keep)] = 0
    clean_alpha(Image.fromarray(ground)).save(os.path.join(BG, 'ground.png'))
    # the cave walls stop at the bottom edge of the art; mirror the plain rock at the bottom
    # downward so the walls reach the floor at full-screen scale without a hard cut
    cave = np.asarray(load('cave'))
    ext = cave[-CAVE_EXT:][::-1]
    clean_alpha(Image.fromarray(np.concatenate([cave, ext], 0))).save(os.path.join(BG, 'cave.png'))
    # a cluster of hanging icicles from the cave roof, reused as a dark foreground layer
    ic = load('cave').crop((270, 0, 720, 150))
    clean_alpha(ic).save(os.path.join(BG, 'fg_icicles.png'))


def ground_meta():
    """Find the snowy top of the scaffold deck (the left ledge) so the game can stand Arjun on it."""
    a = np.asarray(load('ground'))[..., 3] > 128
    h, w = a.shape
    tops = np.array([np.argmax(a[:, x]) if a[:, x].any() else h for x in range(w)])
    # deck spans the left part; its right end is where the ledge top drops away
    deck = tops[60:300]
    deck_y = int(np.median(deck))
    right = 300
    while right < 700 and tops[right] < deck_y + 40:
        right += 1
    meta = {'w': int(w), 'h': int(h), 'deckY': deck_y, 'deckRight': int(right)}
    json.dump(meta, open(os.path.join(BG, 'ground.json'), 'w'), indent=1)
    return meta


def make_props():
    im = load('props')
    arr = np.asarray(im)
    mask = ndimage.binary_closing(arr[..., 3] > 40, iterations=3)
    lab, n = ndimage.label(mask)
    comps = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        if (lab[sl] == i + 1).sum() < 3000:
            continue
        cy = (sl[0].start + sl[0].stop) / 2
        comps.append((cy, sl[1].start, i + 1, sl))
    comps.sort()
    rows, cur = [], [comps[0]]
    for c in comps[1:]:
        if c[0] - cur[-1][0] > 80:
            rows.append(cur)
            cur = [c]
        else:
            cur.append(c)
    rows.append(cur)
    assert [len(r) for r in rows] == [len(r) for r in PROP_ROWS], [len(r) for r in rows]

    frames = {}
    pad = 2
    for row, names in zip(rows, PROP_ROWS):
        for (cy, x0, idx, sl), name in zip(sorted(row, key=lambda c: c[1]), names):
            y0, y1 = max(0, sl[0].start - pad), min(arr.shape[0], sl[0].stop + pad)
            x0, x1 = max(0, sl[1].start - pad), min(arr.shape[1], sl[1].stop + pad)
            keep = ndimage.binary_dilation(lab[y0:y1, x0:x1] == idx, iterations=2)
            piece = arr[y0:y1, x0:x1].copy()
            piece[~keep] = 0
            frames[name] = clean_alpha(Image.fromarray(piece))

    # shelf-pack into one atlas
    P, MAXW = 4, 2048
    order = sorted(frames.items(), key=lambda kv: -kv[1].height)
    x = y = P
    shelf = 0
    pos = {}
    for name, f in order:
        if x + f.width + P > MAXW:
            x, y, shelf = P, y + shelf + P, 0
        pos[name] = (x, y)
        x += f.width + P
        shelf = max(shelf, f.height)
    W = max(p[0] + frames[k].width for k, p in pos.items()) + P
    H = y + shelf + P
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    js = {'frames': {}, 'meta': {'image': 'props.png', 'size': {'w': W, 'h': H}, 'scale': '1'}}
    for name, (px, py) in pos.items():
        f = frames[name]
        sheet.paste(f, (px, py))
        js['frames'][name] = {
            'frame': {'x': px, 'y': py, 'w': f.width, 'h': f.height}, 'rotated': False, 'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': f.width, 'h': f.height},
            'sourceSize': {'w': f.width, 'h': f.height}}
    sheet.save(os.path.join(PROPS, 'props.png'))
    json.dump(js, open(os.path.join(PROPS, 'props.json'), 'w'), indent=1)
    return sorted(frames)


def main():
    os.makedirs(BG, exist_ok=True)
    os.makedirs(PROPS, exist_ok=True)
    for f in OLD:
        p = os.path.join(BG, f)
        if os.path.exists(p):
            os.remove(p)
    make_sky()
    make_clouds()
    make_layers()
    meta = ground_meta()
    names = make_props()
    print('layers: sky cloud_1..%d cliffs cave ground fg_icicles' % CLOUDS)
    print('ground deck:', meta)
    print('props:', ' '.join(names))


if __name__ == '__main__':
    main()
