/* ZwIme — pinyin input method module for zhongwen.life
 * Flow: type letters → candidates appear → MUST pick one (1-9 / click)
 *       → it stays pending → Space / Enter / ✓ commits it to output.
 * Modes: free input (no target) or guided practice (opts.target tokens).
 */
(function () {
  "use strict";

  var MAX_CANDS = 9;
  var ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
  var KEYS_HINT = "Space = 1st · 1–9 = pick · ⌫ · Esc";
  function zwImeIsEn() { try { if (localStorage.getItem("zw.lang") === "en") return true; if (localStorage.getItem("zw.lang") === "zh") return false; } catch (e) {} return document.documentElement.classList.contains("zw-op-en"); }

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
      var targetZh = "";
      for (var k = remaining.length; k >= 2; k--) {
        var joined = "", chs = "";
        for (var j = 0; j < k; j++) { joined += remaining[j].p; chs += remaining[j].ch; }
        if (joined === buf) { targetZh = chs; break; }
      }
      if (!targetZh && remaining[0] && remaining[0].p === buf) targetZh = remaining[0].ch;
      if (targetZh) {
        var pos = -1;
        for (var m = 0; m < out.length; m++) if (out[m].zh === targetZh) { pos = m; break; }
        if (pos >= 0) out.splice(pos, 1);
        out.unshift({ zh: targetZh, exact: true });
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
    this.done = 0;                          // target tokens consumed
    this.sectionLast = false;               // true when this entry is the last of its 10-item section
    this.committed = [];                    // array of strings
    this.errAt = -1;                        // mismatch index for flash, -1 none
    this.flashT = null;
    this.composing = false;
    this.locked = false;
    this._suppressFocus = false;
    this._committing = false;
    this._commitSeq = 0;

    // optional real IME engine (Rime wasm) — candidate oracle, UI unchanged
    this._engine = null;
    this._engCands = null;                  // [{zh, exact, comment}] for _engBuf
    this._engBuf = null;
    this._engSeq = 0;

    this._build(root);
    this._bind();
    this.render();
    this._showImeNotice(false);
  }

  ZwIme.prototype._build = function (root) {
    root.classList.add("zw-ime");
    root.innerHTML =
      '<div class="zi-out" aria-live="polite"><span class="zi-out-txt"></span><span class="zi-out-py"></span></div>' +
      '<div class="zi-panel">' +
        '<div class="zi-panel-hd"><span class="zi-panel-title">拼音输入 · PINYIN INPUT</span><span class="zi-panel-keys">Tap or type · Space = 1st · 1–9 = pick</span></div>' +
        '<div class="zi-ime-notice" role="status" aria-live="polite"><span class="zi-ime-notice-mark">EN</span><span class="zi-ime-notice-txt">习字台使用自带拼音，请将系统输入法切换为英文 / ABC</span></div>' +
        '<div class="zi-buf"><span class="zi-ph"></span><span class="zi-buf-txt"></span><span class="zi-buf-cur"></span><input class="zi-sink" type="text" inputmode="none" lang="en" enterkeyhint="done" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="pinyin input"></div>' +
        '<div class="zi-cands"><div class="zi-cand-list"></div><div class="zi-cand-hint"></div></div>' +
      '</div>' +
      '<div class="zi-guide"></div>' +
      '<div class="zi-kb" aria-label="virtual keyboard"></div>';
    this.el = {
      out: root.querySelector(".zi-out-txt"),
      outPy: root.querySelector(".zi-out-py"),
      panel: root.querySelector(".zi-panel"),
      notice: root.querySelector(".zi-ime-notice"),
      noticeTxt: root.querySelector(".zi-ime-notice-txt"),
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
      b.addEventListener("pointerdown", function (e) {
        e.preventDefault();
        self._suppressFocus = true;
        try { self._press(action); } finally { self._suppressFocus = false; }
      });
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
    sink.addEventListener("compositionstart", function () {
      self.composing = true;
      self._showImeNotice(true);
    });
    sink.addEventListener("keydown", function (e) {
      if (self.locked) return;
      if (e.isComposing || e.keyCode === 229) { self._showImeNotice(true); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopPropagation();
      var k = e.key;
      if (/^[a-zA-Z]$/.test(k)) { e.preventDefault(); self._hideImeNotice(); self._flashLetter(k.toLowerCase()); self._letter(k.toLowerCase()); }
      else if (/^[1-9]$/.test(k)) { e.preventDefault(); self._pick(+k - 1); }
      else if (k === " " || k === "Enter") { e.preventDefault(); self._confirm(); }
      else if (k === "Backspace") { e.preventDefault(); self._back(); }
      else if (k === "Escape") { e.preventDefault(); self._clear(); }
      else if (k === "'") { e.preventDefault(); self._letter("'"); }
    });
    sink.addEventListener("compositionend", function (e) {
      self.composing = false;
      sink.value = "";
      if (e.data) {
        self._showImeNotice(true);
        self._nudge(zwImeIsEn() ? "System keyboard detected · switch to English / ABC" : "检测到系统输入法 · 请切换为英文 / ABC");
      }
    });
    sink.addEventListener("input", function () {
      if (self.composing) return;
      var raw = sink.value;
      sink.value = "";
      if (/[^\x00-\x7F]/.test(raw)) {
        self._showImeNotice(true);
        self._nudge(zwImeIsEn() ? "System keyboard detected · switch to English / ABC" : "检测到系统输入法 · 请切换为英文 / ABC");
        return;
      }
      if (raw) self._hideImeNotice();
      self._acceptText(raw);
    });
  };

  ZwIme.prototype._acceptText = function (raw) {
    if (this.locked) return;
    var text = String(raw || "").trim();
    if (!text) return;
    if (/[^\x00-\x7F]/.test(text)) {
      this._showImeNotice(true);
      this._nudge(zwImeIsEn() ? "System keyboard detected · switch to English / ABC" : "检测到系统输入法 · 请切换为英文 / ABC");
      return;
    }
    if (/^[a-zA-Z']+$/.test(text)) {
      for (var i = 0; i < text.length; i++) this._letter(text[i].toLowerCase());
    }
  };

  /* ---------- Rime engine (real IME core, loaded async) ---------- */
  ZwIme.prototype.setEngine = function (pyPromise) {
    var self = this;
    Promise.resolve(pyPromise).then(function (eng) {
      self._engine = eng;
      self._engQuery();
      self.render();
    }).catch(function () { /* dict fallback stays active */ });
  };

  ZwIme.prototype._engQuery = function () {
    var self = this, eng = this._engine;
    var seq = ++this._engSeq;
    if (!eng) { this._engCands = null; this._engBuf = null; return; }
    var buf = this.buf;
    if (!buf) {
      try { eng.clear(); } catch (e) {}
      this._engCands = null; this._engBuf = "";
      return;
    }
    eng.input(buf).then(function (st) {
      if (seq !== self._engSeq || self.buf !== buf) return;   // stale response
      var list = [];
      if (st && st.candidates) {
        for (var i = 0; i < st.candidates.length; i++) {
          var c = st.candidates[i] || {};
          var zh = c.text || c.zh || "";
          if (zh) list.push({ zh: zh, exact: true, comment: c.comment || "" });
        }
      }
      self._engCands = list;
      self._engBuf = buf;
      self.render();
    }).catch(function () {});
  };

  /* ---------- actions ---------- */
  ZwIme.prototype._focusSink = function () {
    if (this._suppressFocus) return;
    try { this.el.sink.focus({ preventScroll: true }); } catch (e) {}
  };

  ZwIme.prototype._letter = function (ch) {
    if (this.locked || this._committing || !/^[a-z']$/.test(ch)) return;
    if (this.target && this.done >= this.target.length) return;  // lesson done, wait for reset
    // guided mode: only letters that keep the buffer a prefix of the expected
    // pinyin are accepted — anything else flashes and is dropped (原版规则)
    var exp = this._expected();
    if (exp && exp.indexOf(this.buf + ch) !== 0) { this._errFlash(); return; }
    this.buf += ch;
    this._checkErr();
    this._engQuery();
    this.render();
    this._focusSink();
  };

  ZwIme.prototype._errFlash = function () {
    this.errAt = Math.max(0, this.buf.length);
    this.render();
    this._nudge(zwImeIsEn() ? "That letter doesn't fit here · follow the highlighted key" : "这个字母不对 · 按高亮的键再试");
    var self = this;
    clearTimeout(this.flashT);
    this.flashT = setTimeout(function () { self.errAt = -1; self.el.panel.classList.remove("zi-err"); }, 260);
  };

  ZwIme.prototype._pick = function (i) {
    if (this.locked || this._committing) return;
    var c = this._cands();
    if (i < 0 || i >= c.length) { this._nudge(zwImeIsEn() ? ("No candidate " + (i + 1)) : ("没有第 " + (i + 1) + " 个候选")); return; }
    if (this.onPick) this.onPick(c[i]);
    this._flashKey(i + 1);
    this._commit(c[i].zh);   // 原版：数字直接上字，不需要再按空格
  };

  ZwIme.prototype._confirm = function () {
    if (this.locked || this._committing) return;
    var c = this._cands();
    if (this.buf && c.length) {
      this._commit(c[0].zh);   // 原版：空格 = 第一个候选，直接上字
    } else if (this.buf) {
      this._nudge(zwImeIsEn() ? "No candidates · ⌫ retype" : "无候选 · ⌫ 重输");
    }
    this._focusSink();
  };

  ZwIme.prototype._commit = function (zh) {
    if (this.locked || this._committing) return;
    var self = this, check;
    try { check = this.onBeforeCommit && this.onBeforeCommit(zh, this.buf); }
    catch (err) { check = false; }
    if (check && typeof check.then === "function") {
      var seq = ++this._commitSeq;
      this._committing = true;
      Promise.resolve(check).then(function (ok) {
        if (seq !== self._commitSeq) return;
        self._committing = false;
        if (!ok) { self._nudge(zwImeIsEn() ? "Not synced yet · press Space again" : "输入同步未完成 · 请再按一次空格"); return; }
        self._commitNow(zh);
      }, function () {
        if (seq !== self._commitSeq) return;
        self._committing = false;
        self._nudge(zwImeIsEn() ? "Not synced yet · press Space again" : "输入同步未完成 · 请再按一次空格");
      });
      return;
    }
    if (check === false) {
      this._nudge(zwImeIsEn() ? "Not that character · look carefully, then choose again" : "不是这个字 · 看清楚再选");
      return;
    }
    this._commitNow(zh);
  };

  ZwIme.prototype._commitNow = function (zh) {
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
    this.buf = ""; this.errAt = -1;
    this._engQuery();
    this.onCommit(this.getText());
    this.render();
    this._focusSink();
  };

  ZwIme.prototype._commitRaw = function (zh) {
    if (this.locked || !zh) return;
    this._commit(zh);
  };

  ZwIme.prototype._back = function () {
    if (this.locked || this._committing) return;
    if (this.buf) { this.buf = this.buf.slice(0, -1); this._checkErr(); this._engQuery(); }
    else if (this.committed.length) {
      var last = this.committed.pop();
      if (last.length > 1) this.committed.push(last.slice(0, -1));
      if (this.target) this.done = Math.max(0, this.done - 1);
    }
    this.render();
    this._focusSink();
  };

  ZwIme.prototype._clear = function () {
    if (this.locked || this._committing) return;
    this.buf = ""; this.errAt = -1;
    this._engQuery();
    this.render();
    this._focusSink();
  };

  ZwIme.prototype.reset = function () {
    this.buf = ""; this.done = 0; this.sectionLast = false;
    this.committed = []; this.errAt = -1;
    this._committing = false;
    this._commitSeq++;
    this._engSeq++;
    this._engCands = null; this._engBuf = null;
    if (this._engine) { try { this._engine.clear(); } catch (e) {} }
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
    else if (a.ok) this._confirm();
    else if (a.back) this._back();
    else if (a.clear) this._clear();
  };

  ZwIme.prototype._showImeNotice = function (alert) {
    if (!this.el.notice) return;
    this.el.notice.hidden = false;
    this.el.notice.classList.toggle("zi-ime-alert", !!alert);
    this.el.panel.classList.toggle("zi-native-ime", !!alert);
    this.el.noticeTxt.textContent = alert
      ? (zwImeIsEn() ? "System keyboard detected · switch to English / ABC — Chinese from your system keyboard won't go into the practice desk" : "检测到系统输入法 · 请切换到英文 / ABC，原生中文不会写入习字台")
      : (zwImeIsEn() ? "This desk has its own pinyin · please switch your system keyboard to English / ABC" : "习字台使用自带拼音，请将系统输入法切换为英文 / ABC");
  };

  ZwIme.prototype._hideImeNotice = function () {
    if (!this.el.notice) return;
    this.el.notice.hidden = true;
    this.el.notice.classList.remove("zi-ime-alert");
    this.el.panel.classList.remove("zi-native-ime");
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
    // Rime path: fresh engine candidates for exactly this buffer
    if (this.buf && this._engCands && this._engBuf === this.buf) {
      var out = this._engCands.slice();
      if (remaining && remaining.length) {
        var targetZh = "";
        for (var k = remaining.length; k >= 2; k--) {
          var joined = "", chs = "";
          for (var j = 0; j < k; j++) { joined += remaining[j].p; chs += remaining[j].ch; }
          if (joined === this.buf) { targetZh = chs; break; }
        }
        if (!targetZh && remaining[0] && remaining[0].p === this.buf) targetZh = remaining[0].ch;
        if (targetZh) {
          for (var m = out.length - 1; m >= 0; m--) {
            if (out[m].zh === targetZh) out.splice(m, 1);
          }
          out.unshift({ zh: targetZh, exact: true });
        }
      }
      return out.slice(0, MAX_CANDS);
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
        (i === 0 ? " zi-cand-top" : "") +
        '" data-i="' + i + '"><i>' + (i + 1) + '</i><span>' + esc(c.zh) + "</span></button>";
    });
    if (!cands.length && complete) html = '<span class="zi-cand-none">—</span>';
    else if (!cands.length && this.buf) html = '<span class="zi-cand-none">' + (zwImeIsEn() ? "No candidates · ⌫ retype" : "无候选 · ⌫ 重输") + '</span>';
    else if (!cands.length) html = '<span class="zi-cand-none">Candidates will appear here · 候选字</span>';
    this.el.cands.innerHTML = html;
    var btns = this.el.cands.querySelectorAll(".zi-cand");
    for (var b = 0; b < btns.length; b++) {
      (function (btn, i) {
        btn.addEventListener("pointerdown", function (e) {
          e.preventDefault();
          self._suppressFocus = true;
          try { self._pick(i); } finally { self._suppressFocus = false; }
        });
      })(btns[b], b);
    }

    // hint
    var h;
    if (this.buf && !cands.length) h = zwImeIsEn() ? "No matching candidates · ⌫ delete a letter and retry" : "没有匹配的候选 · ⌫ 删一个字母重试";
    else if (this.buf) h = zwImeIsEn() ? "Space = 1st · 1–9 / tap a character to pick it" : "空格 = 第一个 · 1–9 / 点字 = 对应汉字";
    else if (this.isComplete() && this.sectionLast) h = "✓ 本组完成";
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
    }
  };

  window.ZwIme = ZwIme;
})();
