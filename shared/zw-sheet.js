/* ZW-SHEET helpers: deep links, custom Google button, language-consistent close. */
(function () {
  function pageLangIsEn() {
    if (document.documentElement.classList.contains('zw-op-en')) return true;
    try { return localStorage.getItem('zw.lang') === 'en'; }
    catch (e) { return false; }
  }
  function label(zh, en) {
    try {
      if (typeof T === 'function' && T.length >= 2) return T(zh, en, en);
    } catch (e) {}
    return pageLangIsEn() ? en : zh;
  }

  window.zwSheetGoogleBtn = function (gid, box, Tfn) {
    if (!box) return;
    box.innerHTML = '';
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'zw-gbtn';
    b.id = 'zwGBtn';
    var txt;
    try { txt = (typeof Tfn === 'function' && Tfn.length >= 2) ? Tfn('使用 Google 继续', 'Continue with Google', 'Continue with Google') : label('使用 Google 继续', 'Continue with Google'); }
    catch (e) { txt = label('使用 Google 继续', 'Continue with Google'); }
    b.innerHTML = '<span class="zw-gicon" aria-hidden="true"><svg class="zw-gmark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/><path fill="none" d="M0 0h48v48H0z"/></svg></span><span class="zw-glabel"></span>';
    b.querySelector('.zw-glabel').textContent = txt;
    b.addEventListener('click', function () {
      try { gid.prompt(); }
      catch (err) {
        alert(label('Google 登录不可用', 'Google sign-in unavailable') + (err && err.message ? ': ' + err.message : ''));
      }
    });
    box.appendChild(b);
  };

  function clearHash() {
    if (!location.hash || !/^#(login|settings|account)$/.test(location.hash)) return;
    if (history.replaceState) history.replaceState(null, '', location.pathname + location.search);
    else location.hash = '';
  }
  function modalOpen(id) {
    var m = document.getElementById(id);
    return !!(m && !m.classList.contains('hidden'));
  }
  function applyHash() {
    var h = (location.hash || '').replace(/^#/, '');
    if (h === 'login') {
      if (typeof window.openAuth === 'function') window.openAuth();
      return modalOpen('zwAuthM');
    }
    if (h === 'settings') {
      if (typeof window.openSettings === 'function') window.openSettings();
      else if (typeof window.openAcct === 'function') window.openAcct();
      return modalOpen('zwSetM') || modalOpen('zwAcctM') || modalOpen('zwAuthM');
    }
    if (h === 'account') {
      if (typeof window.openAcct === 'function') window.openAcct();
      else if (typeof window.openAuth === 'function') window.openAuth();
      return modalOpen('zwAcctM') || modalOpen('zwAuthM');
    }
    return true;
  }
  function waitForHashOpen() {
    if (!/^#(login|settings|account)$/.test(location.hash || '')) return;
    var start = Date.now();
    var limit = 3500; /* user button is injected ~1.7s after load; do not stop earlier */
    (function tick() {
      var ready = typeof window.openAuth === 'function' ||
        document.getElementById('zwUserBtnH') ||
        document.getElementById('zwUserBtn');
      if (ready && applyHash()) return;
      if (Date.now() - start < limit) setTimeout(tick, 100);
      else applyHash();
    })();
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.classList && t.classList.contains('zw-um')) setTimeout(clearHash, 0);
    var x = t.closest && t.closest('[data-x], .zw-setx .x, .zw-uform > .x');
    if (x) setTimeout(clearHash, 0);
  }, true);

  window.addEventListener('hashchange', waitForHashOpen);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', waitForHashOpen);
  } else {
    waitForHashOpen();
  }


  /* t1248u: wheel on the settings card should not scroll the page behind */
  (function containSettingsScroll() {
    function isSettings(el) {
      return el && el.closest && el.closest('#zwSetM, #zwAcctM');
    }
    document.addEventListener('wheel', function (e) {
      var root = isSettings(e.target);
      if (!root || root.classList.contains('hidden')) return;
      var card = e.target.closest && e.target.closest('.zw-ucard');
      if (!card) {
        e.preventDefault();
        return;
      }
      var sc = card.querySelector('.zw-desk, .zw-jr, .zw-uform');
      if (!sc) return;
      var dy = e.deltaY;
      if (!dy) return;
      var atTop = sc.scrollTop <= 0 && dy < 0;
      var atBot = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1 && dy > 0;
      if (atTop || atBot) e.preventDefault();
    }, { passive: false, capture: true });
  })();

})();
