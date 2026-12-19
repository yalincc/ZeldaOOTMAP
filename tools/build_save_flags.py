# -*- coding: utf-8 -*-
"""Generate app/data/save_flags.js from official Switch 2 OoT RomFS.

Maps ZeldaOOTMAP pin IDs, quests, capabilities, and player stats to Switch 2
progress.sav identifiers:
  - actor64: 64-bit Banc Actor.Hash (hex string, stored in progress.sav 0xa3db7114 array)
  - gd32:    32-bit MurmurHash3_32(GameDataName, seed=0) (hex string, stored in 0x28..end_table)
  - quests:  questKey -> { gd32?: string[], actor64?: string[], mode?: "any"|"all" }
  - capabilities: capId -> { gd32: string[] }
  - stats:   statKey -> 8-hex gd32 hash string

All gd32 hashes are validated against GameDataList.Product.110.byml.zs when available.

Outputs:
  - app/data/save_flags.js (window.OOT_SAVE_FLAGS)
"""
from __future__ import annotations

import glob
import json
import math
import re
import struct
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.append(str(ROOT / "tools" / "_vendor"))

import byml  # noqa: E402

ROMFS = Path(r"F:\SWITCH2\ZeldaOOT-RomFS")
GDL_PATH = Path(r"F:\SWITCH2\Longshot\LongshotLauncher-data\builds\stable\v3.2.0\romfs\GameData\GameDataList.Product.110.byml.zs")
ZSDICT_PATH = ROOT / "tools" / "zsdict" / "zs.zsdic"
PINS_JS = ROOT / "app" / "data" / "pins_data.js"
QUESTS_JS = ROOT / "app" / "data" / "quests_data.js"
OUT_JS = ROOT / "app" / "data" / "save_flags.js"


def murmur3_32(key: bytes, seed: int = 0) -> int:
    """Nintendo Switch 2 OoT GameData 32-bit MurmurHash3 (seed=0)."""
    c1, c2 = 0xCC9E2D51, 0x1B873593
    h = seed
    nblocks = len(key) // 4
    for i in range(nblocks):
        k = struct.unpack_from("<I", key, i * 4)[0]
        k = (k * c1) & 0xFFFFFFFF
        k = ((k << 15) | (k >> 17)) & 0xFFFFFFFF
        k = (k * c2) & 0xFFFFFFFF
        h ^= k
        h = ((h << 13) | (h >> 19)) & 0xFFFFFFFF
        h = (h * 5 + 0xE6546B64) & 0xFFFFFFFF
    tail = key[nblocks * 4 :]
    k1 = 0
    for i in range(len(tail) - 1, -1, -1):
        k1 = (k1 << 8) | tail[i]
    if tail:
        k1 = (k1 * c1) & 0xFFFFFFFF
        k1 = ((k1 << 15) | (k1 >> 17)) & 0xFFFFFFFF
        k1 = (k1 * c2) & 0xFFFFFFFF
        h ^= k1
    h ^= len(key)
    h ^= h >> 16
    h = (h * 0x85EBCA6B) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 0xC2B2AE35) & 0xFFFFFFFF
    h ^= h >> 16
    return h


def dist3(a: list[float], b: list[float]) -> float:
    return math.sqrt(sum((a[i] - b[i]) ** 2 for i in range(3)))


def load_pins() -> list[dict]:
    txt = PINS_JS.read_text(encoding="utf-8")
    m = re.search(r"window\.OOT_PINS_DATA\s*=\s*(\[.*?\]);", txt, re.S)
    if not m:
        raise RuntimeError("Cannot parse window.OOT_PINS_DATA from pins_data.js")
    return json.loads(m.group(1))


def load_quests() -> list[dict]:
    txt = QUESTS_JS.read_text(encoding="utf-8")
    m = re.search(r"window\.OOT_QUESTS\s*=\s*(\[.*\]);", txt, re.S)
    if not m:
        raise RuntimeError("Cannot parse window.OOT_QUESTS from quests_data.js")
    return json.loads(m.group(1))


def load_valid_gdl_hashes() -> tuple[set[int], set[int]] | tuple[None, None]:
    if not GDL_PATH.exists() or not ZSDICT_PATH.exists():
        return None, None
    from compression import zstd
    dic = zstd.ZstdDict(ZSDICT_PATH.read_bytes())
    raw = zstd.decompress(GDL_PATH.read_bytes(), zstd_dict=dic)
    gdl = byml.Byml(raw).parse()
    h32: set[int] = set()
    h64: set[int] = set()
    for sec_name, lst in gdl.get("Data", {}).items():
        if not isinstance(lst, list):
            continue
        if sec_name == "Bool64bitKey":
            for item in lst:
                if isinstance(item, dict) and "Hash" in item:
                    h64.add(int(item["Hash"]))
        else:
            for item in lst:
                if isinstance(item, dict) and "Hash" in item:
                    h32.add(int(item["Hash"]) & 0xFFFFFFFF)
    return h32, h64


def main() -> None:
    pins = load_pins()
    quests = load_quests()
    pin_by_id = {p["id"]: p for p in pins}
    quest_keys = {q["key"] for q in quests}
    valid_h32, valid_h64 = load_valid_gdl_hashes()
    if valid_h32 is not None:
        print(f"Loaded GameDataList validator: h32={len(valid_h32)}, bool64={len(valid_h64)}")

    actor64: dict[str, list[str]] = {}
    gd32: dict[str, list[str]] = {}
    skipped_gd: list[str] = []

    def is_valid_gd(name: str) -> bool:
        if not name:
            return False
        if valid_h32 is None:
            return True
        return murmur3_32(name.encode("utf-8"), 0) in valid_h32

    def add_actor64(h: int, pid: str) -> None:
        if not h or pid not in pin_by_id:
            return
        k = f"{h:016x}"
        lst = actor64.setdefault(k, [])
        if pid not in lst:
            lst.append(pid)

    def add_gd32(name: str, pid: str) -> None:
        if not name or pid not in pin_by_id:
            return
        if not is_valid_gd(name):
            skipped_gd.append(f"{pid}:{name}")
            return
        h = murmur3_32(name.encode("utf-8"), 0)
        k = f"{h:08x}"
        lst = gd32.setdefault(k, [])
        if pid not in lst:
            lst.append(pid)

    # 1. Scan Banc/*.bcett.byml for Enemy_Skulltula_Gold, Obj_Heart_Piece, Obj_Heart_Container, HidingHoleCover, Enemy_Poe_Big
    skulls: list[tuple[list[float], int, str]] = []
    hearts: list[tuple[list[float], int, str]] = []
    containers: list[tuple[list[float], int, str]] = []
    covers: list[tuple[list[float], int, str]] = []
    poes: list[tuple[list[float], str]] = []
    seen_skull_h: set[int] = set()
    seen_heart_h: set[int] = set()
    seen_cont_h: set[int] = set()
    seen_cov_h: set[int] = set()

    for fn in sorted(glob.glob(str(ROMFS / "Banc" / "*" / "*.bcett.byml"))):
        scene = Path(fn).parent.name
        with open(fn, "rb") as f:
            b = byml.Byml(f.read()).parse()
        for a in b.get("Actors", []):
            g = a.get("Gyaml", "")
            tr = a.get("Translate")
            h = a.get("Hash", 0)
            if not tr:
                continue
            if g == "Enemy_Poe_Big":
                gd_poe = (a.get("Dynamic") or {}).get("PoeBig_IsCleared", "")
                if gd_poe:
                    poes.append((tr, gd_poe))
                continue
            if not h:
                continue
            if g == "Enemy_Skulltula_Gold" and h not in seen_skull_h:
                seen_skull_h.add(h)
                skulls.append((tr, h, scene))
            elif g == "Obj_Heart_Piece" and h not in seen_heart_h:
                seen_heart_h.add(h)
                hearts.append((tr, h, scene))
            elif g == "Obj_Heart_Container" and h not in seen_cont_h:
                seen_cont_h.add(h)
                containers.append((tr, h, scene))
            elif "HidingHoleCover" in g and h not in seen_cov_h:
                seen_cov_h.add(h)
                covers.append((tr, h, scene))

    # Match 100 Gold Skulltulas (exact <2m pass first, then minimum-distance 1-to-1)
    gs_pins = [p for p in pins if p["cat"] == "skull" and p.get("world")]
    used_skulls: set[int] = set()
    unmatched_gs: list[dict] = []
    for p in gs_pins:
        w = p["world"]
        best = min(
            ((i, dist3(w, s[0])) for i, s in enumerate(skulls) if i not in used_skulls),
            key=lambda x: x[1],
            default=None,
        )
        if best and best[1] < 2.0:
            used_skulls.add(best[0])
            add_actor64(skulls[best[0]][1], p["id"])
        else:
            unmatched_gs.append(p)

    for p in unmatched_gs:
        w = p["world"]
        best = min(
            ((i, dist3(w, s[0])) for i, s in enumerate(skulls) if i not in used_skulls),
            key=lambda x: x[1],
            default=None,
        )
        if best:
            used_skulls.add(best[0])
            add_actor64(skulls[best[0]][1], p["id"])

    # 2. Match MapParam.byml CollectHeartAll + Facility
    with open(ROMFS / "Banc" / "BancBasedResource" / "MapParam.byml", "rb") as f:
        mp = byml.Byml(f.read()).parse()

    mp_hearts: list[tuple[list[float], str, int]] = []
    mp_fairies: list[tuple[list[float], str]] = []
    mp_facilities: list[tuple[list[float], str]] = []
    for sc, sd in mp.items():
        for ch in sd.get("CollectHeartAll", []):
            mp_hearts.append((ch["Trans"], ch.get("GameDataHashName", ""), ch.get("ActorHash", 0)))
        for fac in sd.get("Facility", []):
            gd = fac.get("GameDataHashName", "")
            if not gd:
                continue
            if "Dm_FairyFountain_" in gd:
                mp_fairies.append((fac["Trans"], gd))
            else:
                mp_facilities.append((fac["Trans"], gd))

    for p in pins:
        if p["cat"] == "heart" and p.get("world"):
            w = p["world"]
            # Check freestanding Obj_Heart_Piece first
            best_hp = min(((dist3(w, h[0]), h[1]) for h in hearts), key=lambda x: x[0], default=None)
            if best_hp and best_hp[0] < 2.0:
                add_actor64(best_hp[1], p["id"])
                continue
            # Check MapParam CollectHeartAll (GameDataHashName or ActorHash)
            best_mp = min(((dist3(w, m[0]), m[1], m[2]) for m in mp_hearts), key=lambda x: x[0], default=None)
            if best_mp and best_mp[0] < 2.0:
                if best_mp[1]:
                    add_gd32(best_mp[1], p["id"])
                if best_mp[2]:
                    add_actor64(best_mp[2], p["id"])

    # 3. Match Heart Containers (8) & Bosses (8) by dungeon scene name
    cont_by_scene = {c[2]: c[1] for c in containers}
    for p in pins:
        if p["cat"] in ("heartc", "boss") and p.get("map") in cont_by_scene:
            add_actor64(cont_by_scene[p["map"]], p["id"])

    # 4. Match Great Fairies (6), Shops (12), Minigames (15), NPCs, and Grottos (HidingHoleCover)
    for p in pins:
        if not p.get("world"):
            continue
        w = p["world"]
        if p["cat"] == "fairy":
            best_f = min(((dist3(w, f[0]), f[1]) for f in mp_fairies), key=lambda x: x[0], default=None)
            if best_f and best_f[0] < 5.0:
                add_gd32(best_f[1], p["id"])
        elif p["cat"] in ("shop", "minigame", "npc"):
            best_fac = min(((dist3(w, f[0]), f[1]) for f in mp_facilities), key=lambda x: x[0], default=None)
            if best_fac and best_fac[0] < 8.0:
                add_gd32(best_fac[1], p["id"])
        elif p["cat"] == "grotto":
            best_cov = min(((dist3(w, c[0]), c[1]) for c in covers), key=lambda x: x[0], default=None)
            if best_cov and best_cov[0] < 8.0:
                add_actor64(best_cov[1], p["id"])
        elif p["cat"] == "poe":
            best_poe = min(((dist3(w, x[0]), x[1]) for x in poes), key=lambda x: x[0], default=None)
            if best_poe and best_poe[0] < 3.0:
                add_gd32(best_poe[1], p["id"])

    # 5. Curated GameData mappings (Songs, Medallions/Stones, Masks, Upgrades, KeyItems, Bottles, Dungeon)
    curated_gd: dict[str, list[str]] = {
        # Songs (13)
        "song-zelda": ["IsGet.Item_Melody_ZeldaLullaby"],
        "song-epona": ["IsGet.Item_Melody_EponaSong"],
        "song-saria": ["IsGet.Item_Melody_SariaSong"],
        "song-sun": ["IsGet.Item_Melody_SunSong"],
        "song-time": ["IsGet.Item_Melody_TimeSong"],
        "song-storms": ["IsGet.Item_Melody_StormSong"],
        "song-minuet": ["IsGet.Item_Melody_ForestMinuet"],
        "song-bolero": ["IsGet.Item_Melody_FireBolero"],
        "song-serenade": ["IsGet.Item_Melody_WaterSerenade"],
        "song-nocturne": ["IsGet.Item_Melody_ShadowNocturne"],
        "song-requiem": ["IsGet.Item_Melody_SpiritRequiem"],
        "song-prelude": ["IsGet.Item_Melody_LightPrelude"],
        "song-scarecrow": ["IsGet.Item_Melody_ScarecrowSong"],
        # Stones & Medallions (9)
        "medal-emerald": ["IsGet.Item_Stone_Forest"],
        "medal-ruby": ["IsGet.Item_Stone_Fire"],
        "medal-sapphire": ["IsGet.Item_Stone_Water"],
        "medal-light": ["IsGet.Item_Medal_Light"],
        "medal-forest": ["IsGet.Item_Medal_Forest"],
        "medal-fire": ["IsGet.Item_Medal_Fire"],
        "medal-water": ["IsGet.Item_Medal_Water"],
        "medal-shadow": ["IsGet.Item_Medal_Shadow"],
        "medal-spirit": ["IsGet.Item_Medal_Spirit"],
        # Masks (5)
        "mask-keaton": ["IsGet.Armor_Child_Mask_Keaton", "IsGet.Item_Mask_Keaton"],
        "mask-skull": ["IsGet.Armor_Child_Mask_Skull", "IsGet.Item_Mask_Skull"],
        "mask-spooky": ["IsGet.Armor_Child_Mask_Spooky", "IsGet.Item_Mask_Spooky"],
        "mask-bunny": ["IsGet.Armor_Child_Mask_Bunny", "IsGet.Item_Mask_Bunny"],
        "mask-truth": ["IsGet.Armor_Child_Mask_Truth", "IsGet.Item_Mask_Truth"],
        # Upgrades (16)
        "upg-wallet-500": ["IsGet.Item_Wallet_Medium"],
        "upg-wallet-1000": ["IsGet.Item_Wallet_Large"],
        "upg-bombbag-30": ["IsGet.Item_BombBag_Medium"],
        "upg-bombbag-40": ["IsGet.Item_BombBag_Large"],
        "upg-seed-40": ["IsGet.Item_BulletBag_Medium"],
        "upg-seed-50": ["IsGet.Item_BulletBag_Large"],
        "upg-quiver-40": ["IsGet.Item_Quiver_Medium"],
        "upg-quiver-50": ["IsGet.Item_Quiver_Large"],
        "upg-stick-20": ["IsGet.Item_StickBag_Medium"],
        "upg-nut-30": ["IsGet.Item_NutBag_Medium"],
        "upg-nut-40": ["IsGet.Item_NutBag_Large"],
        "upg-scale-silver": ["IsGet.Item_Scale_Silver"],
        "upg-scale-gold": ["IsGet.Item_Scale_Gold"],
        "upg-bracelet": ["IsGet.Armor_Child_Gauntlet_Goron", "IsGet.Item_Gauntlet_Goron"],
        "upg-glove-silver": ["IsGet.Armor_Adult_Gauntlet_Silver", "IsGet.Item_Gauntlet_Silver"],
        "upg-glove-gold": ["IsGet.Armor_Adult_Gauntlet_Gold", "IsGet.Item_Gauntlet_Gold"],
        # Key Items
        "KI-001": ["IsGet.Armor_GlassTruth"],
        "KI-002": ["IsGet.Item_BombBag_Small"],
        "KI-004": ["IsGet.Item_Hammer"],
        "KI-005": ["IsGet.Weapon_Range_Bow"],
        "KI-007": ["IsGet.Armor_Adult_HeavyBoot"],
        "KI-008": ["IsGet.Item_Boomerang"],
        "KI-009": ["IsGet.Weapon_Range_SlingShot"],
        "KI-011": ["IsGet.Armor_Adult_HoverBoot"],
        "KI-014": ["IsGet.Item_Longshot"],
        "ki-stick": ["IsGet.Item_DekuStick"],
        "ki-nut": ["IsGet.Item_DekuNut"],
        "ki-fairy-ocarina": ["IsGet.Item_Ocarina_Fairy"],
        "ki-ocarina-time": ["IsGet.Item_Ocarina_Time"],
        "ki-bombchu": ["IsGet.Item_Bombchu"],
        "ki-bean": ["IsGet.Item_MagicBean"],
        "ki-hookshot": ["IsGet.Item_Hookshot"],
        "ki-fire-arrow": ["IsGet.Item_Arrow_Fire"],
        "ki-ice-arrow": ["IsGet.Item_Arrow_Ice"],
        "ki-light-arrow": ["IsGet.Item_Arrow_Light"],
        # Bottles (3 verified; CatchCucco / FindOutCucco have no verified single completion flag)
        "bottle-ruto": ["IsGet.Item_Bottle_Letter"],
        "bottle-poe": ["HaveTalked_Special.Npc_Hylia_048_BottleShop_Talk_Event5", "IsGet.Item_Bottle_BigPoe"],
        "bottle-potion": ["Market_Item_Bottle_TutorialEvent_Cleared"],
        # Magic Bean Soft Soils (9/10 verified in GameDataList; LostWood stage has no distinct gd flag found)
        "soil-kokiri-shop": ["Gimmick_MagicBeanSoil_KokiriForest"],
        "soil-lostwood-bridge": ["Gimmick_MagicBeanSoil_KokiriForest_LostWood"],
        "soil-zora-river": ["Gimmick_MagicBeanSoil_ZoraRiver"],
        "soil-graveyard-dampe": ["Gimmick_MagicBeanSoil_Graveyard"],
        "soil-dodongo-entrance": ["Gimmick_MagicBeanSoil_DeathMountainTrail"],
        "soil-crater-warp": ["Gimmick_MagicBeanSoil_DeathMountainCrater"],
        "soil-lake-lab": ["Gimmick_MagicBeanSoil_LakeHylia"],
        "soil-gerudo-bridge": ["Gimmick_MagicBeanSoil_GerudoValley"],
        "soil-spirit-entrance": ["Gimmick_MagicBeanSoil_DesertColossus"],
        # Owl Statues / Pandemonium Boss Rush (3 verified)
        "owl-stone": ["DreamBossStage_HaveRecordedTime_BossRush"],
        "owl-silver": ["DreamBossStage_HaveRecordedTime_BossRush_01"],
        "owl-gold": ["DreamBossStage_HaveRecordedTime_BossRush_02"],
        # Dungeon
        "DG-001": ["GerudoTrainingGround_MapIcon_Flag"],
    }
    for pid, names in curated_gd.items():
        for nm in names:
            add_gd32(nm, pid)

    # 6. Match UNIQUE named dungeon TBox events (HavePlayedEvent.<GetEventName>, count==1 across Banc)
    ev_tbox_counts: Counter[str] = Counter()
    ev_tbox_list: list[tuple[str, list[float], str]] = []
    for fn in sorted(glob.glob(str(ROMFS / "Banc" / "*" / "*.bcett.byml"))):
        scene = Path(fn).parent.name
        with open(fn, "rb") as f:
            b = byml.Byml(f.read()).parse()
        for a in b.get("Actors", []):
            if "TBox" not in a.get("Gyaml", ""):
                continue
            ev = (a.get("Dynamic") or {}).get("GetEventName")
            tr = a.get("Translate")
            if ev and tr and is_valid_gd("HavePlayedEvent." + ev):
                ev_tbox_counts[ev] += 1
                ev_tbox_list.append((scene, tr, ev))
    unique_ev_tboxes = [x for x in ev_tbox_list if ev_tbox_counts[x[2]] == 1]
    ch_matched = 0
    for p in pins:
        if p["cat"] == "chest" and p.get("world"):
            best = min(
                ((dist3(p["world"], t[1]), t) for t in unique_ev_tboxes if t[0] == p.get("map")),
                key=lambda x: x[0],
                default=None,
            )
            if best and best[0] < 3.0:
                add_gd32("HavePlayedEvent." + best[1][2], p["id"])
                ch_matched += 1

    # 7. Quest auto-completion mappings (all names validated against GameDataList)
    def gd_hashes(names: list[str]) -> list[str]:
        return [f"{murmur3_32(nm.encode('utf-8'), 0):08x}" for nm in names if is_valid_gd(nm)]

    quest_defs: dict[str, dict] = {
        # Main Quests (verified flags)
        "linkWakesUp": {"gd32": gd_hashes(["IsGet.Weapon_Sword_Kokiri", "IsGet.Weapon_Shield_Deku"]), "mode": "all"},
        "greatDekuTree": {"gd32": gd_hashes(["IsGet.Item_Stone_Forest"])},
        "spiritualStoneOfFire": {"gd32": gd_hashes(["IsGet.Item_Stone_Fire"])},
        "spiritualStoneOfWater": {"gd32": gd_hashes(["IsGet.Item_Stone_Water"])},
        "threeSpiritualStones": {"gd32": gd_hashes(["IsGet.Item_Stone_Forest", "IsGet.Item_Stone_Fire", "IsGet.Item_Stone_Water"]), "mode": "all"},
        "princessOfHyruleCastle": {"gd32": gd_hashes(["IsGet.Item_Melody_ZeldaLullaby"])},
        "malonsFriend": {"gd32": gd_hashes(["IsGet.Item_Melody_EponaSong"])},
        "aSongOfTheRoyalFamily": {"gd32": gd_hashes(["IsGet.Item_Melody_SunSong"])},
        "happyMaskShopkeeper": {"gd32": gd_hashes(["IsGet.Armor_Child_Mask_Truth"])},
        "toTheGreatFairy": {"gd32": gd_hashes(["HavePlayedEvent.Dm_FairyFountain_Din"])},
        "forestTempleMysteries": {"gd32": gd_hashes(["IsGet.Item_Medal_Forest"])},
        "disasterInGoronCity": {"gd32": gd_hashes(["IsGet.Item_Medal_Fire"])},
        "disasterInZoraDomain": {"gd32": gd_hashes(["IsGet.Item_Medal_Water"])},
        "creatureOfDarkness": {"gd32": gd_hashes(["IsGet.Item_Medal_Shadow"])},
        "missingInTheDesert": {"gd32": gd_hashes(["IsGet.Item_Medal_Spirit"])},
        "awakeningTheFiveSages": {"gd32": gd_hashes(["IsGet.Item_Medal_Forest", "IsGet.Item_Medal_Fire", "IsGet.Item_Medal_Water", "IsGet.Item_Medal_Shadow", "IsGet.Item_Medal_Spirit"]), "mode": "all"},
        "stirTheScarecrowsSoul": {"gd32": gd_hashes(["IsGet.Item_Melody_ScarecrowSong"])},
        "brokenWindmillDryWell": {"gd32": gd_hashes(["IsGet.Armor_GlassTruth"])},
        "lightAndDarkness": {"gd32": gd_hashes(["HavePlayedEvent.Dm_FinalBattle_BossOut"])},
        # Side Quests (verified flags)
        "biggoronSwordTrading": {"gd32": gd_hashes(["IsGet.Weapon_Sword_Biggoron"])},
        "giantsKnife": {"gd32": gd_hashes(["IsGet.Weapon_Sword_Giant", "IsGet.Weapon_Sword_BrokenGiant"])},
        "maskTradingChain": {"gd32": gd_hashes(["IsGet.Armor_Child_Mask_Truth"])},
        "bigPoeHunt": {"gd32": gd_hashes(["HaveTalked_Special.Npc_Hylia_048_BottleShop_Talk_Event5"])},
        "gerudoProvingGrounds": {"gd32": gd_hashes(["IsGet.Item_Arrow_Ice"])},
        "bottlesCollection": {"gd32": gd_hashes(["IsGet.Item_Bottle_Letter", "Market_Item_Bottle_TutorialEvent_Cleared", "HaveTalked_Special.Npc_Hylia_048_BottleShop_Talk_Event5"]), "mode": "all"},
        "ingoHorseRaces": {"gd32": gd_hashes(["HavePlayedEvent.Dm_LonLon_0040"])},
        "hallOfFallenFoes": {"gd32": gd_hashes(["DreamBossStage_HaveRecordedTime_BossRush_02"])},
        # Dungeons (12)
        "dekuTree": {"actor64": [f"{cont_by_scene['InsideTheDekuTree']:016x}"]} if "InsideTheDekuTree" in cont_by_scene else {"gd32": gd_hashes(["IsGet.Item_Stone_Forest"])},
        "dodongoCavern": {"actor64": [f"{cont_by_scene['DodongoCavern']:016x}"]} if "DodongoCavern" in cont_by_scene else {"gd32": gd_hashes(["IsGet.Item_Stone_Fire"])},
        "jabuJabusBelly": {"actor64": [f"{cont_by_scene['InsideJabuJabuBelly']:016x}"]} if "InsideJabuJabuBelly" in cont_by_scene else {"gd32": gd_hashes(["IsGet.Item_Stone_Water"])},
        "templeOfTime": {"gd32": gd_hashes(["IsGet.Weapon_Sword_Master"])},
        "forestTemple": {"gd32": gd_hashes(["IsGet.Item_Medal_Forest"])},
        "fireTemple": {"gd32": gd_hashes(["IsGet.Item_Medal_Fire"])},
        "iceCavern": {"gd32": gd_hashes(["IsGet.Armor_Adult_HeavyBoot"])},
        "waterTemple": {"gd32": gd_hashes(["IsGet.Item_Medal_Water"])},
        "bottomOfTheWell": {"gd32": gd_hashes(["IsGet.Armor_GlassTruth"])},
        "shadowTemple": {"gd32": gd_hashes(["IsGet.Item_Medal_Shadow"])},
        "spiritTemple": {"gd32": gd_hashes(["IsGet.Item_Medal_Spirit"])},
        "ganonsCastle": {"gd32": gd_hashes(["HavePlayedEvent.Dm_FinalBattle_BossOut"])},
    }
    quests_out: dict[str, dict] = {}
    for qk, qspec in quest_defs.items():
        if qk not in quest_keys:
            continue
        if qspec.get("gd32") or qspec.get("actor64"):
            quests_out[qk] = qspec

    # 8. Standard Capability Profile mappings (validated against GameDataList)
    cap_defs: dict[str, list[str]] = {
        # Core Items
        "slingshot": ["IsGet.Weapon_Range_SlingShot"],
        "boomerang": ["IsGet.Item_Boomerang"],
        "bomb_bag": ["IsGet.Item_BombBag_Small", "IsGet.Item_BombBag_Medium", "IsGet.Item_BombBag_Large"],
        "bombchu": ["IsGet.Item_Bombchu"],
        "bow": ["IsGet.Weapon_Range_Bow"],
        "hookshot": ["IsGet.Item_Hookshot", "IsGet.Item_Longshot"],
        "longshot": ["IsGet.Item_Longshot"],
        "hammer": ["IsGet.Item_Hammer"],
        "lens": ["IsGet.Armor_GlassTruth"],
        "magic_bean": ["IsGet.Item_MagicBean"],
        "deku_stick": ["IsGet.Item_DekuStick"],
        "deku_nut": ["IsGet.Item_DekuNut"],
        "ocarina_fairy": ["IsGet.Item_Ocarina_Fairy"],
        "ocarina_time": ["IsGet.Item_Ocarina_Time"],
        "bottle": ["IsGet.Item_Bottle"],
        # Magic & Arrows
        "magic_meter": ["HavePlayedEvent.Dm_FairyFountain_Din"],
        "dins_fire": ["IsGet.Item_DinFire"],
        "farores_wind": ["IsGet.Item_FaroreWind"],
        "nayrus_love": ["IsGet.Item_NayruLove"],
        "fire_arrow": ["IsGet.Item_Arrow_Fire"],
        "ice_arrow": ["IsGet.Item_Arrow_Ice"],
        "light_arrow": ["IsGet.Item_Arrow_Light"],
        # Equipment & Upgrades
        "kokiri_sword": ["IsGet.Weapon_Sword_Kokiri"],
        "master_sword": ["IsGet.Weapon_Sword_Master"],
        "biggoron_sword": ["IsGet.Weapon_Sword_Biggoron"],
        "deku_shield": ["IsGet.Weapon_Shield_Deku"],
        "hylian_shield": ["IsGet.Weapon_Shield_Hylian"],
        "mirror_shield": ["IsGet.Weapon_Shield_Mirror"],
        "goron_tunic": ["IsGet.Armor_Adult_Goron"],
        "zora_tunic": ["IsGet.Armor_Adult_Zora"],
        "iron_boots": ["IsGet.Armor_Adult_HeavyBoot"],
        "hover_boots": ["IsGet.Armor_Adult_HoverBoot"],
        "goron_bracelet": ["IsGet.Armor_Child_Gauntlet_Goron", "IsGet.Armor_Adult_Gauntlet_Silver", "IsGet.Armor_Adult_Gauntlet_Gold"],
        "silver_gauntlets": ["IsGet.Armor_Adult_Gauntlet_Silver", "IsGet.Armor_Adult_Gauntlet_Gold"],
        "golden_gauntlets": ["IsGet.Armor_Adult_Gauntlet_Gold"],
        "silver_scale": ["IsGet.Item_Scale_Silver", "IsGet.Item_Scale_Gold"],
        "gold_scale": ["IsGet.Item_Scale_Gold"],
        "wallet_adult": ["IsGet.Item_Wallet_Medium", "IsGet.Item_Wallet_Large"],
        "wallet_giant": ["IsGet.Item_Wallet_Large"],
        # Songs (13)
        "song_zelda": ["IsGet.Item_Melody_ZeldaLullaby"],
        "song_epona": ["IsGet.Item_Melody_EponaSong"],
        "song_saria": ["IsGet.Item_Melody_SariaSong"],
        "song_sun": ["IsGet.Item_Melody_SunSong"],
        "song_time": ["IsGet.Item_Melody_TimeSong"],
        "song_storms": ["IsGet.Item_Melody_StormSong"],
        "song_minuet": ["IsGet.Item_Melody_ForestMinuet"],
        "song_bolero": ["IsGet.Item_Melody_FireBolero"],
        "song_serenade": ["IsGet.Item_Melody_WaterSerenade"],
        "song_nocturne": ["IsGet.Item_Melody_ShadowNocturne"],
        "song_requiem": ["IsGet.Item_Melody_SpiritRequiem"],
        "song_prelude": ["IsGet.Item_Melody_LightPrelude"],
        "song_scarecrow": ["IsGet.Item_Melody_ScarecrowSong"],
        # Masks (5)
        "mask_keaton": ["IsGet.Armor_Child_Mask_Keaton"],
        "mask_skull": ["IsGet.Armor_Child_Mask_Skull"],
        "mask_spooky": ["IsGet.Armor_Child_Mask_Spooky"],
        "mask_bunny": ["IsGet.Armor_Child_Mask_Bunny"],
        "mask_truth": ["IsGet.Armor_Child_Mask_Truth"],
        # Milestones
        "epona": ["HavePlayedEvent.Dm_LonLon_0040"],
        "gerudo_pass": ["IsGet.Item_Token_Gerudo"],
        "scrub_seed": ["IsGet.Item_ScrubBusinessSeed"],
    }
    capabilities_out = {cid: {"gd32": hs} for cid, names in cap_defs.items() if (hs := gd_hashes(names))}

    # 8.5 Switch 2 Remake L1 flags (Fairy Notes, Scarecrows, Cows, Pandemonium, Fishing, Scrub Seed)
    def add_gd(name: str, pin_id: str) -> bool:
        if pin_id not in pin_by_id or not is_valid_gd(name):
            return False
        h = f"{murmur3_32(name.encode('utf-8'), 0):08x}"
        gd32.setdefault(h, [])
        if pin_id not in gd32[h]:
            gd32[h].append(pin_id)
        return True

    remake_l1_path = ROOT / "data" / "romfs_raw" / "remake_l1_data.json"
    remake_out: dict = {"bossRush": {}, "rematches": {}, "dreamWorld": {}, "fishing": {}, "scrubSeed": {}, "fairyNotes": {}, "scarecrows": {}}
    if remake_l1_path.exists():
        rdata = json.loads(remake_l1_path.read_text(encoding="utf-8"))
        # 23 Fairy Notes
        for n in rdata.get("fairyNotes", []):
            if add_gd(n["saveFlag"], n["id"]):
                remake_out["fairyNotes"][n["id"]] = f"{murmur3_32(n['saveFlag'].encode('utf-8'), 0):08x}"
        # 15/16 Scarecrows
        for s in rdata.get("scarecrows", []):
            if s.get("saveFlag") and add_gd(s["saveFlag"], s["id"]):
                remake_out["scarecrows"][s["id"]] = f"{murmur3_32(s['saveFlag'].encode('utf-8'), 0):08x}"
        # Link's House Cow
        add_gd("KokiriForest_IsTalked_Cow", "CW-007")
        add_gd("HavePlayedEvent.Animal_Cow_PushToBottleMilk_LinkHouse", "CW-007")
        # DreamWorld / Pandemonium
        pm = rdata.get("pandemonium", {})
        for br in pm.get("bossRush", []):
            hs = gd_hashes([br["flag"], br["eventFlag"]])
            if hs:
                remake_out["bossRush"][br["id"]] = hs
        for rm in pm.get("rematches", []):
            if is_valid_gd(rm["saveFlag"]):
                remake_out["rematches"][rm["id"]] = f"{murmur3_32(rm['saveFlag'].encode('utf-8'), 0):08x}"
        for k, nm in [("unlocked", pm.get("unlockFlag", "")), ("entered", pm.get("enterFirstFlag", ""))]:
            if nm and is_valid_gd(nm):
                remake_out["dreamWorld"][k] = f"{murmur3_32(nm.encode('utf-8'), 0):08x}"
                if k == "entered":
                    add_gd(nm, "dream-pandemonium")
        # Fishing
        for k, nm in [
            ("sinkingLure", "IsGet.Weapon_SinkingLure"),
            ("heartPiece", "MiniGame_Fishing_GetHeartPiece"),
            ("goldScale", "MiniGame_Fishing_GetGoldScale"),
            ("caughtLoach", "MiniGame_Fishing_IsCatchLoach"),
            ("tookHat", "MiniGame_Fishing_AfterTalkAboutHat"),
        ]:
            if is_valid_gd(nm):
                remake_out["fishing"][k] = f"{murmur3_32(nm.encode('utf-8'), 0):08x}"
        # ScrubBusinessSeed
        for k, nm in [
            ("hasSeed", "IsGet.Item_ScrubBusinessSeed"),
            ("firstTalk", "Enemy_Scrub_Business_Seed_FirstTalk"),
            ("calledOnce", "HavePlayedEvent.Enemy_Scrub_Business_Seed_01"),
        ]:
            if is_valid_gd(nm):
                remake_out["scrubSeed"][k] = f"{murmur3_32(nm.encode('utf-8'), 0):08x}"

    # 9. Player stats hashes (all verified in real progress.sav)
    stats_defs = {
        "life": "PlayerStatus.Life",
        "maxLife": "PlayerStatus.MaxLife",
        "rupees": "PlayerStatus.CurrentRupee",
        "mp": "PlayerStatus.MP",
        "mpMax": "PlayerStatus.MPMax",
        "diveDepth": "PlayerStatus.DiveDepth",
    }
    stats_out = {k: f"{murmur3_32(nm.encode('utf-8'), 0):08x}" for k, nm in stats_defs.items() if is_valid_gd(nm)}

    payload = {
        "version": 3,
        "actor64Count": len(actor64),
        "gd32Count": len(gd32),
        "questCount": len(quests_out),
        "capabilityCount": len(capabilities_out),
        "actor64": actor64,
        "gd32": gd32,
        "quests": quests_out,
        "capabilities": capabilities_out,
        "stats": stats_out,
        "remake": remake_out,
    }
    OUT_JS.write_text(
        "/* Auto-generated by tools/build_save_flags.py — DO NOT EDIT */\n"
        "(function (window) {\n"
        '  "use strict";\n'
        f"  window.OOT_SAVE_FLAGS = {json.dumps(payload, ensure_ascii=False, separators=(',', ':'))};\n"
        "})(window);\n",
        encoding="utf-8",
    )
    mapped_pins = set()
    for lst in actor64.values():
        mapped_pins.update(lst)
    for lst in gd32.values():
        mapped_pins.update(lst)
    print(
        f"Generated {OUT_JS.relative_to(ROOT)}: "
        f"actor64={len(actor64)}, gd32={len(gd32)}, unique_pins={len(mapped_pins)} "
        f"(chests={ch_matched}), quests={len(quests_out)}, capabilities={len(capabilities_out)}, stats={len(stats_out)}"
    )
    if skipped_gd:
        print(f"Skipped {len(skipped_gd)} invalid gd32 names (not in GameDataList):")
        for s in skipped_gd[:20]:
            print("  SKIP:", s)


if __name__ == "__main__":
    main()
