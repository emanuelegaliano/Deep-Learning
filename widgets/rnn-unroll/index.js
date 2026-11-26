import katex from 'katex';
import { createPlayer, defineWidget, h, s, svgRoot } from 'texweb/client';
import './style.css';

// Il grafo di una RNN srotolato nel tempo, nelle quattro configurazioni della tassonomia.
// Tutte le copie di f usano gli stessi parametri (le linee puntinate che partono da theta), e il player
// calcola gli stati un passo alla volta: al passo k si calcola h_k e, se c'è, l'output del passo.
// Ogni elemento ha un passo in cui compare (time) e uno in cui viene usato o calcolato (use).

const W = 640, H = 300, MX = 46;
const Y_OUT = 54, Y_H = 146, Y_IN = 230, Y_PAR = 284, NH = 28;
const MODES = [['many-to-many', 'many-to-many'], ['many-to-one', 'many-to-one'], ['one-to-many', 'one-to-many'], ['seq2seq', 'sequence to sequence']];

// i passi della configurazione: lato (rete o encoder 'e', decoder 'd'), indice, input e output
function graph(mode) {
  const steps = [];
  if (mode === 'seq2seq') {
    for (let t = 1; t <= 3; t++) steps.push({ side: 'e', i: t, input: { kind: 'in', base: 'x', sub: `${t}` }, output: null });
    for (let t = 1; t <= 3; t++) {
      const input = t === 1 ? { kind: 'tok', text: '<BOS>' } : { kind: 'out', base: 'ŷ', sub: `${t - 1}`, fed: true };
      steps.push({ side: 'd', i: t, input, output: { base: 'ŷ', sub: `${t}` } });
    }
    return steps;
  }
  for (let t = 1; t <= 4; t++) {
    let input = { kind: 'in', base: 'x', sub: `${t}` };
    if (mode === 'one-to-many') input = t === 1 ? { kind: 'in', base: 'x' } : { kind: 'out', base: 'ŷ', sub: `${t - 1}`, fed: true };
    let output = null;
    if (mode !== 'many-to-one') output = { base: 'ŷ', sub: `${t}` };
    else if (t === 4) output = { base: 'ŷ' };
    steps.push({ side: 'e', i: t, input, output });
  }
  return steps;
}

// la formula del passo k, in KaTeX
function formula(mode, k) {
  if (k === 0) return `${mode === 'seq2seq' ? 'h^e_0' : 'h_0'} = \\mathbf{0} \\quad \\text{(stato iniziale)}`;
  if (mode === 'seq2seq') {
    if (k <= 3) return `h^e_${k} = f_{\\theta_e}(h^e_${k - 1}, x_${k})${k === 3 ? ', \\qquad c = h^e_3' : ''}`;
    const d = k - 3;
    const prev = d === 1 ? 'c, E(\\langle \\mathrm{BOS} \\rangle)' : `h^d_${d - 1}, E(\\hat{y}_${d - 1})`;
    return `h^d_${d} = f_{\\theta_d}\\big(${prev}\\big), \\qquad \\hat{y}_${d} = g_\\phi(h^d_${d})`;
  }
  if (mode === 'one-to-many') {
    const inp = k === 1 ? 'h_0, x' : `h_${k - 1}, E(\\hat{y}_${k - 1})`;
    return `h_${k} = f_\\theta\\big(${inp}\\big), \\qquad \\hat{y}_${k} = g_\\phi(h_${k})`;
  }
  const upd = `h_${k} = f_\\theta(h_${k - 1}, x_${k})`;
  if (mode === 'many-to-many') return `${upd}, \\qquad \\hat{y}_${k} = g_\\phi(h_${k})`;
  return k === 4 ? `${upd}, \\qquad \\hat{y} = g_\\phi(h_4)` : upd;
}

function noteFor(mode, k) {
  if (k === 0) return mode === 'seq2seq'
    ? 'Encoder e decoder hanno parametri diversi, ma all\'interno di ciascuno tutte le copie di f usano gli stessi parametri.'
    : 'Lo stato iniziale h₀ è di solito il vettore nullo. Tutte le copie di f usano gli stessi parametri θ (le linee puntinate).';
  if (mode === 'many-to-many') return k === 4
    ? 'Ogni input ha il suo output, e quindi ogni passo ha la sua loss: la loss della sequenza è la somma (o la media) delle loss dei passi.'
    : `Al passo ${k} la rete legge x${'₀₁₂₃₄'[k]}, aggiorna lo stato e produce subito un output: una predizione per ogni input.`;
  if (mode === 'many-to-one') return k === 4
    ? 'Solo l\'ultimo stato produce l\'output: tutta la sequenza deve essere riassunta in h₄, e il gradiente della loss deve tornare indietro per tutti i passi.'
    : 'Gli stati intermedi non producono output: servono solo a portare l\'informazione fino all\'ultimo passo.';
  if (mode === 'one-to-many') return k === 1
    ? 'L\'input x (ad esempio, le feature di un\'immagine) entra solo al primo passo.'
    : 'Dal secondo passo l\'input è l\'output del passo precedente (la freccia tratteggiata): la generazione è autoregressiva.';
  if (k < 3) return 'L\'encoder legge la frase un token alla volta, senza produrre output.';
  if (k === 3) return 'L\'ultimo stato dell\'encoder è il vettore di contesto c, che riassume tutta la frase di input.';
  return k === 4
    ? 'Il decoder parte da c e dal token di inizio, e genera la traduzione un token alla volta.'
    : 'Ogni token generato diventa l\'input del passo successivo del decoder, fino al token di fine.';
}

export default defineWidget({
  name: 'rnn-unroll',
  params: {
    mode: { type: 'enum', values: MODES.map(([id]) => id), default: 'many-to-many' },
  },

  mount(el, { mode }) {
    el.classList.add('w-unroll');
    const st = { mode, k: 0 };

    const svg = svgRoot(W, H, { 'aria-label': 'Grafo computazionale di una RNN srotolato nel tempo' });
    const gPar = s('g'), gEdges = s('g'), gNodes = s('g');
    svg.append(gPar, gEdges, gNodes);
    const eq = h('div', { class: 'eq-line', 'aria-live': 'polite' });
    const note = h('p', { class: 'widget-note' });
    let items = [];

    // etichetta matematica: base in corsivo, apice e pedici opzionali
    function mlabel(x, y, { base, sub, sup, sub2, text }) {
      if (text) return s('text', { x, y, class: 'tok-t' }, text);
      const t = s('text', { x, y });
      t.append(s('tspan', {}, base));
      if (sup) t.append(s('tspan', { class: 'ml-s', dy: -7 }, sup));
      if (sub) t.append(s('tspan', { class: 'ml-s', dy: sup ? 12 : 5, dx: sup ? -5 : 0 }, sub));
      if (sub2) t.append(s('tspan', { class: 'ml-s2', dy: 3 }, sub2));
      return t;
    }

    const track = (node, time, use) => { items.push({ node, time, use }); return node; };

    function node(x, y, kind, lab, nw, time, use) {
      const g = s('g', { class: `nd ${kind}` }, [
        s('rect', { x: x - nw / 2, y: y - NH / 2, width: nw, height: NH, rx: 5 }),
        mlabel(x, y, lab),
      ]);
      gNodes.append(g);
      return track(g, time, use);
    }

    function arrow(x1, y1, x2, y2, cls, time, use) {
      const a = Math.atan2(y2 - y1, x2 - x1), L = 7, w = 3.6;
      const bx = x2 - L * Math.cos(a), by = y2 - L * Math.sin(a);
      const g = s('g', { class: `ar ${cls}` }, [
        s('line', { x1, y1, x2: bx, y2: by }),
        s('path', { class: 'head', d: `M${x2},${y2}L${bx - w * Math.sin(a)},${by + w * Math.cos(a)}L${bx + w * Math.sin(a)},${by - w * Math.cos(a)}Z` }),
      ]);
      gEdges.append(g);
      return track(g, time, use);
    }

    function build() {
      gPar.replaceChildren();
      gEdges.replaceChildren();
      gNodes.replaceChildren();
      items = [];
      const steps = graph(st.mode), N = steps.length, seq = st.mode === 'seq2seq';
      const dx = (W - 2 * MX) / (2 * N), nw = Math.min(42, dx - 10);
      const sx = (j) => MX + j * dx;

      node(sx(0), Y_H, 'st', { base: 'h', sup: seq ? 'e' : null, sub: '0' }, nw, 0, 0);

      // nodi dei parametri: uno solo, oppure uno per l'encoder e uno per il decoder
      const pars = seq
        ? [{ side: 'e', x: sx(0.3), lab: { base: 'θ', sub: 'e' } }, { side: 'd', x: sx(6.3), lab: { base: 'θ', sub: 'd' } }]
        : [{ side: 'e', x: sx(0.3), lab: { base: 'θ' } }];
      const parNodes = pars.map((p) => {
        const g = s('g', { class: 'theta' }, [s('circle', { cx: p.x, cy: Y_PAR, r: 13 }), mlabel(p.x, Y_PAR, p.lab)]);
        gNodes.append(g);
        return { ...p, g, uses: [] };
      });

      steps.forEach((stp, idx) => {
        const k = idx + 1, xf = sx(2 * k - 1), xh = sx(2 * k), xp = sx(2 * k - 2);
        node(xf, Y_H, 'fn', { base: 'f', sub: 'θ', sub2: seq ? stp.side : null }, nw, 0, k);
        node(xh, Y_H, 'st', { base: 'h', sup: seq ? stp.side : null, sub: `${stp.i}` }, nw, k, k);
        arrow(xp + nw / 2 + 1, Y_H, xf - nw / 2 - 1, Y_H, 'hh', 0, k);
        arrow(xf + nw / 2 + 1, Y_H, xh - nw / 2 - 1, Y_H, 'hh', k, k);

        // input: dato dall'inizio, oppure generato dalla rete al passo precedente
        const inp = stp.input, fed = !!inp.fed;
        node(xf, Y_IN, inp.kind, inp, nw, fed ? k - 1 : 0, k);
        arrow(xf, Y_IN - NH / 2 - 1, xf, Y_H + NH / 2 + 1, 'up', 0, k);
        if (fed) {
          // dall'output del passo precedente all'input di questo passo: la curva scende nello spazio
          // tra le due colonne ed entra nell'input da sinistra, senza attraversare i riquadri
          const x0 = xp + nw / 2 + 1, xm = (xp + xf) / 2, ex = xf - nw / 2 - 1;
          const path = s('path', { class: 'l', d: `M${x0},${Y_OUT}C${xm + 8},${Y_OUT} ${xm - 8},${Y_IN} ${ex - 6},${Y_IN}` });
          const head = s('path', { class: 'head', d: `M${ex},${Y_IN}L${ex - 7},${Y_IN - 3.6}L${ex - 7},${Y_IN + 3.6}Z` });
          const g = s('g', { class: 'ar fb' }, [path, head]);
          gEdges.append(g);
          track(g, k - 1, k);
        }

        if (stp.output) {
          node(xh, Y_OUT, 'out', stp.output, nw, k, k);
          arrow(xh, Y_H - NH / 2 - 1, xh, Y_OUT + NH / 2 + 1, 'up', k, k);
        }

        // la copia di f usa i parametri condivisi
        const p = parNodes.find((q) => q.side === stp.side) ?? parNodes[0];
        // la linea corre in basso e sale nello spazio libero a sinistra dell'input, fino all'angolo di f
        const tx = xf - nw / 2 - 1, ty = Y_H + NH / 2 - 2;
        const line = s('path', { class: 'par', d: `M${p.x + 12},${Y_PAR - 2}C${Math.max(p.x + 20, xf - dx * 0.7)},${Y_PAR + 2} ${tx - 12},${Y_IN + 12} ${tx},${ty}` });
        gPar.append(line);
        track(line, 0, k);
        p.uses.push(k);
      });

      parNodes.forEach((p) => items.push({ node: p.g, theta: p.uses }));

      if (seq) {
        const c = s('text', { class: 'ctx', x: sx(6), y: Y_H - NH / 2 - 14 }, 'c');
        gNodes.append(c);
        track(c, 3, 3);
      }
    }

    function draw() {
      const k = st.k;
      for (const it of items) {
        if (it.theta) { it.node.classList.toggle('cur', it.theta.includes(k)); continue; }
        it.node.classList.toggle('todo', k < it.time);
        it.node.classList.toggle('cur', k === it.use);
      }
      katex.render(formula(st.mode, k), eq, { throwOnError: false });
      note.textContent = noteFor(st.mode, k);
    }

    const nSteps = () => graph(st.mode).length + 1;
    build();
    const player = createPlayer({ steps: nSteps(), onStep: (n) => { st.k = n; draw(); }, interval: 1300 });

    const btns = MODES.map(([id, text]) => h('button', {
      type: 'button', class: 'seg-btn', onclick: () => {
        if (st.mode === id) return;
        st.mode = id;
        btns.forEach((b, i) => b.classList.toggle('on', MODES[i][0] === id));
        build();
        player.setSteps(nSteps());
      },
    }, text));
    btns.forEach((b, i) => b.classList.toggle('on', MODES[i][0] === st.mode));

    const controls = h('div', { class: 'controls' }, [h('div', { class: 'seg' }, btns)]);
    el.append(controls, svg, eq, note, player.el);
  },
});
