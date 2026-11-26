import katex from 'katex';
import { createPlayer, defineWidget, h, s, svgRoot } from 'texweb/client';
import { SENTENCES, run, embed } from './model.js';
import './style.css';

// Una LSTM giocattolo (model.js) legge una frase una parola alla volta. La tabella ha una colonna per parola
// e una riga per f_t, i_t, il candidato, c_t e h_t: le colonne si riempiono un passo alla volta, e sotto si
// vede il calcolo del cell state del passo corrente. Senza forget gate si fissa f_t = 1.

const W = 640, LX = 92, X1 = 632, Y0 = 44, RH = 34, CH = 26;
const ROWS = [
  { key: 'f', tex: 'f_t', name: 'forget gate', gate: true },
  { key: 'i', tex: 'i_t', name: 'input gate', gate: true },
  { key: 'g', tex: 'c̃_t', name: 'candidato' },
  { key: 'c', tex: 'c_t', name: 'cell state' },
  { key: 'h', tex: 'h_t', name: 'hidden state' },
];
const CHOICES = [
  ['promettente', 'promettente, ma… deludente'],
  ['noioso', 'noioso, ma… bellissimo'],
  ['bello', 'bello e divertente'],
];

const num = (v) => {
  const r = Math.round(v * 100) / 100;
  return (r === 0 ? '0.00' : r.toFixed(2)).replace('-', '−');
};
const tex = (v) => num(v).replace('−', '-');
// un fattore negativo va tra parentesi: 0.99 \cdot (-0.99)
const fac = (v) => (num(v).startsWith('−') ? `(${tex(v)})` : tex(v));

export default defineWidget({
  name: 'lstm-gates',
  params: {
    frase: { type: 'enum', values: CHOICES.map(([id]) => id), default: 'promettente' },
    forget: { type: 'boolean', default: true },
  },

  mount(el, { frase, forget }) {
    el.classList.add('w-lstmg');
    const st = { frase, forget, n: 0 };
    let words = SENTENCES[st.frase], res = run(words, st.forget);

    const H = Y0 + RH * ROWS.length + 8;
    const svg = svgRoot(W, H, { 'aria-label': 'Valori dei gate e del cell state di una LSTM giocattolo, parola per parola' });
    const gTable = s('g');
    svg.append(gTable);
    const eq = h('div', { class: 'eq-line', 'aria-live': 'polite' });
    const eq2 = h('div', { class: 'eq-line small' });
    const note = h('p', { class: 'widget-note' });
    let heads = [], cells = [], frame = null;

    // etichetta di riga: simbolo in corsivo con pedice, e nome
    function rowLabel(y, r) {
      const [base, sub] = r.tex.split('_');
      const t = s('text', { class: 'rl', x: LX - 10, y }, [s('tspan', { class: 'sym' }, base), s('tspan', { class: 'ix', dy: 4 }, sub)]);
      gTable.append(t, s('text', { class: 'rn', x: LX - 10, y: y + 11 }, r.name));
    }

    function build() {
      gTable.replaceChildren();
      const cw = (X1 - LX) / words.length;
      // le parole sono sfalsate su due righe, così quelle lunghe non si sovrappongono
      heads = words.map((w, j) => {
        const t = s('text', { class: 'word', x: LX + cw * (j + 0.5), y: Y0 - (j % 2 ? 10 : 26) }, w);
        gTable.append(t);
        return t;
      });
      cells = ROWS.map((r, ri) => {
        const y = Y0 + RH * ri + RH / 2;
        rowLabel(y - 4, r);
        return words.map((_, j) => {
          const x = LX + cw * j;
          const rect = s('rect', { class: 'cl', x: x + 2, y: y - CH / 2, width: cw - 4, height: CH, rx: 3 });
          const txt = s('text', { class: 'cv', x: x + cw / 2, y }, '');
          gTable.append(rect, txt);
          return { rect, txt };
        });
      });
      frame = s('rect', { class: 'frame', y: Y0 - 40, width: cw - 1, height: RH * ROWS.length + 40, rx: 5 });
      gTable.append(frame);
      frame.setAttribute('data-cw', cw);
    }

    // colore di una cella: i gate da 0 a 1, gli altri valori con il segno (positivo verde petrolio, negativo ocra)
    function paint(cell, v, gate) {
      const a = Math.min(1, Math.abs(v));
      const base = gate || v >= 0 ? 'var(--accent-soft)' : 'var(--obs)';
      cell.rect.style.fill = `color-mix(in oklab, ${base} ${(a * 55).toFixed(0)}%, var(--surface))`;
      cell.txt.textContent = num(v);
    }

    function draw() {
      const n = st.n, r = res[n], cw = Number(frame.getAttribute('data-cw'));
      heads.forEach((t, j) => {
        t.classList.toggle('cur', j === n);
        t.classList.toggle('todo', j > n);
      });
      ROWS.forEach((row, ri) => cells[ri].forEach((cell, j) => {
        if (j > n) { cell.rect.style.fill = ''; cell.txt.textContent = ''; cell.rect.classList.add('empty'); return; }
        cell.rect.classList.remove('empty');
        paint(cell, res[j][row.key], row.gate);
      }));
      frame.setAttribute('x', LX + cw * n + 0.5);

      katex.render(`c_t = f_t\\, c_{t-1} + i_t\\, \\tilde{c}_t = ${fac(r.f)} \\cdot ${fac(r.prev)} + ${fac(r.i)} \\cdot ${fac(r.g)} = ${tex(r.c)}`, eq, { throwOnError: false });
      katex.render(`h_t = o_t \\tanh(c_t) = ${fac(r.o)} \\cdot \\tanh(${tex(r.c)}) = ${tex(r.h)}`, eq2, { throwOnError: false });

      const [p, ng, a] = embed(r.w);
      let msg;
      if (a) msg = st.forget
        ? `«${r.w}»: il forget gate si chiude (f = ${num(r.f)}), e la memoria si svuota.`
        : `«${r.w}»: senza forget gate la memoria non si svuota, e resta c = ${num(r.c)}.`;
      else if (p || ng) msg = `«${r.w}»: l'input gate si apre (i = ${num(r.i)}) e scrive nella memoria il candidato c̃ = ${num(r.g)}.`;
      else msg = `«${r.w}»: parola neutra, l'input gate resta chiuso (i = ${num(r.i)})${st.forget ? ` e il forget gate conserva la memoria (f = ${num(r.f)})` : ''}.`;
      if (n === words.length - 1) {
        const verdict = r.h > 0.2 ? 'positiva' : r.h < -0.2 ? 'negativa' : 'né positiva né negativa';
        msg += ` Alla fine l'hidden state vale ${num(r.h)}: la frase è ${verdict}.`;
      }
      note.textContent = msg;
    }

    function reset() {
      words = SENTENCES[st.frase];
      res = run(words, st.forget);
      build();
      player.setSteps(words.length);
    }

    build();
    const player = createPlayer({ steps: words.length, onStep: (k) => { st.n = k; draw(); }, interval: 1500 });

    const btns = CHOICES.map(([id, text]) => h('button', {
      type: 'button', class: 'seg-btn', onclick: () => {
        if (st.frase === id) return;
        st.frase = id;
        btns.forEach((b, i) => b.classList.toggle('on', CHOICES[i][0] === id));
        reset();
      },
    }, text));
    btns.forEach((b, i) => b.classList.toggle('on', CHOICES[i][0] === st.frase));
    const check = h('label', { class: 'check' }, [
      h('input', {
        type: 'checkbox', checked: st.forget, 'aria-label': 'forget gate attivo',
        onchange: (e) => { st.forget = e.target.checked; res = run(words, st.forget); draw(); },
      }),
      'forget gate attivo',
    ]);
    const hint = h('p', { class: 'widget-note' }, 'I pesi sono scelti a mano, non imparati, e l\'output gate vale sempre circa 0.95. Senza forget gate (fₜ = 1) le due parti della frase si sommano.');
    el.append(h('div', { class: 'controls' }, [h('div', { class: 'seg' }, btns), check]), svg, eq, eq2, note, player.el, hint);
  },
});
