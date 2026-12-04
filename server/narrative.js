// Testi del racconto. Ogni funzione restituisce una frase in italiano.
// I nomi dei tributi sono marcati come [[id]]: lo schermo li sostituisce con il nome colorato.
// Per aggiungere varietà basta aggiungere frasi agli array.

const T = (t) => `[[${t.id}]]`;

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function fill(tpl, map) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (map[k] !== undefined ? map[k] : `{${k}}`));
}

const L = {
  monoliteLoot: [
    '{A} si getta tra le casse del Monolite e ne esce con {item}.',
    '{A} scatta dalla piattaforma e afferra {item} al volo.',
    '{A} rotola sotto una pioggia di zaini e riemerge stringendo {item}.',
    '{A} si fa largo a spallate fino alle casse e strappa {item} da una rastrelliera.',
    'Tra urla e polvere, {A} raggiunge il Monolite e trova {item}.',
    '{A} scavalca una cassa rovesciata e si impossessa di {item}.',
  ],
  monoliteEmpty: [
    '{A} raggiunge il Monolite, ma trova solo casse sventrate.',
    '{A} arriva al Monolite troppo tardi: qualcuno ha già preso il meglio.',
  ],
  margini: [
    '{A} resta ai margini, raccoglie {item} da terra e si dilegua verso {zona}.',
    '{A} non rischia: arraffa {item} vicino alla piattaforma e corre verso {zona}.',
  ],
  marginiEmpty: [
    '{A} esita un istante di troppo, poi fugge a mani vuote verso {zona}.',
  ],
  fuga: [
    '{A} salta giù dalla piattaforma e corre senza voltarsi verso {zona}.',
    '{A} ignora il Monolite e sparisce in direzione di {zona}.',
    '{A} sceglie la prudenza: in pochi secondi si lascia il Monolite alle spalle, verso {zona}.',
  ],
  move: [
    '{A} si sposta con cautela verso {zona}.',
    '{A} attraversa la boscaglia e raggiunge {zona}.',
    '{A} decide che è ora di cambiare aria: si dirige verso {zona}.',
    '{A} segue tracce fresche fino a {zona}.',
  ],
  moveNight: [
    '{A} approfitta del buio per spostarsi verso {zona}.',
    '{A} cammina a tentoni nella notte e arriva a {zona}.',
  ],
  forageFood: [
    '{A} trova bacche commestibili e riprende un po\' di forze.',
    '{A} cattura un piccolo animale e lo arrostisce in fretta.',
    '{A} scopre una sorgente d\'acqua limpida.',
    '{A} raccoglie radici dolci sotto un tronco caduto.',
  ],
  forageItem: [
    '{A} rovista tra i detriti e trova {item}.',
    '{A} scova {item} tra le foglie.',
    '{A} trova {item} accanto a una vecchia trappola.',
  ],
  forageNothing: [
    '{A} cerca per ore, ma non trova nulla di utile.',
    '{A} scava inutilmente: questa zona è stata già ripulita.',
  ],
  hide: [
    '{A} si nasconde e riposa, il respiro trattenuto.',
    '{A} costruisce un riparo di fortuna e chiude gli occhi per un po\'.',
    '{A} si mimetizza nel fango e aspetta.',
  ],
  hideNight: [
    '{A} si rannicchia al buio e ascolta ogni rumore.',
    '{A} dorme a tratti, con una mano sempre pronta.',
  ],
  huntNothing: [
    '{A} va a caccia di prede umane, ma non incontra nessuno.',
    '{A} pattuglia {zona} in silenzio. Nessuna traccia.',
  ],
  sneakPast: [
    '{A} vede {B} da lontano e passa oltre senza farsi notare.',
    '{A} e {B} si sfiorano senza vedersi, separati da pochi metri di cespugli.',
  ],
  // scontri
  fightKill: [
    '{A} affronta {B} e ha la meglio{conArma}. {B} non si rialza.',
    '{A} sorprende {B}{conArma} con un colpo preciso. È finita per {B}.',
    'Lo scontro tra {A} e {B} è breve e brutale: {A} resta in piedi{conArma}.',
  ],
  fightWound: [
    '{A} e {B} si affrontano: {A} ferisce {B}{conArma}. {B} riesce a trascinarsi via.',
    '{A} colpisce {B}{conArma}, ma la preda scappa sanguinante.',
  ],
  fightDraw: [
    '{A} e {B} si scontrano senza che nessuno prevalga. Si separano feriti e furiosi.',
  ],
  fleeOk: [
    '{A} punta {B}, ma {B} è più veloce e sparisce verso {zona}.',
    '{B} intuisce le intenzioni di {A} e si dilegua verso {zona}.',
  ],
  fleeOkFinal: [
    '{B} schiva l\'assalto di {A} e si nasconde dietro le pareti del Monolite.',
    '{A} carica, ma {B} rotola via all\'ultimo istante.',
  ],
  fleeFail: [
    '{B} tenta la fuga, ma {A} non dà tregua.',
    '{B} inciampa mentre fugge: {A} è subito addosso.',
  ],
  betray: [
    '{B} tende la mano a {A}, che risponde con la lama.',
    '{B} propone una tregua. {A} sorride, poi colpisce.',
  ],
  bothFlee: [
    '{A} e {B} si vedono, si studiano e fuggono in direzioni opposte.',
    '{A} e {B} si incrociano: nessuno dei due vuole combattere oggi.',
  ],
  allyRefused: [
    '{A} propone un\'alleanza, ma {B} preferisce sparire.',
  ],
  allyFormed: [
    '{A} e {B} stringono un patto: da ora si guarderanno le spalle.',
    '{A} e {B} si stringono la mano davanti al fuoco. Un\'alleanza è nata.',
    'Dopo un lungo silenzio, {A} e {B} decidono di fidarsi a vicenda.',
  ],
  allianceBroken: [
    'Rimasti in pochi, {A} e {B} capiscono che il patto non può durare. L\'alleanza si spezza.',
  ],
  // ambiente
  hungerHurt: [
    '{A} è allo stremo: la fame toglie le forze.',
    'La fame e il freddo fanno tremare {A}.',
  ],
  hungerDeath: [
    '{A} chiude gli occhi per la fame e non li riapre più.',
  ],
  medkit: [
    '{A} usa {item} e richiude le ferite.',
  ],
  ration: [
    '{A} divora {item} che teneva da parte.',
  ],
  zoneSealedHit: [
    'Le barriere si chiudono su {zona}: il gas raggiunge {A}, che fugge tossendo.',
  ],
  zoneSealedDeath: [
    '{A} non fa in tempo a lasciare {zona} prima che il gas la sigilli.',
  ],
  sponsor: [
    'Un drone degli sponsor plana silenzioso e lascia {item} ai piedi di {A}.',
    'Dal cielo scende una piccola cassa: dentro, {A} trova {item}. Qualcuno, fuori, sta facendo il tifo.',
  ],
  targetGone: [
    '{A} cerca {B}, ma trova solo impronte che si allontanano.',
    '{A} raggiunge il punto in cui aveva visto {B}: non c\'è più nessuno.',
  ],
  targetBusy: [
    '{A} si avvicina a {B}, ma qualcun altro arriva per primo. Meglio aspettare.',
    '{A} punta {B}, poi sente dei passi alle spalle e cambia idea.',
  ],
  hideSaved: [
    '{A} passa a un soffio dal nascondiglio di {B} senza accorgersene.',
    '{A} fruga tra i cespugli in cerca di {B}, ma il nascondiglio regge.',
    '{B} trattiene il respiro mentre {A} passa oltre, a pochi passi.',
  ],
  steal: [
    '{A} prende {item} dal corpo di {B}.',
  ],
};

// eventi dell'arena: natura impazzita e ibridi (creature create dai Registi), tutti originali
export const HAZARDS = {
  nebbia: {
    title: 'Nebbia acida', kind: 'natura',
    intro: 'Una nebbia giallastra si alza da {zona}.',
    escape: ['{A} trattiene il fiato e corre fuori dalla nebbia.'],
    hit: ['La nebbia avvolge {A}, che ne esce con la pelle ustionata.'],
    death: ['{A} si perde nella nebbia acida. Non ne uscirà più.'],
  },
  frana: {
    title: 'Frana', kind: 'natura',
    intro: 'La terra trema: una frana si stacca sopra {zona}.',
    escape: ['{A} si getta di lato appena in tempo.'],
    hit: ['I detriti travolgono {A}, che si rialza a fatica.'],
    death: ['La frana non lascia scampo a {A}.'],
  },
  tempesta: {
    title: 'Tempesta di fulmini', kind: 'natura',
    intro: 'Il cielo sopra {zona} diventa nero: i fulmini cadono come una pioggia.',
    escape: ['{A} si appiattisce nel fango e lascia passare la tempesta.'],
    hit: ['Un fulmine colpisce un albero accanto a {A}: le schegge feriscono a fondo.'],
    death: ['Un lampo accecante cade su {A}. Quando torna il buio, non resta che fumo.'],
  },
  incendio: {
    title: 'Incendio', kind: 'natura',
    intro: 'Un muro di fiamme si accende ai margini di {zona} e avanza col vento.',
    escape: ['{A} corre controvento e supera le fiamme con un salto.'],
    hit: ['Il fuoco lambisce {A}, che si salva rotolando nella cenere.'],
    death: ['Le fiamme chiudono ogni via di fuga a {A}.'],
  },
  piena: {
    title: 'Piena improvvisa', kind: 'natura',
    intro: 'Un rombo cupo: un\'onda di acqua e fango si riversa su {zona}.',
    escape: ['{A} si aggrappa a un ramo alto mentre l\'acqua passa sotto.'],
    hit: ['La corrente trascina {A} per decine di metri contro le rocce.'],
    death: ['L\'acqua nera inghiotte {A}: la superficie torna calma.'],
  },
  gelo: {
    title: 'Gelo', kind: 'natura',
    intro: 'La temperatura crolla in pochi minuti: {zona} si copre di brina.',
    escape: ['{A} accende un fuoco tra le rocce e resiste fino all\'alba.'],
    hit: ['Il freddo morde le mani e i piedi di {A}.'],
    death: ['Il gelo rallenta il respiro di {A}, finché il respiro si ferma.'],
  },
  branco: {
    title: 'I Lupi di Cenere', kind: 'ibrido',
    intro: 'I Lupi di Cenere, ibridi dal pelo che fuma, irrompono in {zona}.',
    escape: ['{A} si arrampica su una roccia e lascia sfogare il branco.'],
    hit: ['I Lupi di Cenere azzannano {A}, che riesce a liberarsi a fatica.'],
    death: ['Il branco dei Lupi di Cenere circonda {A}. Gli ululati coprono tutto il resto.'],
  },
  vespe: {
    title: 'Lo Sciame di Rame', kind: 'ibrido',
    intro: 'Uno sciame di vespe dal ronzio metallico, l\'ultima creazione dei Registi, invade {zona}.',
    escape: ['{A} si tuffa in una pozza e lo sciame passa oltre.'],
    hit: ['Lo sciame si accanisce su {A}: decine di punture brucianti.'],
    death: ['Le punture sono troppe per {A}.'],
  },
  corvi: {
    title: 'I Corvi Falce', kind: 'ibrido',
    intro: 'Uno stormo di Corvi Falce, con becchi lunghi come lame, scende in picchiata su {zona}.',
    escape: ['{A} si infila sotto una roccia piatta mentre i becchi graffiano la pietra.'],
    hit: ['I Corvi Falce aprono tagli profondi sulle braccia di {A}.'],
    death: ['Lo stormo si chiude su {A} come una nuvola nera. Quando si alza, è troppo tardi.'],
  },
  serpi: {
    title: 'Le Serpi di Nebbia', kind: 'ibrido',
    intro: 'Dal terreno di {zona} emergono le Serpi di Nebbia, trasparenti come vetro.',
    escape: ['{A} sente il sibilo in tempo e salta via.'],
    hit: ['Una Serpe di Nebbia morde la caviglia di {A}: il veleno brucia.'],
    death: ['Il veleno delle Serpi di Nebbia raggiunge il cuore di {A}.'],
  },
};
export const HAZARD_KEYS = Object.keys(HAZARDS);

export function hazardInfo(key) {
  return HAZARDS[key];
}

// "mazzo" per ogni tipo di frase: le varianti escono tutte prima di ripetersi
const decks = {};
function draw(rng, kind, arr) {
  if (!decks[kind] || !decks[kind].length) {
    decks[kind] = arr.map((_, i) => i).sort(() => rng() - 0.5);
  }
  return arr[decks[kind].pop()];
}

export function line(rng, kind, a, b, extra = {}) {
  const arr = L[kind];
  if (!arr) return `[${kind}]`;
  return fill(draw(rng, kind, arr), { A: a ? T(a) : '', B: b ? T(b) : '', ...extra });
}

export function hazardLine(rng, key, part, a, extra = {}) {
  const h = HAZARDS[key];
  const v = h[part];
  const tpl = Array.isArray(v) ? pick(rng, v) : v;
  return fill(tpl, { A: a ? T(a) : '', ...extra });
}

// l'uccisione più brutale della fase, descritta per intero (dura ma senza compiacimento)
const BRUTAL = {
  lama: [
    'L\'uccisione più feroce: {A} non dà a {B} il tempo di alzare le mani. La lama colpisce ancora e ancora, finché l\'erba intorno cambia colore.',
    'L\'uccisione più feroce: {A} blocca {B} contro un tronco e affonda la lama senza esitare. L\'ultimo grido di {B} si spegne in un sussurro.',
  ],
  ascia: [
    'L\'uccisione più feroce: l\'ascia di {A} cala su {B} con tutta la forza del corpo. Il secondo colpo non serviva, ma arriva lo stesso.',
    'L\'uccisione più feroce: {A} spezza la difesa di {B} con un solo fendente d\'ascia. Il rumore rimbomba in tutta la zona.',
  ],
  lancia: [
    'L\'uccisione più feroce: la lancia di {A} trapassa {B} da parte a parte, fino a toccare la terra.',
    'L\'uccisione più feroce: {A} carica a testa bassa e la punta della lancia non si ferma finché {B} non smette di muoversi.',
  ],
  arco: [
    'L\'uccisione più feroce: la prima freccia di {A} ferma la corsa di {B}, le altre arrivano mentre {B} striscia ancora.',
    'L\'uccisione più feroce: {A} scocca tre frecce in un respiro. {B} le sente arrivare tutte.',
  ],
  fionda: [
    'L\'uccisione più feroce: le pietre di {A} colpiscono {B} alla testa una dopo l\'altra, con una precisione crudele.',
  ],
  mani: [
    'L\'uccisione più feroce: senza armi, {A} e {B} rotolano nel fango. Si rialza solo {A}, con le nocche spaccate.',
    'L\'uccisione più feroce: {A} afferra {B} alla gola e non molla la presa. Il silenzio arriva lentamente.',
  ],
};
export function brutalLine(rng, weapon, a, b) {
  const key = ['coltello', 'falcetto'].includes(weapon) ? 'lama' : BRUTAL[weapon] ? weapon : 'mani';
  return fill(draw(rng, `brutal-${key}`, BRUTAL[key]), { A: T(a), B: T(b) });
}

export function phaseTitle(day, time) {
  return `${time === 'giorno' ? 'Giorno' : 'Notte'} ${day}`;
}

export function phaseIntro(rng, day, time, alive) {
  if (day === 1 && time === 'giorno') {
    return 'Il gong risuona nell\'arena. Ventiquattro tributi scendono dalle piattaforme attorno al Monolite. I Giochi hanno inizio.';
  }
  const dawn = [
    `Sorge il sole sul giorno ${day}. Restano ${alive} tributi.`,
    `Un'alba pallida illumina l'arena. ${alive} cuori battono ancora.`,
  ];
  const dusk = [
    `Cala la notte. Il freddo scende sull'arena e ${alive} tributi cercano riparo.`,
    `Il cielo si spegne. Nel buio, ${alive} tributi trattengono il respiro.`,
  ];
  return pick(rng, time === 'giorno' ? dawn : dusk);
}
