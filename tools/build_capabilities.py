# -*- coding: utf-8 -*-
"""Build data/capabilities.json (if --init) and compile app/data/capabilities_data.js.

Also selectively exports & compresses required official item icons (96x96 WebP)
from 归档/素材/RomFS美术/道具与装备图标/ into app/assets/ui/items/.

Rules:
  - ZERO silent fallback: every non-empty `req` string in pins_data.js must be
    explicitly mapped in REQ_MAP (or pinOverrides); unknown strings raise RuntimeError.
  - Strict separation of hardReq (blocking DSL tree) and softReq (hint strings only).
  - Recommended ("推荐" / "建议") items go to softReq ONLY, never hardReq.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PINS_JS = ROOT / "app" / "data" / "pins_data.js"
SAVE_FLAGS_JS = ROOT / "app" / "data" / "save_flags.js"
ICON_SRC_DIR = ROOT / "归档" / "素材" / "RomFS美术" / "道具与装备图标"
ICON_UI_DIR = ROOT / "归档" / "素材" / "RomFS美术" / "UI彩色素材"
ICON_OUT_DIR = ROOT / "app" / "assets" / "ui" / "items"
OUT_JSON = ROOT / "data" / "capabilities.json"
OUT_JS = ROOT / "app" / "data" / "capabilities_data.js"

# Canonical helpers for building DSL expressions
BOMB = {"any": ["bomb_bag", "bombchu"]}
HOOK = {"any": ["hookshot", "longshot"]}
OCARINA = {"any": ["ocarina_fairy", "ocarina_time"]}
SHIELD = {"any": ["deku_shield", "hylian_shield", "mirror_shield"]}
FIRE_TOOL = {"any": ["dins_fire", "fire_arrow"]}
NON_WARP_6 = {
    "all": [
        "song_zelda",
        "song_epona",
        "song_saria",
        "song_sun",
        "song_time",
        "song_storms",
    ]
}

GROUPS = [
    {"id": "item", "zh": "核心道具", "en": "Items"},
    {"id": "magic", "zh": "魔法与箭", "en": "Magic & Arrows"},
    {"id": "equip", "zh": "装备与升级", "en": "Equipment & Upgrades"},
    {"id": "song", "zh": "陶笛曲谱", "en": "Ocarina Songs"},
    {"id": "mask", "zh": "面具与里程碑", "en": "Masks & Milestones"},
]

# All 59 capabilities aligned 1:1 with save_flags.js capabilities.
# iconSrc: filename under ICON_SRC_DIR (exported as 96x96 .webp to app/assets/ui/items/)
# icon:    final path relative to app/assets/
CAPABILITY_DEFS = [
    # item (15)
    ("slingshot",     "妖精弹弓",     "Fairy Slingshot",  "item",  "Weapon_Range_SlingShot.png",    "KI-009", True),
    ("boomerang",     "回旋镖",       "Boomerang",        "item",  "Item_Boomerang.png",            "KI-008", True),
    ("bomb_bag",      "炸弹袋",       "Bomb Bag",         "item",  "Item_BombBag_Small.png",        "KI-002", True),
    ("bombchu",       "炸弹鼠",       "Bombchu",          "item",  "Item_Bombchu.png",              "ki-bombchu", True),
    ("bow",           "妖精之弓",     "Fairy Bow",        "item",  "Weapon_Range_Bow.png",          "KI-005", True),
    ("hookshot",      "钩索",         "Hookshot",         "item",  "Item_Hookshot.png",             "ki-hookshot", True),
    ("longshot",      "长钩索",       "Longshot",         "item",  "Item_Longshot.png",             "KI-014", True),
    ("hammer",        "百万吨大锤",   "Megaton Hammer",   "item",  "Item_Hammer.png",               "KI-004", True),
    ("lens",          "真实之镜",     "Lens of Truth",    "item",  "Armor_GlassTruth.png",          "KI-001", True),
    ("magic_bean",    "魔法豆",       "Magic Bean",       "item",  "Item_MagicBean.png",            "ki-bean", True),
    ("deku_stick",    "德库木棒",     "Deku Stick",       "item",  "Item_DekuStick.png",            "ki-stick", True),
    ("deku_nut",      "德库坚果",     "Deku Nut",         "item",  "Item_DekuNut.png",              "ki-nut", False),
    ("ocarina_fairy", "妖精之笛",     "Fairy Ocarina",    "item",  "Item_Ocarina_Fairy.png",        "ki-fairy-ocarina", True),
    ("ocarina_time",  "时之笛",       "Ocarina of Time",  "item",  "Item_Ocarina_Time.png",         "ki-ocarina-time", True),
    ("bottle",        "空瓶",         "Empty Bottle",     "item",  "Item_Bottle.png",               "bottle-potion", True),
    # magic (7)
    ("magic_meter",   "魔力槽",       "Magic Meter",      "magic", "Item_FairyBless_MP.png",        "GF-002", True),
    ("dins_fire",     "迪荧之火",     "Din's Fire",       "magic", "Item_DinFire.png",              "GF-002", True),
    ("farores_wind",  "花柔之风",     "Farore's Wind",    "magic", "Item_FaroreWind.png",           "GF-006", True),
    ("nayrus_love",   "娜如之爱",     "Nayru's Love",     "magic", "Item_NayruLove.png",            "GF-003", True),
    ("fire_arrow",    "火焰箭",       "Fire Arrow",       "magic", "Item_Arrow_Fire.png",           "ki-fire-arrow", True),
    ("ice_arrow",     "冰箭",         "Ice Arrow",        "magic", "Item_Arrow_Ice.png",            "ki-ice-arrow", True),
    ("light_arrow",   "光箭",         "Light Arrow",      "magic", "Item_Arrow_Light.png",          "ki-light-arrow", True),
    # equip (17)
    ("kokiri_sword",     "科奇里之剑", "Kokiri Sword",     "equip", "Weapon_Sword_Kokiri.png",        "SH-005", False),
    ("master_sword",     "大师之剑",   "Master Sword",     "equip", "Weapon_Sword_Master.png",        "song-prelude", True),
    ("biggoron_sword",   "大鼓隆剑",   "Biggoron's Sword", "equip", "Weapon_Sword_Biggoron.png",      "npc-biggoron", False),
    ("deku_shield",      "德库盾",     "Deku Shield",      "equip", "Weapon_Shield_Deku.png",         "SH-005", True),
    ("hylian_shield",    "海利亚盾",   "Hylian Shield",    "equip", "Weapon_Shield_Hylian.png",       "SH-003", True),
    ("mirror_shield",    "镜盾",       "Mirror Shield",    "equip", "Weapon_Shield_Mirror.png",       "CH-080", True),
    ("goron_tunic",      "耐火服",     "Goron Tunic",      "equip", "Armor_Adult_Goron.png",          "SH-002", True),
    ("zora_tunic",       "卓拉服",     "Zora Tunic",       "equip", "Armor_Adult_Zora.png",           "SH-011", True),
    ("iron_boots",       "重铁靴",     "Iron Boots",       "equip", "Armor_Adult_HeavyBoot.png",      "KI-007", True),
    ("hover_boots",      "浮空靴",     "Hover Boots",      "equip", "Armor_Adult_HoverBoot.png",      "KI-011", True),
    ("goron_bracelet",   "鼓隆手环",   "Goron's Bracelet", "equip", "Armor_Child_Gauntlet_Goron.png", "upg-bracelet", True),
    ("silver_gauntlets", "银手套",     "Silver Gauntlets", "equip", "Armor_Adult_Gauntlet_Silver.png","upg-glove-silver", True),
    ("golden_gauntlets", "金手套",     "Golden Gauntlets", "equip", "Armor_Adult_Gauntlet_Gold.png",  "upg-glove-gold", True),
    ("silver_scale",     "银色鳞片",   "Silver Scale",     "equip", "Item_Scale_Silver.png",          "upg-scale-silver", True),
    ("gold_scale",       "金色鳞片",   "Golden Scale",     "equip", "Item_Scale_Gold.png",            "upg-scale-gold", True),
    ("wallet_adult",     "大人钱包",   "Adult's Wallet",   "equip", "Item_Wallet_Medium.png",         "upg-wallet-500", True),
    ("wallet_giant",     "巨人钱包",   "Giant's Wallet",   "equip", "Item_Wallet_Large.png",          "upg-wallet-1000", False),
    # song (13) — official RomFS OcarinaMelodyIcon_00..12
    ("song_zelda",     "塞尔达摇篮曲", "Zelda's Lullaby",    "song", "ui:OcarinaMelodyIcon_00.png", "song-zelda", True),
    ("song_epona",     "伊波娜之歌",   "Epona's Song",       "song", "ui:OcarinaMelodyIcon_01.png", "song-epona", True),
    ("song_saria",     "莎莉亚之歌",   "Saria's Song",       "song", "ui:OcarinaMelodyIcon_02.png", "song-saria", True),
    ("song_sun",       "太阳之歌",     "Sun's Song",         "song", "ui:OcarinaMelodyIcon_03.png", "song-sun", True),
    ("song_time",      "时之歌",       "Song of Time",       "song", "ui:OcarinaMelodyIcon_04.png", "song-time", True),
    ("song_storms",    "暴风雨之歌",   "Song of Storms",     "song", "ui:OcarinaMelodyIcon_05.png", "song-storms", True),
    ("song_minuet",    "森之小步舞曲", "Minuet of Forest",   "song", "ui:OcarinaMelodyIcon_06.png", "song-minuet", True),
    ("song_bolero",    "火之波丽露",   "Bolero of Fire",     "song", "ui:OcarinaMelodyIcon_07.png", "song-bolero", True),
    ("song_serenade",  "水之小夜曲",   "Serenade of Water",  "song", "ui:OcarinaMelodyIcon_08.png", "song-serenade", True),
    ("song_nocturne",  "暗之梦幻曲",   "Nocturne of Shadow", "song", "ui:OcarinaMelodyIcon_09.png", "song-nocturne", True),
    ("song_requiem",   "魂之慰灵曲",   "Requiem of Spirit",  "song", "ui:OcarinaMelodyIcon_10.png", "song-requiem", True),
    ("song_prelude",   "光之前奏曲",   "Prelude of Light",   "song", "ui:OcarinaMelodyIcon_11.png", "song-prelude", True),
    ("song_scarecrow", "稻草人之歌",   "Scarecrow's Song",   "song", "ui:OcarinaMelodyIcon_12.png", "song-scarecrow", True),
    # mask & milestones (7)
    ("mask_keaton",  "奇坦面具",     "Keaton Mask",  "mask", "Armor_Child_Mask_Keaton.png", "mask-keaton", True),
    ("mask_skull",   "骷髅面具",     "Skull Mask",   "mask", "Armor_Child_Mask_Skull.png",  "mask-skull", True),
    ("mask_spooky",  "恐怖面具",     "Spooky Mask",  "mask", "Armor_Child_Mask_Spooky.png", "mask-spooky", True),
    ("mask_bunny",   "兔子头箍",     "Bunny Hood",   "mask", "Armor_Child_Mask_Bunny.png",  "mask-bunny", True),
    ("mask_truth",   "真实面具",     "Mask of Truth","mask", "Armor_Child_Mask_Truth.png",  "mask-truth", True),
    ("gerudo_pass",  "格鲁德许可证", "Gerudo's Card","mask", "Item_Token_Gerudo.png",       "IT-001", True),
    ("epona",        "伊波娜",       "Epona",        "mask", "ui:MapIconMiniGameEpona_00.png", "MG-008", True),
    ("scrub_seed",   "小贩果坚果",   "Business Scrub Seed", "item", "Item_ScrubBusinessSeed.png", "GR-002", True),
]

# Explicit mapping for EVERY non-empty req string in pins_data.js (0 silent fallback!).
def R(hard=None, soft=None):
    return {"hardReq": hard, "softReq": list(soft or [])}

REQ_MAP = {
    "无": R(None, []),
    "无前置（幼年可进入）": R(None, ["幼年可进入"]),
    "无前置（成年期抵达卓拉之泉）": R(None, ["成年期抵达卓拉之泉"]),
    "幼年": R(None, ["幼年"]),
    "成年": R(None, ["成年"]),
    "成年形态": R(None, ["成年"]),
    # L1 Remake + Missing NPC req strings
    "10 / 30 卢比（普通假饵）": R(None, ["10 / 30 卢比", "使用普通假饵"]),
    "伊波娜之歌、空瓶": R({"all": ["song_epona", "bottle"]}, []),
    "伊波娜之歌、空瓶、伊波娜": R({"all": ["song_epona", "bottle", "epona"]}, []),
    "太阳之歌": R("song_sun", []),
    "妖精之笛或时之笛": R(OCARINA, []),
    "德库盾或海利亚盾": R({"any": ["deku_shield", "hylian_shield"]}, []),
    "怪药水（Odd Potion）": R(None, ["需完成大鼓隆之剑交易链至怪药水"]),
    "时之笛": R("ocarina_time", []),
    "暴风雨之歌": R("song_storms", []),
    "炸弹袋": R("bomb_bag", []),
    "眼球蛙（交易链）": R(None, ["需完成大鼓隆之剑交易链至眼球蛙"]),
    "科吉罗（蓝鸡）": R(None, ["需完成大鼓隆之剑交易链至科吉罗"]),
    "稻草人之歌": R("song_scarecrow", []),
    "稻草人之歌、钩索或长钩索": R({"all": ["song_scarecrow", HOOK]}, []),
    "解锁万魔殿": R(None, ["主线推进后在任意床铺入梦"]),
    "迪荧之火": R("dins_fire", []),
    "成年林克": R(None, ["成年"]),
    "幼年夜晚": R(None, ["幼年", "夜晚"]),
    "自由跳入": R(None, ["自由跳入"]),
    "拉开墓碑": R(None, ["拉开墓碑"]),
    "先见塞尔达": R(None, ["先见塞尔达"]),
    "见塞尔达公主并拿英帕推荐后开业": R(None, ["先见塞尔达公主并拿英帕推荐"]),
    "潜入城堡": R(None, ["潜入海拉鲁城堡"]),
    "潜水小游戏": R(None, ["潜水小游戏"]),
    "通关主线": R(None, ["通关主线"]),
    "集齐三精灵石，能进入万魔殿": R(None, ["集齐三精灵石"]),
    "打倒五座神殿头目": R(None, ["打倒五座神殿头目"]),
    "六贤者全部觉醒": R(None, ["六贤者全部觉醒"]),
    "成年 + 六贤者": R(None, ["成年", "六贤者全部觉醒"]),
    "救出四名木匠": R(None, ["救出四名木匠"]),
    "先拿到丹培的掘墓之旅": R(None, ["先拿到丹培的掘墓之旅"]),
    "成年 + 世界最速跑腿链": R(None, ["成年", "完成大鼓隆跑腿链"]),
    "大魄 ×10": R(None, ["售出大魄 ×10"]),
    "黄金骷髅蜘蛛讨伐证明": R(None, ["收集黄金骷髅蜘蛛讨伐证明"]),
    "黄金骷髅蜘蛛徽章 ×50": R(None, ["黄金骷髅蜘蛛徽章 ×50"]),
    "10 枚徽章": R(None, ["黄金骷髅蜘蛛徽章 ×10"]),
    "30 枚徽章": R(None, ["黄金骷髅蜘蛛徽章 ×30"]),
    "卢比": R(None, ["需要卢比"]),
    "5 卢比": R(None, ["5 卢比"]),
    "10 卢比": R(None, ["10 卢比"]),
    "10 卢比/局": R(None, ["10 卢比/局"]),
    "10 卢比/颗": R(None, ["10 卢比/颗"]),
    "20 卢比": R(None, ["20 卢比"]),
    "20 卢比 · 幼年": R(None, ["幼年", "20 卢比"]),
    "20 卢比/局": R(None, ["20 卢比/局"]),
    "20 卢比/次": R(None, ["20 卢比/次"]),
    "30 卢比/局": R(None, ["30 卢比/局"]),
    "40 卢比": R(None, ["40 卢比"]),
    "40 卢比（买德库盾）": R(None, ["40 卢比"]),
    "幼年 · 10 卢比": R(None, ["幼年", "10 卢比"]),
    "幼年 · 20 卢比": R(None, ["幼年", "20 卢比"]),
    "幼年 · 卢比（首颗 10 卢比）": R(None, ["幼年", "首颗 10 卢比"]),
    "幼年 · 夜晚 18:00-21:00 · 10 卢比/次": R(None, ["幼年", "夜晚 18:00-21:00", "10 卢比/次"]),
    "幼年 · 夜晚 · 真实之镜 · 10 卢比": R("lens", ["幼年", "夜晚", "10 卢比"]),
    "幼年夜晚 18:00-21:00 · 卢比若干": R(None, ["幼年", "夜晚 18:00-21:00", "卢比若干"]),
    "卢比若干（30 卢比/局）": R(None, ["30 卢比/局"]),
    "卓拉领地": R(None, ["抵达卓拉领地"]),
    "幼年 + 魂之神殿": R(None, ["幼年进入魂之神殿"]),
    "幼年需停住滚动鼓隆打开店门 / 成年直接营业": R(None, ["幼年需停住滚动鼓隆"]),
    "露朵的信": R(None, ["需持有露朵的信"]),
    "奇怪蘑菇（大鼓隆剑交易链）": R(None, ["大鼓隆剑交易链：奇怪蘑菇"]),
    "建议耐火服（或快进快出）": R(None, ["推荐耐火服（或快进快出）"]),
    "太阳之歌（推荐）": R(None, ["推荐太阳之歌切昼夜"]),
    "推荐成年完成丹培赛跑后顺路拿": R(None, ["推荐成年完成丹培赛跑后顺路拿"]),
    "咕咕鸡（幼年）": R(None, ["需借用咕咕鸡"]),
    "幼年先教，成年后用同一曲调": R(None, ["幼年先教稻草人，成年再奏"]),
    "咕咕鸡（幼年）或 钩索（成年）": R({"byEra": {"child": None, "adult": HOOK}}, ["幼年可借咕咕鸡滑翔"]),
    "成年（推荐先拿钩索，可用长靴加速）": R(None, ["成年", "推荐先拿钩索"]),
    "30 卢比/局 / [[KI-002|炸弹袋]]": R(None, ["30 卢比/局", "或拥有炸弹袋"]),
    "炸弹（或炸弹花）": R(None, ["可用炸弹袋或场内炸弹花"]),
    "炸弹（或幼年多东哥自爆）": R(None, ["可用炸弹袋或场内炸弹花/多东哥自爆"]),
    "炸弹袋 / 炸弹花 · 德库盾或海利亚盾": R(SHIELD, ["可用炸弹袋或场内炸弹花"]),
    "炸弹袋（或多东哥洞窟炸弹花） · 德库木棒": R("deku_stick", ["可用炸弹袋或场内炸弹花"]),
    "德库木棒若干": R("deku_stick", []),
    "[[mask-truth|获取真实面具]] / 陶笛演奏": R({"any": ["mask_truth", "ocarina_fairy", "ocarina_time"]}, ["戴真实面具读传闻，或吹陶笛触发"]),
    "[[song-storms|暴风雨之歌]]": R("song_storms", []),
    "[[song-sun|太阳之歌]]": R("song_sun", []),
    "[[song-storms|暴风雨之歌]] / [[KI-001|真实之镜]]": R({"any": ["song_storms", "lens"]}, []),
    "[[song-storms|暴风雨之歌]] / [[song-time|时之歌]]": R({"any": ["song_storms", "song_time"]}, []),
    "[[song-storms|暴风雨之歌]] / 炸弹": R({"any": ["song_storms", "bomb_bag", "bombchu"]}, []),
    "[[song-time|时之歌]] / 炸弹": R({"any": ["song_time", "bomb_bag", "bombchu"]}, []),
    "幼年林克 / [[song-storms|暴风雨之歌]] / 炸弹": R(None, ["幼年可进", "或用暴风雨之歌/炸弹"]),
    "幼年林克 / 炸弹": R(None, ["幼年可进", "或用炸弹"]),
    "幼年 · 骷髅面具 / 真实面具": R({"any": ["mask_skull", "mask_truth"]}, ["幼年"]),
    "幼年林克 / [[mask-skull|骷髅面具]] / [[mask-truth|真实面具]]": R(None, ["幼年可直接进入（或戴面具）"]),
    "回旋镖": R("boomerang", []),
    "钩索": R(HOOK, []),
    "长钩索": R("longshot", []),
    "钩索 / 长钩索": R(HOOK, []),
    "长钩索 / 钩索": R(HOOK, []),
    "长钩索或伊波娜过桥": R({"any": ["longshot", "epona"]}, ["成年"]),
    "长钩索或过河道具": R("longshot", ["或用其他过河方式"]),
    "长钩索（或魔法豆）": R({"any": ["longshot", "magic_bean"]}, ["成年"]),
    "成年（长钩索/伊波娜过断桥）": R({"any": ["longshot", "epona"]}, ["成年"]),
    "搭山顶猫头鹰 或 长钩索": R({"byEra": {"child": None, "adult": "longshot"}}, ["幼年可搭山顶猫头鹰"]),
    "妖精弹弓": R("slingshot", []),
    "弹弓": R("slingshot", []),
    "弹弓或回旋镖": R({"any": ["slingshot", "boomerang"]}, []),
    "妖精弹弓或回旋镖": R({"any": ["slingshot", "boomerang"]}, []),
    "回旋镖或弹弓": R({"any": ["boomerang", "slingshot"]}, []),
    "回旋镖或钩索": R({"byEra": {"child": "boomerang", "adult": HOOK}}, []),
    "钩索（或回旋镖）": R({"byEra": {"child": "boomerang", "adult": HOOK}}, []),
    "妖精弹弓 · 德库木棒（推荐）": R("slingshot", ["推荐德库木棒"]),
    "妖精弹弓 · 鼓隆手环": R({"all": ["slingshot", "goron_bracelet"]}, []),
    "幼年 · 妖精弹弓 · 20 卢比": R("slingshot", ["幼年", "20 卢比"]),
    "魔法豆": R("magic_bean", []),
    "魔法豆（首颗 10 卢比）": R("magic_bean", ["首颗 10 卢比"]),
    "魔法豆（幼年种）": R("magic_bean", ["需幼年提前种下"]),
    "魔法豆（幼年种） · 火之波丽露舞曲": R({"all": ["magic_bean", "song_bolero"]}, ["需幼年提前种下"]),
    "魔法豆（幼年种） · 钩索": R({"all": ["magic_bean", HOOK]}, ["需幼年提前种下"]),
    "魔法豆（幼年种） · 魂之慰灵曲": R({"all": ["magic_bean", "song_requiem"]}, ["需幼年提前种下"]),
    "空瓶装虫": R("bottle", ["需在瓶内装虫"]),
    "咕咕鸡 · 空瓶装虫": R("bottle", ["需借咕咕鸡", "需在瓶内装虫"]),
    "稻草人之歌 · 钩索": R({"all": ["song_scarecrow", HOOK]}, []),
    "稻草人之歌 · 长钩索": R({"all": ["song_scarecrow", "longshot"]}, []),
    "成年 · 稻草人之歌 · 钩索": R({"all": ["song_scarecrow", HOOK]}, ["成年"]),
    "炸弹": R(BOMB, []),
    "炸弹 / 百万吨大锤": R({"any": ["bomb_bag", "bombchu", "hammer"]}, []),
    "炸弹 / 百万吨大锤 / 10 卢比": R({"any": ["bomb_bag", "bombchu", "hammer"]}, ["10 卢比"]),
    "炸弹 / 百万吨大锤 / 40 卢比": R({"any": ["bomb_bag", "bombchu", "hammer"]}, ["40 卢比"]),
    "炸弹 / 百万吨大锤 / [[song-epona|伊波娜之歌]]": R({"any": ["bomb_bag", "bombchu", "hammer", "song_epona"]}, []),
    "炸弹 / 百万吨大锤 / 火系手段": R({"any": ["bomb_bag", "bombchu", "hammer", "dins_fire", "fire_arrow"]}, []),
    "炸弹 / 百万吨大锤 / 铁靴或金色鳞片": R({"all": [{"any": ["bomb_bag", "bombchu", "hammer"]}, {"any": ["iron_boots", "gold_scale"]}]}, []),
    "炸弹 / 银手套": R({"any": ["bomb_bag", "bombchu", "silver_gauntlets"]}, []),
    "银手套 / 炸弹": R({"any": ["silver_gauntlets", "bomb_bag", "bombchu"]}, []),
    "炸弹 · 钩索": R({"all": [BOMB, HOOK]}, []),
    "炸弹 · 回旋镖或钩索": R({"all": [BOMB, {"byEra": {"child": "boomerang", "adult": HOOK}}]}, []),
    "炸弹 · 火焰（迪荧之火/木棒） · 回旋镖或钩索": R({"all": [BOMB, {"any": ["dins_fire", "fire_arrow", "deku_stick"]}, {"byEra": {"child": "boomerang", "adult": HOOK}}]}, []),
    "炸弹 · 重铁靴或金色鳞片": R({"all": [BOMB, {"any": ["iron_boots", "gold_scale"]}]}, []),
    "炸弹（或万吨锤） · 100 卢比 · 盾牌": R({"all": [{"any": ["bomb_bag", "bombchu", "hammer"]}, SHIELD]}, ["100 卢比"]),
    "炸弹 · 塞尔达摇篮曲 · 25 卢比": R({"all": [BOMB, "song_zelda"]}, ["25 卢比"]),
    "炸弹 · 塞尔达摇篮曲 · 50 卢比": R({"all": [BOMB, "song_zelda"]}, ["50 卢比"]),
    "炸弹 · 塞尔达摇篮曲 · 100 卢比": R({"all": [BOMB, "song_zelda"]}, ["100 卢比"]),
    "炸弹 · 塞尔达摇篮曲 · 300 卢比": R({"all": [BOMB, "song_zelda"]}, ["300 卢比"]),
    "百万吨大锤": R("hammer", []),
    "百万吨大锤 · 塞尔达摇篮曲 · 200 卢比": R({"all": ["hammer", "song_zelda"]}, ["200 卢比"]),
    "百万吨大锤 · 耐火服（鼓隆服）": R({"all": ["hammer", "goron_tunic"]}, []),
    "真实之镜": R("lens", []),
    "真实之镜 · 小钥匙": R("lens", ["需迷宫小钥匙"]),
    "真实之镜 · 回旋镖": R({"all": ["lens", "boomerang"]}, []),
    "真实之镜 · 浮空靴": R({"all": ["lens", "hover_boots"]}, []),
    "真实之镜 · 长钩索": R({"all": ["lens", "longshot"]}, []),
    "真实之镜 · 妖精之弓 · 浮空靴（推荐）": R({"all": ["lens", "bow"]}, ["推荐浮空靴"]),
    "真实之镜（推荐） · 浮空靴": R("hover_boots", ["推荐真实之镜"]),
    "真实之镜（井底取得） · 10 卢比 · 夜晚": R("lens", ["10 卢比", "夜晚"]),
    "银手套 · 长钩索 · 真实之镜（推荐）": R({"all": ["silver_gauntlets", "longshot"]}, ["推荐真实之镜"]),
    "长钩索 · 真实之镜（推荐）": R("longshot", ["推荐真实之镜"]),
    "真实面具": R("mask_truth", []),
    "重铁靴 · 长钩索": R({"all": ["iron_boots", "longshot"]}, []),
    "长钩索 · 重铁靴": R({"all": ["longshot", "iron_boots"]}, []),
    "重铁靴 · 炸弹": R({"all": ["iron_boots", BOMB]}, []),
    "重铁靴 · 钩索": R({"all": ["iron_boots", HOOK]}, []),
    "重铁靴 · 卓拉服（推荐）": R("iron_boots", ["推荐卓拉服"]),
    "金色鳞片（钓鱼池）": R("gold_scale", []),
    "金手套 · 大人钱包（500） · 塞尔达摇篮曲 · 500 卢比": R({"all": ["golden_gauntlets", "wallet_adult", "song_zelda"]}, ["500 卢比"]),
    "镜盾 · 长钩索": R({"all": ["mirror_shield", "longshot"]}, []),
    "蓝色火焰 · 钩索": R(HOOK, ["需用空瓶取蓝色火焰"]),
    "钩索 · 妖精之弓": R({"all": [HOOK, "bow"]}, []),
    "钩索 或 妖精之弓": R({"any": ["hookshot", "longshot", "bow"]}, []),
    "妖精之弓 / 钩索": R({"any": ["bow", "hookshot", "longshot"]}, []),
    "钩索 · 妖精之弓（推荐）": R(HOOK, ["推荐妖精之弓"]),
    "弓": R("bow", []),
    "弓 + 伊波娜": R({"all": ["bow", "epona"]}, ["成年"]),
    "弓 + 真实眼镜": R({"all": ["bow", "lens"]}, ["成年"]),
    "妖精之弓 · 大师之剑": R({"all": ["bow", "master_sword"]}, ["成年"]),
    "成年 · 妖精之弓 · 20 卢比": R("bow", ["成年", "20 卢比"]),
    "成年 · 伊波娜 · 妖精之弓 · 空瓶": R({"all": ["epona", "bow", "bottle"]}, ["成年"]),
    "成年 · 弓 + 伊波娜 + 空瓶": R({"all": ["bow", "epona", "bottle"]}, ["成年"]),
    "格鲁德许可证 · 伊波娜 · 妖精之弓 · 30 卢比": R({"all": ["gerudo_pass", "epona", "bow"]}, ["成年", "30 卢比"]),
    "格鲁德许可证 · 长钩索": R({"all": ["gerudo_pass", "longshot"]}, ["成年"]),
    "格鲁德许可证 · 30 卢比（重制版） · 推荐拿齐成年道具": R("gerudo_pass", ["成年", "30 卢比", "推荐拿齐成年道具"]),
    "成年 + 伊波娜之歌": R("song_epona", ["成年"]),
    "成年 · 伊波娜之歌 · 10~50 卢比": R("song_epona", ["成年", "10~50 卢比"]),
    "先取得妖精之笛": R(OCARINA, []),
    "妖精之笛 / 时之笛": R(OCARINA, []),
    "幼年 · 妖精之笛/时之笛": R(OCARINA, ["幼年"]),
    "6 首非传送曲": R(NON_WARP_6, []),
    "幼年 · 6 首非传送曲": R(NON_WARP_6, ["幼年"]),
    "塞尔达摇篮曲": R("song_zelda", []),
    "莎莉亚之歌": R("song_saria", []),
    "时之歌": R("song_time", []),
    "时之歌 · 长钩索": R({"all": ["song_time", "longshot"]}, ["成年"]),
    "暴风雨之歌 · 炸弹 · 回旋镖": R({"all": ["song_storms", BOMB, "boomerang"]}, []),
    "暴风雨之歌（成年风车学完带回幼年）": R("song_storms", ["需成年风车学完带回幼年"]),
    "魂之慰灵曲 · 空瓶装虫": R({"all": ["song_requiem", "bottle"]}, ["需在瓶内装虫"]),
    "100 卢比 · 盾牌": R(SHIELD, ["100 卢比"]),
}


def load_pins() -> list[dict]:
    txt = PINS_JS.read_text(encoding="utf-8")
    m = re.search(r"window\.OOT_PINS_DATA\s*=\s*(\[.*?\]);", txt, re.S)
    if not m:
        raise RuntimeError("Cannot parse window.OOT_PINS_DATA")
    return json.loads(m.group(1))


def load_save_caps() -> set[str]:
    txt = SAVE_FLAGS_JS.read_text(encoding="utf-8")
    sf = json.loads(txt[txt.index('{"version"'):txt.rindex('};') + 1])
    return set(sf.get("capabilities", {}).keys())


def export_icons() -> dict[str, str]:
    from PIL import Image
    ICON_OUT_DIR.mkdir(parents=True, exist_ok=True)
    icon_paths: dict[str, str] = {}
    exported = 0
    total_bytes = 0
    for cid, zh, en, grp, src_name, obtain, show in CAPABILITY_DEFS:
        if src_name is None:
            if grp == "song":
                icon_paths[cid] = "ui/MapIconAi_song.png"
            elif cid == "epona":
                icon_paths[cid] = "ui/MapIconAi_npc.png"
            else:
                icon_paths[cid] = "ui/MapIconAi_item.png"
            continue
        if src_name.startswith("ui:"):
            raw_name = src_name[3:]
            src = ICON_UI_DIR / raw_name
            out_name = Path(raw_name).stem + ".webp"
        else:
            src = ICON_SRC_DIR / src_name
            out_name = Path(src_name).stem + ".webp"
        if not src.exists():
            raise FileNotFoundError(f"Missing source icon: {src}")
        out_path = ICON_OUT_DIR / out_name
        img = Image.open(src).convert("RGBA")
        img.thumbnail((96, 96), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
        canvas.paste(img, ((96 - img.width) // 2, (96 - img.height) // 2), img)
        canvas.save(out_path, "WEBP", quality=88, method=6)
        total_bytes += out_path.stat().st_size
        exported += 1
        icon_paths[cid] = f"ui/items/{out_name}"
    print(f"Exported {exported} item icons to {ICON_OUT_DIR.relative_to(ROOT)} ({total_bytes/1024:.1f} KB)")
    return icon_paths


def validate_dsl(node, valid_caps: set[str], pid: str) -> None:
    if node is None:
        return
    if isinstance(node, str):
        if node not in valid_caps:
            raise RuntimeError(f"[{pid}] Unknown capability code in hardReq: {node!r}")
        return
    if isinstance(node, dict):
        keys = set(node.keys())
        if keys == {"all"} and isinstance(node["all"], list):
            for c in node["all"]:
                validate_dsl(c, valid_caps, pid)
            return
        if keys == {"any"} and isinstance(node["any"], list):
            for c in node["any"]:
                validate_dsl(c, valid_caps, pid)
            return
        if keys == {"byEra"} and isinstance(node["byEra"], dict):
            for ek, ev in node["byEra"].items():
                if ek not in ("child", "adult"):
                    raise RuntimeError(f"[{pid}] Invalid byEra key: {ek!r}")
                validate_dsl(ev, valid_caps, pid)
            return
    raise RuntimeError(f"[{pid}] Invalid DSL node: {node!r}")


def main() -> None:
    pins = load_pins()
    pin_ids = {p["id"] for p in pins}
    save_caps = load_save_caps()
    icon_paths = export_icons()

    capabilities = []
    cap_ids: set[str] = set()
    for cid, zh, en, grp, src_name, obtain, show in CAPABILITY_DEFS:
        if obtain and obtain not in pin_ids:
            raise RuntimeError(f"Capability {cid!r} has invalid obtainPinId: {obtain!r}")
        if cid not in save_caps:
            raise RuntimeError(f"Capability {cid!r} missing from save_flags.js capabilities")
        cap_ids.add(cid)
        capabilities.append({
            "id": cid,
            "zh": zh,
            "en": en,
            "group": grp,
            "icon": icon_paths[cid],
            "obtainPinId": obtain,
            "saveCap": cid,
            "showInPanel": show,
        })

    # Build pinReqs with zero silent fallback
    pin_reqs: dict[str, dict] = {}
    unmapped: list[str] = []
    for p in pins:
        pid = p["id"]
        req_str = (p.get("req") or "").strip()
        if not req_str:
            rule = {"hardReq": None, "softReq": []}
        elif req_str in REQ_MAP:
            rule = {
                "hardReq": REQ_MAP[req_str]["hardReq"],
                "softReq": list(REQ_MAP[req_str]["softReq"]),
            }
        else:
            unmapped.append(f"{pid}: {req_str!r}")
            continue
        validate_dsl(rule["hardReq"], cap_ids, pid)
        pin_reqs[pid] = rule

    if unmapped:
        msg = f"Unmapped req strings ({len(unmapped)}):\n" + "\n".join(unmapped[:25])
        raise RuntimeError(msg)

    # Save source-of-truth JSON
    source_doc = {
        "version": 1,
        "groups": GROUPS,
        "capabilities": capabilities,
        "reqMap": REQ_MAP,
        "pinReqs": pin_reqs,
    }
    OUT_JSON.write_text(json.dumps(source_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Compile runtime JS (omits reqMap to keep payload slim)
    runtime_doc = {
        "version": 1,
        "groups": GROUPS,
        "capabilities": capabilities,
        "pinReqs": pin_reqs,
    }
    OUT_JS.write_text(
        "/* Auto-generated by tools/build_capabilities.py — DO NOT EDIT */\n"
        "(function (window) {\n"
        '  "use strict";\n'
        f"  window.OOT_CAPABILITIES_DATA = {json.dumps(runtime_doc, ensure_ascii=False, separators=(',', ':'))};\n"
        "})(window);\n",
        encoding="utf-8",
    )

    hard_cnt = sum(1 for r in pin_reqs.values() if r["hardReq"] is not None)
    soft_only_cnt = sum(1 for r in pin_reqs.values() if r["hardReq"] is None and r["softReq"])
    free_cnt = sum(1 for r in pin_reqs.values() if r["hardReq"] is None and not r["softReq"])
    print(
        f"Generated {OUT_JSON.relative_to(ROOT)} & {OUT_JS.relative_to(ROOT)}: "
        f"caps={len(capabilities)}, pins={len(pin_reqs)} "
        f"(hardReq={hard_cnt}, softOnly={soft_only_cnt}, free={free_cnt})"
    )


if __name__ == "__main__":
    main()
