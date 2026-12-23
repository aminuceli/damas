// =============================================================================
// DAMAS: telas, partida, conexão online
// Regras e robô: engine.js   |   Música e sons: audio.js   |   Servidor: app.py
// =============================================================================
'use strict';

const $ = (id) => document.getElementById(id);
const MENSAGENS = CONFIG.mensagens;
const NOME_NIVEL = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil' };
const COR = { 1: 'brancas', '-1': 'vermelhas' };
const disco = (cor) => (cor === 1 ? '#disco-b' : '#disco-v');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
Damas.configurar({ damaImediata: CONFIG.damaImediata });

// ------------------------------------------------------------- PREFERÊNCIAS
const pref = { nome: '', modo: 'bot', nivel: 'medio', cor: '1', tempo: '60', musica: 40, sons: 80 };
try { Object.assign(pref, JSON.parse(localStorage.getItem('damas') || '{}')); } catch (e) { /* sem armazenamento */ }
function salvarPref() { try { localStorage.setItem('damas', JSON.stringify(pref)); } catch (e) { /* idem */ } }
const meuNome = () => pref.nome.trim() || 'Jogador';

// Lugar na sala online, para voltar se a internet cair ou a página recarregar
let vaga = null;
try { vaga = JSON.parse(sessionStorage.getItem('damas-vaga')); } catch (e) { /* idem */ }
function guardarVaga(v) {
    vaga = v;
    try { v ? sessionStorage.setItem('damas-vaga', JSON.stringify(v)) : sessionStorage.removeItem('damas-vaga'); } catch (e) { /* idem */ }
}

// ------------------------------------------------------------------- TELAS
function mostrarTela(nome) {
    for (const t of ['inicio', 'espera', 'jogo']) $('tela-' + t).classList.toggle('hidden', t !== nome);
}
function fecharJanelas() { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); }
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => {
    if (e.target === d && d.id !== 'd-fim') d.close(); // toque fora fecha
}));

function avisar(titulo, texto, sim, aoConfirmar, nao) {
    $('aviso-titulo').textContent = titulo;
    $('aviso-texto').textContent = texto;
    $('aviso-sim').textContent = sim || 'Entendi';
    $('aviso-nao').textContent = nao || '';
    $('aviso-nao').classList.toggle('hidden', !nao);
    $('aviso-sim').onclick = () => { $('d-aviso').close(); if (aoConfirmar) aoConfirmar(); };
    if (!$('d-aviso').open) $('d-aviso').showModal();
}

function trocarAba(modo) {
    pref.modo = modo;
    document.querySelector('.painel').dataset.modo = modo;
    document.querySelectorAll('[data-aba]').forEach((b) => b.setAttribute('aria-selected', b.dataset.aba === modo));
    salvarPref();
}
document.querySelectorAll('[data-aba]').forEach((b) => b.addEventListener('click', () => trocarAba(b.dataset.aba)));
document.querySelectorAll('.opcoes').forEach((g) => {
    const marcar = () => g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === pref[g.dataset.pref]));
    g.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) { pref[g.dataset.pref] = b.dataset.v; salvarPref(); marcar(); }
    });
    marcar();
});
$('nome').value = pref.nome;
$('nome').addEventListener('input', (e) => { pref.nome = e.target.value; salvarPref(); });
for (const [id, k] of [['vol-musica', 'musica'], ['vol-sons', 'sons']]) {
    $(id).value = pref[k];
    $(id).addEventListener('input', (e) => { pref[k] = +e.target.value; salvarPref(); aplicarVolumes(); });
}
$('vol-sons').addEventListener('change', () => Som.tocar('move'));
function aplicarVolumes() { Som.volumes(pref.musica / 100, pref.sons / 100); }
aplicarVolumes();
trocarAba(['bot', 'online', 'local'].includes(pref.modo) ? pref.modo : 'bot');
document.addEventListener('pointerup', Som.acordar);
document.addEventListener('keydown', Som.acordar);

// ------------------------------------------------------------- TELA CHEIA
const raiz = document.documentElement;
const pedirCheia = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
const emCheia = () => document.fullscreenElement || document.webkitFullscreenElement;
if (!pedirCheia) document.querySelectorAll('.so-tela-cheia').forEach((b) => b.classList.add('hidden')); // iPhone não permite
function alternarCheia() {
    if (emCheia()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else { const p = pedirCheia.call(raiz); if (p) p.catch(() => {}); }
}
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => {
    document.querySelectorAll('.so-tela-cheia use').forEach((u) => u.setAttribute('href', emCheia() ? '#i-menor' : '#i-cheia'));
});

// --------------------------------------------------- TABULEIRO DE MADEIRA
(function pintarMadeira() {
    const cv = $('madeira'), x = cv.getContext('2d'), T = cv.width, B = T * 0.05, Q = (T - 2 * B) / 8;
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    function tabua(px, py, w, h, base, veio, emPe) {
        x.save(); x.beginPath(); x.rect(px, py, w, h); x.clip();
        x.fillStyle = base; x.fillRect(px, py, w, h);
        const comp = emPe ? h : w, larg = emPe ? w : h, fase = rnd() * 9, onda = 3 + rnd() * 7;
        for (let i = -10; i < larg + 10; i += 1.5 + rnd() * 4.5) {
            x.strokeStyle = veio; x.globalAlpha = 0.05 + rnd() * 0.2; x.lineWidth = 0.6 + rnd() * 2;
            x.beginPath();
            for (let k = 0; k <= comp; k += comp / 12) {
                const d = i + Math.sin(k / comp * 3 + fase + i * 0.014) * onda;
                emPe ? x.lineTo(px + d, py + k) : x.lineTo(px + k, py + d);
            }
            x.stroke();
        }
        x.globalAlpha = rnd() * 0.1; x.fillStyle = rnd() > 0.5 ? '#fff' : '#000'; x.fillRect(px, py, w, h);
        x.restore();
    }
    tabua(0, 0, T, B, '#47210f', '#140601', false); tabua(0, T - B, T, B, '#47210f', '#140601', false);
    for (const lado of [0, T - B]) { // laterais com corte em 45 graus
        x.save(); x.beginPath();
        if (lado === 0) { x.moveTo(0, 0); x.lineTo(B, B); x.lineTo(B, T - B); x.lineTo(0, T); }
        else { x.moveTo(T, 0); x.lineTo(T - B, B); x.lineTo(T - B, T - B); x.lineTo(T, T); }
        x.clip(); tabua(lado, 0, B, T, '#4f2613', '#140601', true); x.restore();
    }
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const escura = (r + c) % 2;
        tabua(B + c * Q, B + r * Q, Q + 0.5, Q + 0.5, escura ? '#74401f' : '#e3bd82', escura ? '#2a0f03' : '#9a6630', !!escura);
        x.strokeStyle = 'rgba(30,10,0,.35)'; x.lineWidth = 1.5; x.strokeRect(B + c * Q, B + r * Q, Q, Q);
    }
    x.strokeStyle = '#d9a441'; x.lineWidth = 5; x.strokeRect(B - 7, B - 7, T - 2 * B + 14, T - 2 * B + 14);
    x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 3; x.strokeRect(B - 2, B - 2, T - 2 * B + 4, T - 2 * B + 4);
    const luz = x.createLinearGradient(0, 0, T, T);
    luz.addColorStop(0, 'rgba(255,240,205,.17)'); luz.addColorStop(0.5, 'rgba(255,240,205,0)'); luz.addColorStop(1, 'rgba(0,0,0,.22)');
    x.fillStyle = luz; x.fillRect(0, 0, T, T);
})();

const areaCasas = $('casas');
const casas = {}; // casa -> botão
for (let s = 0; s < 64; s++) {
    if (((s >> 3) + (s & 7)) % 2 === 0) continue;
    const b = document.createElement('button');
    b.className = 'casa'; b.dataset.s = s;
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocarCasa(s); } });
    areaCasas.appendChild(b); casas[s] = b;
}

// ============================================================================
// PARTIDA
// ============================================================================
let G = null; // partida atual

function novaPartida(o) {
    if (G) G.morta = true;
    clearTimeout(novaPartida.fim);
    fecharJanelas();
    document.querySelectorAll('.balao').forEach((b) => b.remove());
    G = {
        modo: o.modo, b: o.b || Damas.tabuleiroInicial(), vez: o.vez || 1, lance: o.lance || 0,
        cor: o.cor,                 // minha cor (no modo "dois aqui" fica 1 = tabuleiro visto pelas brancas)
        nivel: o.nivel, tempo: o.tempo, prazo: null, avisou: null,
        jogadores: o.jogadores,     // { cor: { nome, vitorias } }
        historico: [], vezes: {}, semProgresso: 0,
        jogadas: [], sel: null, passo: 0, seqs: [], ocupado: false,
        ultima: [], fim: null, pecas: {}, fila: Promise.resolve(), ultimaFala: 0
    };
    areaCasas.querySelectorAll('.peca').forEach((p) => p.remove());
    for (const s in casas) {
        const v = visao(+s);
        casas[s].style.setProperty('--l', v >> 3); casas[s].style.setProperty('--c', v & 7);
        casas[s].style.order = v;
    }
    $('b-msg').classList.toggle('hidden', G.modo === 'local');
    $('b-desistir').classList.toggle('hidden', G.modo === 'local');
    montarJogadores();
    mostrarTela('jogo');
    iniciarVez(o.restante);
    return G;
}

const visao = (s) => (G.cor === -1 ? 63 - s : s); // minhas peças sempre embaixo
const minhaVez = () => G && !G.fim && !G.ocupado && (G.modo === 'local' || G.vez === G.cor);
const pousoFinal = (m) => m.path[m.path.length - 1];

function iniciarVez(restante) {
    G.jogadas = Damas.gerarJogadas(G.b, G.vez);
    G.sel = null; G.passo = 0; G.seqs = []; G.ocupado = false; G.avisou = null;
    G.historico.push({ b: G.b.slice(), vez: G.vez });
    G.prazo = G.tempo ? performance.now() + (restante != null ? restante : G.tempo * 1000) : null;
    if (G.modo !== 'online') {
        // online quem decide o fim é o servidor
        const k = Damas.chave(G.b, G.vez);
        G.vezes[k] = (G.vezes[k] || 0) + 1;
        if (!G.jogadas.length) { desenhar(); return terminar(-G.vez, G.b.some((p) => p * G.vez > 0) ? 'bloqueado' : 'pecas'); }
        if (G.vezes[k] >= 3) { desenhar(); return terminar(0, 'repeticao'); }
        if (G.semProgresso >= CONFIG.lancesSemProgresso) { desenhar(); return terminar(0, 'progresso'); }
    }
    desenhar();
    if (G.modo === 'bot' && G.vez !== G.cor) vezDoRobo(G);
}

// Aplica a jogada depois que a animação terminou
function concluir(m, restante) {
    const era = G.b[m.from];
    G.semProgresso = m.caps.length || Math.abs(era) === 1 ? 0 : G.semProgresso + 1;
    G.b = Damas.aplicar(G.b, m);
    G.ultima = [m.from, ...m.path];
    G.vez = -G.vez; G.lance++;
    iniciarVez(restante);
}

// ------------------------------------------------------------------ DESENHO
function criarPeca(v) {
    const el = document.createElement('div');
    el.className = 'peca';
    const d = `<use href="${disco(Math.sign(v))}"/>`;
    el.innerHTML = `<div class="corpo"><svg>${d}</svg><svg class="cima">${d}</svg><svg class="rei"><use href="#coroa"/></svg></div>`;
    el.dataset.v = Math.sign(v);
    return el;
}
function posicionar(el, s) {
    const v = visao(s);
    el.style.setProperty('--l', v >> 3); el.style.setProperty('--c', v & 7);
}

function desenhar() {
    const vez = minhaVez();
    const podem = new Set(vez ? G.jogadas.map((m) => m.from) : []);
    const captura = vez && G.jogadas.length && G.jogadas[0].caps.length > 0;
    const presas = new Set(G.passo ? G.seqs[0].caps.slice(0, G.passo) : []);
    const emMeio = G.passo > 0;
    const onde = emMeio ? G.seqs[0].path[G.passo - 1] : G.sel;

    // peças: reaproveita as que já estão na tela
    const b = G.b.slice();
    if (emMeio) {
        const m = G.seqs[0];
        b[onde] = subiu(m, G.passo) ? Math.sign(b[m.from]) * 2 : b[m.from];
        if (onde !== m.from) b[m.from] = 0;
    }
    for (let s = 0; s < 64; s++) {
        let el = G.pecas[s];
        if (el && (!b[s] || +el.dataset.v !== Math.sign(b[s]))) { el.remove(); delete G.pecas[s]; el = null; }
        if (!b[s]) continue;
        if (!el) { el = G.pecas[s] = criarPeca(b[s]); posicionar(el, s); areaCasas.appendChild(el); }
        else posicionar(el, s);
        el.className = 'peca';
        el.classList.toggle('dama', Math.abs(b[s]) === 2);
        const pode = emMeio ? vez && s === onde : podem.has(s);
        el.classList.toggle('pode', pode);
        el.classList.toggle('deve', pode && !!captura);
        el.classList.toggle('sel', vez && s === onde);
        el.classList.toggle('presa', presas.has(s));
    }
    const alvos = new Set(vez && G.sel !== null ? G.seqs.map((m) => m.path[G.passo]) : []);
    for (const s in casas) {
        casas[s].classList.toggle('alvo', alvos.has(+s));
        casas[s].classList.toggle('ultima', G.ultima.includes(+s));
        const p = b[s];
        casas[s].setAttribute('aria-label', 'abcdefgh'[s & 7] + (8 - (s >> 3)) + (p ? `, ${Math.abs(p) === 2 ? 'dama' : 'pedra'} ${p > 0 ? 'branca' : 'vermelha'}` : ', vazia') + (alvos.has(+s) ? ', pode mover para cá' : ''));
    }
    atualizarJogadores();

    let txt;
    if (G.fim) txt = 'Fim de jogo';
    else if (G.modo === 'bot' && G.vez !== G.cor) txt = 'Robô pensando...';
    else if (G.modo === 'online' && G.vez !== G.cor) txt = `Vez de ${G.jogadores[G.vez].nome}`;
    else if (emMeio) txt = 'Continue capturando!';
    else {
        const quem = G.modo === 'local' ? `Vez das ${COR[G.vez]}` : 'Sua vez';
        txt = captura ? `${quem}: captura obrigatória` : quem;
    }
    $('situacao').textContent = txt;
    $('situacao').parentElement.classList.toggle('captura', !!captura);
}

// A peça já virou dama depois de `passos` saltos?
function subiu(m, passos) {
    const p = G.b[m.from];
    if (Math.abs(p) === 2) return true;
    if (!m.promo) return false;
    if (passos >= m.path.length) return true;
    return CONFIG.damaImediata && m.path.slice(0, passos).some((s) => (s >> 3) === Damas.linhaDama(Math.sign(p)));
}

function montarJogadores() {
    for (const [id, cor] of [['jog-cima', -G.cor], ['jog-baixo', G.cor]]) {
        const el = $(id);
        el.innerHTML = `<svg><use href="${disco(cor)}"/></svg><div class="quem"><b></b><div class="presas"></div></div><div class="relogio"></div>`;
        el.dataset.cor = cor; el.classList.remove('fora');
        const j = G.jogadores[cor], nome = el.querySelector('b');
        nome.textContent = j.nome;
        if (j.vitorias) { const e = document.createElement('em'); e.textContent = `${j.vitorias} ${j.vitorias === 1 ? 'vitória' : 'vitórias'}`; nome.appendChild(e); }
    }
}
const barraDe = (cor) => (+$('jog-baixo').dataset.cor === cor ? $('jog-baixo') : $('jog-cima'));

function atualizarJogadores() {
    for (const cor of [1, -1]) {
        const el = barraDe(cor);
        el.classList.toggle('vez', !G.fim && G.vez === cor);
        const n = 12 - G.b.filter((p) => p * cor < 0).length, tem = el.querySelector('.presas');
        if (tem.childElementCount !== n) tem.innerHTML = `<svg><use href="${disco(-cor)}"/></svg>`.repeat(n);
        tem.setAttribute('aria-label', `${n} capturadas`);
    }
    atualizarRelogio();
}

// ------------------------------------------------------------------ RELÓGIO
function atualizarRelogio() {
    if (!G) return;
    for (const cor of [1, -1]) {
        const el = barraDe(cor).querySelector('.relogio');
        if (!G.tempo) { el.textContent = ''; continue; }
        let seg = G.tempo;
        if (G.vez === cor && G.prazo && !G.fim) seg = Math.max(0, Math.ceil((G.prazo - performance.now()) / 1000));
        const txt = `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`;
        if (el.textContent !== txt) el.textContent = txt;
        const acaba = !G.fim && G.vez === cor && seg <= 10;
        el.classList.toggle('acabando', acaba);
        if (acaba && seg > 0 && G.avisou !== seg && (G.modo === 'local' || cor === G.cor)) { G.avisou = seg; Som.tocar('tique'); }
    }
    // online quem encerra é o servidor
    if (G.prazo && !G.fim && G.modo !== 'online' && performance.now() > G.prazo) terminar(-G.vez, 'tempo');
}
setInterval(atualizarRelogio, 200);
let escondidoEm = 0;
document.addEventListener('visibilitychange', () => { // contra o robô ou a dois, o tempo para se trocar de app
    if (document.hidden) escondidoEm = performance.now();
    else if (G && G.prazo && G.modo !== 'online') G.prazo += performance.now() - escondidoEm;
});

// ------------------------------------------------------------ MINHA JOGADA
function selecionar(s) {
    G.sel = s; G.seqs = G.jogadas.filter((m) => m.from === s); G.passo = 0;
    desenhar();
}

function tocarCasa(s) {
    if (!minhaVez()) return;
    if (G.sel !== null && G.seqs.some((m) => m.path[G.passo] === s)) return avancar(s);
    if (G.passo) return; // no meio da captura só vale continuar
    // tocou direto no fim de uma captura com caminho único
    const ate = G.sel !== null ? G.seqs.filter((m) => pousoFinal(m) === s) : [];
    if (ate.length === 1) { G.seqs = ate; return avancar(ate[0].path[0]); }
    if (G.jogadas.some((m) => m.from === s)) selecionar(s);
    else {
        if (G.b[s] * G.vez > 0 && G.jogadas.length && G.jogadas[0].caps.length) {
            $('situacao').textContent = G.jogadas[0].caps.length > 1 ? `Obrigatório capturar ${G.jogadas[0].caps.length} peças` : 'Você precisa capturar';
        }
        if (G.sel !== null) { G.sel = null; G.seqs = []; desenhar(); }
    }
}

// Dá um passo da jogada; se só resta um caminho, segue sozinho até o fim
async function avancar(s, arrastada) {
    const g = G;
    g.seqs = g.seqs.filter((m) => m.path[g.passo] === s);
    g.ocupado = true;
    let semAnimar = arrastada;
    for (;;) {
        await animarPasso(g, g.seqs[0], g.passo, semAnimar);
        if (g !== G || g.fim) return;
        semAnimar = false;
        g.passo++;
        if (g.passo === g.seqs[0].path.length) break;
        const prox = new Set(g.seqs.map((m) => m.path[g.passo]));
        if (prox.size > 1) { g.ocupado = false; desenhar(); return; } // a pessoa escolhe
    }
    const m = g.seqs[0];
    if (g.modo === 'online') {
        g.pendente = { from: m.from, path: m.path, lance: g.lance };
        socket.emit('make_move', g.pendente);
    }
    if (g.modo === 'bot' && m.caps.length > 1) falaRobo(['😅', '😤'], 0.7);
    concluir(m);
}

// Move a peça de um pouso ao próximo
async function animarPasso(g, m, i, semAnimar) {
    const de = i ? m.path[i - 1] : m.from, para = m.path[i], el = g.pecas[de];
    if (!el) return;
    const eraDama = subiu(m, i);
    for (const s in casas) casas[s].classList.remove('alvo');
    el.classList.remove('pode', 'deve', 'sel');
    el.classList.add('andando');
    if (semAnimar) el.classList.add('arrasta');
    if (de !== para) { delete g.pecas[de]; g.pecas[para] = el; }
    posicionar(el, para);
    if (!semAnimar) await espera(230);
    if (g !== G) return;
    if (m.caps[i] !== undefined) { const c = g.pecas[m.caps[i]]; if (c) c.classList.add('presa'); }
    const virou = !eraDama && subiu(m, i + 1);
    if (virou) el.classList.add('dama', 'coroada');
    Som.tocar(virou ? 'king' : m.caps.length ? 'capture' : 'move');
    if (i === m.path.length - 1) {
        for (const c of m.caps) if (g.pecas[c]) g.pecas[c].classList.add('some');
        if (m.caps.length) await espera(200);
    } else await espera(90);
    el.classList.remove('arrasta', 'andando');
}

async function animarJogada(g, m) {
    g.ocupado = true; g.sel = null;
    desenhar();
    for (let i = 0; i < m.path.length; i++) { await animarPasso(g, m, i); if (g !== G || g.fim) return false; }
    return true;
}

// Toque e arraste no tabuleiro
let arraste = null;
function casaNoPonto(e) {
    const r = areaCasas.getBoundingClientRect();
    const c = Math.floor((e.clientX - r.left) / r.width * 8), l = Math.floor((e.clientY - r.top) / r.height * 8);
    return c < 0 || c > 7 || l < 0 || l > 7 ? -1 : visao(l * 8 + c);
}
areaCasas.addEventListener('pointerdown', (e) => {
    if (!minhaVez() || arraste || e.button > 0) return;
    const s = casaNoPonto(e);
    const atual = G.passo ? G.seqs[0].path[G.passo - 1] : null;
    if (s < 0) return;
    const alvo = G.sel !== null && G.seqs.some((m) => m.path[G.passo] === s);
    if (!alvo && (s === atual || (atual === null && G.jogadas.some((m) => m.from === s)))) {
        const ja = G.sel === s;
        if (atual === null && !ja) selecionar(s);
        arraste = { s, id: e.pointerId, x: e.clientX, y: e.clientY, moveu: false, ja, g: G };
        try { areaCasas.setPointerCapture(e.pointerId); } catch (err) { /* sem captura */ }
    } else tocarCasa(s);
});
areaCasas.addEventListener('pointermove', (e) => {
    if (!arraste || e.pointerId !== arraste.id) return;
    if (arraste.g !== G || G.fim) { arraste = null; return; }
    if (!arraste.moveu && Math.hypot(e.clientX - arraste.x, e.clientY - arraste.y) < 7) return;
    arraste.moveu = true;
    const el = G.pecas[arraste.s], r = areaCasas.getBoundingClientRect(), q = r.width / 8;
    if (!el) return;
    el.classList.add('arrasta');
    el.style.setProperty('--c', (e.clientX - r.left) / q - 0.5);
    el.style.setProperty('--l', (e.clientY - r.top) / q - 0.5);
});
function soltar(e) {
    if (!arraste || e.pointerId !== arraste.id) return;
    const a = arraste; arraste = null;
    if (a.g !== G || G.fim) return;
    if (!a.moveu) { if (a.ja && !G.passo) { G.sel = null; G.seqs = []; desenhar(); } return; }
    const s = e.type === 'pointerup' ? casaNoPonto(e) : -1;
    if (minhaVez() && s >= 0) {
        if (G.seqs.some((m) => m.path[G.passo] === s)) return void avancar(s, true);
        const ate = G.passo ? [] : G.seqs.filter((m) => pousoFinal(m) === s);
        if (ate.length === 1) { G.seqs = ate; return void avancar(ate[0].path[0]); }
    }
    desenhar(); // volta para o lugar
}
areaCasas.addEventListener('pointerup', soltar);
areaCasas.addEventListener('pointercancel', soltar);

// ------------------------------------------------------------------- ROBÔ
let robo = null, pedidoRobo = 0;
const respostas = {};
try {
    robo = new Worker('/static/bot-worker.js?v=' + CONFIG.versao);
    robo.onmessage = (e) => { const f = respostas[e.data.id]; delete respostas[e.data.id]; if (f) f(e.data.jogada); };
    robo.onerror = () => { robo = null; for (const k in respostas) { respostas[k](null); delete respostas[k]; } };
} catch (e) { robo = null; }

function pensarRobo(g) {
    const d = { b: g.b, vez: g.vez, nivel: g.nivel, passadas: g.historico, damaImediata: CONFIG.damaImediata };
    const direto = () => Damas.pensar(d.b.slice(), d.vez, d.nivel, d.passadas, 600);
    if (!robo) return Promise.resolve(direto());
    return new Promise((ok) => {
        d.id = ++pedidoRobo;
        respostas[d.id] = (m) => ok(m || direto());
        robo.postMessage(d);
    });
}
async function vezDoRobo(g) {
    const [m] = await Promise.all([pensarRobo(g), espera(650 + Math.random() * 500)]);
    if (g !== G || g.fim) return;
    if (!(await animarJogada(g, m))) return;
    if (m.caps.length > 1) falaRobo(['😂', '😎'], 0.7);
    else if (m.promo) falaRobo(['👑', '🔥'], 0.7);
    concluir(m);
}

// --------------------------------------------------------------- MENSAGENS
MENSAGENS.forEach((t, i) => {
    const b = document.createElement('button');
    b.textContent = t;
    b.addEventListener('click', () => { $('d-msg').close(); enviarMsg(i); });
    $('lista-msg').appendChild(b);
});
function enviarMsg(i) {
    if (!G) return;
    if (G.modo === 'online') return void socket.emit('quick_msg', { i });
    balao(G.cor, MENSAGENS[i]);
    falaRobo(['😎', '🤝', '🔥', '🙏', '🤔', '😂'], 0.85, 1300);
}
function balao(cor, texto) {
    const el = barraDe(cor);
    el.querySelectorAll('.balao').forEach((b) => b.remove());
    const d = document.createElement('div');
    d.className = 'balao'; d.setAttribute('role', 'status'); d.textContent = texto;
    el.appendChild(d); Som.tocar('balao');
    setTimeout(() => d.remove(), 3600);
}
// O robô usa as mesmas mensagens, escolhidas pelo emoji
function falaRobo(emojis, chance, atraso = 500) {
    const g = G, agora = performance.now();
    if (Math.random() > chance || agora - g.ultimaFala < 4000) return;
    g.ultimaFala = agora;
    const opcoes = MENSAGENS.filter((t) => emojis.some((e) => t.startsWith(e)));
    if (!opcoes.length) return;
    setTimeout(() => { if (g === G) balao(-g.cor, opcoes[Math.floor(Math.random() * opcoes.length)]); }, atraso);
}

// ------------------------------------------------------------ FIM DE JOGO
function terminar(vencedor, motivo, vitorias) {
    if (G.fim) return;
    G.fim = { vencedor, motivo }; arraste = null;
    if (vitorias) for (const c of [1, -1]) G.jogadores[c].vitorias = vitorias[c];
    else if (vencedor) G.jogadores[vencedor].vitorias++;
    // desfaz captura pela metade
    if (G.passo) { G.passo = 0; G.seqs = []; }
    G.sel = null;
    const barras = {}; for (const c of [1, -1]) barras[c] = barraDe(c).classList.contains('fora');
    montarJogadores();
    for (const c of [1, -1]) barraDe(c).classList.toggle('fora', barras[c]);
    desenhar();

    const local = G.modo === 'local', ganhei = vencedor === G.cor;
    const quem = vencedor ? G.jogadores[-vencedor].nome : '';
    const eu = !local && !ganhei; // quem perdeu fui eu
    const motivos = {
        pecas: eu ? 'Você ficou sem peças.' : `${quem} ficou sem peças.`,
        bloqueado: eu ? 'Você ficou sem movimentos.' : `${quem} ficou sem movimentos.`,
        tempo: eu ? 'Seu tempo acabou.' : `O tempo de ${quem} acabou.`,
        saiu: `${quem} saiu da partida.`,
        desconectou: eu ? 'Você ficou desconectado.' : `${quem} perdeu a conexão.`,
        desistiu: eu ? 'Você desistiu.' : `${quem} desistiu.`,
        repeticao: 'A mesma posição se repetiu 3 vezes.',
        progresso: 'Foram 20 lances de cada lado só com damas, sem captura.'
    };
    $('fim-titulo').textContent = !vencedor ? 'Empate' : local ? `Vitória das ${COR[vencedor]}!` : ganhei ? 'Você venceu!' : 'Você perdeu';
    $('fim-texto').textContent = motivos[motivo] || '';
    $('fim-placar').textContent = `Placar: ${G.jogadores[G.cor].nome} ${G.jogadores[G.cor].vitorias} x ${G.jogadores[-G.cor].vitorias} ${G.jogadores[-G.cor].nome}`;
    $('fim-disco').setAttribute('href', disco(vencedor || G.cor));
    $('fim-coroa').style.display = vencedor ? '' : 'none';
    $('b-revanche').textContent = 'Jogar de novo'; $('b-revanche').disabled = false;
    if (vencedor) Som.tocar(local || ganhei ? 'win' : 'lose');
    if (G.modo === 'bot') { G.ultimaFala = 0; falaRobo(['🤝'], 1, 300); }
    novaPartida.fim = setTimeout(() => { fecharJanelas(); $('d-fim').showModal(); }, 1100);
}
$('d-fim').addEventListener('cancel', (e) => e.preventDefault());

// ------------------------------------------------- INÍCIO DE CADA MODO
function jogarBot(cor, vit) {
    novaPartida({
        modo: 'bot', cor, nivel: pref.nivel, tempo: +pref.tempo,
        jogadores: { [cor]: { nome: meuNome(), vitorias: vit ? vit[0] : 0 }, [-cor]: { nome: `Robô ${NOME_NIVEL[pref.nivel]}`, vitorias: vit ? vit[1] : 0 } }
    });
    falaRobo(['👋'], 1, 700);
}
function jogarLocal(vit) {
    novaPartida({
        modo: 'local', cor: 1, tempo: +pref.tempo,
        jogadores: { 1: { nome: 'Brancas', vitorias: vit ? vit[1] : 0 }, '-1': { nome: 'Vermelhas', vitorias: vit ? vit[-1] : 0 } }
    });
}
function voltarInicio() {
    if (G) { G.morta = true; G = null; }
    clearTimeout(novaPartida.fim);
    guardarVaga(null);
    fecharJanelas();
    mostrarTela('inicio');
}

const ACOES = {
    'jogar-bot': () => jogarBot(+pref.cor),
    'jogar-local': () => jogarLocal(),
    'criar-sala': () => precisaServidor() && socket.emit('create_room', { nome: meuNome(), tempo: +pref.tempo, privada: $('privada').checked }),
    'cancelar-sala': () => { socket.emit('leave'); voltarInicio(); },
    convidar: async () => {
        const url = `${location.origin}/?sala=${vaga.sala}`, texto = `Vem jogar damas comigo! Sala ${vaga.sala}`;
        try {
            if (navigator.share) return await navigator.share({ title: 'Damas', text: texto, url });
            await navigator.clipboard.writeText(`${texto}: ${url}`);
            avisar('Convite copiado', 'Cole no WhatsApp e mande para quem vai jogar.');
        } catch (e) { if (e.name !== 'AbortError') avisar('Mande este endereço', url); }
    },
    som: () => $('d-som').showModal(),
    'tela-cheia': alternarCheia,
    mensagens: () => $('d-msg').showModal(),
    fechar: (b) => b.closest('dialog').close(),
    desistir: () => G && !G.fim && avisar('Desistir da partida?', 'A vitória fica com o adversário.', 'Desistir', () => {
        if (!G || G.fim) return;
        if (G.modo === 'online') socket.emit('resign'); else terminar(-G.cor, 'desistiu');
    }, 'Continuar jogando'),
    sair: () => {
        const sair = () => { if (G && G.modo === 'online') socket.emit('leave'); voltarInicio(); };
        if (!G || G.fim) return sair();
        avisar('Sair da partida?', G.modo === 'online' ? 'Quem sai perde a partida.' : 'A partida atual será perdida.', 'Sair', sair, 'Continuar jogando');
    },
    revanche: () => {
        if (G.modo === 'online') {
            socket.emit('rematch');
            $('b-revanche').textContent = 'Esperando o adversário...'; $('b-revanche').disabled = true;
        } else if (G.modo === 'bot') jogarBot(-G.cor, [G.jogadores[G.cor].vitorias, G.jogadores[-G.cor].vitorias]); // troca de cor
        else jogarLocal({ 1: G.jogadores[1].vitorias, '-1': G.jogadores[-1].vitorias });
    },
    'ver-tabuleiro': () => { $('d-fim').close(); $('situacao').parentElement.classList.remove('captura'); $('situacao').innerHTML = '<button class="principal" data-acao="abrir-fim">Ver resultado</button>'; },
    'abrir-fim': () => $('d-fim').showModal(),
    voltar: () => { if (G && G.modo === 'online') socket.emit('leave'); voltarInicio(); }
};
document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (b && ACOES[b.dataset.acao]) ACOES[b.dataset.acao](b);
});

// ============================================================================
// ONLINE
// ============================================================================
const socket = io({ transports: ['websocket', 'polling'], reconnection: true });

function precisaServidor() {
    if (socket.connected) return true;
    avisar('Sem conexão', 'Ainda estou conectando ao servidor. Espere alguns segundos e tente de novo.');
    return false;
}
function entrarSala(codigo) { if (precisaServidor()) socket.emit('join_game', { codigo, nome: meuNome() }); }

$('form-codigo').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = $('codigo').value.trim().toUpperCase();
    if (c.length === 4) entrarSala(c); else avisar('Código incompleto', 'O código da sala tem 4 letras ou números.');
});

// Convite pelo link: /?sala=ABCD
const convite = new URLSearchParams(location.search).get('sala');
if (convite) {
    history.replaceState(null, '', location.pathname);
    trocarAba('online');
    $('codigo').value = convite.slice(0, 4).toUpperCase();
}
let conviteAberto = false;

socket.on('connect', () => {
    if (vaga) socket.emit('rejoin', vaga);
    else if (convite && !conviteAberto) {
        conviteAberto = true;
        avisar('Você foi convidado', `Entrar na sala ${$('codigo').value} como ${meuNome()}?`, 'Entrar', () => entrarSala($('codigo').value), 'Mudar meu nome');
    }
});
socket.on('disconnect', () => {
    if (G && G.modo === 'online' && !G.fim) $('situacao').textContent = 'Sem conexão. Tentando voltar...';
    $('lista-salas').innerHTML = '<p class="vazio">Conectando ao servidor...</p>';
});
socket.on('rejoin_failed', () => {
    const jogando = G && G.modo === 'online', esperando = !$('tela-espera').classList.contains('hidden');
    guardarVaga(null);
    if (jogando || esperando) { voltarInicio(); avisar('A sala foi encerrada', 'A conexão ficou fora do ar tempo demais.'); }
});
socket.on('error_msg', (m) => avisar('Não deu para entrar', m));

socket.on('update_room_list', (salas) => {
    const lista = $('lista-salas');
    lista.innerHTML = '';
    if (!salas.length) { lista.innerHTML = '<p class="vazio">Nenhuma sala aberta agora. Crie a sua.</p>'; return; }
    for (const s of salas) {
        const d = document.createElement('div'); d.className = 'sala';
        d.innerHTML = '<div><b></b><small></small></div><button>Jogar</button>';
        d.querySelector('b').textContent = s.nome;
        d.querySelector('small').textContent = `${s.codigo}, ${s.tempo ? s.tempo + ' s por jogada' : 'sem limite de tempo'}`;
        d.querySelector('button').addEventListener('click', () => entrarSala(s.codigo));
        lista.appendChild(d);
    }
});

socket.on('room_created', (d) => {
    if (G) { G.morta = true; G = null; }
    guardarVaga({ sala: d.sala, token: d.token });
    $('codigo-sala').textContent = d.sala;
    $('espera-tipo').textContent = d.privada ? 'Sala privada: só entra quem tem o código.' : 'Ela também aparece na lista de salas abertas.';
    mostrarTela('espera');
});

socket.on('init_game', (d) => {
    const pendente = d.voltou && G && G.modo === 'online' ? G.pendente : null;
    guardarVaga({ sala: d.sala, token: d.token });
    const jogadores = {};
    for (const j of d.jogadores) jogadores[j.cor] = { nome: j.nome, vitorias: j.vitorias };
    if (!d.voltou) Som.tocar('balao');
    novaPartida({ modo: 'online', cor: d.cor, b: d.b, vez: d.vez, lance: d.lance, tempo: d.tempo, restante: d.restante, jogadores });
    for (const j of d.jogadores) barraDe(j.cor).classList.toggle('fora', !j.online);
    if (d.fim) terminar(d.fim.vencedor, d.fim.motivo, d.fim.vitorias);
    else if (pendente && pendente.lance === d.lance) socket.emit('make_move', pendente); // jogada feita quando a internet caiu
});

// Uma coisa de cada vez: a próxima só começa quando a animação anterior acaba
function naFila(f) {
    const g = G;
    if (!g || g.modo !== 'online') return;
    g.fila = g.fila.then(() => (g === G ? f(g) : null)).catch((e) => console.error(e));
}
socket.on('move', (d) => {
    const chegou = performance.now();
    naFila(async (g) => {
        const restante = () => (d.restante == null ? null : d.restante - (performance.now() - chegou));
        if (d.lance === g.lance) { // eco da minha própria jogada: só acerta o relógio
            g.pendente = null;
            if (d.restante != null) g.prazo = performance.now() + restante();
        } else if (d.lance === g.lance + 1) {
            if (await animarJogada(g, d.jogada)) concluir(d.jogada, restante());
        } else if (d.lance > g.lance) socket.emit('rejoin', vaga);
    });
});
socket.on('game_over', (d) => naFila(() => terminar(d.vencedor, d.motivo, d.vitorias)));
socket.on('quick_msg', (d) => { if (G && G.modo === 'online' && MENSAGENS[d.i]) balao(d.cor, MENSAGENS[d.i]); });
socket.on('rematch_offer', () => naFila(() => { if (G.fim) $('b-revanche').textContent = 'Aceitar revanche'; }));
socket.on('opponent_status', (d) => {
    if (!G || G.modo !== 'online' || d.cor === G.cor) return;
    barraDe(d.cor).classList.toggle('fora', !d.online);
    if (G.fim) return;
    if (d.online) desenhar(); else $('situacao').textContent = `${G.jogadores[d.cor].nome} caiu. Esperando até ${d.espera} s...`;
});
socket.on('opponent_left', () => naFila(() => {
    guardarVaga(null);
    $('b-revanche').disabled = true; $('b-revanche').textContent = 'O adversário saiu';
}));
