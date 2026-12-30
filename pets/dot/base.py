"""도트 펫을 그리는 기본 도구: 마스크, 명암, 표정, 아이콘."""
import math

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SIZE = 80
GROUND = 76
CX = 40
INK = (42, 28, 44)
WHITE = (255, 250, 244)
BLUSH = (242, 142, 136)
SWEAT = (150, 210, 226)


def oval(cx, cy, rx, ry, size=SIZE):
    m = Image.new("L", (size, size))
    p = m.load()
    x0 = max(0, int(cx - rx - 1))
    x1 = min(size, int(cx + rx + 2))
    y0 = max(0, int(cy - ry - 1))
    y1 = min(size, int(cy + ry + 2))
    for y in range(y0, y1):
        for x in range(x0, x1):
            if ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1:
                p[x, y] = 255
    return m


def poly(points, size=SIZE):
    m = Image.new("L", (size, size))
    ImageDraw.Draw(m).polygon([(round(x), round(y)) for x, y in points], fill=255)
    return m


def union(*masks):
    out = masks[0]
    for m in masks[1:]:
        out = ImageChops.lighter(out, m)
    return out


def shade(img, mask, ramp, cx, cy, rx, ry, outline=True, ink=INK):
    """왼쪽 위에서 빛을 받는 덩어리를 칠하고 둘레에 1px 선을 두른다."""
    if outline:
        cross = ImageFilter.Kernel((3, 3), [0, 1, 0, 1, 1, 1, 0, 1, 0], 1)
        # Kernel은 가장자리 1px을 처리하지 않는다. 그림은 항상 그보다 안쪽에 둔다.
        img.paste(tuple(ink) + (255,), (0, 0), mask.filter(cross).point(lambda v: 255 if v else 0))
    p, m = img.load(), mask.load()
    w, h = img.size
    n = len(ramp)
    for y in range(h):
        for x in range(w):
            if m[x, y]:
                nx, ny = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
                light = 0.60 - 0.34 * nx - 0.46 * ny
                idx = max(0, min(n - 1, int(light * n)))
                p[x, y] = tuple(ramp[idx]) + (255,)


def dots(img, points, color):
    p = img.load()
    w, h = img.size
    for x, y in points:
        x, y = round(x), round(y)
        if 0 <= x < w and 0 <= y < h:
            p[x, y] = tuple(color) + (255,)


def line(img, points, color, width):
    ImageDraw.Draw(img).line([(round(x), round(y)) for x, y in points], fill=tuple(color) + (255,), width=width, joint="curve")


def stroke(img, points, color, width, ink=INK):
    """테두리가 있는 굵은 선. 꼬리·깃털·뿔에 쓴다."""
    line(img, points, ink, width + 2)
    line(img, points, color, width)


def bezier(a, b, c, n=14):
    out = []
    for i in range(n + 1):
        t = i / n
        out.append(((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * b[0] + t * t * c[0],
                    (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * b[1] + t * t * c[1]))
    return out


def bbox(img, min_alpha=128):
    a = img.getchannel("A").point(lambda v: 255 if v >= min_alpha else 0)
    box = a.getbbox()
    return box or (0, 0, img.width, img.height)


# ---------------------------------------------------------------------------
# 표정 아이콘

ICONS = {
    "heart": ["11011", "11111", "11111", "01110", "00100"],
    "question": ["01110", "10001", "00010", "00100", "00000", "00100"],
    "bang": ["11", "11", "11", "11", "00", "11"],
    "z": ["1111", "0010", "0100", "1111"],
    "note": ["00110", "00101", "00100", "11100", "11100"],
    "sweat": ["010", "010", "111", "111", "010"],
    "star": ["00100", "01110", "11111", "01110", "00100"],
    "spark": ["010", "111", "010"],
    "bow": ["11011", "11111", "01010"],
    "gem": ["010", "111", "010"],
    "bell": ["010", "111", "111", "010"],
    "cross": ["101", "010", "101"],
}


def icon(img, name, x, y, color, ink=INK):
    cells = [(x + i, y + j) for j, row in enumerate(ICONS[name]) for i, c in enumerate(row) if c == "1"]
    edge = {(a + i, b + j) for a, b in cells for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))}
    dots(img, edge - set(cells), ink)
    dots(img, cells, color)


# ---------------------------------------------------------------------------
# 머리카락 앞머리 모양 (hx, hy 기준)

def bang_mask(style, hx, hy):
    if style == "spiky":
        return poly([(hx - 11, hy - 6), (hx + 11, hy - 8), (hx + 13, hy - 3), (hx + 11, hy - 4),
                     (hx + 8, hy + 1), (hx + 5, hy - 4), (hx + 2, hy + 1), (hx - 1, hy - 4),
                     (hx - 4, hy + 2), (hx - 7, hy - 3), (hx - 10, hy + 1), (hx - 12, hy - 2)])
    if style == "blunt":
        return poly([(hx - 11, hy - 7), (hx + 12, hy - 7), (hx + 12, hy - 1), (hx + 9, hy - 1),
                     (hx + 9, hy - 4), (hx + 4, hy - 4), (hx + 4, hy - 1), (hx - 1, hy - 1),
                     (hx - 1, hy - 4), (hx - 6, hy - 4), (hx - 6, hy - 1), (hx - 11, hy - 1)])
    if style == "swept":
        return poly([(hx - 11, hy - 6), (hx + 11, hy - 8), (hx + 13, hy - 2), (hx + 11, hy + 1),
                     (hx + 8, hy - 3), (hx + 5, hy - 4), (hx + 2, hy - 2), (hx - 1, hy + 1),
                     (hx - 4, hy - 2), (hx - 7, hy - 1), (hx - 10, hy - 2), (hx - 12, hy - 3)])
    if style == "parted":
        return union(
            poly([(hx - 11, hy - 6), (hx + 0, hy - 8), (hx - 1, hy - 4), (hx - 4, hy - 1),
                  (hx - 7, hy + 2), (hx - 10, hy - 1), (hx - 12, hy - 2)]),
            poly([(hx + 1, hy - 8), (hx + 12, hy - 7), (hx + 13, hy - 2), (hx + 10, hy + 1),
                  (hx + 8, hy - 2), (hx + 5, hy - 4), (hx + 2, hy - 3)]),
        )
    if style == "messy":
        return poly([(hx - 11, hy - 6), (hx + 11, hy - 8), (hx + 14, hy - 2), (hx + 11, hy - 3),
                     (hx + 9, hy + 2), (hx + 6, hy - 3), (hx + 4, hy + 1), (hx + 1, hy - 4),
                     (hx - 2, hy + 1), (hx - 4, hy - 3), (hx - 7, hy + 2), (hx - 9, hy - 2),
                     (hx - 12, hy + 0)])
    if style == "bob":
        return poly([(hx - 12, hy - 6), (hx + 12, hy - 7), (hx + 13, hy + 1), (hx + 10, hy + 0),
                     (hx + 8, hy - 3), (hx + 4, hy - 1), (hx + 2, hy - 3), (hx - 1, hy + 1),
                     (hx - 4, hy - 2), (hx - 7, hy + 1), (hx - 10, hy - 1), (hx - 12, hy + 2)])
    # 기본값: swept
    return poly([(hx - 11, hy - 6), (hx + 11, hy - 8), (hx + 13, hy - 2), (hx + 11, hy + 1),
                 (hx + 8, hy - 3), (hx + 5, hy - 4), (hx + 2, hy - 2), (hx - 1, hy + 1),
                 (hx - 4, hy - 2), (hx - 7, hy - 1), (hx - 10, hy - 2), (hx - 12, hy - 3)])


def side_lock_masks(style, hx, hy):
    long = style in ("hime", "long")
    drop_l = 13 if long else 9
    drop_r = 11 if long else 7
    left = poly([(hx - 16, hy - 4), (hx - 10, hy - 5), (hx - 9, hy + 3), (hx - 10, hy + drop_l),
                 (hx - 13, hy + drop_l + 2), (hx - 15, hy + 6), (hx - 17, hy + 1)])
    right = poly([(hx + 12, hy - 5), (hx + 16, hy - 4), (hx + 16, hy + 4), (hx + 15, hy + drop_r),
                  (hx + 13, hy + drop_r - 1), (hx + 12, hy + 4), (hx + 11, hy + 0)])
    return left, right


# ---------------------------------------------------------------------------
# 눈, 입

def draw_eye(img, x, y, mode, main, dark, ink):
    if mode == "open":
        ink_cells = [(x + i, y) for i in range(4)] + [(x + i, y + 3) for i in range(4)] + [(x, y + 1), (x, y + 2)]
        dots(img, ink_cells, ink)
        dots(img, [(x + 1, y + 1)], WHITE)
        dots(img, [(x + 2, y + 1), (x + 1, y + 2), (x + 2, y + 2)], main)
        dots(img, [(x + 3, y + 1), (x + 3, y + 2)], dark)
    elif mode == "wide":
        ink_cells = [(x + i, y) for i in range(4)] + [(x + i, y + 4) for i in range(4)] + [(x, y + 1), (x, y + 2), (x, y + 3)]
        dots(img, ink_cells, ink)
        dots(img, [(x + 1, y + 1), (x + 1, y + 2)], WHITE)
        dots(img, [(x + 2, y + 1), (x + 1, y + 3), (x + 2, y + 2), (x + 2, y + 3)], main)
        dots(img, [(x + 3, y + 1), (x + 3, y + 2), (x + 3, y + 3)], dark)
    elif mode == "happy":
        dots(img, [(x - 1, y + 3), (x, y + 2), (x + 1, y + 1), (x + 2, y + 1), (x + 3, y + 2), (x + 4, y + 3)], ink)
    elif mode == "closed":
        dots(img, [(x - 1, y + 1), (x, y + 2), (x + 1, y + 2), (x + 2, y + 2), (x + 3, y + 2), (x + 4, y + 1)], ink)
    elif mode == "flat":
        dots(img, [(x + i, y + 2) for i in range(-1, 5)], ink)
        dots(img, [(x + 1, y + 3), (x + 2, y + 3)], dark)
    elif mode == "half":
        dots(img, [(x + 1, y + 1), (x + 2, y + 1)], WHITE)
        dots(img, [(x + i, y + 2) for i in range(-1, 5)], ink)
        dots(img, [(x + 1, y + 3), (x + 2, y + 3)], main)
        dots(img, [(x + 3, y + 3)], dark)


def draw_mouth(img, mx, my, mouth, ink):
    if mouth == "smile":
        dots(img, [(mx - 1, my), (mx, my + 1), (mx + 1, my)], ink)
    elif mouth == "open":
        dots(img, [(mx + i, my + j) for i in range(-1, 2) for j in range(3)], ink)
        dots(img, [(mx, my + 2), (mx + 1, my + 2)], BLUSH)
    elif mouth == "small":
        dots(img, [(mx, my), (mx + 1, my), (mx, my + 1), (mx + 1, my + 1)], ink)
    elif mouth == "flat":
        dots(img, [(mx - 1, my + 1), (mx, my + 1), (mx + 1, my + 1)], ink)
    elif mouth == "grin":
        dots(img, [(mx - 2, my), (mx - 1, my + 1), (mx, my + 1), (mx + 1, my + 1), (mx + 2, my)], ink)
        dots(img, [(mx, my + 1), (mx + 1, my + 1)], WHITE)
    elif mouth == "none":
        pass
