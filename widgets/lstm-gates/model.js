// Modello del widget, senza grafica (lo usa anche lo script che genera la figura del PDF).
//
// Una LSTM giocattolo con cell state scalare e pesi scelti a mano. Ogni parola è descritta da tre numeri,
// x = (p, n, a): quanto è positiva (p), quanto è negativa (n) e se è una congiunzione avversativa (a = 1
// per «ma»). I gate dipendono solo dalla parola corrente (i pesi relativi a h_{t-1} sono nulli):
//   f_t = sigma(4 - 9a)          il forget gate si chiude su «ma»
//   i_t = sigma(9(p + n) - 4)    l'input gate si apre sulle parole con una polarità
//   c~_t = tanh(2.5(p - n))      il candidato ha il segno della polarità
//   o_t = sigma(3)               l'output gate resta quasi sempre aperto
// e poi c_t = f_t c_{t-1} + i_t c~_t, h_t = o_t tanh(c_t). Senza forget gate si fissa f_t = 1.

export const SENTENCES = {
  promettente: ['il', 'film', 'sembrava', 'promettente', 'ma', 'dopo', "un'ora", 'è', 'diventato', 'deludente'],
  noioso: ['il', 'film', 'sembrava', 'noioso', 'ma', 'il', 'finale', 'è', 'bellissimo'],
  bello: ['il', 'film', 'è', 'bello', 'e', 'molto', 'divertente'],
};

const LEX = {
  promettente: [0.9, 0, 0], deludente: [0, 1, 0], noioso: [0, 0.8, 0],
  bellissimo: [1, 0, 0], bello: [0.8, 0, 0], divertente: [0.8, 0, 0], ma: [0, 0, 1],
};

export const embed = (w) => LEX[w] ?? [0, 0, 0];
const sigm = (v) => 1 / (1 + Math.exp(-v));

// un passo per parola: valori dei gate, del candidato, del cell state e dell'hidden state
export function run(words, forget = true) {
  let c = 0;
  return words.map((w) => {
    const [p, n, a] = embed(w);
    const f = forget ? sigm(4 - 9 * a) : 1;
    const i = sigm(9 * (p + n) - 4);
    const g = Math.tanh(2.5 * (p - n));
    const o = sigm(3);
    const prev = c;
    c = f * c + i * g;
    return { w, f, i, g, o, prev, c, h: o * Math.tanh(c) };
  });
}
