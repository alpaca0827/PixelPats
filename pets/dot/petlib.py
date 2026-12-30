"""설정 하나로 펫 한 마리의 모든 동작 프레임을 그린다."""
import math

from PIL import Image

from accessories import BACK_ACC, FRONT_ACC, draw_back_hair
from base import (BLUSH, CX, GROUND, INK, SIZE, WHITE, bang_mask, dots, draw_eye, draw_mouth,
                  icon, oval, poly, shade, side_lock_masks, union)
from outfits import draw_legs, draw_outfit, draw_raised_arms


class State:
    def __init__(self, cfg, img, hx, hy, fx, fy, by, phase, lean, squash, dy):
        self.cfg, self.img = cfg, img
        self.hx, self.hy, self.fx, self.fy, self.by = hx, hy, fx, fy, by
        self.phase, self.lean, self.squash, self.dy = phase, lean, squash, dy
        self.ink = cfg.get("ink", INK)

    def r(self, key):
        return self.cfg["ramps"][key]


def draw_head(s, eyes, mouth, look, blush):
    img, cfg, ink = s.img, s.cfg, s.ink
    hx, hy, fx, fy = s.hx, s.hy, s.fx, s.fy
    hair, skin = s.r("hair"), s.r("skin")

    # 머리카락 전체 덩어리
    cap = oval(hx - 1, hy - 1, 15.0, 13.2)
    if cfg.get("ahoge"):
        cap = union(cap, poly([(hx + 0, hy - 13), (hx + 4, hy - 19), (hx + 7, hy - 16), (hx + 3, hy - 13)]))
    shade(img, cap, hair, hx - 2, hy - 2, 16, 15, ink=ink)

    # 얼굴
    face = oval(fx, fy, 10.6, 8.6)
    shade(img, face, skin, fx, fy + 2.5, 14, 13, ink=ink)

    # 앞머리
    bang = bang_mask(cfg.get("bangs", "swept"), hx, hy)
    shade(img, bang, hair, hx - 1, hy - 6, 16, 10, ink=ink)

    # 옆머리
    left, right = side_lock_masks(cfg.get("side_style", "short"), hx, hy)
    shade(img, left, hair, hx - 12, hy - 2, 8, 10, ink=ink)
    shade(img, right, hair, hx + 12, hy - 2, 8, 10, ink=ink)

    # 가슴까지 내려오는 긴 앞머리 가닥
    if cfg.get("front_locks") == "long":
        sw = round(2.0 * math.sin(s.phase))
        ll = poly([(hx - 15, hy + 3), (hx - 10, hy + 2), (hx - 9, hy + 9), (hx - 10 + sw, s.by - 3),
                   (hx - 13 + sw, s.by - 1), (hx - 15 + sw, s.by - 5), (hx - 16, hy + 8)])
        rl = poly([(hx + 11, hy + 3), (hx + 15, hy + 3), (hx + 16, hy + 9), (hx + 16 + sw, s.by - 4),
                   (hx + 13 + sw, s.by - 2), (hx + 12, hy + 9)])
        shade(img, ll, hair, hx - 12, hy + 8, 8, 18, ink=ink)
        shade(img, rl, hair, hx + 13, hy + 8, 8, 18, ink=ink)

    # 볼터치
    bl = cfg.get("blush", BLUSH)
    lx, rx, cy = round(fx) - 8, round(fx) + 5, round(fy) + 3
    rows = 2 if blush else 1
    dots(img, [(lx + i, cy + j) for i in range(3) for j in range(rows)], bl)
    dots(img, [(rx + i, cy + j) for i in range(3) for j in range(rows)], bl)

    # 눈
    ey = round(fy) - 2
    ex_l, ex_r = round(fx) - 6 + look, round(fx) + 2 + look
    main, dark = cfg["eye"]
    for ex in (ex_l, ex_r):
        draw_eye(img, ex, ey, eyes, main, dark, ink)

    # 입
    mx, my = round(fx + 1.5 + look), round(fy + 4.2)
    draw_mouth(img, mx, my, mouth, ink)


def draw_pet(cfg, dy=0, squash=0, lean=0, eyes="open", mouth="smile", feet=((0, 0), (0, 0)),
             arms=(0, 0), phase=0.0, look=0, blush=False, mark=None):
    if cfg.get("kind") == "pompom":
        return draw_pompom(cfg, dy=dy, squash=squash, lean=lean, eyes=eyes, mouth=mouth, feet=feet,
                           arms=arms, phase=phase, look=look, blush=blush, mark=mark)
    img = Image.new("RGBA", (SIZE, SIZE))
    by = GROUND - 12 + dy + squash
    hx = CX + 1.5 + lean
    hy = GROUND - 33 + dy + squash * 2
    fx, fy = hx + 3.5, hy + 3.5
    s = State(cfg, img, hx, hy, fx, fy, by, phase, lean, squash, dy)
    ink = s.ink

    back = list(cfg.get("back", []))
    if "wings" in back:
        BACK_ACC["wings"](s)
        back.remove("wings")
    draw_back_hair(s)
    for name in back:
        BACK_ACC[name](s)

    draw_legs(s, feet)
    draw_outfit(s, arms)
    draw_head(s, eyes, mouth, look, blush)
    for name in cfg.get("front", []):
        FRONT_ACC[name](s)
    draw_raised_arms(s, arms)

    if mark:
        name, x, y, color = mark
        icon(img, name, round(x), round(y), color, ink)
    return img


# ---------------------------------------------------------------------------
# 폼폼처럼 동그란 몸

def big_eye(img, x, y, mode, main, dark, ink):
    if mode in ("open", "wide"):
        dots(img, [(x + i, y) for i in range(5)] + [(x + i, y + 5) for i in range(5)] +
             [(x, y + j) for j in range(1, 5)] + [(x + 4, y + j) for j in range(1, 5)], ink)
        dots(img, [(x + 1, y + 1), (x + 2, y + 1), (x + 1, y + 2)], WHITE)
        dots(img, [(x + 3, y + 1), (x + 2, y + 2), (x + 1, y + 3), (x + 2, y + 3), (x + 3, y + 3)], main)
        dots(img, [(x + 3, y + 2), (x + 1, y + 4), (x + 2, y + 4), (x + 3, y + 4)], dark)
        if mode == "wide":
            dots(img, [(x + 1, y - 2), (x + 2, y - 2), (x + 3, y - 2)], ink)
    elif mode == "happy":
        dots(img, [(x - 1, y + 4), (x, y + 3), (x + 1, y + 2), (x + 2, y + 2), (x + 3, y + 2),
                   (x + 4, y + 3), (x + 5, y + 4)], ink)
    elif mode == "closed":
        dots(img, [(x - 1, y + 2), (x, y + 3), (x + 1, y + 4), (x + 2, y + 4), (x + 3, y + 4),
                   (x + 4, y + 3), (x + 5, y + 2)], ink)
    elif mode == "flat":
        dots(img, [(x + i, y + 3) for i in range(-1, 6)], ink)
        dots(img, [(x + 1, y + 4), (x + 2, y + 4), (x + 3, y + 4)], dark)
    elif mode == "half":
        dots(img, [(x + i, y + 3) for i in range(5)], ink)
        dots(img, [(x + 1, y + 4), (x + 2, y + 4), (x + 3, y + 4)], main)
        dots(img, [(x + 2, y + 4)], dark)


def draw_pompom(cfg, dy=0, squash=0, lean=0, eyes="open", mouth="smile", feet=((0, 0), (0, 0)),
                arms=(0, 0), phase=0.0, look=0, blush=False, mark=None):
    img = Image.new("RGBA", (SIZE, SIZE))
    ink = cfg.get("ink", INK)
    r = cfg["ramps"]
    fur, hat, darkhat, trim, jacket, collar, shoe = r["fur"], r["top"], r["belt"], r["trim"], r["skirt"], r["inner"], r["shoes"]
    cx = CX + lean
    by = GROUND - 16 + dy + squash
    fx, fy = cx + 1.0, by - 1.0

    # 발
    for i, ox in enumerate((-6.4, 6.4)):
        fdx, fdy = feet[i]
        x, y = cx + ox + fdx, GROUND - 3 + fdy
        shade(img, oval(x, y, 4.6, 2.9), shoe, x, y, 5, 3, ink=ink)

    # 옆구리 팔 (내린 자세)
    up_l, up_r = arms
    if up_l < 3:
        shade(img, oval(cx - 15.0, by + 3.0, 2.8, 3.8), fur, cx - 15, by + 3, 4, 4, ink=ink)
    if up_r < 3:
        shade(img, oval(cx + 15.0, by + 3.0, 2.8, 3.8), fur, cx + 15, by + 3, 4, 4, ink=ink)

    # 복슬복슬한 몸
    body = union(
        oval(cx, by, 14.6 + squash * 0.4, 12.4 - squash * 0.4),
        oval(cx - 13.8, by + 3.0, 5.0, 6.0),
        oval(cx + 13.8, by + 3.0, 5.0, 6.0),
        poly([(cx - 15, by - 6), (cx - 19, by - 10), (cx - 14, by - 4)]),
        poly([(cx + 15, by - 6), (cx + 19, by - 10), (cx + 14, by - 4)]),
        poly([(cx - 9, by + 10), (cx - 11, by + 14), (cx - 6, by + 12)]),
        poly([(cx + 9, by + 10), (cx + 11, by + 14), (cx + 6, by + 12)]),
    )
    shade(img, body, fur, cx, by - 1, 17, 14, ink=ink)

    # 빨간 제복 상의
    jacket_mask = union(oval(cx + 0.5, by + 7.0, 10.4, 5.2),
                        poly([(cx - 8, by + 2), (cx + 9, by + 2), (cx + 9.5, by + 8), (cx - 8.5, by + 8)]))
    shade(img, jacket_mask, jacket, cx, by + 4, 12, 8, ink=ink)
    # 흰 깃과 금단추
    collar_p = poly([(cx - 5.5, by + 2.0), (cx + 0.5, by + 8.5), (cx + 6.5, by + 2.0),
                     (cx + 3.5, by + 1.5), (cx + 0.5, by + 5.0), (cx - 2.5, by + 1.5)])
    shade(img, collar_p, collar, cx, by + 3, 7, 6, ink=ink)
    dots(img, [(round(cx - 4), round(by + 9.5)), (round(cx + 5), round(by + 9.5))], trim[2])
    icon(img, "bell", round(cx - 1), round(by + 6.2), trim[2], ink)
    dots(img, [(round(cx), round(by + 7.2))], collar[3])

    # 얼굴
    x_l, x_r, ey = round(fx) - 8 + look, round(fx) + 3 + look, round(fy) - 3
    main, dark = cfg["eye"]
    big_eye(img, x_l, ey, eyes, main, dark, ink)
    big_eye(img, x_r, ey, eyes, main, dark, ink)
    bl = cfg.get("blush", BLUSH)
    for bx in (round(fx) - 12, round(fx) + 9):
        for i in range(3):
            for j in range(2 if blush else 1):
                dots(img, [(bx + i, round(fy) + 3 + j)], bl)
    mx, my = round(fx + look), round(fy + 4)
    if mouth == "open":
        dots(img, [(mx + i, my + j) for i in range(-1, 3) for j in range(3)], ink)
        dots(img, [(mx, my + 2), (mx + 1, my + 2)], BLUSH)
    elif mouth == "grin":
        dots(img, [(mx - 2, my), (mx - 1, my + 1), (mx, my + 1), (mx + 1, my + 1), (mx + 2, my)], ink)
        dots(img, [(mx, my + 1), (mx + 1, my + 1)], WHITE)
    else:
        draw_mouth(img, mx, my, mouth, ink)

    # 빨간 삐뚤빼뚤 모자
    hb = by - 10.6
    shade(img, oval(cx + 1.0, hb - 0.3, 17.6, 4.3), darkhat, cx, hb, 20, 7, ink=ink)
    crown = union(oval(cx + 0.5, hb - 9.6, 12.4, 9.4),
                  poly([(cx - 12, hb - 9), (cx + 13, hb - 9), (cx + 13, hb - 1.2), (cx - 12, hb - 1.2)]))
    shade(img, crown, hat, cx, hb - 8, 15, 12, ink=ink)
    # 흰 테두리와 금띠
    dots(img, [(round(cx + 0.5 + (i - 5) * 2.0), round(hb - 2.0 + 0.12 * (i - 5) ** 2)) for i in range(-5, 6)], collar[2])
    dots(img, [(round(cx + 0.5 + (i - 5) * 2.0), round(hb - 5.8 + 0.10 * (i - 5) ** 2)) for i in range(-4, 5)], trim[2])
    dots(img, [(round(cx + 0.5 + (i - 5) * 2.0), round(hb - 4.9 + 0.10 * (i - 5) ** 2)) for i in range(-4, 5)], trim[1])
    # 금 휘장
    badge = oval(cx + 0.5, hb - 8.8, 4.4, 4.4)
    shade(img, badge, trim, cx, hb - 9, 5, 5, ink=ink)
    dots(img, [(round(cx - 1), round(hb - 10)), (round(cx), round(hb - 10)), (round(cx), round(hb - 9)),
               (round(cx - 1), round(hb - 9))], collar[3])
    dots(img, [(round(cx), round(hb - 8))], trim[1])

    # 번쩍 든 팔
    for side, up in zip((-1, 1), arms):
        if up >= 3:
            ax, ay = cx + side * 16.0, by - 5.0 - up
            shade(img, oval(ax, ay, 2.9, 3.6), fur, ax, ay, 4, 4, ink=ink)

    if mark:
        name, x, y, color = mark
        icon(img, name, round(x), round(y), color, ink)
    return img
