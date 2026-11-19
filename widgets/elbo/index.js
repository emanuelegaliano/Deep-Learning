import katex from 'katex';
import { createPlayer, defineWidget, h, s, svgRoot, fmt } from 'texweb/client';
import './style.css';

// modello giocattolo: z scalare con prior N(0, 1), x | z ~ N(f(z), s^2), x osservato. Su una griglia di z si
// calcolano log p(x), la posterior p(z|x), l'ELBO di q = N(mu, sigma^2) e lo scarto KL(q || p(z|x)), che
// sommati danno sempre log p(x). Il player ottimizza mu e sigma con l'ascesa del gradiente sull'ELBO.

const MODELS = {
  lineare: { f: (z) => 2 * z, s: 0.8, x: 2.5, init: [-1, 1.2], label: 'decoder lineare', tex: 'f(z) = 2z,\\ s = 0.8,\\ x = 2.5' },
  quadratico: { f: (z) => z * z, s: 0.5, x: 2, init: [0.6, 0.8], label: 'decoder f(z) = z²', tex: 'f(z) = z^2,\\ s = 0.5,\\ x = 2' },
};
const N = 1201, ZA = -6, ZB = 6, DZ = (ZB - ZA) / (N - 1);
const ZS = Float64Array.from({ length: N }, (_, i) => ZA + i * DZ);
const LOG2PI = Math.log(2 * Math.PI);
const STEPS = 100, LR = 0.03, CLIP = 0.3;

const lognorm = (v, m, sd) => -0.5 * LOG2PI - Math.log(sd) - ((v - m) ** 2) / (2 * sd * sd);
const clip = (v) => Math.max(-CLIP, Math.min(CLIP, v));
const num = (v) => fmt(Math.abs(v) < 0.005 ? 0 : Math.round(v * 100) / 100, 2);

// log p(x|z) sulla griglia, posterior e log p(x) (per integrazione numerica)
function prepare(M) {
  const logpxz = ZS.map((z) => lognorm(M.x, M.f(z), M.s));
  const joint = ZS.map((z, i) => Math.exp(logpxz[i] + lognorm(z, 0, 1)));
  const px = joint.reduce((a, b) => a + b, 0) * DZ;
  return { logpxz, post: joint.map((v) => v / px), logpx: Math.log(px) };
}

// i due termini dell'ELBO: ricostruzione E_q[log p(x|z)] e KL(q || prior), in forma chiusa
function quantities(P, mu, sd) {
  let rec = 0;
  for (let i = 0; i < N; i++) rec += Math.exp(lognorm(ZS[i], mu, sd)) * P.logpxz[i];
  rec *= DZ;
  const klp = 0.5 * (sd * sd + mu * mu - 1 - 2 * Math.log(sd));
  return { rec, klp, elbo: rec - klp, gap: P.logpx - (rec - klp) };
}

// ascesa del gradiente sull'ELBO rispetto a mu e log sigma (gradiente alle differenze finite)
function optimize(P, mu, sd) {
  const traj = [[mu, sd]];
  let ls = Math.log(sd);
  const f = (a, b) => quantities(P, a, Math.exp(b)).elbo;
  for (let t = 0; t < STEPS; t++) {
    const e = 1e-4;
    const gm = (f(mu + e, ls) - f(mu - e, ls)) / (2 * e);
    const gs = (f(mu, ls + e) - f(mu, ls - e)) / (2 * e);
    mu += clip(LR * gm);
    ls += clip(LR * gs);
    traj.push([mu, Math.exp(ls)]);
  }
  return traj;
}

// geometria: grafico delle densità in alto, retta dei valori in basso
const W = 640, H = 300;
const PX0 = 46, PX1 = 610, PY0 = 26, PY1 = 196, ZMIN = -4, ZMAX = 4, YMAX = 2.3;
const LX0 = 60, LX1 = 600, LY = 262, SPAN = 9;
const xz = (z) => PX0 + ((z - ZMIN) / (ZMAX - ZMIN)) * (PX1 - PX0);
const yp = (p) => PY1 - (Math.min(p, 3 * YMAX) / YMAX) * (PY1 - PY0);

function path(vals, close) {
  let d = '';
  for (let i = 0; i < N; i += 3) {
    const z = ZS[i];
    if (z < ZMIN || z > ZMAX) continue;
    d += `${d ? 'L' : 'M'}${xz(z).toFixed(1)},${yp(vals(i)).toFixed(1)}`;
  }
  return close ? `${d}L${xz(ZMAX)},${PY1}L${xz(ZMIN)},${PY1}Z` : d;
}

export default defineWidget({
  name: 'elbo',
  params: {
    model: { type: 'enum', values: ['lineare', 'quadratico'], default: 'lineare' },
  },

  mount(el, { model }) {
    el.classList.add('w-elbo');
    const st = { m: model, mu: 0, sd: 1 };
    let P = prepare(MODELS[st.m]);
    let traj = [];

    const svg = svgRoot(W, H, { 'aria-label': 'Prior, posterior e distribuzione q, con il valore di ELBO, log p(x) e dello scarto' });
    // assi
    svg.append(
      s('line', { class: 'axis', x1: PX0, x2: PX1, y1: PY1, y2: PY1 }),
      s('text', { class: 'axname', x: PX1 + 12, y: PY1 }, 'z'),
    );
    for (let v = -4; v <= 4; v += 2) {
      svg.append(
        s('line', { class: 'axis', x1: xz(v), x2: xz(v), y1: PY1, y2: PY1 + 4 }),
        s('text', { class: 'tick', x: xz(v), y: PY1 + 16 }, fmt(v)),
      );
    }
    const clipId = `elbo-clip-${Math.random().toString(36).slice(2)}`;
    svg.append(s('clipPath', { id: clipId }, s('rect', { x: PX0, y: PY0 - 6, width: PX1 - PX0, height: PY1 - PY0 + 6 })));
    const gCurves = s('g', { 'clip-path': `url(#${clipId})` });
    const postArea = s('path', { class: 'post-area' });
    const postLine = s('path', { class: 'post-line' });
    const prior = s('path', { class: 'prior', d: path((i) => Math.exp(lognorm(ZS[i], 0, 1)), false) });
    const qArea = s('path', { class: 'q-area' });
    const qLine = s('path', { class: 'q-line' });
    gCurves.append(postArea, postLine, prior, qArea, qLine);
    svg.append(gCurves);

    // legenda
    const legend = [['prior', 'prior p(z)'], ['post-line', 'posterior p(z | x)'], ['q-line', 'q(z)']];
    legend.forEach(([cls, text], j) => {
      const x = PX0 + 10 + j * 150;
      svg.append(
        s('line', { class: cls, x1: x, x2: x + 26, y1: 12, y2: 12 }),
        s('text', { class: 'legend', x: x + 32, y: 12 }, text),
      );
    });

    // retta dei valori: ELBO, log p(x) e lo scarto tra i due
    svg.append(s('line', { class: 'nline', x1: LX0, x2: LX1, y1: LY, y2: LY }));
    const gapSeg = s('line', { class: 'gap', y1: LY, y2: LY });
    const gapText = s('text', { class: 'gap-t', y: LY + 22 });
    const elboDot = s('circle', { class: 'elbo-dot', cy: LY, r: 6 });
    const elboText = s('text', { class: 'val-t elbo-t', y: LY - 13 });
    const pxDot = s('circle', { class: 'px-dot', cy: LY, r: 6 });
    const pxText = s('text', { class: 'val-t', y: LY - 13 });
    const clampMark = s('path', { class: 'clamp', d: `M ${LX0 - 4} ${LY} l 9 -6 v 12 z` });
    svg.append(gapSeg, gapText, pxDot, pxText, elboDot, elboText, clampMark);

    const eq1 = h('div', { class: 'eq-line', 'aria-live': 'polite' });
    const eq2 = h('div', { class: 'eq-line' });
    const note = h('p', { class: 'widget-note' });

    function draw() {
      const { mu, sd } = st;
      const M = MODELS[st.m];
      const Q = quantities(P, mu, sd);
      postArea.setAttribute('d', path((i) => P.post[i], true));
      postLine.setAttribute('d', path((i) => P.post[i], false));
      const q = (i) => Math.exp(lognorm(ZS[i], mu, sd));
      qArea.setAttribute('d', path(q, true));
      qLine.setAttribute('d', path(q, false));

      // la retta va da log p(x) - SPAN a log p(x) + 0.6; un ELBO più basso resta sul bordo, con una freccia
      const lo = P.logpx - SPAN, hi = P.logpx + 0.6;
      const xv = (v) => LX0 + ((Math.max(lo, v) - lo) / (hi - lo)) * (LX1 - LX0);
      const xe = xv(Q.elbo), xp = xv(P.logpx);
      gapSeg.setAttribute('x1', xe);
      gapSeg.setAttribute('x2', xp);
      elboDot.setAttribute('cx', xe);
      pxDot.setAttribute('cx', xp);
      // se i due punti sono vicini, le etichette si spostano ai lati (l'ancora va nello stile, che vince sul CSS)
      const close = xp - xe < 120;
      elboText.setAttribute('x', close ? xe - 8 : xe);
      elboText.style.textAnchor = close ? 'end' : 'middle';
      elboText.textContent = `ELBO = ${num(Q.elbo)}`;
      pxText.setAttribute('x', close ? xp + 8 : xp);
      pxText.style.textAnchor = close ? 'start' : 'middle';
      pxText.textContent = `log p(x) = ${num(P.logpx)}`;
      gapText.setAttribute('x', Math.max(LX0 + 90, (xe + xp) / 2));
      gapText.textContent = `scarto: KL(q ‖ p(z|x)) = ${num(Q.gap)}`;
      clampMark.style.opacity = Q.elbo < lo ? 1 : 0;

      katex.render(`\\log p(x) = ${num(P.logpx)} = \\underbrace{${num(Q.elbo)}}_{\\text{ELBO}} + \\underbrace{${num(Q.gap)}}_{D_{KL}(q \\,\\|\\, p(z \\mid x))}`, eq1, { throwOnError: false });
      katex.render(`\\text{ELBO} = \\underbrace{${num(Q.rec)}}_{\\mathbb{E}_q[\\log p(x \\mid z)]} - \\underbrace{${num(Q.klp)}}_{D_{KL}(q \\,\\|\\, p(z))}, \\qquad q = \\mathcal{N}(${num(mu)},\\ ${num(sd)}^2), \\quad ${M.tex}`, eq2, { throwOnError: false });

      if (st.m === 'lineare') {
        note.textContent = Q.gap < 0.01
          ? 'q coincide con la posterior, che qui è gaussiana: l\'ELBO è uguale a log p(x), e il bound è stretto.'
          : 'log p(x) non dipende da q, quindi massimizzare l\'ELBO rispetto a μ e σ può solo ridurre lo scarto: q si avvicina alla posterior.';
      } else {
        note.textContent = Q.gap < 0.8 && sd < 0.3
          ? 'Una gaussiana non può coprire i due picchi: q se ne prende uno, e lo scarto resta circa log 2 ≈ 0.69, perché q ignora metà della posterior.'
          : 'La posterior ha due picchi, perché z e −z generano lo stesso x (f(z) = z²). Massimizzando l\'ELBO, q cerca la gaussiana più vicina alla posterior.';
      }
    }

    // ---- controlli: modello, media e deviazione standard di q
    const slider = (name, min, max, step, key) => {
      const out = h('output', { class: 'sl-val' });
      const input = h('input', {
        type: 'range', min, max, step, 'aria-label': name,
        oninput: (e) => { st[key] = Number(e.target.value); restart(); },
      });
      const set = (v) => { input.value = v; out.textContent = num(v); };
      return { el: h('label', { class: 'sl' }, [h('span', { class: 'sl-name' }, name), input, out]), set };
    };
    const slMu = slider('media μ', -3, 3, 0.01, 'mu');
    const slSd = slider('dev. std σ', 0.1, 2, 0.01, 'sd');
    const sync = () => { slMu.set(st.mu); slSd.set(st.sd); };

    // il player parte dalla q scelta con gli slider e la ottimizza
    function onStep(n) {
      [st.mu, st.sd] = traj[n];
      sync();
      draw();
    }
    function restart() {
      player.pause();
      traj = optimize(P, st.mu, st.sd);
      player.go(0);
    }
    const models = Object.keys(MODELS);
    const btns = models.map((m) => h('button', {
      type: 'button', class: 'seg-btn', onclick: () => {
        if (st.m === m) return;
        st.m = m;
        btns.forEach((b, i) => b.classList.toggle('on', models[i] === m));
        P = prepare(MODELS[m]);
        [st.mu, st.sd] = MODELS[m].init;
        restart();
      },
    }, MODELS[m].label));
    btns.forEach((b, i) => b.classList.toggle('on', models[i] === st.m));

    [st.mu, st.sd] = MODELS[st.m].init;
    traj = optimize(P, st.mu, st.sd);
    const player = createPlayer({ steps: STEPS + 1, onStep, interval: 120 });
    const controls = h('div', { class: 'controls' }, [h('div', { class: 'seg' }, btns)]);
    const sliders = h('div', { class: 'sliders' }, [slMu.el, slSd.el]);
    const hint = h('p', { class: 'widget-note' }, 'Con gli slider si sceglie la q di partenza; il player la ottimizza, massimizzando l\'ELBO con l\'ascesa del gradiente.');

    el.append(controls, sliders, svg, eq1, eq2, note, player.el, hint);
  },
});
