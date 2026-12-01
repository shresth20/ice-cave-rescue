#!/usr/bin/env python3
"""
Build the character atlases (Arjun, Mia) and the rope texture from the drawn sheets.

Usage:  python3 tools/build_sprites.py              build atlases + rope + QA strips + preview GIFs
        python3 tools/sprite-qa.py --build=tools/build/sprites   (run by this script too)
then    python3 tools/build_bundle.py

Input   assets/images/spritesheet/boy|girl/*.png   AI-drawn animation grids (transparent)
        assets/images/kit/image.png                  long twisted rope strip
Output  assets/images/characters/arjun.png|json, mia.png|json   (Phaser JSON-hash atlases)
        assets/images/fx/rope_strip.png
        tools/build/sprites/   one strip per animation + manifest.json (for sprite-qa.py)
        tools/build/preview/   <character>_<action>.gif + contact sheets, to eyeball the motion

Only the sheets drawn in the same style as the game's Arjun (orange helmet) are used, plus the
chibi-style celebration (boy/copy 14) for the moment he reaches Mia; the other chibi-style
sheets (pale yellow helmet, big head: boy/copy 2, 7, 8, 13) and duplicates of
longer sheets (boy/image.png = 4-frame climb, boy/copy 4 = 4-frame clip, girl/copy 3 = run)
are left out on purpose.

Pipeline per animation (tools/tools/sprite_stabilizer.py does the heavy lifting):
  1. cut     the grid into one figure per cell (extract_grid), clean the edges (defringe)
  2. size    every sheet is drawn at its own scale: the head is template-matched against the
             character's idle head, so all animations end up the same character size
  3. steady  stabilize(): size pops, lean jitter and bob jitter are corrected; planted actions
             keep the boots still, in-place cycles (climb, run, hang) follow a smoothed head path
  4. pack    each animation into equal cells with its anchor on one shared point, then all
             animations of a character into one atlas with per-frame anchors (feet, hand)
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools" / "tools"))
import sprite_stabilizer as S  # noqa: E402

SHEETS = ROOT / "assets/images/spritesheet"
CHARS = ROOT / "assets/images/characters"
BUILD = ROOT / "tools/build/sprites"
PREVIEW = ROOT / "tools/build/preview"
LEGACY = ROOT / "tools/source/legacy"

STAND = 300          # idle standing height in atlas px (the game scales from this)
MAX_W = 2048

# Every animation: sheet, grid (cols, rows), which cells, stabilizer mode, playback.
#   mode  plant = boots stay put   body = in-place cycle, head path smoothed
#   play  loop | pingpong | once | manual (the game drives the frame from the climb phase)
#   cycle manual only: how the phase 0..1 maps onto the frames - loop, or pingpong (there and
#         back, so a short cycle never jumps from its last drawing to its first)
#   hand  where the hands hold the rope / carabiner, in the packed cell (0..1); None = no hand
#   flip  the drawing faces left: mirrored so every frame faces right
#   stand_ref  size the sheet by the standing height of this cell instead of by head matching
#         (for a sheet drawn in different proportions, where the head would not match)
ANIMS = {
    "arjun": {
        "ref": ("boy/image copy 11.png", (4, 2), 0),
        "list": [
            dict(action="idle", sheet="boy/image copy 11.png", grid=(4, 2), cells=[0, 1, 2, 3], mode="plant", loop=True, play="pingpong", fps=4),
            dict(action="look", sheet="boy/image copy 11.png", grid=(4, 2), cells=[4, 5], mode="plant", loop=True, play="pingpong", fps=2),
            dict(action="climb", sheet="boy/image copy 5.png", grid=(4, 2), cells=list(range(8)), mode="body", loop=True, play="manual", fps=12, reorder=True),
            dict(action="hang", sheet="boy/image copy.png", grid=(4, 1), cells=[0, 1, 2, 3], mode="body", loop=True, play="manual", fps=8, cycle="pingpong"),
            dict(action="rappel", sheet="boy/image copy 3.png", grid=(4, 1), cells=[0, 1, 2, 3], mode="body", loop=True, play="manual", fps=8, cycle="pingpong"),
            dict(action="walk", sheet="boy/image copy 10.png", grid=(4, 2), cells=list(range(8)), mode="body", loop=True, play="manual", fps=14),
            dict(action="clip", sheet="boy/image copy 9.png", grid=(4, 2), cells=list(range(8)), mode="plant", loop=False, play="once", fps=8),
            dict(action="cheer", sheet="boy/image copy 6.png", grid=(4, 2), cells=list(range(8)), mode="plant", loop=True, play="loop", fps=9, lift=True),
            # the fun chibi-style celebration, played when he reaches Mia
            dict(action="celebrate", sheet="boy/image copy 14.png", grid=(4, 2), cells=[0, 1, 2, 3], mode="plant", loop=True, play="loop", fps=7, lift=True, stand_ref=6),
            dict(action="joy", sheet="boy/image copy 14.png", grid=(4, 2), cells=[4, 5, 6, 7], mode="plant", loop=True, play="pingpong", fps=3.5, stand_ref=6),
            dict(action="sad", sheet="boy/image copy 12.png", grid=(4, 2), cells=[2, 3], mode="plant", loop=True, play="pingpong", fps=1.5),
            dict(action="happy", sheet="boy/image copy 12.png", grid=(4, 2), cells=[0, 1], mode="plant", loop=True, play="pingpong", fps=3),
        ],
        # single poses with no animated sheet: kept from the previous atlas (same art style)
        "legacy": {"dangle": {"hand": [0.18, 0.07], "feet": [0.5, 0.95]}, "slip": {"hand": [0.85, 0.2], "feet": [0.5, 0.5]}},
    },
    "mia": {
        "ref": ("girl/image.png", (4, 2), 0),
        "list": [
            dict(action="hopeful", sheet="girl/image.png", grid=(4, 2), cells=[0, 1, 2, 3], mode="plant", loop=True, play="pingpong", fps=4),
            dict(action="wave", sheet="girl/image.png", grid=(4, 2), cells=[4, 5, 6, 7], mode="plant", loop=True, play="pingpong", fps=5),
            dict(action="happy", sheet="girl/image copy.png", grid=(4, 2), cells=[0, 1], mode="plant", loop=True, play="pingpong", fps=4),
            dict(action="sad", sheet="girl/image copy.png", grid=(4, 2), cells=[2, 3], mode="plant", loop=True, play="pingpong", fps=1.5),
            dict(action="worried", sheet="girl/image copy.png", grid=(4, 2), cells=[4, 5], mode="plant", loop=True, play="pingpong", fps=5),
            dict(action="gasp", sheet="girl/image copy.png", grid=(4, 2), cells=[6, 7], mode="plant", loop=False, play="once", fps=4),
            dict(action="cheer", sheet="girl/image copy 2.png", grid=(4, 2), cells=[0, 1, 2, 3], mode="plant", loop=True, play="loop", fps=7, lift=True),
            dict(action="highfive", sheet="girl/image copy 2.png", grid=(4, 2), cells=[4, 5], mode="plant", loop=True, play="pingpong", fps=4, flip=True),
        ],
        "legacy": {},
    },
}

# Anchor points in the packed cell (0..1), read off the strips in tools/build/sprites.
#   hand  where the hands grip the rope / hold the carabiner (climb + hang are pinned by it)
#   feet  default = cell centre on the shared ground line; rappel is pinned by its boot soles
HAND = {
    "arjun": {"celebrate": [0.7, 0.3], "joy": [0.72, 0.3], "idle": [0.7, 0.6], "look": [0.7, 0.6], "climb": [0.78, 0.12], "hang": [0.72, 0.08],
              "rappel": [0.69, 0.42], "walk": [0.82, 0.4], "clip": [0.68, 0.22], "cheer": [0.7, 0.08],
              "sad": [0.6, 0.62], "happy": [0.75, 0.45]},
    "mia": {},
}
FEET = {
    "arjun": {"rappel": [0.86, 0.82]},
    "mia": {},
}

_cache = {}


def sheet(path):
    if path not in _cache:
        _cache[path] = np.array(Image.open(SHEETS / path).convert("RGBA"))
    return _cache[path]


def cells(path, grid):
    key = (path, grid)
    if key not in _cache:
        arr = sheet(path)
        cols, rows = grid
        ch = arr.shape[0] / rows
        out = []
        for k, (fig, x0, y0) in enumerate(S.extract_grid(arr, cols, rows)):
            row = k // cols
            out.append({"fig": S.defringe(fig), "ground": y0 + S.ground_y(fig) - row * ch})
        _cache[key] = out
    return _cache[key]


def head_part(fig):
    stand = S.ground_y(fig) - S.top_y(fig)
    P = 24
    R = np.pad(fig, ((P, P), (P, P), (0, 0)))
    hb = S._head_box(R, stand)
    return S.Part(R, hb, ((hb[0] + hb[2]) / 2, (hb[1] + hb[3]) / 2)), stand


def sheet_scale(part, path, grid):
    """How big this sheet draws the character, relative to the reference idle drawing:
    the median matched head scale over the frames where the head matched well."""
    got = []
    for c in cells(path, grid):
        f = np.pad(c["fig"], ((60, 60), (60, 60), (0, 0)))
        r = part.find(f, np.round(np.linspace(0.7, 1.5, 41), 3), rots=range(-20, 21, 10))
        if r and r[3] >= 0.75:
            got.append(r[2])
    if not got:
        raise SystemExit(f"{path}: head never matched - is it the same character?")
    return float(np.median(got))


def build_anim(spec, k, log):
    """Cut, size and stabilize one animation. Returns (frames, anchors, info) at atlas scale."""
    src = [cells(spec["sheet"], spec["grid"])[i] for i in spec["cells"]]
    figs = [np.ascontiguousarray(c["fig"][:, ::-1]) if spec.get("flip") else c["fig"] for c in src]
    scaled = [S.resize(f, k) for f in figs]
    lift = None
    if spec.get("lift"):
        grounds = [c["ground"] * k for c in src]
        lift = S.grid_lift(grounds, len(grounds), STAND)
    frames, anchors, info = S.stabilize(scaled, STAND, mode=spec["mode"], loop=spec["loop"], lift=lift,
                                        reorder=spec.get("reorder", False), src=figs, src_scale=k, log=log)
    return frames, anchors, info


def pack_atlas(entries):
    """entries: [(name, rgba)]. Shelf-pack, tallest first. Returns sheet + {name: (x, y, w, h)}."""
    P = 2
    order = sorted(entries, key=lambda e: -e[1].shape[0])
    x = y = P
    shelf = 0
    pos = {}
    for name, im in order:
        h, w = im.shape[:2]
        if x + w + P > MAX_W:
            x, y, shelf = P, y + shelf + P, 0
        pos[name] = (x, y, w, h)
        x += w + P
        shelf = max(shelf, h)
    W = MAX_W
    H = y + shelf + P
    out = np.zeros((H, W, 4), np.uint8)
    for name, im in entries:
        px, py, w, h = pos[name]
        out[py:py + h, px:px + w] = im
    used = max(p[0] + p[2] for p in pos.values()) + P
    return out[:, :used], pos


def legacy_frames(char):
    """Single poses kept from the previous atlas, saved once under tools/source/legacy."""
    LEGACY.mkdir(parents=True, exist_ok=True)
    out = {}
    for name in ANIMS[char]["legacy"]:
        p = LEGACY / f"{char}_{name}.png"
        if not p.exists():
            js = json.load(open(CHARS / f"{char}.json"))
            fr = js["frames"][name]["frame"]
            ref = js["frames"]["idle"]["frame"]
            im = Image.open(CHARS / f"{char}.png").convert("RGBA")
            crop = im.crop((fr["x"], fr["y"], fr["x"] + fr["w"], fr["y"] + fr["h"]))
            crop.save(p)
            (LEGACY / f"{char}_idle_height.txt").write_text(str(ref["h"]))
        out[name] = np.array(Image.open(p).convert("RGBA"))
    return out


def gif(frames, anchors, path, fps, play):
    """Preview on the game's icy backdrop, anchors aligned the way the game pins them."""
    canvas = S._anchor_canvas(frames, anchors)
    h, w = canvas[0].shape[:2]
    seq = list(range(len(frames)))
    if play == "pingpong" and len(seq) > 2:
        seq = seq + seq[-2:0:-1]
    imgs = []
    for i in seq:
        bg = Image.new("RGBA", (w + 40, h + 40), (24, 92, 170, 255))
        bg.alpha_composite(Image.fromarray(canvas[i]), (20, 20))
        imgs.append(bg.convert("RGB"))
    imgs[0].save(path, save_all=True, append_images=imgs[1:], duration=round(1000 / fps), loop=0, disposal=1)


def make_rope():
    """Rope texture for the in-game Rope objects, cut from the long twisted rope strip.
    Rope segments span one ice block (~120 world px) at ~8 px thick (a slim climbing rope); the crop keeps the
    strip's twist spacing at that thickness, so the twists stay round, not stretched."""
    src = Image.open(ROOT / "assets/images/kit/image.png").convert("RGBA")
    a = np.array(src)[:, :, 3]
    rows = np.nonzero((a > 60).sum(1) > 0.5 * a.shape[1])[0]
    y0, y1 = int(rows.min()) - 3, int(rows.max()) + 4
    thick, length = 8, 128
    span = round(length * (y1 - y0) / thick)
    x0 = (src.width - span) // 2
    rope = src.crop((x0, y0, x0 + span, y1)).resize((length, thick), Image.LANCZOS)
    rope.save(ROOT / "assets/images/fx/rope_strip.png")
    return rope.size


def main():
    BUILD.mkdir(parents=True, exist_ok=True)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    manifest = {"sprites": {}}
    for char, cfg in ANIMS.items():
        print(f"== {char}")
        ref_path, ref_grid, ref_cell = cfg["ref"]
        ref_fig = cells(ref_path, ref_grid)[ref_cell]["fig"]
        part, ref_stand = head_part(ref_fig)
        base = STAND / ref_stand
        legacy = legacy_frames(char) if cfg["legacy"] else {}
        entries, anchors_js, anims_js = [], {}, {}
        scales = {}
        for spec in cfg["list"]:
            key = (spec["sheet"], spec["grid"])
            if "stand_ref" in spec:
                f = cells(*key)[spec["stand_ref"]]["fig"]
                scales[key] = (S.ground_y(f) - S.top_y(f)) / ref_stand
            elif key not in scales:
                scales[key] = sheet_scale(part, *key)
            k = base / scales[key]
            print(f"  {spec['action']:9s} {spec['sheet']:22s} cells {spec['cells']}  sheet scale {scales[key]:.3f} -> x{k:.3f}")
            frames, anchors, info = build_anim(spec, k, print)
            strip, meta = S.pack(frames, anchors, cols=len(frames), pad=6)
            fw, fh = meta["fw"], meta["fh"]
            name = f"{char}.{spec['action']}"
            Image.fromarray(strip).save(BUILD / f"{name}.png")
            manifest["sprites"][name] = {"src": f"{name}.png", "frames": len(frames), "cols": len(frames), "fw": fw, "fh": fh,
                                         "anchorY": meta["anchorY"], "loop": spec["loop"], "scaleAdjust": 1.0}
            gif(frames, anchors, PREVIEW / f"{char}_{spec['action']}.gif", spec["fps"], spec["play"])
            names = []
            feet = FEET[char].get(spec["action"], [0.5, meta["anchorY"]])
            hand = HAND[char].get(spec["action"])
            for i in range(len(frames)):
                fname = f"{spec['action']}_{i + 1}"
                names.append(fname)
                entries.append((fname, strip[:, i * fw:(i + 1) * fw]))
                anchors_js[fname] = {"feet": feet, **({"hand": hand} if hand else {})}
            anims_js[spec["action"]] = {"frames": names, "fps": spec["fps"], "play": spec["play"], "cycle": spec.get("cycle", "loop")}
        if legacy:
            old_h = float((LEGACY / f"{char}_idle_height.txt").read_text())
            k = STAND / old_h
            for name, im in legacy.items():
                im2 = S.resize(im, k)
                entries.append((name, im2))
                anchors_js[name] = cfg["legacy"][name]
                anims_js[name] = {"frames": [name], "fps": 1, "play": "once"}
        atlas, pos = pack_atlas(entries)
        Image.fromarray(atlas).save(CHARS / f"{char}.png")
        js = {"frames": {}, "anchors": anchors_js,
              "meta": {"image": f"{char}.png", "size": {"w": atlas.shape[1], "h": atlas.shape[0]}, "scale": "1",
                       "stand": STAND, "anims": anims_js}}
        for name, (x, y, w, h) in pos.items():
            js["frames"][name] = {"frame": {"x": x, "y": y, "w": w, "h": h}, "rotated": False, "trimmed": False,
                                  "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h}, "sourceSize": {"w": w, "h": h}}
        json.dump(js, open(CHARS / f"{char}.json", "w"), indent=1)
        print(f"  atlas {atlas.shape[1]}x{atlas.shape[0]}, {len(entries)} frames")
    json.dump(manifest, open(BUILD / "manifest.json", "w"), indent=1)
    print("rope strip", make_rope())
    print(f"previews: {PREVIEW}")


if __name__ == "__main__":
    main()
