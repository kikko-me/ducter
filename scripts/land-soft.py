# The land out of focus: every small picture of one sky, and its grounds, in one picture of some 80 KB. It is what a page draws
# before a picture has come, so that nothing on the land is ever empty (design/land.md). Run by scripts/land-pack.ts; needs Pillow.
#   python3 scripts/land-soft.py apps/web/static/land
# Writes soft-day.webp and soft-night.webp, and into index.json: `soft` {k, W, H by sky} (k: how many times smaller), for each
# small sheet `q` [x, y], and for each ground `q` [x, y, w, h], the same under both skies.
import json, math, os, sys
from PIL import Image

at = sys.argv[1]
K, W, GAP = 10, 512, 1
index = json.load(open(os.path.join(at, "index.json")))


def opened(name):
    return Image.open(os.path.join(at, name.split("?")[0])).convert("RGBA").convert("RGBa")  # light by its cover: no dark rims


used = sorted({e["s"] for p in index["pieces"].values() for d in p.values() for e in d.values()})
for s in index["sheets"]:
    s.pop("q", None)
x = y = row = 0
for g in index["ground"].values():
    w, h = opened(g["day"]).size
    n = max(1, round(w / 160))
    w, h = max(1, round(w / n)), max(1, round(h / n))
    if x + w > W:
        x, y, row = 0, y + row + GAP, 0
    g["q"] = [x, y, w, h]
    x, row = x + w + GAP, max(row, h)
top = y + row + GAP
index["soft"] = {"k": K}
for env in ("day", "night"):
    put = []
    x, y, row = 0, top, 0
    mine = [i for i in used if index["sheets"][i]["env"] == env]
    for i in sorted(mine, key=lambda i: (-index["sheets"][i]["h"], i)):
        s = index["sheets"][i]
        w, h = math.ceil(s["w"] / K), math.ceil(s["h"] / K)
        if x + w > W:
            x, y, row = 0, y + row + GAP, 0
        s["q"] = [x, y]
        put.append((s, w, h))
        x, row = x + w + GAP, max(row, h)
    all_ = Image.new("RGBa", (W, y + row))
    for g in index["ground"].values():
        a, b, w, h = g["q"]
        all_.paste(opened(g[env]).resize((w, h), Image.BOX), (a, b))
    for s, w, h in put:
        whole = Image.new("RGBa", (w * K, h * K))
        whole.paste(opened(s["f"]), (0, 0))
        all_.paste(whole.resize((w, h), Image.BOX), tuple(s["q"]))
    all_.convert("RGBA").save(os.path.join(at, f"soft-{env}.webp"), quality=45, method=6)
    index["soft"][env] = {"W": W, "H": y + row}
json.dump(index, open(os.path.join(at, "index.json"), "w"), separators=(",", ":"), ensure_ascii=False)
