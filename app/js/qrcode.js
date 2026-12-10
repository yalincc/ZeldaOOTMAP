/* 轻量级离线 QR Code 生成器（Byte 模式 / ECC-L / Version 1-6，零外部依赖） */
(function (window) {
  "use strict";

  // Version 1..6 ECC-L: [totalCodewords, dataCodewords, ecPerBlock, numBlocks]
  var VER_INFO = [
    null,
    [26, 19, 7, 1],
    [44, 34, 10, 1],
    [70, 55, 15, 1],
    [100, 80, 20, 1],
    [134, 108, 26, 1],
    [172, 136, 18, 2]
  ];
  var ALIGN_POS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34]
  ];

  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 256) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(deg) {
    var g = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(g.length + 1).fill(0);
      var r = EXP[i];
      for (var j = 0; j < g.length; j++) {
        next[j] ^= g[j];
        next[j + 1] ^= gfMul(g[j], r);
      }
      g = next;
    }
    return g;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGenerator(ecLen);
    var res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (var i = 0; i < data.length; i++) {
      var coef = res[i];
      if (coef !== 0) {
        for (var j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  function makeCodewords(bytes, ver) {
    var info = VER_INFO[ver];
    var dataCap = info[1];
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    }
    pushBits(4, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    var maxBits = dataCap * 8;
    for (var t = 0; t < 4 && bits.length < maxBits; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var pad = [0xec, 0x11];
    var pi = 0;
    while (bits.length < maxBits) {
      pushBits(pad[pi % 2], 8);
      pi++;
    }
    var data = new Uint8Array(dataCap);
    for (var k = 0; k < dataCap; k++) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[k * 8 + j];
      data[k] = b;
    }

    var ecPerBlock = info[2];
    var blocks = info[3];
    var blkSize = Math.floor(dataCap / blocks);
    var dataBlocks = [];
    var ecBlocks = [];
    for (var bi = 0; bi < blocks; bi++) {
      var slice = data.slice(bi * blkSize, (bi + 1) * blkSize);
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, ecPerBlock));
    }
    var finalBytes = [];
    for (var d = 0; d < blkSize; d++) {
      for (var b1 = 0; b1 < blocks; b1++) finalBytes.push(dataBlocks[b1][d]);
    }
    for (var e = 0; e < ecPerBlock; e++) {
      for (var b2 = 0; b2 < blocks; b2++) finalBytes.push(ecBlocks[b2][e]);
    }
    return finalBytes;
  }

  function buildMatrix(ver, codewords) {
    var size = ver * 4 + 17;
    var mod = [];
    var isFunc = [];
    for (var r = 0; r < size; r++) {
      mod.push(new Int8Array(size));
      isFunc.push(new Uint8Array(size));
    }

    function setFunc(r, c, v) {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      mod[r][c] = v ? 1 : 0;
      isFunc[r][c] = 1;
    }

    function drawFinder(top, left) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var rr = top + dr, cc = left + dc;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          var on = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
              (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFunc(rr, cc, on);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment patterns
    var ap = ALIGN_POS[ver];
    for (var i = 0; i < ap.length; i++) {
      for (var j = 0; j < ap.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) continue;
        var cr = ap[i], cc = ap[j];
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) {
            setFunc(cr + dr, cc + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
          }
        }
      }
    }

    // Timing patterns
    for (var k = 8; k < size - 8; k++) {
      setFunc(6, k, k % 2 === 0);
      setFunc(k, 6, k % 2 === 0);
    }

    // Dark module & reserve format info
    setFunc(size - 8, 8, 1);
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        setFunc(8, f, 0);
        setFunc(f, 8, 0);
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      setFunc(8, size - 1 - f2, 0);
      if (f2 < 7) setFunc(size - 1 - f2, 8, 0);
    }

    // Data placement
    var bitIdx = 0;
    var totalBits = codewords.length * 8;
    var dir = -1;
    for (var col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < size; step++) {
        var row = dir < 0 ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = col - dx;
          if (!isFunc[row][c]) {
            var bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            mod[row][c] = bit;
          }
        }
      }
      dir = -dir;
    }

    function applyFormat(m, mask) {
      // ECC L = 01
      var data = (1 << 3) | mask;
      var rem = data;
      for (var i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
      var bits = ((data << 10) | rem) ^ 0x5412;
      for (var k = 0; k < 6; k++) m[8][k] = (bits >> k) & 1;
      m[8][7] = (bits >> 6) & 1;
      m[8][8] = (bits >> 7) & 1;
      m[7][8] = (bits >> 8) & 1;
      for (var k2 = 9; k2 < 15; k2++) m[14 - k2][8] = (bits >> k2) & 1;
      for (var k3 = 0; k3 < 8; k3++) m[8][size - 1 - k3] = (bits >> k3) & 1;
      for (var k4 = 8; k4 < 15; k4++) m[size - 15 + k4][8] = (bits >> k4) & 1;
    }

    function maskCond(mask, r, c) {
      switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
        case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
        case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
      }
      return false;
    }

    function penalty(m) {
      var score = 0;
      for (var r = 0; r < size; r++) {
        var run = 1;
        for (var c = 1; c < size; c++) {
          if (m[r][c] === m[r][c - 1]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (var c2 = 0; c2 < size; c2++) {
        var run2 = 1;
        for (var r2 = 1; r2 < size; r2++) {
          if (m[r2][c2] === m[r2 - 1][c2]) {
            run2++;
            if (run2 === 5) score += 3;
            else if (run2 > 5) score += 1;
          } else run2 = 1;
        }
      }
      return score;
    }

    var bestMask = 0;
    var bestScore = Infinity;
    var bestMat = null;
    for (var mask = 0; mask < 8; mask++) {
      var copy = mod.map(function (row) { return new Int8Array(row); });
      for (var r = 0; r < size; r++) {
        for (var c = 0; c < size; c++) {
          if (!isFunc[r][c] && maskCond(mask, r, c)) copy[r][c] ^= 1;
        }
      }
      applyFormat(copy, mask);
      var sc = penalty(copy);
      if (sc < bestScore) {
        bestScore = sc;
        bestMask = mask;
        bestMat = copy;
      }
    }
    return bestMat;
  }

  function drawQR(canvas, text) {
    if (!canvas || !text) return false;
    var bytes = utf8Bytes(String(text));
    var ver = 0;
    for (var v = 1; v < VER_INFO.length; v++) {
      if (bytes.length + 2 <= VER_INFO[v][1]) {
        ver = v;
        break;
      }
    }
    if (!ver) return false;
    var codewords = makeCodewords(bytes, ver);
    var mat = buildMatrix(ver, codewords);
    var size = mat.length;
    var quiet = 2;
    var full = size + quiet * 2;
    var pxSize = canvas.width || 132;
    var cell = Math.floor(pxSize / full);
    var offset = Math.floor((pxSize - cell * full) / 2);
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pxSize, pxSize);
    ctx.fillStyle = "#111111";
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (mat[r][c]) {
          ctx.fillRect(offset + (c + quiet) * cell, offset + (r + quiet) * cell, cell, cell);
        }
      }
    }
    return true;
  }

  window.OOT_QR = { draw: drawQR };
})(window);
