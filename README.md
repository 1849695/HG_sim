# Arena · I Giochi dei Ventiquattro

Gioco di sopravvivenza **narrativo e interattivo** per serate tra amici. Ventiquattro tributi, un'arena che si restringe, e le decisioni le prendete voi: ognuno sceglie in segreto dal proprio telefono, poi tutti guardano il racconto sullo schermo grande.

- Da **1 a 12 giocatori veri**, gli altri tributi sono gestiti dal gioco.
- **Turni simultanei**: tutti scelgono insieme, il timer si ferma appena hanno scelto tutti.
- **Scontri faccia a faccia**: attacca, fuggi o proponi un'alleanza, scelti in contemporanea.
- **Alleanze di gruppo** fino a 4 persone: chat segreta, oggetti da passarsi, e alleati che decidono se difenderti, aiutarti ad attaccare, fuggire o tradirti.
- **Mappa dell'arena** animata, giorno e notte, zone che si sigillano, eventi improvvisi.
- Chi viene eliminato può scatenare fino a quattro **eventi dell'arena** (2 naturali, 2 ibridi) in una zona a scelta e mandare regali ai sopravvissuti come **sponsor**.
- Funziona **in locale**, senza internet e senza account.

> Ambientazione, nomi e testi sono originali.

![Schermo principale durante una partita](docs/img/schermo-arena.png)

![Il resoconto di fine fase](docs/img/resoconto.png)

![Lobby con il QR per entrare](docs/img/schermo-lobby.png)

![Le schermate sul telefono](docs/img/telefono.png)

---

## Cosa serve

- Un computer (Mac, Windows o Linux) da usare come **schermo principale**, meglio se collegato a una TV.
- **Node.js 18 o più recente**: scaricalo da [nodejs.org](https://nodejs.org) (versione "LTS").
- I telefoni dei giocatori, collegati alla **stessa rete Wi-Fi** del computer.

## Installazione (una volta sola)

1. Scarica il progetto:
   - con Git: `git clone https://github.com/1849695/HG_sim.git`
   - oppure dal pulsante verde **Code → Download ZIP** su GitHub, poi estrai la cartella.
2. Apri il Terminale (su Windows: PowerShell) dentro la cartella del progetto.
3. Installa le dipendenze:

```bash
npm install
```

4. Facoltativo ma consigliato: scarica la **voce narrante italiana gratuita** (circa 130 MB, una volta sola):

```bash
npm run voce
```

## Avvio

```bash
npm start
```

Nel terminale compariranno due indirizzi:

```
Schermo principale:  http://localhost:3000/host/
Telefoni (stessa Wi-Fi): http://192.168.1.23:3000/play/
```

1. Sul computer apri **http://localhost:3000** nel browser e mettilo a schermo intero (F11 / Ctrl+Cmd+F).
2. I giocatori inquadrano il **QR** con la fotocamera del telefono, scelgono un nickname, scelgono il proprio **volto** (selfie, foto dalla galleria o avatar illustrato) e distribuiscono i punti delle doti.
3. Dal computer puoi cambiare settore ai tributi, aggiungere tributi con un nickname scelto da voi o riempire i posti liberi con tributi casuali. I nickname inseriti dal computer restano salvati per la partita successiva (anche se chiudi il gioco, nel file `nomi-salvati.json`); il pulsante **Svuota nomi** li cancella e toglie dalla lobby tutti i tributi automatici.
4. Scegli la durata dei turni e premi **Inizia i Giochi**.

La musica parte al primo clic sulla pagina (i browser non permettono l'audio automatico) e cambia da sola con la situazione: lobby, bagno di sangue, giorno, notte, scontri, memoriale, richiamo finale e vittoria. È composta in tempo reale con archi, corni, flauto, coro, arpeggi e tamburi, su melodie originali scritte per il gioco.

### Voce narrante

Lo schermo principale legge ad alta voce ogni frase della cronaca e, all'apertura di ogni resoconto, fa un riassunto brevissimo della fase (chi è caduto, alleanze, quanti restano). Mentre parla, la musica si abbassa.

#### Voce locale (gratuita, offline, consigliata)

`npm run voce` scarica **Nicola**, una voce maschile italiana di [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) che gira interamente sul tuo computer: è gratuita, non serve nessun account e funziona anche senza internet. Viene eseguita dal pacchetto `sherpa-onnx-node`, installato da `npm install`. All'avvio il terminale scrive "Voce narrante: Nicola (Kokoro, offline)".

- Per cambiare voce: `npm run voce paola` (femminile, Piper), `npm run voce sara` (femminile, Kokoro) o `npm run voce riccardo` (maschile, Piper, qualità più bassa). Il comando scarica la voce se manca e la rende quella in uso; poi riavvia `npm start`.
- Per forzare una voce dal file `.env` scrivi `PIPER_VOICE=nicola` (senza `#` davanti).
- I file della voce stanno nella cartella `voices/`, che non viene caricata su GitHub.

#### Voci del sistema (senza installare niente)

Se non scarichi la voce Piper, il gioco usa le voci italiane già installate nel computer:

- **Mac**: per una voce più naturale, scarica una voce italiana "Premium" o "Avanzata" (Impostazioni di Sistema → Accessibilità → Contenuti letti ad alta voce → Voce di sistema → Gestisci voci). Il gioco la sceglie da solo.
- **Windows**: Impostazioni → Ora e lingua → Voce → aggiungi una voce italiana.
- In **Chrome** è disponibile anche "Google italiano" (richiede internet).

#### Fish Audio (online, a pagamento, facoltativa)

Se vuoi una voce narrante di qualità quasi umana puoi collegare [Fish Audio](https://fish.audio), un servizio di sintesi vocale online:

1. Crea un account su fish.audio e genera una **chiave API**.
2. Copia il file `.env.example` come `.env` (nella cartella del gioco) e incolla la chiave in `FISH_API_KEY`.
3. Scegli una voce italiana nella Voice Library di fish.audio e metti il suo id in `FISH_VOICE_ID`.
4. Riavvia con `npm start`: all'avvio il terminale scrive "Voce narrante: Fish Audio".

Costi indicativi (listino Fish Audio, dicembre 2026): il modello `s3-pro` costa circa 15 $ per milione di caratteri, `drama-3` (più espressivo) circa 50 $, e `s3-pro-free` è gratuito per le prove con limiti di uso. Una partita intera legge circa 40-60 mila caratteri, quindi **meno di 1 $ a partita** con `s3-pro`. Le frasi già lette restano in memoria e non si pagano due volte.

La chiave resta nel file `.env` sul tuo computer: non viene mai mandata ai telefoni né caricata su GitHub. Se manca, se finisce il credito o se manca internet, il gioco passa da solo alla voce del browser.

Se ci sono sia la voce Piper sia la chiave Fish Audio, vince Piper; metti `VOCE=fish` nel file `.env` per usare Fish Audio.

Nella lobby il menu **Voce** permette di scegliere la voce (Piper o Fish Audio, oppure una del sistema) o spegnerla; durante la partita il pulsante **🗣** la accende e la spegne. Con la voce attiva ogni frase resta sullo schermo finché non è stata letta.

### Usare la tua musica

Puoi sostituire la musica generata con brani tuoi: mettili nella cartella `music/` con il nome dell'atmosfera, per esempio `notte.mp3`, `bagno.mp3` o `vittoria.mp3`. L'elenco completo dei nomi è in [music/LEGGIMI.md](music/LEGGIMI.md). Le atmosfere senza file continuano con la musica del gioco. I file di questa cartella restano solo sul tuo computer e non vengono caricati su GitHub: usa solo musica che hai il diritto di usare.

Per chiudere il gioco premi `Ctrl+C` nel terminale.

## Come si gioca

**Le doti** (10 punti, da 1 a 5 ciascuna):

| Dote | A cosa serve |
|---|---|
| Forza | vincere gli scontri |
| Agilità | fuggire, inseguire, schivare i pericoli |
| Ingegno | trovare cibo e oggetti |
| Furtività | nascondersi ed evitare gli incontri |

**Ogni fase** (giorno o notte):

1. **Primo turno**: sulla mappa del telefono vedi solo dove sei. Resta dove sei oppure tocca una zona vicina (o il suo nome) per spostarti.
2. **Secondo turno**: vedi chi c'è nella tua zona. Interagisci con l'ambiente (cerca risorse, riposa e nasconditi) oppure scegli **una** persona e decidi se **attaccarla** o **proporle un'alleanza**. Il primo giorno decidi invece se correre al Monolite, arraffare qualcosa ai margini o fuggire subito.
3. Se qualcuno ti attacca puoi **rispondere** o **fuggire**; se ti propone un'alleanza puoi accettare, rifiutare o tradire.
4. **Alleanze**: si possono ricevere più proposte nello stesso turno e, se le accetti, i gruppi si uniscono (massimo 4 persone). Durante le scelte il riquadro **La tua alleanza** offre una chat segreta di gruppo e il passaggio gratuito di oggetti agli alleati nella tua zona. Se un alleato nella tua zona viene attaccato, a fine turno scegli **Difendi**, **Fuggi** o **Tradisci**; se è lui ad attaccare, scegli **Aiuta**, **Fuggi** o **Tradisci**.
5. Guardate la **cronaca** sullo schermo grande: possono capitare eventi naturali o attacchi di ibridi. Il tuo telefono ti dice che sei morto solo quando lo annuncia il narratore. L'uccisione più feroce della fase si vede in un filmato 3D a schermo intero, al rallentatore e con sangue, con una scena diversa per arma (e una spinta nel burrone se succede tra picchi, canyon o ghiacci); tocca lo schermo per saltarlo. A fine fase la **kill cam** mostra i caduti uno alla volta.
6. Alla fine di ogni fase compare il **resoconto** con tutto quello che è successo: rileggetelo con calma: si va avanti quando tutti i giocatori (anche gli eliminati) premono **PRONTO** sul telefono. Chi gioca senza telefoni preme **Continua** (o Invio) sul computer.

Ogni giorno alcune zone dell'arena vengono sigillate: se la tua zona lampeggia di rosso, spostati. Quando restano pochi tributi (o al Giorno 4) scatta il **richiamo finale** al Monolite: tutti i superstiti si ritrovano nel cerchio del Monolite, tutte le altre zone diventano rosse e la mappa si stringe sul Monolite. La notte del Giorno 5 resta per forza un solo vincitore. Se vieni eliminato hai 2 eventi naturali e 2 ibridi da scatenare dal telefono, uno per turno, scegliendo nella stessa finestra dei tributi ancora in vita, anche sul Monolite, fino alla notte del Giorno 3 (dal Giorno 4 niente più eventi). All'inizio di ogni turno puoi anche fare da sponsor: un regalo al giorno a chi è ancora in vita, che arriva prima delle azioni di quel turno.

Nella lobby puoi scegliere anche la **difficoltà** (facile, normale, difficile: quanto soffrono i giocatori veri) e quanti **eventi** dell'arena capitano (bassi, medi, alti).

In alto a destra: **Cronaca: lenta / normale / veloce** cambia la velocità del racconto, **♪** attiva o spegne musica ed effetti, **🗣** attiva o spegne la voce narrante, **»** salta al resoconto (o chiude in anticipo il turno). La freccia → della tastiera passa alla frase successiva.

## Problemi comuni

- **Il telefono non apre la pagina**: controlla che sia sulla stessa Wi-Fi del computer (non sui dati mobili) e che la rete non sia "ospite" con dispositivi isolati. Su Mac/Windows, se compare un avviso del firewall, consenti le connessioni a Node.js.
- **Il QR mostra un indirizzo sbagliato** (succede con VPN o più schede di rete): avvia con l'indirizzo giusto, per esempio `HOST_IP=192.168.1.23 npm start` (su Windows PowerShell: `$env:HOST_IP="192.168.1.23"; npm start`).
- **La porta 3000 è occupata**: `PORT=4000 npm start`.
- **Un telefono si è bloccato o ha ricaricato la pagina**: basta riaprire l'indirizzo, il giocatore rientra automaticamente nel suo tributo.

## Per sviluppatori

```bash
npm run dev               # riavvio automatico a ogni modifica
npm run simulate          # una partita solo con bot, racconto in console
npm run simulate -- 300   # 300 partite per controllare il bilanciamento
```

Il design del gioco è in [docs/DESIGN.md](docs/DESIGN.md); la guida tecnica (anche per Claude Code) è in [CLAUDE.md](CLAUDE.md).

## Licenza e crediti

Codice: MIT, vedi [LICENSE](LICENSE).

- **Musica ed effetti sonori**: generati in tempo reale dal browser (Web Audio), nessun file audio esterno.
- **Voce narrante**: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), voci italiane "im_nicola" e "if_sara", e [Piper](https://github.com/rhasspy/piper) tramite [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache 2.0), voce italiana "paola" dal dataset [Voice-Dataset-Italian](https://huggingface.co/datasets/paolapersico1/Voice-Dataset-Italian); in alternativa la sintesi vocale del browser (Web Speech API).
- **Figure 3D**: manichino della [Universal Animation Library](https://quaternius.com) di Quaternius (CC0), animato con [three.js](https://threejs.org) (MIT); armi, arena, sangue e suono del filmato sono generati dal codice.
- **Font**: Cinzel e Inter (SIL Open Font License), tramite Fontsource.
- **Avatar illustrati** generati con [DiceBear](https://www.dicebear.com) (MIT). Stili e autori:
  - Avventura: "Adventurer" di Lisa Wischofsky, CC BY 4.0
  - Ritratto: "Lorelei" di Lisa Wischofsky, CC0 1.0
  - Cartoon: "Avataaars" di Pablo Stanley, libero per uso personale e commerciale
  - Schizzo: "Notionists" di Zoish, CC0 1.0
  - Pastello: "Micah" di Micah Lanier, CC BY 4.0
  - Persona: "Personas" di Draftbit, CC BY 4.0
  - Sorriso: "Big Smile" di Ashley Seo, CC BY 4.0
  - Toon: "Toon Head" di Johan Melin, CC BY 4.0
  - Faccina: "Fun Emoji" di Davis Uche, CC BY 4.0
