"""Pack single frames into Phaser texture atlases (PNG + JSON-hash).

Usage: python3 tools/pack_atlas.py
Input : tools/build/frames/<atlas>/<frame>.png   (made by slice_sprites.py)
Output: assets/images/kit/kit.png + kit.json   (characters: see tools/build_sprites.py)
"""
import os
import json
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRAMES = os.path.join(ROOT, 'tools', 'build', 'frames')
# arjun / mia are now built by tools/build_sprites.py (animated, stabilized atlases);
# this tool only packs the kit atlas, so running it never overwrites the characters
ATLASES = {
    'kit': ('kit', 0.85),
}
PAD = 4
MAX_W = 2048


def pack(images):
    order = sorted(images.items(), key=lambda kv: -kv[1].height)
    x = y = PAD
    shelf = 0
    pos = {}
    width = 0
    for name, im in order:
        if x + im.width + PAD > MAX_W:
            x = PAD
            y += shelf + PAD
            shelf = 0
        pos[name] = (x, y)
        x += im.width + PAD
        shelf = max(shelf, im.height)
        width = max(width, x)
    return pos, width, y + shelf + PAD


def main():
    for atlas, (folder, scale) in ATLASES.items():
        src = os.path.join(FRAMES, atlas)
        images = {}
        for f in sorted(os.listdir(src)):
            if f.endswith('.png'):
                im = Image.open(os.path.join(src, f)).convert('RGBA')
                if scale != 1:
                    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
                images[f[:-4]] = im
        pos, w, h = pack(images)
        sheet = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        frames = {}
        for name, im in images.items():
            x, y = pos[name]
            sheet.alpha_composite(im, (x, y))
            frames[name] = {
                'frame': {'x': x, 'y': y, 'w': im.width, 'h': im.height},
                'rotated': False, 'trimmed': False,
                'spriteSourceSize': {'x': 0, 'y': 0, 'w': im.width, 'h': im.height},
                'sourceSize': {'w': im.width, 'h': im.height},
            }
        out = os.path.join(ROOT, 'assets', 'images', folder)
        os.makedirs(out, exist_ok=True)
        sheet.save(os.path.join(out, atlas + '.png'), optimize=True)
        anchors_path = os.path.join(src, 'anchors.json')
        anchors = json.load(open(anchors_path)) if os.path.exists(anchors_path) else {}
        meta = {'frames': frames, 'anchors': anchors, 'meta': {'app': 'ice-cave-rescue/tools/pack_atlas.py', 'image': atlas + '.png',
                                            'format': 'RGBA8888', 'size': {'w': w, 'h': h}, 'scale': '1'}}
        with open(os.path.join(out, atlas + '.json'), 'w') as fh:
            json.dump(meta, fh, indent=1)
        print(atlas, w, 'x', h, len(frames), 'frames')


if __name__ == '__main__':
    main()
