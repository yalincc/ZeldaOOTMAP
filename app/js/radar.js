/* ==========================================================================
   ZeldaOOTMAP · 背包与能力雷达（P3）
   双模真源：
     - manual : Switch 2 实机手动勾选（localStorage: oot_map_caps_manual_v1）
     - save   : PC Longshot progress.sav 自动驱动（oot_map_save_profile_v1）
     - whatif : 基于真实存档的临时假设推演（不污染真实存档，可一键还原）
   语义口径：
     - hardReq : 严格阻塞可达性；缺漏点位默认压暗+小锁，详情卡红标可点击直跳
     - softReq : 仅作黄字提示（夜晚/卢比/推荐装备等），不锁点位
   ========================================================================== */
(function (window, document) {
  "use strict";

  var KEY_CFG = "oot_map_radar_cfg_v1";
  var KEY_MANUAL = "oot_map_caps_manual_v1";
  var KEY_SAVE_PROFILE = "oot_map_save_profile_v1";
  var KEY_ACTIVE_CAPS = "oot_map_active_caps_v1";

  var DATA = window.OOT_CAPABILITIES_DATA || { groups: [], capabilities: [], pinReqs: {} };
  var CAPS = Array.isArray(DATA.capabilities) ? DATA.capabilities : [];
  var GROUPS = Array.isArray(DATA.groups) ? DATA.groups : [];
  var PIN_REQS = DATA.pinReqs || {};
  var CAP_BY_ID = {};
  CAPS.forEach(function (c) { CAP_BY_ID[c.id] = c; });

  var state = {
    cfg: { enabled: false, onlyAvailable: false },
    manualCaps: {},
    saveProfile: null,   // { mode:"save", capabilities:{}, stats:{}, updatedAt }
    useSave: false,      // true => save / whatif; false => manual
    whatIfDiff: {},      // { [capId]: boolean } override over saveProfile.capabilities
    panelOpen: false
  };

  function $(id) { return document.getElementById(id); }

  function isZh() {
    var api = window.OOT_MAP_API;
    if (api && api.getState) return api.getState().lang !== "en";
    var setHead = document.querySelector("#settingsPanel .settings-head span");
    return !setHead || setHead.textContent !== "Map Settings";
  }

  function currentEra() {
    var api = window.OOT_MAP_API;
    if (api && api.getState) return api.getState().era || "All";
    return "All";
  }

  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === "object") ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function loadState() {
    var cfg = loadJson(KEY_CFG, {});
    state.cfg = {
      enabled: !!cfg.enabled,
      onlyAvailable: !!cfg.onlyAvailable
    };
    state.manualCaps = loadJson(KEY_MANUAL, {});
    var sp = loadJson(KEY_SAVE_PROFILE, null);
    if (sp && sp.capabilities && typeof sp.capabilities === "object") {
      state.saveProfile = sp;
      state.useSave = true;
    } else {
      state.saveProfile = null;
      state.useSave = false;
    }
    state.whatIfDiff = {};
    persistActiveCaps();
  }

  function getMode() {
    if (!state.useSave || !state.saveProfile) return "manual";
    return Object.keys(state.whatIfDiff).length > 0 ? "whatif" : "save";
  }

  function getActiveCaps() {
    if (!state.useSave || !state.saveProfile) return state.manualCaps;
    var merged = {};
    var base = state.saveProfile.capabilities || {};
    Object.keys(base).forEach(function (k) {
      if (base[k]) merged[k] = true;
    });
    Object.keys(state.whatIfDiff).forEach(function (k) {
      if (state.whatIfDiff[k]) merged[k] = true;
      else delete merged[k];
    });
    return merged;
  }

  function countCaps(obj) {
    var n = 0;
    Object.keys(obj || {}).forEach(function (k) {
      if (obj[k] && CAP_BY_ID[k]) n++;
    });
    return n;
  }

  function persistActiveCaps() {
    saveJson(KEY_ACTIVE_CAPS, {
      mode: getMode(),
      enabled: !!state.cfg.enabled,
      caps: getActiveCaps(),
      updatedAt: Date.now()
    });
  }

  function saveCfg() {
    saveJson(KEY_CFG, state.cfg);
    persistActiveCaps();
  }

  function evalNode(node, have, era) {
    if (node == null) return { ok: true, missingGroups: [] };
    if (typeof node === "string") {
      return have[node]
        ? { ok: true, missingGroups: [] }
        : { ok: false, missingGroups: [[node]] };
    }
    if (typeof node === "object") {
      if (Array.isArray(node.all)) {
        var ok = true;
        var groups = [];
        for (var i = 0; i < node.all.length; i++) {
          var sub = evalNode(node.all[i], have, era);
          if (!sub.ok) {
            ok = false;
            for (var g = 0; g < sub.missingGroups.length; g++) {
              groups.push(sub.missingGroups[g]);
            }
          }
        }
        return { ok: ok, missingGroups: groups };
      }
      if (Array.isArray(node.any)) {
        var options = [];
        for (var j = 0; j < node.any.length; j++) {
          var opt = evalNode(node.any[j], have, era);
          if (opt.ok) return { ok: true, missingGroups: [] };
          for (var og = 0; og < opt.missingGroups.length; og++) {
            for (var oi = 0; oi < opt.missingGroups[og].length; oi++) {
              var cid = opt.missingGroups[og][oi];
              if (options.indexOf(cid) === -1) options.push(cid);
            }
          }
        }
        return { ok: false, missingGroups: options.length ? [options] : [] };
      }
      if (node.byEra && typeof node.byEra === "object") {
        if (era === "Child" && node.byEra.hasOwnProperty("child")) {
          return evalNode(node.byEra.child, have, era);
        }
        if (era === "Adult" && node.byEra.hasOwnProperty("adult")) {
          return evalNode(node.byEra.adult, have, era);
        }
        // All era: available if any branch is satisfied
        var keys = ["child", "adult"].filter(function (k) { return node.byEra.hasOwnProperty(k); });
        for (var k = 0; k < keys.length; k++) {
          if (evalNode(node.byEra[keys[k]], have, era).ok) {
            return { ok: true, missingGroups: [] };
          }
        }
        // Prefer adult branch explanation when both locked
        var fallbackKey = node.byEra.hasOwnProperty("adult") ? "adult" : keys[0];
        return evalNode(node.byEra[fallbackKey], have, era);
      }
    }
    return { ok: true, missingGroups: [] };
  }

  function evaluatePin(pin, era, isDone) {
    if (!pin) return { state: "available", missingGroups: [], softReq: [] };
    if (isDone) return { state: "done", missingGroups: [], softReq: [] };
    var rule = PIN_REQS[pin.id];
    if (!rule) return { state: "available", missingGroups: [], softReq: [] };
    var have = getActiveCaps();
    var res = evalNode(rule.hardReq, have, era || currentEra());
    var soft = Array.isArray(rule.softReq) ? rule.softReq : [];
    if (!res.ok) {
      return { state: "locked", missingGroups: res.missingGroups, softReq: soft };
    }
    return {
      state: soft.length ? "soft_warn" : "available",
      missingGroups: [],
      softReq: soft
    };
  }

  function shouldHidePin(pin, era, isDone) {
    if (!state.cfg.enabled || !state.cfg.onlyAvailable || isDone) return false;
    return evaluatePin(pin, era, isDone).state === "locked";
  }

  function countReachabilitySummary() {
    var api = window.OOT_MAP_API;
    var pins = (api && api.getPins) ? api.getPins() : (window.OOT_PINS_DATA || []);
    var st = (api && api.getState) ? api.getState() : { era: "All", donePins: {} };
    var era = st.era || "All";
    var doneMap = st.donePins || {};
    var avail = 0;
    var locked = 0;
    var done = 0;
    for (var i = 0; i < pins.length; i++) {
      var p = pins[i];
      if (era !== "All" && p.era !== "Both" && p.era !== era) continue;
      if (doneMap[p.id]) {
        done++;
        continue;
      }
      var r = evaluatePin(p, era, false);
      if (r.state === "locked") locked++;
      else avail++;
    }
    return { avail: avail, locked: locked, done: done };
  }

  function notifyMapRefresh() {
    var api = window.OOT_MAP_API;
    if (api && typeof api.refreshPins === "function") {
      api.refreshPins();
    }
  }

  function updateTriggerBadge() {
    var sub = $("radarTriggerSub");
    var tgl = $("radarPanelToggle");
    var titleEl = $("radarTriggerTitle");
    var zh = isZh();
    if (titleEl) titleEl.textContent = zh ? "🎒 背包与雷达" : "🎒 Bag & Radar";
    if (!sub) return;
    var mode = getMode();
    var cnt = countCaps(getActiveCaps());
    if (!state.cfg.enabled) {
      sub.textContent = zh ? "未开启" : "Off";
      sub.classList.remove("is-on", "is-whatif");
    } else if (mode === "whatif") {
      sub.textContent = (zh ? "推演中 · " : "What-if · ") + cnt;
      sub.classList.add("is-on", "is-whatif");
    } else if (mode === "save") {
      sub.textContent = (zh ? "存档 · " : "Save · ") + cnt;
      sub.classList.add("is-on");
      sub.classList.remove("is-whatif");
    } else {
      sub.textContent = (zh ? "手动 · " : "Manual · ") + cnt;
      sub.classList.add("is-on");
      sub.classList.remove("is-whatif");
    }
    if (tgl) {
      tgl.setAttribute("aria-expanded", String(state.panelOpen));
      tgl.classList.toggle("active", state.panelOpen);
    }
  }

  function renderPanel() {
    var panel = $("radarPanel");
    if (!panel) return;
    var zh = isZh();
    var mode = getMode();
    var active = getActiveCaps();
    var sum = countReachabilitySummary();

    var titleEl = $("radarPanelTitle");
    if (titleEl) titleEl.textContent = zh ? "🎒 背包与能力雷达" : "🎒 Bag & Radar";

    var modeBadge = $("radarModeBadge");
    if (modeBadge) {
      if (mode === "save") {
        modeBadge.textContent = zh ? "存档驱动" : "Save";
        modeBadge.className = "radar-mode-badge save";
      } else if (mode === "whatif") {
        modeBadge.textContent = zh ? "假设推演" : "What-if";
        modeBadge.className = "radar-mode-badge whatif";
      } else {
        modeBadge.textContent = zh ? "实机手动" : "Manual";
        modeBadge.className = "radar-mode-badge manual";
      }
    }

    // 顶部存档仪表盘 + 全图可达简报
    var dashEl = $("radarDashboard");
    if (dashEl) {
      var parts = [];
      var st = state.saveProfile && state.saveProfile.stats;
      if (state.useSave && st && st.maxLife > 0) {
        parts.push('<span class="rd-stat">❤ ' + st.life + '/' + st.maxLife + '</span>');
        parts.push('<span class="rd-stat">💎 ' + st.rupees + '/' + (st.walletCap || 200) + '</span>');
        if (st.mpMax > 0) parts.push('<span class="rd-stat">✦ ' + st.mp + '/' + st.mpMax + '</span>');
      }
      var reachHtml =
        '<span class="rd-reach avail">' + (zh ? "可拿 " : "Open ") + sum.avail + '</span>' +
        '<span class="rd-reach locked">' + (zh ? "锁定 " : "Locked ") + sum.locked + '</span>';
      dashEl.innerHTML =
        (parts.length ? '<div class="rd-stats-row">' + parts.join("") + '</div>' : '') +
        '<div class="rd-reach-row">' + reachHtml +
        '<span class="rd-done">' + (zh ? "已收 " : "Done ") + sum.done + '</span></div>';
    }

    // What-if 推演提示条
    var wiBar = $("radarWhatIfBar");
    if (wiBar) {
      var diffKeys = Object.keys(state.whatIfDiff);
      if (mode === "whatif" && diffKeys.length) {
        var added = 0, removed = 0;
        diffKeys.forEach(function (k) {
          if (state.whatIfDiff[k]) added++; else removed++;
        });
        wiBar.hidden = false;
        var wiTxt = $("radarWhatIfText");
        if (wiTxt) {
          wiTxt.textContent = zh
            ? ("临时推演：+" + added + " / -" + removed + " 项（未改动真实存档）")
            : ("What-if: +" + added + " / -" + removed + " (save untouched)");
        }
        var wiReset = $("radarWhatIfResetBtn");
        if (wiReset) wiReset.textContent = zh ? "还原真实存档" : "Reset";
      } else {
        wiBar.hidden = true;
      }
    }

    // 开关状态
    var enChk = $("radarEnableChk");
    var onlyChk = $("radarOnlyAvailChk");
    if (enChk) enChk.checked = !!state.cfg.enabled;
    if (onlyChk) {
      onlyChk.checked = !!state.cfg.onlyAvailable;
      onlyChk.disabled = !state.cfg.enabled;
    }
    var enLbl = $("radarEnableLbl");
    var onlyLbl = $("radarOnlyAvailLbl");
    if (enLbl) enLbl.textContent = zh ? "开启能力雷达" : "Enable Radar";
    if (onlyLbl) onlyLbl.textContent = zh ? "只看当前可拿" : "Available Only";

    // 快捷模式/清空按钮
    var actBtn = $("radarQuickBtn");
    if (actBtn) {
      if (state.useSave && state.saveProfile) {
        actBtn.textContent = zh ? "切手动" : "Manual";
        actBtn.title = zh ? "切换为手动勾选模式（保留存档）" : "Switch to manual mode";
      } else if (state.saveProfile) {
        actBtn.textContent = zh ? "用存档" : "Use Save";
        actBtn.title = zh ? "切回已加载的存档驱动模式" : "Use synced save profile";
      } else {
        actBtn.textContent = zh ? "清空" : "Clear";
        actBtn.title = zh ? "清空全部手动勾选的能力" : "Clear manual capabilities";
      }
    }

    // 5 组官方图标网格
    var grid = $("radarGrid");
    if (grid) {
      grid.innerHTML = "";
      GROUPS.forEach(function (grp) {
        var items = CAPS.filter(function (c) { return c.group === grp.id && c.showInPanel !== false; });
        if (!items.length) return;
        var ownedInGrp = items.filter(function (c) { return !!active[c.id]; }).length;
        var sec = document.createElement("div");
        sec.className = "radar-group";
        var head = document.createElement("div");
        head.className = "radar-group-head";
        head.innerHTML = '<span>' + (zh ? grp.zh : grp.en) + '</span><em>' + ownedInGrp + '/' + items.length + '</em>';
        sec.appendChild(head);

        var list = document.createElement("div");
        list.className = "radar-cap-grid";
        items.forEach(function (cap) {
          var owned = !!active[cap.id];
          var isDiff = state.useSave && state.whatIfDiff.hasOwnProperty(cap.id);
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "radar-cap-btn" + (owned ? " owned" : "") + (isDiff ? " whatif-diff" : "");
          btn.title = (zh ? cap.zh : cap.en) + (owned ? (zh ? "（已拥有）" : " (Owned)") : (zh ? "（未拥有）" : " (Missing)"));
          btn.setAttribute("aria-pressed", String(owned));
          btn.innerHTML =
            '<img src="assets/' + cap.icon + '" alt="" loading="lazy" draggable="false">' +
            '<span class="radar-cap-name">' + (zh ? cap.zh : cap.en) + '</span>';
          btn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            toggleCap(cap.id);
          });
          list.appendChild(btn);
        });
        sec.appendChild(list);
        grid.appendChild(sec);
      });
    }

    updateTriggerBadge();
  }

  function toggleCap(capId) {
    if (!CAP_BY_ID[capId]) return;
    if (!state.cfg.enabled) {
      state.cfg.enabled = true;
      saveCfg();
    }
    if (state.useSave && state.saveProfile) {
      var baseHas = !!state.saveProfile.capabilities[capId];
      var curHas = state.whatIfDiff.hasOwnProperty(capId) ? !!state.whatIfDiff[capId] : baseHas;
      var nextHas = !curHas;
      if (nextHas === baseHas) {
        delete state.whatIfDiff[capId];
      } else {
        state.whatIfDiff[capId] = nextHas;
      }
    } else {
      if (state.manualCaps[capId]) delete state.manualCaps[capId];
      else state.manualCaps[capId] = true;
      saveJson(KEY_MANUAL, state.manualCaps);
    }
    persistActiveCaps();
    renderPanel();
    notifyMapRefresh();
  }

  function resetWhatIf() {
    state.whatIfDiff = {};
    persistActiveCaps();
    renderPanel();
    notifyMapRefresh();
  }

  function togglePanel(forceOpen) {
    var panel = $("radarPanel");
    if (!panel) return;
    var next = (typeof forceOpen === "boolean") ? forceOpen : panel.hidden;
    if (next) {
      var api = window.OOT_MAP_API;
      if (api && typeof api.closeSettingsPanel === "function") api.closeSettingsPanel();
      if (window.OOT_NAVI && typeof window.OOT_NAVI.togglePanel === "function") window.OOT_NAVI.togglePanel(false);
    }
    state.panelOpen = next;
    panel.hidden = !next;
    if (next) renderPanel();
    else updateTriggerBadge();
  }

  function renderDetailNotice(containerEl, pin, era, isDone, zh) {
    if (!containerEl) return false;
    containerEl.innerHTML = "";
    if (!state.cfg.enabled || isDone || !pin) return false;
    var res = evaluatePin(pin, era, isDone);
    if (res.state === "available") return false;

    var hasContent = false;
    if (res.state === "locked" && res.missingGroups.length) {
      var missWrap = document.createElement("div");
      missWrap.className = "radar-detail-miss";
      var prefix = document.createElement("span");
      prefix.className = "radar-detail-lbl";
      prefix.textContent = zh ? "缺少：" : "Missing: ";
      missWrap.appendChild(prefix);

      res.missingGroups.forEach(function (grp, gi) {
        if (gi > 0) {
          var sep = document.createElement("span");
          sep.className = "radar-detail-sep";
          sep.textContent = " · ";
          missWrap.appendChild(sep);
        }
        grp.forEach(function (cid, oi) {
          if (oi > 0) {
            var orTxt = document.createElement("span");
            orTxt.className = "radar-detail-or";
            orTxt.textContent = zh ? " 或 " : " or ";
            missWrap.appendChild(orTxt);
          }
          var cap = CAP_BY_ID[cid];
          if (!cap) return;
          var chip = document.createElement("button");
          chip.type = "button";
          chip.className = "radar-miss-chip";
          chip.title = (zh ? "点击前往获取：" : "Jump to obtain: ") + (zh ? cap.zh : cap.en);
          chip.innerHTML =
            '<img src="assets/' + cap.icon + '" alt="">' +
            '<span>' + (zh ? cap.zh : cap.en) + '</span>';
          chip.addEventListener("click", function (ev) {
            ev.stopPropagation();
            if (cap.obtainPinId && window.OOT_MAP_API && window.OOT_MAP_API.jumpToPin) {
              window.OOT_MAP_API.jumpToPin(cap.obtainPinId);
            }
          });
          missWrap.appendChild(chip);
        });
      });
      containerEl.appendChild(missWrap);
      hasContent = true;
    }

    if (res.softReq && res.softReq.length) {
      var softWrap = document.createElement("div");
      softWrap.className = "radar-detail-soft";
      res.softReq.forEach(function (txt) {
        var tag = document.createElement("span");
        tag.className = "radar-soft-tag";
        tag.textContent = txt;
        softWrap.appendChild(tag);
      });
      containerEl.appendChild(softWrap);
      hasContent = true;
    }

    return hasContent;
  }

  function init() {
    loadState();

    var toggle = $("radarPanelToggle");
    var closeBtn = $("radarCloseBtn");
    var panel = $("radarPanel");
    if (toggle) {
      toggle.addEventListener("click", function (ev) {
        ev.stopPropagation();
        togglePanel();
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        togglePanel(false);
      });
    }
    if (panel) {
      panel.addEventListener("click", function (ev) { ev.stopPropagation(); });
    }
    document.addEventListener("click", function () {
      if (state.panelOpen) togglePanel(false);
    });

    var enChk = $("radarEnableChk");
    if (enChk) {
      enChk.addEventListener("change", function () {
        state.cfg.enabled = !!enChk.checked;
        if (!state.cfg.enabled) state.cfg.onlyAvailable = false;
        saveCfg();
        renderPanel();
        notifyMapRefresh();
      });
    }
    var onlyChk = $("radarOnlyAvailChk");
    if (onlyChk) {
      onlyChk.addEventListener("change", function () {
        state.cfg.onlyAvailable = !!onlyChk.checked;
        saveCfg();
        renderPanel();
        notifyMapRefresh();
      });
    }
    var wiReset = $("radarWhatIfResetBtn");
    if (wiReset) {
      wiReset.addEventListener("click", function (ev) {
        ev.stopPropagation();
        resetWhatIf();
      });
    }
    var quickBtn = $("radarQuickBtn");
    if (quickBtn) {
      quickBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (state.useSave && state.saveProfile) {
          state.useSave = false;
          state.whatIfDiff = {};
        } else if (state.saveProfile) {
          state.useSave = true;
          state.whatIfDiff = {};
        } else {
          state.manualCaps = {};
          saveJson(KEY_MANUAL, state.manualCaps);
        }
        persistActiveCaps();
        renderPanel();
        notifyMapRefresh();
      });
    }

    // 接收 P1 存档同步事件
    window.addEventListener("oot:saveParsed", function (ev) {
      var detail = ev && ev.detail;
      if (!detail || !detail.capabilities) return;
      state.saveProfile = {
        mode: "save",
        capabilities: detail.capabilities,
        stats: detail.stats || {},
        updatedAt: Date.now()
      };
      state.useSave = true;
      state.whatIfDiff = {};
      if (!state.cfg.enabled) {
        state.cfg.enabled = true;
        saveCfg();
      } else {
        persistActiveCaps();
      }
      renderPanel();
      notifyMapRefresh();
    });

    window.addEventListener("oot:stateChanged", function () {
      if (state.panelOpen) renderPanel();
      else updateTriggerBadge();
    });

    // 跨标签页能力状态同步
    window.addEventListener("storage", function (ev) {
      if (ev.key === KEY_CFG || ev.key === KEY_MANUAL || ev.key === KEY_SAVE_PROFILE) {
        loadState();
        renderPanel();
        notifyMapRefresh();
      }
    });

    updateTriggerBadge();
  }

  window.OOT_RADAR = {
    isEnabled: function () { return !!state.cfg.enabled; },
    isOnlyAvailable: function () { return !!state.cfg.enabled && !!state.cfg.onlyAvailable; },
    getMode: getMode,
    getActiveCaps: getActiveCaps,
    evaluatePin: evaluatePin,
    shouldHidePin: shouldHidePin,
    togglePanel: togglePanel,
    renderDetailNotice: renderDetailNotice,
    refreshUI: renderPanel
  };

  window.addEventListener("DOMContentLoaded", function () {
    setTimeout(init, 0);
  });
})(window, document);
