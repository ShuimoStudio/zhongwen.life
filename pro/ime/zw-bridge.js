/* zw-bridge.js — mounts ZwIme into the 习字台 lesson card (pro/index.html).
 * New Stage layout: flat per-tier list ("第N／共M"), hidden pinyin input over
 * the char grid, window-level keydown engine. Flow: scrape position → find
 * entry in __ZW_LIBRARY → ZwIme candidate-pick → feed expected pinyin letters
 * to the app's own engine as synthetic events.
 */
(function () {
  "use strict";
  if (!window.__ZW_LIBRARY || !window.ZwIme) return;

  var L = window.__ZW_LIBRARY;
  var SELF_URL = (document.currentScript && document.currentScript.src) || location.href;
  var host = null, ime = null, curKey = null;
  var syncQueue = [], syncRunning = false, detectTimer = null;
  var ZW2EN = { "单字": "single", "词语": "double", "三字": "triple", "成语": "quad" };
  var CN = { "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10 };
  var STAGE_SEL = 'input[aria-label="在此键入拼音"],input[aria-label="Type the pinyin here"]';

  function cnNum(s) {
    s = String(s || "").trim();
    if (/^\d+$/.test(s)) return +s;
    if (s === "十") return 10;
    if (s[0] === "十") return 10 + (CN[s[1]] || 0);
    if (s[s.length - 1] === "十") return (CN[s[0]] || 1) * 10;
    var m = s.match(/^(.)十(.)$/);
    if (m) return (CN[m[1]] || 1) * 10 + (CN[m[2]] || 0);
    return CN[s] || 0;
  }

  function stripTone(s) {
    return String(s || "").replace(/[üǖǘǚǜ]/g, "v")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/\s+/g, "");
  }

  /* ---------- scrape lesson coordinates from DOM ---------- */
  function textNodes() {
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        var tag = p.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEXTAREA") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    }), n, out = [];
    while ((n = w.nextNode())) out.push(n);
    return out;
  }

  function lessonCoords() {
    var tier = "single";
    try { tier = JSON.parse(localStorage.getItem("zw.tier") || '"single"'); } catch (e) {}
    tier = ZW2EN[tier] || tier;
    if (["single", "double", "triple", "quad"].indexOf(tier) < 0) tier = "single";
    var pos = 0, level = 0;
    // header reads "单字 · 第一关 · 天地 · No. 001": 关 = level, No. = flat index
    // (textContent, not innerText — the No. label is hidden below sm)
    var sec = practiceSection();
    var scope = sec || document.body;
    var txt = scope.textContent || "";
    var mNo = txt.match(/(?:No.?|号)\s*(\d+)/);
    if (mNo) pos = +mNo[1];
    var mGuan = txt.match(/第\s*([0-9]+|[一二两三四五六七八九十]+)\s*关/);
    if (mGuan) level = cnNum(mGuan[1]);
    if (!pos) {
      // legacy fallback: "第N／共M" pager
      var mAll = txt.match(/第\s*([0-9]+|[一二两三四五六七八九十]+)\s*[／/]\s*共/);
      if (mAll) pos = cnNum(mAll[1]);
    }
    if (!pos) {
      textNodes().forEach(function (n) {
        if (!pos) { var m2 = n.nodeValue.match(/·\s*(\d+)\s*\/\s*\d+/); if (m2) pos = +m2[1]; }
      });
    }
    return { tier: tier, pos: pos, level: level };
  }

  function findEntry(c) {
    var arr = L.entries.filter(function (e) { return e.tier === c.tier; });
    var pool = c.level ? arr.filter(function (e) {
      return e.level == null || +e.level === c.level;
    }) : arr;
    if (c.pos && pool[c.pos - 1]) return pool[c.pos - 1];
    if (!c.pos && pool.length === 1) return pool[0];
    return null;
  }

  /* ---------- target tokens ---------- */
  function tokensOf(entry) {
    var syls = String(entry.pinyin || "").trim().split(/\s+/).filter(Boolean);
    var chars = Array.from(String(entry.hanzi || ""));
    if (!chars.length || syls.length !== chars.length) return null;
    return chars.map(function (ch, i) {
      var p = stripTone(syls[i]);
      return { ch: ch, syl: syls[i], p: p, punct: false };
    });
  }

  /* ---------- keep the app's flat pinyin state in lockstep ---------- */
  function reactTypedState() {
    var sec = practiceSection();
    if (!sec) return { len: 0, text: "" };
    var spans = sec.querySelectorAll('[data-source-loc="src/components/Stage.tsx:152:24"]');
    var n = 0, text = "";
    for (var i = 0; i < spans.length; i++) {
      if (!/(^|\s)text-ink(\s|$)/.test(spans[i].className || "")) break;
      n++;
      text += spans[i].textContent;
    }
    return { len: n, text: text };
  }

  function reactTypedLen() {
    return reactTypedState().len;
  }

  function sendFeedKey(ch) {
    var back = ch === "Backspace";
    var key = back ? "Backspace" : ch;
    var code = back ? "Backspace" : (/^[a-z]$/.test(ch) ? "Key" + ch.toUpperCase() : "");
    var init = { key: key, code: code, bubbles: true, cancelable: true };
    try { init.keyCode = back ? 8 : ch.toUpperCase().charCodeAt(0); init.which = init.keyCode; } catch (e) {}
    var down = new KeyboardEvent("keydown", init);
    var up = new KeyboardEvent("keyup", init);
    down.__zwFeed = true;
    up.__zwFeed = true;
    window.dispatchEvent(down);
    window.dispatchEvent(up);
  }

  function waitForTypedState(desired, key, timeout) {
    return new Promise(function (resolve) {
      var start = Date.now();
      (function poll() {
        if (key !== curKey) return resolve(false);
        var state = reactTypedState();
        if (state.len === desired.length && state.text === desired) return resolve(true);
        if (Date.now() - start > timeout) return resolve(false);
        setTimeout(poll, 10);
      })();
    });
  }

  async function syncReactTo(key, endDone) {
    var desired = expSyls.slice(0, endDone).join("");
    if (!desired) return true;
    for (var attempt = 0; attempt < 3 && key === curKey; attempt++) {
      var state = reactTypedState();
      if (state.len !== desired.length || state.text !== desired) {
        sendFeedKey("Escape");
        if (!await waitForTypedState("", key, 500)) continue;
      }
      var ok = true;
      for (var i = reactTypedState().len; i < desired.length; i++) {
        if (key !== curKey) { ok = false; break; }
        sendFeedKey(desired[i]);
        if (!await waitForTypedState(desired.slice(0, i + 1), key, 500)) {
          ok = false;
          break;
        }
      }
      if (!ok || key !== curKey) continue;
      state = reactTypedState();
      if (state.len === desired.length && state.text === desired) return true;
    }
    return false;
  }

  function syncReact(key, endDone) {
    return new Promise(function (resolve) {
      syncQueue.push({ key: key, endDone: endDone, resolve: resolve });
      pumpSync();
    });
  }

  function pumpSync() {
    if (syncRunning || !syncQueue.length) return;
    var job = syncQueue.shift();
    syncRunning = true;
    function finish(ok) {
      syncRunning = false;
      job.resolve(ok);
      pumpSync();
    }
    syncReactTo(job.key, job.endDone).then(function (ok) { finish(ok); }, function () { finish(false); });
  }

  /* ---------- mount host right under the char grid ---------- */
  function practiceSection() {
    return document.querySelector('section[aria-label="习字 Practice"]');
  }

  function gridWrap(practice) {
    // the section child that contains the hidden pinyin input / char cells
    for (var i = 0; i < practice.children.length; i++) {
      var c = practice.children[i];
      if (c.querySelector && c.querySelector(STAGE_SEL)) return c;
    }
    return null;
  }

  function setStageNative(native) {
    var input = document.querySelector(STAGE_SEL);
    if (!input) return;
    input.readOnly = !native;
    input.tabIndex = native ? 0 : -1;
    input.style.pointerEvents = native ? "" : "none";
    if (native) input.removeAttribute("aria-hidden");
    else input.setAttribute("aria-hidden", "true");
  }

  function placeHost() {
    if (!host) return false;
    var practice = practiceSection();
    if (!practice) return false;
    host.classList.add("zw-ime-in-stage");
    var wrap = gridWrap(practice);
    if (wrap) {
      if (host.parentElement !== practice || host.previousElementSibling !== wrap) {
        practice.insertBefore(host, wrap.nextSibling);
      }
    } else if (host.parentElement !== practice || practice.lastElementChild !== host) {
      practice.appendChild(host);
    }
    return true;
  }

  var imePlaceObs = null;
  function scheduleDetect() {
    if (detectTimer) return;
    detectTimer = setTimeout(function () { detectTimer = null; detect(); }, 45);
  }
  function watchPractice() {
    if (imePlaceObs) return;
    imePlaceObs = new MutationObserver(function () {
      if (host && curKey) placeHost();
      scheduleDetect();
    });
    var root = document.querySelector(".folio-inner") || document.body;
    imePlaceObs.observe(root, { childList: true, subtree: true });
  }

  function ensureHost(anchorEl) {
    if (!host) {
      host = document.createElement("div");
      host.id = "zwImeHost";
      host.classList.add("zw-ime-in-stage");
    }
    if (!placeHost()) {
      var practice = practiceSection();
      if (practice) {
        practice.appendChild(host);
      } else if (anchorEl) {
        var card = (anchorEl.closest && anchorEl.closest('section[aria-label="习字 Practice"]'))
          || (anchorEl.closest && anchorEl.closest(".folio-inner"))
          || anchorEl.parentElement;
        if (card) card.appendChild(host);
      } else {
        var main = document.querySelector("main");
        if (main) main.appendChild(host);
      }
    }
    if (!host.querySelector(".zi-kb")) mountIme();
    if (ime && ime.el && ime.el.sink) {
      ime.el.sink.readOnly = false;
      ime.el.sink.setAttribute("inputmode", "none");
      ime.el.sink.setAttribute("lang", "en");
      ime.el.sink.setAttribute("enterkeyhint", "done");
      ime.el.sink.setAttribute("autocomplete", "off");
      ime.el.sink.setAttribute("autocorrect", "off");
      ime.el.sink.setAttribute("autocapitalize", "off");
      ime.el.sink.setAttribute("spellcheck", "false");
    }
    startEngine();
    watchPractice();
  }

  /* ---------- Rime engine bootstrap (real IME core, ~11MB one-time) ---------- */
  var engineStarted = false;
  function startEngine() {
    if (engineStarted || !ime) return;
    engineStarted = true;
    var engUrl = new URL("./rime/rime-engine.js", SELF_URL).href;
    var dataUrl = new URL("./rime", SELF_URL).href.replace(/\/$/, "");
    import(engUrl).then(function (m) {
      return m.createPinyinInput({ wasmDir: dataUrl });
    }).then(function (py) {
      if (ime) ime.setEngine(py);
    }).catch(function (err) {
      console.warn("[zw-ime] rime engine unavailable, dict fallback active:", err);
    });
  }

  function mountIme() {
    if (ime && ime.el) return;
    ime = new ZwIme(host, {
      dict: window.ZW_IME_DICT,
      onBeforeCommit: function (zh) {
        // only the expected characters may commit
        var exp = expChars.slice(ime.done, ime.done + zh.length).join("");
        if (exp !== zh) return false;
        var endDone = ime.done + zh.length, key = curKey;
        return syncReact(key, endDone);
      }
    });
  }

  var expChars = [], expSyls = [];

  /* ---------- main poll ---------- */
  function detect() {
    var toneBtn = document.querySelector('button[aria-label="Require tone numbers (1–5) after each syllable"],button[aria-label="键入拼音后须加声调数字（1–5）"]');
    var tones = toneBtn ? toneBtn.getAttribute("aria-pressed") === "true" : false;
    if (!toneBtn) {
      try { tones = JSON.parse(localStorage.getItem("zw.tones") || "false"); } catch (e) {}
    }
    var c = lessonCoords();
    var entry = tones ? null : findEntry(c);
    var key = entry ? entry.tier + ":" + c.pos + ":" + entry.id : "none";
    var practice = practiceSection();

    if (!practice || tones) {
      if (ime) {
        ime.reset();
        ime.locked = true;
        if (document.activeElement === ime.el.sink) ime.el.sink.blur();
      }
      curKey = null;
      if (host && host.isConnected) host.style.display = "none";
      setStageNative(true);
      return;
    }
    if (!entry) {
      if (host && curKey) {
        host.style.display = "";
        setStageNative(false);
      }
      return;
    }
    if (host) host.style.display = "";
    setStageNative(false);
    if (ime) ime.locked = false;
    ensureHost();

    if (key !== curKey) {
      curKey = key;
      var toks = tokensOf(entry);
      expChars = toks ? toks.map(function (t) { return t.ch; }) : [];
      expSyls = toks ? toks.map(function (t) { return t.p; }) : [];
      if (ime) {
        ime.target = toks;
        ime.reset();
        ime.sectionLast = (c.pos > 0 && c.pos % 10 === 0);
      } else {
        mountIme();
        ime.target = toks;
        ime.sectionLast = (c.pos > 0 && c.pos % 10 === 0);
        ime.render();
      }
    }
  }

  /* ---------- global key interception (capture phase) ---------- */
  function hasOpenModal() {
    return Array.prototype.some.call(document.querySelectorAll('[role="dialog"], .zw-um'), function (el) {
      if (el.classList.contains('hidden')) return false;
      var style = getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
    });
  }

  window.addEventListener("keydown", function (e) {
    if (e.__zwFeed || !ime || !curKey || ime.locked) return;
    if (e.isComposing || e.keyCode === 229) {
      if (ime._showImeNotice) ime._showImeNotice(true);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (hasOpenModal()) return;
    var t = e.target;
    if (t && t !== document.body && t !== document.documentElement) {
      if (t.closest && t.closest('input, textarea, select, button, a, [contenteditable="true"], [role="button"]')) return;
    }
    var k = e.key;
    if (/^[a-zA-Z']$/.test(k)) {
      e.stopPropagation(); e.preventDefault();
      ime._flashLetter(k.toLowerCase()); ime._letter(k.toLowerCase());
      try { ime.el.sink.focus({ preventScroll: true }); } catch (err) {}
    } else if (/^[1-9]$/.test(k)) {
      e.stopPropagation(); e.preventDefault(); ime._pick(+k - 1);
    } else if (k === " " || k === "Enter" || k === "Spacebar") {
      if (ime.buf || ime._cands().length) { e.stopPropagation(); e.preventDefault(); ime._confirm(); }
    } else if (k === "Backspace") {
      e.stopPropagation(); e.preventDefault();
      if (ime.buf || ime.committed.length) ime._back();
    } else if (k === "Escape") {
      e.stopPropagation(); e.preventDefault();
      if (ime.buf) ime._clear();
    }
  }, true);

  document.addEventListener("pointerdown", function (e) {
    if (!host || !curKey || !ime || ime.locked) return;
    var practice = practiceSection();
    if (!practice || !practice.contains(e.target)) return;
    if (e.target.closest && e.target.closest('button, a, input, textarea, select, [contenteditable="true"]')) return;
    setTimeout(function () {
      try { ime.el.sink.focus({ preventScroll: true }); } catch (err) {}
    }, 0);
  }, true);

  /* styles */
  var css = document.createElement("link");
  css.rel = "stylesheet"; css.href = "./ime/ime.css?v=20261220";
  document.head.appendChild(css);

  setInterval(detect, 400);
  detect();
  window.__ZWIME = { get ime() { return ime; }, get curKey() { return curKey; } };
})();
