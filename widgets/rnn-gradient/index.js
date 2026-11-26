import katex from 'katex';
import { createPlayer, defineWidget, h, s, svgRoot } from 'texweb/client';
import { T, rnnGrad, lstmGrad } from './model.js';
import './style.css';

// La norma del gradiente che torna indietro nel tempo, da L_T fino a h_0, in scala logaritmica.
// In alto una striscia di celle (una per passo) colorata in base alla norma: sbiadisce con il vanishing
// e diventa rossa con l'exploding. Sotto lo stesso dato come curva. Il modello è in model.js.

const W = 640, X0 = 84, X1 = 628, ROW = 18, LMAX = 6, LMIN = -10;
const cw = (X1 - X0) / (T + 1);
const xk = (k) => X0 + cw * (k + 0.5);

// numero in notazione scientifica per il testo delle note: 8.9·10⁻⁵
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
function sciText(v) {
  const e = Math.floor(Math.log10(v));
  if (e >= -2 && e <= 2) return String(Number(v.toPrecision(2)));
  return `${(v / 10 ** e).toFixed(1)}·10${[...String(e)].map((c) => SUP[c]).join('')}`;
}

// numero in notazione scientifica, per KaTeX
function sci(v) {
  if (!(v > 0)) return '0';
  const e = Math.floor(Math.log10(v));
  if (e >= -2 && e <= 2) return Number(v.toPrecision(2)).toString();
  const m = v / 10 ** e;
  return `${m.toFixed(1)} \\cdot 10^{${e}}`;
}

export default defineWidget({
  name: 'rnn-gradient',
  params: {
    lstm: { type: 'boolean', default: false },
    sigma: { type: 'number', default: 0.9, min: 0.5, max: 1.5 },
    act: { type: 'enum', values: ['lineare', 'tanh'], default: 'lineare' },
    f: { type: 'number', default: 0.99, min: 0.8, max: 1 },
  },

  mount(el, { lstm, sigma, act, f }) {
    el.classList.add('w-rgrad');
    const st = { sigma, act, f, n: 0 };
    let rnn = rnnGrad(st.sigma, st.act), cs = lstmGrad(st.f);

    // geometria: le strisce in alto, il grafico sotto
    const Y_TOP = 26, rows = lstm ? 2 : 1;
    const PY0 = Y_TOP + rows * (ROW + 8) + 22, PY1 = PY0 + 190, H = PY1 + 44;
    const yv = (v) => {
      const l = Math.max(LMIN, Math.min(LMAX, Math.log10(Math.max(v, 1e-300))));
      return PY0 + ((LMAX - l) / (LMAX - LMIN)) * (PY1 - PY0);
    };

    const svg = svgRoot(W, H, { 'aria-label': 'Norma del gradiente che torna indietro nel tempo in una RNN' });

    // strisce: una cella per ogni passo k = 0, ..., T
    // testo SVG con un pedice: ['RNN, h', 'k'] diventa «RNN, h» con pedice «k»
    const sub = ([base, idx], attrs) => s('text', attrs, [base, s('tspan', { class: 'ix', dy: 4 }, idx)]);
    function strip(y, label, cls) {
      svg.append(sub(label, { class: 'rowlab', x: X0 - 8, y: y + ROW / 2 }));
      return Array.from({ length: T + 1 }, (_, k) => {
        const r = s('rect', { class: `cell-g ${cls}`, x: X0 + cw * k + 0.8, y, width: cw - 1.6, height: ROW, rx: 2 });
        svg.append(r);
        return r;
      });
    }
    svg.append(sub(['ℒ', 'T'], { class: 'loss-lab', x: xk(T), y: Y_TOP - 10 }));
    const rnnCells = strip(Y_TOP, lstm ? ['RNN, h', 'k'] : ['h', 'k'], 'rnn');
    const lstmCells = lstm ? strip(Y_TOP + ROW + 8, ['LSTM, c', 'k'], 'lstm') : [];

    // assi del grafico
    for (const e of [6, 3, 0, -3, -6, -9]) {
      const label = e === 0 ? '1' : ['10', s('tspan', { class: 'ex', dy: -5 }, String(e).replace('-', '−'))];
      svg.append(
        s('line', { class: e === 0 ? 'one' : 'grid', x1: X0, x2: X1, y1: yv(10 ** e), y2: yv(10 ** e) }),
        s('text', { class: 'tick l', x: X0 - 8, y: yv(10 ** e) }, label),
      );
    }
    for (const k of [0, 10, 20, 30, 40]) {
      svg.append(
        s('line', { class: 'axis', x1: xk(k), x2: xk(k), y1: PY1, y2: PY1 + 4 }),
        s('text', { class: 'tick', x: xk(k), y: PY1 + 16 }, String(k)),
      );
    }
    svg.append(
      s('line', { class: 'axis', x1: X0, x2: X1, y1: PY1, y2: PY1 }),
      s('text', { class: 'axlab', x: (X0 + X1) / 2, y: PY1 + 36 }, 'passo k (il gradiente parte dalla loss, in k = T = 40, e torna verso sinistra)'),
    );
    const pRnn = s('path', { class: 'curve rnn' });
    const pLstm = s('path', { class: 'curve lstm' });
    const dRnn = s('circle', { class: 'dot rnn', r: 4.5 });
    const dLstm = s('circle', { class: 'dot lstm', r: 4.5 });
    svg.append(pRnn, dRnn);
    if (lstm) svg.append(pLstm, dLstm);

    const eq = h('div', { class: 'eq-line', 'aria-live': 'polite' });
    const note = h('p', { class: 'widget-note' });

    // colore di una cella: sbiadisce sotto 1, diventa rosso sopra 1
    function paint(rect, v, base) {
      if (v == null) { rect.style.fill = ''; rect.classList.add('empty'); return; }
      rect.classList.remove('empty');
      const l = Math.log10(v);
      rect.style.fill = l <= 0
        ? `color-mix(in oklab, var(${base}) ${Math.max(0, 85 * (1 + l / 4)).toFixed(0)}%, var(--surface))`
        : `color-mix(in oklab, var(--hot) ${Math.min(100, l * 25).toFixed(0)}%, var(${base}))`;
    }

    const pathFor = (vals, kMin) => {
      let d = '';
      for (let k = T; k >= kMin; k--) d += `${d ? 'L' : 'M'}${xk(k).toFixed(1)},${yv(vals[k]).toFixed(1)}`;
      return d;
    };

    function describe() {
      const last = rnn[0];
      if (lstm) {
        return `Lungo il cell state ogni passo moltiplica il gradiente solo per f = ${st.f.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}: dopo 40 passi ne resta f⁴⁰ ≈ ${Number(cs[0].toPrecision(2))}. `
          + `Nella vanilla RNN (${st.act}, σₘₐₓ = ${st.sigma.toFixed(2)}) resta ${sciText(last)}.`;
      }
      const sg = st.sigma.toFixed(2);
      if (st.act === 'lineare') {
        if (Math.abs(st.sigma - 1) < 0.005) return 'Con σₘₐₓ = 1 la RNN lineare conserva la norma del gradiente: è il confine tra vanishing ed exploding.';
        return st.sigma < 1
          ? `Ogni passo all'indietro moltiplica la norma per σₘₐₓ = ${sg}: dopo 40 passi resta σₘₐₓ⁴⁰ ≈ ${sciText(last)}, ovvero vanishing.`
          : `Ogni passo all'indietro moltiplica la norma per σₘₐₓ = ${sg}: dopo 40 passi è moltiplicata per σₘₐₓ⁴⁰ ≈ ${last < 1000 ? Math.round(last) : sciText(last)}, ovvero exploding.`;
      }
      if (last < 0.1) return `Con la tanh ogni passo moltiplica anche per le derivate Dⱼ, che non superano 1: con σₘₐₓ = ${sg} la saturazione fa sparire il gradiente (${sciText(last)} dopo 40 passi).`;
      if (last > 10) return `Con σₘₐₓ = ${sg} il gradiente cresce anche con la tanh: la saturazione non basta a compensare l'amplificazione di Wₕₕ.`;
      return `Con la tanh e σₘₐₓ = ${sg}, la saturazione compensa circa l'amplificazione di Wₕₕ, e la norma resta dello stesso ordine di grandezza.`;
    }

    function draw() {
      const kMin = T - st.n;
      rnnCells.forEach((r, k) => paint(r, k >= kMin ? rnn[k] : null, '--accent-soft'));
      lstmCells.forEach((r, k) => paint(r, k >= kMin ? cs[k] : null, '--lemma'));
      pRnn.setAttribute('d', pathFor(rnn, kMin));
      dRnn.setAttribute('cx', xk(kMin));
      dRnn.setAttribute('cy', yv(rnn[kMin]));
      if (lstm) {
        pLstm.setAttribute('d', pathFor(cs, kMin));
        dLstm.setAttribute('cx', xk(kMin));
        dLstm.setAttribute('cy', yv(cs[kMin]));
      }
      let tex = `k = ${kMin}: \\quad \\left\\| \\frac{\\partial \\mathcal{L}_T}{\\partial h_{${kMin}}} \\right\\| = ${sci(rnn[kMin])}`;
      if (lstm) tex += `, \\qquad \\left\\| \\frac{\\partial \\mathcal{L}_T}{\\partial c_{${kMin}}} \\right\\| = ${sci(cs[kMin])}`;
      katex.render(tex, eq, { throwOnError: false });
      note.textContent = describe();
    }

    const recompute = () => { rnn = rnnGrad(st.sigma, st.act); cs = lstmGrad(st.f); draw(); };

    // ---- controlli
    const acts = [['lineare', 'RNN lineare'], ['tanh', 'RNN con tanh']];
    const btns = acts.map(([id, text]) => h('button', {
      type: 'button', class: 'seg-btn', onclick: () => {
        st.act = id;
        btns.forEach((b, i) => b.classList.toggle('on', acts[i][0] === id));
        recompute();
      },
    }, text));
    btns.forEach((b, i) => b.classList.toggle('on', acts[i][0] === st.act));

    const slider = (name, aria, min, max, step, key, digits) => {
      const out = h('output', { class: 'sl-val' }, st[key].toFixed(digits));
      return h('label', { class: 'sl' }, [
        h('span', { class: 'sl-name' }, name),
        h('input', {
          type: 'range', min, max, step, value: st[key], 'aria-label': aria,
          oninput: (e) => { st[key] = Number(e.target.value); out.textContent = st[key].toFixed(digits); recompute(); },
        }),
        out,
      ]);
    };

    const player = createPlayer({ steps: T + 1, onStep: (n) => { st.n = n; draw(); }, interval: 110, loopPause: 2600 });
    const sliders = h('div', { class: 'sliders' }, [
      slider(['σ', h('sub', {}, 'max'), ' di W', h('sub', {}, 'hh')], 'valore singolare massimo di W_hh', 0.5, 1.5, 0.01, 'sigma', 2),
      lstm ? slider('forget gate f', 'forget gate f', 0.8, 1, 0.005, 'f', 3) : null,
    ]);
    const hint = h('p', { class: 'widget-note' }, lstm
      ? 'Gli slider cambiano σₘₐₓ per la vanilla RNN e il valore dei forget gate per la LSTM. Il player mostra il gradiente che torna indietro un passo alla volta.'
      : 'Lo slider cambia σₘₐₓ, il valore singolare massimo di Wₕₕ. Il player mostra il gradiente che torna indietro un passo alla volta.');
    el.append(h('div', { class: 'controls' }, [h('div', { class: 'seg' }, btns)]), sliders, svg, eq, note, player.el, hint);
  },
});
