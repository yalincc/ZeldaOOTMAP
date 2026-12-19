/* ==========================================================================
   ZeldaOOTMAP · 版本更新公告（面向玩家，按时间倒序）
   维护方式：每次发布新版本时，在数组最前面新增一条对象即可；
   弹窗会自动截取最近 3 条展示，并在玩家首次打开新版本时自动弹出一次。
   写作规范见《开发手册.md》§3.2。
   ========================================================================== */
(function (window) {
  "use strict";

  window.OOT_CHANGELOG = [
    {
      version: "V1.3.0",
      date: "2026-12-19",
      title: "Switch 2 重制版独家全要素上线 & 攻略库四大专题",
      titleEn: "V1.3.0 · Switch 2 Remake Exclusives & 4 Guide Tabs",
      items: [
        "新增 23 处「妖精的思绪」、16 处稻草人召唤点、7 处挤奶奶牛与 15 处商业德库 / 小贩果商贩。",
        "攻略库新增「万魔殿」「妖精的思绪全集」「钓鱼全指南」「小贩果·奶牛·稻草人速查」，支持地图定位。",
        "导入存档可自动同步妖精的思绪、稻草人、万魔殿再战/连战及钓鱼成就。",
        "背包雷达新增「小贩果坚果」，共 60 项官方道具。",
        "任务 NPC 定位更完整：补全波努鲁、音乐叔叔、中鼓隆、咕咕鸡姐姐等 10 名关键任务 NPC 位置。"
      ],
      itemsEn: [
        "Added 23 Fairy's Notes, 16 Scarecrow spots, 7 Cows, and 15 Business Scrubs.",
        "Added 4 guide tabs: Pandemonium, Fairy's Notes, Fishing Guide, and Scrub/Cow/Scarecrow lookup with map jumps.",
        "Save sync now tracks Fairy's Notes, Scarecrows, Pandemonium rematches/Boss Rush, and fishing achievements.",
        "Bag & Radar now includes the Business Scrub Seed (60 official items total).",
        "Added 10 missing quest NPCs including Bonooru, Guru-Guru, Medigoron, and the Cucco Lady."
      ]
    },
    {
      version: "V1.2.0",
      date: "2026-12-19",
      title: "新增背包与能力雷达 & 全量存档同步升级",
      titleEn: "V1.2.0 · Bag & Capability Radar + Expanded Save Sync",
      items: [
        "新增「🎒 背包与雷达」面板：收录 59 项官方道具与曲谱图标。",
        "地图支持「只看当前可拿」，点开详情还能直接跳去获取缺少的道具。",
        "存档模式下支持「假设推演」，临时勾选道具即可预览会解锁哪些收集点。",
        "存档同步新增迷宫宝箱、魔豆软土、猫头鹰像与任务进度，并实时显示当前心数、卢比与魔力值。"
      ],
      itemsEn: [
        "Added the \"🎒 Bag & Radar\" panel with 59 official item and song icons.",
        "Filter the map to \"Available Only\", and click missing requirements in detail cards to jump directly to where to obtain them.",
        "Added \"What-if\" simulation in save mode to preview which collectibles unlock before changing your real save.",
        "Expanded save sync to cover dungeon chests, soft soil beans, owl statues, and quest progress, with live hearts, rupees, and MP stats."
      ]
    },
    {
      version: "V1.1.1",
      date: "2026-12-18",
      title: "图标单勾统一 & 迷宫切层防抖优化",
      titleEn: "V1.1.1 · Unified Checkmarks & Dungeon Floor Hysteresis",
      items: [
        "修复心之碎片、黄金蜘蛛标记完成后出现双对勾的问题，全站统一清晰单勾。",
        "优化迷宫实时定位自动切层体验，减少楼梯与高台边缘反复跳层。"
      ],
      itemsEn: [
        "Fixed duplicate checkmarks on completed Heart Pieces and Gold Skulltulas for a clean unified badge.",
        "Added floor-switch hysteresis for live dungeon tracking to avoid rapid floor flickering on stairs and ledges."
      ]
    },
    {
      version: "V1.1.0",
      date: "2026-12-10",
      title: "网页免安装自动同步 & 跨区导航引导优化",
      titleEn: "V1.1.0 · Auto-Watch Save Sync & Wayfinding Polish",
      items: [
        "网页免安装自动同步，「加载存档」一次，游戏内每次保存自动同步进度。",
        "跨区点位与任务引导优化，支持迷宫自动切层与三层地图联动显示。"
      ],
      itemsEn: [
        "Zero-install auto-sync: select progress.sav once and the map automatically syncs every time you save in-game.",
        "Enhanced cross-area pin & quest wayfinding with automatic dungeon floor switching and 3-layer map sync."
      ]
    },
    {
      version: "V1.0.0",
      date: "2026-11-28",
      title: "正式版上线 · 三层互动地图、60 条任务流程与全收集追踪",
      titleEn: "V1.0.0 Launch · 3-Layer Map, 60 Quests & 100% Tracker",
      items: [
        "三层互动地图：支持「区域地图 / 拓扑图 / 全图」三层缩放联动，覆盖海拉鲁 31 个区域与全部迷宫楼层，可一键切换童年 / 成年时代。",
        "全量收集与官方中文：收录 485 处收集与设施点位（心之碎片、黄金骷髅蜘蛛、迷宫宝箱、秘密洞穴、八卦石等），统一官方简体中文地名与传闻；详情卡支持前置/后续联动跳转与同类翻页。",
        "60 条任务与迷宫攻略：内置主线、支线与 12 篇迷宫流程，选中任务即可在地图上查看编号路线气泡，跨区步骤一键直达，并可单独记录任务进度。",
        "存档同步与实时定位：点击「加载存档」即可直接读取 progress.sav 同步收集进度；搭配 ootnavi-pc 可在 PC 版游玩时自动同步存档并实时追踪林克位置。",
        "体验优化与问题修复：大幅优化手机端地图拖动与双指缩放手感，升级搜索栏支持键盘选择与最近记录，并修复多项显示与交互问题。"
      ],
      itemsEn: [
        "3-Layer Interactive Map: seamlessly switch between Region, Topology, and World views across 31 areas & all dungeon floors, with Child / Adult era filtering.",
        "485 Collectibles & Landmarks: Heart Pieces, Gold Skulltulas, Dungeon Chests, Secret Grottos, Gossip Stones and more, with linked prerequisites and category paging.",
        "60 Quests & Dungeon Guides: main, side, and 12 dungeon walkthroughs with numbered map bubbles, cross-area step jumps, and persistent completion tracking.",
        "Save Sync & Live Navi: load progress.sav directly to sync your progress, or pair with ootnavi-pc for automatic save sync and live Link position tracking.",
        "Polish & Fixes: rebuilt mobile pan & pinch-to-zoom gestures, upgraded search with keyboard navigation & recent history, and fixed various UI issues."
      ]
    }
  ];
})(window);
