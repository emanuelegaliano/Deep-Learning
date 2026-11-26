import katex from 'katex';
import { createPlayer, defineWidget, h, s, svgRoot } from 'texweb/client';
import './style.css';

// Truncated BPTT: la sequenza di T passi è divisa in blocchi di K passi. Per ogni blocco ci sono due passi
// del player: il forward (gli stati del blocco si calcolano, partendo dall'ultimo stato del blocco prima,
// e si calcola la loss) e il backward (il gradiente torna indietro solo fino all'inizio del blocco).
// Con K >= T c'è un solo blocco, ovvero la BPTT completa.

const W = 640, H = 236, X0 = 34, X1 = 616;
const Y_L = 26, Y_Y = 74, Y_H = 116, Y_X = 158, Y_F = 190, Y_B = 210, CH = 15;

export default defineWidget({
  name: 'tbptt',
  params: {
    T: { type: 'integer', default: 24, min: 8, max: 36 },
    K: { type: 'integer', default: 6, min: 2, max: 36 },
  },

  mount(el, { T, K }) {
    el.classList.add('w-tbptt');
    const st = { K: Math.min(K, T), n: 0 };
    const cw = (X1 - X0) / T, w = Math.min(18, cw - 5);
    const xc = (t) => X0 + cw * (t - 0.5);   // centro della colonna del passo t, da 1 a T

    const svg = svgRoot(W, H, { 'aria-label': 'Truncated backpropagation through time su una sequenza divisa in blocchi' });
    const gChunks = s('g'), gCells = s('g'), gArrows = s('g');
    svg.append(gChunks, gArrows, gCells);
    const eq = h('div', { class: 'eq-line', 'aria-live': 'polite' });
    const note = h('p', { class: 'widget-note' });

    // celle fisse: input, stato e output di ogni passo, frecce tra gli stati
    const cols = [];
    for (let t = 1; t <= T; t++) {
      const x = xc(t);
      const cell = (y, cls) => s('rect', { class: `c ${cls}`, x: x - w / 2, y: y - CH / 2, width: w, height: CH, rx: 2.5 });
      const col = { x: cell(Y_X, 'in'), h: cell(Y_H, 'st'), y: cell(Y_Y, 'out') };
      col.up1 = s('line', { class: 'ar', x1: x, x2: x, y1: Y_X - CH / 2 - 1, y2: Y_H + CH / 2 + 1 });
      col.up2 = s('line', { class: 'ar', x1: x, x2: x, y1: Y_H - CH / 2 - 1, y2: Y_Y + CH / 2 + 1 });
      gArrows.append(col.up1, col.up2);
      if (t < T) {
        col.next = s('line', { class: 'hh', x1: x + w / 2 + 1, x2: xc(t + 1) - w / 2 - 1, y1: Y_H, y2: Y_H });
        gArrows.append(col.next);
      }
      gCells.append(col.x, col.h, col.y);
      cols.push(col);
    }
    svg.append(
      s('text', { class: 'rowlab', x: X0 - 8, y: Y_X }, 'x'),
      s('text', { class: 'rowlab', x: X0 - 8, y: Y_H }, 'h'),
      s('text', { class: 'rowlab', x: X0 - 8, y: Y_Y }, 'ŷ'),
    );

    // elementi che dipendono da K: riquadri dei blocchi, loss, frecce di forward e backward, confini
    let chunks = [];
    const fwd = s('path', { class: 'fwd' });
    const bwd = s('path', { class: 'bwd' });
    svg.append(fwd, bwd);

    function build() {
      gChunks.replaceChildren();
      chunks = [];
      for (let a = 1; a <= T; a += st.K) {
        const z = Math.min(T, a + st.K - 1);
        const left = xc(a) - cw / 2 + 2, right = xc(z) + cw / 2 - 2;
        const frame = s('rect', { class: 'frame', x: left, y: Y_L - 14, width: right - left, height: Y_X + CH / 2 + 8 - (Y_L - 14), rx: 6 });
        const loss = s('g', { class: 'loss' }, [
          s('rect', { x: left + 6, y: Y_L - 9, width: right - left - 12, height: 18, rx: 3 }),
          s('text', { x: (left + right) / 2, y: Y_L }, right - left > 46 ? 'loss' : 'L'),
        ]);
        const fan = [];
        for (let t = a; t <= z; t++) {
          const l = s('line', { class: 'fan', x1: xc(t), x2: (left + right) / 2 + (xc(t) - (left + right) / 2) * 0.55, y1: Y_Y - CH / 2 - 1, y2: Y_L + 10 });
          fan.push(l);
        }
        // confine con il blocco precedente: lo stato passa, il gradiente no
        const stop = a > 1 ? s('line', { class: 'stop', x1: left - 2, x2: left - 2, y1: Y_B - 8, y2: Y_B + 8 }) : null;
        gChunks.append(frame, ...fan, loss);
        if (stop) gChunks.append(stop);
        chunks.push({ a, z, left, right, frame, loss, fan, stop });
      }
    }

    function draw() {
      const c = Math.floor(st.n / 2), back = st.n % 2 === 1, ch = chunks[c];
      cols.forEach((col, i) => {
        const t = i + 1;
        const state = t < ch.a ? 'done' : t <= ch.z ? (back ? 'grad' : 'cur') : 'todo';
        for (const k of ['x', 'h', 'y']) col[k].setAttribute('class', `c ${k === 'x' ? 'in' : k === 'h' ? 'st' : 'out'} ${state}`);
        for (const k of ['up1', 'up2']) col[k].classList.toggle('todo', state === 'todo');
        if (col.next) {
          col.next.classList.toggle('todo', t + 1 > ch.z);
          // la freccia che entra nel blocco corrente porta lo stato dal blocco precedente
          col.next.classList.toggle('carry', !back && t === ch.a - 1);
        }
      });
      chunks.forEach((k, j) => {
        k.frame.setAttribute('class', `frame ${j === c ? 'cur' : ''} ${j > c ? 'todo' : ''}`);
        k.loss.setAttribute('class', `loss ${j > c ? 'todo' : ''} ${j === c ? 'cur' : ''}`);
        k.fan.forEach((l) => l.classList.toggle('todo', j > c));
        if (k.stop) k.stop.classList.toggle('on', j === c && back);
      });
      // frecce con la punta disegnata dallo stesso tratto
      const fx = ch.right - 4, bx = ch.left + 4;
      fwd.setAttribute('d', `M${xc(1) - w / 2},${Y_F}L${fx},${Y_F}M${fx - 7},${Y_F - 4}L${fx},${Y_F}L${fx - 7},${Y_F + 4}`);
      bwd.setAttribute('d', `M${fx},${Y_B}L${bx},${Y_B}M${bx + 7},${Y_B - 4}L${bx},${Y_B}L${bx + 7},${Y_B + 4}`);
      bwd.classList.toggle('on', back);

      const full = st.K >= T;
      const nC = chunks.length;
      katex.render(full
        ? `\\text{BPTT completa: } t = 1, \\dots, ${T}, \\qquad \\text{attivazioni in memoria: } ${T} \\text{ passi}`
        : `\\text{blocco } ${c + 1} \\text{ di } ${nC}: \\ t = ${ch.a}, \\dots, ${ch.z}, \\qquad \\text{attivazioni in memoria: } ${ch.z - ch.a + 1} \\text{ passi (contro } ${T}\\text{)}`, eq, { throwOnError: false });
      if (full) note.textContent = back
        ? 'Con K ≥ T c\'è un solo blocco: il backward attraversa tutta la sequenza, e i pesi si aggiornano una volta sola.'
        : 'Con K ≥ T c\'è un solo blocco: il forward calcola tutti gli stati e la loss di tutta la sequenza.';
      else if (!back) note.textContent = c === 0
        ? `Forward sul primo blocco: si calcolano gli stati dei passi da 1 a ${ch.z} e la loss del blocco.`
        : `Forward sul blocco ${c + 1}: il primo stato riceve l'ultimo stato del blocco precedente (la freccia evidenziata), quindi l'informazione continua a scorrere in avanti.`;
      else note.textContent = `Backward sul blocco ${c + 1}: il gradiente torna indietro solo fino al passo ${ch.a}${c > 0 ? ' e si ferma al confine (la barra rossa)' : ''}. Poi i pesi si aggiornano: ${c + 1} aggiornament${c === 0 ? 'o' : 'i'} su ${nC}.`;
    }

    build();
    const player = createPlayer({ steps: 2 * chunks.length, onStep: (n) => { st.n = n; draw(); }, interval: 1400 });

    const out = h('output', { class: 'sl-val' }, String(st.K));
    const slider = h('label', { class: 'sl' }, [
      h('span', { class: 'sl-name' }, 'blocchi di K passi'),
      h('input', {
        type: 'range', min: 2, max: T, step: 1, value: st.K, 'aria-label': 'lunghezza K dei blocchi',
        oninput: (e) => {
          st.K = Number(e.target.value);
          out.textContent = String(st.K);
          build();
          player.setSteps(2 * chunks.length);
        },
      }),
      out,
    ]);
    const hint = h('p', { class: 'widget-note' }, `Lo slider cambia la lunghezza K dei blocchi: con K = ${T} si ottiene la BPTT completa.`);
    el.append(h('div', { class: 'sliders' }, [slider]), svg, eq, note, player.el, hint);
  },
});
