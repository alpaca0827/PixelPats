"""도트 찍기 참고 이미지 17종을 오리지널 치비 도트 펫으로 그려 .pixelpot으로 묶는다. (Pillow 필요)

    python pets/dot/make.py                   17종 .pixelpot, preview.png, sheets/*.png 저장
    python pets/dot/make.py --only danheng     지정한 캐릭터만 다시 만들기 (쉼표로 여러 개)
"""
import hashlib
import io
import json
import math
import sys
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from base import (BLUSH, CX, GROUND, INK, SIZE, SWEAT, WHITE, bbox, dots, icon)
from petlib import draw_pet

HERE = Path(__file__).resolve().parent


def hx(*codes):
    """'#rrggbb' 목록을 어두운 색에서 밝은 색 순서의 RGB 목록으로 바꾼다."""
    return [tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in codes]


SKIN = hx("#d99a7e", "#f0b594", "#fbd3b2", "#ffe4cc")
WHITE_R = hx("#b4b0c0", "#dcd8e4", "#f8f4fa", "#ffffff")
GOLD = hx("#8a5a20", "#c68a30", "#f4c85e", "#ffeab0")
RED = hx("#7c1626", "#c02638", "#f24a56", "#ff9a9a")
DARK = hx("#18161f", "#2c2838", "#48425c", "#746c8c")


CHARS = [
    {
        "id": "danheng", "name": "단항",
        "description": "검은 머리에 청록 눈동자, 짙은 청록 코트를 입은 도트 펫. 바람처럼 조용히 걷는다.",
        "speed": 34, "accent": GOLD[2],
        "eye": ("#3ebcbc", "#1e7078"),
        "outfit": "coat", "coat_tails": "short", "tails": "top",
        "inner": True, "lapel": True, "trim": True, "belt": True,
        "bangs": "swept", "side_style": "short", "hair_style": "short",
        "chest": ("gem", "belt"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#1c202c", "#2e3648", "#48586e", "#7890a8"),
            "top": hx("#16202c", "#203040", "#324a5a", "#4a6a78"),
            "sleeves": hx("#1e2c3a", "#2c4254", "#425e6e", "#5e7e8a"),
            "inner": WHITE_R,
            "lapel": GOLD,
            "trim": GOLD,
            "legs": hx("#181c28", "#282e3e", "#3c4458", "#58647c"),
            "shoes": DARK,
            "belt": hx("#123e44", "#1e5c62", "#2e8286", "#66b8b4"),
        },
    },
    {
        "id": "danheng_il", "name": "단항 음월",
        "description": "긴 검은 머리에 청록 용뿔과 용 꼬리를 단 모습. 흰빛 로브 자락이 물결처럼 흔들린다.",
        "speed": 32, "accent": hx("#5ed0c2", "#c8f8ec")[1],
        "eye": ("#46cec8", "#207e84"),
        "outfit": "robe", "inner": True, "belt": True,
        "back": ["dragontail"], "front": ["horns_il"],
        "bangs": "swept", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#1a1e2a", "#2c3648", "#486072", "#7c9cb0"),
            "horns": hx("#16525a", "#2a9a96", "#5ed0c2", "#c8f8ec"),
            "top": hx("#a8c4c8", "#d4e6e4", "#f2faf6", "#ffffff"),
            "sleeves": hx("#a8c4c8", "#d4e6e4", "#f2faf6", "#ffffff"),
            "skirt": hx("#144a56", "#207078", "#349c96", "#64c8ba"),
            "inner": hx("#b8c4c8", "#dce4e4", "#f4f8f6", "#ffffff"),
            "trim": GOLD,
            "belt": hx("#0e323c", "#18525c", "#287a7c", "#58a8a0"),
            "legs": hx("#14222e", "#223a48", "#345868", "#588090"),
            "shoes": hx("#10202a", "#1c3644", "#2c5262", "#487888"),
            "tail": hx("#16525a", "#2a9a96", "#5ed0c2", "#c8f8ec"),
        },
    },
    {
        "id": "denia", "name": "데니아",
        "description": "긴 분홍 머리에 큰 흰 리본과 파란 보석을 단 드레스 차림. 새침하게 쳐다본다.",
        "speed": 34, "accent": hx("#f6acc4", "#ffe2ec")[0],
        "eye": ("#548ce8", "#2a54a0"),
        "outfit": "dress", "skirt_over": True, "hem_trim": True, "belt": True,
        "front": ["bow_denia"],
        "bangs": "blunt", "side_style": "hime", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "bow_gem"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#a8607a", "#de8ea2", "#f8bac8", "#ffe2ec"),
            "top": hx("#c4b6c4", "#e8dce8", "#fcf4f8", "#ffffff"),
            "skirt": hx("#b0a2b4", "#d8cad8", "#f4e8f0", "#fff8fc"),
            "skirt_over": hx("#1e1c2a", "#343044", "#544c68", "#8880a0"),
            "sleeves": hx("#c4b6c4", "#e8dce8", "#fcf4f8", "#ffffff"),
            "trim": hx("#2e5aa8", "#4c84e2", "#82bcff", "#d0ecff"),
            "hem_trim": hx("#1e1c2a", "#343044", "#544c68", "#8880a0"),
            "belt": hx("#181622", "#2c283a", "#484060", "#7c7494"),
            "legs": hx("#b8b4c4", "#dedaea", "#f8f6fc", "#ffffff"),
            "shoes": hx("#1e1c2a", "#343044", "#544c68", "#8880a0"),
            "bow": WHITE_R,
            "bow_gem": hx("#224c9c", "#4478d8", "#7eb8f8", "#c8e8ff"),
        },
    },
    {
        "id": "cinderella", "name": "신데렐라",
        "description": "은백발에 빨간 눈동자, 흰 드레스에 주황 불꽃빛 자락을 두른 도트 펫. 빨간 리본이 포인트.",
        "speed": 34, "accent": hx("#ffc05c", "#ffecb0")[1],
        "eye": ("#e04854", "#90202e"),
        "outfit": "dress", "skirt_over": True, "hem_trim": True,
        "back": ["ribbon"], "front": ["bow_cinderella"],
        "bangs": "swept", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#9898aa", "#c8c8da", "#eef0f8", "#ffffff"),
            "top": hx("#b4aeb8", "#dcd6dc", "#f8f2f6", "#ffffff"),
            "skirt": hx("#b0a69e", "#d8cec4", "#f6eee2", "#fffaf2"),
            "skirt_over": hx("#c65a22", "#ec8c34", "#ffc05c", "#ffecb0"),
            "sleeves": hx("#b4aeb8", "#dcd6dc", "#f8f2f6", "#ffffff"),
            "trim": GOLD,
            "hem_trim": GOLD,
            "legs": hx("#b8b0b4", "#dcd4d8", "#f8f2f4", "#ffffff"),
            "shoes": hx("#a81c32", "#dc4256", "#fa7a86", "#ffc0bc"),
            "ribbon": RED,
            "bow": RED,
        },
    },
    {
        "id": "aha", "name": "아하",
        "description": "하얀 머리에 검붉은 뿔과 흰 가면을 단 장난꾸러기. 빨강과 검정 의상이 눈에 띈다.",
        "speed": 38, "accent": hx("#f85a56", "#ffa89c")[1],
        "eye": ("#e0404c", "#941e2e"),
        "outfit": "tunic", "inner": True, "lapel": True, "trim": True, "hem_trim": True, "belt": True,
        "front": ["aha_horns"],
        "bangs": "messy", "side_style": "short", "hair_style": "short", "ahoge": True,
        "chest": ("gem", "acc_red"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#acacbe", "#d8d8e4", "#f4f4fa", "#ffffff"),
            "top": hx("#9e1e30", "#d4343e", "#f85a56", "#ffa89c"),
            "sleeves": hx("#b0aac0", "#d8d4e4", "#f6f4fa", "#ffffff"),
            "skirt": hx("#1a1822", "#2e2a3a", "#4a445e", "#746c90"),
            "inner": hx("#b0aac0", "#d8d4e4", "#f6f4fa", "#ffffff"),
            "lapel": hx("#1a1822", "#2e2a3a", "#4a445e", "#746c90"),
            "trim": GOLD,
            "hem_trim": GOLD,
            "belt": hx("#181620", "#2a2636", "#443e56", "#6e6688"),
            "legs": hx("#1c1a26", "#302c40", "#4c4662", "#787096"),
            "shoes": hx("#1a1822", "#2e2a3a", "#4a445e", "#746c90"),
            "horns": hx("#1c1420", "#3a1e2e", "#7c2a3a", "#ff5e56"),
            "mask": WHITE_R,
            "acc_red": RED,
        },
    },
    {
        "id": "ashley", "name": "애슐리",
        "description": "긴 파란 머리에 흰 챙모자와 짙은 파랑 깃털을 얹은 롱코트 차림. 분홍빛 눈이 인상적이다.",
        "speed": 34, "accent": hx("#82bcff", "#d0ecff")[0],
        "eye": ("#ec80a8", "#a0406c"),
        "outfit": "coat", "coat_tails": "long", "tails": "top",
        "inner": True, "lapel": True, "trim": True, "belt": True,
        "front": ["hat_ashley"],
        "bangs": "swept", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#1a3668", "#285698", "#447cc8", "#80b2f0"),
            "top": hx("#aeb6cc", "#d6deee", "#f6f9ff", "#ffffff"),
            "lapel": hx("#1e407c", "#3062b0", "#508cd8", "#98c8fa"),
            "inner": hx("#22447e", "#3464aa", "#5a8ed6", "#a0c8f8"),
            "sleeves": hx("#aeb6cc", "#d6deee", "#f6f9ff", "#ffffff"),
            "trim": GOLD,
            "belt": hx("#1a3668", "#2a5492", "#427cc2", "#7cb2ee"),
            "legs": hx("#1a1a24", "#2c2c3c", "#444458", "#68687e"),
            "shoes": hx("#181a24", "#2c3040", "#464a60", "#6c728e"),
            "hat": hx("#b0b4c8", "#d8dcec", "#f8f9ff", "#ffffff"),
            "hat_band": hx("#1e407c", "#3062b0", "#508cd8", "#98c8fa"),
            "feather": hx("#121e48", "#1e3474", "#3456a4", "#7298de"),
        },
    },
    {
        "id": "evanescia", "name": "에바네시아",
        "description": "분홍 머리에 흰 날개 머리장식과 등 날개를 단 천사 같은 도트 펫. 빨간 리본이 흰 날개와 대비된다.",
        "speed": 32, "accent": hx("#f6acc4", "#ffdce8")[1],
        "eye": ("#e45c80", "#9a284c"),
        "outfit": "dress", "hem_trim": True, "belt": True,
        "back": ["wings", "ribbon"], "front": ["pin_wing"],
        "bangs": "swept", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "acc_red"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#a0526e", "#d67e98", "#f6acc4", "#ffdce8"),
            "top": hx("#b2aab8", "#dcd6e0", "#f8f4fa", "#ffffff"),
            "skirt": hx("#8c2c46", "#c64864", "#f07890", "#ffb6c4"),
            "sleeves": hx("#b2aab8", "#dcd6e0", "#f8f4fa", "#ffffff"),
            "trim": GOLD,
            "hem_trim": WHITE_R,
            "belt": RED,
            "legs": hx("#b8b0c0", "#dcd4e4", "#f8f2fc", "#ffffff"),
            "shoes": hx("#8c2c46", "#c64864", "#f07890", "#ffb6c4"),
            "wing": hx("#aaacc8", "#d4d6e8", "#f6f8ff", "#ffffff"),
            "wing_tip": hx("#c0608e", "#ec92b6", "#ffcee4", "#fff0f6"),
            "ribbon": RED,
            "acc_red": RED,
        },
    },
    {
        "id": "qingxiao", "name": "청초",
        "description": "긴 파란 머리에 얼음 가지 뿔과 얼음 검을 멘 로브 차림. 차가운 청록빛이 감돈다.",
        "speed": 34, "accent": hx("#7ae8ec", "#d6fcfa")[1],
        "eye": ("#4aa0f0", "#2460ac"),
        "outfit": "robe", "inner": True, "belt": True,
        "back": ["sword"], "front": ["antlers_qingxiao"],
        "bangs": "parted", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#18346c", "#28569e", "#4884d2", "#8cc0f6"),
            "top": hx("#96b4d6", "#c2dcf4", "#e8f4ff", "#ffffff"),
            "skirt": hx("#14346a", "#24589c", "#3e84c6", "#7ebef0"),
            "sleeves": hx("#96b4d6", "#c2dcf4", "#e8f4ff", "#ffffff"),
            "inner": hx("#b8c8dc", "#dce8f4", "#f4faff", "#ffffff"),
            "trim": hx("#207a8c", "#3eb6c4", "#7ae8ec", "#d6fcfa"),
            "belt": hx("#14305e", "#224e8c", "#3874ba", "#72aee6"),
            "legs": hx("#1a2a44", "#2a4466", "#406490", "#6c94c0"),
            "shoes": hx("#14223a", "#22385a", "#365884", "#5c88b4"),
            "blade": hx("#6e9ec6", "#a2d2ea", "#d8f4ff", "#ffffff"),
            "hilt": hx("#18305c", "#28508e", "#4a7ece", "#96c8fa"),
            "horns": hx("#82a2be", "#b8d2e6", "#e4f4fc", "#ffffff"),
        },
    },
    {
        "id": "chisa", "name": "치사",
        "description": "히메컷 긴 검은 머리에 빨간 리본과 빨간 검. 검정과 흰색 사이로 붉은빛이 번뜩인다.",
        "speed": 36, "accent": hx("#f24a56", "#ff9a9a")[1],
        "eye": ("#e0404a", "#94202e"),
        "outfit": "tunic", "inner": True, "trim": True, "hem_trim": True, "belt": True,
        "back": ["sword"], "front": ["ribbon_chisa"],
        "bangs": "blunt", "side_style": "hime", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "acc_red"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#16141e", "#262232", "#423a56", "#6e6288"),
            "top": hx("#181620", "#282436", "#403a54", "#6a6088"),
            "skirt": hx("#1c1822", "#2e283c", "#4a425e", "#786e94"),
            "sleeves": hx("#181620", "#282436", "#403a54", "#6a6088"),
            "inner": WHITE_R,
            "trim": RED,
            "hem_trim": RED,
            "belt": RED,
            "legs": hx("#181620", "#282436", "#423a56", "#6e6288"),
            "shoes": hx("#16141e", "#262232", "#3e364e", "#665c7e"),
            "blade": RED,
            "hilt": hx("#16141e", "#262232", "#423a56", "#726688"),
            "bow": RED,
            "acc_red": RED,
        },
    },
    {
        "id": "caelus", "name": "카일루스",
        "description": "회색 머리에 금안, 검정 재킷과 금장식을 두른 도트 펫. 느긋하고 쿨한 분위기.",
        "speed": 36, "accent": hx("#f4c85e", "#ffeab0")[0],
        "eye": ("#e8be4c", "#a87424"),
        "outfit": "coat", "coat_tails": "short", "tails": "top",
        "inner": True, "lapel": True, "trim": True, "belt": True,
        "bangs": "messy", "side_style": "short", "hair_style": "short", "ahoge": True,
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#464654", "#6a6a7c", "#9a9aae", "#d0d0e0"),
            "top": hx("#16161e", "#262632", "#3e3c50", "#62607a"),
            "sleeves": hx("#16161e", "#262632", "#3e3c50", "#62607a"),
            "inner": WHITE_R,
            "lapel": GOLD,
            "trim": GOLD,
            "belt": GOLD,
            "legs": hx("#14141a", "#22222e", "#363648", "#56566c"),
            "shoes": hx("#121218", "#20202a", "#343446", "#565670"),
        },
    },
    {
        "id": "cyrene", "name": "키레네",
        "description": "긴 분홍 머리에 크리스털 꽃 왕관, 흰색과 라벤더 드레스를 입은 도트 펫. 나비가 따라다닌다.",
        "speed": 32, "accent": hx("#dcd0ff", "#f8f4ff")[0],
        "eye": ("#ec78b0", "#5a78dc"),
        "outfit": "dress", "hem_trim": True, "belt": True,
        "front": ["flower_cyrene"],
        "bangs": "swept", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "acc_blue"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#96547e", "#cc86b0", "#f4b6d6", "#ffe2f0"),
            "top": hx("#9c94c4", "#c6bee4", "#ece6fa", "#ffffff"),
            "skirt": hx("#a46ca8", "#d498d4", "#f6ccf0", "#ffecfc"),
            "sleeves": hx("#9c94c4", "#c6bee4", "#ece6fa", "#ffffff"),
            "trim": hx("#9c7c5c", "#d2b284", "#f8e0b4", "#fff8dc"),
            "hem_trim": hx("#7c64bc", "#ae9ce8", "#dcd0ff", "#f8f4ff"),
            "belt": hx("#7c64bc", "#ae9ce8", "#dcd0ff", "#f8f4ff"),
            "legs": hx("#b4aac8", "#d8d0e8", "#f6f2fc", "#ffffff"),
            "shoes": hx("#7c64bc", "#ae9ce8", "#dcd0ff", "#f8f4ff"),
            "flower": hx("#a06096", "#d68ec6", "#f6c2e6", "#ffeaf8"),
            "petal": hx("#7c64bc", "#ae9ce8", "#dcd0ff", "#f8f4ff"),
            "acc_blue": hx("#4068c4", "#6898f0", "#a6ceff", "#e2f2ff"),
        },
    },
    {
        "id": "shorekeeper", "name": "파수인",
        "description": "푸른 머리에 흰 챙모자와 남빛 깃털 별 장식을 단 드레스 차림. 보랏빛 눈이 신비롭다.",
        "speed": 32, "accent": hx("#96bef4", "#f0f8ff")[1],
        "eye": ("#a880f4", "#6040b0"),
        "outfit": "dress", "skirt_over": True, "hem_trim": True, "belt": True,
        "front": ["hat_shorekeeper"],
        "bangs": "swept", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#2e58a8", "#5486d4", "#96bef4", "#f0f8ff"),
            "top": hx("#a4b2ce", "#cedcf0", "#f4f8ff", "#ffffff"),
            "skirt": hx("#1a3068", "#2e56a4", "#6090de", "#bee0ff"),
            "skirt_over": hx("#a4b2ce", "#cedcf0", "#f4f8ff", "#ffffff"),
            "sleeves": hx("#a4b2ce", "#cedcf0", "#f4f8ff", "#ffffff"),
            "trim": GOLD,
            "hem_trim": GOLD,
            "belt": hx("#1a3068", "#2e56a4", "#6090de", "#bee0ff"),
            "legs": hx("#aab2c8", "#d0d8ea", "#f2f6ff", "#ffffff"),
            "shoes": hx("#1a3068", "#2e56a4", "#5a88d4", "#a8ccf8"),
            "hat": hx("#b0b8d0", "#d8e0f2", "#f6faff", "#ffffff"),
            "hat_band": hx("#2e58a8", "#5486d4", "#96bef4", "#e8f4ff"),
            "feather": hx("#0e1840", "#1a2e6a", "#30529c", "#6c96d8"),
        },
    },
    {
        "id": "pompom", "name": "폼폼",
        "description": "복슬복슬한 흰 몸에 빨간 지휘자 모자와 남색 제복, 금방울을 단 마스코트. 큰 파란 눈이 반짝인다.",
        "speed": 28, "accent": hx("#f4c85e", "#ffeab0")[1],
        "kind": "pompom",
        "eye": ("#4a96f4", "#2656b2"),
        "ramps": {
            "fur": hx("#bcbccc", "#dcdce8", "#f8f8ff", "#ffffff"),
            "top": hx("#801626", "#bc2434", "#f04248", "#ff8e84"),
            "belt": hx("#201c32", "#36304c", "#544c70", "#827aa0"),
            "trim": GOLD,
            "skirt": hx("#141a3a", "#223260", "#3a5494", "#7896ca"),
            "inner": hx("#aeb4c8", "#d6daeb", "#f6f8ff", "#ffffff"),
            "shoes": hx("#201c32", "#36304c", "#544c70", "#827aa0"),
            "legs": hx("#201c32", "#36304c", "#544c70", "#827aa0"),
        },
    },
    {
        "id": "himeko", "name": "히메코",
        "description": "긴 붉은 머리에 금안, 흰색과 금빛, 빨강 드레스를 입은 도트 펫. 금빛 꽃 머리핀이 빛난다.",
        "speed": 34, "accent": hx("#f4c85e", "#ffeab0")[1],
        "eye": ("#f2c452", "#b07622"),
        "outfit": "dress", "hem_trim": True, "belt": True,
        "front": ["pin_himeko"],
        "bangs": "swept", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#802026", "#be3232", "#ee5842", "#ff9e70"),
            "top": hx("#b4a8a4", "#dcd2cc", "#fcf4ec", "#ffffff"),
            "skirt": hx("#802026", "#be3232", "#ee5842", "#ff9e70"),
            "sleeves": hx("#b4a8a4", "#dcd2cc", "#fcf4ec", "#ffffff"),
            "trim": GOLD,
            "hem_trim": GOLD,
            "belt": GOLD,
            "legs": hx("#b8aca8", "#dcd2ce", "#f8f2ec", "#ffffff"),
            "shoes": hx("#802026", "#be3232", "#ee5842", "#ff9e70"),
            "petal": hx("#aa6068", "#de969c", "#fccecc", "#fff4f2"),
            "bow": hx("#802026", "#be3232", "#ee5842", "#ffa47c"),
        },
    },
    {
        "id": "himeko_nova", "name": "히메코 노바",
        "description": "붉은 머리에 흰 별 머리핀을 단 노바 모습. 흰색과 빨강, 금빛 의상에 별빛이 반짝인다.",
        "speed": 34, "accent": hx("#fffcf0", "#ffeab0")[1],
        "eye": ("#f6ca5a", "#b67c26"),
        "outfit": "dress", "skirt_over": True, "hem_trim": True, "belt": True,
        "front": ["star_nova"],
        "bangs": "swept", "side_style": "long", "hair_style": "long", "front_locks": "long", "ahoge": True,
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#86222e", "#c6363c", "#f65e50", "#ffa880"),
            "top": hx("#962032", "#d6363e", "#fa605a", "#ffaa96"),
            "skirt": hx("#b4a8b0", "#dcd0d6", "#fcf4f4", "#ffffff"),
            "skirt_over": hx("#962032", "#d6363e", "#fa605a", "#ffaa96"),
            "sleeves": hx("#962032", "#d6363e", "#fa605a", "#ffaa96"),
            "trim": hx("#968064", "#d2b68c", "#fae8c0", "#fffcf0"),
            "hem_trim": hx("#968064", "#d2b68c", "#fae8c0", "#fffcf0"),
            "belt": GOLD,
            "legs": hx("#b8a8b0", "#dcd2d8", "#f8f2f6", "#ffffff"),
            "shoes": hx("#962032", "#d6363e", "#fa605a", "#ffa896"),
            "bow": RED,
        },
    },
    {
        "id": "hysilens", "name": "히실렌스",
        "description": "짙은 보라빛 긴 머리에 나비 머리장식과 빨간 꽃, 검정과 보라, 산호빛 드레스를 입은 도트 펫.",
        "speed": 32, "accent": hx("#b276e8", "#e4c2ff")[1],
        "eye": ("#b280f6", "#6440b2"),
        "outfit": "dress", "skirt_over": True, "hem_trim": True, "belt": True,
        "back": ["ribbon"], "front": ["butterfly_hysilens"],
        "bangs": "parted", "side_style": "long", "hair_style": "long", "front_locks": "long",
        "chest": ("gem", "ribbon"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#181226", "#2a203e", "#46365e", "#745e96"),
            "top": hx("#1a162c", "#2c2448", "#483c6c", "#7664a0"),
            "skirt": hx("#18204e", "#2a3a78", "#4a5eae", "#8ca6e6"),
            "skirt_over": hx("#1a162c", "#2c2448", "#483c6c", "#7664a0"),
            "sleeves": hx("#1a162c", "#2c2448", "#483c6c", "#7664a0"),
            "trim": hx("#8a3a48", "#c45a66", "#f4868a", "#ffbab2"),
            "hem_trim": hx("#8a3a48", "#c45a66", "#f4868a", "#ffbab2"),
            "belt": hx("#462472", "#7846b6", "#b076e8", "#e2c0ff"),
            "legs": hx("#1a162c", "#2c2448", "#483c6c", "#7664a0"),
            "shoes": hx("#14101e", "#26203a", "#403458", "#6c5c8c"),
            "ribbon": hx("#462472", "#7846b6", "#b276e8", "#e4c2ff"),
            "ribbon2": hx("#1c366c", "#3058b0", "#568ce2", "#a8d0ff"),
            "butterfly": hx("#24488e", "#4274ce", "#78aef6", "#cee6ff"),
            "petal": hx("#b08298", "#e0b0c2", "#fcd8e2", "#fff4f8"),
            "bow": hx("#841828", "#c02636", "#f24a54", "#ff9c96"),
        },
    },
    {
        "id": "hiyuki", "name": "히유키",
        "description": "은백발 높은 포니테일에 빨간 리본과 금술, 흰색과 검정 의상에 빨간 칼을 멘 도트 펫.",
        "speed": 36, "accent": hx("#f24e54", "#ff9a94")[1],
        "eye": ("#e0404a", "#94202e"),
        "outfit": "tunic", "inner": True, "trim": True, "hem_trim": True, "belt": True,
        "back": ["sword"], "front": ["tassel_hiyuki"],
        "bangs": "swept", "side_style": "short", "hair_style": "ponytail",
        "chest": ("gem", "trim"),
        "ramps": {
            "skin": SKIN,
            "hair": hx("#9494a8", "#c6c6d8", "#ececf8", "#ffffff"),
            "top": hx("#aea8ba", "#d6d0e0", "#f8f4fc", "#ffffff"),
            "skirt": hx("#16141e", "#262232", "#423a56", "#6e6288"),
            "sleeves": hx("#aea8ba", "#d6d0e0", "#f8f4fc", "#ffffff"),
            "inner": hx("#8c1a28", "#c82a3a", "#f24e54", "#ff9a94"),
            "trim": hx("#8c1a28", "#c82a3a", "#f24e54", "#ff9a94"),
            "hem_trim": hx("#8c1a28", "#c82a3a", "#f24e54", "#ff9a94"),
            "belt": hx("#8c1a28", "#c82a3a", "#f24e54", "#ff9a94"),
            "legs": hx("#16141e", "#262232", "#423a56", "#6e6288"),
            "shoes": hx("#141218", "#24202e", "#3e364c", "#645a7a"),
            "blade": hx("#841828", "#c82a3a", "#f24e54", "#ff9a94"),
            "hilt": hx("#16141e", "#2a2230", "#5c4438", "#d4a45c"),
            "bow": hx("#8c1a28", "#c82a3a", "#f24e54", "#ff9a94"),
        },
    },
]

for _c in CHARS:
    _c["eye"] = tuple(tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) for v in _c["eye"])
CHAR_BY_ID = {c["id"]: c for c in CHARS}


def wave(n, f):
    return [f(i, i / n * math.tau) for i in range(n)]


def walk(cfg, n, stride, lift, **kw):
    def pose(i, a):
        step = lambda b: (round(stride * math.cos(b)), -round(lift * max(0, math.sin(b))))
        return draw_pet(cfg, dy=-round(abs(math.sin(a)) * lift * 0.6),
                        feet=(step(a), step(a + math.pi)),
                        arms=(round(2 * math.sin(a)), -round(2 * math.sin(a))),
                        phase=a, **kw)
    return wave(n, pose)


def lying(frame):
    """잠자는 자세: 프레임을 눕혀 아래쪽 가운데를 바닥에 맞춘다."""
    r = frame.transpose(Image.Transpose.ROTATE_90)
    box = bbox(r)
    w, h = box[2] - box[0], box[3] - box[1]
    out = Image.new("RGBA", (SIZE, SIZE))
    x = max(0, (SIZE - w) // 2)
    y = max(0, GROUND + 2 - h)
    out.paste(r.crop(box), (x, y), r.crop(box))
    return out


def build(cfg):
    foot = (CX, GROUND)
    out = {}
    accent = cfg.get("accent", (255, 220, 130))

    def add(action, frames, ms, anchor=foot, looped=True):
        ms = ms if isinstance(ms, list) else [ms] * len(frames)
        assert len(ms) == len(frames), action
        out[action] = (frames, ms, anchor, looped)

    idle = wave(8, lambda i, a: draw_pet(cfg, squash=round(0.5 - 0.5 * math.cos(a)),
                                         phase=0.5 * a, eyes="closed" if i == 6 else "open"))
    add("idle", idle, [220, 220, 220, 220, 220, 220, 110, 220])

    steps = walk(cfg, 8, 4, 3)
    add("walk", steps, 95)
    add("run", walk(cfg, 8, 6, 5, lean=3, mouth="open"), 60)

    add("sit", wave(6, lambda i, a: draw_pet(cfg, dy=2, squash=1, feet=((-1, 0), (3, 0)),
                                             phase=0.4 * a, look=1 if i > 2 else 0)), 260)

    def sleep_frame(i, a):
        f = draw_pet(cfg, squash=2 + (i in (2, 3)), eyes="closed",
                     mouth="small" if i in (2, 3) else "none", phase=0.4 * math.sin(a))
        lay = lying(f)
        icon(lay, "z", 63, 24 - (i % 3) * 2, WHITE, INK)
        return lay

    add("sleep", wave(6, sleep_frame), 380)

    ink = cfg.get("ink", INK)

    # 벽은 오른쪽에 있다. 돌리면 발이 벽에 닿고 얼굴이 위를 본다.
    add("climb", [f.transpose(Image.Transpose.ROTATE_90) for f in steps], 110, (GROUND, SIZE - CX))
    add("ceiling", [f.transpose(Image.Transpose.FLIP_TOP_BOTTOM) for f in steps], 110, (CX, SIZE - GROUND))
    add("fall", wave(4, lambda i, a: draw_pet(cfg, dy=-3, eyes="wide", mouth="open",
                                              arms=(6 + i % 2, 7 - i % 2),
                                              feet=((-2, -2 - i % 2), (2, -3 + i % 2)), phase=a)), 90)
    add("land", [draw_pet(cfg, squash=4, eyes="closed", mouth="flat"),
                 draw_pet(cfg, squash=2, eyes="closed"),
                 draw_pet(cfg, dy=-1)], [110, 90, 90], looped=False)
    add("drag", wave(4, lambda i, a: draw_pet(cfg, dy=-4, eyes="wide", mouth="small", arms=(5, 5),
                                              phase=a,
                                              feet=((round(2 * math.sin(a)), -2),
                                                    (round(2 * math.sin(a)), -2)))),
        130, (CX, 20))
    hop = [0, -3, -5, -5, -3, 0]
    add("react", [draw_pet(cfg, dy=h, squash=int(h == 0), feet=((0, h), (0, h)), eyes="happy",
                           mouth="open", arms=(5, 6), phase=i * 0.8,
                           mark=("heart", CX + 24, 12 + h // 2, BLUSH)) for i, h in enumerate(hop)], 90)
    add("shy", wave(6, lambda i, a: draw_pet(cfg, squash=1, lean=round(math.sin(a)), eyes="closed",
                                             mouth="small", blush=True, arms=(5, 6), phase=a,
                                             mark=("sweat", CX + 25, 18 + i // 2, SWEAT))), 170)
    add("laugh", wave(6, lambda i, a: draw_pet(cfg, dy=-(i % 2) * 2, squash=1 - i % 2, eyes="happy",
                                               mouth="open", arms=(3, 3 + i % 2), phase=a * 2,
                                               mark=("note", CX + 24, 14 - (i % 3), accent))), 100)
    add("scorn", wave(6, lambda i, a: draw_pet(cfg, squash=int(i in (2, 3)), eyes="flat", mouth="flat",
                                               look=-1 if i > 2 else 0, phase=0.5 * math.sin(a))),
        240)
    add("curious", wave(6, lambda i, a: draw_pet(cfg, lean=round(1 + 2 * math.sin(a)), eyes="wide",
                                                 mouth="small", phase=a, look=round(math.sin(a)),
                                                 mark=("question", CX + 25, 10, accent))), 170)
    add("notice", [draw_pet(cfg, dy=h, feet=((0, h), (0, h)), eyes="wide", mouth="open", arms=(4, 5),
                            phase=i * 0.7, mark=("bang", CX + 27, 10, accent))
                   for i, h in enumerate([0, -4, -6, -4, 0, 0])], 110)
    return out


def package(cfg, anims, path):
    images, animations = {}, []
    total_frames = 0
    total_bytes = 0
    for action, (frames, ms, (ax, ay), looped) in anims.items():
        rows = []
        for frame, d in zip(frames, ms):
            assert frame.size[0] <= 2048 and frame.size[1] <= 2048
            buf = io.BytesIO()
            frame.save(buf, "PNG")
            png = buf.getvalue()
            key = hashlib.sha256(png).hexdigest()
            images[key] = png
            total_frames += 1
            total_bytes += len(png)
            rows.append({"image": key, "durationMs": d, "anchorX": ax, "anchorY": ay})
        animations.append({"action": action, "looped": looped, "frames": rows})

    assert len(anims) <= 64 and total_frames <= 1000 and total_bytes <= 512 * 1024 * 1024
    for key, png in images.items():
        assert hashlib.sha256(png).hexdigest() == key
    manifest = {
        "format": "pixelpot-character",
        "formatVersion": 3,
        "character": {
            "name": cfg["name"],
            "author": "",
            "description": cfg["description"],
            "scale": 2,
            "pixelated": True,
            "facing": "right",
            "behavior": {
                "speed": cfg.get("speed", 34),
                "weights": {"idle": 3, "walk": 5, "run": 1, "sit": 2, "sleep": 0.8, "climb": 2.5},
            },
            "animations": animations,
        },
    }
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
        for key, png in images.items():
            z.writestr(f"images/{key}.png", png)
    print(f"{path.name}: 동작 {len(anims)}개, 프레임 {total_frames}개, 그림 {len(images)}장, "
          f"{path.stat().st_size // 1024}KB")


def load_font(size):
    for name in ("malgunbd.ttf", "malgun.ttf", "arialbd.ttf", "arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def font_for(text, size):
    """한글 폰트가 없으면 기본 폰트로 떨어진다."""
    font = load_font(size)
    try:
        font.getbbox(text)
    except Exception:
        return ImageFont.load_default()
    return font


def preview(path):
    cols, rows = 6, 3
    cw, ch = 176, 190
    out = Image.new("RGB", (cols * cw, rows * ch), (84, 96, 124))
    d = ImageDraw.Draw(out)
    font = font_for("가", 18)
    for idx, cfg in enumerate(CHARS):
        cx, cy = idx % cols, idx // cols
        frame = draw_pet(cfg)
        big = frame.resize((SIZE * 2, SIZE * 2), Image.Resampling.NEAREST)
        x, y = cx * cw + (cw - SIZE * 2) // 2, cy * ch + 4
        # 바닥 그림자
        d.ellipse((cx * cw + 44, cy * ch + 150, cx * cw + 132, cy * ch + 164), fill=(68, 78, 102))
        out.paste(big, (x, y), big)
        label = cfg["name"]
        try:
            tw = d.textlength(label, font=font)
        except Exception:
            tw = 8 * len(label)
        d.text((cx * cw + (cw - tw) / 2, cy * ch + 166), label, font=font, fill=(248, 246, 252))
    out.save(path)
    print(f"{path.name}: 캐릭터 {len(CHARS)}종")


def sheet(cfg, anims, path, zoom=2):
    actions = list(anims.items())
    max_frames = max(len(v[0]) for v in actions)
    label_w = 104
    cell = (SIZE + 2) * zoom
    out = Image.new("RGB", (label_w + max_frames * cell, len(actions) * cell), (96, 108, 134))
    d = ImageDraw.Draw(out)
    font = font_for("action", 18)
    for r, (action, (frames, *_)) in enumerate(actions):
        y0 = r * cell
        if r % 2 == 0:
            d.rectangle((0, y0, out.width, y0 + cell - 1), fill=(104, 116, 142))
        d.text((10, y0 + cell // 2 - 11), action, font=font, fill=(244, 244, 250))
        for c, f in enumerate(frames):
            big = f.resize((SIZE * zoom, SIZE * zoom), Image.Resampling.NEAREST)
            out.paste(big, (label_w + c * cell + zoom, y0 + zoom), big)
    out.save(path)


def main(argv):
    only = None
    if "--only" in argv:
        i = argv.index("--only")
        only = set(argv[i + 1].split(",")) if i + 1 < len(argv) else None
    unknown = [i for i in only or [] if i not in CHAR_BY_ID]
    if unknown:
        raise SystemExit(f"알 수 없는 캐릭터: {', '.join(sorted(unknown))}")

    sheets_dir = HERE / "sheets"
    sheets_dir.mkdir(exist_ok=True)
    for cfg in CHARS:
        if only and cfg["id"] not in only:
            continue
        anims = build(cfg)
        package(cfg, anims, HERE / f"{cfg['id']}.pixelpot")
        sheet(cfg, anims, sheets_dir / f"{cfg['id']}.png")
    preview(HERE / "preview.png")


if __name__ == "__main__":
    main(sys.argv[1:])
