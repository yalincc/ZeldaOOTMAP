# -*- coding: utf-8 -*-
"""Export Switch 2 OoT Remake L1 official RomFS data to data/romfs_raw/remake_l1_data.json.

All entries come strictly from read-only official Switch 2 RomFS files:
  - F:\\SWITCH2\\ZeldaOOT-RomFS\\Banc\\**\\*.bcett.byml
  - F:\\SWITCH2\\ZeldaOOT-RomFS\\Banc\\BancBasedResource\\MapParam.byml
  - data/romfs_raw/cnzh_texts.json (official CNzh MSBT)
  - data/map_projections.json

Outputs:
  - data/romfs_raw/remake_l1_data.json
"""
from __future__ import annotations

import json
import math
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.append(r"e:\WorkSpace\ZeldaOOTMAP\tools\_vendor")

import byml  # noqa: E402

ROMFS = Path(r"F:\SWITCH2\ZeldaOOT-RomFS")
BANC = ROMFS / "Banc"
CNZH_PATH = ROOT / "data" / "romfs_raw" / "cnzh_texts.json"
PROJ_PATH = ROOT / "data" / "map_projections.json"
OUT_PATH = ROOT / "data" / "romfs_raw" / "remake_l1_data.json"

DUNGEON_IDS = {
    "InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly",
    "ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple",
    "SpiritTemple", "IceCavern", "BottomOfTheWell", "GerudoTrainingGround",
    "InsideGanonCastle",
}

AREA_ZH = {
    "HyruleField": "海拉鲁平原",
    "LonLonRanch": "荣蓉牧场",
    "LakeHylia": "海利亚湖畔",
    "KokiriForest": "科奇里森林",
    "LostWood": "迷途森林",
    "SacredForestMeadow": "森之圣域",
    "Market": "海拉鲁城邑",
    "HyruleCastle": "海拉鲁城堡",
    "GanonCastle": "加侬多夫城堡",
    "KakarikoVillage": "卡卡利科村",
    "Graveyard": "墓地",
    "DeathMountainTrail": "死亡之山登山道",
    "DeathMountainCrater": "死亡之山火山口",
    "GoronCity": "鼓隆城",
    "ZoraRiver": "卓拉河",
    "ZoraDomain": "卓拉领地",
    "ZoraFountain": "卓拉喷泉",
    "GerudoValley": "格鲁德之谷",
    "GerudoFortress": "格鲁德要塞",
    "HountedWasteland": "幻影沙漠",
    "DesertColossus": "沙漠巨像",
    "InsideTheDekuTree": "德库树内部",
    "DodongoCavern": "多东哥洞窟",
    "InsideJabuJabuBelly": "加卜加卜大人腹中",
    "ForestTemple": "森之神殿",
    "FireTemple": "火之神殿",
    "WaterTemple": "水之神殿",
    "ShadowTemple": "暗之神殿",
    "SpiritTemple": "魂之神殿",
    "IceCavern": "冰之洞窟",
    "BottomOfTheWell": "井底",
    "GerudoTrainingGround": "格鲁德修练场",
    "InsideGanonCastle": "加侬城内部",
}

ITEM_ZH = {
    "Obj_Heart_Piece": "心之碎片",
    "Obj_Heart_Container": "心之容器",
    "Obj_Heart": "回复心",
    "Shop_Heart_Bundle": "回复心 ×3",
    "Obj_MagicJar_Small": "魔力瓶（小）",
    "Item_Bottle_RedPotion": "红药水",
    "Item_Bottle_GreenPotion": "绿药水",
    "Item_Bottle_Bug": "虫子",
    "Item_ScrubBusinessSeed": "小贩果坚果",
    "Item_StickBag_Medium": "德库木棒袋（20）",
    "Item_NutBag_Medium": "德库坚果袋（30）",
    "Shop_DekuSeedBundle_01": "德库种子 ×30",
    "Shop_DekuSeedBundle_02": "德库种子 ×10",
    "Shop_DekuNutBundle_01": "德库坚果 ×5",
    "Shop_ArrowBundle_01": "箭 ×30",
    "Shop_ArrowBundle_02": "箭 ×10",
    "Shop_BombBundle_01": "炸弹 ×20",
    "Shop_BombBundle_02": "炸弹 ×10",
    "Shop_BombchuBundle_01": "炸弹鼠 ×10",
    "Item_DinFire": "迪荧之火",
    "Item_NayruLove": "娜如之爱",
    "Item_FaroreWind": "花柔之风",
    "Item_Arrow_Fire": "火焰箭",
    "Item_Arrow_Ice": "冰箭",
    "Item_Arrow_Light": "光箭",
    "Item_Longshot": "长钩索",
    "Item_Hammer": "百万吨大锤",
    "Armor_Adult_HoverBoot": "浮空靴",
    "Armor_Adult_HeavyBoot": "重铁靴",
    "Weapon_Sword_Giant": "巨人小刀",
}

# Boss rematch canonical list (order: 8 main bosses, then mid/sub bosses)
REMATCH_LIST = [
    ("Gohma", "甲虫女皇 哥马", "HavePlayedEvent.DreamBossStage_Rematch_Gohma", "3连战 #1"),
    ("Dodongo", "多东哥王", "HavePlayedEvent.DreamBossStage_Rematch_Dodongo", "3连战 #2"),
    ("Barinade", "巴里纳德", "HavePlayedEvent.DreamBossStage_Rematch_Barinade", "3连战 #3"),
    ("PhantomGanon", "幻影加侬", "HavePlayedEvent.DreamBossStage_Rematch_PhantomGanon", "5连战 #1"),
    ("Volvagia", "瓦尔巴吉亚", "HavePlayedEvent.DreamBossStage_Rematch_Volvagia", "5连战 #2"),
    ("Morpha", "摩法", "HavePlayedEvent.DreamBossStage_Rematch_Morpha", "5连战 #3"),
    ("BongoBongo", "邦戈邦戈", "HavePlayedEvent.DreamBossStage_Rematch_BongoBongo", "5连战 #4"),
    ("Twinrova", "双子妖婆", "HavePlayedEvent.DreamBossStage_Rematch_Twinrova", "5连战 #5"),
    ("Ganondorf", "加侬多夫", "HavePlayedEvent.DreamBossStage_Rematch_Ganondorf", "10连战 #9"),
    ("Ganon", "魔兽加侬", "HavePlayedEvent.DreamBossStage_Rematch_Ganon", "10连战 #10"),
    ("BigOcto", "巨型章鱼", "HavePlayedEvent.DreamBossStage_Rematch_BigOcto", "单挑再战"),
    ("DarkLink", "暗黑林克", "HavePlayedEvent.DreamBossStage_Rematch_DarkLink", "单挑再战"),
    ("DeadHand", "死亡之手", "HavePlayedEvent.DreamBossStage_Rematch_DeadHand", "单挑再战"),
    ("Dinolfos", "恐龙战士", "HavePlayedEvent.DreamBossStage_Rematch_Dinolfos", "单挑再战"),
    ("Lizalfos", "蜥蜴战士", "HavePlayedEvent.DreamBossStage_Rematch_Lizalfos", "单挑再战"),
    ("Stalfos", "骷髅战士", "HavePlayedEvent.DreamBossStage_Rematch_Stalfos", "单挑再战"),
    ("StalfosWeak", "骷髅战士（弱）", "HavePlayedEvent.DreamBossStage_Rematch_StalfosWeak", "单挑再战"),
    ("Wolfos", "狼战士", "HavePlayedEvent.DreamBossStage_Rematch_Wolfos", "单挑再战"),
    ("WolfosWhite", "白狼战士", "HavePlayedEvent.DreamBossStage_Rematch_WolfosWhite", "单挑再战"),
    ("GerudoThief", "格鲁德女战士", "HavePlayedEvent.DreamBossStage_Rematch_GerudoThief", "单挑再战"),
    ("IronKnuckleBlack", "黑铁甲武士", "HavePlayedEvent.DreamBossStage_Rematch_IronKnuckleBlack", "单挑再战"),
    ("IronKnuckleWhite", "白铁甲武士", "HavePlayedEvent.DreamBossStage_Rematch_IronKnuckleWhite", "单挑再战"),
    ("Meg", "梅格（幽灵姐妹）", "HavePlayedEvent.DreamBossStage_Rematch_Meg", "单挑再战"),
    ("Naboru", "被洗脑的娜波露", "HavePlayedEvent.DreamBossStage_Rematch_Naboru", "单挑再战"),
]

# Scarecrow spot exact hints & reward links (keyed by (area, near_world_tuple) or GDL)
SCARECROW_META = [
    ("DeathMountainCrater", (29.2, -5.8), "HavePlayedEvent.AppearPierre_DeathMountainCrater_01", "成年火山口西侧断崖（通往火山口高台心之碎片附近）", "[[HP-003|火山口心之碎片]]"),
    ("DeathMountainCrater", (20.7, 12.7), "HavePlayedEvent.AppearPierre_DeathMountainCrater_02", "成年火山口东侧壁崖（通往 [[GS-004|黄金蜘蛛]] 或高台）", "[[GS-004|火山口蜘蛛]]"),
    ("DodongoCavern", (55.6, -14.9), "HavePlayedEvent.AppearPierre_DodongoCavern_01", "多东哥洞窟 1F 大厅东侧高台，召唤皮埃尔钩索飞上取得 [[GS-062|黄金蜘蛛]]", "[[GS-062|稻草人高台蜘蛛]]"),
    ("FireTemple", (41.9, -10.5), "HavePlayedEvent.AppearPierre_FireTemple_01", "火之神殿 5F 平台边缘，吹歌召出皮埃尔前往隐藏顶室取得 [[GS-068|黄金蜘蛛]] / [[GS-069|外墙蜘蛛]]", "[[GS-068|隐藏顶室蜘蛛]]"),
    ("ForestTemple", (41.3, -38.0), "HavePlayedEvent.AppearPierre_ForestTemple_01", "森之神殿中庭北侧高台，召唤皮埃尔捷径上楼", ""),
    ("GerudoFortress", (56.0, -80.0), "HavePlayedEvent.AppearPierre_GerudoFortress_01", "格鲁德要塞北侧屋顶高台，召唤皮埃尔直达屋顶 [[CH-043|宝箱]] 区域", ""),
    ("GerudoTrainingGround", (1.5, -63.1), "HavePlayedEvent.AppearPierre_GerudoTrainingGround_01", "格鲁德修练场北侧机关房，召唤皮埃尔抄近道", ""),
    ("LakeHylia", (-106.1, 472.4), "HavePlayedEvent.AppearPierre_LakeHylia_02", "海利亚湖南岸（波努鲁南侧草坪），成年重奏稻草人之歌验证旋律", "[[song-scarecrow|稻草人之歌]]"),
    ("LakeHylia", (-211.7, 529.6), "HavePlayedEvent.AppearPierre_LakeHylia_03", "海利亚湖西南小岛附近高地，可召唤皮埃尔欣赏风景与练习钩索", ""),
    ("LakeHylia", (-175.3, 417.5), "", "海利亚湖实验室屋顶边缘，召唤皮埃尔可直上屋顶取 [[HP-023|实验室屋顶心之碎片]]", "[[HP-023|实验室屋顶心碎]]"),
    ("SacredForestMeadow", (-11.1, 48.1), "HavePlayedEvent.AppearPierre_SacredForestMeadow_01", "森之圣域迷宫走廊外侧高墙，召唤皮埃尔可从上方快速通行", ""),
    ("ShadowTemple", (106.3, -45.9), "HavePlayedEvent.AppearPierre_ShadowTemple_01", "暗之神殿东侧大厅深坑边缘，召唤皮埃尔越过陷阱", ""),
    ("ShadowTemple", (-157.3, -29.8), "HavePlayedEvent.AppearPierre_ShadowTemple_02", "暗之神殿幽灵船/西侧深渊边缘，召唤皮埃尔辅助定位", ""),
    ("SpiritTemple", (-17.8, -67.4), "HavePlayedEvent.AppearPierre_SpiritTemple_01", "魂之神殿 3F 巨像大厅边缘，召唤皮埃尔钩索前往高台 [[GS-094|黄金蜘蛛]]", "[[GS-094|巨像大厅蜘蛛]]"),
    ("WaterTemple", (-19.0, 11.3), "HavePlayedEvent.AppearPierre_WaterTemple_01", "水之神殿上层大厅高台，召唤皮埃尔可跳过部分调水位步骤", ""),
    ("ZoraFountain", (28.8, -0.5), "HavePlayedEvent.AppearPierre_ZoraFountain_01", "卓拉喷泉东侧冰面高台，召唤皮埃尔辅助移动", ""),
]


def world_to_uv(proj: dict, x: float, z: float) -> tuple[float, float]:
    sc = 1920.0 / proj["captureHeight"]
    px = (proj["origW"] * 0.5 + (x - proj["camX"]) * sc) * (proj["resizedW"] / proj["origW"])
    py = (proj["origH"] * 0.5 + (z - proj["camZ"]) * sc) * (proj["resizedH"] / proj["origH"])
    x0, y0, x1, y1 = proj["crop"]
    return round((px - x0) / (x1 - x0) * 100.0, 2), round((py - y0) / (y1 - y0) * 100.0, 2)


def route_hf(projs: dict, x: float, z: float) -> tuple[str, float, float]:
    for sub in ("LonLonRanch", "LakeHylia"):
        u, v = world_to_uv(projs[sub], x, z)
        if 2.0 <= u <= 98.0 and 2.0 <= v <= 98.0:
            return sub, u, v
    u, v = world_to_uv(projs["HyruleField"], x, z)
    return "HyruleField", u, v


def floor_label(min_floor: int, idx: int) -> str:
    val = min_floor + idx
    if min_floor < 0 and val >= 0:
        val += 1
    return f"B{-val}" if val < 0 else f"{val}F"


def build_floor_resolver(mp: dict):
    """Map (dungeon_id, y_world) -> exact floor label using MapParam TransY."""
    floors_by_d: dict[str, list[tuple[float, str]]] = {}
    for sc, sdata in mp.items():
        if "Floor" not in sdata:
            continue
        lst = []
        min_f = sdata.get("MinFloor", 1)
        for idx, fl in enumerate(sdata["Floor"]):
            trans_y = fl.get("TransY")
            lbl = floor_label(min_f, idx)
            if trans_y is not None:
                lst.append((float(trans_y), lbl))
        if lst:
            floors_by_d[sc] = lst

    def resolve(dungeon_id: str, y_val: float) -> str:
        if dungeon_id == "GerudoTrainingGround":
            return "All"
        lst = floors_by_d.get(dungeon_id, [])
        if not lst:
            return "1F"
        best = min(lst, key=lambda t: abs(t[0] - y_val))
        return best[1]

    return resolve


def main() -> int:
    projs = json.loads(PROJ_PATH.read_text(encoding="utf-8"))
    cnzh = json.loads(CNZH_PATH.read_text(encoding="utf-8"))
    mp = byml.Byml((BANC / "BancBasedResource" / "MapParam.byml").read_bytes()).parse()
    resolve_floor = build_floor_resolver(mp)

    note_texts = cnzh.get("EventFlowMsg/HrlField_Note_00.msbt", {})
    cow_texts = cnzh.get("EventFlowMsg/Animal_Cow.msbt", {})
    dream_texts = cnzh.get("EventFlowMsg/SubEvent_AllBossBattle.msbt", {})
    scrub_dream_texts = cnzh.get("EventFlowMsg/Enemy_Scrub_Business_Dream.msbt", {})

    # 1. Scan all non-DreamWorld Banc files once
    raw_notes: dict[str, list[dict]] = {}
    raw_pierres: list[dict] = []
    raw_cows: list[dict] = []
    raw_scrubs: list[dict] = []
    raw_seed_chests: dict[tuple, dict] = {}
    raw_lures: list[dict] = []
    raw_loach: dict | None = None
    raw_beds: dict[tuple, dict] = {}

    for p in sorted(BANC.rglob("*.bcett.byml")):
        rel = str(p.relative_to(BANC))
        scene = rel.split("\\")[0]
        if scene in ("DreamWorld", "SageRoom", "GameBancParam", "BancBasedResource"):
            continue
        if "Alternative" in p.name:
            continue
        era = "Child" if "_Child_" in p.name else ("Adult" if "_Adult_" in p.name else "Both")
        data = byml.Byml(p.read_bytes()).parse()
        for a in data.get("Actors", []):
            g = a.get("Gyaml", "")
            tr = a.get("Translate", [0.0, 0.0, 0.0])
            x, y, z = float(tr[0]), float(tr[1]), float(tr[2])
            dyn = a.get("Dynamic", {}) or {}
            h = a.get("Hash")

            # Fairy Notes
            if g.startswith("HrlField_Note_"):
                raw_notes.setdefault(g, []).append({
                    "scene": scene, "era": era, "world": [round(x, 2), round(y, 2), round(z, 2)],
                    "hash": h,
                })
            # Scarecrow call spots
            elif g == "Npc_Pierre_CallOcarina":
                raw_pierres.append({
                    "scene": scene, "era": era, "world": [round(x, 2), round(y, 2), round(z, 2)],
                })
            # Cows
            elif g in ("Animal_Cow", "Animal_Cow_GerudoValley", "Animal_Cow_GerudoFortress", "Animal_Cow_LinkHouse"):
                raw_cows.append({
                    "gyaml": g, "scene": scene, "era": era,
                    "world": [round(x, 2), round(y, 2), round(z, 2)],
                })
            # Business Scrubs
            elif g == "Enemy_Scrub_Business":
                items = [dyn.get(f"ScrubBusiness_ShopItemActorName{i}") for i in range(3) if dyn.get(f"ScrubBusiness_ShopItemActorName{i}")]
                raw_scrubs.append({
                    "scene": scene, "era": era, "world": [round(x, 2), round(y, 2), round(z, 2)],
                    "talk": dyn.get("TalkEventName", ""),
                    "items": items,
                    "roomIdx": dyn.get("DefaultDungeonRoomIndex"),
                })
            # Scrub Business Seed Chests
            elif dyn.get("Drop__DropActor") == "Item_ScrubBusinessSeed":
                key = (scene, round(x, 0), round(z, 0))
                if key in raw_seed_chests:
                    if raw_seed_chests[key]["era"] != era:
                        raw_seed_chests[key]["era"] = "Both"
                else:
                    raw_seed_chests[key] = {
                        "scene": scene, "era": era, "world": [round(x, 2), round(y, 2), round(z, 2)],
                        "gyaml": g,
                    }
            # Fishing Sinking Lure & Loach
            elif g == "Obj_SinkingLure" and era == "Child":
                u, v = world_to_uv(projs["LakeHylia"], x, z)
                raw_lures.append({"world": [round(x, 2), round(y, 2), round(z, 2)], "x": u, "y": v})
            elif g == "Animal_Fish_Loach" and era == "Child":
                u, v = world_to_uv(projs["LakeHylia"], x, z)
                raw_loach = {"world": [round(x, 2), round(y, 2), round(z, 2)], "x": u, "y": v}
            # Sleepable Beds (for Pandemonium)
            elif g in ("Obj_Kokiri_Bed_A_01", "Obj_Common_Bed_A_01", "Obj_Kakariko_Bed_A_01", "Obj_HrlCity_Shop_Bed_A_01"):
                key = (scene, round(x, 0), round(z, 0))
                if key not in raw_beds:
                    area, u, v = route_hf(projs, x, z) if scene == "HyruleField" else (scene, *world_to_uv(projs[scene], x, z))
                    raw_beds[key] = {
                        "area": area, "areaZh": AREA_ZH.get(area, area),
                        "world": [round(x, 2), round(y, 2), round(z, 2)], "x": u, "y": v,
                        "gyaml": g,
                    }

    # --- Build Fairy Notes (23 unique numbers) ---
    fairy_notes = []
    for idx, g in enumerate(sorted(raw_notes.keys()), 1):
        num = g.split("_")[-1]
        insts = raw_notes[g]
        eras = {i["era"] for i in insts}
        era = "Both" if ("Both" in eras or len(eras) > 1) else insts[0]["era"]
        # Pick primary instance (first)
        prim = insts[0]
        sc = prim["scene"]
        x, y, z = prim["world"]
        is_dungeon = sc in DUNGEON_IDS
        if sc == "HyruleField":
            area, u, v = route_hf(projs, x, z)
            mp_key, pin_area = "hyrule", area
        elif is_dungeon:
            u, v = world_to_uv(projs[sc], x, z)
            fl = resolve_floor(sc, y)
            mp_key, pin_area = sc, fl
            area = sc
        else:
            u, v = world_to_uv(projs[sc], x, z)
            mp_key, pin_area = "hyrule", sc
            area = sc

        # Official CNzh text
        text = note_texts.get(f"Note_{num}_00", "").replace("\n", " ").strip()
        extra = []
        if num == "12":
            t1 = note_texts.get("Note_12_01", "").replace("\n", " ").strip()
            t2 = note_texts.get("Note_12_02", "").replace("\n", " ").strip()
            if t1: extra.append(f"阶段2（错过）：{t1}")
            if t2: extra.append(f"阶段3（赶走怪物后）：{t2}")
        rumor_full = text + ("\n" + "\n".join(extra) if extra else "")

        note_entry = {
            "id": f"FN-{idx:03d}",
            "num": num,
            "gyaml": g,
            "saveFlag": f"HaveReadHrlField_Note{num}",
            "area": area,
            "areaZh": AREA_ZH.get(area, area),
            "map": mp_key,
            "pinArea": pin_area,
            "era": era,
            "world": prim["world"],
            "x": u,
            "y": v,
            "text": text,
            "rumor": rumor_full,
        }
        fairy_notes.append(note_entry)

    # Helper for scenes without direct projection (GTG -> GerudoFortress entrance, InsideGanonCastle -> GanonCastle)
    def safe_uv(sc_name: str, x: float, y: float, z: float) -> tuple[str, str, str, float, float]:
        if sc_name == "HyruleField":
            a, u, v = route_hf(projs, x, z)
            return a, "hyrule", a, u, v
        if sc_name == "GerudoTrainingGround":
            return "GerudoFortress", "hyrule", "GerudoFortress", 16.5, 62.5
        if sc_name == "InsideGanonCastle":
            return "GanonCastle", "hyrule", "GanonCastle", 50.0, 50.0
        if sc_name in DUNGEON_IDS:
            u, v = world_to_uv(projs[sc_name], x, z)
            return sc_name, sc_name, resolve_floor(sc_name, y), u, v
        u, v = world_to_uv(projs[sc_name], x, z)
        return sc_name, "hyrule", sc_name, u, v

    # --- Build Scarecrow spots (16 unique) ---
    scarecrows = []
    for idx, (area, (wx, wz), save_flag, desc, link_str) in enumerate(SCARECROW_META, 1):
        # Match nearest Banc actor
        best = None
        best_d = 9999.0
        for rp in raw_pierres:
            sc = rp["scene"]
            r_area = route_hf(projs, rp["world"][0], rp["world"][2])[0] if sc == "HyruleField" else sc
            if r_area != area:
                continue
            d = math.hypot(rp["world"][0] - wx, rp["world"][2] - wz)
            if d < best_d:
                best_d = d
                best = rp
        if not best:
            raise RuntimeError(f"Scarecrow spot not matched in Banc: {area} ({wx}, {wz})")
        x, y, z = best["world"]
        mapped_area, mp_key, pin_area, u, v = safe_uv(area, x, y, z)
        scarecrows.append({
            "id": f"SC-{idx:03d}",
            "area": mapped_area,
            "areaZh": AREA_ZH.get(area, area),
            "map": mp_key,
            "pinArea": pin_area,
            "era": "Adult",
            "world": best["world"],
            "x": u,
            "y": v,
            "saveFlag": save_flag,
            "desc": desc,
            "link": link_str,
            "inSubArea": area if area != mapped_area else "",
        })

    # --- Build Cows (7 unique locations) ---
    cow_groups: dict[str, list[dict]] = {}
    for rc in raw_cows:
        sc = rc["scene"]
        x, y, z = rc["world"]
        if sc == "HyruleField":
            area = route_hf(projs, x, z)[0]
        else:
            area = sc
        cow_groups.setdefault(area, []).append(rc)

    COW_NOTES = {
        "LonLonRanch": ("荣蓉牧场牛棚（2 头）", "Both", "牧场牛棚内有 2 头奶牛，对牛吹奏伊波娜之歌即可免费装满荣蓉牛奶。"),
        "HyruleField": ("海拉鲁平原西北蛛网洞奶牛", "Both", "位于海拉鲁平原西北角蛛网洞（[[GR-015|奶牛洞]]）内，炸开洞口进入后吹奏伊波娜之歌取奶。"),
        "KakarikoVillage": ("卡卡利科村英帕家奶牛", "Both", "位于英帕家后方二层栅栏内，需从墓地/屋顶路线或跳跃进入，对牛吹奏伊波娜之歌取奶。"),
        "DeathMountainTrail": ("死亡之山登山道奶牛洞", "Both", "位于登山道秘密洞穴（[[GR-003|奶牛洞]]）内，炸开洞口进入后吹奏伊波娜之歌取奶。"),
        "GerudoValley": ("格鲁德之谷瀑布下牛洞", "Child", "幼年跳下格鲁德之谷瀑布旁的凸台即可见到奶牛，吹奏伊波娜之歌取奶。"),
        "GerudoFortress": ("格鲁德要塞屋顶高台奶牛", "Adult", "成年在格鲁德要塞屋顶区域可找到奶牛，吹奏伊波娜之歌取奶。"),
        "KokiriForest": ("林克家奖品牛（赛马破纪录）", "Adult", "成年在荣蓉牧场环形赛道（[[MG-008|牧场赛马]]）突破 50 秒纪录后，玛蓉会将这头牛送到林克家中！"),
    }
    cows = []
    for idx, area in enumerate(["LonLonRanch", "HyruleField", "KakarikoVillage", "DeathMountainTrail", "GerudoValley", "GerudoFortress", "KokiriForest"], 1):
        grp = cow_groups[area]
        prim = grp[0]
        x, y, z = prim["world"]
        u, v = world_to_uv(projs[area], x, z)
        title, era, desc = COW_NOTES[area]
        cows.append({
            "id": f"CW-{idx:03d}",
            "area": area,
            "areaZh": AREA_ZH.get(area, area),
            "era": era,
            "world": prim["world"],
            "x": u,
            "y": v,
            "count": 2 if area == "LonLonRanch" else 1,
            "title": title,
            "desc": desc,
        })

    # Mask reactions from official Animal_Cow.msbt
    cow_mask_reactions = [
        {"mask": "奇坦面具", "text": cow_texts.get("Mask_01", "").replace("\n", " ").strip()},
        {"mask": "骷髅面具", "text": cow_texts.get("Mask_02", "").replace("\n", " ").strip()},
        {"mask": "恐怖面具", "text": cow_texts.get("Mask_03", "").replace("\n", " ").strip()},
        {"mask": "兔子头箍", "text": cow_texts.get("Mask_04", "").replace("\n", " ").strip()},
        {"mask": "真实面具", "text": cow_texts.get("Mask_05", "").replace("\n", " ").strip()},
    ]

    # --- Build Business Scrubs (deduplicated outside DreamWorld) ---
    scrub_dedup: dict[tuple, dict] = {}
    for rs in raw_scrubs:
        sc = rs["scene"]
        x, y, z = rs["world"]
        key = (sc, round(x, 0), round(z, 0))
        if key in scrub_dedup:
            if scrub_dedup[key]["era"] != rs["era"]:
                scrub_dedup[key]["era"] = "Both"
            # merge items
            for it in rs["items"]:
                if it not in scrub_dedup[key]["items"]:
                    scrub_dedup[key]["items"].append(it)
            continue
        mapped_area, mp_key, pin_area, u, v = safe_uv(sc, x, y, z)
        scrub_dedup[key] = {
            "area": mapped_area, "areaZh": AREA_ZH.get(sc, sc),
            "map": mp_key, "pinArea": pin_area,
            "era": rs["era"], "world": rs["world"], "x": u, "y": v,
            "talk": rs["talk"], "items": list(rs["items"]),
        }

    business_scrubs = []
    for idx, sc in enumerate(sorted(scrub_dedup.values(), key=lambda r: (r["area"], r["talk"])), 1):
        sc["id"] = f"MS-{idx:03d}"
        sc["itemsZh"] = [ITEM_ZH.get(it, it) for it in sc["items"]]
        sc["sellsSeed"] = "Item_ScrubBusinessSeed" in sc["items"]
        business_scrubs.append(sc)

    # --- Build Scrub Business Seed Chests (13 unique) ---
    seed_chests = []
    for idx, ch in enumerate(sorted(raw_seed_chests.values(), key=lambda r: (r["scene"], r["world"][0])), 1):
        sc = ch["scene"]
        x, y, z = ch["world"]
        mapped_area, mp_key, pin_area, u, v = safe_uv(sc, x, y, z)
        seed_chests.append({
            "id": f"SS-{idx:02d}",
            "area": mapped_area, "areaZh": AREA_ZH.get(sc, sc),
            "map": mp_key, "pinArea": pin_area,
            "era": ch["era"], "world": ch["world"], "x": u, "y": v,
            "gyaml": ch["gyaml"],
            "inSubArea": sc if sc != mapped_area else "",
        })

    # --- Build DreamWorld / Pandemonium summary ---
    em = byml.Byml((BANC / "DreamWorld" / "EnemyMuseum_Static.bcett.byml").read_bytes()).parse()
    dict_statues = sorted({a.get("Gyaml", "") for a in em.get("Actors", []) if "Dictionary" in a.get("Gyaml", "")})
    br = byml.Byml((BANC / "DreamWorld" / "BossRushIntervalRoom_Static.bcett.byml").read_bytes()).parse()
    dream_scrub_items = Counter()
    for a in br.get("Actors", []):
        if a.get("Gyaml") == "Enemy_Scrub_Business":
            dyn = a.get("Dynamic", {}) or {}
            for i in range(3):
                it = dyn.get(f"ScrubBusiness_ShopItemActorName{i}")
                if it:
                    dream_scrub_items[ITEM_ZH.get(it, it)] += 1

    pandemonium = {
        "nameZh": "万魔殿",
        "unlockFlag": "HavePlayedEvent.Dm_HrlField_0080",
        "enterFirstFlag": "DreamWorld_EnterFirst",
        "bossRush": [
            {"id": "rush1", "title": "三块精灵石（3连战）", "count": 3, "flag": "Npc_Dream_BossRush_Cleared", "eventFlag": "HavePlayedEvent.DreamBossStage_BossRush_01", "trophy": "林克家奖杯 #1（石像）", "bosses": ["甲虫女皇 哥马", "多东哥王", "巴里纳德"]},
            {"id": "rush2", "title": "五贤者的觉醒（5连战）", "count": 5, "flag": "Npc_Dream_BossRush_Cleared_01", "eventFlag": "HavePlayedEvent.DreamBossStage_BossRush_02", "trophy": "林克家奖杯 #2（银像）", "bosses": ["幻影加侬", "瓦尔巴吉亚", "摩法", "邦戈邦戈", "双子妖婆"]},
            {"id": "rush3", "title": "时之勇者的觉醒～决战（10连战）", "count": 10, "flag": "Npc_Dream_BossRush_Cleared_02", "eventFlag": "HavePlayedEvent.DreamBossStage_BossRush_03", "trophy": "林克家奖杯 #3（金像）", "bosses": ["甲虫女皇 哥马", "多东哥王", "巴里纳德", "幻影加侬", "瓦尔巴吉亚", "摩法", "邦戈邦戈", "双子妖婆", "加侬多夫", "魔兽加侬"]},
        ],
        "rematches": [
            {"id": k, "zh": zh, "saveFlag": sf, "group": grp}
            for k, zh, sf, grp in REMATCH_LIST
        ],
        "museumStatueCount": len(dict_statues),
        "dreamShopItems": [{"name": k, "count": v} for k, v in dream_scrub_items.most_common()],
        "beds": sorted(raw_beds.values(), key=lambda b: (b["area"], b["x"])),
    }

    # --- Output ---
    out = {
        "fairyNotes": fairy_notes,
        "scarecrows": scarecrows,
        "cows": cows,
        "cowMaskReactions": cow_mask_reactions,
        "businessScrubs": business_scrubs,
        "scrubSeedChests": seed_chests,
        "fishing": {
            "sinkingLures": raw_lures,
            "loach": raw_loach,
            "rewards": [
                {"era": "幼年", "size": "50cm+", "reward": "心之碎片（HP-022）"},
                {"era": "成年", "size": "60cm+", "reward": "金色鳞片（upg-scale-gold）"},
                {"era": "特殊", "size": "海拉鲁泥鳅", "reward": "稀罕收藏鱼种（沉水假饵更易吸引）"},
                {"era": "彩蛋", "size": "甩竿勾店主帽子", "reward": "可钓下老板帽子并触发特殊对话"},
            ],
            "tips": [
                "早晨和傍晚鱼更容易咬钩；下雨天鱼也更容易上钩（但池水略浑浊）。",
                "使用沉水假饵在钓鱼池属于违规，钓上 50/60cm 以上鱼也不会发放豪华奖品（但仍可体验钓海拉鲁泥鳅）。",
                "拿到海利亚湖 50cm 心之碎片和 60cm 金色鳞片时，务必使用普通假饵！",
            ],
        },
        "pandemonium": pandemonium,
    }
    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {OUT_PATH}:")
    print(f"  fairyNotes     : {len(fairy_notes)}")
    print(f"  scarecrows     : {len(scarecrows)}")
    print(f"  cows           : {len(cows)}")
    print(f"  businessScrubs : {len(business_scrubs)} (selling seed: {sum(1 for s in business_scrubs if s['sellsSeed'])})")
    print(f"  scrubSeedChests: {len(seed_chests)}")
    print(f"  sinkingLures   : {len(raw_lures)}, loach: {bool(raw_loach)}")
    print(f"  pandemonium    : {len(REMATCH_LIST)} rematches, 3 boss rush, {len(dict_statues)} statues, {len(pandemonium['beds'])} beds")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
