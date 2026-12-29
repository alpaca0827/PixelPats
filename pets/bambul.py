"""오리지널 펫 "밤불이"를 그려 .pixelpot 파일로 묶는다. (Pillow 필요)

    python pets/bambul.py                 pets/bambul.pixelpot 저장
    python pets/bambul.py --sheet 표.png   모든 프레임을 한 장에 펼쳐 저장
"""
import hashlib
import io
import json
import math
import sys
import zipfile
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SIZE = 72
GROUND = 68
CX = 36

INK = (52, 30, 38)
# 어두운 색에서 밝은 색 순서
SHELL = [(92, 44, 40), (130, 64, 44), (168, 90, 54), (204, 124, 72), (236, 168, 104)]
CREAM = [(214, 166, 128), (240, 204, 160), (255, 232, 196)]
MOSS = [(48, 84, 62), (78, 124, 74), (122, 166, 88), (172, 204, 116)]
FLAME = [(226, 112, 44), (250, 164, 60), (255, 214, 110), (255, 248, 210)]
DARK = [(66, 38, 42), (92, 54, 50)]
BLUSH = (240, 142, 118)
WHITE = (255, 250, 240)


def oval(cx, cy, rx, ry):
    m = Image.new("L", (SIZE, SIZE))
    p = m.load()
    for y in range(SIZE):
        for x in range(SIZE):
            if ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1:
                p[x, y] = 255
    return m


def poly(points):
    m = Image.new("L", (SIZE, SIZE))
    ImageDraw.Draw(m).polygon([(round(x), round(y)) for x, y in points], fill=255)
    return m


def shade(img, mask, ramp, cx, cy, rx, ry, outline=True):
    """왼쪽 위에서 빛을 받는 덩어리를 칠하고 둘레에 1px 선을 두른다."""
    if outline:
        cross = ImageFilter.Kernel((3, 3), [0, 1, 0, 1, 1, 1, 0, 1, 0], 1)
        # Kernel은 가장자리 1px을 처리하지 않는다. 그림은 항상 그보다 안쪽에 둔다.
        img.paste(INK + (255,), (0, 0), mask.filter(cross).point(lambda v: 255 if v else 0))
    p, m = img.load(), mask.load()
    for y in range(SIZE):
        for x in range(SIZE):
            if m[x, y]:
                nx, ny = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
                light = 0.60 - 0.34 * nx - 0.46 * ny
                p[x, y] = ramp[max(0, min(len(ramp) - 1, int(light * len(ramp))))] + (255,)


def dots(img, points, color):
    for x, y in points:
        x, y = round(x), round(y)
        if 0 <= x < SIZE and 0 <= y < SIZE:
            img.putpixel((x, y), color + (255,))


ICONS = {
    "heart": ["11011", "11111", "11111", "01110", "00100"],
    "question": ["01110", "10001", "00010", "00100", "00000", "00100"],
    "bang": ["11", "11", "11", "11", "00", "11"],
    "z": ["1111", "0010", "0100", "1111"],
    "note": ["00110", "00101", "00100", "11100", "11100"],
    "sweat": ["010", "010", "111", "111", "010"],
}


def icon(img, name, x, y, color):
    cells = [(x + i, y + j) for j, row in enumerate(ICONS[name]) for i, c in enumerate(row) if c == "1"]
    edge = {(a + i, b + j) for a, b in cells for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))}
    dots(img, edge - set(cells), INK)
    dots(img, cells, color)


def draw(dy=0, squash=0, lean=0, eyes="open", mouth="smile", feet=((0, 0), (0, 0)),
         arms=(0, 0), tail=0.0, glow=1.0, look=0, blush=False, mark=None, legs=True):
    """dy: 몸 높이, squash: 눌린 정도(px), lean: 머리가 앞으로 나간 정도, tail: 꼬리 위상(라디안)"""
    img = Image.new("RGBA", (SIZE, SIZE))
    by = GROUND - 11 + dy + squash
    hx, hy = CX + 2 + lean, GROUND - 32 + dy + squash * 2

    # 꼬리와 등불
    tx, ty = CX - 25 + 2 * math.sin(tail), by - 13 + 2 * math.cos(tail)
    line = ImageDraw.Draw(img)
    path = []
    for i in range(13):
        t = i / 12
        a, b, c = (1 - t) ** 2, 2 * t * (1 - t), t * t
        path.append((round(a * (CX - 7) + b * (CX - 24) + c * tx), round(a * (by + 4) + b * (by + 8) + c * ty)))
    line.line(path, fill=INK + (255,), width=4)
    line.line(path, fill=SHELL[2] + (255,), width=2)
    if glow > 0.6:
        halo = Image.new("RGBA", (SIZE, SIZE))
        halo.paste(FLAME[1] + (70,), (0, 0), oval(tx, ty, 9.5, 9.5))
        img = Image.alpha_composite(halo, img)
    ramp = FLAME if glow > 0.6 else [SHELL[1], FLAME[0], FLAME[1]]
    shade(img, oval(tx, ty, 5.5, 6), ramp, tx, ty + 2, 6, 7)
    # 등불 위에 덮인 작은 잎
    shade(img, poly([(tx - 4, ty - 5), (tx, ty - 8), (tx + 4, ty - 5)]), MOSS, tx, ty - 6, 5, 3)

    # 발
    if legs:
        for (fx, fy), ox in zip(feet, (-6, 6)):
            x, y = CX + ox + fx, GROUND - 3 + fy
            shade(img, oval(x + 1, y, 4.6, 3), DARK, x, y, 5, 3)

    # 뒤쪽 팔, 몸통, 앞쪽 팔
    ax, ay = CX + 10, by - 3 - arms[1]
    shade(img, oval(ax, ay, 3, 3.6), SHELL, ax, ay, 3, 4)
    shade(img, oval(CX, by, 11.5 + squash * 0.6, 9.5 - squash * 0.5), SHELL, CX, by, 12, 10)
    belly = oval(CX + 3, by + 2, 7, 6.5 - squash * 0.4)
    shade(img, belly, CREAM, CX + 3, by + 1, 9, 9, outline=False)
    ax, ay = CX - 9, by - 2 - arms[0]
    shade(img, oval(ax, ay, 3, 3.8), SHELL, ax, ay, 3, 4)

    # 밤 껍질 두건: 둥근 아래쪽과 뾰족한 끝
    hood = ImageChops.lighter(
        oval(hx, hy, 19, 15.5),
        poly([(hx - 16, hy - 7), (hx - 9, hy - 15), (hx - 3, hy - 21), (hx - 4 - lean, hy - 27),
              (hx + 3, hy - 21), (hx + 9, hy - 15), (hx + 16, hy - 7)]),
    )
    shade(img, hood, SHELL, hx, hy - 3, 20, 20)
    # 껍질의 세로 결
    for ox in (-11, -5, 8):
        top = -17 if abs(ox) < 9 else -11
        dots(img, [(hx + ox * (1 + (y - top) * 0.012), hy + y) for y in range(top, top + 6)], SHELL[1])

    # 얼굴
    fx, fy = hx + 4, hy + 4
    face = ImageChops.darker(oval(fx, fy, 13.5, 9.5), hood)
    shade(img, face, CREAM, fx, fy + 3, 17, 16, outline=False)

    for ox in (-5, 6):
        x, y = round(fx + ox + look), round(fy - 1)
        if eyes in ("open", "wide"):
            top = -4 if eyes == "wide" else -3
            dots(img, [(x + i, y + j) for i in range(3) for j in range(top, 3)], INK)
            dots(img, [(x, y + top), (x, y + top + 1)], WHITE)
            dots(img, [(x + 1, y + 2), (x + 2, y + 1)], SHELL[2])
        elif eyes == "happy":
            dots(img, [(x - 1, y), (x, y - 1), (x + 1, y - 2), (x + 2, y - 1), (x + 3, y)], INK)
        elif eyes == "closed":
            dots(img, [(x - 1, y), (x, y + 1), (x + 1, y + 1), (x + 2, y + 1), (x + 3, y)], INK)
        elif eyes == "flat":
            dots(img, [(x + i, y - 1) for i in range(-1, 4)] + [(x + 1, y), (x + 2, y), (x + 1, y + 1), (x + 2, y + 1)], INK)
    cheek = [(fx + ox + i, fy + 3 + j) for ox in (-9, 9) for i in range(3) for j in range(2 if blush else 1)]
    dots(img, cheek, BLUSH)

    mx, my = round(fx + 2 + look), round(fy + 2)
    if mouth == "smile":
        dots(img, [(mx - 1, my), (mx, my + 1), (mx + 1, my)], INK)
    elif mouth == "open":
        dots(img, [(mx + i, my + j) for i in range(-1, 3) for j in range(3)], INK)
        dots(img, [(mx, my + 2), (mx + 1, my + 2)], BLUSH)
    elif mouth == "small":
        dots(img, [(mx, my), (mx + 1, my), (mx, my + 1), (mx + 1, my + 1)], INK)
    elif mouth == "flat":
        dots(img, [(mx + i, my + 1) for i in range(-1, 3)], INK)

    # 잎 목도리
    sy = by - 6 + max(0, squash - 1)
    shade(img, oval(CX + 1, sy, 10, 2.6), MOSS, CX + 1, sy, 11, 4)
    flap = 1.5 * math.sin(tail + 1)
    shade(img, poly([(CX - 6, sy + 1), (CX - 13, sy + 3 + flap), (CX - 15, sy + 8 + flap), (CX - 8, sy + 6)]),
          MOSS, CX - 10, sy + 4, 6, 5)

    # 번쩍 든 팔은 두건에 가리지 않게 맨 앞에 그린다.
    for side, up in zip((-1, 1), arms):
        if up >= 3:
            ax, ay = CX + 3 + side * 17, by - 4 - up
            shade(img, oval(ax, ay, 3.2, 4), SHELL, ax, ay, 3, 4)

    if mark:
        name, x, y, color = mark
        icon(img, name, round(x), round(y), color)
    return img


def wave(n, f):
    return [f(i, i / n * math.tau) for i in range(n)]


def walk(n, stride, lift, **kw):
    def pose(i, a):
        step = lambda b: (round(stride * math.cos(b)), -round(lift * max(0, math.sin(b))))
        return draw(dy=-round(abs(math.sin(a)) * lift * 0.6), feet=(step(a), step(a + math.pi)),
                    arms=(round(2 * math.sin(a)), -round(2 * math.sin(a))), tail=a, **kw)
    return wave(n, pose)


def build():
    foot = (CX, GROUND)
    out = {}

    def add(action, frames, ms, anchor=foot, looped=True):
        ms = ms if isinstance(ms, list) else [ms] * len(frames)
        out[action] = (frames, ms, anchor, looped)

    # 숨 쉬다가 한 번 눈을 깜빡인다.
    idle = wave(8, lambda i, a: draw(squash=round(0.5 - 0.5 * math.cos(a)), tail=a,
                                     eyes="closed" if i == 6 else "open"))
    add("idle", idle, [220, 220, 220, 220, 220, 220, 110, 220])
    steps = walk(8, 4, 3)
    add("walk", steps, 95)
    add("run", walk(8, 6, 5, lean=3, mouth="open"), 60)
    add("sit", wave(6, lambda i, a: draw(dy=2, squash=1, feet=((-1, 0), (3, 0)), tail=a, look=1 if i > 2 else 0)), 260)
    add("sleep", wave(6, lambda i, a: draw(
        dy=1, squash=2 + (i in (2, 3)), tail=0.4 * math.sin(a), eyes="closed", mouth="small" if i in (2, 3) else "none",
        glow=0.3, mark=("z", CX + 23, 24 - i * 2, WHITE))), 380)
    # 벽은 오른쪽에 있다. 돌리면 발이 벽에 닿고 얼굴이 위를 본다.
    add("climb", [f.transpose(Image.Transpose.ROTATE_90) for f in steps], 110, (GROUND, SIZE - CX))
    add("ceiling", [f.transpose(Image.Transpose.FLIP_TOP_BOTTOM) for f in steps], 110, (CX, SIZE - GROUND))
    add("fall", wave(4, lambda i, a: draw(dy=-3, eyes="wide", mouth="open", arms=(6 + i % 2, 7 - i % 2),
                                          feet=((-2, -2 - i % 2), (2, -3 + i % 2)), tail=a)), 90)
    add("land", [draw(squash=4, eyes="closed", mouth="flat"), draw(squash=2, eyes="closed"), draw(dy=-1)],
        [110, 90, 90], looped=False)
    add("drag", wave(4, lambda i, a: draw(dy=-4, eyes="wide", mouth="small", arms=(5, 5), tail=a,
                                          feet=((round(2 * math.sin(a)), -2), (round(2 * math.sin(a)), -2)))),
        130, (CX, 20))
    hop = [0, -3, -5, -5, -3, 0]
    add("react", [draw(dy=h, squash=int(h == 0), feet=((0, h), (0, h)), eyes="happy", mouth="open", arms=(5, 6),
                       tail=i, mark=("heart", CX + 24, 12 + h // 2, BLUSH)) for i, h in enumerate(hop)], 90)
    add("shy", wave(6, lambda i, a: draw(squash=1, lean=round(math.sin(a)), eyes="closed", mouth="small", blush=True,
                                         arms=(5, 6), tail=a, mark=("sweat", CX + 25, 18 + i // 2, (150, 210, 226)))), 170)
    add("laugh", wave(6, lambda i, a: draw(dy=-(i % 2) * 2, squash=1 - i % 2, eyes="happy", mouth="open", arms=(3, 3 + i % 2),
                                           tail=a * 2, mark=("note", CX + 24, 14 - (i % 3), FLAME[2]))), 100)
    add("scorn", wave(6, lambda i, a: draw(squash=int(i in (2, 3)), eyes="flat", mouth="flat", tail=0.5 * math.sin(a),
                                           glow=0.3, look=-1 if i > 2 else 0)), 240)
    add("curious", wave(6, lambda i, a: draw(lean=round(1 + 2 * math.sin(a)), eyes="wide", mouth="small", tail=a,
                                             look=round(math.sin(a)), mark=("question", CX + 25, 10, FLAME[2]))), 170)
    add("notice", [draw(dy=h, feet=((0, h), (0, h)), eyes="wide", mouth="open", arms=(4, 5), tail=i,
                        mark=("bang", CX + 27, 10, FLAME[1])) for i, h in enumerate([0, -4, -6, -4, 0, 0])], 110)
    return out


def package(anims, path):
    images, animations = {}, []
    for action, (frames, ms, (ax, ay), looped) in anims.items():
        rows = []
        for frame, d in zip(frames, ms):
            buf = io.BytesIO()
            frame.save(buf, "PNG")
            key = hashlib.sha256(buf.getvalue()).hexdigest()
            images[key] = buf.getvalue()
            rows.append({"image": key, "durationMs": d, "anchorX": ax, "anchorY": ay})
        animations.append({"action": action, "looped": looped, "frames": rows})
    manifest = {
        "format": "pixelpot-character",
        "formatVersion": 2,
        "character": {
            "name": "밤불이",
            "author": "",
            "description": "밤 껍질 두건을 쓰고 꼬리 끝에 등불을 단 숲의 꼬마 정령. 졸리면 등불도 함께 잦아든다.",
            "scale": 2,
            "pixelated": True,
            "facing": "right",
            "behavior": {"speed": 34, "weights": {"idle": 3, "walk": 5, "run": 1, "sit": 2, "sleep": 0.8, "climb": 2.5}},
            "animations": animations,
        },
    }
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
        for key, png in images.items():
            z.writestr(f"images/{key}.png", png)
    print(f"{path}: 동작 {len(anims)}개, 그림 {len(images)}장, {Path(path).stat().st_size // 1024}KB")


def sheet(anims, path, zoom=2):
    out = Image.new("RGB", (8 * (SIZE + 2), len(anims) * (SIZE + 2)), (112, 124, 148))
    for r, (frames, *_) in enumerate(anims.values()):
        for c, f in enumerate(frames):
            out.paste(f, (c * (SIZE + 2) + 1, r * (SIZE + 2) + 1), f)
    out.resize((out.width * zoom, out.height * zoom), Image.Resampling.NEAREST).save(path)


if __name__ == "__main__":
    made = build()
    if len(sys.argv) == 3 and sys.argv[1] == "--sheet":
        sheet(made, sys.argv[2])
    else:
        package(made, Path(__file__).with_name("bambul.pixelpot"))
