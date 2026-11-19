import katex from 'katex';
import { createPlayer, defineWidget, h, s, svgRoot, fmt } from 'texweb/client';
import './style.css';

// GAN in una dimensione: p_data = N(2, 0.6^2), generatore G(z) = m + s z (quindi p_G = N(m, s^2)),
// discriminatore D(x) = sigmoide(a u^2 + b u + c) con u = (x - 1)/2.5, che può rappresentare esattamente
// il discriminatore ottimo. Ogni iterazione fa K passi di ascesa del gradiente su D e uno di discesa su G;
// i valori attesi si calcolano su delle griglie, senza campionare, quindi il training è deterministico.

const MU_D = 2, S_D = 0.6, U0 = 1, US = 2.5;
const K = 30, LD = 3, LG = 0.02, ITERS = 150, CLIP_D = 1, CLIP_G = 0.5;
const npdf = (x, m, sd) => Math.exp(-((x - m) ** 2) / (2 * sd * sd)) / (Math.sqrt(2 * Math.PI) * sd);
const sig = (v) => 1 / (1 + Math.exp(-v));
const clip = (v, c) => Math.max(-c, Math.min(c, v));
const grid = (a, b, n) => Float64Array.from({ length: n }, (_, i) => a + (i * (b - a)) / (n - 1));

const XS = grid(-6, 8, 701), DX = XS[1] - XS[0];
const UX = XS.map((x) => (x - U0) / US);
const WX = XS.map((x) => npdf(x, MU_D, S_D) * DX);
const ZS = grid(-5, 5, 401), DZ = ZS[1] - ZS[0];
const WZ = ZS.map((z) => npdf(z, 0, 1) * DZ);
const LOG4 = Math.log(4);

// parametri (a, b, c) del discriminatore ottimo: il logit è log p_data - log p_G, scritto in u
function dStar(m, sd) {
  const A = -1 / (2 * S_D * S_D) + 1 / (2 * sd * sd);
  const B = MU_D / (S_D * S_D) - m / (sd * sd);
  const C = Math.log(sd / S_D) - (MU_D * MU_D) / (2 * S_D * S_D) + (m * m) / (2 * sd * sd);
  return [A * US * US, 2 * A * U0 * US + B * US, A * U0 * U0 + B * U0 + C];
}

// V(G, D*) = 2 JSD(p_data, p_G) - log 4, per integrazione numerica
function vStar(m, sd) {
  let v = 0;
  for (let i = 0; i < XS.length; i++) {
    const pd = npdf(XS[i], MU_D, S_D), pg = npdf(XS[i], m, sd), t = pd + pg;
    if (pd > 0) v += pd * Math.log(pd / t);
    if (pg > 0) v += pg * Math.log(pg / t);
  }
  return v * DX;
}

function train(m, sd, nonsat) {
  let th = dStar(m, sd);
  const traj = [[m, sd, ...th]];
  for (let it = 0; it < ITERS; it++) {
    for (let k = 0; k < K; k++) {
      const [a, b, c] = th;
      let g0 = 0, g1 = 0, g2 = 0;
      for (let i = 0; i < XS.length; i++) {
        const u = UX[i], w = WX[i] * (1 - sig(a * u * u + b * u + c));
        g0 += w * u * u; g1 += w * u; g2 += w;
      }
      for (let j = 0; j < ZS.length; j++) {
        const u = (m + sd * ZS[j] - U0) / US, w = WZ[j] * sig(a * u * u + b * u + c);
        g0 -= w * u * u; g1 -= w * u; g2 -= w;
      }
      th = [a + clip(LD * g0, CLIP_D), b + clip(LD * g1, CLIP_D), c + clip(LD * g2, CLIP_D)];
    }
    // passo sul generatore: la loss non saturante pesa con (1 - D), quella originale con D
    const [a, b, c] = th;
    let gm = 0, gs = 0;
    for (let j = 0; j < ZS.length; j++) {
      const u = (m + sd * ZS[j] - U0) / US, d = sig(a * u * u + b * u + c);
      const w = WZ[j] * (nonsat ? 1 - d : d) * ((2 * a * u + b) / US);
      gm += w; gs += w * ZS[j];
    }
    m += clip(LG * gm, CLIP_G);
    sd = Math.max(0.05, sd + clip(LG * gs, CLIP_G));
    traj.push([m, sd, ...th]);
  }
  return traj.map((r) => [...r, vStar(r[0], r[1])]);
}

// geometria: densità e discriminatore in alto, valore del gioco lungo il training in basso
const W = 640, H = 236, X0 = 56, X1 = 590, XMIN = -4.5, XMAX = 5.5, Y0 = 30, Y1 = 200, PMAX = 1.4;
const xs = (x) => X0 + ((x - XMIN) / (XMAX - XMIN)) * (X1 - X0);
const yp = (p) => Y1 - (Math.min(p, 3 * PMAX) / PMAX) * (Y1 - Y0);
const yd = (d) => Y1 - d * (Y1 - Y0 - 16);
const HV = 112, VX0 = 56, VX1 = 590, VY0 = 14, VY1 = 86, VMIN = -1.5;
const vx = (t) => VX0 + (t / ITERS) * (VX1 - VX0);
const vy = (v) => VY0 + (Math.min(0, v) / VMIN) * (VY1 - VY0);
const PLOT = grid(XMIN, XMAX, 251);
const num = (v) => fmt(Math.abs(v) < 0.005 ? 0 : Math.round(v * 100) / 100, 2);

function curve(f, yf, close) {
  let d = '';
  for (const x of PLOT) d += `${d ? 'L' : 'M'}${xs(x).toFixed(1)},${yf(f(x)).toFixed(1)}`;
  return close ? `${d}L${xs(XMAX)},${Y1}L${xs(XMIN)},${Y1}Z` : d;
}

export default defineWidget({
  name: 'gan1d',
  params: {
    loss: { type: 'enum', values: ['nonsat', 'originale'], default: 'nonsat' },
  },

  mount(el, { loss }) {
    el.classList.add('w-gan1d');
    const st = { loss, m0: -1.5, s0: 1, t: 0 };
    let traj = train(st.m0, st.s0, st.loss === 'nonsat');

    // ---- densità e discriminatore
    const svg = svgRoot(W, H, { 'aria-label': 'Distribuzione dei dati, distribuzione del generatore e discriminatore durante il training' });
    svg.append(s('line', { class: 'axis', x1: X0, x2: X1, y1: Y1, y2: Y1 }), s('text', { class: 'axname', x: X1 - 14, y: Y1 + 16 }, 'x'));
    for (let v = -4; v <= 5; v += 2) {
      svg.append(s('line', { class: 'axis', x1: xs(v), x2: xs(v), y1: Y1, y2: Y1 + 4 }), s('text', { class: 'tick', x: xs(v), y: Y1 + 16 }, fmt(v)));
    }
    // asse di D a destra: 0, 1/2, 1
    svg.append(s('line', { class: 'axis', x1: X1, x2: X1, y1: yd(1), y2: Y1 }));
    [[0, '0'], [0.5, '½'], [1, '1']].forEach(([v, t]) => {
      svg.append(s('line', { class: 'axis', x1: X1, x2: X1 + 4, y1: yd(v), y2: yd(v) }), s('text', { class: 'tick d', x: X1 + 8, y: yd(v) }, t));
    });
    svg.append(s('text', { class: 'tick d', x: X1 + 8, y: yd(1) - 16 }, 'D(x)'));
    svg.append(s('line', { class: 'half', x1: X0, x2: X1, y1: yd(0.5), y2: yd(0.5) }));
    const data = s('path', { class: 'pdata', d: curve((x) => npdf(x, MU_D, S_D), yp, true) });
    const dataLine = s('path', { class: 'pdata-line', d: curve((x) => npdf(x, MU_D, S_D), yp, false) });
    const gen = s('path', { class: 'pg' });
    const genLine = s('path', { class: 'pg-line' });
    const disc = s('path', { class: 'disc' });
    const clipId = `gan1d-clip-${Math.random().toString(36).slice(2)}`;
    svg.append(s('clipPath', { id: clipId }, s('rect', { x: X0, y: Y0 - 8, width: X1 - X0, height: Y1 - Y0 + 8 })));
    svg.append(s('g', { 'clip-path': `url(#${clipId})` }, [data, dataLine, gen, genLine, disc]));
    [['pdata-line', 'p_data'], ['pg-line', 'p_G'], ['disc', 'discriminatore D(x)']].forEach(([cls, text], j) => {
      const x = X0 + 6 + j * 120;
      svg.append(s('line', { class: cls, x1: x, x2: x + 24, y1: 12, y2: 12 }), s('text', { class: 'legend', x: x + 30, y: 12 }, text));
    });

    // ---- valore del gioco con il discriminatore ottimo, iterazione per iterazione
    const vsvg = svgRoot(W, HV, { class: 'fig-svg vplot', 'aria-label': 'Valore del gioco con il discriminatore ottimo durante il training' });
    vsvg.append(
      s('line', { class: 'axis', x1: VX0, x2: VX1, y1: VY0, y2: VY0 }),
      s('line', { class: 'axis', x1: VX0, x2: VX0, y1: VY0, y2: VY1 + 4 }),
      s('line', { class: 'half', x1: VX0, x2: VX1, y1: vy(-LOG4), y2: vy(-LOG4) }),
      s('text', { class: 'tick d', x: VX1 + 6, y: vy(-LOG4) }, '−log 4'),
      s('text', { class: 'tick d', x: VX1 + 6, y: VY0 }, '0'),
      s('text', { class: 'vlabel', x: VX0, y: VY1 + 22 }, 'V(G, D*) = 2 JSD(p_data, p_G) − log 4, lungo le iterazioni'),
    );
    const vAll = s('path', { class: 'v-all' });
    const vDone = s('path', { class: 'v-done' });
    const vDot = s('circle', { class: 'v-dot', r: 4.5 });
    vsvg.append(vAll, vDone, vDot);

    const eq = h('div', { class: 'eq-line', 'aria-live': 'polite' });
    const note = h('p', { class: 'widget-note' });

    const vPath = (n) => traj.slice(0, n + 1).map((r, t) => `${t ? 'L' : 'M'}${vx(t).toFixed(1)},${vy(r[5]).toFixed(1)}`).join('');

    function draw() {
      const n = st.t;
      const [m, sd, a, b, c, v] = traj[n];
      gen.setAttribute('d', curve((x) => npdf(x, m, sd), yp, true));
      genLine.setAttribute('d', curve((x) => npdf(x, m, sd), yp, false));
      disc.setAttribute('d', curve((x) => { const u = (x - U0) / US; return sig(a * u * u + b * u + c); }, yd, false));
      vAll.setAttribute('d', vPath(ITERS));
      vDone.setAttribute('d', vPath(n));
      vDot.setAttribute('cx', vx(n));
      vDot.setAttribute('cy', vy(v));

      katex.render(`t = ${n}, \\quad p_G = \\mathcal{N}(${num(m)},\\ ${num(sd)}^2), \\quad V(G, D^*_G) = ${num(v)}`, eq, { throwOnError: false });

      if (n === 0) note.textContent = 'All\'inizio D è il discriminatore ottimo per questo generatore: vale circa 1 dove ci sono i dati veri e circa 0 dove ci sono i campioni generati.';
      else if (v < -1.38) note.textContent = 'p_G coincide con p_data e D(x) = ½ ovunque: il discriminatore non può fare meglio che tirare a indovinare, e il gioco ha raggiunto il minimo, −log 4.';
      else if (st.loss === 'originale') note.textContent = 'Con la loss originale il generatore riceve gradienti quasi nulli, perché D(G(z)) è vicino a 0, dove log(1 − D) è piatta: si muove molto lentamente.';
      else if (sd < 0.3) note.textContent = 'Il generatore si è concentrato in una zona stretta: il discriminatore impara a riconoscerla (D è basso proprio lì) e lo costringe ad allargarsi. È una versione in piccolo del mode collapse.';
      else note.textContent = 'A ogni iterazione il discriminatore fa 30 passi di ascesa del gradiente e il generatore uno di discesa: p_G si sposta verso p_data, e D si appiattisce.';
    }

    // ---- controlli: loss del generatore e p_G di partenza
    function retrain() {
      player.pause();
      traj = train(st.m0, st.s0, st.loss === 'nonsat');
      player.go(0);
    }
    const losses = [['nonsat', 'loss non saturante'], ['originale', 'loss originale']];
    const btns = losses.map(([id, text]) => h('button', {
      type: 'button', class: 'seg-btn', onclick: () => {
        if (st.loss === id) return;
        st.loss = id;
        btns.forEach((bt, i) => bt.classList.toggle('on', losses[i][0] === id));
        retrain();
      },
    }, text));
    btns.forEach((bt, i) => bt.classList.toggle('on', losses[i][0] === st.loss));

    // durante il trascinamento si mostra subito il discriminatore ottimo, il training si ricalcola al rilascio
    const slider = (name, min, max, step, key) => {
      const out = h('output', { class: 'sl-val' }, num(st[key]));
      const preview = () => {
        player.pause();
        st.t = 0;
        traj = [[st.m0, st.s0, ...dStar(st.m0, st.s0), vStar(st.m0, st.s0)]];
        draw();
      };
      const input = h('input', {
        type: 'range', min, max, step, value: st[key], 'aria-label': name,
        oninput: (e) => { st[key] = Number(e.target.value); out.textContent = num(st[key]); preview(); },
        onchange: () => retrain(),
      });
      return h('label', { class: 'sl' }, [h('span', { class: 'sl-name' }, name), input, out]);
    };

    const player = createPlayer({ steps: ITERS + 1, onStep: (n) => { st.t = n; draw(); }, interval: 90 });
    const controls = h('div', { class: 'controls' }, [h('div', { class: 'seg' }, btns)]);
    const sliders = h('div', { class: 'sliders' }, [
      slider('media iniziale di p_G', -4, 4, 0.1, 'm0'),
      slider('dev. std iniziale', 0.2, 2, 0.05, 's0'),
    ]);
    const hint = h('p', { class: 'widget-note' }, 'Con gli slider si sceglie la p_G di partenza, e si vede il discriminatore ottimo per quel generatore; il player mostra poi il training.');

    el.append(controls, sliders, svg, eq, vsvg, note, player.el, hint);
  },
});
