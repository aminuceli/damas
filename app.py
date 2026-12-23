import os
import random
import secrets
import string
import threading
import time

from flask import Flask, render_template, request
from flask_socketio import SocketIO, emit, join_room, leave_room

import regras

# --- CONFIGURAÇÃO ------------------------------------------------------------
# True  = tocou a última linha vira dama na hora e segue capturando como dama
# False = regra oficial: só vira dama se terminar a jogada na última linha
DAMA_IMEDIATA = True
TEMPOS = [0, 30, 60, 120]       # segundos por jogada (0 = sem limite)
ESPERA_RECONEXAO = 60           # segundos para voltar antes de perder
ESPERA_SALA = 300               # sala aguardando: dá tempo de mandar o convite no WhatsApp
FOLGA_REDE = 1.5                # folga para a jogada feita no último segundo
LANCES_SEM_PROGRESSO = 40       # 20 lances de cada lado só com damas = empate
MENSAGENS = [
    '👋 Boa sorte!', '👏 Boa jogada!', '😅 Essa doeu!', '🤔 Deixa eu pensar...',
    '⏰ Joga logo!', '😎 Tá fácil demais', '😂 Caiu na armadilha!', '😤 Não acredito!',
    '🙏 Foi sem querer', '👑 Olha a dama chegando', '🔥 Agora o bicho pega', '🤝 Bom jogo!',
]

app = Flask(__name__)
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY') or secrets.token_hex(32)
socketio = SocketIO(app, cors_allowed_origins='*', async_mode='threading',
                    ping_interval=15, ping_timeout=20)

salas = {}              # código -> dados da sala
onde = {}               # sid -> código da sala
trava = threading.RLock()
vigia_ligado = False


# --- PÁGINAS -----------------------------------------------------------------
def sons_do_usuario():
    """Arquivos .mp3 colocados em static/sounds são usados no lugar dos sons prontos."""
    pasta = os.path.join(app.static_folder, 'sounds')
    if not os.path.isdir(pasta):
        return []
    return [f[:-4] for f in os.listdir(pasta) if f.endswith('.mp3')]


def versao():
    """Muda quando algum arquivo muda, para o navegador não usar versão velha."""
    return int(max(os.path.getmtime(os.path.join(app.static_folder, f))
                   for f in os.listdir(app.static_folder)))


@app.route('/')
def index():
    config = {'damaImediata': DAMA_IMEDIATA, 'mensagens': MENSAGENS, 'tempos': TEMPOS,
              'sons': sons_do_usuario(), 'lancesSemProgresso': LANCES_SEM_PROGRESSO,
              'versao': versao()}
    return render_template('index.html', config=config, v=versao())


# --- AJUDANTES ---------------------------------------------------------------
def dados_de(data):
    return data if isinstance(data, dict) else {}


def limpar_nome(nome):
    nome = ' '.join(str(nome or '').split())[:14]
    return nome or 'Jogador'


def lista_salas():
    return [{'codigo': c, 'nome': s['jogadores'][0]['nome'], 'tempo': s['tempo']}
            for c, s in salas.items()
            if s['fase'] == 'espera' and not s['privada'] and s['jogadores'][0]['sid']]


def avisar_lista():
    socketio.emit('update_room_list', lista_salas())


def minha_sala():
    """Sala e jogador de quem enviou o evento atual."""
    sala = salas.get(onde.get(request.sid))
    if sala:
        for j in sala['jogadores']:
            if j['sid'] == request.sid:
                return sala, j
    return None, None


def novo_jogador(nome, cor):
    return {'sid': request.sid, 'nome': limpar_nome(nome), 'cor': cor,
            'token': secrets.token_urlsafe(16), 'caiu': None, 'vitorias': 0, 'revanche': False}


def marcar_tempo(sala):
    sala['prazo'] = time.time() + sala['tempo'] if sala['tempo'] else None


def restante(sala):
    return max(0, round((sala['prazo'] - time.time()) * 1000)) if sala['prazo'] else None


def estado(sala, jogador):
    return {
        'sala': sala['codigo'], 'cor': jogador['cor'], 'token': jogador['token'],
        'b': sala['b'], 'vez': sala['vez'], 'lance': sala['lance'],
        'tempo': sala['tempo'], 'restante': restante(sala),
        'jogadores': [{'nome': j['nome'], 'cor': j['cor'], 'vitorias': j['vitorias'],
                       'online': bool(j['sid'])} for j in sala['jogadores']],
        'fim': sala['fim'],
    }


def comecar(sala):
    sala.update(fase='jogo', b=regras.tabuleiro_inicial(), vez=1, lance=0, sem_progresso=0,
                posicoes={}, fim=None)
    contar_posicao(sala)
    marcar_tempo(sala)
    for j in sala['jogadores']:
        j['revanche'] = False
        if j['sid']:
            socketio.emit('init_game', estado(sala, j), to=j['sid'])


def contar_posicao(sala):
    k = (tuple(sala['b']), sala['vez'])
    sala['posicoes'][k] = sala['posicoes'].get(k, 0) + 1
    return sala['posicoes'][k]


def terminar(sala, vencedor, motivo):
    """vencedor: 1, -1 ou 0 (empate)."""
    if sala['fase'] != 'jogo':
        return
    sala['fase'] = 'fim'
    sala['prazo'] = None
    sala['terminou'] = time.time()
    for j in sala['jogadores']:
        if j['cor'] == vencedor:
            j['vitorias'] += 1
    sala['fim'] = {'vencedor': vencedor, 'motivo': motivo,
                   'vitorias': {str(j['cor']): j['vitorias'] for j in sala['jogadores']}}
    socketio.emit('game_over', sala['fim'], to=sala['codigo'])


def fechar(sala):
    salas.pop(sala['codigo'], None)
    for j in sala['jogadores']:
        if j['sid']:
            onde.pop(j['sid'], None)
            leave_room(sala['codigo'], sid=j['sid'], namespace='/')


def sair_da_sala():
    sala, jogador = minha_sala()
    if not sala:
        return
    if sala['fase'] == 'jogo':
        terminar(sala, -jogador['cor'], 'saiu')
    onde.pop(request.sid, None)
    leave_room(sala['codigo'])
    jogador['sid'] = None
    socketio.emit('opponent_left', {}, to=sala['codigo'])
    fechar(sala)
    avisar_lista()


def vigiar():
    """Confere a cada meio segundo tempo esgotado e jogadores que caíram."""
    while True:
        socketio.sleep(0.5)
        try:
            with trava:
                agora, mudou = time.time(), False
                for sala in list(salas.values()):
                    caidos = [j for j in sala['jogadores'] if j['caiu']]
                    if sala['fase'] == 'espera':
                        if caidos and agora - caidos[0]['caiu'] > ESPERA_SALA:
                            fechar(sala)
                            mudou = True
                    elif sala['fase'] == 'jogo':
                        if sala['prazo'] and agora > sala['prazo'] + FOLGA_REDE:
                            terminar(sala, -sala['vez'], 'tempo')
                        else:
                            for j in caidos:
                                if agora - j['caiu'] > ESPERA_RECONEXAO:
                                    terminar(sala, -j['cor'], 'desconectou')
                                    break
                    elif caidos and agora - max(j['caiu'] for j in caidos) > ESPERA_RECONEXAO:
                        socketio.emit('opponent_left', {}, to=sala['codigo'])
                        fechar(sala)
                if mudou:
                    avisar_lista()
        except Exception:
            app.logger.exception('Erro no vigia das salas')


# --- CONEXÃO -----------------------------------------------------------------
@socketio.on('connect')
def handle_connect():
    global vigia_ligado
    with trava:
        if not vigia_ligado:
            vigia_ligado = True
            socketio.start_background_task(vigiar)
        emit('update_room_list', lista_salas())


@socketio.on('disconnect')
def handle_disconnect(*_):
    with trava:
        sala, jogador = minha_sala()
        onde.pop(request.sid, None)
        if not sala:
            return
        # não fecha na hora: a pessoa pode ter trocado de app ou perdido o sinal
        jogador['sid'] = None
        jogador['caiu'] = time.time()
        if sala['fase'] == 'espera':
            avisar_lista()
        else:
            socketio.emit('opponent_status', {'cor': jogador['cor'], 'online': False,
                                              'espera': ESPERA_RECONEXAO}, to=sala['codigo'])


@socketio.on('rejoin')
def handle_rejoin(data=None):
    data = dados_de(data)
    with trava:
        sala = salas.get(str(data.get('sala')))
        jogador = None
        if sala:
            jogador = next((j for j in sala['jogadores']
                            if secrets.compare_digest(j['token'].encode(),
                                                      str(data.get('token')).encode())), None)
        if not jogador:
            emit('rejoin_failed')
            return
        if jogador['sid'] and jogador['sid'] != request.sid:
            onde.pop(jogador['sid'], None)
            leave_room(sala['codigo'], sid=jogador['sid'], namespace='/')
        jogador['sid'], jogador['caiu'] = request.sid, None
        onde[request.sid] = sala['codigo']
        join_room(sala['codigo'])
        if sala['fase'] == 'espera':
            emit('room_created', {'sala': sala['codigo'], 'token': jogador['token'],
                                  'privada': sala['privada']})
            avisar_lista()
        else:
            emit('init_game', {**estado(sala, jogador), 'voltou': True})
            for j in sala['jogadores']:
                emit('opponent_status', {'cor': j['cor'], 'online': bool(j['sid']),
                                         'espera': ESPERA_RECONEXAO}, to=sala['codigo'])


# --- SALAS -------------------------------------------------------------------
@socketio.on('create_room')
def handle_create_room(data=None):
    data = dados_de(data)
    with trava:
        sair_da_sala()
        # sem letras que confundem (O/0, I/1)
        letras = [c for c in string.ascii_uppercase + string.digits if c not in 'O0I1']
        while True:
            codigo = ''.join(random.choices(letras, k=4))
            if codigo not in salas:
                break
        tempo = data.get('tempo')
        jogador = novo_jogador(data.get('nome'), 1)
        salas[codigo] = {'codigo': codigo, 'fase': 'espera', 'privada': bool(data.get('privada')),
                         'tempo': tempo if tempo in TEMPOS else 60, 'jogadores': [jogador],
                         'prazo': None, 'fim': None}
        onde[request.sid] = codigo
        join_room(codigo)
        emit('room_created', {'sala': codigo, 'token': jogador['token'],
                              'privada': salas[codigo]['privada']})
        avisar_lista()


@socketio.on('join_game')
def handle_join_room(data=None):
    data = dados_de(data)
    with trava:
        codigo = str(data.get('codigo') or '').strip().upper()
        sala = salas.get(codigo)
        if not sala:
            emit('error_msg', 'Essa sala não existe mais.')
            emit('update_room_list', lista_salas())
            return
        if onde.get(request.sid) == codigo:
            return
        if sala['fase'] != 'espera':
            emit('error_msg', 'Essa sala já está cheia.')
            return
        sair_da_sala()
        sala['jogadores'].append(novo_jogador(data.get('nome'), -1))
        onde[request.sid] = codigo
        join_room(codigo)
        comecar(sala)
        avisar_lista()


@socketio.on('leave')
def handle_leave(*_):
    with trava:
        sair_da_sala()


# --- PARTIDA -----------------------------------------------------------------
@socketio.on('make_move')
def handle_move(data=None):
    data = dados_de(data)
    with trava:
        sala, jogador = minha_sala()
        if not sala or sala['fase'] != 'jogo':
            return
        # o servidor confere a jogada; ninguém consegue trapacear pelo navegador
        jogada = None
        if jogador['cor'] == sala['vez'] and data.get('lance') == sala['lance']:
            for m in regras.gerar_jogadas(sala['b'], sala['vez'], DAMA_IMEDIATA):
                if m['from'] == data.get('from') and m['path'] == data.get('path'):
                    jogada = m
                    break
        if not jogada:
            emit('init_game', {**estado(sala, jogador), 'voltou': True})
            return

        era_pedra = abs(sala['b'][jogada['from']]) == 1
        sala['b'] = regras.aplicar(sala['b'], jogada)
        sala['vez'] = -sala['vez']
        sala['lance'] += 1
        sala['sem_progresso'] = 0 if jogada['caps'] or era_pedra else sala['sem_progresso'] + 1
        repetiu = contar_posicao(sala)
        marcar_tempo(sala)
        socketio.emit('move', {'jogada': jogada, 'cor': jogador['cor'], 'lance': sala['lance'],
                               'restante': restante(sala)}, to=sala['codigo'])

        if not regras.gerar_jogadas(sala['b'], sala['vez'], DAMA_IMEDIATA):
            sem_pecas = not any(p * sala['vez'] > 0 for p in sala['b'])
            terminar(sala, jogador['cor'], 'pecas' if sem_pecas else 'bloqueado')
        elif repetiu >= 3:
            terminar(sala, 0, 'repeticao')
        elif sala['sem_progresso'] >= LANCES_SEM_PROGRESSO:
            terminar(sala, 0, 'progresso')


@socketio.on('resign')
def handle_resign(*_):
    with trava:
        sala, jogador = minha_sala()
        if sala:
            terminar(sala, -jogador['cor'], 'desistiu')


@socketio.on('rematch')
def handle_rematch(*_):
    with trava:
        sala, jogador = minha_sala()
        if not sala or sala['fase'] != 'fim':
            return
        jogador['revanche'] = True
        if all(j['revanche'] for j in sala['jogadores']):
            for j in sala['jogadores']:
                j['cor'] = -j['cor']  # troca quem começa
            comecar(sala)
        else:
            emit('rematch_offer', {}, to=sala['codigo'], include_self=False)


@socketio.on('quick_msg')
def handle_quick_msg(data=None):
    data = dados_de(data)
    with trava:
        sala, jogador = minha_sala()
        i = data.get('i')
        if not sala or type(i) is not int or not 0 <= i < len(MENSAGENS):
            return
        if time.time() - jogador.get('ultima_msg', 0) < 1.2:  # evita enxurrada
            return
        jogador['ultima_msg'] = time.time()
        socketio.emit('quick_msg', {'cor': jogador['cor'], 'i': i}, to=sala['codigo'])


if __name__ == '__main__':
    porta = int(os.environ.get('PORT', 5000))
    print(f'Abra no navegador: http://localhost:{porta}')
    socketio.run(app, host='0.0.0.0', port=porta, allow_unsafe_werkzeug=True)
