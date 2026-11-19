import katex from 'katex';
import { defineWidget, h, s, svgRoot, shade, fmt } from 'texweb/client';
import DATA from './data.js';
import './style.css';

// spazio latente 2D di un autoencoder e di un VAE addestrati sulle cifre 8x8 del dataset digits:
// trascinando il punto z si vede la cifra che il decoder genera da quel codice. I dieci campioni
// dalla prior N(0, I) (le croci) mostrano che con l'autoencoder la prior copre solo un angolo
// dello spazio latente, mentre con il VAE i codici riempiono proprio la regione della prior.

const COLORS = ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7', '#9C755F', '#BAB0AC'];
const RANGE = { ae: { lox: -33, loy: -18, span: 39 }, vae: { lox: -3.4, loy: -3.4, span: 6.8 } };
const TICKS = { ae: [-30, -20, -10, 0, 10, 20], vae: [-3, -2, -1, 0, 1, 2, 3] };
const NAME = { ae: 'autoencoder', vae: 'VAE' };
const NS = 10;

// riquadro dello spazio latente (px, py, lato) e cifra decodificata (dx, dy, lato della cella):
// affiancati, oppure uno sotto l'altro quando il widget è stretto
const LAYOUT = {
  wide: { w: 640, h: 352, px: 52, py: 12, size: 300, dx: 430, dy: 52, cell: 18, lx: 382, ly: 252 },
  narrow: { w: 360, h: 580, px: 46, py: 12, size: 300, dx: 112, dy: 378, cell: 17, lx: 66, ly: 540 },
};
const NARROW = 520;

// il decoder: z (2) -> tanh (64) -> sigmoide (64 pixel)
function decoder({ W1, b1, W2, b2 }) {
  return (z) => {
    const hid = W1.map((w, i) => Math.tanh(w[0] * z[0] + w[1] * z[1] + b1[i]));
    return W2.map((w, i) => 1 / (1 + Math.exp(-w.reduce((a, wj, j) => a + wj * hid[j], b2[i]))));
  };
}

// un campione da N(0, 1) con il metodo di Box-Muller
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const num = (v) => fmt(Math.round(v * 100) / 100, 2);

export default defineWidget({
  name: 'latent-space',
  params: {
    model: { type: 'enum', values: ['ae', 'vae'], default: 'vae' },
  },

  mount(el, { model }) {
    el.classList.add('w-lat');
    const pick = () => (el.clientWidth > 0 && el.clientWidth < NARROW ? 'narrow' : 'wide');
    const dec = { ae: decoder(DATA.ae), vae: decoder(DATA.vae) };
    const st = { m: model, z: [0, 0], samples: DATA.samples.map((p) => [...p]), layout: pick() };

    const svg = svgRoot(LAYOUT.wide.w, LAYOUT.wide.h, {
      tabindex: 0, 'aria-label': 'Spazio latente 2D: trascinando il punto z si vede la cifra generata dal decoder',
    });
    const eq = h('div', { class: 'eq-line', 'aria-live': 'polite' });
    const note = h('p', { class: 'widget-note' });

    // elementi ricostruiti a ogni cambio di modello o di layout
    let L, R, toPx, fromPx, digitCells, marker, sampleMarks, hit;

    function build() {
      svg.replaceChildren();
      L = LAYOUT[st.layout];
      R = RANGE[st.m];
      svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
      svg.style.maxWidth = `${Math.round(L.w * 1.4)}px`;
      const k = L.size / R.span;
      toPx = ([a, b]) => [L.px + (a - R.lox) * k, L.py + L.size - (b - R.loy) * k];
      fromPx = (x, y) => [R.lox + (x - L.px) / k, R.loy + (L.py + L.size - y) / k];

      // riquadro, assi per l'origine e tacche
      const [ox, oy] = toPx([0, 0]);
      svg.append(
        s('rect', { class: 'frame', x: L.px, y: L.py, width: L.size, height: L.size }),
        s('line', { class: 'axis', x1: L.px, x2: L.px + L.size, y1: oy, y2: oy }),
        s('line', { class: 'axis', x1: ox, x2: ox, y1: L.py, y2: L.py + L.size }),
      );
      for (const v of TICKS[st.m]) {
        const [tx, ty] = toPx([v, v]);
        if (tx >= L.px && tx <= L.px + L.size) svg.append(s('text', { class: 'tick', x: tx, y: L.py + L.size + 14 }, fmt(v)));
        if (ty >= L.py && ty <= L.py + L.size) svg.append(s('text', { class: 'tick ty', x: L.px - 6, y: ty }, fmt(v)));
      }
      svg.append(
        s('text', { class: 'axname', x: L.px + L.size / 2, y: L.py + L.size + 30 }, 'z₁'),
        s('text', { class: 'axname', x: L.px - 34, y: L.py + L.size / 2 }, 'z₂'),
      );

      // codici del training set: per il VAE anche l'ellisse di q(z|x), con raggi pari alle deviazioni standard
      const codes = DATA[st.m].codes;
      const clip = `lat-clip-${Math.random().toString(36).slice(2)}`;
      svg.append(s('clipPath', { id: clip }, s('rect', { x: L.px, y: L.py, width: L.size, height: L.size })));
      const gPts = s('g', { 'clip-path': `url(#${clip})` });
      if (st.m === 'vae') {
        codes.forEach((c, i) => {
          const [x, y] = toPx(c);
          gPts.append(s('ellipse', { class: 'post', cx: x, cy: y, rx: DATA.vae.sd[i][0] * k, ry: DATA.vae.sd[i][1] * k, fill: COLORS[DATA.y[i]] }));
        });
      }
      codes.forEach((c, i) => {
        const [x, y] = toPx(c);
        gPts.append(s('circle', { class: 'pt', cx: x, cy: y, r: st.m === 'vae' ? 2.2 : 2.6, fill: COLORS[DATA.y[i]] }));
      });
      // la prior N(0, I): cerchi di raggio 1 e 2
      gPts.append(
        s('circle', { class: 'prior', cx: ox, cy: oy, r: k }),
        s('circle', { class: 'prior', cx: ox, cy: oy, r: 2 * k }),
      );
      sampleMarks = st.samples.map(() => {
        const g = s('path', { class: 'sample', d: 'M -4 0 H 4 M 0 -4 V 4' });
        gPts.append(g);
        return g;
      });
      svg.append(gPts);

      marker = s('g', { class: 'marker' }, [s('circle', { r: 8 }), s('circle', { r: 2, class: 'dot' })]);
      hit = s('rect', { class: 'hit', x: L.px, y: L.py, width: L.size, height: L.size });
      svg.append(marker, hit);

      // la cifra decodificata da z
      const D = L.cell * 8;
      svg.append(s('text', { class: 'head', x: L.dx + D / 2, y: L.dy - 16 }, 'decoder(z)'));
      digitCells = [];
      for (let i = 0; i < 64; i++) {
        const r = s('rect', { class: 'px', x: L.dx + (i % 8) * L.cell, y: L.dy + Math.floor(i / 8) * L.cell, width: L.cell, height: L.cell });
        svg.append(r);
        digitCells.push(r);
      }
      svg.append(s('rect', { class: 'px-frame', x: L.dx, y: L.dy, width: D, height: D }));

      // legenda delle classi
      for (let c = 0; c < 10; c++) {
        const x = L.lx + (c % 5) * 46, y = L.ly + Math.floor(c / 5) * 20;
        svg.append(
          s('circle', { cx: x, cy: y, r: 4.5, fill: COLORS[c] }),
          s('text', { class: 'legend', x: x + 9, y }, String(c)),
        );
      }
      bindPointer();
    }

    // ---- striscia dei campioni dalla prior
    const strip = svgRoot(640, 86, { class: 'fig-svg strip', 'aria-label': 'Dieci codici campionati dalla prior e decodificati' });
    const thumbs = Array.from({ length: NS }, (_, j) => {
      const x0 = 10 + j * 63, cells = [];
      const g = s('g', { class: 'thumb', transform: `translate(${x0},20)`, onclick: () => { st.z = [...st.samples[j]]; draw(); } });
      for (let i = 0; i < 64; i++) {
        const r = s('rect', { class: 'px', x: (i % 8) * 6, y: Math.floor(i / 8) * 6, width: 6, height: 6 });
        g.append(r);
        cells.push(r);
      }
      g.append(s('rect', { class: 'px-frame', x: 0, y: 0, width: 48, height: 48 }), s('title', {}, 'mostra questo codice nello spazio latente'));
      strip.append(g);
      return cells;
    });
    const stripHead = s('text', { class: 'strip-head', x: 10, y: 12 });
    strip.append(stripHead);

    const paint = (cells, v) => cells.forEach((r, i) => { r.style.fill = shade(v[i], 1).fill; });

    function draw() {
      const { m, z } = st;
      const [x, y] = toPx(z);
      marker.setAttribute('transform', `translate(${x},${y})`);
      paint(digitCells, dec[m](z));
      st.samples.forEach((p, j) => {
        const [sx, sy] = toPx(p);
        sampleMarks[j].setAttribute('transform', `translate(${sx},${sy})`);
        paint(thumbs[j], dec[m](p));
      });
      stripHead.textContent = `dieci codici campionati dalla prior N(0, I), decodificati dal ${m === 'vae' ? 'decoder del VAE' : "decoder dell'autoencoder"}`;

      katex.render(`z = (${num(z[0])},\\ ${num(z[1])})`, eq, { throwOnError: false });

      // distanza dal codice più vicino del training set
      const near = Math.min(...DATA[m].codes.map((c) => Math.hypot(c[0] - z[0], c[1] - z[1])));
      const r = Math.hypot(z[0], z[1]);
      if (m === 'ae') {
        if (near > 0.08 * R.span) note.textContent = `Questo codice è lontano da tutti i codici del training set (il più vicino dista ${num(near)}): il decoder non ha mai visto niente di simile, e genera quello che gli viene.`;
        else if (r <= 2) note.textContent = 'Siamo dentro la prior N(0, I), che per l\'autoencoder è solo un angolo dello spazio latente: qui ci sono quasi solo dei 5, dei 7 e dei 9.';
        else note.textContent = 'I codici dell\'autoencoder occupano una regione arbitraria, molto più grande della prior N(0, I) (i cerchi tratteggiati, attorno all\'origine): non sappiamo da quale distribuzione campionare.';
      } else if (r > 3) {
        note.textContent = 'Questo codice è fuori dalla regione della prior: il termine KL ha spinto tutti i codici del training set entro qualche deviazione standard dall\'origine.';
      } else {
        note.textContent = 'Il termine KL spinge le distribuzioni q(z|x) (le ellissi) verso N(0, I): i codici riempiono la regione della prior, e ogni codice campionato da lì viene decodificato in una cifra. Codici vicini generano cifre simili.';
      }
    }

    // ---- trascinamento del punto z (anche da tastiera, con le frecce)
    const toSvg = (e) => {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      return pt.matrixTransform(svg.getScreenCTM().inverse());
    };
    const clampZ = ([a, b]) => [
      Math.max(R.lox, Math.min(R.lox + R.span, a)),
      Math.max(R.loy, Math.min(R.loy + R.span, b)),
    ];
    function bindPointer() {
      let drag = false;
      const move = (e) => {
        const p = toSvg(e);
        st.z = clampZ(fromPx(p.x, p.y));
        draw();
      };
      hit.addEventListener('pointerdown', (e) => { drag = true; hit.setPointerCapture(e.pointerId); e.preventDefault(); move(e); });
      hit.addEventListener('pointermove', (e) => { if (drag) move(e); });
      const end = () => { drag = false; };
      hit.addEventListener('pointerup', end);
      hit.addEventListener('pointercancel', end);
    }
    svg.addEventListener('keydown', (e) => {
      const d = R.span / 60;
      const step = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[e.key];
      if (!step) return;
      e.preventDefault();
      st.z = clampZ([st.z[0] + step[0], st.z[1] + step[1]]);
      draw();
    });

    // ---- controlli
    const models = ['ae', 'vae'];
    const btns = models.map((m) => h('button', {
      type: 'button', class: 'seg-btn', onclick: () => {
        if (st.m === m) return;
        st.m = m;
        st.z = [0, 0];
        btns.forEach((b, i) => b.classList.toggle('on', models[i] === m));
        build();
        draw();
      },
    }, NAME[m]));
    btns.forEach((b, i) => b.classList.toggle('on', models[i] === st.m));
    const resample = h('div', { class: 'seg' }, h('button', {
      type: 'button', class: 'seg-btn', onclick: () => { st.samples = st.samples.map(() => [gauss(), gauss()]); draw(); },
    }, 'nuovi campioni da N(0, I)'));
    const controls = h('div', { class: 'controls' }, [h('div', { class: 'seg' }, btns), resample]);
    const hint = h('p', { class: 'widget-note' }, 'Si può trascinare il punto z nello spazio latente (o spostarlo con le frecce). Cliccando su un campione, il punto va sul suo codice.');

    new ResizeObserver(() => {
      const l = pick();
      if (l !== st.layout) { st.layout = l; build(); draw(); }
    }).observe(el);

    el.append(controls, svg, eq, strip, note, hint);
    build();
    draw();
  },
});
