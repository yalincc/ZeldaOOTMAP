/* ==========================================================================
 * 存档只读同步（直选 progress.sav 自动监听 / 拖入页面 / OOTSave & OOTNavi /save 自动同步）
 * ========================================================================== */
(function () {
  "use strict";

  var HASH_ACTOR_SET = 0xa3db7114;
  var MAGIC_SAVE = 0x01020304;
  var POLL_HELPER_MS = 5000;
  var POLL_FILE_MS = 3000;
  var CFG_STORAGE_KEY = "oot_map_save_sync_cfg_v1";
  var IDB_NAME = "oot_save_watch_db";
  var IDB_STORE = "handles";
  var IDB_KEY = "progress_sav";

  var cfg = loadConfig();
  var lastAutoMtime = "";
  var lastFileMtime = 0;
  var watchedHandle = null;
  var watchState = "none"; // "none" | "watching" | "paused" | "prompt" | "unsupported"
  var filePollBusy = false;
  var toastTimer = 0;

  function $(id) { return document.getElementById(id); }

  function isZh() {
    var btn = $("langBtn");
    if (btn && btn.dataset && btn.dataset.lang) return btn.dataset.lang !== "en";
    var setHead = document.querySelector("#settingsPanel .settings-head span");
    return !setHead || setHead.textContent !== "Map Settings";
  }

  function loadConfig() {
    var def = { autoWatchFile: true, autoPollHelper: true };
    try {
      var raw = localStorage.getItem(CFG_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (typeof parsed.autoWatchFile === "boolean") def.autoWatchFile = parsed.autoWatchFile;
          if (typeof parsed.autoPollHelper === "boolean") def.autoPollHelper = parsed.autoPollHelper;
        }
      }
    } catch (e) {}
    return def;
  }

  function saveConfig() {
    try {
      localStorage.setItem(CFG_STORAGE_KEY, JSON.stringify(cfg));
    } catch (e) {}
  }

  function supportsFileHandleWatch() {
    return typeof window.showOpenFilePicker === "function" && location.protocol !== "file:";
  }

  function showToast(msg, isErr) {
    var el = $("saveToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("err", !!isErr);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 4500);
  }

  function hex8(n) {
    return (n >>> 0).toString(16).padStart(8, "0");
  }

  function hex64(lo, hi) {
    return (hi >>> 0).toString(16).padStart(8, "0") + (lo >>> 0).toString(16).padStart(8, "0");
  }

  function parseProgressSavDetail(buf) {
    if (!buf || buf.byteLength < 0x30) {
      throw new Error("文件过小，不是有效的 progress.sav");
    }
    var dv = new DataView(buf);
    var magic = dv.getUint32(0, true);
    if (magic !== MAGIC_SAVE) {
      throw new Error("魔数不匹配，请确认选择的是 Switch 2 / Longshot 版 progress.sav");
    }
    var endTable = dv.getUint32(8, true);
    if (endTable < 0x28 || endTable > buf.byteLength) {
      throw new Error("存档表结构异常");
    }

    var flags = window.OOT_SAVE_FLAGS || { actor64: {}, gd32: {}, quests: {}, capabilities: {}, stats: {} };
    var actorMap = flags.actor64 || {};
    var gdMap = flags.gd32 || {};
    var questMap = flags.quests || {};
    var capMap = flags.capabilities || {};
    var statMap = flags.stats || {};
    var matchedPins = {};
    var gdValues = {};
    var actorSet = {};
    var actorArrPtr = 0;

    for (var off = 0x28; off + 8 <= endTable; off += 8) {
      var h = dv.getUint32(off, true);
      var v = dv.getUint32(off + 4, true);
      var hk = hex8(h);
      gdValues[hk] = v;
      if (h === HASH_ACTOR_SET) {
        actorArrPtr = v;
      }
      if (v !== 0) {
        var pids = gdMap[hk];
        if (pids) {
          for (var i = 0; i < pids.length; i++) matchedPins[pids[i]] = true;
        }
      }
    }

    if (actorArrPtr >= endTable && actorArrPtr + 8 <= buf.byteLength) {
      var arrEnd = buf.byteLength - 8;
      for (var p = actorArrPtr; p + 8 <= arrEnd; p += 8) {
        var lo = dv.getUint32(p, true);
        var hi = dv.getUint32(p + 4, true);
        var ak = hex64(lo, hi);
        actorSet[ak] = true;
        var pids64 = actorMap[ak];
        if (pids64) {
          for (var j = 0; j < pids64.length; j++) matchedPins[pids64[j]] = true;
        }
      }
    }

    var matchedQuests = [];
    var qKeys = Object.keys(questMap);
    for (var qi = 0; qi < qKeys.length; qi++) {
      var qk = qKeys[qi];
      var qspec = questMap[qk];
      if (!qspec) continue;
      var qMode = qspec.mode === "all" ? "all" : "any";
      var gList = qspec.gd32 || [];
      var aList = qspec.actor64 || [];
      var totalConds = gList.length + aList.length;
      if (!totalConds) continue;
      var hitCount = 0;
      for (var gi = 0; gi < gList.length; gi++) {
        if ((gdValues[gList[gi]] || 0) !== 0) hitCount++;
      }
      for (var ai = 0; ai < aList.length; ai++) {
        if (actorSet[aList[ai]]) hitCount++;
      }
      if (qMode === "all" ? hitCount === totalConds : hitCount > 0) {
        matchedQuests.push(qk);
      }
    }

    var capabilities = {};
    var cKeys = Object.keys(capMap);
    for (var ci = 0; ci < cKeys.length; ci++) {
      var ck = cKeys[ci];
      var cspec = capMap[ck];
      var cg = (cspec && cspec.gd32) || [];
      for (var cgi = 0; cgi < cg.length; cgi++) {
        if ((gdValues[cg[cgi]] || 0) !== 0) {
          capabilities[ck] = true;
          break;
        }
      }
    }

    var rawLife = statMap.life ? (gdValues[statMap.life] || 0) : 0;
    var rawMaxLife = statMap.maxLife ? (gdValues[statMap.maxLife] || 0) : 0;
    var rupees = statMap.rupees ? (gdValues[statMap.rupees] || 0) : 0;
    var mp = statMap.mp ? (gdValues[statMap.mp] || 0) : 0;
    var mpMax = statMap.mpMax ? (gdValues[statMap.mpMax] || 0) : 0;
    var walletCap = capabilities.wallet_giant ? 1000 : (capabilities.wallet_adult ? 500 : 200);
    var stats = {
      life: rawLife > 0 ? rawLife / 4 : 0,
      maxLife: rawMaxLife > 0 ? rawMaxLife / 4 : 0,
      rupees: rupees,
      walletCap: walletCap,
      mp: mp,
      mpMax: mpMax
    };

    return {
      pins: Object.keys(matchedPins),
      quests: matchedQuests,
      capabilities: capabilities,
      stats: stats,
      remake: extractRemakeProgress(gdValues, flags)
    };
  }

  function extractRemakeProgress(gdValues, flags) {
    var rm = (flags && flags.remake) || {};
    var out = {
      bossRush: {},
      rematches: {},
      dreamWorld: {},
      fishing: {},
      scrubSeed: {},
      fairyNotes: {},
      scarecrows: {}
    };
    var sections = ["bossRush", "rematches", "dreamWorld", "fishing", "scrubSeed", "fairyNotes", "scarecrows"];
    for (var si = 0; si < sections.length; si++) {
      var sec = sections[si];
      var tbl = rm[sec] || {};
      var keys = Object.keys(tbl);
      for (var ki = 0; ki < keys.length; ki++) {
        var k = keys[ki];
        var val = tbl[k];
        if (Array.isArray(val)) {
          var hit = false;
          for (var ai = 0; ai < val.length; ai++) {
            if ((gdValues[val[ai]] || 0) !== 0) { hit = true; break; }
          }
          if (hit) out[sec][k] = true;
        } else if (val && (gdValues[val] || 0) !== 0) {
          out[sec][k] = true;
        }
      }
    }
    return out;
  }

  function parseProgressSav(buf) {
    return parseProgressSavDetail(buf).pins;
  }

  function buildSummary(ids, detail) {
    var pins = window.OOT_PINS_DATA || [];
    var byId = {};
    for (var i = 0; i < pins.length; i++) byId[pins[i].id] = pins[i];
    var counts = { heart: 0, skull: 0, heartc: 0, chest: 0, soil: 0, owl: 0 };
    for (var j = 0; j < ids.length; j++) {
      var p = byId[ids[j]];
      if (!p) continue;
      if (counts.hasOwnProperty(p.cat)) counts[p.cat]++;
    }
    var parts = [
      "心碎 " + counts.heart + "/36",
      "蜘蛛 " + counts.skull + "/100",
      "容器 " + counts.heartc + "/8"
    ];
    if (counts.chest > 0) parts.push("宝箱 " + counts.chest);
    if (counts.soil > 0) parts.push("软土 " + counts.soil + "/10");
    if (counts.owl > 0) parts.push("猫头鹰 " + counts.owl + "/3");
    if (detail && detail.stats && detail.stats.maxLife > 0) {
      parts.push("生命 " + detail.stats.life + "/" + detail.stats.maxLife);
      parts.push("卢比 " + detail.stats.rupees + "/" + detail.stats.walletCap);
    }
    return parts.join(" · ");
  }

  function persistSaveProfile(detail) {
    try {
      localStorage.setItem("oot_map_save_profile_v1", JSON.stringify({
        mode: "save",
        capabilities: detail.capabilities || {},
        stats: detail.stats || {},
        updatedAt: Date.now()
      }));
      if (detail.remake) {
        localStorage.setItem("oot_map_remake_save_v1", JSON.stringify({
          remake: detail.remake,
          updatedAt: Date.now()
        }));
      }
    } catch (e) {}
    try {
      window.dispatchEvent(new CustomEvent("oot:saveParsed", { detail: detail }));
    } catch (e) {}
  }

  function flashSyncBtn(label) {
    var btn = $("saveSyncBtn");
    if (!btn) return;
    if (!btn.dataset.origTxt) btn.dataset.origTxt = btn.textContent;
    btn.textContent = label;
    clearTimeout(btn.__flashTimer);
    btn.__flashTimer = setTimeout(function () {
      updateWatchUI();
    }, 2200);
  }

  function applySyncedDetail(detail, sourceLabel, silentIfEmpty) {
    var api = window.OOT_MAP_API;
    if (!api || typeof api.mergeDonePins !== "function") return;
    var ids = detail.pins || [];
    var res = api.mergeDonePins(ids);
    var qRes = { added: 0, total: 0 };
    if (window.OOT_QUESTS_API && typeof window.OOT_QUESTS_API.mergeDoneQuests === "function" && detail.quests && detail.quests.length) {
      qRes = window.OOT_QUESTS_API.mergeDoneQuests(detail.quests);
    }
    persistSaveProfile(detail);
    if (silentIfEmpty && res.added === 0 && qRes.added === 0) return;
    flashSyncBtn(isZh() ? "存档已同步 ✓" : "Save Synced ✓");
    var questMsg = detail.quests && detail.quests.length
      ? " / 任务 +" + qRes.added + "（共 " + detail.quests.length + "）"
      : "";
    showToast(
      sourceLabel + "：点位 +" + res.added + questMsg + "（命中 " + ids.length + " 项 · " + buildSummary(ids, detail) + "）"
    );
  }

  function applySyncedIds(ids, sourceLabel, silentIfEmpty) {
    applySyncedDetail({ pins: ids || [], quests: [], capabilities: {}, stats: {} }, sourceLabel, silentIfEmpty);
  }

  function handleFile(file, sourceLabel, silentIfEmpty) {
    if (!file) return;
    if (file.name && file.name.toLowerCase().indexOf(".sav") === -1) {
      showToast("请选择 progress.sav 文件", true);
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var detail = parseProgressSavDetail(reader.result);
        applySyncedDetail(detail, sourceLabel || "已同步存档", !!silentIfEmpty);
      } catch (err) {
        if (!silentIfEmpty) {
          showToast(err && err.message ? err.message : "存档解析失败", true);
        }
      }
    };
    reader.onerror = function () {
      if (!silentIfEmpty) showToast("读取文件失败", true);
    };
    reader.readAsArrayBuffer(file);
  }

  // ---- IndexedDB 持久化 FileSystemFileHandle ----
  function openHandleDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error("no idb"));
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbSaveHandle(handle) {
    return openHandleDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(handle, IDB_KEY);
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onerror = function () { db.close(); reject(tx.error); };
      });
    }).catch(function () {});
  }

  function idbLoadHandle() {
    return openHandleDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, "readonly");
        var req = tx.objectStore(IDB_STORE).get(IDB_KEY);
        req.onsuccess = function () { db.close(); resolve(req.result || null); };
        req.onerror = function () { db.close(); reject(req.error); };
      });
    }).catch(function () { return null; });
  }

  function idbClearHandle() {
    return openHandleDB().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onerror = function () { db.close(); resolve(); };
      });
    }).catch(function () {});
  }

  function updateWatchUI() {
    var zh = isZh();
    var btn = $("saveSyncBtn");
    if (btn) {
      var activeWatch = watchedHandle && watchState === "watching" && cfg.autoWatchFile;
      btn.classList.toggle("watching", !!activeWatch);
      btn.textContent = activeWatch
        ? (zh ? "加载存档 · 监听中" : "Load Save · Watching")
        : (zh ? "加载存档" : "Load Save");
    }

    var statusEl = $("saveWatchStatus");
    var resumeBtn = $("saveWatchResumeBtn");
    var clearBtn = $("saveWatchClearBtn");
    if (!statusEl) return;

    var fname = watchedHandle && watchedHandle.name ? watchedHandle.name : "progress.sav";
    if (!supportsFileHandleWatch()) {
      statusEl.textContent = zh ? "当前环境不支持文件自动监听（可用手动/助手）" : "File auto-watch unsupported here";
      statusEl.className = "save-watch-status";
      if (resumeBtn) resumeBtn.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      return;
    }

    if (!watchedHandle) {
      statusEl.textContent = zh ? "未绑定本地存档（点「加载存档」选择）" : "No local save bound";
      statusEl.className = "save-watch-status";
      if (resumeBtn) resumeBtn.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
    } else if (watchState === "prompt") {
      statusEl.textContent = (zh ? "待恢复监听：" : "Resume watch: ") + fname;
      statusEl.className = "save-watch-status warn";
      if (resumeBtn) {
        resumeBtn.textContent = zh ? "恢复" : "Resume";
        resumeBtn.hidden = false;
      }
      if (clearBtn) {
        clearBtn.textContent = zh ? "解除" : "Unbind";
        clearBtn.hidden = false;
      }
    } else if (!cfg.autoWatchFile) {
      statusEl.textContent = (zh ? "已绑定（监听已关闭）：" : "Bound (paused): ") + fname;
      statusEl.className = "save-watch-status";
      if (resumeBtn) resumeBtn.hidden = true;
      if (clearBtn) {
        clearBtn.textContent = zh ? "解除" : "Unbind";
        clearBtn.hidden = false;
      }
    } else {
      statusEl.textContent = (zh ? "自动监听中：" : "Watching: ") + fname;
      statusEl.className = "save-watch-status ok";
      if (resumeBtn) resumeBtn.hidden = true;
      if (clearBtn) {
        clearBtn.textContent = zh ? "解除" : "Unbind";
        clearBtn.hidden = false;
      }
    }
  }

  function pollWatchedFile(force) {
    if (!watchedHandle || filePollBusy) return;
    if (!force && (!cfg.autoWatchFile || watchState !== "watching")) return;
    filePollBusy = true;
    watchedHandle.getFile().then(function (file) {
      filePollBusy = false;
      if (!file) return;
      var mt = file.lastModified || 0;
      if (!force && mt && mt === lastFileMtime) return;
      lastFileMtime = mt;
      handleFile(file, force ? "已同步存档" : "本地存档自动同步", !force);
    }).catch(function (err) {
      filePollBusy = false;
      if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
        watchState = "prompt";
        updateWatchUI();
      }
    });
  }

  function pickSaveWithPicker(fallbackInput) {
    if (!supportsFileHandleWatch()) {
      if (fallbackInput) fallbackInput.click();
      return;
    }
    window.showOpenFilePicker({
      multiple: false,
      excludeAcceptAllOption: false,
      types: [{
        description: "Switch 2 / Longshot 存档 (progress.sav)",
        accept: { "application/octet-stream": [".sav"] }
      }]
    }).then(function (handles) {
      var h = handles && handles[0];
      if (!h) return;
      watchedHandle = h;
      lastFileMtime = 0;
      watchState = cfg.autoWatchFile ? "watching" : "paused";
      idbSaveHandle(h);
      updateWatchUI();
      pollWatchedFile(true);
    }).catch(function (err) {
      if (err && err.name === "AbortError") return;
      if (fallbackInput) fallbackInput.click();
    });
  }

  function restoreSavedHandle() {
    if (!supportsFileHandleWatch()) {
      watchState = "unsupported";
      updateWatchUI();
      return;
    }
    idbLoadHandle().then(function (h) {
      if (!h) {
        updateWatchUI();
        return;
      }
      watchedHandle = h;
      if (typeof h.queryPermission !== "function") {
        watchState = "prompt";
        updateWatchUI();
        return;
      }
      return h.queryPermission({ mode: "read" }).then(function (perm) {
        if (perm === "granted") {
          watchState = cfg.autoWatchFile ? "watching" : "paused";
          updateWatchUI();
          if (cfg.autoWatchFile) pollWatchedFile(false);
        } else {
          watchState = "prompt";
          updateWatchUI();
        }
      });
    }).catch(function () {
      updateWatchUI();
    });
  }

  function resumeHandlePermission() {
    if (!watchedHandle || typeof watchedHandle.requestPermission !== "function") return;
    watchedHandle.requestPermission({ mode: "read" }).then(function (perm) {
      if (perm === "granted") {
        cfg.autoWatchFile = true;
        saveConfig();
        var watchChk = $("saveAutoWatchChk");
        if (watchChk) watchChk.checked = true;
        watchState = "watching";
        lastFileMtime = 0;
        updateWatchUI();
        pollWatchedFile(true);
      } else {
        showToast("未授予读取权限，无法自动监听该存档", true);
      }
    }).catch(function () {
      showToast("恢复监听失败，请重新点击「加载存档」选择文件", true);
    });
  }

  function unbindWatchedHandle() {
    watchedHandle = null;
    lastFileMtime = 0;
    watchState = supportsFileHandleWatch() ? "none" : "unsupported";
    idbClearHandle();
    updateWatchUI();
    showToast(isZh() ? "已解除本地存档监听" : "Local save watch unbound", false);
  }

  // ---- 本地 / 局域网助手 /save 轮询（兼容 OOTSave / OOTNavi） ----
  function saveEndpoint() {
    if (location.protocol.indexOf("http") === 0 && location.pathname.indexOf("/oot") === 0) {
      return "/save";
    }
    return "http://127.0.0.1:8766/save";
  }

  function pollAutoSave(force) {
    if (!force && !cfg.autoPollHelper) return;
    fetch(saveEndpoint(), { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) return null;
        return r.json();
      })
      .then(function (d) {
        if (!d || !d.ok || !d.mtime) return;
        if (!force && d.mtime === lastAutoMtime) return;
        lastAutoMtime = d.mtime;
        var flags = window.OOT_SAVE_FLAGS || { actor64: {}, gd32: {}, quests: {}, capabilities: {}, stats: {} };
        var gdArr = d.gd32 || [];
        var a64Arr = d.actor64 || [];
        var gdValues = d.gdValues || {};
        var gdSet = {};
        var actorSet = {};
        var matchedPins = {};

        for (var i = 0; i < gdArr.length; i++) {
          var hk = gdArr[i];
          gdSet[hk] = true;
          var pids = flags.gd32 && flags.gd32[hk];
          if (pids) {
            for (var a = 0; a < pids.length; a++) matchedPins[pids[a]] = true;
          }
        }
        for (var j = 0; j < a64Arr.length; j++) {
          var ak = a64Arr[j];
          actorSet[ak] = true;
          var pids64 = flags.actor64 && flags.actor64[ak];
          if (pids64) {
            for (var b = 0; b < pids64.length; b++) matchedPins[pids64[b]] = true;
          }
        }

        // 任务完成态
        var matchedQuests = [];
        var questMap = flags.quests || {};
        var qKeys = Object.keys(questMap);
        for (var qi = 0; qi < qKeys.length; qi++) {
          var qk = qKeys[qi];
          var qspec = questMap[qk];
          if (!qspec) continue;
          var qMode = qspec.mode === "all" ? "all" : "any";
          var gList = qspec.gd32 || [];
          var aList = qspec.actor64 || [];
          var totalConds = gList.length + aList.length;
          if (!totalConds) continue;
          var hitCount = 0;
          for (var gi = 0; gi < gList.length; gi++) {
            if (gdSet[gList[gi]]) hitCount++;
          }
          for (var ai = 0; ai < aList.length; ai++) {
            if (actorSet[aList[ai]]) hitCount++;
          }
          if (qMode === "all" ? hitCount === totalConds : hitCount > 0) {
            matchedQuests.push(qk);
          }
        }

        // 能力档案
        var capabilities = {};
        var capMap = flags.capabilities || {};
        var cKeys = Object.keys(capMap);
        for (var ci = 0; ci < cKeys.length; ci++) {
          var ck = cKeys[ci];
          var cspec = capMap[ck];
          var cg = (cspec && cspec.gd32) || [];
          for (var cgi = 0; cgi < cg.length; cgi++) {
            if (gdSet[cg[cgi]]) {
              capabilities[ck] = true;
              break;
            }
          }
        }

        // 玩家仪表盘摘要（兼容旧版无 gdValues）
        var statMap = flags.stats || {};
        var rawLife = (statMap.life && gdValues.hasOwnProperty(statMap.life)) ? (gdValues[statMap.life] || 0) : 0;
        var rawMaxLife = (statMap.maxLife && gdValues.hasOwnProperty(statMap.maxLife)) ? (gdValues[statMap.maxLife] || 0) : 0;
        var rupees = (statMap.rupees && gdValues.hasOwnProperty(statMap.rupees)) ? (gdValues[statMap.rupees] || 0) : 0;
        var mp = (statMap.mp && gdValues.hasOwnProperty(statMap.mp)) ? (gdValues[statMap.mp] || 0) : 0;
        var mpMax = (statMap.mpMax && gdValues.hasOwnProperty(statMap.mpMax)) ? (gdValues[statMap.mpMax] || 0) : 0;
        var walletCap = capabilities.wallet_giant ? 1000 : (capabilities.wallet_adult ? 500 : 200);
        var stats = {
          life: rawLife > 0 ? rawLife / 4 : 0,
          maxLife: rawMaxLife > 0 ? rawMaxLife / 4 : 0,
          rupees: rupees,
          walletCap: walletCap,
          mp: mp,
          mpMax: mpMax
        };

        var prevRaw = null;
        try { prevRaw = localStorage.getItem("oot_map_save_profile_v1"); } catch (e) {}
        var prevCapCount = -1;
        if (prevRaw) {
          try {
            var prevObj = JSON.parse(prevRaw);
            if (prevObj && prevObj.capabilities) {
              prevCapCount = Object.keys(prevObj.capabilities).length;
            }
          } catch (e) {}
        }
        var curCapCount = Object.keys(capabilities).length;
        var needNotify = !!force || prevCapCount !== curCapCount;

        applySyncedDetail(
          {
            pins: Object.keys(matchedPins),
            quests: matchedQuests,
            capabilities: capabilities,
            stats: stats,
            remake: extractRemakeProgress(gdValues, flags)
          },
          "助手自动同步存档",
          !needNotify
        );
      })
      .catch(function () {});
  }

  function openHelpModal() {
    var modal = $("saveHelpModal");
    if (modal) modal.hidden = false;
  }

  function closeHelpModal() {
    var modal = $("saveHelpModal");
    if (modal) modal.hidden = true;
  }

  function bindUI() {
    var btn = $("saveSyncBtn");
    var helpBtn = $("saveHelpBtn");
    var inp = $("saveFileInput");
    var modal = $("saveHelpModal");
    var closeBtn = $("saveHelpClose");
    var doneBtn = $("saveHelpDoneBtn");
    var watchChk = $("saveAutoWatchChk");
    var helperChk = $("saveAutoHelperChk");
    var resumeBtn = $("saveWatchResumeBtn");
    var clearBtn = $("saveWatchClearBtn");

    // 点击「加载存档」：桌面现代浏览器优先 File System Access API 拿句柄并自动监听，其他回退文件选择器
    if (btn) {
      btn.addEventListener("click", function () {
        pickSaveWithPicker(inp);
      });
    }
    if (helpBtn) {
      helpBtn.addEventListener("click", openHelpModal);
    }

    if (inp) {
      inp.addEventListener("change", function () {
        var f = inp.files && inp.files[0];
        if (f) handleFile(f, "已同步存档", false);
        inp.value = "";
      });
    }

    if (watchChk) {
      watchChk.checked = cfg.autoWatchFile;
      watchChk.addEventListener("change", function () {
        cfg.autoWatchFile = watchChk.checked;
        saveConfig();
        if (watchedHandle) {
          if (cfg.autoWatchFile && watchState === "paused") {
            watchState = "watching";
            pollWatchedFile(false);
          } else if (!cfg.autoWatchFile && watchState === "watching") {
            watchState = "paused";
          }
        }
        updateWatchUI();
      });
    }

    if (helperChk) {
      helperChk.checked = cfg.autoPollHelper;
      helperChk.addEventListener("change", function () {
        cfg.autoPollHelper = helperChk.checked;
        saveConfig();
        if (cfg.autoPollHelper) pollAutoSave(false);
      });
    }

    if (resumeBtn) resumeBtn.addEventListener("click", resumeHandlePermission);
    if (clearBtn) clearBtn.addEventListener("click", unbindWatchedHandle);

    // 拖拽 progress.sav 到页面任意处直接导入
    var overlay = $("saveDropOverlay");
    var dragDepth = 0;
    document.addEventListener("dragenter", function (e) {
      if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") === -1) return;
      dragDepth++;
      if (overlay) overlay.hidden = false;
    });
    document.addEventListener("dragleave", function () {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 && overlay) overlay.hidden = true;
    });
    document.addEventListener("dragover", function (e) {
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1) {
        e.preventDefault();
      }
    });
    document.addEventListener("drop", function (e) {
      dragDepth = 0;
      if (overlay) overlay.hidden = true;
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        e.preventDefault();
        handleFile(files[0], "已同步存档", false);
      }
    });

    if (closeBtn) closeBtn.addEventListener("click", closeHelpModal);
    if (doneBtn) doneBtn.addEventListener("click", closeHelpModal);
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target === modal) closeHelpModal();
      });
    }

    window.OOT_SAVE_SYNC = {
      resetAutoMtime: function () {
        lastAutoMtime = "";
        lastFileMtime = 0;
      },
      closeHelp: closeHelpModal,
      refreshUI: updateWatchUI,
      getConfig: function () { return { autoWatchFile: cfg.autoWatchFile, autoPollHelper: cfg.autoPollHelper }; }
    };

    restoreSavedHandle();
    pollAutoSave(false);
    setInterval(function () { pollAutoSave(false); }, POLL_HELPER_MS);
    setInterval(function () { pollWatchedFile(false); }, POLL_FILE_MS);
  }

  window.addEventListener("DOMContentLoaded", bindUI);
})();
