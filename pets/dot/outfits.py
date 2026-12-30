"""몸, 옷, 팔다리를 그린다."""
import math

from base import CX, GROUND, CX as _CX, dots, icon, oval, poly, shade, union


def draw_legs(s, feet):
    cfg, img, ink, by = s.cfg, s.img, s.ink, s.by
    leg_ramp = s.r(cfg.get("legs", "skin"))
    shoe = s.r("shoes")
    for i, ox in enumerate((-5.0, 5.0)):
        fx, fy = feet[i]
        x = CX + ox + fx
        cy = by + 5.6 + fy * 0.35
        shade(img, oval(x, cy, 2.7, 4.4), leg_ramp, x, cy, 3, 4, ink=ink)
        sx = x + (0.8 if i == 1 else 0.0)
        sy = GROUND - 3.0 + fy
        shade(img, oval(sx, sy, 4.2, 2.7), shoe, sx, sy, 4, 3, ink=ink)


def draw_outfit(s, arms):
    cfg, img, ink, by = s.cfg, s.img, s.ink, s.by
    style = cfg["outfit"]
    top = s.r("top")
    sleeves = s.r(cfg.get("sleeves", "top"))
    skin = s.r("skin")
    sw = round(2 * math.sin(s.phase))

    # 뒤쪽(왼쪽) 팔
    up_l, up_r = arms
    if up_l < 3:
        ax, ay = CX - 8.4, by - 2.0 - up_l
        shade(img, oval(ax, ay, 2.5, 3.7), sleeves, ax, ay, 3, 4, ink=ink)

    # 긴 옷자락(코트)
    tails = cfg.get("coat_tails")
    if tails:
        tail_ramp = s.r(cfg.get("tails", "top"))
        if tails == "long":
            panels = [
                [(CX - 6, by - 2), (CX - 11, by + 2), (CX - 14 + sw, by + 9), (CX - 12 + sw, by + 11),
                 (CX - 7, by + 10), (CX - 3, by + 5)],
                [(CX + 5, by - 2), (CX + 10, by + 2), (CX + 14 + sw, by + 9), (CX + 12 + sw, by + 11),
                 (CX + 7, by + 10), (CX + 3, by + 5)],
            ]
        else:
            panels = [
                [(CX - 6, by - 2), (CX - 11, by + 2), (CX - 13 + sw, by + 7), (CX - 11 + sw, by + 9),
                 (CX - 6, by + 8), (CX - 3, by + 5)],
                [(CX + 5, by - 2), (CX + 10, by + 2), (CX + 13 + sw, by + 7), (CX + 11 + sw, by + 9),
                 (CX + 6, by + 8), (CX + 3, by + 5)],
            ]
        for pts in panels:
            shade(img, poly(pts), tail_ramp, CX, by, 15, 12, ink=ink)

    # 치마 / 로브 아래쪽
    if style == "dress":
        sk = s.r("skirt")
        hem_y = by + 6.6
        flare = 4.5 + s.squash * 0.3
        skirt = union(
            poly([(CX - 5.5, by - 2), (CX + 6.5, by - 2), (CX + 6.5 + flare, hem_y),
                  (CX + 5.5 + flare, hem_y + 1.5), (CX - 5.5 - flare, hem_y + 1.5), (CX - 6.5 - flare, hem_y)]),
            oval(CX + 0.5, hem_y, 6.2 + flare, 2.3),
        )
        shade(img, skirt, sk, CX, by + 1, 14, 11, ink=ink)
        if cfg.get("hem_trim"):
            hem = s.r("hem_trim")
            pts = [(round(CX + 0.5 + (i - 4) * 2.3), round(hem_y + 1.4 - 0.25 * abs(i - 4))) for i in range(-5, 6)]
            dots(img, pts, hem[2])
            dots(img, [(round(CX + 0.5 + (i - 4) * 2.3), round(hem_y + 0.6 - 0.25 * abs(i - 4))) for i in ()], hem[3])
        if cfg.get("skirt_over"):
            over = s.r("skirt_over")
            panels = [
                poly([(CX - 5, by - 1), (CX + 0, by - 1), (CX - 2, by + 5), (CX - 9, by + 5)]),
                poly([(CX + 2, by - 1), (CX + 6, by - 1), (CX + 11, by + 5), (CX + 4, by + 5)]),
            ]
            for m in panels:
                shade(img, m, over, CX, by + 1, 13, 10, ink=ink)
    elif style == "robe":
        sk = s.r("skirt")
        hem_y = by + 7.0
        skirt = union(
            poly([(CX - 6, by - 2), (CX + 6, by - 2), (CX + 9.5, hem_y), (CX + 7, hem_y + 1.6),
                  (CX - 7.5, hem_y + 1.6), (CX - 9.5, hem_y)]),
            oval(CX, hem_y, 8.2, 2.1),
        )
        shade(img, skirt, sk, CX, by + 1, 13, 11, ink=ink)
        inner = s.r("inner")
        panel = poly([(CX - 1, by), (CX + 5, by), (CX + 7.5, hem_y + 0.8), (CX - 1.5, hem_y + 0.8)])
        shade(img, panel, inner, CX + 3, by + 2, 8, 10, outline=False, ink=ink)
        trim = s.r("trim")
        dots(img, [(round(CX - 1.5 + i * 0.7), round(hem_y + 1.2 - i * 0.12)) for i in range(13)], trim[2])
        dots(img, [(round(CX + 5 + i * 0.25), round(hem_y + 1 - i * 0.8)) for i in range(11)], trim[2])
    elif style == "tunic":
        sk = s.r("skirt")
        hem_y = by + 6.2
        skirt = union(
            poly([(CX - 6, by - 1), (CX + 6, by - 1), (CX + 9, hem_y), (CX - 9.5, hem_y)]),
            oval(CX - 0.2, hem_y, 9.4, 1.9),
        )
        shade(img, skirt, sk, CX, by + 1, 13, 10, ink=ink)
        if cfg.get("hem_trim"):
            hem = s.r("hem_trim")
            dots(img, [(round(CX + (i - 4) * 2.2), round(hem_y + 1.0)) for i in range(-4, 5)], hem[2])

    # 상체
    if style == "coat":
        torso = oval(CX, by, 9.0 + s.squash * 0.4, 8.2 - s.squash * 0.3)
    elif style == "tunic":
        torso = oval(CX, by - 1.2, 8.8 + s.squash * 0.4, 7.6 - s.squash * 0.3)
    else:
        torso = oval(CX, by - 3.3, 8.2 + s.squash * 0.3, 6.3 - s.squash * 0.3)
    shade(img, torso, top, CX, by - 1, 11, 9, ink=ink)

    # 옷깃과 속옷
    if style in ("coat", "tunic"):
        if cfg.get("inner"):
            inner = s.r("inner")
            shirt = poly([(CX - 0.5, by - 8.0), (CX + 5.2, by - 8.0), (CX + 4.2, by - 1.5),
                          (CX + 1.8, by + 2.5), (CX - 0.2, by - 1.5)])
            shade(img, shirt, inner, CX + 2.5, by - 3, 6, 8, outline=False, ink=ink)
            lap = s.r("lapel") if cfg.get("lapel") else top
            shade(img, poly([(CX - 2.6, by - 7.6), (CX - 0.4, by - 7.6), (CX + 1.8, by + 1.2), (CX - 1.2, by - 1.2)]),
                  lap, CX, by - 4, 8, 9, ink=ink)
            shade(img, poly([(CX + 5.0, by - 7.6), (CX + 7.4, by - 7.6), (CX + 5.2, by + 0.6), (CX + 3.6, by + 1.6)]),
                  lap, CX, by - 4, 8, 9, ink=ink)
        if cfg.get("belt"):
            belt = s.r("belt")
            dots(img, [(round(CX + i), round(by + 2.6 - 0.1 * abs(i))) for i in range(-6, 8)], belt[2])
            dots(img, [(round(CX + 1), round(by + 2.6)), (round(CX + 2), round(by + 2.6))], belt[3])
        if cfg.get("trim") and style == "tunic":
            trim = s.r("trim")
            dots(img, [(round(CX + 3.2), round(by - 3)), (round(CX + 3.4), round(by + 0.2))], trim[2])
    elif style == "robe":
        inner = s.r("inner")
        trim = s.r("trim")
        # 엇갈린 깃
        dots(img, [(round(CX - 2 + i * 0.55), round(by - 7.4 + i * 0.55)) for i in range(11)], trim[2])
        dots(img, [(round(CX + 5.5 - i * 0.55), round(by - 7.4 + i * 0.5)) for i in range(9)], inner[3])
        if cfg.get("belt"):
            belt = s.r("belt")
            band = poly([(CX - 7.5, by + 1.2), (CX + 7.8, by + 1.2), (CX + 7.4, by + 3.8), (CX - 7.2, by + 3.8)])
            shade(img, band, belt, CX, by + 2, 10, 6, ink=ink)
            dots(img, [(round(CX + 2), round(by + 2.5)), (round(CX + 3), round(by + 2.5))], belt[3])
    elif style == "dress":
        if cfg.get("belt"):
            belt = s.r("belt")
            dots(img, [(round(CX + i), round(by + 2.2 - 0.25 * abs(i + 0.5) ** 0.5)) for i in range(-6, 8)], belt[2])

    # 가슴 장식
    chest = cfg.get("chest")
    if chest:
        kind, rk = chest
        cr = s.r(rk)
        if kind == "bow":
            icon(img, "bow", round(CX - 1.5), round(by - 6.4), cr[2], ink)
            dots(img, [(round(CX + 0.5), round(by - 5.4))], cr[3])
        elif kind == "gem":
            icon(img, "gem", round(CX - 0.5), round(by - 6.2), cr[2], ink)
            dots(img, [(round(CX), round(by - 5.2))], cr[3])
        elif kind == "bell":
            icon(img, "bell", round(CX - 0.5), round(by - 5.0), cr[2], ink)
            dots(img, [(round(CX), round(by - 4.0))], cr[3])

    # 앞쪽(오른쪽) 팔
    if up_r < 3:
        ax, ay = CX + 8.4, by - 2.0 - up_r
        shade(img, oval(ax, ay, 2.5, 3.7), sleeves, ax, ay, 3, 4, ink=ink)


def draw_raised_arms(s, arms):
    cfg, img, ink, by = s.cfg, s.img, s.ink, s.by
    sleeves = s.r(cfg.get("sleeves", "top"))
    skin = s.r("skin")
    for side, up in zip((-1, 1), arms):
        if up >= 3:
            ax = CX + side * 13.5
            ay = by - 4.5 - up
            shade(img, oval(ax, ay, 2.4, 3.3), sleeves, ax, ay, 3, 4, ink=ink)
            dots(img, [(ax - 1 + (side > 0), ay - 3), (ax + (side > 0), ay - 3)], skin[1])
