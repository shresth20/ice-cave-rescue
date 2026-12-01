"""Draw the small effect textures used by particles and the hook close-up.

Usage: python3 tools/make_fx.py  -> assets/images/fx/{glow,spark,snow,carabiner}.png
(rope_strip.png comes from tools/build_sprites.py)
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'images', 'fx')


def radial(size, power):
    y, x = np.mgrid[0:size, 0:size]
    c = (size - 1) / 2
    r = np.sqrt((x - c) ** 2 + (y - c) ** 2) / c
    a = np.clip(1 - r, 0, 1) ** power
    return a


def main():
    os.makedirs(OUT, exist_ok=True)
    a = radial(128, 2.2)
    Image.fromarray(np.dstack([np.full((128, 128, 3), 255, np.uint8), (a * 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'glow.png'))

    s = 96
    y, x = np.mgrid[0:s, 0:s]
    c = (s - 1) / 2
    dx, dy = np.abs(x - c) / c, np.abs(y - c) / c
    star = np.clip(1 - (dx ** 0.5 + dy ** 0.5) * 0.9, 0, 1) ** 1.4
    core = radial(s, 3.0)
    a = np.clip(star + core * 0.8, 0, 1)
    Image.fromarray(np.dstack([np.full((s, s, 3), 255, np.uint8), (a * 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'spark.png'))

    a = radial(24, 1.3)
    Image.fromarray(np.dstack([np.full((24, 24, 3), 255, np.uint8), (a * 255).astype(np.uint8)]), 'RGBA').save(os.path.join(OUT, 'snow.png'))

    # carabiner: silver D-shaped loop with darker outline and a gate line
    S = 4
    im = Image.new('RGBA', (60 * S, 96 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    box = [6 * S, 4 * S, 54 * S, 92 * S]
    d.rounded_rectangle(box, radius=22 * S, outline=(30, 40, 70, 255), width=14 * S)
    d.rounded_rectangle(box, radius=22 * S, outline=(205, 215, 230, 255), width=9 * S)
    d.rounded_rectangle([12 * S, 10 * S, 48 * S, 86 * S], radius=18 * S, outline=(250, 252, 255, 255), width=2 * S)
    d.line([(44 * S, 30 * S), (50 * S, 70 * S)], fill=(255, 196, 40, 255), width=6 * S)
    im = im.resize((60, 96), Image.LANCZOS)
    im.save(os.path.join(OUT, 'carabiner.png'))
    # rope_strip.png is made by tools/build_sprites.py from assets/images/kit/image.png
    print('fx done')


if __name__ == '__main__':
    main()
