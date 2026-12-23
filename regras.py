"""Regras da dama brasileira no servidor (as mesmas de static/engine.js).

Tabuleiro: lista de 64 casas (linha * 8 + coluna).
0 = vazia, 1 = pedra branca, 2 = dama branca, -1 = pedra vermelha, -2 = dama vermelha.
Vez: 1 = brancas (sobem), -1 = vermelhas (descem).
"""

DIRS = [(-1, -1), (-1, 1), (1, -1), (1, 1)]


def _raio(s, dr, dc):
    casas = []
    r, c = s // 8 + dr, s % 8 + dc
    while 0 <= r < 8 and 0 <= c < 8:
        casas.append(r * 8 + c)
        r += dr
        c += dc
    return casas


RAIOS = [[_raio(s, dr, dc) for dr, dc in DIRS] for s in range(64)]


def linha_dama(cor):
    return 0 if cor == 1 else 7


def tabuleiro_inicial():
    b = [0] * 64
    for r in range(8):
        for c in range(8):
            if (r + c) % 2:
                if r < 3:
                    b[r * 8 + c] = -1
                elif r > 4:
                    b[r * 8 + c] = 1
    return b


def gerar_jogadas(b, vez, dama_imediata=True):
    """Lista de jogadas válidas: {'from', 'path', 'caps', 'promo'}."""
    capturas = []

    def buscar(s, dama, origem, path, caps, promo):
        achou = False
        for raio in RAIOS[s]:
            i = 0
            if dama:
                while i < len(raio) and b[raio[i]] == 0:
                    i += 1
            if i + 1 >= len(raio):
                continue
            alvo = raio[i]
            if b[alvo] * vez >= 0 or alvo in caps:
                continue
            for pouso in raio[i + 1:]:
                if b[pouso] != 0:
                    break
                achou = True
                vira = not dama and dama_imediata and pouso // 8 == linha_dama(vez)
                buscar(pouso, dama or vira, origem, path + [pouso], caps + [alvo], promo or vira)
                if not dama:
                    break
        if not achou and caps:
            capturas.append({
                'from': origem, 'path': path, 'caps': caps,
                'promo': promo or (not dama and s // 8 == linha_dama(vez)),
            })

    for s in range(64):
        p = b[s]
        if p * vez > 0:
            b[s] = 0
            buscar(s, abs(p) == 2, s, [], [], False)
            b[s] = p
    if capturas:
        maior = max(len(m['caps']) for m in capturas)
        return [m for m in capturas if len(m['caps']) == maior]

    simples = []
    for s in range(64):
        p = b[s]
        if p * vez <= 0:
            continue
        if abs(p) == 1:
            for raio in (RAIOS[s][0:2] if vez == 1 else RAIOS[s][2:4]):
                if raio and b[raio[0]] == 0:
                    simples.append({'from': s, 'path': [raio[0]], 'caps': [],
                                    'promo': raio[0] // 8 == linha_dama(vez)})
        else:
            for raio in RAIOS[s]:
                for t in raio:
                    if b[t] != 0:
                        break
                    simples.append({'from': s, 'path': [t], 'caps': [], 'promo': False})
    return simples


def aplicar(b, m):
    n = b[:]
    p = n[m['from']]
    n[m['from']] = 0
    for c in m['caps']:
        n[c] = 0
    n[m['path'][-1]] = (2 if p > 0 else -2) if m['promo'] else p
    return n
