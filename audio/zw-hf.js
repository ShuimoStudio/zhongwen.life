/* zw-hf — Busic Player HF polish chain, permanently ON.
 * Routes the site music <audio> through:
 *   MediaElementSource → ink-purify worklet → HP 55Hz →
 *   peak −3dB @5.5kHz → LP 11kHz ×3 → limiter(0dB/20:1) → out
 * Auto-attaches to window.__zwHomeAudio / window.__zwMu.
 */
(function () {
  var hooked = [];
  function init(a) {
    if (!a || a.__hfDone || hooked.indexOf(a) >= 0) return;
    hooked.push(a);
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    var ctx = a.__hfCtx;
    if (!ctx) { try { ctx = a.__hfCtx = new Ctx(); } catch (e) { return; } }
    function wake() {
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      ['pointerdown', 'keydown', 'touchstart', 'click'].forEach(function (ev) { removeEventListener(ev, wake, true); });
    }
    ['pointerdown', 'keydown', 'touchstart', 'click'].forEach(function (ev) { addEventListener(ev, wake, true); });
    try {
      if (a.__hfSrc) return;
      var src = a.__hfSrc = ctx.createMediaElementSource(a);
      var p = location.pathname;
      var base = p.indexOf('/pro/play/') === 0 ? '../../' : (p.indexOf('/pro/') === 0 ? '../' : '');
      ctx.audioWorklet.addModule(base + 'audio/ink-purify.js').then(function () {
        var wp = new AudioWorkletNode(ctx, 'ink-purify');
        var chp = ctx.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 55; chp.Q.value = 0.707;
        var cpk = ctx.createBiquadFilter(); cpk.type = 'peaking'; cpk.frequency.value = 5500; cpk.Q.value = 1; cpk.gain.value = -3;
        var cl = [];
        for (var i = 0; i < 3; i++) { var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 11000; f.Q.value = 0.707; cl.push(f); }
        var lim = ctx.createDynamicsCompressor();
        lim.threshold.value = 0; lim.knee.value = 0; lim.ratio.value = 20;
        lim.attack.value = 0.003; lim.release.value = 0.25;
        src.connect(wp); wp.connect(chp); chp.connect(cpk); cpk.connect(cl[0]);
        cl[0].connect(cl[1]); cl[1].connect(cl[2]); cl[2].connect(lim); lim.connect(ctx.destination);
        a.__hfDone = true;
      }).catch(function (e) { try { console.warn('zw-hf worklet', e); } catch (_) {} });
    } catch (e) { }
  }
  window.zwHFInit = init;
  function scan() {
    try { if (window.__zwHomeAudio && window.__zwHomeAudio.src) init(window.__zwHomeAudio); } catch (e) { }
    try { if (window.__zwMu) init(window.__zwMu); } catch (e) { }
  }
  addEventListener('load', scan);
  setInterval(scan, 2000);
})();
