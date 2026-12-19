/* ==========================================================================
   The Legend of Zelda: Ocarina of Time Topological Mindmap Engine
   思维导图出入口拓扑与连接网络交互引擎
   ========================================================================== */

(function () {
  "use strict";

  // 版本号单一真源：页脚徽章与更新公告由此驱动，不在 index.html 另写一处
  var APP_VERSION = "1.3.0";

  var TOPOLOGY = window.OOT_TOPOLOGY;
  var NODES = TOPOLOGY.nodes;
  var EDGES = TOPOLOGY.edges;
  var DATA_CATS = window.OOT_CATEGORIES || [];
  var CAT_TREE = window.OOT_CAT_TREE || { groups: [] };
  var CATS = (function () {
    var out = [];
    var byId = {};
    (CAT_TREE.groups || []).forEach(function (g) {
      (g.cats || []).forEach(function (c) {
        var cat = {
          id: c.id,
          zh: c.zh || c.id,
          short: c.short || c.zh || c.id,
          en: c.en || c.zh || c.id,
          badge: c.badge || "#d9b45a",
          group: g.id,
          icon: c.icon || null,
          iconDone: c.iconDone || null,
          defOff: !!c.defOff
        };
        out.push(cat);
        byId[cat.id] = cat;
      });
    });
    // 数据里存在、树里没写的分类兜底收进「其他」，避免点位变不可见
    DATA_CATS.forEach(function (dc) {
      var hit = byId[dc.id];
      if (hit) {
        if (dc.badge) hit.badge = dc.badge;
        if (dc.zh && !hit.zh) hit.zh = dc.zh;
        if (dc.en && !hit.en) hit.en = dc.en;
        return;
      }
      var cat = { id: dc.id, zh: dc.zh || dc.id, short: dc.zh || dc.id, en: dc.en || dc.id, badge: dc.badge || "#d9b45a", group: "other", icon: null };
      out.push(cat);
      byId[cat.id] = cat;
    });
    return out;
  })();
  var GROUPS = (CAT_TREE.groups && CAT_TREE.groups.length) ? CAT_TREE.groups.slice() : [{ id: "other", zh: "分类", en: "Categories" }];
  if (CATS.some(function (c) { return c.group === "other"; }) && !GROUPS.some(function (g) { return g.id === "other"; })) {
    GROUPS.push({ id: "other", zh: "其他", en: "Other" });
  }
  var PINS = window.OOT_PINS_DATA || [];
  var COLLECT_CATS = {
    heart: 1, heartc: 1, skull: 1, song: 1, medal: 1,
    bottle: 1, mask: 1, keyitem: 1, upgrade: 1, fairy: 1,
    poe: 1, owl: 1, item: 1
  };
  var QUEST_CATS = { boss: 1, dungeon: 1, minigame: 1, npc: 1, soil: 1 };
  var FACILITY_CATS = { shop: 1, grotto: 1, stone: 1, warp: 1, chest: 1 };
  function isCollectCat(cat) { return !!COLLECT_CATS[cat]; }
  function pinDoneClass(pin) {
    if (!state.donePins[pin.id]) return "";
    return isCollectCat(pin.cat) ? " done" : " visited";
  }
  var REGIONS = (window.OOT_REGIONS && window.OOT_REGIONS.areas) || [];
  var ICONS = window.OOT_ICONS;
  var PIN_BY_ID = {};
  PINS.forEach(function (p) { PIN_BY_ID[p.id] = p; });

  function isPinFoldedIntoHost(pin) {
    if (calState.active || !pin || !pin.hostPinId) return false;
    var host = PIN_BY_ID[pin.hostPinId];
    return !!(host && isPinVisible(host));
  }

  function visibleSubPinCount(pin) {
    if (calState.active || !pin || !Array.isArray(pin.subPins) || !pin.subPins.length) return 0;
    var cnt = 0;
    pin.subPins.forEach(function (sid) {
      var sp = PIN_BY_ID[sid];
      if (sp && isPinVisible(sp)) cnt++;
    });
    return cnt;
  }

  function getPinGroupMembers(pin) {
    var host = (pin.hostPinId && PIN_BY_ID[pin.hostPinId]) ? PIN_BY_ID[pin.hostPinId] : pin;
    var list = [host];
    if (Array.isArray(host.subPins)) {
      host.subPins.forEach(function (sid) {
        var sp = PIN_BY_ID[sid];
        if (sp) list.push(sp);
      });
    }
    return list;
  }

  function getSameCatList(cat, curId) {
    return PINS.filter(function (p) {
      if (p.cat !== cat) return false;
      if (state.hideDone && state.donePins[p.id] && p.id !== curId) return false;
      return true;
    }).sort(function (a, b) {
      return (a.seq || 9999) - (b.seq || 9999);
    });
  }

  var KEY_DONE = "oot_map_done_pins_v3";
  var KEY_LANG = "oot_map_lang";
  var KEY_ERA = "oot_map_era";
  var KEY_HIDE_DONE = "oot_map_hide_done";
  var KEY_AUTO_LEVEL = "oot_map_auto_level";
  var KEY_CUSTOM_COORDS = "oot_map_custom_coords_v2";
  var KEY_VIEW = "oot_map_view";
  var KEY_AREA = "oot_map_area";

  // 计算 object-fit: contain 下底图在卡片内的实际渲染矩形
  function getNodeImageRect(node, imgEl) {
    var iw = (imgEl && imgEl.naturalWidth) || node.imgW || node.w;
    var ih = (imgEl && imgEl.naturalHeight) || node.imgH || node.h;
    var scale = Math.min(node.w / iw, node.h / ih);
    var rw = iw * scale;
    var rh = ih * scale;
    return {
      ox: (node.w - rw) / 2,
      oy: (node.h - rh) / 2,
      rw: rw,
      rh: rh
    };
  }

  function applyOverlayRect(el, rect) {
    if (!el || !rect) return;
    el.style.left = rect.ox + "px";
    el.style.top = rect.oy + "px";
    el.style.width = rect.rw + "px";
    el.style.height = rect.rh + "px";
  }

  // 状态管理
  var state = {
    mode: "region", // region | topology | world
    era: "Child", // Child | Adult | All
    lang: "zh",   // 默认简体中文，支持一键切 EN
    hideDone: false,
    autoLevel: true,
    activeCats: new Set(CATS.map(function (c) { return c.id; })),
    donePins: {},
    selectedPinId: null,

    // 区域模式
    area: "KokiriForest",
    floor: "All",
    regionZoom: 1,
    regionTx: 0,
    regionTy: 0,
    regionDragging: false,
    regionDragMoved: false,
    regionDragStartX: 0,
    regionDragStartY: 0,
    regionCamStartX: 0,
    regionCamStartY: 0,

    // 全图层
    worldZoom: 1,
    worldTx: 0,
    worldTy: 0,
    worldDragging: false,
    worldDragMoved: false,
    worldDragStartX: 0,
    worldDragStartY: 0,
    worldCamStartX: 0,
    worldCamStartY: 0,

    // 三层缩放换层
    levelTimer: null,
    levelLockUntil: 0,
    levelFrom: "",
    levelFocusX: undefined,
    levelFocusY: undefined,

    // 画布与相机
    zoom: 1,
    minZoom: 0.14,
    maxZoom: 2.6,
    tx: 0,
    ty: 0,
    isDragging: false,
    dragMoved: false,
    dragStartX: 0,
    dragStartY: 0,
    camStartX: 0,
    camStartY: 0,

    // 拓扑平移原点偏移
    originOffsetX: 0,
    originOffsetY: 0,
    boardW: 0,
    boardH: 0
  };

  // 点位校准微调状态
  var calState = {
    active: false,
    draggingPin: null,
    targetBox: null
  };

  function toggleCalibrationMode() {
    calState.active = !calState.active;
    document.body.classList.toggle("cal-mode", calState.active);
    var btn = $("btnEditMode");
    if (btn) btn.classList.toggle("on", calState.active);
    var toast = $("calibrationToast");
    if (toast) toast.hidden = !calState.active;
    renderAllPins();
    if (state.selectedPinId && PIN_BY_ID[state.selectedPinId]) {
      selectPin(PIN_BY_ID[state.selectedPinId]);
    }
  }

  function saveCustomPinCoords(id, x, y) {
    try {
      var map = JSON.parse(localStorage.getItem(KEY_CUSTOM_COORDS) || "{}");
      map[id] = { x: x, y: y };
      localStorage.setItem(KEY_CUSTOM_COORDS, JSON.stringify(map));
    } catch (e) {}
  }

  function applyCustomPinCoords() {
    try {
      var map = JSON.parse(localStorage.getItem(KEY_CUSTOM_COORDS) || "{}");
      PINS.forEach(function (p) {
        if (map[p.id]) {
          p.x = map[p.id].x;
          p.y = map[p.id].y;
        }
      });
    } catch (e) {}
  }

  var $ = function (id) { return document.getElementById(id); };

  function initStorage() {
    applyCustomPinCoords();
    try {
      var d = JSON.parse(localStorage.getItem(KEY_DONE) || "{}");
      if (d && typeof d === "object") state.donePins = d;
      var l = localStorage.getItem(KEY_LANG);
      if (l === "en" || l === "zh") state.lang = l;
      var e = localStorage.getItem(KEY_ERA);
      if (e === "All" || e === "Child" || e === "Adult") state.era = e;
      var hd = localStorage.getItem(KEY_HIDE_DONE);
      if (hd !== null) state.hideDone = (hd === "1");
      var al = localStorage.getItem(KEY_AUTO_LEVEL);
      if (al !== null) state.autoLevel = (al === "1");
      var ar = localStorage.getItem(KEY_AREA);
      if (ar) state.area = ar;
    } catch (e) {}
  }

  function saveStorage() {
    try {
      localStorage.setItem(KEY_DONE, JSON.stringify(state.donePins));
      localStorage.setItem(KEY_LANG, state.lang);
      localStorage.setItem(KEY_ERA, state.era);
      localStorage.setItem(KEY_HIDE_DONE, state.hideDone ? "1" : "0");
      localStorage.setItem(KEY_AREA, state.area);
    } catch (e) {}
  }

  // -------------------------------------------------------------
  // 相机与视口缩放平移
  // -------------------------------------------------------------
  var cameraRafPending = false;

  function updateCameraTransform() {
    var board = $("mindmapBoard");
    if (board) {
      board.style.transform = "translate3d(" + state.tx + "px, " + state.ty + "px, 0) scale(" + state.zoom + ")";
      board.classList.toggle("lod-far", state.zoom < 0.48);
    }
  }

  function updateZoomMetrics() {
    document.documentElement.style.setProperty("--zoom-inv", (1 / state.zoom).toFixed(4));
    var zp = $("zoomPercent");
    if (zp) zp.textContent = Math.round(state.zoom * 100) + "%";
  }

  function updateCamera() {
    updateCameraTransform();
    updateZoomMetrics();
  }

  function requestCameraPan() {
    if (cameraRafPending) return;
    cameraRafPending = true;
    requestAnimationFrame(function () {
      updateCameraTransform();
      cameraRafPending = false;
    });
  }

  function fitCamera() {
    var stage = $("mapStage");
    var sw = stage.clientWidth;
    var sh = stage.clientHeight;
    if (!sw || !sh || !state.boardW || !state.boardH) return;

    var s = Math.min(sw / state.boardW, sh / state.boardH) * 0.92;
    state.zoom = s;
    state.tx = (sw - state.boardW * s) / 2;
    state.ty = (sh - state.boardH * s) / 2;
    updateCamera();
  }

  function zoomAt(factor, clientX, clientY) {
    var stage = $("mapStage");
    var rect = stage.getBoundingClientRect();
    var px = (clientX !== undefined ? clientX - rect.left : rect.width / 2);
    var py = (clientY !== undefined ? clientY - rect.top : rect.height / 2);

    var oldZoom = state.zoom;
    var newZoom = Math.max(state.minZoom, Math.min(state.maxZoom, oldZoom * factor));
    if (Math.abs(newZoom - oldZoom) < 0.001) return;

    var wx = (px - state.tx) / oldZoom;
    var wy = (py - state.ty) / oldZoom;

    state.zoom = newZoom;
    state.tx = px - wx * newZoom;
    state.ty = py - wy * newZoom;
    state.levelFocusX = clientX;
    state.levelFocusY = clientY;

    updateCamera();
    if (state.mode === "topology") scheduleLevelCheck();
  }

  // 平滑聚焦到某个节点
  function focusNode(nodeId, targetZoom) {
    var node = NODES.find(function (n) { return n.id === nodeId; });
    if (!node) return;

    var stage = $("mapStage");
    var sw = stage.clientWidth || (window.innerWidth - 320);
    var sh = stage.clientHeight || window.innerHeight;
    var z = targetZoom || 1.1;

    state.zoom = z;
    var centerWorldX = node.x + state.originOffsetX + node.w / 2;
    var centerWorldY = node.y + state.originOffsetY + node.h / 2;

    state.tx = sw / 2 - centerWorldX * z;
    state.ty = sh / 2 - centerWorldY * z;

    updateCamera();
  }

  function bindCameraEvents() {
    var stage = $("mapStage");
    var topoPointers = new Map();
    var topoPinchDist = 0;
    var topoPinchMidX = 0;
    var topoPinchMidY = 0;

    function topoReanchorSingle() {
      var first = topoPointers.values().next().value;
      if (!first) {
        state.isDragging = false;
        return;
      }
      state.isDragging = true;
      state.dragStartX = first.x;
      state.dragStartY = first.y;
      state.camStartX = state.tx;
      state.camStartY = state.ty;
    }

    stage.addEventListener("pointerdown", function (e) {
      if (state.mode !== "topology") return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest(".map-pin") || e.target.closest(".detail-card") || e.target.closest(".zoom-controls") || e.target.closest(".floor-btn") || e.target.closest(".settings-panel") || e.target.closest(".navi-panel") || e.target.closest(".pin-cluster-menu")) return;
      topoPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (stage.setPointerCapture) {
        try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (topoPointers.size === 1) {
        state.dragMoved = false;
        topoReanchorSingle();
      } else if (topoPointers.size === 2) {
        state.isDragging = false;
        state.dragMoved = true;
        var pts = Array.from(topoPointers.values());
        topoPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        topoPinchMidX = (pts[0].x + pts[1].x) / 2;
        topoPinchMidY = (pts[0].y + pts[1].y) / 2;
      }
    });

    window.addEventListener("pointermove", function (e) {
      if (calState.active && calState.draggingPin && calState.targetBox) {
        var rect = calState.targetBox.getBoundingClientRect();
        var px = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
        var py = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
        calState.draggingPin.x = Math.round(px * 10) / 10;
        calState.draggingPin.y = Math.round(py * 10) / 10;
        var pel = $("pin-" + calState.draggingPin.id) || $("rpin-" + calState.draggingPin.id);
        if (pel) {
          pel.style.left = calState.draggingPin.x + "%";
          pel.style.top = calState.draggingPin.y + "%";
        }
        return;
      }
      if (!topoPointers.has(e.pointerId)) return;
      topoPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (topoPointers.size === 1 && state.isDragging) {
        var dx = e.clientX - state.dragStartX;
        var dy = e.clientY - state.dragStartY;
        if (Math.hypot(dx, dy) > 5) state.dragMoved = true;
        state.tx = state.camStartX + dx;
        state.ty = state.camStartY + dy;
        requestCameraPan();
      } else if (topoPointers.size === 2) {
        var pts = Array.from(topoPointers.values());
        var newDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        var midX = (pts[0].x + pts[1].x) / 2;
        var midY = (pts[0].y + pts[1].y) / 2;
        state.tx += (midX - topoPinchMidX);
        state.ty += (midY - topoPinchMidY);
        if (topoPinchDist > 8 && newDist > 8) {
          zoomAt(newDist / topoPinchDist, midX, midY);
        } else {
          requestCameraPan();
        }
        topoPinchDist = newDist;
        topoPinchMidX = midX;
        topoPinchMidY = midY;
      }
    });

    function endTopoPointer(e) {
      if (calState.active && calState.draggingPin) {
        console.log("📍 已校准点位 [" + calState.draggingPin.id + "]: x=" + calState.draggingPin.x + "%, y=" + calState.draggingPin.y + "% (" + calState.draggingPin.zh + ")");
        saveCustomPinCoords(calState.draggingPin.id, calState.draggingPin.x, calState.draggingPin.y);
        calState.draggingPin = null;
        calState.targetBox = null;
        return;
      }
      if (!topoPointers.has(e.pointerId)) return;
      topoPointers.delete(e.pointerId);
      if (topoPointers.size === 1) {
        topoPinchDist = 0;
        topoReanchorSingle();
      } else if (topoPointers.size === 0) {
        state.isDragging = false;
        topoPinchDist = 0;
        setTimeout(function () { state.dragMoved = false; }, 50);
      }
    }

    window.addEventListener("pointerup", endTopoPointer);
    window.addEventListener("pointercancel", endTopoPointer);

    stage.addEventListener("wheel", function (e) {
      if (state.mode !== "topology") return;
      e.preventDefault();
      var factor = e.deltaY < 0 ? 1.18 : 0.85;
      zoomAt(factor, e.clientX, e.clientY);
    }, { passive: false });

    stage.addEventListener("dblclick", function (e) {
      if (state.mode !== "topology") return;
      if (e.target.closest(".map-pin") || e.target.closest(".node-card") || e.target.closest(".detail-card")) return;
      zoomAt(1.5, e.clientX, e.clientY);
    });

    $("btnZoomIn").addEventListener("click", function () {
      if (state.mode === "region") regionZoomAt(1.25);
      else if (state.mode === "world") worldZoomAt(1.18);
      else zoomAt(1.25);
    });
    $("btnZoomOut").addEventListener("click", function () {
      if (state.mode === "region") regionZoomAt(0.8);
      else if (state.mode === "world") worldZoomAt(0.85);
      else zoomAt(0.8);
    });
    $("btnZoomFit").addEventListener("click", function () {
      if (state.mode === "region") fitRegion();
      else if (state.mode === "world") enterWorldDefault();
      else focusNode("HyruleField", 0.33);
    });
  }

  // =============================================================
  // 区域单图模式：区域列表 / 楼层 / 缩放 / 点位
  // =============================================================

  var regionFile = "";
  var regionBase = { w: 0, h: 0, left: 0, top: 0 };

  function currentRegion() {
    return REGIONS.find(function (r) { return r.id === state.area; }) || REGIONS[0] || null;
  }

  function pinBelongsToRegion(pin, r) {
    if (!r) return false;
    if (r.kind === "field") return pin.map === "hyrule" && pin.area === r.id;
    return pin.map === r.id;
  }

  function regionPinsForEra(r) {
    return PINS.filter(function (p) {
      if (state.era !== "All" && p.era !== "Both" && p.era !== state.era) return false;
      return pinBelongsToRegion(p, r);
    });
  }

  function isRegionAvailable(r) {
    if (!r) return false;
    var eraPins = regionPinsForEra(r);
    if (r.kind === "field") {
      if (state.era === "All") return !!(r.maps && ((r.maps.Adult || []).length || (r.maps.Child || []).length));
      return !!(r.maps && (r.maps[state.era] || []).length);
    }
    return eraPins.length > 0;
  }

  function regionMapFile(r) {
    if (!r) return "";
    if (r.id === "GanonCastle" && state.floor === "Inside") {
      return "assets/ui/ganon_inside_schematic.webp";
    }
    if (r.kind === "dungeon") {
      var floors = r.floors || [];
      var pick = floors.find(function (f) { return f.label === state.floor; });
      if (!pick) pick = floors.find(function (f) { return f.label === "All"; });
      if (!pick && floors.length) pick = floors[0];
      return pick ? pick.file : "";
    }
    var order = state.era === "Adult" ? ["Adult", "Child"] : state.era === "Child" ? ["Child", "Adult"] : ["Child", "Adult"];
    for (var i = 0; i < order.length; i++) {
      var list = (r.maps && r.maps[order[i]]) || [];
      if (list.length) {
        var item = list[0];
        return typeof item === "string" ? item : ((item && item.file) || "");
      }
    }
    return "";
  }

  function regionFloorLabel(r) {
    if (!r || r.kind !== "dungeon") return "";
    var fl = state.floor === "All" ? "全层" : state.floor;
    return fl;
  }

  function renderRegionList() {
    var fieldBox = $("regionFieldList");
    var dungBox = $("regionDungeonList");
    if (!fieldBox || !dungBox) return;
    fieldBox.innerHTML = "";
    dungBox.innerHTML = "";

    var available = REGIONS.filter(isRegionAvailable);
    var field = available.filter(function (r) { return r.kind === "field"; });
    var dungeon = available.filter(function (r) { return r.kind === "dungeon"; });
    var hiddenCount = REGIONS.length - available.length;

    $("regionFieldCount").textContent = field.length;
    $("regionDungeonCount").textContent = dungeon.length;
    var eraLbl = $("regionEraLbl");
    if (eraLbl) eraLbl.textContent = state.era === "All" ? "全部时代" : (state.era === "Child" ? "童年" : "成年");

    function buildOne(r, box) {
      var b = document.createElement("button");
      var rPins = regionPinsForEra(r).filter(function (p) { return isCollectCat(p.cat); });
      var n = rPins.length;
      var d = 0;
      for (var i = 0; i < rPins.length; i++) {
        if (state.donePins[rPins[i].id]) d++;
      }
      b.className = "region-item" + (r.id === state.area ? " on" : "") + (d > 0 ? " has-done" : "");
      b.setAttribute("data-region", r.id);
      b.innerHTML = "<span>" + (state.lang === "zh" ? r.zh : r.en) + "</span>" +
        "<em>" + d + "/" + n + "</em>";
      b.addEventListener("click", function () {
        if (state.mode === "topology") {
          state.area = r.id;
          renderRegionList();
          focusNode(r.id, 0.85);
        } else {
          openRegion(r.id);
        }
      });
      box.appendChild(b);
    }
    field.forEach(function (r) { buildOne(r, fieldBox); });
    dungeon.forEach(function (r) { buildOne(r, dungBox); });
  }

  function updateRegionHead(r) {
    if (!r) return;
    var isGanonInside = (r.id === "GanonCastle" && state.floor === "Inside");
    $("regionKicker").textContent = (r.kind === "field" && !isGanonInside) ? "FIELD REGION" : (isGanonInside ? "INSIDE GANON'S CASTLE · SCHEMATIC" : "DUNGEON · " + Math.max(0, (r.floors || []).length - 1) + " FLOORS");
    $("regionName").textContent = state.lang === "zh" ? r.zh : r.en;
    var available = isRegionAvailable(r);
    var sub = "";
    if (available) {
      var total = regionPinsForEra(r).length;
      if (isGanonInside) {
        sub = state.lang === "zh" ? "城内六道结界（ROMFS 方位示意 · 官方无 2D 迷宫图）" : "Inside Barriers (Schematic · No Official 2D Map)";
      } else if (r.kind === "dungeon" && state.floor !== "All") {
        var shown = PINS.filter(function (p) {
          if (state.era !== "All" && p.era !== "Both" && p.era !== state.era) return false;
          return pinBelongsToRegion(p, r) && pinOnFloor(p, state.floor);
        }).length;
        sub = shown + " / " + total + " 个点位 · " + state.floor;
      } else {
        var mapNote = r.id === "GanonCastle"
          ? (state.lang === "zh" ? "城外区域" : "Exterior")
          : (r.kind === "dungeon" ? regionFloorLabel(r) : (state.era === "Adult" ? "成年底图" : "童年底图"));
        sub = total + " 个点位 · " + mapNote;
      }
    } else {
      sub = "当前时代不可进入";
    }
    $("regionSub").textContent = sub;
    $("regionEmpty").hidden = available;
    $("regionWorld").style.visibility = available ? "" : "hidden";
  }

  function buildRegionFloorBar(r) {
    var bar = $("regionFloorBar");
    if (!bar) return;
    if (r && r.id === "GanonCastle") {
      var gcViews = [
        { label: "All", txt: state.lang === "zh" ? "城外区域" : "Exterior" },
        { label: "Inside", txt: state.lang === "zh" ? "城内六道结界（示意）" : "Inside Barriers" }
      ];
      bar.innerHTML = "";
      gcViews.forEach(function (v) {
        var b = document.createElement("button");
        b.className = "region-floor-btn" + (state.floor === v.label ? " on" : "");
        b.textContent = v.txt;
        b.setAttribute("data-floor", v.label);
        b.addEventListener("click", function (e) {
          e.stopPropagation();
          state.floor = v.label;
          buildRegionFloorBar(r);
          updateRegionHead(r);
          loadRegionMap(r, true);
        });
        bar.appendChild(b);
      });
      bar.hidden = false;
      return;
    }
    if (!r || r.kind !== "dungeon") {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    var floors = (r.floors || []).slice();
    floors.sort(function (a, b) {
      if (a.label === "All") return -1;
      if (b.label === "All") return 1;
      function rank(x) {
        if (x.charAt(0) === "B") return 100 + parseInt(x.slice(1), 10);
        return parseInt(x, 10) || 0;
      }
      return rank(a.label) - rank(b.label);
    });
    if (!floors.length) { bar.hidden = true; return; }
    bar.innerHTML = "";
    floors.forEach(function (f) {
      var b = document.createElement("button");
      b.className = "region-floor-btn" + (state.floor === f.label ? " on" : "");
      b.textContent = f.label === "All" ? "全层" : f.label;
      b.setAttribute("data-floor", f.label);
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        state.floor = f.label;
        buildRegionFloorBar(r);
        updateRegionHead(r);
        loadRegionMap(r, true);
      });
      bar.appendChild(b);
    });
    bar.hidden = false;
  }

  function layoutRegionBase() {
    var board = $("regionBoard");
    var img = $("regionImg");
    if (!board || !img) return;
    var W = board.clientWidth;
    var H = board.clientHeight;
    if (!W || !H) return;
    var iw = img.naturalWidth || 1024;
    var ih = img.naturalHeight || 1024;
    var s = Math.min(W / iw, H / ih);
    regionBase.w = iw * s;
    regionBase.h = ih * s;
    regionBase.left = (W - regionBase.w) / 2;
    regionBase.top = (H - regionBase.h) / 2;
    var world = $("regionWorld");
    world.style.width = regionBase.w + "px";
    world.style.height = regionBase.h + "px";
    world.style.left = regionBase.left + "px";
    world.style.top = regionBase.top + "px";
  }

  function applyRegionCam() {
    var world = $("regionWorld");
    if (!world) return;
    world.style.transform = "translate3d(" + state.regionTx + "px," + state.regionTy + "px,0) scale(" + state.regionZoom + ")";
    var pins = $("regionPins");
    if (pins) {
      pins.style.left = (regionBase.left + state.regionTx) + "px";
      pins.style.top = (regionBase.top + state.regionTy) + "px";
      pins.style.width = (regionBase.w * state.regionZoom) + "px";
      pins.style.height = (regionBase.h * state.regionZoom) + "px";
    }
    var inv = (1 / state.regionZoom).toFixed(4);
    var board = $("regionBoard");
    if (board) board.style.setProperty("--region-inv", inv);
    var zp = $("zoomPercent");
    if (zp && state.mode === "region") zp.textContent = Math.round(state.regionZoom * 100) + "%";
  }

  function fitRegion() {
    var board = $("regionBoard");
    var z = 1;
    var tx = 0;
    var ty = 0;
    // 手机窄屏下若底图（如德库树 1F）远窄于视口，自动放大以铺满可用宽度
    if (board && window.innerWidth <= 900 && regionBase.w > 0 && board.clientWidth > 0) {
      if (regionBase.w < board.clientWidth * 0.72) {
        z = Math.min(1.65, (board.clientWidth * 0.88) / regionBase.w);
        var cx = board.clientWidth / 2;
        var cy = board.clientHeight / 2;
        tx = cx - regionBase.left - (regionBase.w / 2) * z;
        ty = cy - regionBase.top - (regionBase.h / 2) * z;
      }
    }
    state.regionZoom = z;
    state.regionTx = tx;
    state.regionTy = ty;
    applyRegionCam();
  }

  var regionCamRaf = 0;
  function requestRegionCam() {
    if (regionCamRaf) return;
    regionCamRaf = requestAnimationFrame(function () {
      regionCamRaf = 0;
      applyRegionCam();
    });
  }

  function regionZoomAt(factor, clientX, clientY, skipLevelCheck) {
    var board = $("regionBoard");
    if (!board) return;
    var rect = board.getBoundingClientRect();
    var px = (clientX !== undefined ? clientX - rect.left : rect.width / 2);
    var py = (clientY !== undefined ? clientY - rect.top : rect.height / 2);
    var oldZoom = state.regionZoom;
    var newZoom = Math.max(0.32, Math.min(2.0, oldZoom * factor));
    if (Math.abs(newZoom - oldZoom) < 0.001) return;
    var wx = (px - regionBase.left - state.regionTx) / oldZoom;
    var wy = (py - regionBase.top - state.regionTy) / oldZoom;
    state.regionZoom = newZoom;
    state.regionTx = px - regionBase.left - wx * newZoom;
    state.regionTy = py - regionBase.top - wy * newZoom;
    state.levelFocusX = clientX;
    state.levelFocusY = clientY;
    requestRegionCam();
    if (!skipLevelCheck) scheduleLevelCheck();
  }

  function pinOnFloor(pin, floor) {
    if (floor === "All") return true;
    if (floor === "1F") return pin.area === "1F" || pin.area === "0F";
    return pin.area === floor;
  }

  function renderRegionPins() {
    var box = $("regionPins");
    if (!box) return;
    box.innerHTML = "";
    var r = currentRegion();
    if (!r || !isRegionAvailable(r)) return;

    var list = (r.id === "GanonCastle" && state.floor === "Inside")
      ? []
      : PINS.filter(function (p) {
          return isPinVisible(p) && !isPinFoldedIntoHost(p) && pinBelongsToRegion(p, r) && pinOnFloor(p, state.floor);
        });

    list.forEach(function (pin) {
      var isDone = !!state.donePins[pin.id];
      var isLocked = !!(window.OOT_RADAR && window.OOT_RADAR.isEnabled() && !isDone && window.OOT_RADAR.evaluatePin(pin, state.era, isDone).state === "locked");
      var el = document.createElement("div");
      el.className = "map-pin" +
        pinDoneClass(pin) +
        (isLocked ? " pin-locked" : "") +
        (state.selectedPinId === pin.id ? " selected" : "");
      el.id = "rpin-" + pin.id;
      el.style.left = pin.x + "%";
      el.style.top = pin.y + "%";
      var gCnt = visibleSubPinCount(pin);
      el.innerHTML = ICONS.html(pin.cat, pinIconSize(), isDone, pin.id) +
        (gCnt > 0 ? '<span class="pin-group-badge">' + (gCnt + 1) + '</span>' : '') +
        (isLocked ? '<span class="pin-lock-badge" aria-hidden="true"><svg viewBox="0 0 12 12" width="8" height="8"><path fill="currentColor" d="M3.5 5V3.5a2.5 2.5 0 0 1 5 0V5h.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h.5zm1.5 0h2V3.5a1 1 0 0 0-2 0V5z"/></svg></span>' : '');

      el.addEventListener("mousedown", function (e) {
        if (calState.active) {
          e.stopPropagation();
          calState.draggingPin = pin;
          calState.targetBox = box;
        }
      });
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        if (calState.active) return;
        var rect = el.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var cluster = [];
        box.querySelectorAll(".map-pin").forEach(function (otherEl) {
          var r2 = otherEl.getBoundingClientRect();
          var dx = (r2.left + r2.width / 2) - cx;
          var dy = (r2.top + r2.height / 2) - cy;
          if (dx * dx + dy * dy <= 20 * 20) {
            var oid = otherEl.id.replace(/^rpin-/, "");
            var op = list.find(function (x) { return x.id === oid; });
            if (op) cluster.push(op);
          }
        });
        if (cluster.length <= 1) {
          closeClusterMenu();
          selectPin(pin);
        } else {
          openClusterMenu(cluster, e.clientX, e.clientY);
        }
      });
      box.appendChild(el);
    });

    if (!(r.id === "GanonCastle" && state.floor === "Inside")) {
      renderRegionGateways(r, box);
    }

    if (pendingSelectPinId) {
      var pendId = pendingSelectPinId;
      pendingSelectPinId = null;
      var pendPin = PINS.find(function (x) { return x.id === pendId; });
      if (pendPin) selectPin(pendPin);
    }
    window.dispatchEvent(new CustomEvent("oot:regionRendered", { detail: { region: r } }));
  }

  function renderRegionGateways(r, box) {
    var topoNode = NODES.find(function (n) { return n.id === r.id; });
    if (!topoNode || !topoNode.gateways || !topoNode.gateways.length) return;
    topoNode.gateways.forEach(function (gw) {
      var targetNode = NODES.find(function (n) { return n.id === gw.target; });
      var targetReg = REGIONS.find(function (x) { return x.id === gw.target; });
      if (targetReg && !isRegionAvailable(targetReg)) return;
      var targetName = targetNode ? (state.lang === "zh" ? targetNode.zh : targetNode.en) : gw.target;
      var gwEl = document.createElement("button");
      gwEl.type = "button";
      gwEl.className = "region-gw";
      gwEl.style.left = gw.x + "%";
      gwEl.style.top = gw.y + "%";
      // MapIconArrow_00.png 原图朝上(▲)，仅保留上下左右四方向（up:0 / right:90 / down:180 / left:270）
      var dirMap = { up: 0, right: 90, down: 180, left: 270 };
      var dir = (gw.dir && Object.prototype.hasOwnProperty.call(dirMap, gw.dir)) ? gw.dir : "";
      if (!dir) {
        var angRaw = Math.round((Math.atan2(gw.y - 50, gw.x - 50) * 180 / Math.PI + 90) / 90) * 90;
        var normAng = ((angRaw % 360) + 360) % 360;
        dir = normAng === 90 ? "right" : (normAng === 180 ? "down" : (normAng === 270 ? "left" : "up"));
      }
      var ang = dirMap[dir];
      gwEl.innerHTML =
        '<img class="rgw-arrow" src="assets/ui/MapIconArrow_00.png" width="24" height="24" style="transform:rotate(' + ang + 'deg)" alt="">' +
        '<span class="rgw-txt rgw-dir-' + dir + '">' + targetName + '</span>';
      gwEl.title = (state.lang === "zh" ? "前往 " : "To ") + targetName;
      gwEl.addEventListener("click", function (e) {
        e.stopPropagation();
        openRegion(gw.target);
      });
      box.appendChild(gwEl);
    });
  }

  function loadRegionMap(r, keepZoom) {
    var file = regionMapFile(r);
    var img = $("regionImg");
    var world = $("regionWorld");
    if (!img || !file) return;
    if (file === regionFile) {
      if (!keepZoom) fitRegion();
      renderRegionPins();
      return;
    }
    regionFile = file;
    if (world) world.style.opacity = "0";
    var box = $("regionPins");
    if (box) box.innerHTML = "";
    img.onload = function () {
      layoutRegionBase();
      if (!keepZoom) fitRegion(); else applyRegionCam();
      renderRegionPins();
      if (world) world.style.opacity = "1";
    };
    img.onerror = function () {
      if (world) world.style.opacity = "1";
      $("regionSub").textContent = "底图加载失败：" + file;
    };
    img.src = file;
  }

  function openRegion(id, opts) {
    opts = opts || {};
    var r = REGIONS.find(function (x) { return x.id === id; });
    if (!r) return;
    state.area = id;
    state.floor = opts.floor || "All";
    state.selectedPinId = null;
    closeDetailCard();
    saveStorage();
    if (state.mode !== "region") {
      setMode("region");
      return;
    }
    renderRegionList();
    renderCategoriesSidebar();
    updateRegionHead(r);
    buildRegionFloorBar(r);
    if (isRegionAvailable(r)) loadRegionMap(r, opts.keepZoom);
    else renderRegionPins();
    updateUrl();
    window.dispatchEvent(new CustomEvent("oot:stateChanged", { detail: { area: state.area, era: state.era, mode: state.mode } }));
  }

  function chooseRegionForEra() {
    var cur = currentRegion();
    if (cur && isRegionAvailable(cur)) return cur;
    var preferred = REGIONS.find(function (r) { return r.id === "KokiriForest"; });
    var first = preferred && isRegionAvailable(preferred) ? preferred :
      REGIONS.find(isRegionAvailable);
    return first || null;
  }

  function syncRegionForEra() {
    if (!REGIONS.length) return;
    // 时代切换后当前选中的点位可能不属于新图层，先收起详情卡
    var card = $("detailCard");
    if (card && !card.hidden) closeDetailCard();
    var pick = chooseRegionForEra();
    if (pick && (!currentRegion() || !isRegionAvailable(currentRegion()))) {
      openRegion(pick.id, { keepZoom: false });
      return;
    }
    renderRegionList();
    var r = currentRegion();
    if (r) {
      updateRegionHead(r);
      buildRegionFloorBar(r);
      loadRegionMap(r, true);
      renderRegionPins();
    }
  }

  function setMode(mode) {
    state.mode = mode;
    closeDetailCard();
    saveStorage();
    document.body.setAttribute("data-view", mode);
    var regionBoard = $("regionBoard");
    var mindmap = $("mindmapBoard");
    var worldBoard = $("worldBoard");
    var rp = $("regionPanel");
    var js = $("jumpSection");
    if (regionBoard) regionBoard.hidden = (mode !== "region");
    if (mindmap) mindmap.hidden = (mode !== "topology");
    if (worldBoard) worldBoard.hidden = (mode !== "world");
    if (rp) rp.hidden = false;
    if (js) js.hidden = true;

    document.querySelectorAll("#viewTabs .view-tab").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-view") === mode);
    });

    if (mode === "world") {
      var wi = $("worldImg");
      var wl = $("worldLoading");
      var loadWorld = function () {
        if (wl) wl.hidden = true;
        layoutWorldBase();
        enterWorldDefault();
        renderWorldPins();
        if (window.OOT_NAVI && window.OOT_NAVI.onViewChanged) window.OOT_NAVI.onViewChanged();
      };
      if (wi && !wi.getAttribute("src")) {
        if (wl) wl.hidden = false;
        wi.onload = loadWorld;
        wi.onerror = function () { if (wl) { wl.hidden = false; wl.textContent = "全图载入失败"; } };
        wi.src = wi.getAttribute("data-src");
      } else if (wi && wi.complete && wi.naturalWidth) {
        loadWorld();
      } else if (wi) {
        if (wl) wl.hidden = false;
        wi.addEventListener("load", loadWorld, { once: true });
      }
      renderRegionList();
      renderCategoriesSidebar();
      updateUrl();
      return;
    }

    if (mode === "region") {
      renderRegionList();
      renderCategoriesSidebar();
      var r = currentRegion();
      if (r && !isRegionAvailable(r)) {
        var pick = chooseRegionForEra();
        if (pick) { openRegion(pick.id, { keepZoom: false }); return; }
      }
      if (r) {
        updateRegionHead(r);
        buildRegionFloorBar(r);
        loadRegionMap(r, false);
      }
      applyRegionCam();
    } else {
      // 拓扑模式保留原有的“聚焦海拉鲁平原 hub”视野，左侧栏同步区域列表
      renderRegionList();
      renderCategoriesSidebar();
      focusNode("HyruleField", 0.52);
    }
    updateUrl();
    if (window.OOT_NAVI && window.OOT_NAVI.onViewChanged) window.OOT_NAVI.onViewChanged();
  }

  function updateUrl(pinId) {
    try {
      var p = new URLSearchParams(window.location.search);
      p.set("mode", state.mode);
      p.set("era", state.era);
      p.delete("node");
      if (state.mode === "region") {
        p.set("area", state.area);
        if (state.floor && state.floor !== "All") p.set("floor", state.floor); else p.delete("floor");
      } else {
        p.delete("area");
        p.delete("floor");
      }
      if (pinId) p.set("pin", pinId); else p.delete("pin");
      history.replaceState(null, "", window.location.pathname + "?" + p.toString());
    } catch (e) {}
  }

  function bindRegionEvents() {
    var board = $("regionBoard");
    if (!board) return;
    var pointers = new Map();
    var pinchDist = 0;
    var pinchMidX = 0;
    var pinchMidY = 0;

    function reanchorSingle() {
      var first = pointers.values().next().value;
      if (!first) {
        state.regionDragging = false;
        board.classList.remove("dragging");
        return;
      }
      state.regionDragging = true;
      state.regionDragStartX = first.x;
      state.regionDragStartY = first.y;
      state.regionCamStartX = state.regionTx;
      state.regionCamStartY = state.regionTy;
      board.classList.add("dragging");
    }

    board.addEventListener("pointerdown", function (e) {
      if (state.mode !== "region") return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest(".map-pin") || e.target.closest(".region-gw") || e.target.closest(".quest-step-bubble") ||
          e.target.closest(".detail-card") || e.target.closest(".zoom-controls") || e.target.closest(".region-floor-bar") ||
          e.target.closest(".region-guide-btn") || e.target.closest(".settings-panel") || e.target.closest(".navi-panel") ||
          e.target.closest(".pin-cluster-menu")) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (board.setPointerCapture) {
        try { board.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (pointers.size === 1) {
        state.regionDragMoved = false;
        reanchorSingle();
      } else if (pointers.size === 2) {
        state.regionDragging = false;
        state.regionDragMoved = true;
        var pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        pinchMidX = (pts[0].x + pts[1].x) / 2;
        pinchMidY = (pts[0].y + pts[1].y) / 2;
      }
    });

    window.addEventListener("pointermove", function (e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1 && state.regionDragging) {
        var dx = e.clientX - state.regionDragStartX;
        var dy = e.clientY - state.regionDragStartY;
        if (Math.hypot(dx, dy) > 4) state.regionDragMoved = true;
        state.regionTx = state.regionCamStartX + dx;
        state.regionTy = state.regionCamStartY + dy;
        requestRegionCam();
      } else if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        var mx = (pts[0].x + pts[1].x) / 2;
        var my = (pts[0].y + pts[1].y) / 2;
        state.regionTx += (mx - pinchMidX);
        state.regionTy += (my - pinchMidY);
        if (pinchDist > 8 && d > 8) {
          regionZoomAt(d / pinchDist, mx, my, true);
        } else {
          requestRegionCam();
        }
        pinchDist = d;
        pinchMidX = mx;
        pinchMidY = my;
      }
    });

    function endRegionPointer(e) {
      if (!pointers.has(e.pointerId)) return;
      var wasPinch = pointers.size >= 2;
      pointers.delete(e.pointerId);
      if (pointers.size === 1) {
        pinchDist = 0;
        reanchorSingle();
      } else if (pointers.size === 0) {
        state.regionDragging = false;
        pinchDist = 0;
        board.classList.remove("dragging");
        if (wasPinch) scheduleLevelCheck();
        setTimeout(function () { state.regionDragMoved = false; }, 50);
      }
    }

    window.addEventListener("pointerup", endRegionPointer);
    window.addEventListener("pointercancel", endRegionPointer);

    board.addEventListener("wheel", function (e) {
      e.preventDefault();
      regionZoomAt(e.deltaY < 0 ? 1.14 : 0.88, e.clientX, e.clientY);
    }, { passive: false });

    board.addEventListener("dblclick", function (e) {
      if (e.target.closest(".map-pin") || e.target.closest(".region-gw") || e.target.closest(".quest-step-bubble")) return;
      regionZoomAt(1.5, e.clientX, e.clientY);
    });
  }

  // -------------------------------------------------------------
  // 全图层：官方手绘全图 + 21 区域印章 + 10 迷宫入口
  // -------------------------------------------------------------
  var worldBase = { w: 0, h: 0, left: 0, top: 0 };
  var worldZoomRaf = 0;

  function availableRegion(id) {
    return REGIONS.find(function (r) { return r.id === id; });
  }

  function layoutWorldBase() {
    var board = $("worldBoard");
    var img = $("worldImg");
    var canvas = $("worldCanvas");
    if (!board || !img || !canvas) return;
    var W = board.clientWidth;
    var H = board.clientHeight;
    if (!W || !H) return;
    var iw = img.naturalWidth || 4608;
    var ih = img.naturalHeight || 3360;
    var s = Math.min(W / iw, H / ih);
    worldBase.w = iw * s;
    worldBase.h = ih * s;
    var spareX = Math.max(0, (W - worldBase.w) / 2);
    var sideW = $("sidebar") ? $("sidebar").offsetWidth : 0;
    var desktopOpen = window.innerWidth > 900 && !document.body.classList.contains("side-collapsed");
    var shift = desktopOpen ? Math.min(sideW / 2, spareX) : 0;
    worldBase.left = spareX + shift;
    worldBase.top = (H - worldBase.h) / 2;
    canvas.style.width = worldBase.w + "px";
    canvas.style.height = worldBase.h + "px";
    canvas.style.left = worldBase.left + "px";
    canvas.style.top = worldBase.top + "px";
  }

  function applyWorldCam() {
    var canvas = $("worldCanvas");
    if (!canvas) return;
    canvas.style.transform = "translate3d(" + state.worldTx + "px," + state.worldTy + "px,0) scale(" + state.worldZoom + ")";
    var pins = $("worldPins");
    if (pins) {
      pins.style.left = (worldBase.left + state.worldTx) + "px";
      pins.style.top = (worldBase.top + state.worldTy) + "px";
      pins.style.width = (worldBase.w * state.worldZoom) + "px";
      pins.style.height = (worldBase.h * state.worldZoom) + "px";
      var sc = Math.min(1.45, Math.max(1, 0.85 + state.worldZoom * 0.15));
      pins.style.setProperty("--world-scale", sc.toFixed(3));
    }
    var zp = $("zoomPercent");
    if (zp && state.mode === "world") zp.textContent = Math.round(state.worldZoom * 100) + "%";
  }

  function focusWorldPoint(x, y, z) {
    var board = $("worldBoard");
    if (!board || !worldBase.w) return;
    if (worldZoomRaf) { cancelAnimationFrame(worldZoomRaf); worldZoomRaf = 0; }
    var W = board.clientWidth;
    var H = board.clientHeight;
    state.worldZoom = z;
    state.worldTx = W / 2 - worldBase.left - x * worldBase.w * z;
    state.worldTy = H / 2 - worldBase.top - y * worldBase.h * z;
    applyWorldCam();
  }

  function enterWorldDefault() {
    if (window.innerWidth <= 900 && window.OOT_WORLD) {
      var f = window.OOT_WORLD.fields.find(function (x) { return x.id === "HyruleField"; });
      if (f) { focusWorldPoint(f.x, f.y, 2.0); return; }
    }
    fitWorld();
  }

  function fitWorld() {
    if (worldZoomRaf) { cancelAnimationFrame(worldZoomRaf); worldZoomRaf = 0; }
    state.worldZoom = 1;
    state.worldTx = 0;
    state.worldTy = 0;
    applyWorldCam();
  }

  function animateWorldCam(targetZ, targetX, targetY) {
    if (worldZoomRaf) cancelAnimationFrame(worldZoomRaf);
    var z0 = state.worldZoom;
    var x0 = state.worldTx;
    var y0 = state.worldTy;
    if (Math.abs(targetZ - z0) < 0.0005) {
      state.worldTx = targetX;
      state.worldTy = targetY;
      applyWorldCam();
      return;
    }
    var t0 = performance.now();
    var step = function (now) {
      var p = Math.min(1, (now - t0) / 90);
      var e = 1 - Math.pow(1 - p, 3);
      state.worldZoom = z0 + (targetZ - z0) * e;
      state.worldTx = x0 + (targetX - x0) * e;
      state.worldTy = y0 + (targetY - y0) * e;
      applyWorldCam();
      if (p < 1) {
        worldZoomRaf = requestAnimationFrame(step);
      } else {
        worldZoomRaf = 0;
      }
    };
    worldZoomRaf = requestAnimationFrame(step);
  }

  var worldCamRaf = 0;
  function requestWorldCam() {
    if (worldCamRaf) return;
    worldCamRaf = requestAnimationFrame(function () {
      worldCamRaf = 0;
      applyWorldCam();
    });
  }

  function worldZoomAt(factor, clientX, clientY, instant) {
    var board = $("worldBoard");
    if (!board) return;
    var rect = board.getBoundingClientRect();
    var px = (clientX !== undefined ? clientX - rect.left : rect.width / 2);
    var py = (clientY !== undefined ? clientY - rect.top : rect.height / 2);
    var oldZoom = state.worldZoom;
    var maxWorldZoom = state.autoLevel ? (worldInThreshold() + 0.01) : 4.0;
    var newZoom = Math.max(0.85, Math.min(maxWorldZoom, oldZoom * factor));
    if (Math.abs(newZoom - oldZoom) < 0.001) return;
    var wx = (px - worldBase.left - state.worldTx) / oldZoom;
    var wy = (py - worldBase.top - state.worldTy) / oldZoom;
    var nx = px - worldBase.left - wx * newZoom;
    var ny = py - worldBase.top - wy * newZoom;
    state.levelFocusX = clientX;
    state.levelFocusY = clientY;
    if (instant) {
      if (worldZoomRaf) { cancelAnimationFrame(worldZoomRaf); worldZoomRaf = 0; }
      state.worldZoom = newZoom;
      state.worldTx = nx;
      state.worldTy = ny;
      requestWorldCam();
    } else {
      animateWorldCam(newZoom, nx, ny);
      scheduleLevelCheck();
    }
  }

  function renderWorldPins() {
    var box = $("worldPins");
    if (!box || !window.OOT_WORLD) return;
    box.innerHTML = "";
    var fieldCount = 0;
    var entryCount = 0;

    window.OOT_WORLD.fields.forEach(function (f) {
      var r = availableRegion(f.id);
      if (!r || !isRegionAvailable(r)) return;
      fieldCount++;
      var list = regionPinsForEra(r).filter(function (p) { return isCollectCat(p.cat); });
      var done = list.filter(function (p) { return !!state.donePins[p.id]; }).length;
      var total = list.length;
      var pct = total ? Math.round(done / total * 100) : 0;
      var seal = document.createElement("div");
      seal.className = "world-seal";
      seal.style.left = (f.x * 100) + "%";
      seal.style.top = (f.y * 100) + "%";
      seal.style.setProperty("--pct", pct);
      seal.setAttribute("role", "button");
      seal.setAttribute("tabindex", "0");
      seal.setAttribute("aria-label", (state.lang === "zh" ? r.zh : r.en) + " " + done + "/" + total);
      seal.innerHTML = '<span class="ws-mark">' + (state.lang === "zh" ? r.zh.slice(0, 1) : r.en.slice(0, 1)) + '</span>' +
        '<span class="ws-label"><em>' + (state.lang === "zh" ? r.zh : r.en) + '</em><b>' + done + '/' + total + '</b></span>';
      seal.title = (state.lang === "zh" ? r.zh : r.en) + " · " + done + "/" + total;
      seal.addEventListener("click", function (e) {
        e.stopPropagation();
        openRegion(f.id);
      });
      seal.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openRegion(f.id); }
      });
      box.appendChild(seal);
    });

    window.OOT_WORLD.dungeons.forEach(function (d) {
      var r = availableRegion(d.id);
      if (!r || !isRegionAvailable(r)) return;
      entryCount++;
      var host = availableRegion(d.host);
      var mark = document.createElement("div");
      mark.className = "world-entry";
      mark.style.left = (d.x * 100) + "%";
      mark.style.top = (d.y * 100) + "%";
      mark.setAttribute("role", "button");
      mark.setAttribute("tabindex", "0");
      mark.setAttribute("aria-label", (state.lang === "zh" ? r.zh : r.en));
      mark.innerHTML = '<span class="we-mark">◆</span>' +
        '<span class="ws-label"><em>' + (state.lang === "zh" ? r.zh : r.en) + '</em><b>入口</b></span>';
      mark.title = (state.lang === "zh" ? r.zh : r.en) + (host ? " · 进入 " + (state.lang === "zh" ? host.zh : host.en) : "");
      mark.addEventListener("click", function (e) {
        e.stopPropagation();
        openRegion(d.host || d.id);
      });
      mark.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openRegion(d.host || d.id); }
      });
      box.appendChild(mark);
    });

    var sub = $("worldCaptionSub");
    if (sub) {
      var mobile = window.innerWidth <= 900;
      sub.textContent = state.lang === "zh"
        ? (mobile ? fieldCount + "+" + entryCount + " · 双指缩放 · ⤢ 总览 · 点印章进区域"
                  : fieldCount + " 区域 · " + entryCount + " 迷宫入口 · 点印章进区域")
        : (mobile ? fieldCount + "+" + entryCount + " · pinch · ⤢ overview · tap a seal"
                  : fieldCount + " regions · " + entryCount + " dungeon entrances · click a seal");
    }
    window.dispatchEvent(new CustomEvent("oot:worldRendered"));
  }

  function bindWorldEvents() {
    var board = $("worldBoard");
    if (!board) return;
    var pointers = new Map();
    var pinchDist = 0;
    var pinchMidX = 0;
    var pinchMidY = 0;

    function reanchorSingle() {
      var first = pointers.values().next().value;
      if (!first) {
        state.worldDragging = false;
        board.classList.remove("dragging");
        return;
      }
      state.worldDragging = true;
      state.worldDragStartX = first.x;
      state.worldDragStartY = first.y;
      state.worldCamStartX = state.worldTx;
      state.worldCamStartY = state.worldTy;
      board.classList.add("dragging");
    }

    board.addEventListener("pointerdown", function (e) {
      if (state.mode !== "world") return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest(".world-seal") || e.target.closest(".world-entry") || e.target.closest(".quest-step-bubble") ||
          e.target.closest(".zoom-controls") || e.target.closest(".world-caption") || e.target.closest(".detail-card") ||
          e.target.closest(".settings-panel") || e.target.closest(".navi-panel")) return;
      if (worldZoomRaf) { cancelAnimationFrame(worldZoomRaf); worldZoomRaf = 0; }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (board.setPointerCapture) {
        try { board.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (pointers.size === 1) {
        state.worldDragMoved = false;
        reanchorSingle();
      } else if (pointers.size === 2) {
        state.worldDragging = false;
        state.worldDragMoved = true;
        var pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        pinchMidX = (pts[0].x + pts[1].x) / 2;
        pinchMidY = (pts[0].y + pts[1].y) / 2;
      }
    });

    window.addEventListener("pointermove", function (e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1 && state.worldDragging) {
        var dx = e.clientX - state.worldDragStartX;
        var dy = e.clientY - state.worldDragStartY;
        if (Math.hypot(dx, dy) > 4) state.worldDragMoved = true;
        state.worldTx = state.worldCamStartX + dx;
        state.worldTy = state.worldCamStartY + dy;
        requestWorldCam();
      } else if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        var mx = (pts[0].x + pts[1].x) / 2;
        var my = (pts[0].y + pts[1].y) / 2;
        state.worldTx += (mx - pinchMidX);
        state.worldTy += (my - pinchMidY);
        if (pinchDist > 8 && d > 8) {
          worldZoomAt(d / pinchDist, mx, my, true);
        } else {
          requestWorldCam();
        }
        pinchDist = d;
        pinchMidX = mx;
        pinchMidY = my;
      }
    });

    function endWorldPointer(e) {
      if (!pointers.has(e.pointerId)) return;
      var wasPinch = pointers.size >= 2;
      pointers.delete(e.pointerId);
      if (pointers.size === 1) {
        pinchDist = 0;
        reanchorSingle();
      } else if (pointers.size === 0) {
        state.worldDragging = false;
        pinchDist = 0;
        board.classList.remove("dragging");
        if (wasPinch) scheduleLevelCheck();
        setTimeout(function () { state.worldDragMoved = false; }, 50);
      }
    }

    window.addEventListener("pointerup", endWorldPointer);
    window.addEventListener("pointercancel", endWorldPointer);

    board.addEventListener("wheel", function (e) {
      if (state.mode !== "world") return;
      e.preventDefault();
      worldZoomAt(e.deltaY < 0 ? 1.18 : 0.88, e.clientX, e.clientY);
    }, { passive: false });

    board.addEventListener("dblclick", function (e) {
      if (state.mode !== "world") return;
      if (e.target.closest(".world-seal") || e.target.closest(".world-entry") || e.target.closest(".quest-step-bubble")) return;
      var hit = nearestWorldFieldAt(e.clientX, e.clientY, 120);
      if (hit) { openRegion(hit.id); return; }
      worldZoomAt(1.3, e.clientX, e.clientY);
    });
  }

  // -------------------------------------------------------------
  // 三层缩放换层：默认 区域(33%~200%) ↔ 拓扑(15%~250%) ↔ 全图(85%~250%)
  // 可在设置面板自定义阈值，持久化到 localStorage
  // -------------------------------------------------------------
  var KEY_LEVEL_TH = "oot_map_level_thresholds";
  var LEVEL_DEFAULTS = { regionOut: 0.33, topoOut: 0.15, worldIn: 2.5, topoIn: 2.5, settle: 140, lock: 550 };
  var LEVEL = Object.assign({}, LEVEL_DEFAULTS);
  try {
    var savedTh = JSON.parse(localStorage.getItem(KEY_LEVEL_TH) || "null");
    if (savedTh && typeof savedTh === "object") {
      ["regionOut", "topoOut", "worldIn", "topoIn"].forEach(function (k) {
        if (typeof savedTh[k] === "number" && savedTh[k] > 0) LEVEL[k] = savedTh[k];
      });
    }
  } catch (e) {}

  function worldInThreshold() {
    return LEVEL.worldIn;
  }

  function scheduleLevelCheck() {
    clearTimeout(state.levelTimer);
    state.levelTimer = setTimeout(checkLevelThresholds, LEVEL.settle);
  }

  function nearestNodeAt(clientX, clientY, maxScreenDist) {
    var stage = $("mapStage");
    var rect = stage.getBoundingClientRect();
    var lx = (clientX !== undefined ? clientX - rect.left : rect.width / 2);
    var ly = (clientY !== undefined ? clientY - rect.top : rect.height / 2);
    var best = null;
    var bestD = Infinity;
    NODES.forEach(function (n) {
      var cx = state.tx + (n.x + state.originOffsetX + n.w / 2) * state.zoom;
      var cy = state.ty + (n.y + state.originOffsetY + n.h / 2) * state.zoom;
      var d = Math.hypot(cx - lx, cy - ly);
      if (d < bestD) { bestD = d; best = n; }
    });
    if (best && bestD <= (maxScreenDist || Infinity)) return best;
    return null;
  }

  function nearestWorldFieldAt(clientX, clientY, maxScreenDist) {
    if (!window.OOT_WORLD) return null;
    var stage = $("mapStage");
    var rect = stage.getBoundingClientRect();
    var lx = (clientX !== undefined ? clientX - rect.left : rect.width / 2);
    var ly = (clientY !== undefined ? clientY - rect.top : rect.height / 2);
    var best = null;
    var bestD = Infinity;
    window.OOT_WORLD.fields.forEach(function (f) {
      var r = availableRegion(f.id);
      if (!r || !isRegionAvailable(r)) return;
      var cx = worldBase.left + state.worldTx + f.x * worldBase.w * state.worldZoom;
      var cy = worldBase.top + state.worldTy + f.y * worldBase.h * state.worldZoom;
      var d = Math.hypot(cx - lx, cy - ly);
      if (d < bestD) { bestD = d; best = f; }
    });
    if (best && bestD <= (maxScreenDist || Infinity)) return best;
    return null;
  }

  function checkLevelThresholds() {
    if (!state.autoLevel) return;
    if (Date.now() < state.levelLockUntil) return;
    var fx = state.levelFocusX;
    var fy = state.levelFocusY;

    if (state.mode === "region" && state.regionZoom <= LEVEL.regionOut) {
      state.levelLockUntil = Date.now() + LEVEL.lock;
      var fromArea = state.area;
      setMode("topology");
      focusNode(NODES.some(function (n) { return n.id === fromArea; }) ? fromArea : "HyruleField", 0.52);
      return;
    }

    if (state.mode === "topology" && state.zoom <= LEVEL.topoOut) {
      state.levelLockUntil = Date.now() + LEVEL.lock;
      setMode("world");
      return;
    }

    if (state.mode === "topology" && state.zoom >= LEVEL.topoIn) {
      var node = nearestNodeAt(fx, fy, 240);
      if (!node) return;
      state.levelLockUntil = Date.now() + LEVEL.lock;
      openRegion(node.id);
      return;
    }

    if (state.mode === "world" && state.worldZoom >= worldInThreshold()) {
      var field = nearestWorldFieldAt(fx, fy);
      state.levelLockUntil = Date.now() + LEVEL.lock;
      setMode("topology");
      focusNode(field ? field.id : "HyruleField", 1.0);
    }
  }

  // -------------------------------------------------------------
  // 思维导图拓扑网络与连线构建
  // -------------------------------------------------------------
  function buildTopologyBoard() {
    var board = $("mindmapBoard");
    var svg = $("topologySvg");
    var nodesLayer = $("nodesLayer");

    board.innerHTML = "";
    nodesLayer.innerHTML = "";

    // 1. 计算所有节点的包围盒
    var minX = Infinity, maxX = -Infinity;
    var minY = Infinity, maxY = -Infinity;

    NODES.forEach(function (n) {
      if (n.x < minX) minX = n.x;
      if (n.x + n.w > maxX) maxX = n.x + n.w;
      if (n.y < minY) minY = n.y;
      if (n.y + n.h > maxY) maxY = n.y + n.h;
    });

    var padding = 240;
    state.originOffsetX = -minX + padding;
    state.originOffsetY = -minY + padding;
    state.boardW = (maxX - minX) + padding * 2;
    state.boardH = (maxY - minY) + padding * 2;

    board.style.width = state.boardW + "px";
    board.style.height = state.boardH + "px";

    svg.setAttribute("width", state.boardW);
    svg.setAttribute("height", state.boardH);
    svg.setAttribute("viewBox", "0 0 " + state.boardW + " " + state.boardH);

    // 重新把 SVG 和节点层放回 board
    board.appendChild(svg);
    board.appendChild(nodesLayer);

    // 2. 渲染各区域与迷宫节点卡片
    var nodeById = {};
    NODES.forEach(function (node) {
      nodeById[node.id] = node;

      var nodeLeft = node.x + state.originOffsetX;
      var nodeTop = node.y + state.originOffsetY;

      var card = document.createElement("div");
      card.className = "node-card type-" + node.type;
      card.id = "node-" + node.id;
      card.style.left = nodeLeft + "px";
      card.style.top = nodeTop + "px";
      card.style.width = node.w + "px";
      card.style.height = node.h + "px";

      // 顶部黑底胶囊标签
      var header = document.createElement("div");
      header.className = "node-header";
      header.id = "header-" + node.id;

      var badgeType = document.createElement("span");
      badgeType.className = "node-badge-type";
      badgeType.textContent = node.type === "dungeon" ? (state.lang === "zh" ? "神殿" : "DUNGEON") : (state.lang === "zh" ? "区域" : "FIELD");

      var titleText = document.createElement("span");
      titleText.className = "node-title-txt";
      titleText.textContent = state.lang === "zh" ? node.zh : node.en;

      header.appendChild(badgeType);
      header.appendChild(titleText);
      card.appendChild(header);

      // 区域手绘地图底图
      var img = document.createElement("img");
      img.className = "node-map-img";
      img.id = "img-" + node.id;
      img.alt = node.en;
      img.draggable = false;
      img.decoding = "async";
      var mapSrc = (state.era === "Adult" && node.adultMap) ? node.adultMap : (node.childMap || node.adultMap);
      img.src = mapSrc;
      card.appendChild(img);

      // 节点内部点位层（严格对齐 object-fit: contain 后的底图实际像素矩形）
      var initRect = getNodeImageRect(node, null);
      var pinsBox = document.createElement("div");
      pinsBox.className = "node-pins";
      pinsBox.id = "pins-" + node.id;
      applyOverlayRect(pinsBox, initRect);
      card.appendChild(pinsBox);

      // 节点内部真实出入口传送门地标层 (Gateways Layer)
      var gatewaysBox = document.createElement("div");
      gatewaysBox.className = "node-gateways";
      gatewaysBox.id = "gateways-" + node.id;
      applyOverlayRect(gatewaysBox, initRect);

      img.addEventListener("load", function () {
        var r = getNodeImageRect(node, img);
        applyOverlayRect(pinsBox, r);
        applyOverlayRect(gatewaysBox, r);
      });
      if (node.gateways && node.gateways.length > 0) {
        node.gateways.forEach(function (gw) {
          var gwEl = document.createElement("div");
          gwEl.className = "map-gateway";
          gwEl.id = "gw-" + gw.id;
          gwEl.style.left = gw.x + "%";
          gwEl.style.top = gw.y + "%";
          var targetNodeObj = NODES.find(function (n) { return n.id === gw.target; });
          var targetName = targetNodeObj ? (state.lang === "zh" ? targetNodeObj.zh : targetNodeObj.en) : gw.target;
          var gwName = state.lang === "zh" ? gw.zh : gw.en;
          gwEl.title = gwName + " ➜ " + targetName;

          gwEl.innerHTML = '<span class="gateway-icon">🚪</span><span class="gateway-label">' + gwName + '</span>';

          // 悬停高亮连线与两端传送门
          gwEl.addEventListener("mouseenter", function (e) {
            e.stopPropagation();
            highlightGatewayPortal(gw, node.id, true);
          });
          gwEl.addEventListener("mouseleave", function (e) {
            e.stopPropagation();
            highlightGatewayPortal(gw, node.id, false);
          });

          // 点击平滑飞跃到目标区域
          gwEl.addEventListener("click", function (e) {
            e.stopPropagation();
            jumpToGatewayTarget(gw, node.id);
          });

          gatewaysBox.appendChild(gwEl);
        });
      }
      card.appendChild(gatewaysBox);

      // 拓扑图保持单张总览，迷宫楼层切换专注留在区域地图 (#regionFloorBar)

      // 悬停高亮与相连连线
      card.addEventListener("mouseenter", function () {
        highlightEdges(node.id, true);
      });
      card.addEventListener("mouseleave", function () {
        highlightEdges(node.id, false);
      });

      // 点击节点居中放大 (仅单击有效，拖动松手不触发)
      card.addEventListener("click", function (e) {
        if (state.dragMoved) return;
        if (e.target.closest(".map-pin") || e.target.closest(".map-gateway") || e.target.closest(".floor-btn")) return;
        focusNode(node.id, 1.25);
      });

      // 双击节点卡片：进入该区域单图
      card.addEventListener("dblclick", function (e) {
        if (e.target.closest(".map-pin") || e.target.closest(".map-gateway") || e.target.closest(".floor-btn")) return;
        e.stopPropagation();
        openRegion(node.id);
      });

      nodesLayer.appendChild(card);
    });

    // 3. 渲染 SVG 连接线 (标准思维导图平滑树状连线与出入口路标)
    svg.innerHTML = "";
    EDGES.forEach(function (edge, idx) {
      var n1 = nodeById[edge.from];
      var n2 = nodeById[edge.to];
      if (!n1 || !n2) return;

      var b1 = {
        left: n1.x + state.originOffsetX,
        right: n1.x + state.originOffsetX + n1.w,
        top: n1.y + state.originOffsetY,
        bottom: n1.y + state.originOffsetY + n1.h,
        cx: n1.x + state.originOffsetX + n1.w / 2,
        cy: n1.y + state.originOffsetY + n1.h / 2
      };
      var b2 = {
        left: n2.x + state.originOffsetX,
        right: n2.x + state.originOffsetX + n2.w,
        top: n2.y + state.originOffsetY,
        bottom: n2.y + state.originOffsetY + n2.h,
        cx: n2.x + state.originOffsetX + n2.w / 2,
        cy: n2.y + state.originOffsetY + n2.h / 2
      };

      var p1x, p1y, p2x, p2y, c1x, c1y, c2x, c2y;
      var gw1 = null;
      var gw2 = null;

      if (n1.gateways && n1.gateways.length > 0) {
        gw1 = n1.gateways.find(function (g) { return g.id === edge.fromGw || g.target === edge.to; });
      }
      if (n2.gateways && n2.gateways.length > 0) {
        gw2 = n2.gateways.find(function (g) { return g.id === edge.toGw || g.target === edge.from; });
      }

      var r1 = getNodeImageRect(n1, null);
      var r2 = getNodeImageRect(n2, null);

      if (gw1) {
        p1x = b1.left + r1.ox + r1.rw * (gw1.x / 100);
        p1y = b1.top + r1.oy + r1.rh * (gw1.y / 100);
      } else {
        p1x = b1.cx;
        p1y = b1.cy;
      }

      if (gw2) {
        p2x = b2.left + r2.ox + r2.rw * (gw2.x / 100);
        p2y = b2.top + r2.oy + r2.rh * (gw2.y / 100);
      } else {
        p2x = b2.cx;
        p2y = b2.cy;
      }

      var dx = p2x - p1x;
      var dy = p2y - p1y;
      var dist = Math.hypot(dx, dy) || 1;

      if (edge.type === "shortcut") {
        // 近道快捷连线采用柔和大弧线
        var normX = -dy / dist;
        var normY = dx / dist;
        var arcOffset = Math.min(180, dist * 0.22);
        c1x = p1x + dx * 0.35 + normX * arcOffset;
        c1y = p1y + dy * 0.35 + normY * arcOffset;
        c2x = p1x + dx * 0.65 + normX * arcOffset;
        c2y = p1y + dy * 0.65 + normY * arcOffset;
      } else if (Math.abs(dy) > Math.abs(dx) * 0.75) {
        // 主垂直走向 (例如从科奇里上层树洞往北连入迷失森林入口)
        c1x = p1x;
        c1y = p1y + dy * 0.5;
        c2x = p2x;
        c2y = p2y - dy * 0.5;
      } else {
        // 主水平走向 (例如从科奇里东部树干进入德库树)
        c1x = p1x + dx * 0.5;
        c1y = p1y;
        c2x = p2x - dx * 0.5;
        c2y = p2y;
      }

      var d = "M " + p1x + " " + p1y + " C " + c1x + " " + c1y + ", " + c2x + " " + c2y + ", " + p2x + " " + p2y;

      // 宽热区透明连线 (极大改善细线条悬停与点击命中率)
      var hitPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      hitPath.setAttribute("d", d);
      hitPath.setAttribute("class", "edge-hitarea");
      svg.appendChild(hitPath);

      var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("class", "edge-path " + edge.type);
      path.setAttribute("id", "edge-" + edge.from + "-" + edge.to);
      svg.appendChild(path);

      // 连线中心路标文字
      var midX = (p1x + p2x) / 2;
      var midY = (p1y + p2y) / 2;
      if (edge.type === "shortcut") {
        midX = (c1x + c2x) / 2;
        midY = (c1y + c2y) / 2;
      }
      var labelTxt = state.lang === "zh" ? edge.zh : edge.en;

      var g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "edge-label-group");
      g.setAttribute("id", "edge-label-" + edge.from + "-" + edge.to);

      var textW = labelTxt.length * 13 + 22;
      var rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", midX - textW / 2);
      rect.setAttribute("y", midY - 12);
      rect.setAttribute("width", textW);
      rect.setAttribute("height", 24);
      rect.setAttribute("class", "edge-label-bg");

      var text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", midX);
      text.setAttribute("y", midY);
      text.setAttribute("class", "edge-label");
      text.textContent = labelTxt;

      g.appendChild(rect);
      g.appendChild(text);
      svg.appendChild(g);

      // 悬停提示与点击双向跳转事件
      function handleEdgeHover(e) {
        path.classList.add("highlight");
        showEdgeTooltip(edge, n1, n2, e);
      }
      function handleEdgeLeave() {
        path.classList.remove("highlight");
        hideEdgeTooltip();
      }
      function handleEdgeClick(e) {
        e.stopPropagation();
        toggleEdgeJump(edge);
      }

      hitPath.addEventListener("mouseenter", handleEdgeHover);
      hitPath.addEventListener("mousemove", handleEdgeHover);
      hitPath.addEventListener("mouseleave", handleEdgeLeave);
      hitPath.addEventListener("click", handleEdgeClick);

      path.addEventListener("mouseenter", handleEdgeHover);
      path.addEventListener("mousemove", handleEdgeHover);
      path.addEventListener("mouseleave", handleEdgeLeave);
      path.addEventListener("click", handleEdgeClick);

      g.addEventListener("mouseenter", handleEdgeHover);
      g.addEventListener("mousemove", handleEdgeHover);
      g.addEventListener("mouseleave", handleEdgeLeave);
      g.addEventListener("click", handleEdgeClick);
    });

    // 初始居中聚焦在海拉鲁平原核心 hub，视野舒适，纵览周边相连森林与城镇
    setTimeout(function () {
      if (state.mode === "topology") focusNode("HyruleField", 0.52);
    }, 60);
    renderAllPins();
    updateCategoriesCount();
    updateProgress();
  }

  // -------------------------------------------------------------
  // 出入口与近道悬浮说明框与双向跳转
  // -------------------------------------------------------------
  function showEdgeTooltip(edge, n1, n2, e) {
    var tt = $("edgeTooltip");
    if (!tt) return;

    var badge = $("edgeTtBadge");
    var title = $("edgeTtTitle");
    var route = $("edgeTtRoute");
    var desc = $("edgeTtDesc");

    badge.className = "edge-tt-badge " + edge.type;
    badge.textContent = edge.type === "shortcut" ? "🌀 隐藏近道" : (edge.type === "dungeon" ? "⛩️ 神殿出入口" : "🚪 区域通路");
    title.textContent = state.lang === "zh" ? edge.zh : edge.en;
    route.textContent = (state.lang === "zh" ? n1.zh : n1.en) + " ⟷ " + (state.lang === "zh" ? n2.zh : n2.en);
    desc.textContent = state.lang === "zh" ? (edge.descZh || "游戏内直接相通的出入口路径") : (edge.descEn || "Direct in-game passage between areas");

    tt.hidden = false;
    var stageRect = $("mapStage").getBoundingClientRect();
    var tipX = e.clientX - stageRect.left;
    var tipY = e.clientY - stageRect.top;
    tt.style.left = tipX + "px";
    tt.style.top = (tipY - 14) + "px";
  }

  function hideEdgeTooltip() {
    var tt = $("edgeTooltip");
    if (tt) tt.hidden = true;
  }

  // 沿连线在两端地图之间来回跳转 (双向切换)
  function toggleEdgeJump(edge) {
    var n1 = NODES.find(function (n) { return n.id === edge.from; });
    var n2 = NODES.find(function (n) { return n.id === edge.to; });
    if (!n1 || !n2) return;

    var stage = $("mapStage");
    var sw = stage.clientWidth || 1200;
    var sh = stage.clientHeight || 800;

    var camWorldX = (sw / 2 - state.tx) / state.zoom;
    var camWorldY = (sh / 2 - state.ty) / state.zoom;

    var c1x = n1.x + state.originOffsetX + n1.w / 2;
    var c1y = n1.y + state.originOffsetY + n1.h / 2;
    var c2x = n2.x + state.originOffsetX + n2.w / 2;
    var c2y = n2.y + state.originOffsetY + n2.h / 2;

    var dist1 = Math.hypot(camWorldX - c1x, camWorldY - c1y);
    var dist2 = Math.hypot(camWorldX - c2x, camWorldY - c2y);

    // 离哪端近就跳转到另一端，实现点击来回自如切换
    var targetNode = (dist1 < dist2) ? n2 : n1;
    focusNode(targetNode.id, Math.max(state.zoom, 0.72));

    var card = $("node-" + targetNode.id);
    if (card) {
      card.style.transition = "box-shadow 0.25s, transform 0.25s";
      card.style.boxShadow = "0 0 35px #38bdf8, 0 0 15px #38bdf8";
      setTimeout(function () {
        card.style.boxShadow = "";
      }, 1200);
    }
  }

  // 高亮特定传送门出入口及连线
  function highlightGatewayPortal(gw, sourceNodeId, enable) {
    var gwEl = $("gw-" + gw.id);
    if (gwEl) {
      if (enable) gwEl.classList.add("highlight");
      else gwEl.classList.remove("highlight");
    }

    // 寻找目标节点对应出入口
    var targetNode = NODES.find(function (n) { return n.id === gw.target; });
    if (targetNode && targetNode.gateways) {
      var oppositeGw = targetNode.gateways.find(function (g) { return g.target === sourceNodeId; });
      if (oppositeGw) {
        var oppEl = $("gw-" + oppositeGw.id);
        if (oppEl) {
          if (enable) oppEl.classList.add("highlight");
          else oppEl.classList.remove("highlight");
        }
      }
    }

    // 高亮相连连线
    EDGES.forEach(function (e) {
      if ((e.from === sourceNodeId && e.to === gw.target) || (e.from === gw.target && e.to === sourceNodeId)) {
        var path = $("edge-" + e.from + "-" + e.to);
        if (path) {
          if (enable) path.classList.add("highlight");
          else path.classList.remove("highlight");
        }
      }
    });
  }

  // 点击传送门直接平滑飞跃至目标地图
  function jumpToGatewayTarget(gw, sourceNodeId) {
    if (!gw.target) return;
    focusNode(gw.target, Math.max(state.zoom, 1.0));

    var targetCard = $("node-" + gw.target);
    if (targetCard) {
      targetCard.style.transition = "box-shadow 0.25s, transform 0.25s";
      targetCard.style.boxShadow = "0 0 35px #38bdf8, 0 0 15px #38bdf8";
      setTimeout(function () {
        targetCard.style.boxShadow = "";
      }, 1200);
    }

    // 目标端传送门呼吸动画
    var targetNode = NODES.find(function (n) { return n.id === gw.target; });
    if (targetNode && targetNode.gateways) {
      var oppGw = sourceNodeId ? targetNode.gateways.find(function (g) { return g.target === sourceNodeId; }) : null;
      if (!oppGw && targetNode.gateways.length > 0) oppGw = targetNode.gateways[0];
      if (oppGw) {
        var oppEl = $("gw-" + oppGw.id);
        if (oppEl) {
          oppEl.classList.add("highlight");
          setTimeout(function () { oppEl.classList.remove("highlight"); }, 1800);
        }
      }
    }
  }

  // 高亮相连的连线
  function highlightEdges(nodeId, enable) {
    EDGES.forEach(function (e) {
      if (e.from === nodeId || e.to === nodeId) {
        var path = $("edge-" + e.from + "-" + e.to);
        if (path) {
          if (enable) path.classList.add("highlight");
          else path.classList.remove("highlight");
        }
      }
    });
  }

  // 更新时代贴图
  function updateEraTextures() {
    NODES.forEach(function (node) {
      var img = $("img-" + node.id);
      if (img) {
        var mapSrc = (state.era === "Adult" && node.adultMap) ? node.adultMap : (node.childMap || node.adultMap);
        img.src = mapSrc;
      }
    });
  }

  // 切换地下城神殿楼层
  function switchDungeonFloor(node, floor) {
    var img = $("img-" + node.id);
    if (!img) return;

    if (floor === "All") {
      img.src = (state.era === "Adult" && node.adultMap) ? node.adultMap : (node.childMap || node.adultMap);
    } else {
      var dMaps = TOPOLOGY.dungeonFloorMaps;
      if (dMaps && dMaps[node.id] && dMaps[node.id][floor]) {
        img.src = dMaps[node.id][floor];
      }
    }
    renderAllPins();
  }

  // -------------------------------------------------------------
  // 点位渲染与交互
  // -------------------------------------------------------------
  // 画布图标基准尺寸：桌面 36 / 手机 30（原版 MapIcon 自带深褐描边，无需缩小）
  function pinIconSize(isTopo) {
    if (isTopo) return (window.innerWidth <= 900) ? 22 : 26;
    return (window.innerWidth <= 900) ? 30 : 36;
  }

  function closeClusterMenu() {
    var m = $("pinClusterMenu");
    if (m) { m.hidden = true; m.innerHTML = ""; }
  }

  function openClusterMenu(cluster, clientX, clientY) {
    var m = $("pinClusterMenu");
    var stage = $("mapStage");
    if (!m || !stage) return;
    var sRect = stage.getBoundingClientRect();
    m.innerHTML = '<div class="pin-cluster-head">' +
      (state.lang === "zh" ? ("此处有 " + cluster.length + " 个重叠点位") : (cluster.length + " overlapping pins")) +
      "</div>";
    cluster.forEach(function (p) {
      var btn = document.createElement("button");
      btn.type = "button";
      var done = !!state.donePins[p.id];
      var cls = "pin-cluster-item" + (done ? (isCollectCat(p.cat) ? " is-done" : " is-visited") : "");
      btn.className = cls;
      var label = state.lang === "zh" ? (p.zh || p.en || p.id) : (p.en || p.zh || p.id);
      btn.innerHTML =
        ICONS.html(p.cat, 18, done, p.id) +
        '<span class="pin-cluster-name">' + label + "</span>" +
        (done ? '<span class="pin-cluster-chk">✓</span>' : "");
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        closeClusterMenu();
        selectPin(p);
      });
      m.appendChild(btn);
    });
    m.hidden = false;
    var left = Math.min(Math.max(10, clientX - sRect.left + 10), Math.max(10, sRect.width - m.offsetWidth - 12));
    var top = Math.min(Math.max(10, clientY - sRect.top + 10), Math.max(10, sRect.height - m.offsetHeight - 12));
    m.style.left = left + "px";
    m.style.top = top + "px";
  }

  function isPinVisible(pin) {
    if (state.era !== "All") {
      if (pin.era !== "Both" && pin.era !== state.era) return false;
    }
    if (!state.activeCats.has(pin.cat)) return false;
    if (state.hideDone && state.donePins[pin.id]) return false;
    if (window.OOT_RADAR && window.OOT_RADAR.shouldHidePin(pin, state.era, !!state.donePins[pin.id])) return false;
    return true;
  }

  function renderAllPins() {
    NODES.forEach(function (node) {
      var box = $("pins-" + node.id);
      if (box) box.innerHTML = "";
    });

    PINS.forEach(function (pin) {
      if (!isPinVisible(pin) || isPinFoldedIntoHost(pin)) return;

      // 神殿楼层过滤：若该神殿选定了具体楼层，非本楼层的点位暂时隐藏
      var hostNode = NODES.find(function (n) { return n.id === pin.area || n.id === pin.map; });
      if (hostNode && hostNode.type === "dungeon" && hostNode.currentFloor && hostNode.currentFloor !== "All") {
        if (pin.area !== hostNode.currentFloor) return;
      }

      var targetBox = $("pins-" + pin.area);
      if (!targetBox) {
        // 如果是迷宫点位直接挂在对应迷宫节点上
        if (pin.map && pin.map !== "hyrule") {
          targetBox = $("pins-" + pin.map);
        }
      }
      if (!targetBox) return;

      var isDone = !!state.donePins[pin.id];
      var isLocked = !!(window.OOT_RADAR && window.OOT_RADAR.isEnabled() && !isDone && window.OOT_RADAR.evaluatePin(pin, state.era, isDone).state === "locked");
      var el = document.createElement("div");
      el.className = "map-pin" +
                     pinDoneClass(pin) +
                     (isLocked ? " pin-locked" : "") +
                     (state.selectedPinId === pin.id ? " selected" : "");
      el.id = "pin-" + pin.id;
      el.style.left = pin.x + "%";
      el.style.top = pin.y + "%";

      var gCnt = visibleSubPinCount(pin);
      el.innerHTML = ICONS.html(pin.cat, pinIconSize(true), isDone, pin.id) +
        (gCnt > 0 ? '<span class="pin-group-badge">' + (gCnt + 1) + '</span>' : '') +
        (isLocked ? '<span class="pin-lock-badge" aria-hidden="true"><svg viewBox="0 0 12 12" width="8" height="8"><path fill="currentColor" d="M3.5 5V3.5a2.5 2.5 0 0 1 5 0V5h.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h.5zm1.5 0h2V3.5a1 1 0 0 0-2 0V5z"/></svg></span>' : '');

      // 点位拖拽微调支持
      el.addEventListener("mousedown", function (e) {
        if (calState.active) {
          e.stopPropagation();
          calState.draggingPin = pin;
          calState.targetBox = targetBox;
        }
      });

      el.addEventListener("click", function (e) {
        e.stopPropagation();
        if (!calState.active) {
          selectPin(pin);
        }
      });

      targetBox.appendChild(el);
    });

    if (state.mode === "region") renderRegionPins();
    renderWorldPins();
  }

  var CARD_SCHEMA = {
    gossip:   [
      { id: "req",    zh: "前置", en: "Req" },
      { id: "next",   zh: "后续", en: "Next" },
      { id: "reward", zh: "奖励", en: "Rumor" },
      { id: "tip",    zh: "提示", en: "Tip" },
      { id: "coord",  zh: "坐标", en: "Coord" }
    ],
    minigame: [
      { id: "req",    zh: "前置", en: "Req" },
      { id: "next",   zh: "后续", en: "Next" },
      { id: "reward", zh: "奖励", en: "Reward" },
      { id: "tip",    zh: "提示", en: "Tip" },
      { id: "coord",  zh: "坐标", en: "Coord" }
    ],
    shop:     [
      { id: "req",    zh: "前置", en: "Req" },
      { id: "next",   zh: "后续", en: "Next" },
      { id: "reward", zh: "商品", en: "Stock" },
      { id: "tip",    zh: "提示", en: "Tip" },
      { id: "coord",  zh: "坐标", en: "Coord" }
    ],
    boss:     [
      { id: "req",    zh: "前置", en: "Req" },
      { id: "next",   zh: "后续", en: "Next" },
      { id: "reward", zh: "奖励", en: "Drop" },
      { id: "tip",    zh: "打法", en: "Tip" },
      { id: "coord",  zh: "坐标", en: "Coord" }
    ],
    chest:    [
      { id: "req",    zh: "前置", en: "Req" },
      { id: "loc",    zh: "位置", en: "Loc" },
      { id: "reward", zh: "奖励", en: "Item" },
      { id: "tip",    zh: "提示", en: "Tip" },
      { id: "coord",  zh: "坐标", en: "Coord" }
    ],
    collect:  [
      { id: "req",    zh: "前置", en: "Req" },
      { id: "next",   zh: "后续", en: "Next" },
      { id: "loc",    zh: "位置", en: "Loc" },
      { id: "reward", zh: "奖励", en: "Reward" },
      { id: "tip",    zh: "提示", en: "Tip" },
      { id: "coord",  zh: "坐标", en: "Coord" }
    ],
    facility: [
      { id: "req",    zh: "前置", en: "Req" },
      { id: "next",   zh: "后续", en: "Next" },
      { id: "reward", zh: "奖励", en: "Reward" },
      { id: "tip",    zh: "提示", en: "Tip" },
      { id: "coord",  zh: "坐标", en: "Coord" }
    ],
    landmark: [
      { id: "req",    zh: "前置", en: "Req" },
      { id: "next",   zh: "后续", en: "Next" },
      { id: "reward", zh: "奖励", en: "Reward" },
      { id: "tip",    zh: "提示", en: "Tip" },
      { id: "coord",  zh: "坐标", en: "Coord" }
    ]
  };

  function makeCardLinkBtn(pinId, label) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dc-link" + (state.donePins[pinId] ? " is-done" : "");
    btn.textContent = label;
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      jumpToPinById(pinId);
    });
    return btn;
  }

  function appendRichText(container, text) {
    var re = /\[\[([^|\]]+)\|([^\]]+)\]\]/g;
    var last = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) {
        container.appendChild(document.createTextNode(text.slice(last, m.index)));
      }
      var targetId = m[1].trim();
      var label = m[2].trim();
      if (PIN_BY_ID[targetId]) {
        container.appendChild(makeCardLinkBtn(targetId, label));
      } else {
        container.appendChild(document.createTextNode(label));
      }
      last = m.index + m[0].length;
    }
    if (last < text.length) {
      container.appendChild(document.createTextNode(text.slice(last)));
    }
  }

  function renderSlotTokens(container, tokens, separator) {
    container.innerHTML = "";
    if (!tokens || !tokens.length) return false;
    var sepText = separator != null ? separator : "/";
    tokens.forEach(function (tok, idx) {
      if (idx > 0 && sepText) {
        var sep = document.createElement("span");
        sep.className = "dc-sep";
        sep.textContent = sepText;
        container.appendChild(sep);
      }
      if (typeof tok === "string") {
        appendRichText(container, tok);
      } else if (tok && tok.pinId && PIN_BY_ID[tok.pinId]) {
        container.appendChild(makeCardLinkBtn(tok.pinId, tok.label || PIN_BY_ID[tok.pinId].shortZh || tok.pinId));
      } else if (tok && tok.text) {
        appendRichText(container, tok.text);
      }
    });
    return container.childNodes.length > 0;
  }

  function extractEmbeddedPinIds(str) {
    var ids = {};
    if (!str) return ids;
    var re = /\[\[([^|\]]+)\|([^\]]+)\]\]/g;
    var m;
    while ((m = re.exec(str)) !== null) {
      ids[m[1].trim()] = true;
    }
    return ids;
  }

  function updateCardDoneBtn(pin) {
    var btn = $("cardDoneBtn");
    if (!btn || !pin) return;
    var isZh = state.lang === "zh";
    var done = !!state.donePins[pin.id];
    btn.classList.toggle("is-done", done);
    if (done) {
      if (isCollectCat(pin.cat)) btn.textContent = isZh ? "已收集 ✓" : "Collected ✓";
      else if (QUEST_CATS[pin.cat]) btn.textContent = isZh ? "已完成 ✓" : "Completed ✓";
      else btn.textContent = isZh ? "已访问 ✓" : "Visited ✓";
    } else {
      if (isCollectCat(pin.cat)) btn.textContent = isZh ? "标记已收集" : "Mark Collected";
      else if (QUEST_CATS[pin.cat]) btn.textContent = isZh ? "标记已完成" : "Mark Completed";
      else btn.textContent = isZh ? "标记已访问" : "Mark Visited";
    }
  }

  function formatSubPinLabel(hostPin, subPin, isZh) {
    var base = isZh ? (subPin.shortZh || subPin.zh) : (subPin.en || subPin.shortZh || subPin.zh);
    if (isZh && hostPin && Array.isArray(hostPin.subPins)) {
      var catCount = 0;
      hostPin.subPins.forEach(function (sid) {
        var sp = PIN_BY_ID[sid];
        if (sp && sp.cat === subPin.cat) catCount++;
      });
      if (catCount <= 1) {
        base = base.replace(/（(?!\d+）)[^）]*）$/, "");
        if (subPin.cat === "heartc") {
          base = base.replace(/[:：].*$/, "");
        }
      }
    }
    return (subPin.seq ? "#" + subPin.seq + " " : "") + base;
  }

  function selectPin(pin) {
    if (window.OOT_QUESTS_API && window.OOT_QUESTS_API.closeCardOnly) {
      window.OOT_QUESTS_API.closeCardOnly();
    }
    state.selectedPinId = pin.id;

    var anchorPinId = isPinFoldedIntoHost(pin) ? pin.hostPinId : pin.id;
    var prev = document.querySelectorAll(".map-pin.selected");
    prev.forEach(function (el) { el.classList.remove("selected"); });
    var cur = $("pin-" + anchorPinId);
    if (cur) cur.classList.add("selected");
    var rcur = $("rpin-" + anchorPinId);
    if (rcur) rcur.classList.add("selected");

    var card = $("detailCard");
    var isZh = state.lang === "zh";

    // 第1行：仅分类徽标 + ‹ › ×
    var catObj = CATS.find(function (c) { return c.id === pin.cat; });
    var catTag = $("cardCatTag");
    var catLabel = catObj ? (isZh ? catObj.zh.replace(/（[^）]*）/g, "") : catObj.en) : pin.cat;
    catTag.textContent = catLabel;
    var catColor = (catObj && catObj.badge) || ICONS.color(pin.cat);
    catTag.style.background = catColor + "24";
    catTag.style.color = catColor;

    var pager = $("cardPager");
    var prevBtn = $("cardPrevBtn");
    var nextBtn = $("cardNextBtn");
    if (pager && prevBtn && nextBtn) {
      var catList = getSameCatList(pin.cat, pin.id);
      if (catList.length > 1) {
        var curIdx = catList.findIndex(function (x) { return x.id === pin.id; });
        if (curIdx < 0) curIdx = 0;
        var prevTarget = catList[(curIdx - 1 + catList.length) % catList.length];
        var nextTarget = catList[(curIdx + 1) % catList.length];
        var prevNum = curIdx === 0 ? catList.length : curIdx;
        var nextNum = curIdx + 2 > catList.length ? 1 : curIdx + 2;
        pager.hidden = false;
        prevBtn.title = (isZh ? "上一个 (" : "Prev (") + prevNum + "/" + catList.length + ")：" + (isZh ? (prevTarget.shortZh || prevTarget.zh) : prevTarget.en);
        nextBtn.title = (isZh ? "下一个 (" : "Next (") + nextNum + "/" + catList.length + ")：" + (isZh ? (nextTarget.shortZh || nextTarget.zh) : nextTarget.en);
        prevBtn.onclick = function (ev) {
          ev.stopPropagation();
          jumpToPinById(prevTarget.id);
        };
        nextBtn.onclick = function (ev) {
          ev.stopPropagation();
          jumpToPinById(nextTarget.id);
        };
      } else {
        pager.hidden = true;
      }
    }

    // 第2行：金底 #序号 + 精简标题
    var seqBadge = $("cardSeqBadge");
    if (seqBadge) {
      seqBadge.hidden = !pin.seq;
      if (pin.seq) seqBadge.textContent = "#" + pin.seq;
    }
    $("cardTitle").textContent = isZh ? (pin.shortZh || pin.zh) : (pin.en || pin.shortZh || pin.zh);

    // 极简细 Tab（仅重叠点位出现）
    var tabsWrap = $("cardGroupTabs");
    if (tabsWrap) {
      var groupMembers = getPinGroupMembers(pin);
      tabsWrap.innerHTML = "";
      if (groupMembers.length > 1) {
        tabsWrap.hidden = false;
        var hostMember = groupMembers[0];
        groupMembers.forEach(function (gm) {
          var tBtn = document.createElement("button");
          tBtn.type = "button";
          tBtn.className = "dc-group-tab" + (gm.id === pin.id ? " active" : "") + (state.donePins[gm.id] ? " done" : "");
          if (gm.hostPinId) {
            tBtn.textContent = formatSubPinLabel(hostMember, gm, isZh);
          } else {
            tBtn.textContent = isZh ? (gm.shortZh || gm.zh) : (gm.en || gm.shortZh || gm.zh);
          }
          tBtn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            selectPin(gm);
          });
          tabsWrap.appendChild(tBtn);
        });
      } else {
        tabsWrap.hidden = true;
      }
    }

    // 解析关系 links（前置 vs 后续）
    var validLinks = Array.isArray(pin.links) ? pin.links.filter(function (lk) {
      return lk && lk.pinId && PIN_BY_ID[lk.pinId];
    }) : [];
    var rawReqStr = pin.req || "";
    var embeddedIds = extractEmbeddedPinIds(rawReqStr);
    var reqLinks = [];
    var nextLinks = [];
    validLinks.forEach(function (lk) {
      var lbl = lk.label || "";
      var isReqLike = /^(前置|依赖|需要|#[1-4]\s)/.test(lbl);
      if (isReqLike) {
        if (!embeddedIds[lk.pinId]) {
          var cleanLbl = lbl.replace(/^前置[:：]\s*/, "");
          reqLinks.push({ pinId: lk.pinId, label: cleanLbl });
        }
      } else {
        nextLinks.push({ pinId: lk.pinId, label: lbl.replace(/^后续[:：]\s*/, "") });
      }
    });

    // 构造各标准槽位数据
    var reqTokens = [];
    var rawReqPlain = rawReqStr.replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, "$1");
    if (pin.era === "Child" && rawReqPlain.indexOf("幼年") === -1 && isZh) reqTokens.push("幼年林克");
    else if (pin.era === "Adult" && rawReqPlain.indexOf("成年") === -1 && isZh) reqTokens.push("成年林克");
    if (pin.time === "Night" && !/夜/.test(rawReqPlain) && isZh) reqTokens.push("黑夜");
    else if (pin.time === "Day" && rawReqPlain.indexOf("白天") === -1 && isZh) reqTokens.push("白天");
    if (rawReqStr) {
      rawReqStr.split(/\s+\/\s+|\s*·\s*/).forEach(function (part) {
        var s = part.trim();
        if (s) reqTokens.push(s);
      });
    }
    reqLinks.forEach(function (rl) { reqTokens.push(rl); });

    var hostId = (pin.map && pin.map !== "hyrule") ? pin.map : pin.area;
    var hostRegion = REGIONS.find(function (r) { return r.id === hostId; });
    var regionName = hostRegion ? (isZh ? hostRegion.zh : hostRegion.en) : hostId;
    var floorTxt = (pin.map && pin.map !== "hyrule" && pin.area) ? pin.area : "";
    var locParts = [];
    if (regionName) locParts.push(regionName);
    if (floorTxt) locParts.push(floorTxt);
    if (isZh && pin.loc && pin.loc !== regionName) locParts.push(pin.loc);
    var locText = locParts.join(" · ");

    var tpl = pin.tpl || "collect";
    var rewardTokens = [];
    if (tpl === "gossip") {
      if (isZh && pin.rumor) {
        var rumorPrefix = pin.cat === "fairynote" ? "妖精的思绪：「" : "石碑传闻：「";
        rewardTokens.push(rumorPrefix + pin.rumor + "」");
      }
    } else if (!pin.hostPinId && Array.isArray(pin.subPins) && pin.subPins.length) {
      var nonNpcSubs = pin.subPins.map(function (sid) { return PIN_BY_ID[sid]; }).filter(function (sp) {
        return sp && sp.cat !== "npc";
      });
      var subShortSet = {};
      nonNpcSubs.forEach(function (sp) {
        var rawNm = isZh ? (sp.shortZh || sp.zh) : sp.en;
        var dispLabel = formatSubPinLabel(pin, sp, isZh);
        subShortSet[rawNm] = true;
        subShortSet[dispLabel.replace(/^#\d+\s+/, "")] = true;
        rewardTokens.push({
          pinId: sp.id,
          label: dispLabel
        });
      });
      var rawRwd = isZh ? (pin.reward || "") : (pin.rewardEn || "");
      if (rawRwd) {
        rawRwd.split(/\s+\/\s+|\s+\+\s+/).forEach(function (part) {
          var s = part.trim();
          if (!s) return;
          var duplicated = Object.keys(subShortSet).some(function (nm) {
            return s.indexOf(nm) !== -1 || nm.indexOf(s) !== -1;
          });
          if (!duplicated) rewardTokens.push(s);
        });
      }
    } else if (pin.cat !== "heart" && pin.cat !== "skull") {
      var rwd = isZh ? (pin.reward || "") : (pin.rewardEn || "");
      if (rwd) {
        rwd.split(/\s+\/\s+/).forEach(function (part) {
          var s = part.trim();
          if (s) rewardTokens.push(s);
        });
      }
    }

    var howTxt = isZh ? (pin.howto || pin.descZh || "") : (pin.howtoEn || pin.descEn || "");
    var noteTxt = isZh ? (pin.note || "") : (pin.noteEn || "");
    var tipParts = [];
    if (howTxt) tipParts.push(howTxt.replace(/[。；\s]+$/, ""));
    if (noteTxt && noteTxt !== howTxt) tipParts.push(noteTxt.replace(/[。；\s]+$/, ""));
    var tipText = tipParts.join("；");

    // 按当前类型 schema 渲染并重排各标准槽位
    var schema = CARD_SCHEMA[tpl] || CARD_SCHEMA.collect;
    var slotsWrap = $("cardSlots");
    var allSlotIds = ["req", "next", "loc", "reward", "tip", "coord"];
    allSlotIds.forEach(function (sid) {
      var el = $("slot-" + sid);
      if (el) {
        el.hidden = true;
        el.classList.remove("is-first");
      }
    });

    var firstVisibleAssigned = false;
    schema.forEach(function (cfg) {
      var slotEl = $("slot-" + cfg.id);
      if (!slotEl) return;
      slotsWrap.appendChild(slotEl);

      var kEl = $("slot" + cfg.id.charAt(0).toUpperCase() + cfg.id.slice(1) + "K");
      if (kEl) kEl.textContent = isZh ? cfg.zh : cfg.en;

      var hasContent = false;
      if (cfg.id === "req") {
        hasContent = renderSlotTokens($("slotReqV"), reqTokens, "/");
      } else if (cfg.id === "next") {
        hasContent = renderSlotTokens($("slotNextV"), nextLinks, "/");
      } else if (cfg.id === "loc") {
        var locEl = $("slotLocV");
        locEl.textContent = locText;
        hasContent = !!locText;
      } else if (cfg.id === "reward") {
        hasContent = renderSlotTokens($("slotRewardV"), rewardTokens, "/");
      } else if (cfg.id === "tip") {
        var tipEl = $("slotTipV");
        tipEl.innerHTML = "";
        if (tipText) {
          appendRichText(tipEl, tipText);
          hasContent = true;
        }
        var spHref = "";
        var spLbl = "";
        if (pin.id === "dream-pandemonium" || pin.cat === "owl") {
          spHref = "guide.html#tab=pandemonium";
          spLbl = isZh ? "📖 查看万魔殿全攻略 →" : "📖 Pandemonium Guide →";
        } else if (pin.id === "MG-006") {
          spHref = "guide.html#tab=fishing";
          spLbl = isZh ? "📖 查看钓鱼全指南 & 沉水假饵图 →" : "📖 Fishing & Lure Guide →";
        } else if (pin.cat === "fairynote") {
          spHref = "guide.html#tab=fairynote";
          spLbl = isZh ? "📖 查看全部 23 条妖精的思绪 →" : "📖 All 23 Fairy's Notes →";
        } else if (pin.cat === "scarecrow" || pin.cat === "cow" || pin.cat === "merchant") {
          spHref = "guide.html#tab=remake-misc";
          spLbl = isZh ? "📖 查看小贩果·奶牛·稻草人速查 →" : "📖 Scrub · Cow · Scarecrow →";
        }
        if (spHref) {
          if (hasContent) tipEl.appendChild(document.createElement("br"));
          var spA = document.createElement("a");
          spA.href = spHref;
          spA.className = "dc-inline-link";
          spA.style.cssText = "display:inline-block;margin-top:4px;color:#f3dd97;font-weight:600;text-decoration:none;";
          spA.textContent = spLbl;
          tipEl.appendChild(spA);
          hasContent = true;
        }
      } else if (cfg.id === "coord") {
        if (calState.active) {
          var world = pin.world || [];
          $("cardCoordVal").textContent = world.length >= 3
            ? "X " + world[0] + " · Y " + world[1] + " · Z " + world[2]
            : (isZh ? "定位 " + pin.x + "% · " + pin.y + "%" : "Map " + pin.x + "% / " + pin.y + "%");
          hasContent = true;
        }
      }

      slotEl.hidden = !hasContent;
      if (hasContent && !firstVisibleAssigned) {
        slotEl.classList.add("is-first");
        firstVisibleAssigned = true;
      }
    });

    // 能力雷达提示槽位（置于顶部，缺漏项红标可点击直跳获取点）
    var radarSlot = $("slot-radar");
    var radarV = $("slotRadarV");
    var radarK = $("slotRadarK");
    if (radarSlot && radarV) {
      if (radarK) radarK.textContent = isZh ? "雷达" : "Radar";
      var hasRadar = !!(window.OOT_RADAR && window.OOT_RADAR.renderDetailNotice(radarV, pin, state.era, !!state.donePins[pin.id], isZh));
      radarSlot.hidden = !hasRadar;
      if (hasRadar) {
        slotsWrap.insertBefore(radarSlot, slotsWrap.firstChild);
        radarSlot.classList.add("is-first");
        slotsWrap.querySelectorAll(".dc-slot").forEach(function (el) {
          if (el !== radarSlot) el.classList.remove("is-first");
        });
      }
    }

    // 底部 40px 金色主操作按钮 + 导航按钮
    var navBtn = $("cardNavBtn");
    if (navBtn) {
      navBtn.textContent = isZh ? "🧭 导航" : "🧭 Guide";
      navBtn.onclick = function () {
        if (window.OOT_NAVI && window.OOT_NAVI.navigateToPin) {
          window.OOT_NAVI.navigateToPin(pin);
        }
      };
    }
    updateCardDoneBtn(pin);
    var doneBtn = $("cardDoneBtn");
    if (doneBtn) {
      doneBtn.onclick = function () {
        if (state.donePins[pin.id]) {
          delete state.donePins[pin.id];
        } else {
          state.donePins[pin.id] = true;
        }
        saveStorage();
        renderAllPins();
        renderRegionList();
        updateCategoriesCount();
        updateProgress();
        selectPin(pin);
      };
    }

    card.hidden = false;
    positionDetailCard(card, (state.mode === "region" ? rcur : cur) || rcur || cur);
    updateUrl(pin.id);
  }

  var pendingSelectPinId = null;

  function jumpToPinById(pinId) {
    var targetPin = PINS.find(function (pin) { return pin.id === pinId; });
    if (!targetPin) return false;
    if (targetPin.era && targetPin.era !== "Both" && state.era !== "All" && state.era !== targetPin.era) {
      state.era = targetPin.era;
      document.querySelectorAll("#eraSeg .era-btn").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-era") === state.era);
      });
      saveStorage();
      updateEraTextures();
      updateCategoriesCount();
      updateProgress();
    }
    if (!state.activeCats.has(targetPin.cat)) {
      state.activeCats.add(targetPin.cat);
      renderCategoriesSidebar();
    }
    var hostId = (targetPin.map && targetPin.map !== "hyrule") ? targetPin.map : targetPin.area;
    var floor = (targetPin.map && targetPin.map !== "hyrule") ? (targetPin.area === "0F" ? "1F" : targetPin.area) : "All";
    if (state.mode === "topology") {
      focusNode(hostId, 1.0);
      renderAllPins();
      setTimeout(function () { selectPin(targetPin); }, 60);
    } else {
      pendingSelectPinId = targetPin.id;
      if (state.mode !== "region") setMode("region");
      openRegion(hostId, { floor: floor });
      // 若底图已在当前区域/楼层未触发重绘或已同步完成，兜底确认打开
      var anchorId = isPinFoldedIntoHost(targetPin) ? targetPin.hostPinId : targetPin.id;
      if (pendingSelectPinId === targetPin.id && $("rpin-" + anchorId)) {
        pendingSelectPinId = null;
        selectPin(targetPin);
      }
    }
    return true;
  }

  function clampDetailCard(card) {
    if (!card || window.innerWidth <= 900) return;
    var parent = card.offsetParent || document.body;
    var pr = parent.getBoundingClientRect();
    var cw = card.offsetWidth || 336;
    var ch = card.offsetHeight || 260;
    var maxL = Math.max(8, pr.width - cw - 8);
    var maxT = Math.max(8, pr.height - ch - 8);
    var curL = parseFloat(card.style.left);
    var curT = parseFloat(card.style.top);
    if (isNaN(curL) || isNaN(curT)) return;
    card.style.left = Math.round(Math.max(8, Math.min(maxL, curL))) + "px";
    card.style.top = Math.round(Math.max(8, Math.min(maxT, curT))) + "px";
  }

  function makeDetailCardDraggable(card) {
    if (!card || card.__dcDragInit) return;
    card.__dcDragInit = true;
    var DRAG_THRESHOLD = 3;
    var st = null;

    card.addEventListener("pointerdown", function (e) {
      if (window.innerWidth <= 900) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      var el = e.target;
      if (!el || !el.closest) return;
      if (!el.closest(".dc-head, .dc-title-row")) return;
      if (el.closest("button, a, input, select, textarea, .dc-link, .dc-group-tab")) return;

      e.stopPropagation();
      var r = card.getBoundingClientRect();
      var pr = (card.offsetParent || document.body).getBoundingClientRect();
      st = {
        pid: e.pointerId,
        ox: r.left - pr.left,
        oy: r.top - pr.top,
        x0: e.clientX,
        y0: e.clientY,
        moved: false
      };
      card.classList.add("dc-press");
      if (e.preventDefault) e.preventDefault();
      if (card.setPointerCapture) {
        try { card.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });

    card.addEventListener("pointermove", function (e) {
      if (!st || e.pointerId !== st.pid) return;
      var dx = e.clientX - st.x0;
      var dy = e.clientY - st.y0;
      if (!st.moved) {
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
        st.moved = true;
        card.__dcDragPinned = true;
        card.classList.add("dc-dragging");
      }
      var pr = (card.offsetParent || document.body).getBoundingClientRect();
      var cw = card.offsetWidth || 336;
      var ch = card.offsetHeight || 260;
      var maxL = Math.max(8, pr.width - cw - 8);
      var maxT = Math.max(8, pr.height - ch - 8);
      var nx = Math.max(8, Math.min(maxL, st.ox + dx));
      var ny = Math.max(8, Math.min(maxT, st.oy + dy));
      card.style.right = "auto";
      card.style.bottom = "auto";
      card.style.left = Math.round(nx) + "px";
      card.style.top = Math.round(ny) + "px";
    });

    function endDrag(e) {
      if (!st || (e && e.pointerId != null && e.pointerId !== st.pid)) return;
      card.classList.remove("dc-press");
      card.classList.remove("dc-dragging");
      if (card.releasePointerCapture && st.pid != null) {
        try { card.releasePointerCapture(st.pid); } catch (_) {}
      }
      st = null;
    }

    card.addEventListener("pointerup", endDrag);
    card.addEventListener("pointercancel", endDrag);

    window.addEventListener("resize", function () {
      if (card.hidden) return;
      if (window.innerWidth <= 900) {
        card.__dcDragPinned = false;
        card.style.left = "";
        card.style.top = "";
        card.style.right = "";
        card.style.bottom = "";
      } else if (card.__dcDragPinned) {
        clampDetailCard(card);
      }
    });
  }

  function positionDetailCard(card, anchorEl) {
    if (!card) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    if (vw <= 900) {
      card.__dcDragPinned = false;
      card.style.left = "";
      card.style.top = "";
      card.style.right = "";
      card.style.bottom = "";
      return;
    }
    if (card.__dcDragPinned && card.style.left && card.style.top) {
      clampDetailCard(card);
      return;
    }
    if (!anchorEl) {
      card.style.left = "";
      card.style.top = "";
      card.style.right = "";
      return;
    }
    var ar = anchorEl.getBoundingClientRect();
    var ax = ar.left + ar.width / 2;
    var ay = ar.top + ar.height / 2;
    var cw = card.offsetWidth || 336;
    var ch = card.offsetHeight || 280;
    var sb = $("sidebar");
    var minL = (sb && !sb.classList.contains("collapsed")) ? (sb.offsetWidth + 14) : 14;
    var maxL = vw - cw - 14;
    var minT = 14;
    var maxT = vh - ch - 14;
    var pad = 28;
    // 依次探测：右侧 → 左侧 → 下方 → 上方
    var candidates = [
      { l: ax + pad, t: ay - ch * 0.35 },
      { l: ax - pad - cw, t: ay - ch * 0.35 },
      { l: ax - cw / 2, t: ay + pad },
      { l: ax - cw / 2, t: ay - pad - ch }
    ];
    var chosen = null;
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (c.l >= minL && c.l <= maxL && c.t >= minT && c.t <= maxT) {
        chosen = c;
        break;
      }
    }
    if (!chosen) {
      chosen = {
        l: Math.max(minL, Math.min(maxL, ax + pad <= maxL ? ax + pad : ax - pad - cw)),
        t: Math.max(minT, Math.min(maxT, ay - ch * 0.35))
      };
    }
    card.style.right = "auto";
    card.style.bottom = "auto";
    card.style.left = Math.round(chosen.l) + "px";
    card.style.top = Math.round(chosen.t) + "px";
  }

  function closeDetailCard(skipUrlUpdate) {
    var dc = $("detailCard");
    if (dc) {
      dc.hidden = true;
      dc.__dcDragPinned = false;
    }
    state.selectedPinId = null;
    document.querySelectorAll(".map-pin.selected").forEach(function (el) { el.classList.remove("selected"); });
    if (!skipUrlUpdate) updateUrl();
  }

  // -------------------------------------------------------------
  // 分类统计与全收集进度管理 (GamerGuides 核心体验)
  // -------------------------------------------------------------
  function updateCategoriesCount() {
    renderCategoriesSidebar();
  }

  function renderExplorePanel() {
    var panel = $("explorePanel");
    var grid = $("exploreGrid");
    if (!panel || !grid) return;

    var titleEl = $("exploreTitle");
    var subEl = $("exploreSub");
    var isZh = state.lang === "zh";
    if (titleEl) titleEl.textContent = isZh ? "全收集进度" : "All Collectibles";
    if (subEl) {
      subEl.textContent = isZh
        ? (state.era === "All" ? "全时代 · 按分类" : (state.era === "Child" ? "童年 · 按分类" : "成年 · 按分类"))
        : (state.era + " · By Category");
    }

    if (panel.hidden) return;
    grid.innerHTML = "";

    var cats = [];
    CATS.forEach(function (c) {
      if (!isCollectCat(c.id)) return;
      var total = 0, done = 0;
      PINS.forEach(function (p) {
        if (state.era !== "All" && p.era !== "Both" && p.era !== state.era) return;
        if (p.cat !== c.id) return;
        total++;
        if (state.donePins[p.id]) done++;
      });
      if (!total) return;
      cats.push({ cat: c, done: done, total: total });
    });

    cats.forEach(function (it) {
      var c = it.cat;
      var isActive = state.activeCats.has(c.id);
      var item = document.createElement("button");
      item.type = "button";
      item.className = "cat-item" + (isActive ? " active" : "") + (it.done > 0 ? " has-done" : "");
      item.title = (isZh ? c.zh : c.en) + " (" + it.done + "/" + it.total + ")";

      var iconSlot = document.createElement("div");
      iconSlot.className = "cat-icon-slot";
      iconSlot.innerHTML = ICONS.html(c.id, 16);

      var name = document.createElement("span");
      name.className = "cat-name";
      name.textContent = isZh ? (c.short || c.zh) : (c.en || c.id);

      var badge = document.createElement("span");
      badge.className = "cat-badge";
      badge.textContent = it.done + "/" + it.total;

      item.appendChild(iconSlot);
      item.appendChild(name);
      item.appendChild(badge);
      item.addEventListener("click", function () {
        if (state.activeCats.has(c.id)) {
          state.activeCats.delete(c.id);
        } else {
          state.activeCats.add(c.id);
        }
        renderCategoriesSidebar();
        renderExplorePanel();
        renderAllPins();
      });
      grid.appendChild(item);
    });
  }

  function updateProgress() {
    var total = 0;
    var completed = 0;

    PINS.forEach(function (p) {
      if (!isCollectCat(p.cat)) return;
      if (state.era !== "All" && p.era !== "Both" && p.era !== state.era) return;
      total++;
      if (state.donePins[p.id]) completed++;
    });

    var pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    $("progNum").textContent = completed + " / " + total;
    $("progPct").textContent = pct + "%";
    $("progBar").style.width = pct + "%";
    renderExplorePanel();
  }

  function setExplorePanelOpen(open) {
    var expPanel = $("explorePanel");
    var progBox = $("progressBox");
    var caret = $("progCaret");
    if (!expPanel) return;
    var want = !!open;
    if (want) setAreaDrawerOpen(false);
    expPanel.hidden = !want;
    if (progBox) progBox.setAttribute("aria-expanded", want ? "true" : "false");
    if (caret) caret.textContent = want ? "▾" : "▴";
    if (want) renderExplorePanel();
  }

  function setAreaDrawerOpen(open) {
    var drawer = $("areaDrawer");
    var caret = $("catCaret");
    var btn = $("catPanelToggle");
    if (!drawer) return;
    var want = !!open;
    if (want) setExplorePanelOpen(false);
    drawer.hidden = !want;
    if (btn) btn.setAttribute("aria-expanded", want ? "true" : "false");
    if (caret) caret.textContent = want ? "▾" : "▴";
  }

  function renderCategoriesSidebar() {
    var list = $("catList");
    if (!list) return;
    list.innerHTML = "";

    var titleEl = $("catPanelTitle");
    var subEl = $("catPanelSub");
    var drawerTitle = $("areaDrawerTitle");
    var drawerSub = $("areaDrawerSub");
    var r = (state.mode === "region") ? currentRegion() : null;
    var titleTxt = r
      ? (state.lang === "zh" ? "本区内容" : "Area Details")
      : (state.lang === "zh" ? "全图内容" : "All Details");
    var subTxt = r
      ? (state.lang === "zh" ? r.zh : r.en)
      : (state.lang === "zh" ? "海拉鲁全境" : "Hyrule");
    if (titleEl) titleEl.textContent = titleTxt;
    if (subEl) subEl.textContent = subTxt;
    if (drawerTitle) drawerTitle.textContent = titleTxt;
    if (drawerSub) drawerSub.textContent = subTxt;

    var stats = {};
    PINS.forEach(function (p) {
      if (state.era !== "All" && p.era !== "Both" && p.era !== state.era) return;
      if (r && !pinBelongsToRegion(p, r)) return;
      if (!stats[p.cat]) stats[p.cat] = { total: 0, done: 0 };
      stats[p.cat].total++;
      if (state.donePins[p.id]) stats[p.cat].done++;
    });

    var visibleCats = CATS.filter(function (c) {
      return stats[c.id] && stats[c.id].total > 0;
    });

    if (!visibleCats.length) {
      list.innerHTML = '<div class="cat-empty">' +
        (state.lang === "zh" ? "当前时代暂无图标" : "No icons in this era") +
        "</div>";
      return;
    }

    function appendCatGroup(cats, heading) {
      if (!cats.length) return;
      if (heading) {
        var hd = document.createElement("div");
        hd.className = "cat-subhead";
        hd.textContent = heading;
        list.appendChild(hd);
      }
      cats.forEach(function (cat) {
        var st = stats[cat.id];
        var isActive = state.activeCats.has(cat.id);
        var item = document.createElement("button");
        item.type = "button";
        item.className = "cat-item" + (isActive ? " active" : "") + (st.done > 0 ? " has-done" : "");
        item.title = (state.lang === "zh" ? cat.zh : cat.en) + " (" + st.done + "/" + st.total + ")";

        var iconSlot = document.createElement("div");
        iconSlot.className = "cat-icon-slot";
        iconSlot.innerHTML = ICONS.html(cat.id, 16);

        var name = document.createElement("span");
        name.className = "cat-name";
        name.textContent = state.lang === "zh" ? cat.short : cat.en;

        var badge = document.createElement("span");
        badge.className = "cat-badge";
        badge.textContent = st.done + "/" + st.total;

        item.appendChild(iconSlot);
        item.appendChild(name);
        item.appendChild(badge);
        item.addEventListener("click", function () {
          if (state.activeCats.has(cat.id)) {
            state.activeCats.delete(cat.id);
            item.classList.remove("active");
          } else {
            state.activeCats.add(cat.id);
            item.classList.add("active");
          }
          renderAllPins();
        });
        list.appendChild(item);
      });
    }

    var mergedCats = []
      .concat(visibleCats.filter(function (c) { return !!COLLECT_CATS[c.id]; }))
      .concat(visibleCats.filter(function (c) { return !!QUEST_CATS[c.id]; }))
      .concat(visibleCats.filter(function (c) { return !!FACILITY_CATS[c.id]; }));
    visibleCats.forEach(function (c) {
      if (mergedCats.indexOf(c) === -1) mergedCats.push(c);
    });
    appendCatGroup(mergedCats, r ? (state.lang === "zh" ? "收集" : "Collectibles") : "");
  }

  function renderJumpChips() {
    var chips = $("jumpChips");
    chips.innerHTML = "";

    NODES.forEach(function (node) {
      var chip = document.createElement("button");
      chip.className = "jump-chip";
      chip.textContent = state.lang === "zh" ? node.zh : node.en;
      chip.addEventListener("click", function () {
        focusNode(node.id, 1.25);
      });
      chips.appendChild(chip);
    });
  }

  // -------------------------------------------------------------
  // 搜索功能实现（含最近历史 / 键盘 ↑↓ Enter / 清空 / 快捷键 /）
  // -------------------------------------------------------------
  var KEY_SEARCH_HISTORY = "oot_map_search_history_v1";
  var MAX_SEARCH_HISTORY = 8;

  function loadSearchHistory() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY_SEARCH_HISTORY) || "[]");
      return Array.isArray(raw) ? raw.slice(0, MAX_SEARCH_HISTORY) : [];
    } catch (_) { return []; }
  }

  function saveSearchHistory(list) {
    try { localStorage.setItem(KEY_SEARCH_HISTORY, JSON.stringify(list.slice(0, MAX_SEARCH_HISTORY))); } catch (_) {}
  }

  function pushSearchHistory(entry) {
    if (!entry || !entry.type || !entry.id) return;
    var list = loadSearchHistory().filter(function (x) {
      return !(x.type === entry.type && x.id === entry.id);
    });
    list.unshift(entry);
    saveSearchHistory(list);
  }

  function removeSearchHistory(type, id) {
    var list = loadSearchHistory().filter(function (x) {
      return !(x.type === type && x.id === id);
    });
    saveSearchHistory(list);
  }

  function bindSearch() {
    var input = $("searchInput");
    var resBox = $("searchResults");
    var clearBtn = $("searchClear");
    var activeIdx = -1;

    function syncClearBtn() {
      if (clearBtn) clearBtn.hidden = !input.value;
    }

    function setActive(idx) {
      var items = resBox.querySelectorAll(".search-item");
      items.forEach(function (el) { el.classList.remove("is-active"); });
      if (!items.length || idx < 0) {
        activeIdx = -1;
        return;
      }
      activeIdx = (idx + items.length) % items.length;
      items[activeIdx].classList.add("is-active");
      if (items[activeIdx].scrollIntoView) {
        items[activeIdx].scrollIntoView({ block: "nearest" });
      }
    }

    function executeEntry(entry) {
      resBox.hidden = true;
      input.value = "";
      syncClearBtn();
      activeIdx = -1;
      pushSearchHistory(entry);
      if (entry.type === "quest") {
        if (window.OOT_QUESTS_API) window.OOT_QUESTS_API.selectQuest(entry.id);
      } else if (entry.type === "region") {
        openRegion(entry.id);
      } else if (entry.type === "pin") {
        jumpToPinById(entry.id);
      }
    }

    function renderHistory() {
      var list = loadSearchHistory();
      activeIdx = -1;
      if (!list.length) {
        resBox.hidden = true;
        resBox.innerHTML = "";
        return;
      }
      var isZh = state.lang === "zh";
      resBox.innerHTML = "";
      var head = document.createElement("div");
      head.className = "search-hist-head";
      head.innerHTML = '<span>' + (isZh ? "最近搜索" : "Recent") + '</span><button type="button" class="search-hist-clear">' + (isZh ? "清空" : "Clear") + '</button>';
      head.querySelector(".search-hist-clear").addEventListener("click", function (ev) {
        ev.stopPropagation();
        saveSearchHistory([]);
        resBox.hidden = true;
        resBox.innerHTML = "";
      });
      resBox.appendChild(head);

      list.forEach(function (item) {
        var row = document.createElement("div");
        row.className = "search-item";
        var ico = item.type === "quest"
          ? '<div style="flex:0 0 24px;color:#eac27e;text-align:center;font-weight:700;">⚑</div>'
          : (item.type === "region"
            ? '<div style="flex:0 0 24px;color:#eab308;text-align:center;">▣</div>'
            : '<div style="flex:0 0 24px;">' + ICONS.html(item.cat || "item", 18) + '</div>');
        row.innerHTML = ico +
          '<div class="search-item-info">' +
          '  <span class="search-item-title"></span>' +
          '  <span class="search-item-area"></span>' +
          '</div>' +
          '<button type="button" class="search-hist-del" aria-label="删除">×</button>';
        row.querySelector(".search-item-title").textContent = isZh ? (item.zh || item.en) : (item.en || item.zh);
        row.querySelector(".search-item-area").textContent = item.sub || "";
        row.addEventListener("click", function () { executeEntry(item); });
        row.querySelector(".search-hist-del").addEventListener("click", function (ev) {
          ev.stopPropagation();
          removeSearchHistory(item.type, item.id);
          renderHistory();
        });
        resBox.appendChild(row);
      });
      resBox.hidden = false;
    }

    function runSearch() {
      syncClearBtn();
      activeIdx = -1;
      var q = input.value.trim().toLowerCase();
      if (!q) {
        renderHistory();
        return;
      }

      var isZh = state.lang === "zh";
      var regionMatches = REGIONS.filter(function (r) {
        if (!isRegionAvailable(r)) return false;
        return (r.zh && r.zh.toLowerCase().indexOf(q) !== -1) ||
               (r.en && r.en.toLowerCase().indexOf(q) !== -1);
      }).slice(0, 5);

      var matches = PINS.map(function (p) {
        if (state.era !== "All" && p.era !== "Both" && p.era !== state.era) return null;
        var sZh = (p.shortZh || "").toLowerCase();
        var zh = (p.zh || "").toLowerCase();
        var en = (p.en || "").toLowerCase();
        var score = 0;
        if (sZh === q || zh === q || en === q) score = 100;
        else if (sZh.indexOf(q) !== -1 || zh.indexOf(q) !== -1 || en.indexOf(q) !== -1) score = 80;
        else if ((p.reward && p.reward.toLowerCase().indexOf(q) !== -1) ||
                 (p.loc && p.loc.toLowerCase().indexOf(q) !== -1) ||
                 (p.area && p.area.toLowerCase().indexOf(q) !== -1)) score = 50;
        else if ((p.howto && p.howto.toLowerCase().indexOf(q) !== -1) ||
                 (p.rumor && p.rumor.toLowerCase().indexOf(q) !== -1) ||
                 (p.descZh && p.descZh.toLowerCase().indexOf(q) !== -1) ||
                 (p.req && p.req.toLowerCase().indexOf(q) !== -1)) score = 20;
        return score > 0 ? { pin: p, score: score } : null;
      }).filter(Boolean).sort(function (a, b) {
        return b.score - a.score;
      }).slice(0, 14).map(function (x) { return x.pin; });

      var questMatches = (window.OOT_QUESTS || []).filter(function (qt) {
        if (state.era !== "All" && qt.era !== "Both" && qt.era !== state.era) return false;
        if ((qt.zh && qt.zh.toLowerCase().indexOf(q) !== -1) ||
            (qt.en && qt.en.toLowerCase().indexOf(q) !== -1) ||
            (qt.npcZh && qt.npcZh.toLowerCase().indexOf(q) !== -1) ||
            (qt.regionText && qt.regionText.toLowerCase().indexOf(q) !== -1)) return true;
        return Array.isArray(qt.aliasZh) && qt.aliasZh.some(function (al) { return String(al).toLowerCase().indexOf(q) !== -1; });
      }).slice(0, 6);

      if (!matches.length && !regionMatches.length && !questMatches.length) {
        resBox.innerHTML = '<div style="padding:10px;font-size:12px;color:#7d725d;text-align:center;">' + (isZh ? "未找到匹配点位" : "No matching results") + '</div>';
        resBox.hidden = false;
        return;
      }

      resBox.innerHTML = "";
      questMatches.forEach(function (qm) {
        var row = document.createElement("div");
        row.className = "search-item";
        var grpLbl = isZh
          ? (qm.group === "main" ? "主线" : (qm.group === "dungeon" ? "迷宫" : "支线"))
          : (qm.group === "main" ? "Main" : (qm.group === "dungeon" ? "Dungeon" : "Side"));
        var sub = isZh ? ("任务 · " + grpLbl + " · " + qm.flow.length + " 步") : ("Quest · " + grpLbl + " · " + qm.flow.length + " steps");
        row.innerHTML = '<div style="flex:0 0 24px;color:#eac27e;text-align:center;font-weight:700;">⚑</div>' +
                        '<div class="search-item-info">' +
                        '  <span class="search-item-title">#' + qm.seq + ' ' + (isZh ? qm.zh : (qm.en || qm.zh)) + '</span>' +
                        '  <span class="search-item-area">' + sub + '</span>' +
                        '</div>';
        row.addEventListener("click", function () {
          executeEntry({ type: "quest", id: qm.key, zh: "#" + qm.seq + " " + qm.zh, en: "#" + qm.seq + " " + (qm.en || qm.zh), sub: sub });
        });
        resBox.appendChild(row);
      });
      regionMatches.forEach(function (r) {
        var row = document.createElement("div");
        row.className = "search-item";
        var sub = isZh ? ("区域 · " + regionPinsForEra(r).length + " 点") : ("Region · " + regionPinsForEra(r).length + " pins");
        row.innerHTML = '<div style="flex:0 0 24px;color:#eab308;text-align:center;">▣</div>' +
                        '<div class="search-item-info">' +
                        '  <span class="search-item-title">' + (isZh ? r.zh : r.en) + '</span>' +
                        '  <span class="search-item-area">' + sub + '</span>' +
                        '</div>';
        row.addEventListener("click", function () {
          executeEntry({ type: "region", id: r.id, zh: r.zh, en: r.en, sub: sub });
        });
        resBox.appendChild(row);
      });
      matches.forEach(function (m) {
        var row = document.createElement("div");
        row.className = "search-item";
        var hostSuffix = "";
        if (m.hostPinId && PIN_BY_ID[m.hostPinId]) {
          var hp = PIN_BY_ID[m.hostPinId];
          hostSuffix = isZh
            ? (" · 聚合于 " + (hp.shortZh || hp.zh))
            : (" · via " + (hp.en || hp.shortZh || hp.zh));
        }
        var mHostId = (m.map && m.map !== "hyrule") ? m.map : m.area;
        var mReg = REGIONS.find(function (r) { return r.id === mHostId; });
        var mAreaLabel = mReg ? (isZh ? mReg.zh : mReg.en) : (m.area || m.map);
        if (m.map && m.map !== "hyrule" && m.area) mAreaLabel += " · " + m.area;
        var sub = mAreaLabel + hostSuffix;
        row.innerHTML = '<div style="flex:0 0 24px;">' + ICONS.html(m.cat, 18) + '</div>' +
                        '<div class="search-item-info">' +
                        '  <span class="search-item-title">' + (isZh ? (m.shortZh || m.zh) : (m.en || m.zh)) + '</span>' +
                        '  <span class="search-item-area">' + sub + '</span>' +
                        '</div>';
        row.addEventListener("click", function () {
          executeEntry({ type: "pin", id: m.id, cat: m.cat, zh: m.shortZh || m.zh, en: m.en || m.zh, sub: mAreaLabel });
        });
        resBox.appendChild(row);
      });
      resBox.hidden = false;
    }

    input.addEventListener("input", runSearch);
    input.addEventListener("focus", function () {
      if (!input.value.trim()) renderHistory();
      else if (resBox.children.length) resBox.hidden = false;
    });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown") {
        if (!resBox.hidden) {
          ev.preventDefault();
          setActive(activeIdx + 1);
        }
      } else if (ev.key === "ArrowUp") {
        if (!resBox.hidden) {
          ev.preventDefault();
          setActive(activeIdx <= 0 ? resBox.querySelectorAll(".search-item").length - 1 : activeIdx - 1);
        }
      } else if (ev.key === "Enter") {
        if (!resBox.hidden) {
          var items = resBox.querySelectorAll(".search-item");
          var target = items[activeIdx >= 0 ? activeIdx : 0];
          if (target) {
            ev.preventDefault();
            target.click();
          }
        }
      } else if (ev.key === "Escape") {
        resBox.hidden = true;
        input.blur();
      }
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        input.value = "";
        syncClearBtn();
        renderHistory();
        input.focus();
      });
    }

    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "/" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      ev.preventDefault();
      var sb = $("sidebar");
      if (sb && sb.classList.contains("collapsed")) {
        sb.classList.remove("collapsed");
        document.body.classList.remove("side-collapsed");
      }
      input.focus();
      input.select();
    });

    document.addEventListener("click", function (e) {
      if (!e.target.closest(".search-box")) {
        resBox.hidden = true;
      }
    });
  }

  // -------------------------------------------------------------
  // 顶栏与交互绑定
  // -------------------------------------------------------------
  function bindUI() {
    function refreshMapAfterShell() {
      setTimeout(function () {
        if (state.mode === "region") { layoutRegionBase(); applyRegionCam(); }
        else if (state.mode === "topology") fitCamera();
        else if (state.mode === "world") applyWorldCam();
      }, 300);
    }

    $("sidebarToggle").addEventListener("click", function () {
      $("sidebar").classList.add("collapsed");
      document.body.classList.add("side-collapsed");
      refreshMapAfterShell();
    });
    $("sidebarOpen").addEventListener("click", function () {
      $("sidebar").classList.remove("collapsed");
      document.body.classList.remove("side-collapsed");
      refreshMapAfterShell();
    });

    // 视图 tabs：区域 / 拓扑 / 全图
    document.querySelectorAll("#viewTabs .view-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setMode(btn.getAttribute("data-view"));
      });
    });

    // 左下角地图设置面板（与定位导航面板互斥）
    var settingsBtn = $("settingsBtn");
    var settingsPanel = $("settingsPanel");
    var settingsClose = $("settingsClose");
    if (settingsBtn && settingsPanel) {
      settingsBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        var willOpen = settingsPanel.hidden;
        if (willOpen && window.OOT_NAVI && window.OOT_NAVI.togglePanel) {
          window.OOT_NAVI.togglePanel(false);
        }
        if (willOpen && window.OOT_RADAR && window.OOT_RADAR.togglePanel) {
          window.OOT_RADAR.togglePanel(false);
        }
        settingsPanel.hidden = !willOpen;
        settingsBtn.classList.toggle("active", willOpen);
      });
      settingsPanel.addEventListener("click", function (e) { e.stopPropagation(); });
      document.addEventListener("click", function () {
        if (!settingsPanel.hidden) {
          settingsPanel.hidden = true;
          settingsBtn.classList.remove("active");
        }
      });
      if (settingsClose) {
        settingsClose.addEventListener("click", function () {
          settingsPanel.hidden = true;
          settingsBtn.classList.remove("active");
        });
      }
    }

    // 本区内容底部向上弹窗（与全收集进度互斥）
    var catPanelToggle = $("catPanelToggle");
    var areaDrawer = $("areaDrawer");
    var areaDrawerClose = $("areaDrawerClose");
    if (catPanelToggle && areaDrawer) {
      catPanelToggle.addEventListener("click", function () {
        setAreaDrawerOpen(areaDrawer.hidden);
      });
    }
    if (areaDrawerClose) {
      areaDrawerClose.addEventListener("click", function (e) {
        e.stopPropagation();
        setAreaDrawerOpen(false);
      });
    }

    // 侧栏大地图 / 迷宫分组折叠（对齐任务大分类）
    function bindSidebarGroupToggle(toggleId, listId, caretId) {
      var tBtn = $(toggleId);
      var lBox = $(listId);
      var cEl = $(caretId);
      if (!tBtn || !lBox) return;
      tBtn.addEventListener("click", function () {
        var open = lBox.hidden;
        lBox.hidden = !open;
        tBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (cEl) cEl.textContent = open ? "▾" : "▸";
      });
    }
    bindSidebarGroupToggle("fieldGroupToggle", "regionFieldList", "fieldGroupCaret");
    bindSidebarGroupToggle("dungeonGroupToggle", "regionDungeonList", "dungeonGroupCaret");

    // 区域列表折叠（TOTKmap 式收起/展开）
    var regionToggle = $("regionToggle");
    if (regionToggle) {
      regionToggle.addEventListener("click", function () {
        var body = $("regionBody");
        var hidden = body.hidden;
        body.hidden = !hidden;
        this.textContent = hidden ? "收起" : "展开";
      });
    }

    var eraBtns = document.querySelectorAll("#eraSeg .era-btn");
    eraBtns.forEach(function (btn) {
      if (btn.getAttribute("data-era") === state.era) btn.classList.add("on");
      else btn.classList.remove("on");

      btn.addEventListener("click", function () {
        eraBtns.forEach(function (b) { b.classList.remove("on"); });
        btn.classList.add("on");
        state.era = btn.getAttribute("data-era");
        saveStorage();
        updateEraTextures();
        renderAllPins();
        updateCategoriesCount();
        updateProgress();
        syncRegionForEra();
        updateUrl();
        window.dispatchEvent(new CustomEvent("oot:stateChanged", { detail: { area: state.area, era: state.era, mode: state.mode } }));
      });
    });

    var navBtn = $("navBtn");
    if (navBtn) {
      navBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (settingsPanel && !settingsPanel.hidden) {
          settingsPanel.hidden = true;
          if (settingsBtn) settingsBtn.classList.remove("active");
        }
        if (window.OOT_NAVI) window.OOT_NAVI.togglePanel();
      });
    }

    // 所有画布点击空白处关闭打开的卡片/面板
    var mapStageEl = $("mapStage");
    if (mapStageEl) {
      mapStageEl.addEventListener("click", function (e) {
        if (state.dragMoved || state.regionDragMoved || state.worldDragMoved) return;
        if (e.target.closest(".detail-card") || e.target.closest(".map-pin") ||
            e.target.closest(".region-gw") || e.target.closest(".world-seal") ||
            e.target.closest(".world-entry") || e.target.closest(".quest-step-bubble") ||
            e.target.closest(".settings-panel") || e.target.closest(".navi-panel") ||
            e.target.closest(".radar-panel") ||
            e.target.closest(".zoom-controls") || e.target.closest("button")) return;
        var dc = $("detailCard");
        if (dc && !dc.hidden) closeDetailCard();
        var qc = $("questCard");
        if (qc && !qc.hidden && window.OOT_QUESTS_API && window.OOT_QUESTS_API.closeQuest) {
          window.OOT_QUESTS_API.closeQuest(true);
        }
        closeClusterMenu();
        var sp = $("settingsPanel");
        if (sp && !sp.hidden) {
          sp.hidden = true;
          if (settingsBtn) settingsBtn.classList.remove("active");
        }
        if (window.OOT_NAVI && window.OOT_NAVI.togglePanel) {
          window.OOT_NAVI.togglePanel(false);
        }
        var ad = $("areaDrawer");
        if (ad && !ad.hidden) setAreaDrawerOpen(false);
        var ep = $("explorePanel");
        if (ep && !ep.hidden) setExplorePanelOpen(false);
      });
    }

    var hideChk = $("hideDoneChk");
    hideChk.checked = state.hideDone;
    hideChk.addEventListener("change", function () {
      state.hideDone = hideChk.checked;
      saveStorage();
      renderAllPins();
    });

    var autoLevelChk = $("autoLevelChk");
    if (autoLevelChk) {
      autoLevelChk.checked = state.autoLevel;
      autoLevelChk.addEventListener("change", function () {
        state.autoLevel = autoLevelChk.checked;
        try { localStorage.setItem(KEY_AUTO_LEVEL, state.autoLevel ? "1" : "0"); } catch (e) {}
      });
    }

    var clearDoneBtn = $("clearDoneBtn");
    if (clearDoneBtn) {
      clearDoneBtn.addEventListener("click", function () {
        if (!window.confirm("确定清空所有已收集标记吗？此操作不会修改你的游戏存档文件。")) return;
        if (window.OOT_MAP_API && window.OOT_MAP_API.clearDonePins) {
          window.OOT_MAP_API.clearDonePins();
        }
      });
    }

    var langBtn = $("langBtn");
    langBtn.addEventListener("click", function () {
      state.lang = state.lang === "zh" ? "en" : "zh";
      saveStorage();
      updateLanguageUI();
    });

    // 设置页：三层缩放换层阈值调节
    var thMap = [
      ["thRegionOut", "regionOut"],
      ["thTopoIn", "topoIn"],
      ["thTopoOut", "topoOut"],
      ["thWorldIn", "worldIn"]
    ];
    function syncThresholdInputs() {
      thMap.forEach(function (pair) {
        var inp = $(pair[0]);
        if (inp) inp.value = Math.round(LEVEL[pair[1]] * 100);
      });
    }
    function saveThresholds() {
      try {
        localStorage.setItem(KEY_LEVEL_TH, JSON.stringify({
          regionOut: LEVEL.regionOut,
          topoOut: LEVEL.topoOut,
          worldIn: LEVEL.worldIn,
          topoIn: LEVEL.topoIn
        }));
      } catch (e) {}
    }
    syncThresholdInputs();
    thMap.forEach(function (pair) {
      var inp = $(pair[0]);
      if (!inp) return;
      inp.addEventListener("change", function () {
        var v = parseFloat(inp.value);
        if (!isFinite(v) || v <= 0) { syncThresholdInputs(); return; }
        var min = parseFloat(inp.min) || 10;
        var max = parseFloat(inp.max) || 400;
        v = Math.max(min, Math.min(max, v));
        LEVEL[pair[1]] = v / 100;
        inp.value = Math.round(v);
        saveThresholds();
      });
    });
    var thReset = $("thReset");
    if (thReset) {
      thReset.addEventListener("click", function () {
        LEVEL.regionOut = LEVEL_DEFAULTS.regionOut;
        LEVEL.topoIn = LEVEL_DEFAULTS.topoIn;
        LEVEL.topoOut = LEVEL_DEFAULTS.topoOut;
        LEVEL.worldIn = LEVEL_DEFAULTS.worldIn;
        syncThresholdInputs();
        saveThresholds();
      });
    }

    makeDetailCardDraggable($("detailCard"));
    $("cardClose").addEventListener("click", function () { closeDetailCard(); });

    var copyBtn = $("cardCopyCoord");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var pin = PINS.find(function (p) { return p.id === state.selectedPinId; });
        if (!pin) return;
        var w = pin.world || [];
        var txt = (pin.zh || pin.id) + (w.length >= 3 ? "  X " + w[0] + " Y " + w[1] + " Z " + w[2] : "");
        function doneCopy() {
          copyBtn.textContent = state.lang === "zh" ? "已复制" : "Copied";
          setTimeout(function () { copyBtn.textContent = state.lang === "zh" ? "复制" : "Copy"; }, 1200);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(doneCopy, doneCopy);
        } else {
          doneCopy();
        }
      });
    }

    var editBtn = $("btnEditMode");
    if (editBtn) editBtn.addEventListener("click", toggleCalibrationMode);

    var exitCalBtn = $("btnExitCalMode");
    if (exitCalBtn) exitCalBtn.addEventListener("click", toggleCalibrationMode);

    var exportBtn = $("btnExportPins");
    if (exportBtn) {
      exportBtn.addEventListener("click", function () {
        var jsonStr = JSON.stringify(PINS, null, 2);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(jsonStr).then(function () {
            alert("🎉 全部点位校准数据已复制到系统剪贴板！\n您可以直接将数据粘贴并发送给 AI，或者直接点击旁边的【下载更新文件】一键替换。");
          });
        } else {
          console.log(jsonStr);
          alert("数据已打印到浏览器 F12 控制台！");
        }
      });
    }

    var downloadBtn = $("btnDownloadPins");
    if (downloadBtn) {
      downloadBtn.addEventListener("click", function () {
        var fileContent = "/* ==========================================================================\n" +
          "   OoT Complete Points of Interest Database (时之笛全要素攻略点位数据库)\n" +
          "   ========================================================================== */\n\n" +
          "(function (window) {\n  \"use strict\";\n\n" +
          "  window.OOT_CATEGORIES = " + JSON.stringify(window.OOT_CATEGORIES || [], null, 2) + ";\n\n" +
          "  window.OOT_PINS_DATA = " + JSON.stringify(PINS, null, 2) + ";\n\n" +
          "})(window);\n";

        var blob = new Blob([fileContent], { type: "application/javascript;charset=utf-8" });
        var u = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = u;
        a.download = "pins_data.js";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(u);
        alert("📥 已生成并开始下载 pins_data.js！\n直接将下载的文件覆盖到 app/data/pins_data.js 即可持久生效。");
      });
    }

    // 键盘快捷键 E 开启/关闭点位校准微调模式
    window.addEventListener("keydown", function (e) {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (e.key === "e" || e.key === "E") {
        toggleCalibrationMode();
      }
    });

    window.addEventListener("resize", function () {
      // 保持当前视口平移缩放，仅更新相机
      if (state.mode === "region") { layoutRegionBase(); applyRegionCam(); }
      else if (state.mode === "world") { layoutWorldBase(); applyWorldCam(); }
      else updateCamera();
    });
  }

  function applyStaticLanguageUI() {
    var isZh = state.lang === "zh";
    var si = $("searchInput");
    if (si) si.placeholder = isZh ? "搜索点位、物品、任务… ( / )" : "Search pins, items, quests… ( / )";
    var viewLabels = { region: [isZh ? "区域地图" : "Region"], topology: [isZh ? "拓扑图" : "Topology"], world: [isZh ? "全图" : "World"] };
    document.querySelectorAll("#viewTabs .view-tab").forEach(function (btn) {
      var v = btn.getAttribute("data-view");
      var b = btn.querySelector(".vt-copy b");
      if (b && viewLabels[v]) b.textContent = viewLabels[v][0];
    });
    var eraLabels = { All: isZh ? "全部" : "All", Child: isZh ? "童年" : "Child", Adult: isZh ? "成年" : "Adult" };
    document.querySelectorAll("#eraSeg .era-btn").forEach(function (btn) {
      var e = btn.getAttribute("data-era");
      if (eraLabels[e]) btn.textContent = eraLabels[e];
    });
    var grpMap = [
      ["fieldGroupToggle", isZh ? "大地图" : "Fields"],
      ["dungeonGroupToggle", isZh ? "迷宫" : "Dungeons"],
      ["questGroupToggle", isZh ? "任务" : "Quests"]
    ];
    grpMap.forEach(function (pair) {
      var el = $(pair[0]);
      var t = el && el.querySelector(".region-group-title-txt");
      if (t) t.textContent = pair[1];
    });
    var progTxt = document.querySelector("#progressBox .prog-txt");
    if (progTxt) progTxt.textContent = isZh ? "全收集进度" : "All Collectibles";
    var saveBtn = $("saveSyncBtn");
    if (saveBtn) {
      saveBtn.textContent = isZh ? "加载存档" : "Load Save";
      saveBtn.dataset.origTxt = saveBtn.textContent;
    }
    var setBtn = $("settingsBtn");
    if (setBtn) setBtn.textContent = isZh ? "⚙ 地图设置" : "⚙ Settings";
    var navBtn = $("navBtn");
    if (navBtn) navBtn.textContent = isZh ? "🧭 定位导航" : "🧭 Navi";
    var guideLink = document.querySelector(".side-links a.side-link-btn");
    if (guideLink) guideLink.textContent = isZh ? "📖 攻略库" : "📖 Guide";
    var clBtn = $("changelogBtn");
    if (clBtn) clBtn.textContent = isZh ? "📢 更新公告" : "📢 Updates";
    var setHead = document.querySelector("#settingsPanel .settings-head span");
    if (setHead) setHead.textContent = isZh ? "地图设置" : "Map Settings";
    var setRowTexts = [
      ["hideDoneChk", isZh ? "隐藏已收集" : "Hide Collected"],
      ["autoLevelChk", isZh ? "缩放自动换层" : "Auto Zoom Level"],
      ["saveAutoWatchChk", isZh ? "加载后自动监听存档" : "Auto-Watch Loaded Save"],
      ["saveAutoHelperChk", isZh ? "接收本地助手同步" : "Local Helper Auto-Sync"]
    ];
    setRowTexts.forEach(function (pair) {
      var inp = $(pair[0]);
      var sp = inp && inp.parentElement && inp.parentElement.querySelector("span");
      if (sp) sp.textContent = pair[1];
    });
    var saveSubhead = $("saveSyncSubhead");
    if (saveSubhead) saveSubhead.textContent = isZh ? "存档自动同步" : "Save Auto-Sync";
    var naviCompat = $("naviCompatNote");
    if (naviCompat) naviCompat.textContent = isZh ? "实时定位当前仅兼容 Longshot；存档同步已独立运行。" : "Live position currently supports Longshot only; save sync runs independently.";
    if (window.OOT_SAVE_SYNC && window.OOT_SAVE_SYNC.refreshUI) {
      window.OOT_SAVE_SYNC.refreshUI();
    }
    var langSp = $("langBtn") && $("langBtn").querySelector("span");
    if (langSp) langSp.textContent = isZh ? "语言" : "Language";
    var editSp = $("btnEditMode") && $("btnEditMode").querySelector("span");
    if (editSp) editSp.textContent = isZh ? "点位校准" : "Pin Calibration";
    var clrSp = $("clearDoneBtn") && $("clearDoneBtn").querySelector("span");
    if (clrSp) clrSp.textContent = isZh ? "清空收集记录" : "Reset Progress";
    var naviTitle = document.querySelector("#naviPanel .navi-title");
    if (naviTitle) naviTitle.textContent = isZh ? "定位导航" : "Live Navigation";
  }

  function updateLanguageUI() {
    applyStaticLanguageUI();
    // 刷新节点标签
    NODES.forEach(function (node) {
      var header = $("header-" + node.id);
      if (header) {
        var badge = header.querySelector(".node-badge-type");
        var title = header.querySelector(".node-title-txt");
        if (badge) badge.textContent = node.type === "dungeon" ? (state.lang === "zh" ? "神殿" : "DUNGEON") : (state.lang === "zh" ? "区域" : "FIELD");
        if (title) title.textContent = state.lang === "zh" ? node.zh : node.en;
      }
    });

    // 刷新连线路标
    EDGES.forEach(function (edge) {
      var g = $("edge-label-" + edge.from + "-" + edge.to);
      if (g) {
        var text = g.querySelector(".edge-label");
        var rect = g.querySelector(".edge-label-bg");
        var labelTxt = state.lang === "zh" ? edge.zh : edge.en;
        if (text) text.textContent = labelTxt;
        if (rect) {
          var textW = labelTxt.length * 13 + 22;
          var x = parseFloat(text.getAttribute("x"));
          rect.setAttribute("x", x - textW / 2);
          rect.setAttribute("y", parseFloat(text.getAttribute("y")) - 12);
          rect.setAttribute("width", textW);
          rect.setAttribute("height", 24);
        }
      }
    });

    renderCategoriesSidebar();
    renderExplorePanel();
    renderJumpChips();
    renderRegionList();
    renderWorldPins();
    var rHead = currentRegion();
    if (rHead) {
      updateRegionHead(rHead);
      buildRegionFloorBar(rHead);
    }

    if (state.selectedPinId) {
      var p = PINS.find(function (pin) { return pin.id === state.selectedPinId; });
      if (p) selectPin(p);
    }
    window.dispatchEvent(new CustomEvent("oot:stateChanged", { detail: { area: state.area, era: state.era, mode: state.mode } }));
  }

  // -------------------------------------------------------------
  // 版本徽章 / 移动端侧栏初始态
  // -------------------------------------------------------------
  function renderVersion() {
    var txt = "OOTMAP V" + APP_VERSION + " © 2026 yalincc";
    var el = $("verBadge");
    if (el) el.textContent = txt;
    var sEl = $("settingsVerBadge");
    if (sEl) sEl.textContent = txt;
  }

  function initChangelogModal() {
    var modal = $("changelogModal");
    var body = $("changelogBody");
    var btn = $("changelogBtn");
    var closeBtn = $("changelogClose");
    var ackBtn = $("changelogAckBtn");
    if (!modal || !body) return;

    var LS_VER = "oot_map_seen_version";
    function esc(s) {
      return String(s || "").replace(/[&<>"]/g, function (c) {
        return c === "&" ? "&amp;" : (c === "<" ? "&lt;" : (c === ">" ? "&gt;" : "&quot;"));
      });
    }
    function render() {
      var list = Array.isArray(window.OOT_CHANGELOG) ? window.OOT_CHANGELOG.slice(0, 3) : [];
      var isZh = state.lang === "zh";
      var titleEl = $("changelogTitle");
      if (titleEl) titleEl.textContent = isZh ? "📢 版本更新公告" : "📢 Release Notes";
      if (ackBtn) ackBtn.textContent = isZh ? "知道了" : "Got it";
      body.innerHTML = list.map(function (v) {
        var title = isZh ? (v.title || "") : (v.titleEn || v.title || "");
        var items = isZh ? (v.items || []) : (v.itemsEn || v.items || []);
        var lis = items.map(function (it) { return "<li>" + esc(it) + "</li>"; }).join("");
        return '<div class="cl-ver-block">' +
          '<div class="cl-ver-head">' +
            '<span class="cl-ver-tag">' + esc(v.version) + '</span>' +
            '<span class="cl-ver-date">' + esc(v.date) + '</span>' +
          '</div>' +
          (title ? '<div class="cl-ver-title">' + esc(title) + '</div>' : '') +
          '<ul class="cl-list">' + lis + '</ul>' +
        '</div>';
      }).join("");
    }
    function open() {
      render();
      modal.hidden = false;
    }
    function close(markSeen) {
      modal.hidden = true;
      if (markSeen) {
        try { localStorage.setItem(LS_VER, APP_VERSION); } catch (_) {}
      }
    }
    if (btn) btn.addEventListener("click", open);
    if (closeBtn) closeBtn.addEventListener("click", function () { close(true); });
    if (ackBtn) ackBtn.addEventListener("click", function () { close(true); });
    modal.addEventListener("click", function (e) {
      if (e.target === modal) close(true);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !modal.hidden) close(true);
    });

    var seen = null;
    try { seen = localStorage.getItem(LS_VER); } catch (_) {}
    if (seen !== APP_VERSION) {
      open();
    }
  }

  function initResponsiveShell() {
    var sb = $("sidebar");
    if (!sb) return;
    // 小屏默认收起侧栏；收起后由浮动按钮展开
    var collapsed = window.innerWidth <= 900;
    sb.classList.toggle("collapsed", collapsed);
    document.body.classList.toggle("side-collapsed", collapsed);
    window.addEventListener("resize", function () {
      if (window.innerWidth > 900) {
        sb.classList.remove("collapsed");
        document.body.classList.remove("side-collapsed");
      }
    });
  }

  // -------------------------------------------------------------
  // 程序入口
  // -------------------------------------------------------------
  function prefetchWorldImage() {
    var wi = $("worldImg");
    if (!wi || wi.getAttribute("src")) return;
    setTimeout(function () {
      if (!wi || wi.getAttribute("src")) return;
      wi.src = wi.getAttribute("data-src");
      if (wi.decode) wi.decode().catch(function () {});
    }, 2200);
  }

  function init() {
    initStorage();
    initResponsiveShell();
    bindCameraEvents();
    bindRegionEvents();
    bindWorldEvents();
    bindUI();
    bindSearch();
    // 探索度 / 全收集进度底部向上弹窗（与本区内容互斥）
    var progBox = $("progressBox");
    var expPanel = $("explorePanel");
    var expClose = $("exploreClose");
    if (progBox && expPanel) {
      progBox.addEventListener("click", function () {
        setExplorePanelOpen(expPanel.hidden);
      });
      progBox.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setExplorePanelOpen(expPanel.hidden); }
      });
    }
    if (expClose) {
      expClose.addEventListener("click", function (e) {
        e.stopPropagation();
        setExplorePanelOpen(false);
      });
    }
    renderVersion();
    if (state.lang !== "zh") applyStaticLanguageUI();
    initChangelogModal();
    renderCategoriesSidebar();
    renderJumpChips();
    buildTopologyBoard();

    // 支持 URL 深度链接：
    // 区域模式 ?mode=region&area=KokiriForest&floor=1F&pin=xxx
    // 拓扑模式 ?mode=topology&node=KokiriForest 或旧链接 ?node=
    try {
      var params = new URLSearchParams(window.location.search);
      var qNode = params.get("node");
      var qPin = params.get("pin");
      var qMode = params.get("mode") || params.get("view");
      var qArea = params.get("area");
      var qFloor = params.get("floor");
      var qEra = params.get("era");

      if (qEra === "All" || qEra === "Child" || qEra === "Adult") {
        state.era = qEra;
        document.querySelectorAll("#eraSeg .era-btn").forEach(function (b) {
          b.classList.toggle("on", b.getAttribute("data-era") === qEra);
        });
        updateCategoriesCount();
        updateProgress();
      }
      if (qMode === "region" || qMode === "topology" || qMode === "world") state.mode = qMode;
      if (qNode) state.mode = "topology";
      if (qArea && REGIONS.some(function (r) { return r.id === qArea; })) state.area = qArea;
      if (qFloor) state.floor = qFloor;

      // 当前区域在当前时代不可进入时，自动落到第一个可进入区域
      var cur = currentRegion();
      if (!cur || !isRegionAvailable(cur)) {
        var pick = chooseRegionForEra();
        if (pick) state.area = pick.id;
      }

      setMode(state.mode);

      if (params.get("cal") === "1") {
        setTimeout(toggleCalibrationMode, 100);
      }
      if (qNode) {
        setTimeout(function () { focusNode(qNode, 0.85); }, 150);
      }
      if (qPin) {
        setTimeout(function () {
          jumpToPinById(qPin);
        }, 160);
      }
    } catch (e) {}
    window.addEventListener("storage", function (ev) {
      if (ev.key === KEY_DONE) {
        try {
          var d = JSON.parse(localStorage.getItem(KEY_DONE) || "{}");
          if (d && typeof d === "object") {
            state.donePins = d;
            renderAllPins();
            renderRegionList();
            updateCategoriesCount();
            updateProgress();
            if (state.selectedPinId && PIN_BY_ID[state.selectedPinId] && $("detailCard") && !$("detailCard").hidden) {
              selectPin(PIN_BY_ID[state.selectedPinId]);
            }
          }
        } catch (err) {}
      }
    });
    document.addEventListener("keydown", function (ev) {
      var card = $("detailCard");
      if (!card || card.hidden || !state.selectedPinId) return;
      var tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (ev.key === "ArrowLeft" && $("cardPrevBtn") && !$("cardPager").hidden) {
        ev.preventDefault();
        $("cardPrevBtn").click();
      } else if (ev.key === "ArrowRight" && $("cardNextBtn") && !$("cardPager").hidden) {
        ev.preventDefault();
        $("cardNextBtn").click();
      }
    });
    prefetchWorldImage();
    window.OOT_MAP_API = {
      openRegion: openRegion,
      setFloor: function (floorLabel) {
        var r = currentRegion();
        if (!r || r.kind !== "dungeon") return;
        if (state.floor === floorLabel) return;
        state.floor = floorLabel;
        buildRegionFloorBar(r);
        updateRegionHead(r);
        loadRegionMap(r, true);
        if (window.OOT_NAVI && window.OOT_NAVI.onViewChanged) window.OOT_NAVI.onViewChanged();
      },
      jumpToPin: jumpToPinById,
      selectPin: selectPin,
      setMode: setMode,
      setEra: function (era) {
        if (era !== "All" && era !== "Child" && era !== "Adult") return;
        state.era = era;
        document.querySelectorAll("#eraSeg .era-btn").forEach(function (b) {
          b.classList.toggle("on", b.getAttribute("data-era") === era);
        });
        saveStorage();
        updateEraTextures();
        renderAllPins();
        updateCategoriesCount();
        updateProgress();
        syncRegionForEra();
        updateUrl();
        window.dispatchEvent(new CustomEvent("oot:stateChanged", { detail: { area: state.area, era: state.era, mode: state.mode } }));
        if (window.OOT_NAVI && window.OOT_NAVI.onViewChanged) window.OOT_NAVI.onViewChanged();
      },
      closeDetailCard: closeDetailCard,
      closeSettingsPanel: function () {
        var sp = $("settingsPanel");
        var sb = $("settingsBtn");
        if (sp && !sp.hidden) {
          sp.hidden = true;
          if (sb) sb.classList.remove("active");
        }
      },
      refreshPins: function () {
        renderAllPins();
        updateCategoriesCount();
        var card = $("detailCard");
        if (state.selectedPinId && card && !card.hidden && PIN_BY_ID[state.selectedPinId]) {
          selectPin(PIN_BY_ID[state.selectedPinId]);
        }
      },
      setCatPanelOpen: setAreaDrawerOpen,
      makeDraggable: makeDetailCardDraggable,
      positionDetailCard: positionDetailCard,
      getPins: function () { return PINS; },
      getPinById: function (id) { return PIN_BY_ID[id] || null; },
      getRegions: function () { return REGIONS; },
      getState: function () { return state; },
      mergeDonePins: function (ids) {
        var added = 0;
        if (Array.isArray(ids)) {
          for (var i = 0; i < ids.length; i++) {
            var id = ids[i];
            if (id && !state.donePins[id]) {
              state.donePins[id] = true;
              added++;
            }
          }
        }
        if (added > 0) {
          saveStorage();
          renderAllPins();
          updateProgress();
          updateCategoriesCount();
          renderRegionList();
          renderWorldPins();
          renderJumpChips();
          if (currentRegion()) updateRegionHead(currentRegion());
          renderExplorePanel();
          if (state.selectedPinId && PIN_BY_ID[state.selectedPinId] && $("detailCard") && !$("detailCard").hidden) {
            selectPin(PIN_BY_ID[state.selectedPinId]);
          }
        }
        return { added: added, total: Object.keys(state.donePins).length };
      },
      clearDonePins: function () {
        state.donePins = {};
        if (window.OOT_SAVE_SYNC && window.OOT_SAVE_SYNC.resetAutoMtime) {
          window.OOT_SAVE_SYNC.resetAutoMtime();
        }
        saveStorage();
        renderAllPins();
        updateProgress();
        updateCategoriesCount();
        renderRegionList();
        renderWorldPins();
        renderJumpChips();
        if (currentRegion()) updateRegionHead(currentRegion());
        renderExplorePanel();
        if (state.selectedPinId && PIN_BY_ID[state.selectedPinId] && $("detailCard") && !$("detailCard").hidden) {
          selectPin(PIN_BY_ID[state.selectedPinId]);
        }
      },
      centerRegionUV: function (uPct, vPct) {
        var board = $("regionBoard");
        if (!board || regionBase.w <= 0 || regionBase.h <= 0) return;
        var wx = (uPct / 100) * regionBase.w;
        var wy = (vPct / 100) * regionBase.h;
        state.regionTx = board.clientWidth / 2 - regionBase.left - wx * state.regionZoom;
        state.regionTy = board.clientHeight / 2 - regionBase.top - wy * state.regionZoom;
        applyRegionCam();
      },
    };
  }

  window.addEventListener("DOMContentLoaded", init);

})();

