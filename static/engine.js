// =============================================================================
// REGRAS DA DAMA BRASILEIRA + ROBÔ
// Usado pela página (script.js) e pelo robô em segundo plano (bot-worker.js).
//
// Tabuleiro: lista de 64 casas (linha * 8 + coluna).
//   0 = vazia   1 = pedra branca   2 = dama branca   -1 = pedra vermelha   -2 = dama vermelha
// Vez: 1 = brancas (sobem)   -1 = vermelhas (descem)
// Jogada: { from, path: [casas onde pousa], caps: [casas capturadas], promo }
// =============================================================================
(function (root) {
    'use strict';

    // true  = tocou a última linha, vira dama na hora e continua capturando como dama
    // false = regra oficial: só vira dama se TERMINAR a jogada na última linha
    let damaImediata = true;

    const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    // RAIOS[casa][direção] = casas naquela diagonal, da mais perto para a mais longe
    const RAIOS = [];
    for (let s = 0; s < 64; s++) {
        RAIOS.push(DIRS.map(([dr, dc]) => {
            const casas = [];
            let r = (s >> 3) + dr, c = (s & 7) + dc;
            while (r >= 0 && r < 8 && c >= 0 && c < 8) { casas.push(r * 8 + c); r += dr; c += dc; }
            return casas;
        }));
    }

    const linhaDama = (cor) => (cor === 1 ? 0 : 7);

    function tabuleiroInicial() {
        const b = new Array(64).fill(0);
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            if ((r + c) % 2 === 0) continue;
            if (r < 3) b[r * 8 + c] = -1;
            if (r > 4) b[r * 8 + c] = 1;
        }
        return b;
    }

    // Todas as jogadas válidas. Captura é obrigatória e vale a "lei da maioria":
    // só pode a sequência que captura mais peças.
    function gerarJogadas(b, vez) {
        const capturas = [];
        let max = 0;

        function buscar(s, dama, from, path, caps, promo) {
            let achou = false;
            const raios = RAIOS[s];
            for (let d = 0; d < 4; d++) {
                const raio = raios[d];
                let i = 0;
                if (dama) while (i < raio.length && b[raio[i]] === 0) i++;
                if (i + 1 >= raio.length) continue;
                const alvo = raio[i];
                // peça já capturada continua no tabuleiro até o fim: não pode pular de novo
                if (b[alvo] * vez >= 0 || caps.includes(alvo)) continue;
                for (let j = i + 1; j < raio.length && b[raio[j]] === 0; j++) {
                    const pouso = raio[j];
                    achou = true;
                    const vira = !dama && damaImediata && (pouso >> 3) === linhaDama(vez);
                    path.push(pouso); caps.push(alvo);
                    buscar(pouso, dama || vira, from, path, caps, promo || vira);
                    path.pop(); caps.pop();
                    if (!dama) break;
                }
            }
            if (!achou && caps.length && caps.length >= max) {
                if (caps.length > max) { max = caps.length; capturas.length = 0; }
                capturas.push({
                    from, path: path.slice(), caps: caps.slice(),
                    promo: promo || (!dama && (s >> 3) === linhaDama(vez))
                });
            }
        }

        for (let s = 0; s < 64; s++) {
            const p = b[s];
            if (p * vez <= 0) continue;
            b[s] = 0; // a peça sai da casa enquanto captura
            buscar(s, p === 2 || p === -2, s, [], [], false);
            b[s] = p;
        }
        if (max > 0) return capturas;

        const simples = [];
        for (let s = 0; s < 64; s++) {
            const p = b[s];
            if (p * vez <= 0) continue;
            if (p === vez) {
                const d0 = vez === 1 ? 0 : 2;
                for (let d = d0; d < d0 + 2; d++) {
                    const t = RAIOS[s][d][0];
                    if (t !== undefined && b[t] === 0)
                        simples.push({ from: s, path: [t], caps: [], promo: (t >> 3) === linhaDama(vez) });
                }
            } else {
                for (let d = 0; d < 4; d++) for (const t of RAIOS[s][d]) {
                    if (b[t] !== 0) break;
                    simples.push({ from: s, path: [t], caps: [], promo: false });
                }
            }
        }
        return simples;
    }

    function aplicar(b, m) {
        const n = b.slice();
        const p = n[m.from];
        n[m.from] = 0;
        for (const c of m.caps) n[c] = 0;
        n[m.path[m.path.length - 1]] = m.promo ? Math.sign(p) * 2 : p;
        return n;
    }

    const chave = (b, vez) => b.join('') + (vez === 1 ? 'b' : 'v');

    // =========================================================================
    // ROBÔ: busca alfa-beta com aprofundamento gradual
    // =========================================================================
    const NIVEIS = {
        facil:   { prof: 2,  tempo: 300,  erro: 0.22, ruido: 45 },
        medio:   { prof: 4,  tempo: 700,  erro: 0,    ruido: 14 },
        dificil: { prof: 40, tempo: 1500, erro: 0,    ruido: 0 }
    };

    const MATE = 100000;
    const Z = [];
    let semente = 20261223;
    const rnd32 = () => { // números fixos para identificar posições (Zobrist)
        semente |= 0; semente = semente + 0x6D2B79F5 | 0;
        let t = Math.imul(semente ^ semente >>> 15, 1 | semente);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return (t ^ t >>> 14) >>> 0;
    };
    const novoZ = () => rnd32() * 1048576 + (rnd32() & 1048575);
    for (let s = 0; s < 64; s++) Z.push([novoZ(), novoZ(), 0, novoZ(), novoZ()]);
    // XOR em número de 52 bits, feito em duas metades
    const xor = (a, b) => {
        const ah = Math.floor(a / 67108864), bh = Math.floor(b / 67108864);
        return ((ah ^ bh) >>> 0) * 67108864 + (((a % 67108864) ^ (b % 67108864)) >>> 0);
    };
    const Z_VEZ = novoZ();

    function hash(b, vez) {
        let h = vez === 1 ? 0 : Z_VEZ;
        for (let s = 0; s < 64; s++) if (b[s]) h = xor(h, Z[s][b[s] + 2]);
        return h;
    }

    // Nota da posição para quem tem a vez (100 = uma pedra)
    function avaliar(b, vez) {
        let nota = 0, pb = 0, pv = 0, db = 0, dv = 0;
        for (let s = 0; s < 64; s++) {
            const p = b[s];
            if (!p) continue;
            const r = s >> 3, c = s & 7;
            if (p === 1) {
                pb++;
                const av = 7 - r;
                nota += 100 + av * 2 + (av >= 5 ? (av - 4) * 9 : 0);
                if (r === 7) nota += (c === 2 || c === 6) ? 9 : 5;
                if (c >= 2 && c <= 5 && r >= 2 && r <= 5) nota += 5;
                // apoiada por trás: mais difícil de capturar
                if (r < 7 && ((c > 0 && b[s + 7] > 0) || (c < 7 && b[s + 9] > 0))) nota += 3;
            } else if (p === -1) {
                pv++;
                nota -= 100 + r * 2 + (r >= 5 ? (r - 4) * 9 : 0);
                if (r === 0) nota -= (c === 1 || c === 5) ? 9 : 5;
                if (c >= 2 && c <= 5 && r >= 2 && r <= 5) nota -= 5;
                if (r > 0 && ((c > 0 && b[s - 9] < 0) || (c < 7 && b[s - 7] < 0))) nota -= 3;
            } else {
                // dama: vale mais na diagonal grande e fora dos cantos
                const v = 310 + (r + c === 7 ? 18 : 0) + (r > 0 && r < 7 && c > 0 && c < 7 ? 6 : 0);
                if (p === 2) { db++; nota += v; } else { dv++; nota -= v; }
            }
        }
        // quem está na frente quer trocar peças
        const total = pb + pv + db + dv;
        if (nota > 60) nota += (24 - total) * 2; else if (nota < -60) nota -= (24 - total) * 2;
        // finais muito difíceis de ganhar: poucas damas contra dama
        if (pb + pv === 0 && db && dv && Math.abs(db - dv) <= 1 && total <= 4) nota = nota / 6;
        return Math.round(nota) * vez;
    }

    const FIM_TEMPO = { tempo: true };
    let nos = 0, limite = 0, tabela = new Map(), historico = null, caminho = null, anteriores = null;

    function buscaAB(b, vez, prof, alfa, beta, ply) {
        if ((++nos & 511) === 0 && Date.now() > limite) throw FIM_TEMPO;
        const h = hash(b, vez);
        if (ply > 0 && (caminho.has(h) || anteriores.has(h))) return 0; // repetição

        const js = gerarJogadas(b, vez);
        if (!js.length) return -MATE + ply;
        // nunca avalia no meio de uma troca: captura é obrigatória, então segue até acalmar
        if (prof <= 0 && (!js[0].caps.length || ply > 60)) return avaliar(b, vez);
        if (js.length === 1 && ply < 40 && prof > 0) prof++; // jogada única não gasta profundidade

        const alfa0 = alfa;
        const t = tabela.get(h);
        if (t && t.prof >= prof && ply > 0) {
            if (t.tipo === 0) return t.nota;
            if (t.tipo === 1 && t.nota >= beta) return t.nota;
            if (t.tipo === 2 && t.nota <= alfa) return t.nota;
        }
        const id = (m) => m.from * 64 + m.path[m.path.length - 1];
        for (const m of js) m.ord = (t && t.melhor === id(m) ? 1e9 : 0) + (m.promo ? 1e8 : 0) + historico[id(m)];
        js.sort((x, y) => y.ord - x.ord);

        caminho.add(h);
        let melhor = -Infinity, melhorId = -1;
        for (let i = 0; i < js.length; i++) {
            const n = aplicar(b, js[i]);
            let v;
            if (i === 0) v = -buscaAB(n, -vez, prof - 1, -beta, -alfa, ply + 1);
            else {
                const red = (i > 3 && prof > 3 && !js[i].caps.length && !js[i].promo) ? 1 : 0;
                v = -buscaAB(n, -vez, prof - 1 - red, -alfa - 1, -alfa, ply + 1);
                if (v > alfa && (red || v < beta)) v = -buscaAB(n, -vez, prof - 1, -beta, -alfa, ply + 1);
            }
            if (v > melhor) { melhor = v; melhorId = id(js[i]); }
            if (v > alfa) alfa = v;
            if (alfa >= beta) { historico[melhorId] += prof * prof; break; }
        }
        caminho.delete(h);
        if (Math.abs(melhor) < MATE - 200)
            tabela.set(h, { prof, nota: melhor, melhor: melhorId, tipo: melhor <= alfa0 ? 2 : melhor >= beta ? 1 : 0 });
        return melhor;
    }

    // Escolhe a jogada do robô. `passadas` = posições que já aconteceram: [{b, vez}]
    function pensar(b, vez, nivel, passadas, tempoMax) {
        const cfg = NIVEIS[nivel] || NIVEIS.medio;
        const js = gerarJogadas(b, vez);
        if (js.length <= 1) return js[0] || null;
        if (Math.random() < cfg.erro) return js[Math.floor(Math.random() * js.length)];

        nos = 0;
        limite = Date.now() + Math.min(cfg.tempo, tempoMax || Infinity);
        tabela = new Map();
        historico = new Float64Array(4096);
        anteriores = new Set((passadas || []).map((p) => hash(p.b, p.vez)));
        caminho = new Set([hash(b, vez)]);

        // embaralha para não jogar sempre igual
        for (let i = js.length - 1; i > 0; i--) {
            const k = Math.floor(Math.random() * (i + 1)); [js[i], js[k]] = [js[k], js[i]];
        }
        for (const m of js) m.ruido = (Math.random() - 0.5) * 2 * cfg.ruido;

        let melhor = js[0], profFeita = 0;
        for (let prof = 1; prof <= cfg.prof; prof++) {
            let alfa = -Infinity, candidata = null;
            try {
                for (const m of js) {
                    // sem ruído dá para cortar; com ruído precisa da nota exata
                    const a = cfg.ruido ? -Infinity : alfa;
                    m.nota = -buscaAB(aplicar(b, m), -vez, prof - 1, -Infinity, -a, 1);
                    const v = m.nota + m.ruido;
                    if (v > alfa) { alfa = v; candidata = m; }
                }
            } catch (e) {
                if (e !== FIM_TEMPO) throw e;
                if (candidata) melhor = candidata;
                break;
            }
            melhor = candidata; profFeita = prof;
            const resto = js.filter((m) => m !== melhor);
            js.length = 0; js.push(melhor, ...resto);
            if (Math.abs(alfa) > MATE - 200) break; // já achou o fim do jogo
        }
        return { from: melhor.from, path: melhor.path, caps: melhor.caps, promo: melhor.promo, prof: profFeita, nos };
    }

    root.Damas = {
        tabuleiroInicial, gerarJogadas, aplicar, chave, pensar, avaliar, NIVEIS, linhaDama,
        configurar: (o) => { damaImediata = !!o.damaImediata; }
    };
})(typeof self !== 'undefined' ? self : globalThis);
