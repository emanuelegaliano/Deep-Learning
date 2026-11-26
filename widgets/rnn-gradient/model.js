// Modello del widget, senza grafica (lo usa anche lo script che genera la figura del PDF).
//
// Una RNN con d_h = 16, input casuali e T = 40 passi. La matrice ricorrente è W_hh = sigma * Q, con Q
// ortogonale: tutti i valori singolari di W_hh valgono sigma. Il backward parte da un vettore unitario
// fisso in h_T (il gradiente della loss L_T rispetto a h_T) e calcola ||dL_T/dh_k|| per k = T, ..., 0,
// con dh_j/dh_{j-1} = D_j W_hh e D_j = diag(1 - tanh^2(a_j)) (D_j = I nella RNN lineare).
// Per la LSTM si segue solo il percorso diretto lungo il cell state: dc_j/dc_{j-1} = diag(f), con lo
// stesso forget gate f per tutte le componenti e tutti i passi, quindi la norma vale f^(T-k).

export const T = 40;
const N = 16, DX = 4, XS = 0.5, SEED = 7;

// generatore pseudo-casuale con seme (mulberry32), per avere gli stessi numeri a ogni caricamento
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

// matrice ortogonale: Gram-Schmidt sulle righe di una matrice gaussiana
function orthogonal(n, r) {
  const Q = [];
  for (let i = 0; i < n; i++) {
    let v = Array.from({ length: n }, () => gauss(r));
    for (const q of Q) {
      const d = v.reduce((acc, x, k) => acc + x * q[k], 0);
      v = v.map((x, k) => x - d * q[k]);
    }
    const norm = Math.hypot(...v);
    Q.push(v.map((x) => x / norm));
  }
  return Q;
}

const r = rng(SEED);
const Q = orthogonal(N, r);
const WX = Array.from({ length: N }, () => Array.from({ length: DX }, () => gauss(r) / Math.sqrt(DX)));
const X = Array.from({ length: T + 1 }, () => Array.from({ length: DX }, () => XS * gauss(r)));
const U = (() => {
  const v = Array.from({ length: N }, () => gauss(r));
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
})();
const INPUT = X.map((x) => WX.map((row) => row.reduce((acc, w, j) => acc + w * x[j], 0)));

// norme del gradiente: out[k] = ||dL_T/dh_k||, per k = 0, ..., T (out[T] = 1)
export function rnnGrad(sigma, act = 'tanh') {
  const lin = act === 'lineare';
  let h = new Array(N).fill(0);
  const D = [null];
  for (let t = 1; t <= T; t++) {
    const a = Q.map((row, i) => sigma * row.reduce((acc, w, j) => acc + w * h[j], 0) + INPUT[t][i]);
    h = lin ? a : a.map(Math.tanh);
    D.push(lin ? null : h.map((v) => 1 - v * v));
  }
  const out = new Array(T + 1);
  out[T] = 1;
  let g = U.slice();
  for (let j = T; j >= 1; j--) {
    const gd = lin ? g : g.map((v, i) => v * D[j][i]);
    g = Q[0].map((_, c) => sigma * Q.reduce((acc, row, i) => acc + row[c] * gd[i], 0));
    out[j - 1] = Math.hypot(...g);
  }
  return out;
}

// percorso diretto lungo il cell state della LSTM: out[k] = f^(T - k)
export const lstmGrad = (f) => Array.from({ length: T + 1 }, (_, k) => f ** (T - k));
