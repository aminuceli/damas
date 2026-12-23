// O robô pensa aqui, em segundo plano, para a tela não travar.
importScripts('engine.js' + self.location.search);
self.onmessage = (e) => {
    const d = e.data;
    Damas.configurar({ damaImediata: d.damaImediata });
    self.postMessage({ id: d.id, jogada: Damas.pensar(d.b, d.vez, d.nivel, d.passadas, d.tempoMax) });
};
