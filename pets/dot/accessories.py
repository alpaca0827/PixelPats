"""머리 뒤·앞에 붙는 장식과 꼬리, 날개, 모자."""
import math

from base import CX, GROUND, bezier, bbox, dots, icon, line, oval, poly, shade, stroke, union, WHITE


# ---------------------------------------------------------------------------
# 뒤쪽 머리카락

def draw_back_hair(s):
    img, cfg, ink, hx, hy, by = s.img, s.cfg, s.ink, s.hx, s.hy, s.by
    style = cfg.get("hair_style", "short")
    hair = s.r("hair")
    sw = round(2.2 * math.sin(s.phase))
    if style == "long":
        back = union(
            oval(hx - 2, hy + 6, 16, 18),
            poly([(hx - 15, hy + 4), (hx - 12 + sw, by + 4), (hx - 6 + sw, by + 9),
                  (hx + 1, by + 7), (hx + 5, hy + 12)]),
            poly([(hx + 7, hy + 4), (hx + 14, hy + 8), (hx + 13 + sw, by + 4),
                  (hx + 7 + sw, by + 7), (hx + 3, hy + 10)]),
        )
        shade(img, back, hair[:3], hx - 2, hy + 8, 18, 24, ink=ink)
    elif style == "medium":
        back = union(
            oval(hx - 2, hy + 7, 15.6, 14.5),
            poly([(hx - 15, hy + 8), (hx - 14 + sw, by + 1), (hx - 7 + sw, by + 4), (hx + 2, hy + 12)]),
            poly([(hx + 8, hy + 8), (hx + 14, hy + 10), (hx + 12 + sw, by), (hx + 5, hy + 13)]),
        )
        shade(img, back, hair[:3], hx - 2, hy + 9, 18, 20, ink=ink)
    elif style == "bob":
        back = oval(hx - 2, hy + 4, 15.6, 12.8)
        shade(img, back, hair[:3], hx - 2, hy + 4, 17, 15, ink=ink)
    elif style == "ponytail":
        sw2 = 2.4 * math.sin(s.phase)
        path = bezier((hx - 5, hy - 10), (hx - 20, hy - 20), (hx - 23 + sw2, hy + 5), 12)
        stroke(img, path, hair[1], 7, ink)
        inner = bezier((hx - 6, hy - 10), (hx - 19, hy - 17), (hx - 22 + sw2, hy + 2), 10)
        line(img, inner, hair[2], 3)
        line(img, [(x - 1, y - 1) for x, y in inner[:6]], hair[3], 1)
        # 끝머리 갈래
        tipx, tipy = path[-1]
        shade(img, poly([(tipx - 2, tipy - 2), (tipx + 3 + sw2, tipy + 3), (tipx + 1 + sw2, tipy + 7),
                         (tipx - 3, tipy + 4)]), hair[:3], tipx, tipy + 2, 6, 7, ink=ink)


# ---------------------------------------------------------------------------
# 뒤쪽 장식

def wings(s):
    img, ink, by, phase = s.img, s.ink, s.by, s.phase
    wing = s.r("wing")
    tip = s.r("wing_tip")
    flap = round(1.6 * math.sin(phase * 2))
    left = poly([(CX - 4, by - 5), (CX - 12, by - 10 + flap), (CX - 20, by - 14 + flap),
                 (CX - 18, by - 7 + flap), (CX - 22, by - 4 + flap), (CX - 15, by - 2),
                 (CX - 12, by + 2)])
    right = poly([(CX + 4, by - 5), (CX + 11, by - 10 + flap), (CX + 17, by - 13 + flap),
                  (CX + 15, by - 6 + flap), (CX + 18, by - 3 + flap), (CX + 12, by - 1),
                  (CX + 8, by + 1)])
    for m in (left, right):
        shade(img, m, wing, CX, by - 3, 20, 14, ink=ink)
    dots(img, [(CX - 18, by - 11 + flap), (CX - 16, by - 8 + flap), (CX - 20, by - 6 + flap)], tip[2])
    dots(img, [(CX + 15, by - 10 + flap), (CX + 13, by - 7 + flap)], tip[2])


def dragontail(s):
    img, ink, by, phase = s.img, s.ink, s.by, s.phase
    tail = s.r("tail")
    sw = math.sin(phase)
    tip = (CX - 24 + 2 * sw, by - 5 + 2 * math.cos(phase))
    path = bezier((CX - 4, by + 5), (CX - 18, by + 10), tip, 14)
    stroke(img, path, tail[1], 4, ink)
    line(img, [(x, y - 1) for x, y in path[3:11]], tail[2], 2)
    line(img, [(x, y - 1) for x, y in path[5:10]], tail[3], 1)
    # 꼬리 지느러미
    fx, fy = tip
    fin = poly([(fx + 3, fy - 1), (fx - 2, fy - 6), (fx - 6, fy - 4), (fx - 6, fy + 2), (fx - 1, fy + 4)])
    shade(img, fin, tail, fx - 1, fy - 1, 7, 7, ink=ink)
    dots(img, [(fx - 2, fy - 1), (fx - 3, fy)], tail[3])
    # 작은 물방울
    dots(img, [(fx - 7, fy - 8 + round(math.sin(phase * 2)))], tail[3])
    dots(img, [(fx - 4, fy - 10 + round(math.cos(phase * 2)))], tail[3])


def ribbon(s):
    img, ink, by, phase = s.img, s.ink, s.by, s.phase
    r1 = s.r("ribbon")
    r2 = s.r("ribbon2") if s.cfg["ramps"].get("ribbon2") else r1
    sw = math.sin(phase)
    p1 = bezier((CX - 6, by - 2), (CX - 18, by - 12 + 2 * sw), (CX - 24 + 2 * sw, by + 2 + 2 * sw), 10)
    p2 = bezier((CX - 5, by + 1), (CX - 15, by - 2 + 2 * sw), (CX - 21 + 2 * sw, by + 12), 10)
    stroke(img, p1, r1[1], 3, ink)
    line(img, p1[2:], r1[2], 1)
    stroke(img, p2, r2[1], 3, ink)
    line(img, p2[2:], r2[2], 1)
    dots(img, [p1[-1], (p1[-1][0] - 1, p1[-1][1] + 1)], r1[3])
    dots(img, [p2[-1], (p2[-1][0] - 1, p2[-1][1] + 1)], r2[3])


def sword(s):
    img, ink, by = s.img, s.ink, s.by
    blade = s.r("blade")
    hilt = s.r("hilt")
    trim = s.r("trim")
    # 칼집에 든 검을 왼쪽 어깨 뒤로 비스듬히
    a = (CX + 9, by + 8)
    b = (CX - 12, by - 11)
    line(img, [a, b], ink, 5)
    line(img, [a, b], blade[1], 3)
    line(img, [(a[0] - 1, a[1]), (b[0] - 1, b[1])], blade[2], 1)
    # 날 받침과 손잡이
    line(img, [(CX - 15, by - 8), (CX - 8, by - 15)], ink, 4)
    line(img, [(CX - 15, by - 8), (CX - 8, by - 15)], trim[2], 2)
    h0 = (CX - 12, by - 11)
    h1 = (CX - 17, by - 16)
    line(img, [h0, h1], ink, 5)
    line(img, [h0, h1], hilt[2], 3)
    dots(img, [(CX - 17, by - 17)], trim[3])


# ---------------------------------------------------------------------------
# 앞쪽 장식

def hat_ashley(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    hat = s.r("hat")
    band = s.r("hat_band")
    feather = s.r("feather")
    trim = s.r("trim")
    # 깃털 (모자 뒤)
    fp = bezier((hx - 4, hy - 11), (hx - 14, hy - 17), (hx - 17, hy - 26), 10)
    stroke(img, fp, feather[1], 4, ink)
    line(img, fp[2:], feather[2], 2)
    line(img, fp[4:8], feather[3], 1)
    fp2 = bezier((hx - 2, hy - 11), (hx - 8, hy - 20), (hx - 8, hy - 27), 8)
    stroke(img, fp2, feather[2], 3, ink)
    dots(img, [fp2[-1], (fp2[-1][0] + 1, fp2[-1][1])], feather[3])
    # 챙
    brim = oval(hx + 0.8, hy - 8.2, 19.0, 4.7)
    shade(img, brim, hat, hx, hy - 9.5, 23, 12, ink=ink)
    # 머리 부분
    crown = union(oval(hx + 0.8, hy - 13.4, 10.0, 7.0),
                  poly([(hx - 9, hy - 11), (hx + 10.6, hy - 11), (hx + 9.6, hy - 8.0), (hx - 8.2, hy - 8.0)]))
    shade(img, crown, hat, hx, hy - 15, 13, 9, ink=ink)
    # 파란 띠
    dots(img, [(round(hx + 0.8 + (i - 4) * 2), round(hy - 9.6 + 0.12 * (i - 4) ** 2)) for i in range(-4, 5)], band[2])
    dots(img, [(round(hx + 0.8 + (i - 4) * 2), round(hy - 8.6 + 0.12 * (i - 4) ** 2)) for i in range(-4, 5)], band[1])
    icon(img, "gem", round(hx + 0.5), round(hy - 10.5), trim[2], ink)


def hat_shorekeeper(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    hat = s.r("hat")
    band = s.r("hat_band")
    feather = s.r("feather")
    trim = s.r("trim")
    # 큰 깃털
    fp = bezier((hx - 5, hy - 11), (hx - 16, hy - 20), (hx - 20, hy - 29), 12)
    stroke(img, fp, feather[1], 6, ink)
    line(img, fp[2:], feather[2], 3)
    line(img, fp[4:10], feather[3], 1)
    # 작은 깃털
    fp2 = bezier((hx - 2, hy - 13), (hx - 6, hy - 21), (hx - 3, hy - 28), 10)
    stroke(img, fp2, band[1], 4, ink)
    line(img, fp2[2:8], band[2], 2)
    dots(img, [fp2[-1]], trim[3])
    # 챙 아래 어두운 면
    shade(img, oval(hx + 0.8, hy - 6.8, 20.6, 5.2), feather[:3], hx, hy - 6, 22, 8, ink=ink)
    # 흰 챙
    brim = oval(hx + 0.8, hy - 8.6, 20.6, 5.0)
    shade(img, brim, hat, hx, hy - 10, 24, 12, ink=ink)
    # 머리 부분
    crown = union(oval(hx + 0.8, hy - 14.6, 11.2, 8.0),
                  poly([(hx - 10.2, hy - 12), (hx + 11.8, hy - 12), (hx + 10.6, hy - 8.6), (hx - 9.0, hy - 8.6)]))
    shade(img, crown, hat, hx, hy - 16, 14, 10, ink=ink)
    # 푸른 띠와 별
    dots(img, [(round(hx + 0.8 + (i - 4) * 2.1), round(hy - 10.2 + 0.14 * (i - 4) ** 2)) for i in range(-4, 5)], band[2])
    dots(img, [(round(hx + 0.8 + (i - 4) * 2.1), round(hy - 9.2 + 0.14 * (i - 4) ** 2)) for i in range(-4, 5)], band[1])
    icon(img, "star", round(hx - 1), round(hy - 12.6), trim[2], ink)


def bow_denia(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    bow = s.r("bow")
    gem = s.r("bow_gem")
    # 흰 리본 두 고리
    l1 = poly([(hx + 6, hy - 10), (hx + 8, hy - 17), (hx + 13, hy - 19), (hx + 15, hy - 14), (hx + 11, hy - 9)])
    l2 = poly([(hx + 8, hy - 9), (hx + 16, hy - 11), (hx + 18, hy - 8), (hx + 15, hy - 5), (hx + 10, hy - 7)])
    shade(img, l1, bow, hx + 10, hy - 14, 8, 8, ink=ink)
    shade(img, l2, bow, hx + 12, hy - 8, 8, 6, ink=ink)
    # 가운데 보석
    shade(img, oval(hx + 9.5, hy - 9.5, 2.6, 2.6), gem, hx + 9, hy - 10, 4, 4, ink=ink)
    dots(img, [(hx + 9, hy - 11)], gem[3])
    # 검은 머리띠
    dots(img, [(round(hx - 10 + i * 0.9), round(hy - 11.6 + 0.9 * abs(i - 11) * 0.35)) for i in range(0, 22, 2)], s.ink)


def bow_cinderella(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    bow = s.r("bow")
    trim = s.r("trim")
    # 왼쪽 위 빨간 리본
    l1 = poly([(hx - 8, hy - 10), (hx - 13, hy - 16), (hx - 17, hy - 13), (hx - 13, hy - 8)])
    l2 = poly([(hx - 9, hy - 9), (hx - 16, hy - 6), (hx - 16, hy - 2), (hx - 10, hy - 6)])
    shade(img, l1, bow, hx - 12, hy - 12, 7, 7, ink=ink)
    shade(img, l2, bow, hx - 12, hy - 5, 7, 6, ink=ink)
    shade(img, oval(hx - 9.5, hy - 9.0, 2.2, 2.2), trim, hx - 9, hy - 9, 3, 3, ink=ink)
    # 작은 왕관 장식
    icon(img, "spark", round(hx + 7), round(hy - 18), trim[3], ink)
    dots(img, [(hx + 10, hy - 15), (hx + 12, hy - 17)], trim[2])


def aha_horns(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    horn = s.r("horns")
    # 굽은 검은 뿔 두 개
    for path in (
        [(hx - 8, hy - 9), (hx - 13, hy - 15), (hx - 15, hy - 21)],
        [(hx + 4, hy - 11), (hx + 8, hy - 17), (hx + 8, hy - 23)],
    ):
        stroke(img, path, horn[1], 3, ink)
        line(img, path[:2], horn[2], 1)
        dots(img, [path[-1]], horn[3])
    # 옆에 단 흰 가면
    mask = oval(hx - 10.5, hy - 1.5, 4.4, 5.6)
    shade(img, mask, s.r("mask"), hx - 11, hy - 2, 6, 6, ink=ink)
    dots(img, [(hx - 12, hy - 2), (hx - 9, hy - 2)], s.r("horns")[2])
    dots(img, [(hx - 12, hy + 1), (hx - 10, hy + 2), (hx - 8, hy + 1)], ink)


def horns_il(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    horn = s.r("horns")
    left = [(hx - 6, hy - 10), (hx - 8, hy - 15), (hx - 12, hy - 18), (hx - 14, hy - 22)]
    right = [(hx + 1, hy - 11), (hx + 3, hy - 16), (hx + 7, hy - 19), (hx + 6, hy - 23)]
    for path in (left, right):
        stroke(img, path, horn[1], 3, ink)
        line(img, path[:3], horn[2], 1)
        dots(img, [path[-1]], horn[3])
        dots(img, [(path[-1][0] + 1, path[-1][1] + 1)], horn[1])
    # 작은 가지
    stroke(img, [(hx - 9, hy - 16), (hx - 7, hy - 20)], horn[1], 2, ink)
    stroke(img, [(hx + 4, hy - 17), (hx + 2, hy - 21)], horn[1], 2, ink)


def antlers_qingxiao(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    horn = s.r("horns")
    trim = s.r("trim")
    paths = [
        [(hx - 7, hy - 11), (hx - 10, hy - 17), (hx - 14, hy - 21)],
        [(hx - 10, hy - 17), (hx - 7, hy - 22), (hx - 8, hy - 25)],
        [(hx + 2, hy - 12), (hx + 5, hy - 18), (hx + 9, hy - 21)],
        [(hx + 5, hy - 18), (hx + 5, hy - 23), (hx + 7, hy - 25)],
    ]
    for p in paths:
        stroke(img, p, horn[1], 2, ink)
        dots(img, [p[-1]], horn[3])
    # 반짝이는 얼음 결정
    shade(img, poly([(hx + 8, hy - 9), (hx + 11, hy - 12), (hx + 13, hy - 8), (hx + 11, hy - 4)]),
          horn, hx + 10, hy - 8, 4, 5, ink=ink)
    dots(img, [(hx + 10, hy - 9), (hx + 10, hy - 8)], trim[3])


def star_nova(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    trim = s.r("trim")
    bow = s.r("bow")
    # 흰 별 머리핀과 빨간 리본
    l1 = poly([(hx - 7, hy - 11), (hx - 13, hy - 15), (hx - 15, hy - 11), (hx - 10, hy - 8)])
    shade(img, l1, bow, hx - 11, hy - 11, 6, 6, ink=ink)
    icon(img, "star", round(hx - 7), round(hy - 20), trim[3], ink)
    dots(img, [(hx - 5, hy - 15), (hx - 3, hy - 17), (hx - 8, hy - 16)], trim[2])


def flower_cyrene(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    fl = s.r("flower")
    petal = s.r("petal")
    trim = s.r("trim")
    blue = s.r("acc_blue")
    # 크리스털 꽃잎 왕관
    crowns = [
        ((hx - 11, hy - 11), petal, 4.5, 5.5),
        ((hx - 3, hy - 16), blue, 5.5, 5.0),
        ((hx + 7, hy - 13), fl, 5.0, 5.2),
        ((hx + 13, hy - 9), petal, 3.6, 4.2),
    ]
    for (cx, cy), ramp, rx, ry in crowns:
        shade(img, oval(cx, cy, rx, ry), ramp, cx - 1, cy - 1, rx + 2, ry + 2, ink=ink)
        dots(img, [(cx, cy)], trim[3])
    # 꽃잎 끝 장식
    dots(img, [(hx - 5, hy - 21), (hx - 3, hy - 22), (hx - 2, hy - 20)], blue[3])
    # 작은 나비
    dots(img, [(hx + 17, hy - 15), (hx + 19, hy - 16), (hx + 18, hy - 13)], fl[3])


def butterfly_hysilens(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    bf = s.r("butterfly")
    petal = s.r("petal")
    bow = s.r("bow")
    # 나비 날개 두 쌍
    w1 = poly([(hx - 9, hy - 9), (hx - 14, hy - 14), (hx - 18, hy - 12), (hx - 16, hy - 7), (hx - 11, hy - 6)])
    w2 = poly([(hx - 10, hy - 7), (hx - 16, hy - 5), (hx - 16, hy - 1), (hx - 11, hy - 3)])
    shade(img, w1, petal, hx - 13, hy - 10, 7, 7, ink=ink)
    shade(img, w2, bf, hx - 13, hy - 4, 7, 5, ink=ink)
    dots(img, [(hx - 16, hy - 11), (hx - 14, hy - 9)], bf[2])
    dots(img, [(hx - 14, hy - 3), (hx - 12, hy - 5)], petal[3])
    # 빨간 꽃 한 송이
    icon(img, "spark", round(hx - 14), round(hy + 2), bow[2], ink)


def pin_himeko(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    trim = s.r("trim")
    petal = s.r("petal")
    bow = s.r("bow")
    # 금빛 꽃 머리핀
    for (cx, cy, ramp, r) in ((hx - 11, hy - 9, petal, 3.6), (hx - 7, hy - 12, trim, 3.0), (hx - 14, hy - 6, trim, 2.6)):
        shade(img, oval(cx, cy, r, r), ramp, cx - 1, cy - 1, r + 2, r + 2, ink=ink)
    dots(img, [(hx - 11, hy - 9), (hx - 10, hy - 10)], bow[2])
    # 늘어진 금술
    dots(img, [(hx - 15, hy - 3), (hx - 15, hy - 2), (hx - 16, hy - 1), (hx - 16, hy)], trim[2])
    icon(img, "spark", round(hx + 13), round(hy - 15), trim[3], ink)


def ribbon_chisa(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    bow = s.r("bow")
    # 왼쪽 위 빨간 리본과 늘어진 끈
    l1 = poly([(hx - 9, hy - 9), (hx - 14, hy - 14), (hx - 18, hy - 11), (hx - 13, hy - 7)])
    l2 = poly([(hx - 10, hy - 8), (hx - 17, hy - 5), (hx - 17, hy - 1), (hx - 11, hy - 5)])
    shade(img, l1, bow, hx - 13, hy - 11, 7, 6, ink=ink)
    shade(img, l2, bow, hx - 13, hy - 5, 7, 5, ink=ink)
    dots(img, [(hx - 14, hy - 1), (hx - 14, hy), (hx - 15, hy + 1), (hx - 15, hy + 2)], bow[2])
    dots(img, [(hx - 18, hy - 12), (hx - 17, hy - 13)], bow[3])


def tassel_hiyuki(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    bow = s.r("bow")
    trim = s.r("trim")
    # 포니테일 묶은 자리의 빨간 리본과 금술
    l1 = poly([(hx - 7, hy - 12), (hx - 13, hy - 16), (hx - 16, hy - 12), (hx - 10, hy - 9)])
    l2 = poly([(hx - 8, hy - 11), (hx - 16, hy - 8), (hx - 16, hy - 4), (hx - 9, hy - 8)])
    shade(img, l1, bow, hx - 12, hy - 13, 7, 6, ink=ink)
    shade(img, l2, bow, hx - 12, hy - 7, 7, 6, ink=ink)
    # 금술 장식
    icon(img, "spark", round(hx - 12), round(hy - 17), trim[2], ink)
    dots(img, [(hx - 15, hy - 1), (hx - 16, hy), (hx - 16, hy + 1), (hx - 17, hy + 2)], trim[2])
    dots(img, [(hx - 15, hy), (hx - 16, hy + 1)], bow[2])
    # 반대쪽 작은 금빛 머리핀
    dots(img, [(hx + 11, hy - 9), (hx + 12, hy - 10), (hx + 13, hy - 11)], trim[3])


def pin_wing(s):
    img, ink, hx, hy = s.img, s.ink, s.hx, s.hy
    wing = s.r("wing")
    tip = s.r("wing_tip")
    # 머리 오른쪽 위에 단 흰 날개 머리장식
    w1 = poly([(hx + 8, hy - 8), (hx + 13, hy - 15), (hx + 19, hy - 17), (hx + 17, hy - 11),
               (hx + 20, hy - 8), (hx + 15, hy - 6), (hx + 10, hy - 5)])
    w2 = poly([(hx + 9, hy - 6), (hx + 15, hy - 3), (hx + 17, hy + 1), (hx + 12, hy), (hx + 9, hy - 2)])
    shade(img, w1, wing, hx + 13, hy - 11, 8, 8, ink=ink)
    shade(img, w2, wing, hx + 13, hy - 2, 7, 5, ink=ink)
    dots(img, [(hx + 17, hy - 13), (hx + 15, hy - 10), (hx + 16, hy - 15)], tip[2])
    dots(img, [(hx + 13, hy - 2)], tip[3])


BACK_ACC = {
    "wings": wings,
    "dragontail": dragontail,
    "ribbon": ribbon,
    "sword": sword,
}

FRONT_ACC = {
    "hat_ashley": hat_ashley,
    "hat_shorekeeper": hat_shorekeeper,
    "bow_denia": bow_denia,
    "bow_cinderella": bow_cinderella,
    "aha_horns": aha_horns,
    "horns_il": horns_il,
    "antlers_qingxiao": antlers_qingxiao,
    "star_nova": star_nova,
    "flower_cyrene": flower_cyrene,
    "butterfly_hysilens": butterfly_hysilens,
    "pin_himeko": pin_himeko,
    "ribbon_chisa": ribbon_chisa,
    "tassel_hiyuki": tassel_hiyuki,
    "pin_wing": pin_wing,
}
