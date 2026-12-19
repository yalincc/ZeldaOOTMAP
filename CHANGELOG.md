# CHANGELOG

> 只追加，不散落成新文件。版本号语义见 `开发手册.md` §3.2。
> 当前状态：**正式版 V1.3.0 & OOTNavi v1.2.1**（`https://oot.yalin.site`）。

## [V1.3.0 & OOTNavi v1.2.1] · 2026-12-19 · Switch 2 重制版独家全要素（L1 ROMFS 真源层）+ 任务缺失 NPC 补全

**新增与增强**
- **重制版 L1 点位与缺失 NPC 补全**（`tools/export_remake_l1_data.py`、`tools/extract_romfs_pins.py`、`data/curated_points.json`）：点位从 `485` 扩至 **`557` 点 / `30` 分类**，新增妖精的思绪（23 条含官方中文正文）、稻草人召唤点（16 处）、奶牛（7 处）、商业德库 / 小贩果（15 处，含 3 处售卖小贩果坚果）、万魔殿入口（折叠收编 3 奖杯 + 林克家奖品牛）及 10 名缺失任务 NPC；修正 `side#28` 官方名「**万魔殿**」，任务点位挂接 **`224 → 238`**。
- **存档同步与能力雷达扩容**（`tools/build_save_flags.py`、`tools/build_capabilities.py`、`app/js/save_sync.js`）：`save_flags.js`（v3）扩至 **`369` 点 / `60` 能力码**（新增 `scrub_seed`）及 `remake` 区块（思绪 23 / 稻草人 15 / 连战 3 / 单挑再战 24 / 钓鱼 5 / 小贩果坚果 3），经实机 `progress.sav` 校验吻合；`capabilities_data.js` 保持 **557/557 点 100% 显式覆盖**（60 官方图标 `187.3 KB`）。
- **攻略库新增 4 个重制版专题 Tab**（`tools/build_guide.py`、`app/guide.html`、`app/js/app.js`）：保留原 4 视图（243 项口径不变），新增「万魔殿 / 妖精的思绪 / 钓鱼全指南（含 5 沉水假饵 + 泥鳅底图）/ 小贩果·奶牛·稻草人」4 个 Tab（`221 KB`），支持 `#tab=` 深链、`?pin=` 回跳地图与双向同步；详情卡附直达链接。

**验收**
- `node --check`、`python tools/verify_all.py` 全 **PASS**；Headless Chrome CDP PC（`1600×950`）与手机（`390×844`）双端实测 0 报错、无溢出。

## [V1.2.0 & OOTNavi v1.2.1] · 2026-12-19 · 背包与能力雷达 + 全量存档同步扩容（已本地 commit，待推送上线）

**新增与增强**
- **存档同步全量扩容**（`tools/build_save_flags.py`、`app/data/save_flags.js`、`app/js/save_sync.js`、`app/js/quests.js`）：接入 `GameDataList` 官方校验，同步范围扩至 **327/485 点位**（含 24 个唯一事件宝箱、9/10 魔豆软土、3/3 猫头鹰像）、**39/60 任务**、**59 项能力码**及 **6 项玩家摘要**（生命 / 卢比 / MP / 潜水深度）。
- **背包与能力雷达**（`tools/build_capabilities.py`、`data/capabilities.json`、`app/data/capabilities_data.js`、`app/js/radar.js`、`app/css/style.css`）：485 点 100% 显式标注 `hardReq`/`softReq`；59 张能力图标全部导出自 Switch 2 官方 RomFS（183.8 KB）；支持「实机手动 / 存档驱动 / 假设推演（What-if）」双模无缝切换、地图压暗红锁、「只看当前可拿」过滤及详情卡缺漏红标点击直跳获取点。
- **OOTNavi 自动同步与定位联动修复**（`ootnavi-gui/save.go`、`app/js/save_sync.js`、`app/js/navi.js`）：`/save` 接口补齐 `gdValues` 返回玩家数值；前端 `pollAutoSave()` 升级为完整同步点位/任务/能力/仪表盘；明确「已连 OOTNavi · 请在桌面端点击开启定位」提示。

**验收**
- `go test -v ./...`、`wails build -clean -s`、`node --check`、`python tools/verify_all.py` 全 **PASS**；`release/OOTNavi-Debug/` 实机联调通过（未 commit / push）。

## [V1.1.1 & OOTNavi v1.2.0] · 2026-12-18 · OOTNavi 极简双模式新 UI + 全量 14 项进度 + 地图单勾与切层防抖

**网页地图 V1.1.1**
- **单勾统一**（`app/js/icons.js`）：修复心之碎片、黄金蜘蛛标记完成后出现双对勾的问题，全站统一清晰单勾。
- **迷宫自动切层防抖**（`app/js/navi.js`）：`detectFloor` 增加 `±1.5m` 高度滞回防抖，减少楼梯与高台边缘反复跳层。

**导航程序 OOTNavi v1.2.0**
- **全新极简双模式界面**（`ootnavi-gui/`）：对齐 Xnavi v4 520×375 像素规范与无边框双模式（标准 / 高级 3 Tab），新增「时之翡翠」「古卷暖金」双主题与 3 档界面缩放（4K 屏自动 `1.2x` 起步，支持 `1.5x` 持久记忆）。
- **全量 14 项存档进度与楼层显示**（`ootnavi-gui/frontend/dist/save_flags.js`）：标准模式单行摘要点击展开全部 14 项分组收集进度（共 290 点），实时位置条同步显示迷宫楼层与时代。
- **增量更新防降级**（`ootnavi-gui/updater.go`）：新增 `compareSemVer` 严格版本号门禁，杜绝同版本/测试版误报更新与降级覆盖。

## [V1.1.0 & OOTNavi v1.1.0] · 2026-12-11 · 存档自动同步 + 适配新版 Longshot + 内置增量更新系统

**网页地图 V1.1.0**
- **网页免安装自动同步**（`app/js/save_sync.js`、`app/index.html`、`app/js/app.js`、`app/css/style.css`）：桌面 Chrome / Edge 点击「加载存档」通过 `File System Access API` 绑定一次 `progress.sav`（IndexedDB 持久化），游戏内每次保存自动静默同步；「⚙ 地图设置」新增独立开关与恢复/解除控制。
- **跨区点位与任务引导优化**（`app/js/navi.js`、`app/data/projections.js`、`app/js/quests.js`）：支持迷宫自动切层、时代同步与区域/拓扑/全图三层联动显示。

**导航程序 OOTNavi v1.1.0**
- **适配最新版 Longshot**（`ootnavi-gui/`、`tools/ootnavi-pc/`）：支持新版拆分进程 `longshot-game.exe` 实时定位，并自动识别新版 `profiles/.../saves/save-work/` 存档目录；拆分为「存档同步（默认开）」与「实时定位（默认关）」双独立开关。
- **内置增量更新系统与发布管线**（`ootnavi-gui/updater.go`、`tools/gen_manifest.py`、`tools/release.ps1`、`tools/release-finish.ps1`、`app/update/manifest.json`）：支持在程序内一键增量更新离线地图与导航程序本体（`sha256` 校验 + `.old` 热替换 + 失败回滚）。

## [未发布] · 2026-11-29 · 导航完善与 OOTNavi v1.0.0 桌面端

**新增与增强**
- **实时定位增强**（`app/js/navi.js`、`app/js/qrcode.js`、`tools/export_projections_js.py`）：导出 10 座迷宫楼层高度并支持 `gy` 自动切层；同步时代切换；三层地图（区域/拓扑/全图）全显林克位置；内置离线二维码扫码；静止时可自由拖动/切图，再次移动自动恢复跟随；`save_sync.js` 支持 `file://` 自动同步 `progress.sav`。
- **点位与任务引导**（`app/js/navi.js`、`app/js/app.js`、`app/js/quests.js`、`app/css/style.css`）：详情卡/任务卡新增「🧭 导航」，支持按时代过滤的跨区 BFS 寻路、传送歌捷径提示、区域图动态引导线与脉冲圈、拓扑图路线高亮、浮动导航条与到达 5m 自动结束。
- **OOTNavi v1.0.0 桌面端**（`ootnavi-gui/`、`tools/ootnavi-pc/`）：新增 Wails v2 无边框暗色新 UI 桌面端，修复僵尸进程导致的退出/重连日志刷屏。

## [V1.0.0] · 2026-11-28 · 正式版上线（含更新公告机制 + 移动端手势重写 + 存档直选/帮助 + 搜索升级）

**修复与重构**
- **移动端三层手势重写**（`app/js/app.js`、`app/css/style.css`）：补齐 `.map-stage` / `.region-board` 的 `touch-action: none` 并移除 `#regionImg` 拖拽滤镜；区域图 / 拓扑图 / 全图统一改用 Pointer Events 多指跟踪（`pointerId` Map + `rAF` 合帧 + 双指中心同步捏合 + 无缝重锚 + `pointercancel` 兜底 + 双指直通缩放），根治手机端拖动中断与双指乱跳。
- **存档同步重构与崩溃修复**（`app/js/save_sync.js`、`app/js/app.js`、`app/index.html`）：修复 `mergeDonePins` / `clearDonePins` 调用 `renderWorldMarkers` 导致的 `ReferenceError`；移除旧占位监听；「加载存档」直接唤起 `progress.sav` 文件选择（去掉中间弹窗，保留拖拽与 `ootnavi-pc` 自动同步），`?` 按钮弹出对齐 TOTKmap 的纯说明「同步存档 · 帮助」弹窗。
- **任务气泡 / 弹窗 / 重叠与细节清零**（`app/js/quests.js`、`app/js/app.js`、`tools/extract_romfs_pins.py`、`data/pin_gateway_overrides.json`）：修复区域图任务气泡误用 `--zoom-inv` 缩小；50 处同坐标多步骤气泡合并胶囊轮切；空白处统一关闭全部浮层且关闭详情卡清 URL `?pin=`；清理重复出入口跳转函数与拓扑图标/窗口缩放/翻页 tooltip/搜索区域名 Bug；18 处未折叠近距重叠点位经管线聚合与微错开后降为 **0**。
- **界面卫生与搜索升级**（`app/index.html`、`app/js/app.js`、`app/css/style.css`）：移除任务下方 `#regionEraNote` 小字行、修正残余旧译名、补齐中英文切换与任务卡实时重绘、清理 `style.css` 约 520 行历史死样式；搜索栏新增 `/` 快捷键、`↑/↓/Enter/Esc` 键盘选择、一键清空与最近 8 条历史记录。

**验收**
- `python tools/verify_all.py` 全项 **PASS**；Headless Chrome CDP PC（`1600×950`）与手机（`390×844`）双端实测 0 报错通过；已提交推送双端（`0aa999e`）。

## [未发布] · 2026-11-28 · 核心攻略扩展 + 详情卡重构 + 60 任务流程 + 侧栏重构与加侬六障示意

**新增与完善**
- **60 条任务与迷宫流程上地图**（`tools/build_quests_data.py` → `app/data/quests_data.js`、`app/js/quests.js`）：汇编 60 条任务（主线 20 / 支线 28 / 迷宫 12）、340 个步骤与 224 处点位挂接，融合 `ChallengeMsg/Info_*.msbt` 官方中文提示；选中任务弹出复用 `.dc-*` 7 行可拖动 `#questCard`（`oot_map_done_quests_v1` 持久化、`‹ › / ← →` 同组翻页），区域图与全图叠加编号步骤气泡与虚线指引，点击跨区步骤直切地图并保留任务卡。
- **侧栏全高三大分类 + 底部互斥双弹窗**：上部 `#regionPanel` 独占全高并恒定预留滚动条槽（`0 px` 横向偏移），「大地图 / 迷宫 / 任务 (`0/48`)」统一折叠且随 `全部 / 童年 / 成年` 实时联动（「主线 / 支线」采用 `14px` 金色可折叠副标题）；底部存档上方放「本区内容」与「全收集进度」互斥向上弹窗（同一无滚动条 `.foot-popup` 外壳，「本区内容」合并为左对齐的「任务 / 收集」二分类，「全收集进度」精简为仅按分类）。
- **底部工具栏与左下角双面板统一**：存档下方三按钮改为 `⚙ 地图设置`、`🧭 定位导航`、`📖 攻略资料库`（当前页跳转 `guide.html`）；「地图设置」与「定位导航」均于地图左下角互斥弹出，与左侧栏对齐暗金玻璃质感、`14px` 标题与 `13px` 列表行距。
- **加侬多夫城堡 A+B 方案与标题攻略入口**：10 座迷宫及加侬多夫城堡标题旁挂 `📖 迷宫攻略` 按钮，海拉鲁城邑标题旁挂 `📖 时之神殿` 按钮；新增 `tools/build_ganon_schematic.py` → 全简体中文 `app/assets/ui/ganon_inside_schematic.webp` 城内六道结界示意层，顶部切换「城外区域 / 城内六道结界（示意）」，室内外步骤联动跳转。
- **36 秘密洞穴精修与 17 闭环链接**：ROMFS 全量核对 `GR-001`–`GR-036` 开启条件与收获，补齐空瓶/钩索/容量升级/大鼓隆跑腿 NPC 双向 `links`。
- **详情卡 TOTKmap 对齐 + 官方中文全提 + 重叠聚合**：`tools/export_cnzh_texts.py` 全量导出 Switch 2 `CNzh.Product.110.sarc` 540 个 MSBT（`21,138` 条文本）与 `37/37` 块八卦石官方传闻；详情卡改 7 行槽位网格与正文内联链接，聚合 `40` 宿主 / `52` 子点位并支持桌面端自由拖动与全类 `#seq` 遍历；`pin_guides.json` 核心点位扩充至 `233` 条，`guide_pin_map.py` 扩展至 `230+` 1 对 1 配对与位置图双向同步。

**验收**
- `python tools/verify_all.py` 全项 **PASS**；Headless Chrome CDP PC（`1600×950`）与手机（`390×844`）双端 E2E 全通过（0 报错）。

## [未发布] · 2026-11-26 · 部署收敛单分支 master + 攻略页并入 app

**变更**
- `tools/build_guide.py` 产出由 `docs/oot100-guide.html` 改为 `app/guide.html`；位置图引用 `../app/assets/` → `assets/`，回跳链接 `../app/index.html` → `index.html`；`app/index.html` 侧栏攻略入口改 `guide.html`。旧页快照（含 97 张位置图）移入 `归档/弃用/旧攻略页-20261126/`。

**修复**
- 线上攻略页 404：EdgeOne 输出目录是 `app`，原页在 `docs/` 根本不在构建产物内。
- EdgeOne 生产分支仍挂 `deploy`（线上 `?v=4`、11-26 新图标 404）：已切至 `master`，`deploy` 分支双端删除。

**验收**
- `verify_all.py` 新增 4 项：攻略页在 `app` 内 / 内部图片无断链 / 无 `../` 越界 / 回跳 `index.html`；全 PASS。

## [未发布] · 2026-11-26 · 实时定位 `ootnavi-pc`（Go 版，适配 Longshot v3.2.0）

**新增**
- `tools/ootnavi-pc/`：Go 单文件定位核心与 `:8766` 同源服务（`winapi.go` / `chain.go` / `tracker.go` / `server.go` / `main.go`、`serve.bat`、`watch.bat`），支持 20Hz 静态链直读 Longshot v3.2.0 坐标、朝向、相机方位与地图名（`scene`/`era`），含 L1 `.bss` 自动漏斗与 `FILE_SHARE_DELETE` 存档锚点兜底、乒乓振荡自愈及 `/oot/` 同源静态托管。
- `app/js/navi.js` & `app/data/projections.js`：接入 `#navBtn` 导航面板、`/pos` 12.5Hz 轮询、`scene` 自动切区与 `?follow=1` 视角跟随；接入官方 `MapIconPlayer_01.png` 箭头、80° 径向渐变相机视野扇形、60fps `requestAnimationFrame` 平滑插值（带静止收敛优化）及 PC/手机双端尺寸分档。

**验收**
- `ootnavi-pc.exe` 实机验证通过（16.1 MB 内存，跨区自动切图与 60fps 跟随/视野正常）；`python tools/verify_all.py` 全 PASS（未 commit / push）。

## [未发布] · 2026-11-25 · 资源瘦身与交互体验优化（第 1 批）

**新增**
- 探索度双列面板：左侧栏底部进度条支持展开「按区域 / 按分类」双列统计，支持点击跳转与 100% 金色高亮。
- 区域地图出入口标注：渲染官方 `MapIconArrow_00.png` 箭头 + 目标地名，点击直接切换相邻区域。
- 详情卡就近弹出：桌面端点击点位后在图标旁四向避让就近弹出；点击画布空白处自动关闭所有浮层卡片。
- 设置面板升级：移入左侧栏底部快捷工具条（`⚙ 设置` / `📖 全收集攻略` / `🎯 校准`），新增「缩放自动换层」开关与 4 项阈值自定义，关闭后全图可放大至 400%。

**优化与修复**
- 资产瘦身：`app/assets/` 从 74.73 MB 降至 **28.68 MB**（165 个冗余 UI 贴图移入 `归档/素材/ui冗余贴图-20261125/`）；23 张官方图标参考整理至 `归档/素材/官方图标参考-AI制图对照/`。
- 全图 400% 锐利化：`.world-pins` 独立出 `.world-canvas` 做 1:1 像素定位，消除放大模糊与 hover 闪烁，印章随缩放微放大。
- 修复从拓扑/全图进入区域时底图未切换的 Bug、切换瞬间底图拉伸变形问题、隐藏 0 点空分类、放大地图点位图标至 `34/30px` 与右下角缩放控件、`⌂` 恢复为当前层默认复位、手机窄图自适应缩放。
- 拓扑图优化：去除全局 `drop-shadow` 滤镜合成开销，增加 `<48%` 远景 LOD 自动隐藏节点内点位。

**数据与文档**
- 新增 `data/romfs_raw/`（提取 `MapParam.json`、`MapIconInfo.json`、`MapMenuInfo.json`、`MapCaptureInfo.json`）、`data/pins_catalog.json`、`docs/图标资产清单与AI制图规范.md`。

## [未发布] · 2026-11-25 · 全能地图 P1–P3（分类树 + 攻略卡 + 485 点）

**新增**
- 分类树 5 组 27 小类：收集 10 / 迷宫 4 / 探索 5 / 设施 4 / 剧情 4；双列侧栏、组级全选/清空/折叠。
- 点位 362 → **485**：Boss 8、勋章 9、歌曲 13、瓶子 5、面具 5、猫头鹰 3、松软土地 10、关键道具 24、主线 NPC 22、升级 16、心之容器 8。
- 详情卡统一「位置 / 怎么拿 / 前置 / 奖励 / 备注 / 坐标+复制」；面具写明买家。
- 宝箱内容清单：`data/chest_contents.json` + `.csv` + `docs/宝箱清单.md`（100 条）。

**工程**
- `data/curated_points.json` 成为人工点位真源；`extract_romfs_pins.py` 合并后重生成 `pins_data.js`（派生 keyitem / heartc、补 drop actor 名、按分类批量写卡片口径）。
- `tools/export_chest_list.py` 一键导出清单；`verify_all.py` 增加关键道具/NPC/升级/心之容器/宝箱清单一致性校验。
- 迷宫浅底图给点位加深色底盘，修金色图标不可辨。

**验收**
- `python tools/verify_all.py` 全 PASS；PC 1360×860 与手机 390×844 实测，console 0 error。
- 本地 commit `ac934bc`（未 push）。

## [未发布] · 2026-11-24 · 双远端 + EdgeOne 上线

**新增**
- GitHub `yalincc/ZeldaOOTMAP` 与 Gitee `yalincc/zeldaootmap` 双远端；`master` 推源码，`deploy` 推线上快照。
- EdgeOne Pages 项目 `zeldaootmap` 关联 Gitee `deploy` 自动构建，输出 `app`，部署成功（33s）。
- 自定义域名 `oot.yalin.site`：DNSPod CNAME 指向 `oot.yalin.site.pages.dnsoe6.com`；已完成归属验证与免费 HTTPS 证书申请。
- `edgeone.json` 为 `assets/js/data/css` 增加一年缓存头。

**工程**
- `docs/部署与发布.md` 记录双分支原因、日常更新、域名证书、回滚与禁止事项。
- `开发手册.md` §3.5 从“发布流程暂缓”改为落地链路；打包/tag/Release 仍需逐次确认。
- `master` 保持 `app/assets` 不入库；`deploy` 分支 `d8ed4d4` 含 388 个资产（74.7MB）。

**验收**
- `https://oot.yalin.site` HTTP/HTTPS 均 200；首屏默认区域图、`style.css` / `app.js` / `pins_data.js` / `regions.js` / `basemap_2400.webp` 全部 200。
- GitHub/Gitee `master` 均为 `04747f3`，`deploy` 均为 `d8ed4d4`。
- EdgeOne 免费 HTTPS 证书已签发生效。

**收尾**
- 两份已完成方案移入 `归档\开发计划\`：三层地图与界面重构、双模式区域地图；BACKLOG 候选池移除已完成项。
- 归档索引、进度、BACKLOG 同步；根目录仍 5 个 md，符合 ≤10 红线。
- 核心技术知识点整理进 Obsidian：`ZeldaOOTMAP-全能地图技术架构`、`ZeldaOOTMAP-EdgeOne双分支部署`。

## [未发布] · 2026-11-24 · 三层地图 P4 收口

**新增**
- 启动默认进入区域图，不再恢复上次视图；`?mode=region|topology|world` 深链保留。
- 手机全图进入即聚焦海拉鲁平原、200% 起步；地图印章/迷宫入口按 `1/zoom` 反向缩放，放大时保持 24–32px 屏幕尺寸；⤢ 一键回到全图总览。
- 滚轮/按钮/双指缩放改为 90ms 缓动，层间仍按 140ms 手势停顿判定；桌面 150%、手机 260% 进拓扑阈值不变。
- 手机图注显示“当前时代区域数+入口数 · 双指缩放 · ⤢ 总览 · 点印章进区域”。

**变更**
- 全图底图由原 `basemap_4608.webp` 导出 `basemap_2400.webp`（2400×1750，q85，1.37MB，体积降约 70%），桌面/手机统一使用；原图保留作重建源。
- 全图图注按当前时代动态统计：成年 20 区域 + 6 入口（海拉鲁城堡与 4 个童年限定迷宫隐藏）、童年 19+5、全部 21+10。
- `verify_all.py` 增加默认区域、三层阈值常量、手机 2.6 阈值、全图 URL 路由 4 项检查。

**验收**
- `verify_all.py` PASS；1600×950 桌面与 390×844 手机实测全图聚焦、印章反缩放、三层缩放换层、点印章进区域均正常。

## [未发布] · 2026-11-24 · 三层地图与无顶栏界面（P1-P3）

**新增**
- 删除顶部整条标题栏；品牌/搜索/区域/拓扑/全图/时代/区域列表/分类/进度进入左栏，视图 tabs 改为同一行三枚。
- 全图层：官方 `basemap_4608.webp`（4608×3360）懒加载；21 个野外区域金色完成度环印章 + 10 个迷宫入口紫色菱形，悬停显示名称与 `已收集/总数`；点印章进区域，双击空白 120px 内进最近区域。
- 三层缩放换层：区域 `≤33%` → 拓扑 `52%`（聚焦当前区域）；拓扑 `≤17%` → 全图 `100%`；全图 `≥150%`（手机 `260%`）→ 拓扑 `100%`（最近区域）；拓扑 `≥200%` → 区域 `100%`（240px 内无节点不触发）；手势停 140ms 判定、换层锁 550ms。
- 拓扑节点卡双击直接进区域。
- 左下角设置面板：隐藏已收集、中/EN、高级校准、版本；右上全收集/校准/隐藏/语言入口移除。
- `verify_all.py` 新增全图锚点 3 项校验（21+10、id 有效、坐标 0-1）。

**变更**
- 桌面侧栏改为覆盖层抽屉（`translateX`），收起/展开地图零位移；全图在侧栏展开时整体右对齐可见区，最西侧印章不被遮挡。
- 全图从静态 `object-fit: contain` 改为可缩放/拖动画布；缩放控件在全图重新显示。
- 区域最小缩放由 55% 降到 28%，为 33% 换层阈值让路。
- 流畅度：全图 4608 大图在进入页面 2.2s 后空闲预热 + `decode()`，首次点“全图”不再临时拉 4.5MB；去掉全图 `filter`（大图缩放时 GPU 合成开销）；三层切换加 180ms 淡入；全图未加载完显示“全图载入中”。

**已知问题**
- ~~手机全图在 390×844 仍是 390×284 总览，印章 24px 偏挤；需移动端聚合/默认聚焦方案（P4）。~~ P4 已改为 200% 聚焦 + 印章反向缩放。
- ~~全图底图 4.5MB 原图首点加载，尚未压多档。~~ P4 已换 2400 宽 1.37MB WebP。

## [未发布] · 2026-11-24 · 形态 C 双模式区域地图

**新增**
- 默认「区域单图」模式：官方区域底图铺满画布，362 点位按真实坐标密集落图，独立相机支持滚轮/双指缩放与拖动。
- 区域列表按「野外 21 / 迷宫 10」分组，显示点位数与迷宫层数；区域列表和 12 类分类都可收起/展开。
- 迷宫楼层条：`全层 / 1F / 2F / 3F / B1 / B2…`，切层只换底图与点位、不重置相机；`0F` 点位自动并入 `1F`。
- 童年/成年时代过滤：仅显示该时代可进入的区域与点位；切时代若当前区域不可用，自动跳到可用区域，不再出现 0 点空图。
- 顶栏「区域地图 / 拓扑导图」分段切换；手机端左下角增加「拓扑导图 / 区域地图」浮动按钮。
- 区域模式 URL 深链：`?mode=region&area=KokiriForest&floor=1F&era=Adult&pin=GS-001`；旧 `?node=` 自动切拓扑。
- 搜索支持区域名与点位跨区跳转（区域模式先开区域/楼层再开详情卡）；搜索结果按当前时代过滤。
- `verify_all.py` 新增 5 项区域校验（31 区域=21+10、野外每时代有底图、迷宫都有 All、点位全部可归属楼层、每区域至少 1 点）。

**变更**
- 区域引擎先内联在 `app/js/app.js`（复用现有筛选/进度/详情/localStorage），未按原计划拆 `view-region.js`，后续可平移。
- 校准、隐藏已收集、标记收集仍共用原逻辑，区域点位与拓扑点位 DOM id 分离（`rpin-` / `pin-`）。

**修复**
- 区域底图误把 `{file,variant}` 对象当文件名（`[object Object]` 破图）→ 取 `item.file`。
- 区域楼层条误用拓扑 `.floor-bar/.floor-btn` 被覆盖成竖条 → 改为 `.region-floor-*`。
- 新样式插在 CSS 顶部被基础/移动端规则覆盖 → 整块移到 `style.css` 末尾。
- 拓扑初始 `focusNode(...,0.52)` 在区域模式也执行，导致手机缩放标签显示 52% → 仅在拓扑模式执行。
- 手机楼层条盖住迷宫标题、详情卡与缩放控件冲突 → 断点内下移楼层条、详情卡改底部面板。

**已知问题**
- 手机顶栏右侧按钮首屏仍被裁（可横滑）；德库树 1F 窄图只占屏幕中间。
- 拓扑模式初始仍聚焦海拉鲁平原 hub，外围节点需手动缩小；是否改全图适配待确认。
- 本轮改动未 commit；`PIN_MAP` 旧 ID 与地图↔攻略进度未打通仍在。

## [V0.1.0] · 未发布 · 2026-11-24 · 工程治理与规范建设

**新增**
- `git` 本地仓库与首版 `.gitignore`（assets / `_vendor` / 归档 / 截图不入库）。
- `data\` 数据工作台：攻略 md 唯一数据源、存档字段字典、地图投影参数。
- `归档\` 5 槽位（开发计划 / 数据 / 备份 / 弃用 / 素材）与 `归档\README.md` 索引。
- 规范文档：`开发手册.md`、`AGENTS.md`、`进度.md`、`docs\backlog\BACKLOG.md`、`docs\UI设计规范.md`、`docs\地图数据与坐标口径.md`。
- `tools\verify_all.py`：数据完整性 / 资源断链 / 页面引用三项最小验收。

**变更**
- 根目录 17 个散件收敛到「规则 + 记录 + 入口」；`tools` 46 个脚本 → 15 个正式管线脚本。
- `docs/OOT-RESOURCES.md` → `docs/资源与外部资料索引.md`；`docs/SAVE_EDITOR_RESEARCH.md` → `docs/存档同步与改档-技术调研.md`。
- `build_guide.py` / `compute_map_projections.py` / `extract_romfs_pins.py` 路径改指 `data\`。

**修复**
- 校准提示条在首页常显（`.calibration-toast` 的 `display:flex` 覆盖 `[hidden]`）。
- `GerudoTrainingGround` 节点底图断链（改指 `assets/maps/dungeon/GerudoTrainingGround_All.webp`）。
- 网页补移动端第一版布局（侧栏抽屉 + 详情卡底部抽屉 + 顶栏换行）。

**已知问题**
- `guide_pin_map.PIN_MAP` 仍用旧点位 ID，重跑攻略会丢 97 张位置图；当前攻略页为 11-23 版本快照。
- `pins_data.js` 362 点与攻略 243 项仅人工配对 97 条，勾选进度不互通。
- 首屏图片资源 105 MB，未 webp 化/懒加载，暂不适合公网。

## 历史（治理前，无版本号记录）

- 2026-11-11 项目启动；官方 romfs 解包、Switch 2 反交错、官方区域/迷宫图解码；四轮返工（详见 `进度.md`）。
- 2026-11-12 存档修改器调研（3,826 字段 / 9 类）。
- 2026-11-13 外部资源索引。
- 2026-11-22 100% 全收集攻略页（243 项 / 14 类）。
- 2026-11-23 攻略四视图（12 阶段 / 6 任务线 / 97 位置图）；ROMFS 362 点位库与 31 张地图投影。
