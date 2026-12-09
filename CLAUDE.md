# CLAUDE.md

Guida per Claude Code (e per chiunque contribuisca) al progetto **Arena**, gioco narrativo di sopravvivenza per 24 tributi con giocatori collegati dal telefono in LAN.

Il design completo è in [docs/DESIGN.md](docs/DESIGN.md). Leggilo prima di cambiare regole o bilanciamento.

## Regole del progetto

- **Lingua**: interfaccia, testi di gioco, commenti e documentazione in **italiano**.
- **Contenuti originali**: niente nomi, luoghi, frasi o marchi di libri/film esistenti. Il centro dell'arena è "il Monolite", la nazione è Velaria, le regioni sono "Settori".
- **Testi neutri rispetto al genere**: i giocatori inseriscono il proprio nome, quindi le frasi in `server/narrative.js` non devono usare participi o pronomi che presuppongono il genere (es. "viene colpito" → "i detriti travolgono {A}").
- **Semplicità di installazione**: deve bastare `npm install && npm start`. Niente build, niente database, niente servizi esterni, niente CDN (i font sono serviti da `node_modules/@fontsource`, three.js da `node_modules/three` sulla rotta `/vendor/three` con una import map nella pagina host, gli avatar sono generati dal server con `@dicebear`).
- **Audio**: niente file musicali con licenze incerte; la musica è generata in `public/host/music.js`; la voce narrante usa la sintesi vocale del browser (`public/host/narrator.js`) oppure una voce generata dal server in `server/tts.js`: voce locale gratuita e offline, Kokoro "Nicola" o Piper "Paola" (`npm run voce [nicola|sara|paola|riccardo]`, cartella `voices/` con `scelta.txt`, `sherpa-onnx-node` fissato alla 1.13.8) o Fish Audio se c'è `FISH_API_KEY` nel file `.env` (sempre facoltativi, mai obbligatori), quindi le frasi del racconto devono suonare bene anche lette ad alta voce.
- Lo **schermo principale** è la vetrina del gioco: ogni modifica visiva va verificata con uno screenshot a 1600×900 e su un telefono 390×844.

## Comandi

```bash
npm install          # dipendenze
npm start            # server su http://localhost:3000 (PORT=xxxx per cambiare porta)
npm run dev          # come start, con riavvio automatico
npm run simulate     # una partita solo-bot con il racconto in console
npm run simulate -- 300   # 300 partite: controlla che nessuna si blocchi e la durata media
EVENTI=alti npm run simulate -- 300   # idem con eventi bassi/medi/alti
npm run voce         # scarica e imposta la voce gratuita offline (nicola; oppure paola, sara, riccardo)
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
  tts.js        voce generata dal server: Kokoro/Piper offline o Fish Audio (lettura di .env, cache, rotta /api/tts)
public/
  host/         schermo principale (index.html, host.css, host.js, map.js (mappa piatta a spicchi in stile Claude Design), music.js, narrator.js, killcam.js, brutalcam.js in 3D con three.js, brutalscenes.js con le scene su misura per coltello, lancia, mani e dirupo, brutalcam2d.js di ripiego, models/ con il manichino CC0)
  play/         pagina telefono (index.html, play.css, play.js, minimap.js): grafica "Telefono v2" di Claude Design, giorno dorato, notte blu, scontro rosso
  shared/       font e utilità comuni
scripts/simulate.js
scripts/scarica-voce.js
docs/DESIGN.md
```

## Flusso delle fasi (server/game.js)

`lobby → action(step 'move' → step 'act') → (clash) → narration → action → … → ended`

- `beginAction()` apre la fase decisionale (passo `move`: restare o spostarsi in una zona vicina) e annuncia le zone in chiusura. Bagno di sangue e chiamata finale hanno solo il passo `act`.
- `endMove()` completa gli spostamenti mancanti con `chooseMove`, applica sponsor e movimenti e apre il passo `act`: ambiente (`cerca`, `nascondi`) oppure una persona della zona (`attacca`, `alleanza`). Le alleanze sono gruppi fino a `MAX_ALLIANCE` (4) persone (`groupOf`, `mergeAlliance`, `leaveAlliance`). Durante tutta la fase decisionale gli alleati hanno una chat (`sendAllyChat`) e possono passarsi oggetti (`giveToAlly`, raccontati a inizio risoluzione); la vista per il telefono è `allianceView`.
- `endAction()` completa le scelte mancanti con `chooseAction` e chiama `resolveFirstHalf()`.
- `resolveFirstHalf()` applica bottino, zone sigillate, ricerca, riposo, eventi casuali (naturali o ibridi), e crea gli incontri mirati (`targetedEncounters`). Se il bersaglio è un giocatore vero si passa a `clash` (modi `attacked`, `proposal`, `free`). Le proposte d'alleanza non occupano chi le riceve (se ne possono ricevere più d'una); per ogni attacco gli alleati nella stessa zona ricevono uno scontro `support` (modi `defend`: difendi/fuggi/tradisci, `assist`: aiuta/fuggi/tradisci), applicato in `applySupport()` prima degli scontri e contato in `fight()` tramite `backupFor()`. Un giocatore può avere più decisioni di scontro: `playerView` mostra prima quelle ancora aperte.
- `resolveSecondHalf()` risolve gli scontri, la fame, le cure, l'uccisione più brutale, il memoriale e chiama `startNarration()`.
- Le morti restano nascoste (anche salute, energia e uccisioni mostrano i valori di prima, vedi `shown()`) finché lo schermo principale non invia `host:narration-progress {index}` arrivato a quell'evento; poi `host:narration-done` a fine racconto (c'è un timeout di sicurezza).
- Alla fine del racconto lo schermo mostra la kill cam (`public/host/killcam.js`, animazioni SVG/CSS originali per causa di morte) e poi il resoconto. Sulla mappa i tributi si vedono solo durante il racconto; restano fissi solo i segni dei caduti.
- `tick()` è chiamato dal server ogni 400 ms e fa scadere i timer.

Ogni evento della cronaca è `{ text, ids, kind, deaths, moves, important, zones? }`. `moves` e `deaths` permettono allo schermo di animare la mappa evento per evento partendo da `narration.startZones`.

## Bilanciamento

Dopo ogni modifica alle regole lancia `npm run simulate -- 300`. Obiettivi attuali: nessuna partita bloccata, nessuna partita oltre il Giorno 5 (media 4-5 giorni), 3-8 morti nel bagno di sangue. I valori sono le costanti in cima a `server/game.js` (`CLOSURES_PER_DAY`, `FINAL_CALL_ALIVE`, `FINAL_CALL_DAY`, `HAZARD_CHANCE`, `LAST_DAY`), più la personalizzazione della lobby `DIFFICULTY` ed `EVENT_LEVELS` (impostazioni `difficulty` ed `events`).

## Idee per i prossimi passi

Vedi la sezione "Domande aperte" in `docs/DESIGN.md`. In breve: modalità regista, azione Tradisci, avatar, più frasi e più eventi, musica, test automatici del motore.
