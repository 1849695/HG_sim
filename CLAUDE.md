# CLAUDE.md

Guida per Claude Code (e per chiunque contribuisca) al progetto **Arena**, gioco narrativo di sopravvivenza per 24 tributi con giocatori collegati dal telefono in LAN.

Il design completo è in [docs/DESIGN.md](docs/DESIGN.md). Leggilo prima di cambiare regole o bilanciamento.

## Regole del progetto

- **Lingua**: interfaccia, testi di gioco, commenti e documentazione in **italiano**.
- **Contenuti originali**: niente nomi, luoghi, frasi o marchi di libri/film esistenti. Il centro dell'arena è "il Monolite", la nazione è Velaria, le regioni sono "Settori".
- **Testi neutri rispetto al genere**: i giocatori inseriscono il proprio nome, quindi le frasi in `server/narrative.js` non devono usare participi o pronomi che presuppongono il genere (es. "viene colpito" → "i detriti travolgono {A}").
- **Semplicità di installazione**: deve bastare `npm install && npm start`. Niente build, niente database, niente servizi esterni, niente CDN (i font sono serviti da `node_modules/@fontsource`, gli avatar sono generati dal server con `@dicebear`).
- **Audio**: niente file musicali con licenze incerte; la musica è generata in `public/host/music.js`; la voce narrante usa la sintesi vocale del browser (`public/host/narrator.js`) oppure una voce generata dal server in `server/tts.js`: Piper gratuito e offline (`npm run voce`, cartella `voices/`, `sherpa-onnx-node` fissato alla 1.13.8) o Fish Audio se c'è `FISH_API_KEY` nel file `.env` (sempre facoltativi, mai obbligatori), quindi le frasi del racconto devono suonare bene anche lette ad alta voce.
- Lo **schermo principale** è la vetrina del gioco: ogni modifica visiva va verificata con uno screenshot a 1600×900 e su un telefono 390×844.

## Comandi

```bash
npm install          # dipendenze
npm start            # server su http://localhost:3000 (PORT=xxxx per cambiare porta)
npm run dev          # come start, con riavvio automatico
npm run simulate     # una partita solo-bot con il racconto in console
npm run simulate -- 300   # 300 partite: controlla che nessuna si blocchi e la durata media
npm run voce         # scarica la voce italiana gratuita Piper (paola; "-- riccardo" per quella maschile)
```

Variabili d'ambiente (anche nel file `.env`, vedi `.env.example`): `PORT` (default 3000), `HOST_IP` (forza l'indirizzo mostrato nel QR se quello rilevato è sbagliato), `PIPER_VOICE`, `VOCE` (fish/browser), `FISH_API_KEY`, `FISH_VOICE_ID`, `FISH_MODEL`, `FISH_ALLOW_LAN`.

## Struttura

```
server/
  index.js      Express + Socket.IO, QR, eventi host:* e player:*
  game.js       motore: classe Game, fasi, risoluzione, viste pubblica/privata
  bot.js        scelte automatiche (bot e giocatori che non rispondono)
  narrative.js  frasi del racconto; i nomi sono marcati come [[id]]
  data.js       settori, zone e adiacenze, armi, colori, nomi casuali
  tts.js        voce generata dal server: Piper offline o Fish Audio (lettura di .env, cache, rotta /api/tts)
public/
  host/         schermo principale (index.html, host.css, host.js, map.js, terrain.js, music.js, narrator.js)
  play/         pagina telefono (index.html, play.css, play.js)
  shared/       font e utilità comuni
scripts/simulate.js
scripts/scarica-voce.js
docs/DESIGN.md
```

## Flusso delle fasi (server/game.js)

`lobby → action → (clash) → narration → action → … → ended`

- `beginAction()` apre la fase decisionale e annuncia le zone in chiusura.
- `endAction()` completa le scelte mancanti con `chooseAction` e chiama `resolveFirstHalf()`.
- `resolveFirstHalf()` applica sponsor, movimenti, bottino, zone sigillate, ricerca, eventi, e trova gli incontri. Se un incontro coinvolge un giocatore vero si passa a `clash`.
- `resolveSecondHalf()` risolve gli scontri, la fame, le cure, il memoriale e chiama `startNarration()`.
- Lo schermo principale invia `host:narration-done` a fine racconto; c'è un timeout di sicurezza nel caso il main non risponda.
- `tick()` è chiamato dal server ogni 400 ms e fa scadere i timer.

Ogni evento della cronaca è `{ text, ids, kind, deaths, moves, important, zones? }`. `moves` e `deaths` permettono allo schermo di animare la mappa evento per evento partendo da `narration.startZones`.

## Bilanciamento

Dopo ogni modifica alle regole lancia `npm run simulate -- 300`. Obiettivi attuali: nessuna partita bloccata, durata media 6-8 giorni, 3-8 morti nel bagno di sangue.

## Idee per i prossimi passi

Vedi la sezione "Domande aperte" in `docs/DESIGN.md`. In breve: modalità regista, azione Tradisci, avatar, più frasi e più eventi, musica, test automatici del motore.
