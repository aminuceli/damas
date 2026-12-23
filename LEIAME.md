# Damas

## Testar no computador
    pip install -r requirements.txt
    python app.py
Abra http://localhost:5000

## Publicar no Render
1. Suba todos os arquivos desta pasta para o repositório no GitHub.
2. No serviço do Render:
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `gunicorn -w 1 -k gthread --threads 100 --bind 0.0.0.0:$PORT app:app`

Mantenha `-w 1`: as salas ficam na memória, e com mais de um processo os
jogadores não se encontrariam. Cada jogador conectado usa uma thread, então
100 threads atendem perto de 100 pessoas ao mesmo tempo.

## Personalizar
- Mensagens prontas, tempos e regra da dama: começo do `app.py`
- Força do robô: `NIVEIS` em `static/engine.js`
- Música e sons próprios: coloque em `static/sounds` os arquivos `musica.mp3`,
  `move.mp3`, `capture.mp3`, `king.mp3`, `win.mp3` e `lose.mp3`.
  O que não existir usa o som pronto do jogo.
