import katex from 'katex';
import { defineWidget, h, s, svgRoot, createPlayer } from 'texweb/client';
import './style.css';

// esercizio svolto del capitolo 2: forward e backward pass su f = exp(-(θ0 x0 + θ1 x1^2 + θ2 x2^3))
// con x = [1, 2, 1] e θ = [1, 1, 1], un nodo alla volta, con i B-diagram del capitolo.
// I valori sono quelli dell'esercizio, scritti in forma simbolica (e⁻⁶) come nella figura del PDF.

const W = 890, H = 340;

export default defineWidget({
  name: 'backprop-exp',
  params: {
    interval: { type: 'number', default: 1900, min: 300 },
  },

  mount(el, { interval }) {
    el.classList.add('w-bpex');
    const svg = svgRoot(W, H, { 'aria-label': 'Grafo computazionale dell\'esercizio con forward e backward pass' });
    const gEdges = s('g'), gNodes = s('g'), gText = s('g');
    svg.append(gEdges, gNodes, gText);

    // un B-diagram: a sinistra le derivate memorizzate, a destra la primitiva
    const bnode = (cx, cy, w, op) => {
      const g = s('g', { class: 'bnode' }, [
        s('rect', { x: cx - w / 2, y: cy - 21, width: w, height: 42, rx: 17, class: 'box' }),
        s('line', { x1: cx, y1: cy - 21, x2: cx, y2: cy + 21, class: 'sep' }),
        s('text', { x: cx + w / 4, y: cy, class: 'op' }, op),
      ]);
      const deriv = s('text', { x: cx - w / 4, y: cy, class: 'deriv' });
      g.append(deriv);
      gNodes.append(g);
      return { g, deriv, left: [cx - w / 2, cy], right: [cx + w / 2, cy] };
    };

    // righe dei parametri e degli input
    const Y = { t0: 36, x0: 86, t1: 150, x1: 200, t2: 264, x2: 314 };
    const X_IN = 30, X_START = 48;
    const N = {
      sq: bnode(150, Y.x1, 84, '(·)²'),
      cb: bnode(150, Y.x2, 84, '(·)³'),
      m0: bnode(300, Y.t0, 84, '∗'),
      m1: bnode(300, Y.t1, 84, '∗'),
      m2: bnode(300, Y.t2, 84, '∗'),
      s: bnode(480, 150, 96, '+'),
      u: bnode(620, 150, 70, '−'),
      e: bnode(750, 150, 90, 'exp'),
    };
    const OUT = [858, 150];

    // un arco con il valore del forward e quello del backward; df e db spostano le due etichette
    const edge = ([x1, y1], [x2, y2], t = 0.5, df = [0, -9], db = [0, 18]) => {
      const line = s('line', { x1, y1, x2, y2, class: 'edge' });
      const mx = x1 + (x2 - x1) * t, my = y1 + (y2 - y1) * t;
      const fwd = s('text', { x: mx + df[0], y: my + df[1], class: 'fwd' });
      const bwd = s('text', { x: mx + db[0], y: my + db[1], class: 'bwd' });
      gEdges.append(line);
      gText.append(fwd, bwd);
      return { line, fwd, bwd };
    };
    const E = {
      t0: edge([X_START, Y.t0], N.m0.left, 0.4),
      t1: edge([X_START, Y.t1], N.m1.left, 0.4),
      t2: edge([X_START, Y.t2], N.m2.left, 0.4),
      x0: edge([X_START, Y.x0], N.m0.left, 0.72, [0, 16]),
      x1: edge([X_START, Y.x1], N.sq.left),
      x2: edge([X_START, Y.x2], N.cb.left),
      a: edge(N.sq.right, N.m1.left, 0.5, [12, 6]),
      b: edge(N.cb.right, N.m2.left, 0.5, [12, 6]),
      p0: edge(N.m0.right, N.s.left, 0.45, [14, -6], [-20, 14]),
      p1: edge(N.m1.right, N.s.left, 0.42),
      p2: edge(N.m2.right, N.s.left, 0.45, [14, 16], [-20, -6]),
      s: edge(N.s.right, N.u.left),
      u: edge(N.u.right, N.e.left),
      f: edge(N.e.right, OUT, 0.45),
    };
    const vars = { t0: 'ϑ₀', x0: 'x₀', t1: 'ϑ₁', x1: 'x₁', t2: 'ϑ₂', x2: 'x₂' };
    for (const [k, lab] of Object.entries(vars)) gText.append(s('text', { x: X_IN, y: Y[k], class: 'var' }, lab));
    gText.append(s('text', { x: OUT[0] + 14, y: OUT[1], class: 'var' }, 'f'));

    // valori del forward (dal passo in cui compaiono) e del backward
    const FWD = [
      [1, { t0: '1', t1: '1', t2: '1', x0: '1', x1: '2', x2: '1' }],
      [2, { a: '4', b: '1' }],
      [3, { p0: '1', p1: '4', p2: '1' }],
      [4, { s: '6' }],
      [5, { u: '−6' }],
      [6, { f: 'e⁻⁶' }],
    ];
    const BWD = [
      [7, { f: '1' }],
      [8, { u: 'e⁻⁶' }],
      [9, { s: '−e⁻⁶' }],
      [10, { p0: '−e⁻⁶', p1: '−e⁻⁶', p2: '−e⁻⁶' }],
      [11, { t0: '−e⁻⁶', t1: '−4e⁻⁶', t2: '−e⁻⁶' }],
    ];
    const DERIV = [
      [2, { sq: '4', cb: '3' }],
      [3, { m0: '1, 1', m1: '4, 1', m2: '1, 1' }],
      [4, { s: '1, 1, 1' }],
      [5, { u: '−1' }],
      [6, { e: 'e⁻⁶' }],
    ];
    // archi e nodi evidenziati a ogni passo
    const LIT = [
      [], ['t0', 't1', 't2', 'x0', 'x1', 'x2'], ['x1', 'x2', 'a', 'b'], ['t0', 't1', 't2', 'x0', 'a', 'b'],
      ['p0', 'p1', 'p2'], ['s'], ['u', 'f'], ['f'], ['u'], ['s'], ['p0', 'p1', 'p2'], ['t0', 't1', 't2'], ['t0', 't1', 't2'],
    ];
    const ACTIVE = [[], [], ['sq', 'cb'], ['m0', 'm1', 'm2'], ['s'], ['u'], ['e'], [], ['e'], ['u'], ['s'], ['m0', 'm1', 'm2'], []];

    const eq = h('div', { class: 'eq-line', 'aria-live': 'polite' });
    const note = h('p', { class: 'widget-note' });

    const TEX = [
      'f = e^{-(\\vartheta_0 x_0 + \\vartheta_1 x_1^2 + \\vartheta_2 x_2^3)}',
      'x = [1,\\ 2,\\ 1]^T, \\qquad \\vartheta = [1,\\ 1,\\ 1]^T',
      'a = x_1^2 = 4,\\quad \\frac{\\partial a}{\\partial x_1} = 2x_1 = 4, \\qquad b = x_2^3 = 1,\\quad \\frac{\\partial b}{\\partial x_2} = 3x_2^2 = 3',
      'p_0 = \\vartheta_0 x_0 = 1, \\quad p_1 = \\vartheta_1 a = 4, \\quad p_2 = \\vartheta_2 b = 1',
      's = p_0 + p_1 + p_2 = 6, \\qquad \\frac{\\partial s}{\\partial p_i} = 1',
      'u = -s = -6, \\qquad \\frac{\\partial u}{\\partial s} = -1',
      'f = e^{u} = e^{-6} \\approx 0.0025, \\qquad \\frac{\\partial f}{\\partial u} = e^{u} = e^{-6}',
      '\\frac{\\partial f}{\\partial f} = 1',
      '\\frac{\\partial f}{\\partial u} = 1 \\cdot e^{-6} = e^{-6}',
      '\\frac{\\partial f}{\\partial s} = e^{-6} \\cdot (-1) = -e^{-6}',
      '\\frac{\\partial f}{\\partial p_i} = -e^{-6} \\cdot 1 = -e^{-6}',
      '\\frac{\\partial f}{\\partial \\vartheta_0} = -e^{-6} x_0 = -e^{-6}, \\quad \\frac{\\partial f}{\\partial \\vartheta_1} = -e^{-6} a = -4e^{-6}, \\quad \\frac{\\partial f}{\\partial \\vartheta_2} = -e^{-6} b = -e^{-6}',
      '\\vartheta^{(t)} = \\vartheta^{(t-1)} - 2\\,\\nabla_\\vartheta f = [1 + 2e^{-6},\\ 1 + 8e^{-6},\\ 1 + 2e^{-6}]^T \\approx [1.0050,\\ 1.0198,\\ 1.0050]^T',
    ];
    const NOTES = [
      'Il grafo computazionale dell\'esercizio: un nodo per ogni funzione primitiva.',
      'Forward pass: parametri e input scorrono sugli archi (sopra, in verde petrolio).',
      'I nodi potenza calcolano a e b, e salvano a sinistra la propria derivata.',
      'I nodi prodotto salvano le derivate rispetto ai due input: ognuna è il valore dell\'altro input.',
      'Il nodo somma restituisce s = 6. La derivata rispetto a ogni input vale 1.',
      'Il nodo di negazione restituisce u = −6, con derivata −1.',
      'Il nodo esponenziale salva e⁻⁶: la derivata dell\'esponenziale è l\'esponenziale stesso.',
      'Backward pass: si immette 1 sull\'output, e i gradienti scorrono all\'indietro (sotto, in rosso).',
      'Il nodo esponenziale moltiplica 1 per la derivata salvata.',
      'Il nodo di negazione moltiplica per −1.',
      'L\'add gate distribuisce il gradiente invariato ai tre nodi prodotto.',
      'Le mul gate scambiano: verso ϑᵢ va il gradiente moltiplicato per l\'altro input, ovvero x₀ = 1, a = 4 e b = 1.',
      'Discesa del gradiente con α = 2: il gradiente è negativo, quindi tutti i parametri crescono, ϑ₁ più degli altri.',
    ];

    function draw(n) {
      for (const e of Object.values(E)) { e.fwd.textContent = ''; e.bwd.textContent = ''; }
      for (const node of Object.values(N)) node.deriv.textContent = '';
      for (const [k, vals] of FWD) if (n >= k) for (const [e, v] of Object.entries(vals)) E[e].fwd.textContent = v;
      for (const [k, vals] of BWD) if (n >= k) for (const [e, v] of Object.entries(vals)) E[e].bwd.textContent = v;
      for (const [k, vals] of DERIV) if (n >= k) for (const [node, v] of Object.entries(vals)) N[node].deriv.textContent = v;
      for (const [k, e] of Object.entries(E)) e.line.classList.toggle('lit', LIT[n].includes(k));
      for (const [k, node] of Object.entries(N)) node.g.classList.toggle('active', ACTIVE[n].includes(k));
      el.classList.toggle('backward', n >= 7);
      [E.t0.bwd, E.t1.bwd, E.t2.bwd].forEach((t) => t.classList.toggle('result', n >= 11));
      katex.render(TEX[n], eq, { throwOnError: false });
      note.textContent = NOTES[n];
    }

    const player = createPlayer({ steps: TEX.length, onStep: draw, interval });
    el.append(svg, eq, note, player.el);
  },
});
