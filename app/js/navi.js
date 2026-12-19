/* ootnavi 前端实时定位增强 + 跨区/同区目标导航引导模块 */
(function () {
  "use strict";

  var POLL_MS = 80;
  var WARP_SONGS = {
    SacredForestMeadow: { zh: "森之小步舞曲", en: "Minuet of Forest", viaZh: "迷失森林深处", viaEn: "Sacred Forest Meadow" },
    ForestTemple:       { zh: "森之小步舞曲", en: "Minuet of Forest", viaZh: "森之圣域", viaEn: "Sacred Forest Meadow" },
    DeathMountainCrater:{ zh: "火之波莱罗", en: "Bolero of Fire", viaZh: "死亡之山火山口", viaEn: "Death Mountain Crater" },
    FireTemple:         { zh: "火之波莱罗", en: "Bolero of Fire", viaZh: "死亡之山火山口", viaEn: "Death Mountain Crater" },
    LakeHylia:          { zh: "水之小夜曲", en: "Serenade of Water", viaZh: "海拉鲁湖畔", viaEn: "Lake Hylia" },
    WaterTemple:        { zh: "水之小夜曲", en: "Serenade of Water", viaZh: "海拉鲁湖畔", viaEn: "Lake Hylia" },
    DesertColossus:     { zh: "魂之安魂曲", en: "Requiem of Spirit", viaZh: "沙漠巨像", viaEn: "Desert Colossus" },
    SpiritTemple:       { zh: "魂之安魂曲", en: "Requiem of Spirit", viaZh: "沙漠巨像", viaEn: "Desert Colossus" },
    Graveyard:          { zh: "暗之夜曲", en: "Nocturne of Shadow", viaZh: "卡卡利科墓地", viaEn: "Graveyard" },
    ShadowTemple:       { zh: "暗之夜曲", en: "Nocturne of Shadow", viaZh: "卡卡利科墓地", viaEn: "Graveyard" },
    Market:             { zh: "光之序曲", en: "Prelude of Light", viaZh: "海拉鲁城邑（时之神殿）", viaEn: "Temple of Time" }
  };

  var naviState = {
    enabled: false,
    followCam: false,
    autoSwitch: true,
    panelOpen: false,
    timer: null,
    rafId: 0,
    lastPos: null,
    lastScene: "",
    lastAutoEra: "",
    lastAutoFloor: "",
    lastFloorRegion: "",
    connected: false,
    lanUrl: "",
    qrRenderedUrl: "",
    // 平滑插值状态（60fps）
    hasTarget: false,
    hasInitLock: false,
    lastMoveGx: 0,
    lastMoveGy: 0,
    lastMoveGz: 0,
    lastMoveScene: "",
    shouldFollowCenter: false,
    targetRegion: "",
    targetU: 0,
    targetV: 0,
    targetFacing: 0,
    targetCamFacing: 0,
    curU: 0,
    curV: 0,
    curFacing: 0,
    curCamFacing: 0,
    // 目标引导状态
    navTarget: null,
    manualStartArea: "",
    cachedRoute: null,
    toastTimer: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function posEndpoint() {
    if (location.protocol.indexOf("http") === 0 && location.pathname.indexOf("/oot") === 0) {
      return "/pos";
    }
    return "http://127.0.0.1:8766/pos";
  }

  function worldToUV(regionId, gx, gz) {
    var projs = window.OOT_PROJECTIONS || {};
    var p = projs[regionId];
    if (!p || !p.crop || p.crop.length < 4) return null;
    var scale = 1920 / p.captureHeight;
    var px = p.origW / 2 + (gx - p.camX) * scale;
    var py = p.origH / 2 + (gz - p.camZ) * scale;
    var cw = p.crop[2] - p.crop[0];
    var ch = p.crop[3] - p.crop[1];
    if (cw <= 0 || ch <= 0) return null;
    var u = ((px * (p.resizedW / p.origW) - p.crop[0]) / cw) * 100;
    var v = ((py * (p.resizedH / p.origH) - p.crop[1]) / ch) * 100;
    return { u: u, v: v };
  }

  function detectFloor(regionId, gy, currentFloor) {
    if (typeof gy !== "number") return "";
    var projs = window.OOT_PROJECTIONS || {};
    var p = projs[regionId];
    if (!p || !p.floors || !p.floors.length) return "";
    var floors = p.floors.slice().sort(function (a, b) { return a.y - b.y; });
    if (floors.length === 1) return floors[0].label;

    var curIdx = -1;
    if (currentFloor) {
      for (var k = 0; k < floors.length; k++) {
        if (floors[k].label === currentFloor) { curIdx = k; break; }
      }
    }

    var rawIdx = floors.length - 1;
    for (var i = 0; i < floors.length - 1; i++) {
      var mid = (floors[i].y + floors[i + 1].y) * 0.5;
      if (gy < mid) { rawIdx = i; break; }
    }

    // 相邻楼层边界滞回防抖（±1.5m），防止在楼梯/高台边缘反复跳层
    if (curIdx >= 0 && rawIdx !== curIdx) {
      var HYST = 1.5;
      if (rawIdx > curIdx) {
        var upMid = (floors[curIdx].y + floors[curIdx + 1].y) * 0.5;
        if (gy < upMid + HYST) return floors[curIdx].label;
      } else {
        var downMid = (floors[curIdx - 1].y + floors[curIdx].y) * 0.5;
        if (gy > downMid - HYST) return floors[curIdx].label;
      }
    }
    return floors[rawIdx].label;
  }

  function matchRegionId(scene) {
    if (!scene) return "";
    var regs = (window.OOT_REGIONS && window.OOT_REGIONS.areas) || [];
    var sLow = scene.toLowerCase();
    for (var i = 0; i < regs.length; i++) {
      if (regs[i].id.toLowerCase() === sLow) return regs[i].id;
    }
    var projs = window.OOT_PROJECTIONS || {};
    for (var key in projs) {
      var bns = projs[key].bancNames || [];
      for (var j = 0; j < bns.length; j++) {
        var bn = bns[j].replace(/_(Child|Adult)$/i, "").toLowerCase();
        if (bn === sLow) return key;
      }
    }
    return "";
  }

  function getRegionName(id, lang) {
    var regs = (window.OOT_REGIONS && window.OOT_REGIONS.areas) || [];
    for (var i = 0; i < regs.length; i++) {
      if (regs[i].id === id) return lang === "en" ? regs[i].en : regs[i].zh;
    }
    var nodes = (window.OOT_TOPOLOGY && window.OOT_TOPOLOGY.nodes) || [];
    for (var j = 0; j < nodes.length; j++) {
      if (nodes[j].id === id) return lang === "en" ? nodes[j].en : nodes[j].zh;
    }
    return id;
  }

  function ensureLayer() {
    var layer = $("naviLayer");
    if (!layer) return null;
    var dot = $("naviLinkDot");
    if (!dot) {
      dot = document.createElement("div");
      dot.id = "naviLinkDot";
      dot.className = "navi-link-dot";
      dot.hidden = true;
      dot.innerHTML =
        '<div class="navi-fov" id="naviFov">' +
          '<svg viewBox="0 0 180 180" style="width:100%;height:100%;display:block">' +
            '<defs>' +
              '<radialGradient id="naviFovGrad" cx="90" cy="90" r="84" gradientUnits="userSpaceOnUse">' +
                '<stop offset="0%" stop-color="#fffbe6" stop-opacity="0.78"/>' +
                '<stop offset="45%" stop-color="#fff8d6" stop-opacity="0.42"/>' +
                '<stop offset="80%" stop-color="#fff8d6" stop-opacity="0.10"/>' +
                '<stop offset="100%" stop-color="#fff8d6" stop-opacity="0"/>' +
              '</radialGradient>' +
            '</defs>' +
            '<path d="M90 90 L35 24 A86 86 0 0 1 145 24 Z" fill="url(#naviFovGrad)"/>' +
          "</svg>" +
        "</div>" +
        '<div class="navi-arrow" id="naviArrow">' +
          '<img class="navi-arrow-img" src="assets/ui/MapIconPlayer_01.png" alt="林克" draggable="false">' +
        "</div>";
      layer.appendChild(dot);
    }
    return dot;
  }

  function hideDot() {
    naviState.hasTarget = false;
    var dot = $("naviLinkDot");
    if (dot) dot.hidden = true;
    var wDot = $("worldNaviDot");
    if (wDot) wDot.hidden = true;
    var tDot = $("topoNaviDot");
    if (tDot) tDot.hidden = true;
  }

  function lerpAngle(cur, target, alpha) {
    var diff = ((target - cur + 540) % 360) - 180;
    return (cur + diff * alpha + 360) % 360;
  }

  function renderWorldAndTopoDot() {
    var api = window.OOT_MAP_API;
    if (!api) return;
    var st = api.getState();
    var show = naviState.enabled && naviState.hasTarget && naviState.targetRegion;

    // 1. 全图定位点
    var worldPins = $("worldPins");
    var wDot = $("worldNaviDot");
    if (st.mode === "world" && show && worldPins && window.OOT_WORLD) {
      var anchor = null;
      var fields = window.OOT_WORLD.fields || [];
      var dungeons = window.OOT_WORLD.dungeons || [];
      for (var i = 0; i < fields.length; i++) {
        if (fields[i].id === naviState.targetRegion) { anchor = fields[i]; break; }
      }
      if (!anchor) {
        for (var j = 0; j < dungeons.length; j++) {
          if (dungeons[j].id === naviState.targetRegion) { anchor = dungeons[j]; break; }
        }
      }
      if (anchor) {
        if (!wDot) {
          wDot = document.createElement("div");
          wDot.id = "worldNaviDot";
          wDot.className = "world-navi-dot";
          wDot.innerHTML = '<span class="navi-pulse"></span><img src="assets/ui/MapIconPlayer_01.png" alt="林克" draggable="false">';
        }
        if (wDot.parentNode !== worldPins) worldPins.appendChild(wDot);
        wDot.style.left = (anchor.x * 100) + "%";
        wDot.style.top = (anchor.y * 100) + "%";
        wDot.hidden = false;
      } else if (wDot) {
        wDot.hidden = true;
      }
    } else if (wDot) {
      wDot.hidden = true;
    }

    // 2. 拓扑图定位点
    var tDot = $("topoNaviDot");
    if (st.mode === "topology" && show) {
      var pinsBox = $("pins-" + naviState.targetRegion);
      if (pinsBox && naviState.targetU >= -10 && naviState.targetU <= 110 && naviState.targetV >= -10 && naviState.targetV <= 110) {
        if (!tDot) {
          tDot = document.createElement("div");
          tDot.id = "topoNaviDot";
          tDot.className = "topo-navi-dot";
          tDot.innerHTML = '<span class="navi-pulse"></span><img src="assets/ui/MapIconPlayer_01.png" alt="林克" draggable="false">';
        }
        if (tDot.parentNode !== pinsBox) pinsBox.appendChild(tDot);
        tDot.style.left = naviState.targetU.toFixed(2) + "%";
        tDot.style.top = naviState.targetV.toFixed(2) + "%";
        tDot.hidden = false;
      } else if (tDot) {
        tDot.hidden = true;
      }
    } else if (tDot) {
      tDot.hidden = true;
    }
  }

  function startAnimLoop() {
    if (naviState.rafId) return;
    function frame() {
      naviState.rafId = 0;
      if (!naviState.enabled || !naviState.hasTarget) return;
      var api = window.OOT_MAP_API;
      var dot = $("naviLinkDot");
      if (!api || !dot) return;

      var st = api.getState();
      if (st.mode !== "region" || (naviState.targetRegion && naviState.targetRegion !== st.area)) {
        dot.hidden = true;
        naviState.rafId = requestAnimationFrame(frame);
        return;
      }

      var du = naviState.targetU - naviState.curU;
      var dv = naviState.targetV - naviState.curV;
      var df = ((naviState.targetFacing - naviState.curFacing + 540) % 360) - 180;
      var dc = ((naviState.targetCamFacing - naviState.curCamFacing + 540) % 360) - 180;
      var settled = Math.abs(du) < 0.002 && Math.abs(dv) < 0.002 && Math.abs(df) < 0.05 && Math.abs(dc) < 0.05;

      if (!settled || dot.hidden) {
        var alpha = 0.28;
        naviState.curU += du * alpha;
        naviState.curV += dv * alpha;
        naviState.curFacing = lerpAngle(naviState.curFacing, naviState.targetFacing, alpha);
        naviState.curCamFacing = lerpAngle(naviState.curCamFacing, naviState.targetCamFacing, alpha);

        dot.style.left = naviState.curU.toFixed(3) + "%";
        dot.style.top = naviState.curV.toFixed(3) + "%";
        dot.hidden = false;

        var arrow = $("naviArrow");
        if (arrow) {
          arrow.style.transform = "rotate(" + naviState.curFacing.toFixed(1) + "deg)";
        }
        var fov = $("naviFov");
        if (fov) {
          fov.style.transform = "translate(-50%, -50%) rotate(" + naviState.curCamFacing.toFixed(1) + "deg)";
        }

        if (naviState.followCam && naviState.shouldFollowCenter) {
          api.centerRegionUV(naviState.curU, naviState.curV);
          if (Math.abs(du) < 0.005 && Math.abs(dv) < 0.005) {
            naviState.shouldFollowCenter = false;
          }
        }
        if (naviState.navTarget && naviState.navTarget.area === st.area) {
          updateGuideLineOnly();
        }
      }

      naviState.rafId = requestAnimationFrame(frame);
    }
    naviState.rafId = requestAnimationFrame(frame);
  }

  function renderDot(pos) {
    var api = window.OOT_MAP_API;
    if (!api) return;
    var st = api.getState();
    ensureLayer();

    if (!pos || !pos.ok) {
      naviState.hasInitLock = false;
      naviState.shouldFollowCenter = false;
      hideDot();
      updateNavHud();
      return;
    }

    var targetReg = matchRegionId(pos.scene);
    var moved = !naviState.hasInitLock ||
      (targetReg && targetReg !== naviState.lastMoveScene) ||
      Math.hypot(pos.gx - naviState.lastMoveGx, pos.gz - naviState.lastMoveGz) > 0.35 ||
      Math.abs(pos.gy - naviState.lastMoveGy) > 0.5;

    if (moved) {
      naviState.hasInitLock = true;
      naviState.lastMoveGx = pos.gx;
      naviState.lastMoveGy = pos.gy;
      naviState.lastMoveGz = pos.gz;
      if (targetReg) naviState.lastMoveScene = targetReg;
      naviState.shouldFollowCenter = !!naviState.followCam;

      // 时代自动同步（仅移动或切场景时）
      if (naviState.autoSwitch && (pos.era === "Child" || pos.era === "Adult")) {
        if (pos.era !== naviState.lastAutoEra) {
          naviState.lastAutoEra = pos.era;
          if (st.era !== pos.era && api.setEra) {
            api.setEra(pos.era);
            st = api.getState();
          }
        }
      }

      if (targetReg && naviState.autoSwitch && targetReg !== st.area) {
        naviState.lastScene = targetReg;
        if (st.mode !== "region") api.setMode("region");
        api.openRegion(targetReg, { keepZoom: true });
        st = api.getState();
      } else if (targetReg) {
        naviState.lastScene = targetReg;
      }
    }

    var activeReg = targetReg || st.area;

    // 迷宫楼层自动切换（仅移动或切场景时）
    if (activeReg !== naviState.lastFloorRegion) {
      naviState.lastFloorRegion = activeReg;
      naviState.lastAutoFloor = "";
    }
    if (moved && naviState.autoSwitch && st.mode === "region" && activeReg === st.area && typeof pos.gy === "number") {
      var detFloor = detectFloor(activeReg, pos.gy, naviState.lastAutoFloor || st.floor);
      if (detFloor && detFloor !== naviState.lastAutoFloor) {
        naviState.lastAutoFloor = detFloor;
        if (st.floor !== detFloor && api.setFloor) {
          api.setFloor(detFloor);
        }
      }
    }

    var uv = worldToUV(activeReg, pos.gx, pos.gz);
    if (!uv || uv.u < -20 || uv.u > 120 || uv.v < -20 || uv.v > 120) {
      hideDot();
      updateNavHud();
      return;
    }

    var switched = !naviState.hasTarget || naviState.targetRegion !== activeReg;
    naviState.targetRegion = activeReg;
    naviState.targetU = uv.u;
    naviState.targetV = uv.v;
    naviState.targetFacing = typeof pos.facing === "number" ? pos.facing : 0;
    naviState.targetCamFacing = typeof pos.camFacing === "number" ? pos.camFacing : naviState.targetFacing;

    if (switched) {
      naviState.curU = naviState.targetU;
      naviState.curV = naviState.targetV;
      naviState.curFacing = naviState.targetFacing;
      naviState.curCamFacing = naviState.targetCamFacing;
    }
    naviState.hasTarget = true;

    if (st.mode === "region") {
      startAnimLoop();
    } else {
      var dot = $("naviLinkDot");
      if (dot) dot.hidden = true;
    }
    renderWorldAndTopoDot();
    checkArrival(pos, activeReg, uv);
    updateNavHud();
  }

  /* ---------------- 跨区寻路与目标引导 ---------------- */

  function isAreaAllowedInEra(areaId, era, startId, goalId) {
    if (areaId === startId || areaId === goalId || era === "All") return true;
    var regs = (window.OOT_REGIONS && window.OOT_REGIONS.areas) || [];
    for (var i = 0; i < regs.length; i++) {
      if (regs[i].id === areaId) {
        if (regs[i].eras && regs[i].eras.indexOf(era) === -1) return false;
        if (regs[i].kind === "dungeon") {
          var childOnly = { InsideTheDekuTree: 1, DodongoCavern: 1, InsideJabuJabuBelly: 1, BottomOfTheWell: 1 };
          if (era === "Adult" && childOnly[areaId]) return false;
          if (era === "Child" && !childOnly[areaId]) return false;
        }
        return true;
      }
    }
    return true;
  }

  function findShortestRoute(startArea, goalArea, era) {
    if (!startArea || !goalArea || startArea === goalArea) return [];
    var topo = window.OOT_TOPOLOGY;
    if (!topo || !topo.edges || !topo.nodes) return null;

    var adj = {};
    topo.edges.forEach(function (e) {
      if (!adj[e.from]) adj[e.from] = [];
      if (!adj[e.to]) adj[e.to] = [];
      adj[e.from].push({
        from: e.from,
        to: e.to,
        gwId: e.fromGw,
        zh: e.zh,
        en: e.en
      });
      adj[e.to].push({
        from: e.to,
        to: e.from,
        gwId: e.toGw,
        zh: e.zh,
        en: e.en
      });
    });

    var queue = [[startArea]];
    var visited = {};
    visited[startArea] = true;

    while (queue.length > 0) {
      var path = queue.shift();
      var cur = path[path.length - 1];
      var nbrs = adj[cur] || [];
      for (var i = 0; i < nbrs.length; i++) {
        var edge = nbrs[i];
        if (visited[edge.to]) continue;
        if (!isAreaAllowedInEra(edge.to, era, startArea, goalArea)) continue;
        var nextPath = path.concat([edge.to]);
        if (edge.to === goalArea) {
          // 还原步骤详情
          var steps = [];
          for (var s = 0; s < nextPath.length - 1; s++) {
            var a = nextPath[s];
            var b = nextPath[s + 1];
            var list = adj[a] || [];
            var chosen = null;
            for (var k = 0; k < list.length; k++) {
              if (list[k].to === b) { chosen = list[k]; break; }
            }
            if (chosen) steps.push(chosen);
          }
          return steps;
        }
        visited[edge.to] = true;
        queue.push(nextPath);
      }
    }
    return null;
  }

  function findGatewayCoords(areaId, gwId) {
    var nodes = (window.OOT_TOPOLOGY && window.OOT_TOPOLOGY.nodes) || [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].id === areaId) {
        var gws = nodes[i].gateways || [];
        for (var j = 0; j < gws.length; j++) {
          if (gws[j].id === gwId) return gws[j];
        }
      }
    }
    return null;
  }

  function getActiveStart() {
    var api = window.OOT_MAP_API;
    var st = api ? api.getState() : { area: "HyruleField", era: "All" };
    if (naviState.enabled && naviState.connected && naviState.lastPos && naviState.lastPos.ok && naviState.targetRegion) {
      return {
        live: true,
        area: naviState.targetRegion,
        u: naviState.curU || naviState.targetU,
        v: naviState.curV || naviState.targetV,
        gx: naviState.lastPos.gx,
        gy: naviState.lastPos.gy,
        gz: naviState.lastPos.gz
      };
    }
    var area = naviState.manualStartArea || st.area || "HyruleField";
    return { live: false, area: area, u: 50, v: 50 };
  }

  function clearRouteVisuals() {
    var svg = $("naviGuideSvg");
    if (svg) svg.remove();
    var ring = $("naviTargetRing");
    if (ring) ring.remove();
    document.querySelectorAll(".edge-path.navi-route-edge").forEach(function (el) {
      el.classList.remove("navi-route-edge");
    });
    document.querySelectorAll(".node-card.navi-route-node").forEach(function (el) {
      el.classList.remove("navi-route-node");
    });
  }

  function getRegionPointGoal(curArea, start, route) {
    var t = naviState.navTarget;
    if (!t) return null;
    if (curArea === t.area) {
      return { u: t.x, v: t.y, isFinal: true, label: t.title };
    }
    if (route && route.length) {
      for (var i = 0; i < route.length; i++) {
        if (route[i].from === curArea) {
          var gw = findGatewayCoords(curArea, route[i].gwId);
          if (gw) {
            return { u: gw.x, v: gw.y, isFinal: false, label: gw.zh || route[i].zh };
          }
        }
      }
    }
    return null;
  }

  function updateGuideLineOnly() {
    var svg = $("naviGuideSvg");
    var t = naviState.navTarget;
    var api = window.OOT_MAP_API;
    if (!svg || !t || !api) return;
    var st = api.getState();
    var start = getActiveStart();
    if (start.area !== st.area) return;
    var goalPt = getRegionPointGoal(st.area, start, naviState.cachedRoute);
    if (!goalPt) return;
    var line = svg.querySelector("line");
    if (line) {
      line.setAttribute("x1", start.u.toFixed(2));
      line.setAttribute("y1", start.v.toFixed(2));
      line.setAttribute("x2", goalPt.u.toFixed(2));
      line.setAttribute("y2", goalPt.v.toFixed(2));
    }
  }

  function renderNavVisuals() {
    clearRouteVisuals();
    var t = naviState.navTarget;
    var api = window.OOT_MAP_API;
    if (!t || !api) return;

    var st = api.getState();
    var start = getActiveStart();
    var route = findShortestRoute(start.area, t.area, st.era || "All");
    naviState.cachedRoute = route;

    // 1. 区域图引导线与目标脉冲圈
    if (st.mode === "region") {
      var layer = $("naviLayer");
      if (layer) {
        var goalPt = getRegionPointGoal(st.area, start, route);
        if (goalPt) {
          var ring = document.createElement("div");
          ring.id = "naviTargetRing";
          ring.className = "navi-target-ring" + (goalPt.isFinal ? "" : " is-gw");
          ring.style.left = goalPt.u + "%";
          ring.style.top = goalPt.v + "%";
          ring.innerHTML = '<span class="ntr-pulse"></span><span class="ntr-core"></span>';
          layer.appendChild(ring);

          if (start.area === st.area) {
            var ns = "http://www.w3.org/2000/svg";
            var svg = document.createElementNS(ns, "svg");
            svg.id = "naviGuideSvg";
            svg.setAttribute("class", "navi-guide-svg");
            svg.setAttribute("viewBox", "0 0 100 100");
            svg.setAttribute("preserveAspectRatio", "none");
            var line = document.createElementNS(ns, "line");
            line.setAttribute("x1", start.u.toFixed(2));
            line.setAttribute("y1", start.v.toFixed(2));
            line.setAttribute("x2", goalPt.u.toFixed(2));
            line.setAttribute("y2", goalPt.v.toFixed(2));
            svg.appendChild(line);
            layer.appendChild(svg);
          }
        }
      }
    }

    // 2. 拓扑图路线高亮
    if (st.mode === "topology") {
      var startCard = $("node-" + start.area);
      if (startCard) startCard.classList.add("navi-route-node");
      var goalCard = $("node-" + t.area);
      if (goalCard) goalCard.classList.add("navi-route-node");
      if (route && route.length) {
        route.forEach(function (step) {
          var c = $("node-" + step.to);
          if (c) c.classList.add("navi-route-node");
          var e1 = $("edge-" + step.from + "-" + step.to);
          var e2 = $("edge-" + step.to + "-" + step.from);
          if (e1) e1.classList.add("navi-route-edge");
          if (e2) e2.classList.add("navi-route-edge");
        });
      }
    }
  }

  function showNavToast(msg) {
    var toast = $("saveToast");
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    if (naviState.toastTimer) clearTimeout(naviState.toastTimer);
    naviState.toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 3200);
  }

  function checkArrival(pos, activeReg, uv) {
    var t = naviState.navTarget;
    if (!t || !pos || !pos.ok || activeReg !== t.area) return;

    var reached = false;
    if (t.world && t.world.length >= 3) {
      var dx = pos.gx - t.world[0];
      var dz = pos.gz - t.world[2];
      var dist = Math.sqrt(dx * dx + dz * dz);
      if (dist <= 5.0) reached = true;
    } else if (uv) {
      var du = uv.u - t.x;
      var dv = uv.v - t.y;
      if (Math.sqrt(du * du + dv * dv) <= 2.2) reached = true;
    }
    if (!reached) return;

    // 迷宫需同层才算到达
    if (t.floor && t.floor !== "All") {
      var curFl = detectFloor(activeReg, pos.gy);
      if (curFl && curFl !== t.floor) return;
    }

    var title = t.title;
    clearNavTarget();
    showNavToast("🧭 已到达目标附近：" + title);
  }

  function populateStartSelect(selectedId) {
    var sel = $("naviHudStartSel");
    if (!sel) return;
    var regs = (window.OOT_REGIONS && window.OOT_REGIONS.areas) || [];
    var api = window.OOT_MAP_API;
    var lang = api ? api.getState().lang : "zh";
    sel.innerHTML = "";
    regs.forEach(function (r) {
      var opt = document.createElement("option");
      opt.value = r.id;
      opt.textContent = lang === "en" ? r.en : r.zh;
      if (r.id === selectedId) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  function updateNavHud() {
    var hud = $("naviHud");
    if (!hud) return;
    var t = naviState.navTarget;
    if (!t) {
      hud.hidden = true;
      clearRouteVisuals();
      return;
    }

    var api = window.OOT_MAP_API;
    var st = api ? api.getState() : { area: "HyruleField", era: "All", lang: "zh", floor: "All" };
    var lang = st.lang || "zh";
    var start = getActiveStart();
    var route = findShortestRoute(start.area, t.area, st.era || "All");
    naviState.cachedRoute = route;

    $("naviHudTarget").textContent = t.title + " (" + getRegionName(t.area, lang) + (t.floor && t.floor !== "All" ? " · " + t.floor : "") + ")";

    // 距离
    var distEl = $("naviHudDist");
    if (start.live && start.area === t.area) {
      if (t.world && t.world.length >= 3) {
        var d = Math.round(Math.hypot(start.gx - t.world[0], start.gz - t.world[2]));
        distEl.textContent = d + "m";
      } else {
        distEl.textContent = lang === "en" ? "Same area" : "同区";
      }
    } else if (route && route.length) {
      distEl.textContent = (lang === "en" ? route.length + " hops" : "跨 " + route.length + " 区");
    } else {
      distEl.textContent = "";
    }

    // 路线文字
    var routeEl = $("naviHudRoute");
    if (start.area === t.area) {
      if (t.floor && t.floor !== "All" && st.floor !== t.floor) {
        routeEl.textContent = (lang === "en" ? "Go to floor: " : "请前往楼层：") + t.floor;
      } else {
        routeEl.textContent = lang === "en" ? "Head toward the pulsing target marker." : "按地图虚线前往目标脉冲标记处";
      }
    } else if (route && route.length) {
      var names = route.map(function (s, idx) {
        var gw = findGatewayCoords(s.from, s.gwId);
        var gwTxt = gw ? (lang === "en" ? gw.en : gw.zh) : (lang === "en" ? s.en : s.zh);
        var toTxt = getRegionName(s.to, lang);
        return idx === 0 ? ("从「" + gwTxt + "」→ " + toTxt) : toTxt;
      });
      routeEl.textContent = names.join(" → ");
    } else {
      routeEl.textContent = lang === "en" ? "No direct path in current era (try warp song or switch era)." : "当前时代暂无直接步行路线（可尝试传送歌或切换时代）";
    }

    // 传送歌捷径提示
    var warpEl = $("naviHudWarp");
    var warpInfo = WARP_SONGS[t.area];
    if (warpInfo && start.area !== t.area && route && route.length >= 2) {
      warpEl.textContent = lang === "en"
        ? ("🎵 Shortcut: Play " + warpInfo.en + " → " + warpInfo.viaEn)
        : ("🎵 捷径：吹奏「" + warpInfo.zh + "」直达" + warpInfo.viaZh);
      warpEl.hidden = false;
    } else {
      warpEl.hidden = true;
    }

    // 离线手动起点 vs 实时定位按钮
    var startWrap = $("naviHudStartWrap");
    var focusLinkBtn = $("naviHudFocusLink");
    if (start.live) {
      if (startWrap) startWrap.hidden = true;
      if (focusLinkBtn) focusLinkBtn.hidden = false;
    } else {
      if (startWrap) {
        startWrap.hidden = false;
        populateStartSelect(start.area);
      }
      if (focusLinkBtn) focusLinkBtn.hidden = true;
    }

    hud.hidden = false;
    renderNavVisuals();
  }

  function setNavTarget(targetObj) {
    var api = window.OOT_MAP_API;
    var st = api ? api.getState() : { area: "HyruleField" };
    if (!naviState.manualStartArea) {
      naviState.manualStartArea = st.area || "HyruleField";
    }
    naviState.navTarget = targetObj;
    updateNavHud();
    if (api) {
      if (st.mode !== "region") api.setMode("region");
      if (st.area !== targetObj.area && !naviState.connected) {
        // 离线状态下先留在起点或目标？如果起点就是目标则聚焦目标，否则留在起点看出口
        if (naviState.manualStartArea === targetObj.area) {
          api.openRegion(targetObj.area, { keepZoom: true });
          if (targetObj.floor && api.setFloor) api.setFloor(targetObj.floor);
          api.centerRegionUV(targetObj.x, targetObj.y);
        } else {
          api.openRegion(naviState.manualStartArea, { keepZoom: true });
        }
      } else if (st.area === targetObj.area) {
        if (targetObj.floor && api.setFloor) api.setFloor(targetObj.floor);
        api.centerRegionUV(targetObj.x, targetObj.y);
      }
    }
  }

  function clearNavTarget() {
    naviState.navTarget = null;
    naviState.cachedRoute = null;
    updateNavHud();
  }

  function resolvePinAreaAndFloor(pin) {
    if (!pin) return { area: "HyruleField", floor: "" };
    if (pin.map && pin.map !== "hyrule") {
      return { area: pin.map, floor: pin.area && pin.area !== pin.map ? pin.area : "" };
    }
    return { area: pin.area || "HyruleField", floor: "" };
  }

  function navigateToPin(pin) {
    if (!pin) return;
    var api = window.OOT_MAP_API;
    var lang = api ? api.getState().lang : "zh";
    var loc = resolvePinAreaAndFloor(pin);
    setNavTarget({
      kind: "pin",
      id: pin.id,
      title: lang === "en" ? (pin.en || pin.zh || pin.id) : (pin.zh || pin.en || pin.id),
      area: loc.area,
      floor: loc.floor,
      x: pin.x,
      y: pin.y,
      world: pin.world || null
    });
  }

  function navigateToQuestStep(q, st) {
    if (!q || !st) return;
    var api = window.OOT_MAP_API;
    if (st.pinId && api && api.getPinById) {
      var p = api.getPinById(st.pinId);
      if (p) {
        var loc = resolvePinAreaAndFloor(p);
        setNavTarget({
          kind: "quest",
          id: q.key + "#" + st.no,
          title: "步骤 " + st.no + "：" + st.text,
          area: loc.area,
          floor: loc.floor || st.floor || "",
          x: p.x,
          y: p.y,
          world: p.world || null
        });
        return;
      }
    }
    setNavTarget({
      kind: "quest",
      id: q.key + "#" + st.no,
      title: "步骤 " + st.no + "：" + st.text,
      area: st.area || "HyruleField",
      floor: st.floor || "",
      x: 50,
      y: 50,
      world: null
    });
  }

  /* ---------------- 面板 UI 与轮询 ---------------- */

  function updatePanelUI() {
    var stEl = $("naviStatusBadge");
    var coordEl = $("naviCoords");
    var lanInput = $("naviLanInput");
    var qrWrap = $("naviQrWrap");
    var qrCanvas = $("naviQrCanvas");
    var enChk = $("naviEnableChk");
    var folChk = $("naviFollowChk");
    var swChk = $("naviAutoSwitchChk");
    var navBtn = $("navBtn");

    if (enChk) enChk.checked = naviState.enabled;
    if (folChk) folChk.checked = naviState.followCam;
    if (swChk) swChk.checked = naviState.autoSwitch;
    if (navBtn) navBtn.classList.toggle("active", naviState.enabled && naviState.connected);

    if (stEl) {
      if (!naviState.enabled) {
        stEl.className = "navi-badge off";
        stEl.textContent = "未开启";
      } else if (!naviState.connected) {
        stEl.className = "navi-badge warn";
        stEl.textContent = "等待 ootnavi-pc (:8766)…";
      } else if (!naviState.lastPos || !naviState.lastPos.ok) {
        stEl.className = "navi-badge warn";
        if (naviState.lastPos && naviState.lastPos.source === "已关闭") {
          stEl.textContent = "已连 OOTNavi · 请在桌面端点击开启定位";
        } else {
          stEl.textContent = "已连服务 · 等待游戏 3D 画面";
        }
      } else {
        stEl.className = "navi-badge ok";
        var p = naviState.lastPos;
        var nowStr = new Date().toLocaleTimeString("zh-CN", { hour12: false });
        stEl.textContent = (p.scene || "未知区域") + (p.era ? " · " + p.era : "") + " · " + nowStr;
      }
    }

    if (coordEl) {
      var lp = naviState.lastPos;
      if (naviState.enabled && naviState.connected && lp && lp.ok) {
        coordEl.textContent =
          "X " + lp.gx.toFixed(1) + "  Y " + lp.gy.toFixed(1) + "  Z " + lp.gz.toFixed(1) +
          "  朝向 " + Math.round(lp.facing || 0) + "°";
      } else {
        coordEl.textContent = "—";
      }
    }

    if (lanInput && naviState.lanUrl) {
      lanInput.value = naviState.lanUrl;
    }
    if (qrWrap && qrCanvas && naviState.lanUrl && window.OOT_QR) {
      if (naviState.qrRenderedUrl !== naviState.lanUrl) {
        if (window.OOT_QR.draw(qrCanvas, naviState.lanUrl)) {
          naviState.qrRenderedUrl = naviState.lanUrl;
        }
      }
      qrWrap.hidden = false;
    } else if (qrWrap) {
      qrWrap.hidden = true;
    }
  }

  function pollOnce() {
    if (!naviState.enabled) return;
    fetch(posEndpoint() + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || d.app !== "ootnavi") throw new Error("not ootnavi");
        naviState.connected = true;
        naviState.lastPos = d;
        if (d.lanUrl) naviState.lanUrl = d.lanUrl;
        renderDot(d);
        updatePanelUI();
      })
      .catch(function (err) {
        if (window.console && console.warn) console.warn("[ootnavi]", err);
        naviState.connected = false;
        naviState.lastPos = null;
        hideDot();
        updatePanelUI();
        updateNavHud();
      })
      .finally(function () {
        if (naviState.enabled) {
          naviState.timer = setTimeout(pollOnce, POLL_MS);
        }
      });
  }

  function setEnabled(on) {
    naviState.enabled = !!on;
    if (naviState.timer) {
      clearTimeout(naviState.timer);
      naviState.timer = null;
    }
    if (naviState.enabled) {
      pollOnce();
    } else {
      naviState.connected = false;
      naviState.lastPos = null;
      hideDot();
      updateNavHud();
    }
    updatePanelUI();
  }

  function togglePanel(force) {
    var panel = $("naviPanel");
    if (!panel) return;
    naviState.panelOpen = force !== undefined ? !!force : panel.hidden;
    if (naviState.panelOpen && window.OOT_RADAR && window.OOT_RADAR.togglePanel) {
      window.OOT_RADAR.togglePanel(false);
    }
    panel.hidden = !naviState.panelOpen;
    if (naviState.panelOpen && !naviState.enabled) {
      setEnabled(true);
    }
    updatePanelUI();
  }

  function initNavi() {
    var panel = $("naviPanel");
    var enChk = $("naviEnableChk");
    var folChk = $("naviFollowChk");
    var swChk = $("naviAutoSwitchChk");
    var closeBtn = $("naviCloseBtn");
    var copyBtn = $("naviCopyLanBtn");

    if (panel) {
      panel.addEventListener("click", function (e) { e.stopPropagation(); });
      document.addEventListener("click", function () {
        if (!panel.hidden) togglePanel(false);
      });
    }
    if (enChk) enChk.addEventListener("change", function () { setEnabled(enChk.checked); });
    if (folChk) folChk.addEventListener("change", function () {
      naviState.followCam = folChk.checked;
      if (naviState.followCam && naviState.lastPos) {
        naviState.shouldFollowCenter = true;
        naviState.hasInitLock = false;
        renderDot(naviState.lastPos);
      }
    });
    var regBoard = $("regionBoard");
    if (regBoard) {
      regBoard.addEventListener("pointerdown", function () {
        naviState.shouldFollowCenter = false;
      });
    }
    if (swChk) swChk.addEventListener("change", function () {
      naviState.autoSwitch = swChk.checked;
    });
    if (closeBtn) closeBtn.addEventListener("click", function () { togglePanel(false); });
    if (copyBtn) copyBtn.addEventListener("click", function () {
      var inp = $("naviLanInput");
      if (inp && inp.value && navigator.clipboard) {
        navigator.clipboard.writeText(inp.value);
        copyBtn.textContent = "已复制";
        setTimeout(function () { copyBtn.textContent = "复制"; }, 1200);
      }
    });

    // HUD 事件
    var hudStartSel = $("naviHudStartSel");
    var hudFocusTarget = $("naviHudFocusTarget");
    var hudFocusLink = $("naviHudFocusLink");
    var hudCancel = $("naviHudCancel");
    if (hudStartSel) {
      hudStartSel.addEventListener("change", function () {
        naviState.manualStartArea = hudStartSel.value;
        var api = window.OOT_MAP_API;
        if (api && api.getState().mode === "region") {
          api.openRegion(naviState.manualStartArea, { keepZoom: true });
        }
        updateNavHud();
      });
    }
    if (hudFocusTarget) {
      hudFocusTarget.addEventListener("click", function (e) {
        e.stopPropagation();
        var t = naviState.navTarget;
        var api = window.OOT_MAP_API;
        if (!t || !api) return;
        if (api.getState().mode !== "region") api.setMode("region");
        api.openRegion(t.area, { keepZoom: true });
        if (t.floor && api.setFloor) api.setFloor(t.floor);
        api.centerRegionUV(t.x, t.y);
      });
    }
    if (hudFocusLink) {
      hudFocusLink.addEventListener("click", function (e) {
        e.stopPropagation();
        var api = window.OOT_MAP_API;
        if (!api || !naviState.hasTarget || !naviState.targetRegion) return;
        if (api.getState().mode !== "region") api.setMode("region");
        api.openRegion(naviState.targetRegion, { keepZoom: true });
        naviState.shouldFollowCenter = true;
        api.centerRegionUV(naviState.curU, naviState.curV);
      });
    }
    if (hudCancel) {
      hudCancel.addEventListener("click", function (e) {
        e.stopPropagation();
        clearNavTarget();
      });
    }

    window.addEventListener("oot:worldRendered", function () {
      renderWorldAndTopoDot();
    });

    try {
      var sp = new URLSearchParams(location.search);
      if (sp.get("follow") === "1") {
        naviState.followCam = true;
        setEnabled(true);
      }
    } catch (e) {}
    updatePanelUI();
  }

  window.OOT_NAVI = {
    togglePanel: togglePanel,
    setEnabled: setEnabled,
    navigateToPin: navigateToPin,
    navigateToQuestStep: navigateToQuestStep,
    clearNavTarget: clearNavTarget,
    onRegionRendered: function () {
      if (naviState.enabled && naviState.lastPos) renderDot(naviState.lastPos);
      if (naviState.navTarget) updateNavHud();
    },
    onViewChanged: function () {
      if (naviState.enabled && naviState.lastPos) renderDot(naviState.lastPos);
      renderWorldAndTopoDot();
      if (naviState.navTarget) updateNavHud();
    }
  };

  window.addEventListener("DOMContentLoaded", initNavi);
})();
