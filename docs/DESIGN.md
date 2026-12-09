# Arena: documento di design

Gioco di sopravvivenza narrativo per **24 tributi**, ispirato ai simulatori "battle royale" testuali, ma con giocatori veri che decidono dal telefono e una regia visiva sullo schermo grande. Ambientazione, nomi e testi sono **originali**: niente personaggi, luoghi o frasi presi da libri o film.

Stato: prototipo giocabile (v0.1). Le voci segnate con **[da decidere]** sono ipotesi aperte.

---

## 1. Esperienza in una frase

Un gruppo di amici nella stessa stanza: il computer collegato alla TV mostra l'arena, ognuno sceglie in segreto sul proprio telefono, e poi tutti guardano insieme il racconto di cosa è successo.

## 2. Ruoli e dispositivi

| Dispositivo | Pagina | Cosa fa |
|---|---|---|
| Computer "main" (meglio se collegato alla TV) | `/host/` | Crea la partita, mostra QR, mappa, cronaca, memoriale, classifica |
| Telefono di ogni giocatore | `/play/` | Nickname, doti, scelte segrete, scontri, sponsor da eliminato |

Tutti sulla **stessa rete Wi-Fi**. Il server gira sul computer main (`npm start`), non serve internet.

## 3. Mondo

- **Velaria**: la nazione. 12 **Settori**, ognuno con un'industria e un motto (Fonderie, Vetrerie, Saline, Frutteti, Cave di Marmo, Telai, Porti, Torri del Vento, Miniere di Rame, Pascoli, Archivi, Paludi). 2 tributi per settore = 24.
- **L'Arena**: un cerchio con al centro **il Monolite** (deposito di armi e provviste), un anello interno di 6 zone e un anello esterno di 6 zone, ognuna con un bioma (bosco, fiume, rovine, prati, canneto, grotte, foresta, lago, picchi, palude, canyon, ghiacciaio).
- Ogni zona ha valori di **cibo**, **copertura** e **pericolo** (0-3) che influenzano ricerca, fughe e incontri.

## 4. Tributi

- Sempre **24**. Da **1 a 12 giocatori veri**; i posti mancanti li riempie il main (nomi a mano) o il gioco (nomi casuali originali).
- **Settore**: assegnato automaticamente, modificabile dal main (se il settore è pieno i due tributi si scambiano).
- **4 doti**, 10 punti da distribuire, ognuna da 1 a 5:
  - **Forza**: potenza negli scontri.
  - **Agilità**: fughe, inseguimenti, schivare i pericoli.
  - **Ingegno**: trovare cibo e oggetti, scampare agli eventi.
  - **Furtività**: nascondersi, evitare incontri.
- Stato: **Salute** (0-100), **Energia** (0-100, cala ogni turno; a zero si perde salute), oggetti (1 arma, kit medici, razioni), alleati, eliminazioni.

## 5. Ciclo di gioco

Ogni giorno ha due fasi: **Giorno** e **Notte**. Ogni fase:

1. **Fase decisionale in due turni** (simultanea, segreta). Primo turno: sulla mappa del telefono, che mostra solo la tua posizione, scegli se restare o spostarti in una zona vicina (tocchi la zona o il suo nome). Secondo turno: vedi dove sei e chi c'è con te, e scegli se interagire con l'ambiente (cercare risorse, riposare e nasconderti) o con **una** persona della zona (attaccarla o proporle un'alleanza). Il bagno di sangue e il richiamo finale hanno un solo turno. Timer configurabile (default 2 minuti, metà per lo spostamento) che **si interrompe appena tutti hanno scelto**. Chi non risponde riceve una scelta automatica coerente con le sue doti.
2. **Risoluzione**: movimenti, zone che si sigillano, ricerca, riposo, eventi dell'arena, incontri.
3. **Risposta** (solo se qualcuno sceglie un giocatore vero): chi viene attaccato sceglie **Rispondi / Fuggi**; chi riceve una proposta sceglie **Accetta / Rifiuta e allontanati / Attacca**. Chi si nascondeva può non essere trovato (Furtività, copertura, notte).
4. **Cronaca** (breve: spostamenti, riposi, ricerche e altri eventi minori dello stesso tipo diventano una sola frase, con i nomi dei giocatori veri; scontri, morti ed eventi dell'arena restano uno per uno; quando restano 5 tributi c'è un momento di suspense): lo schermo grande racconta gli eventi uno alla volta, con calma (da 4 a 8 secondi per frase, velocità lenta/normale/veloce), la mappa si aggiorna, i caduti scompaiono con un colpo di cannone e sulla mappa resta un segno fisso. Le pedine dei vivi si vedono solo durante il racconto. Il telefono di chi muore passa alla schermata di morte solo quando il narratore arriva a quell'evento. A fine fase la **kill cam** mostra i caduti uno alla volta (volto, nome, settore, causa e una breve animazione originale), poi il memoriale.
5. **Resoconto**: alla fine di ogni fase compare l'elenco completo di tutto ciò che è successo, con caduti, alleanze e l'uccisione più feroce. Resta aperto finché tutti i giocatori collegati, vivi o eliminati, premono **PRONTO** sul telefono (lo schermo mostra chi manca; chi si scollega non blocca la partita), così chi si è perso qualcosa può rileggere. Il pulsante **Continua** sul computer resta solo per le partite senza telefoni. Eventi `host:recap` (resoconto aperto) e `player:recap-ready`.
- **Vai alla fine**: il pulsante ⏭ dello schermo principale chiede conferma e poi decide il resto della partita all'istante con le scelte automatiche (`endNow` in `game.js`, evento `host:end-game`), passando subito al vincitore.
- **Prestazioni**: il terreno della mappa usa un filtro SVG pesante (rilievo, bordi mossi, grana); `map.js` lo calcola una sola volta su un'immagine (`bakeTerrain`), altrimenti il browser lo rifarebbe a ogni animazione e durante lo zoom sul Monolite. Niente `backdrop-filter` sui pannelli grandi. Il filmato 3D abbassa la risoluzione da solo se i primi fotogrammi sono lenti.

### Azioni disponibili

| Fase | Azioni |
|---|---|
| Giorno 1 (bagno di sangue) | Corri al Monolite (bottino migliore, molti scontri) · Arraffa ai margini (poco bottino, poco rischio) · Fuggi subito (scegli la zona) |
| Fasi normali, turno 1 | Resta · Spostati (zona adiacente, toccandola sulla mappa) |
| Fasi normali, turno 2 | Cerca risorse · Riposa e nasconditi · Attacca una persona della zona · Proponi alleanza |
| Richiamo finale | Attacca una persona · Nasconditi |

### Esito degli scontri

| A \ B | Attacca | Fuggi | Alleanza |
|---|---|---|---|
| **Attacca** | combattimento | inseguimento (Agilità vs Agilità) | tradimento: B colto di sorpresa |
| **Fuggi** | inseguimento | si separano | nessun patto |
| **Alleanza** | tradimento | nessun patto | **alleanza** |

Combattimento: Forza×2 + Agilità + arma + salute/25 + alleati vicini + dado. La differenza decide danni e morte; una vittoria schiacciante è letale.

### Ritmo e fine

- Dal Giorno 2, ogni giorno **3 zone vengono sigillate al tramonto** (prima l'anello esterno). Sono annunciate durante la fase decisionale, così i giocatori possono allontanarsi. Chi resta dentro subisce il gas e viene spinto fuori.
- **Eventi dell'arena** (35% il Giorno 1, 55% poi, e almeno uno garantito entro il Giorno 2). Chi non riesce a scappare può morire sul colpo (30% per la natura, 40% per gli ibridi) o resta ferito gravemente. Tipi: naturali (nebbia acida, frana, tempesta di fulmini, incendio, piena, gelo) o **ibridi**, creature originali dell'arena (Lupi di Cenere, Sciame di Rame, Corvi Falce, Serpi di Nebbia).
- **Uccisione più feroce**: in ogni fase l'uccisione più schiacciante non viene raccontata a parole ma mostrata in un filmato 3D a schermo intero (`public/host/brutalcam.js`, three.js): due figure umane animate (manichino Quaternius, licenza CC0, `public/host/models/`), arena al tramonto con luci da cinema e ombre, inquadrature che cambiano, rallentatore sul colpo mortale, scossa della telecamera, sangue (schizzi, fiotti a ogni battito, chiazze, pozza, arma sporca) e suono sintetizzato (passi, fendente, ossa, tonfo). Coreografia diversa per arma; alcune hanno una scena su misura (`public/host/brutalscenes.js`, pose costruite con cinematica inversa sopra le animazioni): il **coltello** arriva alle spalle, tappa la bocca, colpisce al fianco e taglia la gola; la **lancia** carica, impala (la punta esce dalla schiena) e resta piantata nel corpo; l'**arco** si tende davvero (la mano porta la corda fino al viso, poi il rilascio e la freccia seguita dalla telecamera); a **mani nude** si parte già a terra, ginocchio sul petto e mano sul collo, tre pugni a un secondo l'uno dall'altro con la testa che ricade a ogni colpo, e finale con la ripresa del drone che sale a sei metri; se la vittima muore in una zona con strapiombi (picchi, canyon, ghiaccio) l'uccisione a mani nude diventa una **spinta nel burrone**, con la caduta al rallentatore ripresa dall'alto e il corpo che sparisce nel buio. Ascia, falcetto e fionda usano la coreografia generica. Niente video di persone reali né materiale da film. Se WebGL manca si usa la versione 2D (`brutalcam2d.js`).
- **Alleanze di gruppo** (massimo 4 persone, `MAX_ALLIANCE`; si spezzano tutte al richiamo finale, mai nel bagno di sangue):
  - Le proposte non occupano chi le riceve: se X propone a Y e Z propone a X, a fine turno Y decide sulla proposta di X e X su quella di Z (accetta, rifiuta, tradisci; più decisioni compaiono una dopo l'altra). Se entrambe vengono accettate nasce un'unica alleanza X, Y, Z (`mergeAlliance`): ognuno è alleato di tutti. Una proposta che porterebbe il gruppo oltre 4 persone non compare tra le scelte e, se succede comunque, fallisce.
  - **Difesa e attacco con gli alleati**, decisi a fine turno come le risposte agli attacchi (`supportClashes`, modi `defend` e `assist`): se un alleato viene attaccato, gli altri alleati **nella stessa zona** scelgono Difendi, Fuggi o Tradisci; se un alleato attacca, scelgono Aiuta, Fuggi o Tradisci. Chi difende o aiuta dà +3 alla sua parte nello scontro (massimo +9); chi fugge si sposta in una zona vicina; chi tradisce esce dall'alleanza e dà +3 all'avversario. Non c'è più il bonus automatico per gli alleati vicini. Chi attacca un proprio alleato esce dall'alleanza.
  - **Chat segreta** del gruppo sul telefono (`player:ally-chat`, massimo 200 caratteri, solo mentre si sceglie, lo schermo grande non la mostra).
  - **Scambio di oggetti** (armi, kit medico, razioni) con un alleato nella stessa zona (`player:ally-give`): mossa gratuita durante le scelte, raccontata nella cronaca. Un'arma passa solo se è migliore di quella dell'alleato; le scorte restano al massimo 2 per tipo.
- **Richiamo finale**: quando restano 6 tributi o al più tardi all'alba del Giorno 4, tutti vengono portati al Monolite già all'apertura della fase decisionale (nessuno resta nelle zone vicine e si può attaccare chiunque sia rimasto), le alleanze si spezzano e gli scontri diventano quasi certi. Tutte le altre zone si sigillano (rosse sulla mappa dello schermo e dei telefoni) e la mappa dello schermo zooma sul solo cerchio del Monolite (`focusMonolith` in `map.js`). In ogni fase del richiamo l'arena può colpire il Monolite con un evento casuale.
- **Ultima notte**: se alla notte del Giorno 5 resta più di un tributo, si combatte finché ne resta uno solo.
- Vince l'ultimo in vita. Una partita dura **al massimo 5 giorni (10 fasi)**: con turni da 2 minuti, circa 35-45 minuti.

## 6. Volti dei giocatori

Ogni giocatore vero può dare un volto al proprio tributo dalla schermata delle doti:
- **Selfie**: apre la fotocamera frontale del telefono (input file con `capture="user"`, funziona anche senza HTTPS).
- **Galleria**: una foto o uno sticker salvato nel rullino.
- **Crea il tuo avatar**: avatar illustrati in 9 stili (DiceBear, licenze libere), con griglia di varianti casuali e colore di sfondo.

L'immagine viene ritagliata quadrata sul telefono (320×320, JPEG) e tenuta in memoria dal server. Il volto compare sulla pedina della mappa, accanto al nome in ogni frase della cronaca, in grande nella carta dell'evento corrente, nel resoconto, nel memoriale, nell'elenco dei tributi e sulla schermata del vincitore. Le foto non vengono salvate su disco: alla chiusura del server spariscono.

## 7. Eliminati: vendetta e sponsor

Un giocatore vero eliminato resta coinvolto, ogni giorno, in due modi:

- **Vendetta dei caduti**: ha in tutto **2 eventi naturali e 2 ibridi** per la partita (1 e 1 con eventi bassi, 3 e 3 con eventi alti). Nel turno di azione, nella stessa finestra dei vivi, sceglie sul telefono una zona aperta (anche il Monolite) e un evento da scatenare (uno solo per turno), oppure nessuno. Il turno si chiude prima del timer solo quando hanno deciso anche i caduti con eventi rimasti. La cronaca dice chi l'ha voluto; l'evento può ferire o uccidere chi si trova lì. Si può fino alla notte del **Giorno 3** (`SUMMON_LAST_DAY`), anche durante il richiamo finale; dal Giorno 4 i caduti non scatenano più eventi e restano solo gli sponsor.
- **Sponsor**: il regalo (kit, razioni, arma; uno al giorno) si sceglie all'inizio del turno, nel primo passo della fase decisionale insieme ai vivi (oppure "Nessun regalo questo turno"), e arriva prima delle azioni di quel turno. Il turno si chiude prima del timer solo quando hanno deciso anche gli sponsor.
- **Scena del filmato**: il server la sceglie in `pickCamScene` e non è per forza l'arma usata: si può finire a pugni o con una spinta nel burrone (più probabile tra picchi, canyon e ghiacci), mai la stessa scena due volte di fila.
- **Sponsor**: una volta al giorno manda un regalo (kit medico, razioni, arma) a un tributo vivo. Arriva all'inizio del turno successivo con un drone e compare nella cronaca.

## 8. Schermo principale (estetica)

- Tono: notturno, cinematografico. Oro brunito su nero, braci rosse, grana leggera. Font: Cinzel (titoli) e Inter (testo), serviti in locale.
- **Lobby**: titolo grande, QR luminoso, 12 card dei settori con i due slot.
- **Arena**: mappa SVG con texture per bioma, campo di forza animato, Monolite che pulsa; notte con filtro blu; zone sigillate a strisce rosse; zone in chiusura con bordo tratteggiato animato.
- **Pedine**: giocatori veri con colore acceso, alone e iniziale; tributi automatici grigi.
- **Cronaca** a destra: evento corrente grande, storico sotto; nomi dei giocatori nel loro colore.
- **Memoriale** a schermo intero con i ritratti dei caduti, uno per rintocco.
- Audio sintetizzato (gong, cannone, ticchettio negli ultimi 5 secondi), disattivabile.
- **Voce narrante** (`public/host/narrator.js`): la sintesi vocale del browser legge ogni frase della cronaca e il memoriale; la frase successiva arriva solo a lettura finita, più una breve pausa. All'apertura del resoconto legge un riassunto di 2-4 frasi (caduti, nuova alleanza, zone sigillate, tributi rimasti), mostrato anche come testo. Mentre parla la musica scende al 40% circa. Si sceglie la voce nella lobby, si spegne con 🗣. **Piper** (`server/tts.js`, consigliato): voce italiana gratuita e offline, scaricata con `npm run voce` in `voices/` e generata dal server con `sherpa-onnx-node` (dipendenza facoltativa, fissata alla 1.13.8 perché dalla 2.0 il motore non include più espeak per la fonetica); circa 0,3 s per frase su CPU. **Fish Audio** facoltativo: con `FISH_API_KEY` nel file `.env` il server chiede l'audio di ogni frase a `api.fish.audio/v1/tts` (modello e voce configurabili), lo tiene in cache e lo serve allo schermo su `/api/tts`; lo schermo prepara in anticipo la frase successiva. Per non consumare credito risponde solo a richieste dallo stesso computer. Dopo 3 errori di fila torna alla voce del browser.
- **Colonna sonora generativa** (`public/host/music.js`): 8 atmosfere composte in tempo reale con Web Audio (archi con vibrato, corni con filtro che si apre, flauto solista, coro a formanti, arpeggi, campane, tamburi) su melodie originali, che si alternano con dissolvenze di circa 4-5 secondi. Lobby (solenne), bagno di sangue (ostinato e tamburi), giorno (arpeggi), notte (bordone cupo e campane), scontro (battito cardiaco), richiamo finale (epico), memoriale (lento), vittoria (maggiore).
- **Mappa a spicchi** (`public/host/map.js`): grafica di Claude Design (dic 2026). Settori piatti nei toni scuri del bioma con una trama leggera, nomi dritti in Cinzel, zone sigillate tratteggiate in rosso e scritta "si sigilla" sotto il nome, cornice dorata con le tacche. Niente filtri SVG pesanti: va liscia anche su un MacBook Air. La vecchia mappa dipinta (`terrain.js`) è nella storia di git.
- **Schermo principale "2a"**: frase in corso in grande a sinistra con i volti, mappa a destra, arco del sole (luna di notte) che avanza con il turno o con il racconto, orologio dell'arena (giorno 6-18, notte 18-6), schede "Zone in chiusura" e "Giocatori", barra REGISTRO in basso con le frasi già lette.
- **Telefono "v2"**: intestazione con fase, arco del sole, timer, volto con l'anello della salute, barre di salute ed energia e pulsante 💬 che apre la schermata dell'alleanza; scelte a schede, persona a tutto schermo con Attacca/Proponi alleanza, scontro con il timer ad anello, resoconto con il grande PRONTO.

## 9. Architettura

- **Node.js + Express + Socket.IO**, nessun database, nessun passaggio di build.
- Il server è l'unica fonte di verità; i client ricevono uno stato pubblico (main) o una vista privata (telefono). Le scelte degli altri non vengono mai inviate ai telefoni.
- Riconnessione: il telefono salva un token nel browser e rientra nello stesso tributo se ricarica la pagina.
- Il motore (`server/game.js`) non dipende dalla rete: `npm run simulate` gioca partite intere solo con bot per bilanciare.

## 10. Domande aperte

1. **[da decidere]** Modalità "regista": il main può lanciare eventi a mano (pioggia di rifornimenti, banchetto)?
2. **[da decidere]** Doti fisse a 4 o aggiungere una quinta (es. Carisma per le alleanze)?
3. **[da decidere]** Tradimento esplicito degli alleati (azione "Tradisci") oltre alla rottura automatica nel finale?
4. **[da decidere]** Avatar anche per i tributi automatici (illustrazioni o emoji casuali)?
5. **[da decidere]** Più varietà di testi (oggi circa 120 frasi).
6. **[da decidere]** Versione online (giocatori in case diverse) oltre a quella in LAN.

## Personalizzazione della partita

Nella lobby, accanto ai tempi di turno e scontro, lo schermo principale sceglie:

- **Difficoltà** (facile, normale, difficile): cambia solo quanto soffrono i giocatori veri. Danni da scontri, eventi e fame ×0,75 / ×1 / ×1,25 (anche la probabilità di morte istantanea negli eventi), recupero col riposo ×1,3 / ×1 / ×0,75. I tributi automatici restano uguali. Costanti `DIFFICULTY` in `server/game.js`.
- **Eventi** (bassi, medi, alti): probabilità degli eventi casuali dell'arena ×0,5 / ×1 / ×1,6 (massimo 95%) ed eventi a disposizione di ogni eliminato per tipo 1 / 2 / 3. In media circa 3, 5 e 7 eventi per partita. Resta garantito almeno un evento entro il Giorno 2. Costanti `EVENT_LEVELS`.

Le scelte restano valide anche con "Nuova partita".
