// =============================================================================
// SOM: tudo é tocado na hora pelo navegador, sem precisar de arquivos.
// Para usar os seus, coloque em static/sounds: musica.mp3 (fundo), move.mp3,
// capture.mp3, king.mp3, win.mp3, lose.mp3. O jogo troca sozinho.
// =============================================================================
const Som = (() => {
    'use strict';
    const seus = new Set((window.CONFIG && CONFIG.sons) || []);
    let ctx = null, canalMusica, canalSons, volMusica = 0.4, volSons = 0.8;
    let faixa = null, relogio = null, proximo = 0, compasso = 0;
    const arquivos = {}, cordas = new Map();

    const freq = (n) => 440 * Math.pow(2, (n - 69) / 12);

    // Corda de violão (Karplus-Strong): ruído que vai sendo suavizado
    function corda(c, nota) {
        if (cordas.has(nota)) return cordas.get(nota);
        const sr = c.sampleRate, dur = 1.9, buf = c.createBuffer(1, sr * dur, sr), d = buf.getChannelData(0);
        const f = freq(nota), periodo = sr / f - 0.5, N = Math.floor(periodo), frac = periodo - N;
        const anel = new Float32Array(N + 2);
        let lp = 0;
        for (let i = 0; i < anel.length; i++) { lp += 0.32 * (Math.random() * 2 - 1 - lp); anel[i] = lp; }
        const L = anel.length, perda = Math.pow(0.001, 1 / (f * (nota < 52 ? 2.6 : 1.9)));
        let k = 0, pico = 0;
        for (let i = 0; i < d.length; i++) {
            const a = anel[(k + L - N) % L], b = anel[(k + L - N - 1) % L], z = anel[(k + L - N - 2 + L) % L];
            const x = a * (1 - frac) + b * frac, y = b * (1 - frac) + z * frac;
            const s = perda * (x + y) / 2;
            anel[k] = s; k = (k + 1) % L;
            d[i] = s * Math.min(1, (d.length - i) / (sr * 0.15));
            pico = Math.max(pico, Math.abs(s));
        }
        for (let i = 0; i < d.length; i++) d[i] /= pico || 1;
        cordas.set(nota, buf);
        return buf;
    }

    function toca(c, saida, buf, t, vol, dur) {
        const s = c.createBufferSource(), g = c.createGain();
        s.buffer = buf; g.gain.setValueAtTime(vol, t);
        if (dur) { g.gain.setValueAtTime(vol, t + dur); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.12); }
        s.connect(g).connect(saida); s.start(t);
        if (dur) s.stop(t + dur + 0.15);
    }

    let ruidoBuf = null;
    function ruido(c, saida, t, dur, tipo, f, vol) {
        if (!ruidoBuf) {
            ruidoBuf = c.createBuffer(1, c.sampleRate * 0.3, c.sampleRate);
            const d = ruidoBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        const s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain();
        s.buffer = ruidoBuf; q.type = tipo; q.frequency.value = f; q.Q.value = 1.2;
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        s.connect(q).connect(g).connect(saida); s.start(t); s.stop(t + dur + 0.02);
    }

    function flauta(c, saida, nota, t, dur, vol) {
        const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), g2 = c.createGain(), v = c.createOscillator(), vg = c.createGain();
        o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = o2.frequency.value = freq(nota);
        v.frequency.value = 5; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(freq(nota) * 0.006, t + 0.4);
        v.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency); g2.gain.value = 0.25;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.05);
        g.gain.setValueAtTime(vol, t + Math.max(0.06, dur - 0.1)); g.gain.linearRampToValueAtTime(0, t + dur + 0.08);
        o.connect(g); o2.connect(g2).connect(g); g.connect(saida);
        for (const x of [o, o2, v]) { x.start(t); x.stop(t + dur + 0.12); }
    }

    // ---- Bossa: [baixo, quinta, acorde..., escala da melodia] ----
    const ACORDES = {
        Dm9: [38, 45, [53, 57, 60, 64]], G13: [43, 38, [53, 57, 59, 64]], C9: [48, 43, [52, 55, 59, 62]],
        A7: [45, 40, [55, 58, 61, 65]], Em7: [40, 47, [55, 59, 62, 66]], F7M: [41, 48, [52, 57, 60, 64]],
        Fm6: [41, 48, [53, 56, 60, 62]], C6: [48, 43, [52, 55, 57, 62]], Em7b: [40, 47, [55, 59, 62, 64]]
    };
    const HARMONIA = ['Dm9', 'G13', 'C9', 'A7', 'Dm9', 'G13', 'Em7b', 'A7', 'F7M', 'Fm6', 'Em7b', 'A7', 'Dm9', 'G13', 'C6', 'C6'];
    const BATIDA = [[0, 3, 6, 10, 13], [0, 4, 7, 10, 12]]; // em semicolcheias, dois compassos alternados
    const RITMOS = [[[0, 6], [6, 4], [10, 6]], [[2, 4], [6, 2], [8, 8]], [[0, 3], [3, 3], [6, 10]], [[4, 2], [6, 4], [12, 4]]];
    const S16 = 60 / 104 / 2; // duração da semicolcheia do compasso escrito
    let nivel = 1;

    function tocaCompasso(c, saida, t, n) {
        const [baixo, quinta, ac] = ACORDES[HARMONIA[n % 16]];
        toca(c, saida, corda(c, baixo), t, 0.42, S16 * 7);
        toca(c, saida, corda(c, quinta), t + S16 * 8, 0.34, S16 * 6);
        for (const p of BATIDA[n % 2]) ac.forEach((nota, i) =>
            toca(c, saida, corda(c, nota), t + p * S16 + i * 0.006, 0.13 + Math.random() * 0.03, S16 * 2.2));
        for (let i = 0; i < 16; i += 2) ruido(c, saida, t + i * S16, 0.05, 'highpass', 7000, i % 4 ? 0.022 : 0.012);
        // melodia entra na segunda volta e descansa na seguinte
        if (Math.floor(n / 16) % 2 === 1 && n % 4 !== 3) {
            for (const [ini, dur] of RITMOS[Math.floor(Math.random() * RITMOS.length)]) {
                nivel = Math.max(0, Math.min(5, nivel + [-1, -1, 1, 1, 2, -2][Math.floor(Math.random() * 6)]));
                flauta(c, saida, ac[nivel % 4] + 12 + (nivel > 3 ? 12 : 0), t + ini * S16, dur * S16 * 0.92, 0.075);
            }
        }
        return 16 * S16;
    }

    function agendar() {
        if (!ctx || ctx.state !== 'running') return;
        if (proximo < ctx.currentTime) proximo = ctx.currentTime + 0.1;
        while (proximo < ctx.currentTime + 1.5) proximo += tocaCompasso(ctx, canalMusica, proximo, compasso++);
    }

    function musica() {
        const ligada = ctx && volMusica > 0 && !document.hidden;
        if (seus.has('musica')) {
            if (!faixa) { faixa = new Audio('/static/sounds/musica.mp3'); faixa.loop = true; }
            faixa.volume = volMusica;
            if (ligada) faixa.play().catch(() => {}); else faixa.pause();
            return;
        }
        if (canalMusica) canalMusica.gain.setTargetAtTime(ligada ? volMusica * volMusica * 1.6 : 0, ctx.currentTime, 0.08);
        if (ligada && !relogio) { agendar(); relogio = setInterval(agendar, 400); }
        if (!ligada && relogio) { clearInterval(relogio); relogio = null; }
    }

    function madeira(t, f, vol) { // toque de peça no tabuleiro
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.07);
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        o.connect(g).connect(canalSons); o.start(t); o.stop(t + 0.12);
        ruido(ctx, canalSons, t, 0.035, 'bandpass', 2300, vol * 1.1);
    }

    const prontos = {
        move: (t) => madeira(t, 420, 0.6),
        capture: (t) => { madeira(t, 520, 0.7); madeira(t + 0.09, 300, 0.7); },
        king: (t) => [60, 64, 67, 72, 76].forEach((n, i) => toca(ctx, canalSons, corda(ctx, n), t + i * 0.08, 0.4)),
        win: (t) => [60, 64, 67, 72, 67, 72, 76, 79].forEach((n, i) => toca(ctx, canalSons, corda(ctx, n), t + i * 0.13, 0.45)),
        lose: (t) => [67, 63, 60, 55].forEach((n, i) => toca(ctx, canalSons, corda(ctx, n), t + i * 0.24, 0.45)),
        tique: (t) => madeira(t, 900, 0.22),
        balao: (t) => { flauta(ctx, canalSons, 79, t, 0.07, 0.18); flauta(ctx, canalSons, 84, t + 0.08, 0.09, 0.18); }
    };

    function acordar() { // o navegador só libera som depois do primeiro toque na tela
        if (!ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            ctx = new AC();
            const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
            canalMusica = ctx.createGain(); canalMusica.gain.value = 0; canalMusica.connect(comp);
            canalSons = ctx.createGain(); canalSons.gain.value = volSons; canalSons.connect(comp);
        }
        if (ctx.state !== 'running') ctx.resume().then(musica); else if (!relogio) musica();
    }
    document.addEventListener('visibilitychange', musica);

    return {
        acordar,
        tocar(tipo) {
            if (!volSons) return;
            if (seus.has(tipo)) {
                const a = arquivos[tipo] || (arquivos[tipo] = new Audio('/static/sounds/' + tipo + '.mp3'));
                a.volume = volSons; a.currentTime = 0; a.play().catch(() => {});
            } else if (ctx && ctx.state === 'running' && prontos[tipo]) prontos[tipo](ctx.currentTime);
        },
        volumes(m, s) { volMusica = m; volSons = s; if (canalSons) canalSons.gain.value = s; if (ctx) musica(); },
        _compasso: tocaCompasso // usado só em teste
    };
})();
