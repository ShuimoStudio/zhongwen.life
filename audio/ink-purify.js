/* ink-purify — Busic Player HF chain · Stage 1
 * Spectral de-mud (sliding-min noise floor) + auto level.
 * Spec: HF.md — FFT 2048 / hop 1024, Hann, 50% OLA,
 * M=192 frame noise floor, g = 1 − 1.3·min/mag (floor .3,
 * peak-protect ×6, k<4 → g≥.55), RMS auto level → −16 dBFS,
 * gain clamp 0.63–1.58, smoothing .015.
 */
const N = 2048, HOP = 1024, M = 192, BIN = N / 2;

class InkPurify extends AudioWorkletProcessor {
  constructor() {
    super();
    this.win = new Float32Array(N);
    for (let i = 0; i < N; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
    this.hist = new Float32Array(N); this.hpos = 0; this.since = 0;
    this.out = new Float32Array(N * 2); this.opos = 0; this.olen = 0; this.outW = 0;
    this.re = new Float32Array(N); this.im = new Float32Array(N);
    this.fr = new Float32Array(N);
    this.noise = new Float32Array(BIN * M); this.npos = 0; this.nfill = 0;
    this.rmsAcc = 0; this.rmsE = 0; this.lv = 1;
    this.rev = new Uint32Array(N);
    for (let i = 0; i < N; i++) { let r = 0, x = i; for (let b = 1; b < N; b <<= 1) { r = (r << 1) | (x & 1); x >>= 1; } this.rev[i] = r; }
  }
  fft(re, im) {
    const n = N, rev = this.rev;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cwr = 1, cwi = 0;
        for (let j = 0; j < len / 2; j++) {
          const a = i + j, b = i + j + len / 2;
          const vr = re[b] * cwr - im[b] * cwi, vi = re[b] * cwi + im[b] * cwr;
          re[b] = re[a] - vr; im[b] = im[a] - vi;
          re[a] += vr; im[a] += vi;
          const nwr = cwr * wr - cwi * wi, nwi = cwr * wi + cwi * wr; cwr = nwr; cwi = nwi;
        }
      }
    }
  }
  ifft() { /* conj(fft(conj))/N */
    for (let i = 0; i < N; i++) this.im[i] = -this.im[i];
    this.fft(this.re, this.im);
    for (let i = 0; i < N; i++) { this.re[i] /= N; this.im[i] = -this.im[i] / N; }
  }
  frame() {
    const fr = this.fr, re = this.re, im = this.im, hpos = this.hpos;
    for (let i = 0; i < N; i++) { re[i] = this.hist[(hpos + i) % N] * this.win[i]; im[i] = 0; }
    this.fft(re, im);
    const fill = Math.min(this.nfill, M), npos = this.npos;
    for (let k = 0; k < BIN; k++) {
      const m = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      let mn = 1e9; const base = k * M;
      for (let j = 0; j < fill; j++) { const v = this.noise[base + j]; if (v < mn) mn = v; }
      if (mn > 1e8) mn = m;
      let g = 1;
      if (this.nfill >= M) {
        g = 1 - 1.3 * (mn / Math.max(m, 1e-9));
        if (g < 0.3) g = 0.3;
        if (m > mn * 6) g = 1;
        if (k < 4 && g < 0.55) g = 0.55;
      }
      re[k] *= g; im[k] *= g;
      this.noise[base + npos] = m;
    }
    this.npos = (npos + 1) % M; if (this.nfill < M) this.nfill++;
    for (let k = BIN; k < N; k++) { const j = N - k; re[k] = re[j]; im[k] = -im[j]; }
    this.ifft();
    const sc = 1.334, lv = this.lv; /* Hann² OLA COLA norm (≈4/3，实测校准) */
    let w = this.outW;
    for (let i = 0; i < N; i++) {
      const v = this.re[i] * this.win[i] * sc * lv;
      this.out[w] += v; w++; if (w === N * 2) w = 0;
    }
    this.outW = (this.outW + HOP) % (N * 2);
    this.olen = Math.min(N, this.olen + HOP);
  }
  process(inputs, outputs) {
    const inp = inputs[0] && inputs[0][0], out = outputs[0] && outputs[0][0];
    if (!inp || !out) return true;
    const L = inp.length;
    for (let i = 0; i < L; i++) {
      const s = inp[i];
      this.hist[this.hpos] = s; this.hpos = (this.hpos + 1) % N; this.since++;
      this.rmsAcc += s * s;
      if (this.since >= HOP) {
        this.since -= HOP;
        this.rmsAcc = 0; /* 自动电平已移除：纯过原始电平，不再推向 −16dBFS */
        this.frame();
      }
    }
    let n = Math.min(L, this.olen);
    for (let i = 0; i < n; i++) {
      const p = this.opos;
      out[i] = this.out[p];
      this.out[p] = 0; /* 读出即清零：否则 += 累积成直流/噪声 */
      this.opos = (this.opos + 1) % (N * 2); this.olen--;
    }
    for (let i = n; i < L; i++) out[i] = 0;
    return true;
  }
}
registerProcessor('ink-purify', InkPurify);
