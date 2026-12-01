/* ZwIme — pinyin input method module for zhongwen.life
 * Flow: type letters → candidates appear → MUST pick one (1-9 / click)
 *       → it stays pending → Space / Enter / ✓ commits it to output.
 * Modes: free input (no target) or guided practice (opts.target tokens).
 */
(function () {
  "use strict";

  var MAX_CANDS = 9;
  var ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
  var KEYS_HINT = "Space 确认 · 1–9 选字 · ⌫ 删 · Esc 清空";

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- dictionary lookup ---------- */
  function computeCands(buf, dict, remaining) {
    if (!buf) return [];
    var out = [], seen = {};
    function add(zh, exact) {
      if (!zh || seen[zh]) return;
      seen[zh] = 1;
      out.push({ zh: zh, exact: !!exact });
    }
    var W = (dict && dict.w) || {}, C = (dict && dict.c) || {};

    // 1) exact multi-char words
    (W[buf] || []).forEach(function (w) { add(w, true); });
    // 2) exact single chars
    var chars = C[buf] || "";
    for (var i = 0; i < chars.length; i++) add(chars[i], true);

    // 3) target injection (guided mode): guarantee the lesson is completable
    if (remaining && remaining.length) {
      for (var k = remaining.length; k >= 2; k--) {
        var joined = "", chs = "";
        for (var j = 0; j < k; j++) { joined += remaining[j].p; chs += remaining[j].ch; }
        if (joined === buf) add(chs, true);
      }
      if (remaining[0] && remaining[0].p === buf) {
        // ensure target char present near the front
        var pos = -1;
        for (var m = 0; m < out.length; m++) if (out[m].zh === remaining[0].ch) { pos = m; break; }
        if (pos < 0) out.splice(Math.min(2, out.length), 0, { zh: remaining[0].ch, exact: true });
        else if (pos > 3) { out.splice(pos, 1); out.splice(Math.min(2, out.length), 0, { zh: remaining[0].ch, exact: true }); }
      }
    }

    // 4) prefix completions — words first (shorter key first), then chars
    if (out.length < MAX_CANDS) {
      var wk = [], ck = [];
      for (var kw in W) if (kw !== buf && kw.indexOf(buf) === 0) wk.push(kw);
      for (var kc in C) if (kc !== buf && kc.indexOf(buf) === 0) ck.push(kc);
      wk.sort(function (a, b) { return a.length - b.length; });
      ck.sort(function (a, b) { return a.length - b.length; });
      var wi = 0, ci = 0;
      while ((wi < wk.length || ci < ck.length) && out.length < MAX_CANDS) {
        if (wi < wk.length && (ci >= ck.length || wk[wi].length <= ck[ci].length)) {
          (W[wk[wi]] || []).forEach(function (w) { add(w, false); });
          wi++;
        } else {
          var cs = C[ck[ci]] || "";
          for (var n = 0; n < cs.length && out.length < MAX_CANDS; n++) add(cs[n], false);
          ci++;
        }
      }
    }
    return out.slice(0, MAX_CANDS);
  }

  /* ---------- component ---------- */
  function ZwIme(root, opts) {
    opts = opts || {};
    this.dict = opts.dict || (window.ZW_IME_DICT || { w: {}, c: {} });
    this.target = opts.target || null;      // [{ch, syl, p, tone}]
    this.onCommit = opts.onCommit || function () {};
    this.onPick = opts.onPick || null;
    this.onBeforeCommit = opts.onBeforeCommit || null; // (zh, buf) => false aborts commit

    this.buf = "";
    this.sel = -1;
    this.done = 0;                          // target tokens consumed
    this.committed = [];                    // array of strings
    this.errAt = -1;                        // mismatch index for flash, -1 none
    this.flashT = null;

    this._build(root);
    this._bind();
    this.render();
  }

  ZwIme.prototype._build = function (root) {
    root.classList.add("zw-ime");
    root.innerHTML =
      '<div class="zi-out" aria-live="polite"><span class="zi-out-txt"></span><span class="zi-out-py"></span></div>' +
      '<div class="zi-panel">' +
        '<div class="zi-panel-hd"><span class="zi-panel-title">拼音输入 · PINYIN INPUT</span><span class="zi-panel-keys">Space = 1st · 1–9 = pick · Del · Esc</span></div>' +
        '<div class="zi-buf"><span class="zi-ph"></span><span class="zi-buf-txt"></span><span class="zi-buf-cur"></span></div>' +
        '<div class="zi-cands"><div class="zi-cand-list"></div><div class="zi-cand-hint"></div></div>' +
      '</div>' +
      '<div class="zi-guide"></div>' +
      '<div class="zi-kb" aria-label="virtual keyboard"></div>' +
      '<input class="zi-sink" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="pinyin input">';
    this.el = {
      out: root.querySelector(".zi-out-txt"),
      outPy: root.querySelector(".zi-out-py"),
      panel: root.querySelector(".zi-panel"),
      ph: root.querySelector(".zi-ph"),
      buf: root.querySelector(".zi-buf-txt"),
      bufCur: root.querySelector(".zi-buf-cur"),
      cands: root.querySelector(".zi-cand-list"),
      hint: root.querySelector(".zi-cand-hint"),
      guide: root.querySelector(".zi-guide"),
      kb: root.querySelector(".zi-kb"),
      sink: root.querySelector(".zi-sink")
    };
    this._buildKeyboard();
  };

  ZwIme.prototype._buildKeyboard = function () {
    var self = this, kb = this.el.kb;
    function key(label, action, cls) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "zi-key" + (cls ? " " + cls : "");
      b.innerHTML = label;
      b.addEventListener("pointerdown", function (e) { e.preventDefault(); self._press(action); });
      return b;
    }
    var row;
    // number row — candidate picking
    row = document.createElement("div"); row.className = "zi-kb-row zi-kb-num";
    for (var i = 1; i <= 9; i++) {
      var nb = key(String(i), { pick: i - 1 }, "zi-key-num");
      nb.dataset.n = i;
      row.appendChild(nb);
    }
    kb.appendChild(row);
    // letter rows
    ROWS.forEach(function (r) {
      row = document.createElement("div"); row.className = "zi-kb-row";
      for (var j = 0; j < r.length; j++) {
        (function (ch) {
          var lb = key(ch, { letter: ch }, "zi-key-lt");
          lb.dataset.k = ch;
          row.appendChild(lb);
        })(r[j]);
      }
      kb.appendChild(row);
    });
    // bottom row: Esc / Space / ⌫ / ✓
    row = document.createElement("div"); row.className = "zi-kb-row zi-kb-bot";
    row.appendChild(key("Esc", { clear: 1 }, "zi-key-fn"));
    row.appendChild(key("空格 Space", { space: 1 }, "zi-key-space"));
    row.appendChild(key("✓ 确定", { ok: 1 }, "zi-key-ok"));
    row.appendChild(key("⌫", { back: 1 }, "zi-key-fn"));
    kb.appendChild(row);
  };

  ZwIme.prototype._bind = function () {
    var self = this, sink = this.el.sink, root = sink.parentNode;
    root.addEventListener("pointerdown", function () { sink.focus({ preventScroll: true }); });
    sink.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      e.stopPropagation();   // never let raw keys bubble to the host page
      var k = e.key;
      if (k >= "a" && k <= "z") { e.preventDefault(); self._flashLetter(k); self._letter(k); }
      else if (k >= "A" && k <= "Z") { e.preventDefault(); self._flashLetter(k.toLowerCase()); self._letter(k.toLowerCase()); }
      else if (k >= "1" && k <= "9") { e.preventDefault(); self._pick(+k - 1); }
      else if (k === " " || k === "Enter") { e.preventDefault(); self._confirm(); }
      else if (k === "Backspace") { e.preventDefault(); self._back(); }
      else if (k === "Escape") { e.preventDefault(); self._clear(); }
      else if (k === "'") { e.preventDefault(); self._letter("'"); }
    });
    sink.addEventListener("compositionend", function (e) {
      var d = (e.data || "").trim();
      if (/[\u4e00-\u9fff]/.test(d)) self._commitRaw(d);
      sink.value = "";
    });
    sink.addEventListener("input", function () {
      var v = sink.value;
      if (!v) return;
      if (/^[a-zA-Z']+$/.test(v)) { for (var i = 0; i < v.length; i++) self._letter(v[i].toLowerCase()); }
      else if (/[\u4e00-\u9fff]/.test(v)) self._commitRaw(v.replace(/[^\u4e00-\u9fff，。、！？,.!?;:]/g, ""));
      sink.value = "";
    });
  };

  /* ---------- actions ---------- */
  ZwIme.prototype._letter = function (ch) {
    this.buf += ch;
    this.sel = -1;
    this._checkErr();
    this.render();
    this.el.sink.focus({ preventScroll: true });
  };

  ZwIme.prototype._pick = function (i) {
    var c = this._cands();
    if (i < 0 || i >= c.length) { this._nudge("没有第 " + (i + 1) + " 个候选"); return; }
    this.sel = i;
    this._flashKey(i + 1);
    if (this.onPick) this.onPick(c[i]);
    this.render();
    this.el.sink.focus({ preventScroll: true });
  };

  ZwIme.prototype._confirm = function () {
    var c = this._cands();
    if (this.sel >= 0 && this.sel < c.length) {
      this._commit(c[this.sel].zh);
    } else if (this.buf) {
      this._nudge("先选一个字，再按空格确认");
    } else if (this.committed.length) {
      this._nudge("空格用于确认选字 · 想删字按 ⌫");
    }
    this.el.sink.focus({ preventScroll: true });
  };

  ZwIme.prototype._commit = function (zh) {
    if (this.onBeforeCommit && !this.onBeforeCommit(zh, this.buf)) {
      this.sel = -1;
      this._nudge("不是这个字 · 看清楚再选");
      return;
    }
    this.committed.push(zh);
    // advance target: consume zh.length non-punct tokens, skipping punctuation
    if (this.target) {
      var idx = this.done, n = 0;
      while (n < zh.length && idx < this.target.length) {
        if (!this.target[idx].punct) n++;
        idx++;
      }
      this.done = idx;
    }
    this.buf = ""; this.sel = -1; this.errAt = -1;
    this.onCommit(this.getText());
    this.render();
  };

  ZwIme.prototype._commitRaw = function (zh) {
    for (var i = 0; i < zh.length; i++) this.committed.push(zh[i]);
    if (this.target) this.done = Math.min(this.target.length, this.done + zh.length);
    this.buf = ""; this.sel = -1;
    this.onCommit(this.getText());
    this.render();
  };

  ZwIme.prototype._back = function () {
    if (this.buf) { this.buf = this.buf.slice(0, -1); this.sel = -1; this._checkErr(); }
    else if (this.committed.length) {
      var last = this.committed.pop();
      if (last.length > 1) this.committed.push(last.slice(0, -1));
      if (this.target) this.done = Math.max(0, this.done - 1);
    }
    this.render();
    this.el.sink.focus({ preventScroll: true });
  };

  ZwIme.prototype._clear = function () {
    this.buf = ""; this.sel = -1; this.errAt = -1;
    this.render();
    this.el.sink.focus({ preventScroll: true });
  };

  ZwIme.prototype.reset = function () {
    this.buf = ""; this.sel = -1; this.done = 0;
    this.committed = []; this.errAt = -1;
    this.render();
  };

  ZwIme.prototype._press = function (a) {
    if (a.letter !== undefined) {
      var kb = this.el.kb.querySelector('.zi-key-lt[data-k="' + a.letter + '"]');
      if (kb) { kb.classList.add("zi-press"); setTimeout(function () { kb.classList.remove("zi-press"); }, 160); }
      this._letter(a.letter);
    }
    else if (a.pick !== undefined) this._pick(a.pick);
    else if (a.space) this._confirm();
    else if (a.ok) { var c = this._cands(); if (this.sel >= 0 && this.sel < c.length) this._commit(c[this.sel].zh); else if (c.length) { this.sel = 0; this.render(); this._nudge("已选第一个 · 再按 ✓ 或空格确认"); } else this._confirm(); }
    else if (a.back) this._back();
    else if (a.clear) this._clear();
  };

  ZwIme.prototype._nudge = function (msg) {
    var h = this.el.hint;
    h.textContent = msg;
    h.classList.add("zi-nudge");
    var self = this;
    clearTimeout(this._nudgeT);
    this._nudgeT = setTimeout(function () { h.classList.remove("zi-nudge"); self.render(); }, 1400);
  };

  ZwIme.prototype._flashLetter = function (ch) {
    var b = this.el.kb.querySelector('.zi-key-lt[data-k="' + ch + '"]');
    if (!b) return;
    b.classList.add("zi-press");
    setTimeout(function () { b.classList.remove("zi-press"); }, 160);
  };

  ZwIme.prototype._flashKey = function (n) {
    var b = this.el.kb.querySelector('.zi-key-num[data-n="' + n + '"]');
    if (!b) return;
    b.classList.add("zi-press");
    setTimeout(function () { b.classList.remove("zi-press"); }, 160);
  };

  /* ---------- state → view ---------- */
  ZwIme.prototype._cands = function () {
    var remaining = null;
    if (this.target && this.done < this.target.length) {
      remaining = [];
      for (var i = this.done; i < this.target.length; i++) {
        if (!this.target[i].punct) remaining.push(this.target[i]);
      }
    }
    return computeCands(this.buf, this.dict, remaining);
  };

  ZwIme.prototype._expected = function () {
    // concatenated toneless pinyin still to be typed (target mode)
    if (!this.target) return "";
    var s = "";
    for (var i = this.done; i < this.target.length; i++) if (!this.target[i].punct) s += this.target[i].p;
    return s;
  };

  ZwIme.prototype._checkErr = function () {
    var exp = this._expected();
    this.errAt = -1;
    if (!exp || !this.buf) return;
    var n = Math.min(this.buf.length, exp.length);
    for (var i = 0; i < n; i++) {
      if (this.buf[i] !== exp[i]) { this.errAt = i; break; }
    }
    if (this.errAt < 0 && this.buf.length > exp.length) this.errAt = exp.length;
  };

  ZwIme.prototype.getText = function () {
    return this.committed.join("");
  };

  ZwIme.prototype.isComplete = function () {
    if (!this.target) return false;
    for (var i = this.done; i < this.target.length; i++) {
      if (!this.target[i].punct) return false;
    }
    return true;
  };

  ZwIme.prototype.render = function () {
    var self = this;
    var cands = this._cands();
    var exp = this._expected();

    // output
    var txt = this.getText();
    this.el.out.textContent = txt || "";
    this.el.outPy.textContent = "";
    this.el.out.parentNode.classList.toggle("zi-empty", !txt);

    // buffer + framed panel states
    var complete = this.isComplete();
    this.el.panel.classList.toggle("zi-err", this.errAt >= 0);
    this.el.panel.classList.toggle("zi-complete", complete);
    this.el.panel.classList.toggle("zi-empty-buf", !this.buf && !complete);
    this.el.ph.textContent = complete ? "✓ 完成 · well done" : (this.buf ? "" : "type pinyin letters…");
    this.el.buf.textContent = complete ? "" : this.buf;
    this.el.bufCur.style.display = complete ? "none" : "";

    // candidates
    var html = "";
    cands.forEach(function (c, i) {
      html += '<button type="button" class="zi-cand' + (c.exact ? "" : " zi-cand-pre") +
        (i === self.sel ? " zi-cand-sel" : "") + (i === 0 && self.sel < 0 ? " zi-cand-top" : "") +
        '" data-i="' + i + '"><i>' + (i + 1) + '</i><span>' + esc(c.zh) + "</span></button>";
    });
    if (!cands.length && complete) html = '<span class="zi-cand-none">—</span>';
    else if (!cands.length && this.buf) html = '<span class="zi-cand-none">无候选 · ⌫ 重输</span>';
    else if (!cands.length) html = '<span class="zi-cand-none">Candidates will appear here · 候选字</span>';
    this.el.cands.innerHTML = html;
    var btns = this.el.cands.querySelectorAll(".zi-cand");
    for (var b = 0; b < btns.length; b++) {
      (function (btn, i) {
        btn.addEventListener("pointerdown", function (e) {
          e.preventDefault();
          if (self.sel === i) self._commit(self._cands()[i].zh);  // click selected = confirm
          else self._pick(i);
        });
      })(btns[b], b);
    }

    // hint
    var h;
    if (this.sel >= 0 && cands[this.sel]) h = "已选「" + cands[this.sel].zh + "」· 空格 / ✓ 确认 · 继续打字可换";
    else if (this.buf && !cands.length) h = "没有匹配的候选 · ⌫ 删一个字母重试";
    else if (this.buf) h = "点选或按 1–9 选字 · 选好按空格确认";
    else if (this.isComplete()) h = "✓ 本组完成";
    else h = KEYS_HINT;
    this.el.hint.textContent = h;
    this.el.hint.classList.remove("zi-nudge");

    // guide (target mode): remaining pinyin letters with progress coloring
    if (this.target) {
      var g = "";
      if (this.isComplete()) {
        g = "";
      } else {
        // flat remaining letters; color by buf progress positionally
        var flat = "";
        for (var t = this.done; t < this.target.length; t++) if (!this.target[t].punct) flat += this.target[t].p;
        // syllable boundaries for grouping
        var parts = [], off = 0;
        for (var t2 = this.done; t2 < this.target.length; t2++) {
          if (this.target[t2].punct) continue;
          var p = this.target[t2].p, cls = "";
          var html2 = "";
          for (var j = 0; j < p.length; j++) {
            var gi = off + j;
            var c = gi < this.buf.length ? (this.buf[gi] === flat[gi] ? "zi-g-ok" : "zi-g-bad")
                  : gi === this.buf.length ? "zi-g-cur" : "zi-g-todo";
            html2 += '<span class="' + c + '">' + p[j] + "</span>";
          }
          parts.push('<span class="zi-g-syl" title="' + esc(this.target[t2].syl || "") + " " + (this.target[t2].tone || "") + '">' +
            html2 + "</span>");
          off += p.length;
        }
        g = '<span class="zi-guide-lb">TYPE</span>' + parts.join("");
      }
      this.el.guide.innerHTML = g;
      this.el.guide.style.display = "";
    } else {
      this.el.guide.innerHTML = "";
      this.el.guide.style.display = "none";
    }

    // keyboard highlights: next expected letter + pressed flash
    var nextCh = "";
    if (exp && this.buf.length < exp.length) nextCh = exp[this.buf.length];
    var keys = this.el.kb.querySelectorAll(".zi-key-lt");
    for (var q = 0; q < keys.length; q++) {
      keys[q].classList.toggle("zi-next", !!nextCh && keys[q].dataset.k === nextCh);
      keys[q].classList.toggle("zi-typed", this.buf.indexOf(keys[q].dataset.k) >= 0 && !!this.buf);
    }
    // dim number keys without candidates
    var numKeys = this.el.kb.querySelectorAll(".zi-key-num");
    for (var r = 0; r < numKeys.length; r++) {
      numKeys[r].classList.toggle("zi-dis", r >= cands.length);
      numKeys[r].classList.toggle("zi-num-sel", r === this.sel);
    }
  };

  window.ZwIme = ZwIme;
})();
