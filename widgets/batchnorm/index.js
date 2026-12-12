import { defineWidget, h, s, svgRoot, createPlayer, fmt } from 'texweb/client';
import './style.css';

// batch normalization di un mini-batch, un passo alla volta:
// valori di partenza, centratura, normalizzazione, scale and shift

const LO = -10, HI = 16; // estremi della retta
const EPS = 1e-5;
const JITTER = [0, -9, 9];

function stats(xs) {
  const mu = xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = xs.reduce((a, b) => a + (b - mu) ** 2, 0) / xs.length;
  return { mu, sd: Math.sqrt(v) };
}

// un mini-batch casuale, con media e scala diverse da quello di partenza
function randomBatch(m) {
  const c = Math.random() * 9;
  const spread = 0.6 + Math.random() * 1.6;
  return Array.from({ length: m }, () => Math.round((c + spread * (Math.random() * 4 - 2)) * 10) / 10).sort((a, b) => a - b);
}

export default defineWidget({
  name: 'batchnorm',
  params: {
    x: { type: 'list', default: [2, 4, 5, 6, 7, 8, 10, 14] },
    gamma: { type: 'number', default: 2, min: 0, max: 2.5 },
    beta: { type: 'number', default: 1, min: -3, max: 8 },
    interval: { type: 'number', default: 2200, min: 300 },
  },

  mount(el, { x: x0, gamma: g0, beta: b0, interval }) {
    el.classList.add('w-bn');
    let xs = x0.map(Number).sort((a, b) => a - b), gamma = g0, beta = b0;

    const W = 520, H = 150, Y = 84;
    const X = (v) => 24 + ((Math.max(LO, Math.min(HI, v)) - LO) / (HI - LO)) * (W - 48);
    const svg = svgRoot(W, H, { 'aria-label': 'Batch normalization di un mini-batch, un passo alla volta' });

    svg.append(s('line', { x1: X(LO), x2: X(HI), y1: Y, y2: Y, class: 'axis' }));
    for (let t = LO; t <= HI; t += 2) {
      svg.append(s('line', { x1: X(t), x2: X(t), y1: Y - 3, y2: Y + 3, class: 'axis' }));
      svg.append(s('text', { x: X(t), y: Y + 16, class: 'ticklbl' }, fmt(t)));
    }

    // intervallo da mu - sigma a mu + sigma
    const band = s('rect', { x: 0, y: Y - 37, width: 1, height: 2, class: 'band mv' });
    const endL = s('g', { class: 'mv' }, s('line', { x1: 0, x2: 0, y1: Y - 42, y2: Y - 30, class: 'band-end' }));
    const endR = s('g', { class: 'mv' }, s('line', { x1: 0, x2: 0, y1: Y - 42, y2: Y - 30, class: 'band-end' }));
    const sigLbl = s('g', { class: 'mv' }, s('text', { x: 0, y: Y - 47, class: 'lbl' }, 'μ ± σ'));
    // media
    const muG = s('g', { class: 'mv' }, [
      s('line', { x1: 0, x2: 0, y1: Y - 22, y2: Y + 6, class: 'mu' }),
      s('text', { x: 0, y: Y + 32, class: 'lbl mulbl' }, 'μ'),
    ]);
    svg.append(band, endL, endR, sigLbl, muG);

    let pts = [];
    const ptsG = s('g');
    svg.append(ptsG);
    function buildPoints() {
      ptsG.replaceChildren();
      pts = xs.map((_, i) => {
        // valori vicini su altezze diverse, così i punti non si coprono quando si stringono
        const g = s('g', { class: 'pt mv' }, s('circle', { cx: 0, cy: Y + JITTER[i % 3], r: 5 }));
        ptsG.append(g);
        return g;
      });
    }

    const stepLbl = s('text', { x: 4, y: 16, class: 'steplbl' });
    svg.append(stepLbl);
    const status = h('p', { class: 'widget-note bn-status', 'aria-live': 'polite' });

    const move = (g, v) => { g.style.transform = `translate(${X(v)}px, 0px)`; };
    const TITLES = ['1. Il mini-batch', '2. Centratura', '3. Normalizzazione', '4. Scale and shift'];

    function draw(n) {
      const { mu, sd } = stats(xs);
      const den = Math.sqrt(sd * sd + EPS);
      const xhat = xs.map((v) => (v - mu) / den);
      const [vals, m, sp] = [
        [xs, mu, sd],
        [xs.map((v) => v - mu), 0, sd],
        [xhat, 0, sd / den],
        [xhat.map((v) => gamma * v + beta), beta, (gamma * sd) / den],
      ][n];

      vals.forEach((v, i) => move(pts[i], v));
      move(muG, m);
      move(sigLbl, m);
      move(endL, m - sp);
      move(endR, m + sp);
      band.style.transform = `translate(${X(m - sp)}px, 0px) scaleX(${Math.max(0.001, X(m + sp) - X(m - sp))})`;
      stepLbl.textContent = TITLES[n];

      status.textContent = [
        `Il mini-batch contiene ${xs.length} valori dell'attivazione x. La media è μ = ${fmt(mu, 2)} (in rosso) e la deviazione standard è σ = ${fmt(sd, 2)}.`,
        `Sottraiamo la media a ogni valore: ora i valori sono centrati in 0, ma sono sparsi come prima (σ = ${fmt(sd, 2)}).`,
        `Dividiamo per √(σ² + ε) ≈ ${fmt(den, 2)}: ora i valori hanno media 0 e deviazione standard 1, qualunque fosse la scala di partenza.`,
        `Scale and shift: y = γ x̂ + β, con γ = ${fmt(gamma, 2)} e β = ${fmt(beta, 2)}. La media diventa β e la deviazione standard γ.`,
      ][n];
    }

    buildPoints();
    const player = createPlayer({ steps: 4, onStep: draw, interval });

    const slider = (name, label, min, max, get, set) => {
      const out = h('output', { class: 'sl-val' }, fmt(get(), 2));
      return h('label', { class: 'sl' }, [
        h('span', { class: 'sl-name' }, name),
        h('input', {
          type: 'range', min, max, step: 0.1, value: get(), 'aria-label': label,
          oninput: (e) => { set(Number(e.target.value)); out.textContent = fmt(get(), 2); player.pause(); player.go(3); },
        }),
        out,
      ]);
    };

    const newBatch = h('button', {
      type: 'button', class: 'bn-new',
      onclick: () => { xs = randomBatch(xs.length); buildPoints(); player.pause(); player.go(0); },
    }, 'nuovo mini-batch');

    el.append(
      h('div', { class: 'sliders' }, [
        slider('γ', 'gamma', 0, 2.5, () => gamma, (v) => { gamma = v; }),
        slider('β', 'beta', -3, 8, () => beta, (v) => { beta = v; }),
        newBatch,
      ]),
      svg, status, player.el,
    );
  },
});
