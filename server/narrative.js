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
    '{A} si lancia verso il Monolite, ma le casse migliori sono già state svuotate.',
    '{A} fruga tra gli zaini squarciati e trova solo cinghie strappate.',
  ],
  margini: [
    '{A} resta ai margini, raccoglie {item} da terra e si dilegua verso {zona}.',
    '{A} non rischia: arraffa {item} vicino alla piattaforma e corre verso {zona}.',
    '{A} striscia tra l\'erba alta, afferra {item} e sparisce verso {zona}.',
    '{A} aspetta che la mischia esploda, poi raccoglie {item} e scivola via verso {zona}.',
  ],
  marginiEmpty: [
    '{A} esita un istante di troppo, poi fugge a mani vuote verso {zona}.',
    '{A} allunga la mano verso uno zaino, ma un urlo vicino basta a far cambiare idea: via, verso {zona}.',
    '{A} non trova niente a portata di mano e si allontana verso {zona} senza voltarsi.',
  ],
  fuga: [
    '{A} salta giù dalla piattaforma e corre senza voltarsi verso {zona}.',
    '{A} ignora il Monolite e sparisce in direzione di {zona}.',
    '{A} sceglie la prudenza: in pochi secondi si lascia il Monolite alle spalle, verso {zona}.',
    'Mentre gli altri si gettano sulle casse, {A} corre a perdifiato verso {zona}.',
    '{A} conta i passi fino agli alberi e non si ferma finché non raggiunge {zona}.',
  ],
  move: [
    '{A} si sposta con cautela verso {zona}.',
    '{A} attraversa la boscaglia e raggiunge {zona}.',
    '{A} decide che è ora di cambiare aria: si dirige verso {zona}.',
    '{A} segue tracce fresche fino a {zona}.',
    '{A} guada un ruscello e risale verso {zona}.',
    '{A} si muove di ombra in ombra fino a {zona}.',
    '{A} cammina per ore, poi si ferma a {zona}.',
    'Con la schiena curva e i sensi all\'erta, {A} raggiunge {zona}.',
    '{A} segue il volo degli uccelli e arriva a {zona}.',
    '{A} lascia dietro di sé false tracce e si sposta verso {zona}.',
  ],
  moveNight: [
    '{A} approfitta del buio per spostarsi verso {zona}.',
    '{A} cammina a tentoni nella notte e arriva a {zona}.',
    'Con la sola luce della luna, {A} si sposta fino a {zona}.',
    '{A} si sposta nel buio contando i respiri, fino a {zona}.',
    'Nel silenzio della notte, {A} scivola verso {zona}.',
    '{A} si orienta con le stelle e raggiunge {zona} prima dell\'alba.',
  ],
  forageFood: [
    '{A} trova bacche commestibili e riprende un po\' di forze.',
    '{A} cattura un piccolo animale e lo arrostisce in fretta.',
    '{A} scopre una sorgente d\'acqua limpida.',
    '{A} raccoglie radici dolci sotto un tronco caduto.',
    '{A} pesca a mani nude in un torrente e riesce a prendere un pesce.',
    '{A} trova un nido abbandonato con due uova ancora intatte.',
    '{A} raccoglie funghi che conosce bene e ne mangia una manciata.',
    '{A} beve da una foglia larga piena di rugiada e mastica corteccia tenera.',
    '{A} tende un laccio tra i cespugli e all\'alba trova una lepre.',
    '{A} scopre un albero carico di frutti aspri, ma commestibili.',
    '{A} scava vicino all\'acqua e trova tuberi da arrostire sulla brace.',
    '{A} filtra l\'acqua di una pozza con un pezzo di stoffa e beve a lungo.',
    '{A} trova un alveare selvatico e ne ruba un po\' di miele, a costo di qualche puntura.',
  ],
  forageItem: [
    '{A} rovista tra i detriti e trova {item}.',
    '{A} scova {item} tra le foglie.',
    '{A} trova {item} accanto a una vecchia trappola.',
    'Qualcuno aveva nascosto qualcosa sotto un masso: {A} trova {item}.',
    '{A} recupera {item} da uno zaino impigliato tra i rami.',
    '{A} nota un luccichio nel fango: è {item}.',
    'Frugando in una tana abbandonata, {A} trova {item}.',
    '{A} si tuffa in una pozza gelida e riemerge con {item}.',
  ],
  forageNothing: [
    '{A} cerca per ore, ma non trova nulla di utile.',
    '{A} scava inutilmente: questa zona è stata già ripulita.',
    '{A} gira a vuoto per tutto il turno: solo sassi e foglie secche.',
    '{A} trova delle bacche, ma l\'odore è sbagliato. Meglio la fame che il veleno.',
    '{A} segue le tracce di un animale fino a perderle nel nulla.',
    'La terra qui è avara: {A} torna al riparo a mani vuote.',
    '{A} rovescia ogni pietra della zona, senza trovare nulla da mettere sotto i denti.',
  ],
  hide: [
    '{A} si nasconde e riposa, il respiro trattenuto.',
    '{A} costruisce un riparo di fortuna e chiude gli occhi per un po\'.',
    '{A} si mimetizza nel fango e aspetta.',
    '{A} si infila in una fenditura della roccia e lascia passare le ore.',
    '{A} si copre di foglie e resta immobile come un tronco caduto.',
    '{A} si arrampica su un albero, si lega a un ramo e riposa.',
    '{A} medica i graffi con l\'acqua fredda e si concede un po\' di riposo.',
    '{A} trova un incavo sotto le radici di un albero e si rannicchia lì dentro.',
    '{A} resta al riparo per tutto il turno, contando i rumori uno per uno.',
    '{A} si stende dietro un cespuglio di rovi: nessuno passerebbe di lì.',
  ],
  hideNight: [
    '{A} si rannicchia al buio e ascolta ogni rumore.',
    '{A} dorme a tratti, con una mano sempre pronta.',
    '{A} accende un fuoco minuscolo, lo copre di terra e si scalda alle braci.',
    '{A} si scava una buca nel terreno e si copre con il mantello.',
    'Nel buio, {A} si stringe le ginocchia al petto e aspetta l\'alba.',
    '{A} dorme con la schiena contro una roccia e un\'arma sulle ginocchia.',
    'Il vento fischia tra gli alberi: {A} non chiude occhio, ma almeno riposa le gambe.',
    '{A} si nasconde in una grotta stretta e ascolta l\'acqua che gocciola.',
  ],
  huntNothing: [
    '{A} va a caccia di prede umane, ma non incontra nessuno.',
    '{A} pattuglia {zona} in silenzio. Nessuna traccia.',
    '{A} tende un agguato per ore, ma nessuno passa da {zona}.',
    '{A} trova un bivacco ancora tiepido a {zona}, ma chi c\'era se n\'è andato.',
  ],
  sneakPast: [
    '{A} vede {B} da lontano e passa oltre senza farsi notare.',
    '{A} e {B} si sfiorano senza vedersi, separati da pochi metri di cespugli.',
    '{A} si appiattisce a terra mentre {B} passa a pochi passi.',
    '{A} sente la voce di {B} oltre il fiume e decide di non rischiare.',
    '{A} osserva {B} da un albero e aspetta che si allontani.',
  ],
  // scontri
  fightKill: [
    '{A} affronta {B} e ha la meglio{conArma}. {B} non si rialza.',
    '{A} sorprende {B}{conArma} con un colpo preciso. È finita per {B}.',
    'Lo scontro tra {A} e {B} è breve e brutale: {A} resta in piedi{conArma}.',
    '{A} finge di ritirarsi, poi si gira di scatto e colpisce {B}{conArma}. Non serve un secondo colpo.',
    '{A} e {B} rotolano giù per un pendio avvinghiati. Alla fine, solo {A} si rialza{conArma}.',
    '{A} aspetta {B} dietro un albero e colpisce{conArma} prima che {B} possa reagire.',
    '{B} combatte con tutte le forze rimaste, ma {A} è più forte{conArma}. Il cannone tuona.',
    'Un passo falso nel fango, e {A} ne approfitta{conArma}. Per {B} è la fine.',
    '{A} spinge {B} contro le rocce e chiude lo scontro{conArma}.',
  ],
  fightWound: [
    '{A} e {B} si affrontano: {A} ferisce {B}{conArma}. {B} riesce a trascinarsi via.',
    '{A} colpisce {B}{conArma}, ma la preda scappa sanguinante.',
    '{A} apre una ferita sul fianco di {B}{conArma}. {B} scappa lasciando una scia di sangue.',
    '{B} para il primo colpo di {A}, ma non il secondo{conArma}. Riesce comunque a fuggire.',
    '{A} colpisce {B} al braccio{conArma}: lo scontro finisce con {B} in fuga tra i rovi.',
    '{A} costringe {B} alla ritirata{conArma}. Le ferite di {B} faranno male per giorni.',
  ],
  fightDraw: [
    '{A} e {B} si scontrano senza che nessuno prevalga. Si separano feriti e furiosi.',
    '{A} e {B} si colpiscono a vicenda finché il fiato non manca a entrambi. Si allontanano zoppicando.',
    'Lo scontro tra {A} e {B} finisce in uno stallo: la stanchezza vince su tutti e due.',
    '{A} e {B} si girano attorno a lungo, si colpiscono un paio di volte, poi ognuno torna nella propria ombra.',
  ],
  fleeOk: [
    '{A} punta {B}, ma {B} è più veloce e sparisce verso {zona}.',
    '{B} intuisce le intenzioni di {A} e si dilegua verso {zona}.',
    '{B} sente i passi di {A} e si lancia in un fosso: quando {A} arriva, non c\'è più nessuno.',
    '{A} insegue {B} fino a {zona}, ma il terreno è troppo fitto e gli alberi inghiottono {B}.',
    '{B} getta a terra lo zaino per correre più leggero e sfugge a {A}.',
  ],
  fleeOkFinal: [
    '{B} schiva l\'assalto di {A} e si nasconde dietro le pareti del Monolite.',
    '{A} carica, ma {B} rotola via all\'ultimo istante.',
    '{B} si infila in una crepa della piattaforma, dove {A} non riesce a seguire.',
    '{A} affonda il colpo nel vuoto: {B} è già dall\'altra parte del Monolite.',
  ],
  fleeFail: [
    '{B} tenta la fuga, ma {A} non dà tregua.',
    '{B} inciampa mentre fugge: {A} è subito addosso.',
    '{B} scivola su una radice durante la fuga: {A} non perde l\'occasione.',
    '{B} corre fino a un dirupo e capisce troppo tardi che non c\'è via d\'uscita. {A} è lì.',
    '{A} taglia la strada a {B} con una scorciatoia tra le rocce.',
  ],
  betray: [
    '{B} tende la mano a {A}, che risponde con la lama.',
    '{B} propone una tregua. {A} sorride, poi colpisce.',
    '{B} si fida e abbassa l\'arma. {A} no.',
    '{B} allunga la mano per stringere il patto. {A} la usa per attirare {B} più vicino e colpire.',
    'Una stretta di mano, uno sguardo, poi il tradimento: {A} colpisce {B} alle spalle.',
  ],
  bothFlee: [
    '{A} e {B} si vedono, si studiano e fuggono in direzioni opposte.',
    '{A} e {B} si incrociano: nessuno dei due vuole combattere oggi.',
    '{A} e {B} si fissano da una parte all\'altra della radura, poi indietreggiano piano.',
    '{A} e {B} si sorprendono a vicenda e scappano, con il cuore in gola.',
  ],
  allyRefused: [
    '{A} propone un\'alleanza, ma {B} preferisce sparire.',
    '{A} alza le mani in segno di pace, ma {B} indietreggia e sparisce.',
    '{B} ascolta la proposta di {A}, scuote la testa e se ne va.',
  ],
  allyFormed: [
    '{A} e {B} stringono un patto: da ora si guarderanno le spalle.',
    '{A} e {B} si stringono la mano davanti al fuoco. Un\'alleanza è nata.',
    'Dopo un lungo silenzio, {A} e {B} decidono di fidarsi a vicenda.',
    '{A} divide le proprie razioni con {B}: è l\'inizio di un\'alleanza.',
    '{A} e {B} si scambiano un cenno e un pezzo di pane. Da ora sono una squadra.',
    'Davanti a un fuoco appena acceso, {A} e {B} giurano di proteggersi a vicenda.',
  ],
  // aiuti tra alleati
  protect: [
    '{A} si para accanto a {B} proprio mentre {C} carica: ora {C} deve vedersela con tutti e due.',
    '{C} punta dritto su {B}, ma {A} si mette in mezzo senza esitare.',
    '{A} aveva promesso di guardare le spalle a {B}, e lo fa: {C} si ritrova davanti un muro.',
    'Un grido, un balzo: {A} copre {B} e affronta {C}.',
  ],
  protectIdle: [
    '{A} resta pronto a difendere {B}, ma lo scontro non arriva.',
    '{A} veglia su {B}, ma alla fine nessuno si fa avanti.',
  ],
  help: [
    '{A} si getta nella mischia accanto a {B}: insieme contro {C}.',
    '{A} e {B} attaccano {C} insieme, da due lati.',
    '{B} va all\'assalto di {C}, e {A} è subito al suo fianco.',
    '{A} chiude a {C} ogni via di fuga mentre {B} attacca.',
  ],
  helpIdle: [
    '{A} tiene l\'arma in pugno per dare man forte a {B}, ma lo scontro non c\'è.',
    '{A} segue {B} passo dopo passo, ma oggi non serve combattere.',
  ],
  supportFleeDefend: [
    'Quando {C} si avventa su {B}, {A} sceglie di salvarsi e si allontana.',
    '{A} vede {C} caricare {B} e fugge senza voltarsi.',
  ],
  supportFleeAssist: [
    '{B} va all\'attacco di {C}, ma {A} preferisce sparire tra gli alberi.',
    '{A} lascia {B} senza aiuto contro {C} e si allontana in silenzio.',
  ],
  supportBetray: [
    'Colpo di scena: {A} volta le spalle a {B} e si schiera con {C}. L\'alleanza è finita.',
    '{A} guarda {B}, poi {C}, e sceglie la parte più forte: tradimento.',
    'Nel momento decisivo {A} abbandona {B} e combatte dalla parte di {C}.',
  ],
  allyTurn: [
    '{A} rompe il patto e alza l\'arma contro {B}.',
    'L\'alleanza non basta più: {A} si rivolta contro {B}.',
  ],
  allyFull: [
    '{A} e {B} vorrebbero unire le forze, ma un gruppo così grande attirerebbe tutta l\'arena. Niente patto.',
  ],
  allyJoined: [
    '{A} entra nell\'alleanza di {B}. Ora si guardano le spalle in tanti: {L}.',
    'Il gruppo si allarga: con {A} l\'alleanza ora conta {L}.',
  ],
  allyGift: [
    '{A} passa {item} a {B}, senza dire una parola.',
    '{A} mette {item} tra le mani di {B}: tra alleati si fa così.',
    '{A} lascia {item} a {B}. Ne avrà più bisogno.',
    '{A} lancia {item} a {B} da dietro un tronco.',
  ],
  allianceBroken: [
    'Rimasti in pochi, {A} e {B} capiscono che il patto non può durare. L\'alleanza si spezza.',
    '{A} guarda {B} e capisce che presto uno dei due dovrà morire. Il patto finisce qui.',
    '{A} e {B} si separano in silenzio: nell\'ultima parte dei Giochi non ci sono amici.',
  ],
  // ambiente
  hungerHurt: [
    '{A} è allo stremo: la fame toglie le forze.',
    'La fame e il freddo fanno tremare {A}.',
    'Lo stomaco di {A} brucia: sono giorni che non mangia davvero.',
    '{A} barcolla per la fame e deve fermarsi ogni pochi passi.',
    '{A} mastica erba amara pur di ingannare la fame.',
    'La vista di {A} si annebbia: senza cibo le forze se ne vanno.',
  ],
  hungerDeath: [
    '{A} chiude gli occhi per la fame e non li riapre più.',
    '{A} si siede sotto un albero per riposare un momento. Non si rialzerà più.',
    'La fame consuma {A} in silenzio, lontano da tutti.',
    '{A} non ha più forze nemmeno per cercare acqua. L\'arena vince senza combattere.',
  ],
  medkit: [
    '{A} usa {item} e richiude le ferite.',
    '{A} stringe i denti, disinfetta le ferite con {item}: le fasciature tengono.',
    'Con {item}, {A} ricuce un taglio profondo alla luce del fuoco.',
    '{A} apre {item} con le mani che tremano e ferma l\'emorragia.',
  ],
  ration: [
    '{A} divora {item} che teneva da parte.',
    '{A} spezza {item} in due: metà ora, metà per domani.',
    '{A} mangia {item} in silenzio, guardandosi intorno a ogni boccone.',
    '{A} assapora {item} lentamente, come se fosse l\'ultimo pasto.',
    'Le mani di {A} tremano mentre apre {item}. Il primo morso è una benedizione.',
  ],
  zoneSealedHit: [
    'Le barriere si chiudono su {zona}: il gas raggiunge {A}, che fugge tossendo.',
    'Il gas avanza su {zona} come una nebbia verde: {A} fugge con gli occhi che bruciano.',
    'Le sirene urlano su {zona}. {A} esce dalla barriera appena prima che si chiuda, tossendo sangue.',
  ],
  zoneSealedDeath: [
    '{A} non fa in tempo a lasciare {zona} prima che il gas la sigilli.',
    'Le barriere si chiudono su {zona} e {A} resta dall\'altra parte.',
    'Il gas riempie {zona} in pochi istanti: {A} non trova la via d\'uscita.',
  ],
  sponsor: [
    'Un drone degli sponsor plana silenzioso e lascia {item} ai piedi di {A}.',
    'Dal cielo scende una piccola cassa: dentro, {A} trova {item}. Qualcuno, fuori, sta facendo il tifo.',
    'Un paracadute rosso scende tra gli alberi: per {A} c\'è {item}.',
    'Qualcuno, fuori dall\'arena, ha scommesso su {A}: arriva {item}.',
  ],
  targetGone: [
    '{A} cerca {B}, ma trova solo impronte che si allontanano.',
    '{A} raggiunge il punto in cui aveva visto {B}: non c\'è più nessuno.',
    '{A} arriva al nascondiglio di {B} e trova solo cenere fredda.',
  ],
  targetBusy: [
    '{A} si avvicina a {B}, ma qualcun altro arriva per primo. Meglio aspettare.',
    '{A} punta {B}, poi sente dei passi alle spalle e cambia idea.',
  ],
  lastNight: [
    'Il Monolite si accende di una luce rossa: è l\'ultima notte. Da qui ne uscirà uno solo.',
    'Le barriere stringono l\'arena fino ai piedi del Monolite. Non c\'è più dove nascondersi: stanotte resterà un solo nome.',
  ],
  summon: [
    'Dalla tribuna dei caduti, {A} sceglie dove colpire.',
    'Il pubblico mormora: {A}, dalla tribuna dei caduti, reclama la sua vendetta.',
    '{A} non è più nell\'arena, ma l\'arena obbedisce ancora alla sua voce.',
  ],
  hazardEmpty: [
    'Ma in {zona} non c\'è anima viva: la furia dell\'arena si sfoga sul vuoto.',
    'Per fortuna dei tributi, {zona} è deserta.',
  ],
  hideSaved: [
    '{A} passa a un soffio dal nascondiglio di {B} senza accorgersene.',
    '{A} fruga tra i cespugli in cerca di {B}, ma il nascondiglio regge.',
    '{B} trattiene il respiro mentre {A} passa oltre, a pochi passi.',
  ],
  steal: [
    '{A} prende {item} dal corpo di {B}.',
    '{A} si china sul corpo di {B} e prende {item}.',
    'Prima di andarsene, {A} recupera {item} accanto a {B}.',
  ],
};

// eventi dell'arena: natura impazzita e ibridi (creature create dai Registi), tutti originali
export const HAZARDS = {
  nebbia: {
    title: 'Nebbia acida', kind: 'natura',
    intro: 'Una nebbia giallastra si alza da {zona}.',
    escape: ['{A} trattiene il fiato e corre fuori dalla nebbia.', '{A} si copre il volto con un panno bagnato e attraversa la nebbia di corsa.', '{A} sale su un\'altura dove la nebbia non arriva.'],
    hit: ['La nebbia avvolge {A}, che ne esce con la pelle ustionata.', 'La nebbia lascia a {A} gli occhi gonfi e la gola in fiamme.', '{A} esce dalla nebbia tossendo, con la pelle piena di vesciche.'],
    death: ['{A} si perde nella nebbia acida. Non ne uscirà più.', '{A} cade in ginocchio nella nebbia gialla e non si rialza.', 'Quando la nebbia si dirada, al suo posto resta il corpo di {A}.'],
  },
  frana: {
    title: 'Frana', kind: 'natura',
    intro: 'La terra trema: una frana si stacca sopra {zona}.',
    escape: ['{A} si getta di lato appena in tempo.', '{A} sente il primo scricchiolio e corre via prima che la montagna crolli.', '{A} si ripara sotto una sporgenza mentre i massi rimbalzano tutt\'intorno.'],
    hit: ['I detriti travolgono {A}, che si rialza a fatica.', 'Un masso schiaccia la gamba di {A}, che si libera urlando.', 'La frana trascina {A} a valle tra pietre e fango.'],
    death: ['La frana non lascia scampo a {A}.', 'Un muro di roccia si abbatte su {A}. Non resta nemmeno un grido.', '{A} scompare sotto tonnellate di pietra.'],
  },
  tempesta: {
    title: 'Tempesta di fulmini', kind: 'natura',
    intro: 'Il cielo sopra {zona} diventa nero: i fulmini cadono come una pioggia.',
    escape: ['{A} si appiattisce nel fango e lascia passare la tempesta.', '{A} lascia l\'arma di metallo lontana e si accuccia in una conca finché i fulmini passano.', '{A} si rifugia in una grotta mentre il cielo si spacca.'],
    hit: ['Un fulmine colpisce un albero accanto a {A}: le schegge feriscono a fondo.', 'Un fulmine cade a pochi passi: l\'onda d\'urto scaraventa {A} contro un tronco.', 'La scarica attraversa il terreno bagnato e fa tremare ogni muscolo di {A}.'],
    death: ['Un lampo accecante cade su {A}. Quando torna il buio, non resta che fumo.', 'Il fulmine trova {A} in mezzo alla radura.', 'Un albero colpito dal fulmine crolla su {A}.'],
  },
  incendio: {
    title: 'Incendio', kind: 'natura',
    intro: 'Un muro di fiamme si accende ai margini di {zona} e avanza col vento.',
    escape: ['{A} corre controvento e supera le fiamme con un salto.', '{A} si getta in un torrente e lascia che il fuoco passi sopra.', '{A} accende un controfuoco e si salva nella cenere ancora calda.'],
    hit: ['Il fuoco lambisce {A}, che si salva rotolando nella cenere.', 'Le fiamme mordono le gambe di {A}: le ustioni bruciano a ogni passo.', 'Il fumo acre lascia {A} a terra a tossire per minuti interi.'],
    death: ['Le fiamme chiudono ogni via di fuga a {A}.', 'Il fumo raggiunge {A} prima delle fiamme.', 'Il fuoco gira con il vento e circonda {A} da ogni lato.'],
  },
  piena: {
    title: 'Piena improvvisa', kind: 'natura',
    intro: 'Un rombo cupo: un\'onda di acqua e fango si riversa su {zona}.',
    escape: ['{A} si aggrappa a un ramo alto mentre l\'acqua passa sotto.', '{A} si arrampica sul tetto di una vecchia rovina mentre l\'acqua sale.', '{A} sente il rombo in tempo e corre verso l\'alto.'],
    hit: ['La corrente trascina {A} per decine di metri contro le rocce.', 'L\'acqua sbatte {A} contro un tronco: quando la corrente rallenta, {A} riesce a uscire.', '{A} beve acqua fangosa e riemerge senza fiato.'],
    death: ['L\'acqua nera inghiotte {A}: la superficie torna calma.', 'La corrente trascina {A} sotto la superficie per sempre.', 'L\'onda di fango travolge {A}: il torrente in piena non restituisce niente.'],
  },
  gelo: {
    title: 'Gelo', kind: 'natura',
    intro: 'La temperatura crolla in pochi minuti: {zona} si copre di brina.',
    escape: ['{A} accende un fuoco tra le rocce e resiste fino all\'alba.', '{A} si stringe a una brace e passa la notte a strofinarsi le mani.', '{A} si scava un riparo nella neve, come una tana.'],
    hit: ['Il freddo morde le mani e i piedi di {A}.', 'Le dita di {A} diventano bianche e insensibili.', 'Il gelo spacca le labbra di {A} e rallenta ogni movimento.'],
    death: ['Il gelo rallenta il respiro di {A}, finché il respiro si ferma.', 'La brina copre {A} come un lenzuolo. All\'alba non respira più.', '{A} si addormenta nel freddo e non si sveglia.'],
  },
  branco: {
    title: 'I Lupi di Cenere', kind: 'ibrido',
    intro: 'I Lupi di Cenere, ibridi dal pelo che fuma, irrompono in {zona}.',
    escape: ['{A} si arrampica su una roccia e lascia sfogare il branco.', '{A} accende una torcia: i Lupi di Cenere ringhiano, ma non si avvicinano.', '{A} si getta in acqua, dove il branco perde le tracce.'],
    hit: ['I Lupi di Cenere azzannano {A}, che riesce a liberarsi a fatica.', 'Un Lupo di Cenere strappa un lembo di carne dal braccio di {A}.', '{A} scaccia il branco a bastonate, ma i morsi bruciano come braci.'],
    death: ['Il branco dei Lupi di Cenere circonda {A}. Gli ululati coprono tutto il resto.', 'I Lupi di Cenere trascinano {A} nel buio. Gli ululati durano fino all\'alba.', 'Il branco si avventa su {A} da ogni lato. Non c\'è niente da fare.'],
  },
  vespe: {
    title: 'Lo Sciame di Rame', kind: 'ibrido',
    intro: 'Uno sciame di vespe dal ronzio metallico, l\'ultima creazione dei Registi, invade {zona}.',
    escape: ['{A} si tuffa in una pozza e lo sciame passa oltre.', '{A} si cosparge di fango e lo sciame non riconosce più il suo odore.', '{A} si chiude in un tronco cavo finché il ronzio si allontana.'],
    hit: ['Lo sciame si accanisce su {A}: decine di punture brucianti.', 'Il volto di {A} si gonfia per le punture dello Sciame di Rame.', 'Lo Sciame di Rame insegue {A} per centinaia di metri prima di rinunciare.'],
    death: ['Le punture sono troppe per {A}.', 'Lo Sciame di Rame avvolge {A} in una nuvola che ronza. Poi il ronzio si placa.', 'Il veleno dello Sciame di Rame chiude la gola di {A}.'],
  },
  corvi: {
    title: 'I Corvi Falce', kind: 'ibrido',
    intro: 'Uno stormo di Corvi Falce, con becchi lunghi come lame, scende in picchiata su {zona}.',
    escape: ['{A} si infila sotto una roccia piatta mentre i becchi graffiano la pietra.', '{A} si copre la testa con lo zaino e striscia nel sottobosco.', '{A} agita una torcia e lo stormo si disperde.'],
    hit: ['I Corvi Falce aprono tagli profondi sulle braccia di {A}.', 'I Corvi Falce strappano a {A} lo zaino e un pezzo di spalla.', 'Un Corvo Falce colpisce {A} al viso: la ferita non smette di sanguinare.'],
    death: ['Lo stormo si chiude su {A} come una nuvola nera. Quando si alza, è troppo tardi.', 'I Corvi Falce calano su {A} a decine. Le loro grida coprono tutto il resto.', 'Lo stormo dei Corvi Falce colpisce {A} da ogni direzione. Quando si alza in volo, è troppo tardi.'],
  },
  serpi: {
    title: 'Le Serpi di Nebbia', kind: 'ibrido',
    intro: 'Dal terreno di {zona} emergono le Serpi di Nebbia, trasparenti come vetro.',
    escape: ['{A} sente il sibilo in tempo e salta via.', '{A} batte un bastone a terra e le Serpi di Nebbia si ritirano.', '{A} vede la terra muoversi e salta su una roccia appena in tempo.'],
    hit: ['Una Serpe di Nebbia morde la caviglia di {A}: il veleno brucia.', 'Il veleno delle Serpi di Nebbia paralizza la gamba di {A} per ore.', 'Una Serpe di Nebbia si attorciglia al polso di {A} prima che riesca a strapparla via.'],
    death: ['Il veleno delle Serpi di Nebbia raggiunge il cuore di {A}.', 'Le Serpi di Nebbia sono troppe: {A} non sente nemmeno l\'ultimo morso.', 'Il veleno corre veloce nelle vene di {A}. In pochi minuti è tutto finito.'],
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
  const tpl = Array.isArray(v) ? draw(rng, `hz-${key}-${part}`, v) : v;
  return fill(tpl, { A: a ? T(a) : '', ...extra });
}

// uccisioni descritte in base all'arma (si alternano con le frasi generiche di fightKill)
const KILL = {
  lama: [
    '{A} schiva l\'affondo di {B} e risponde con la lama, dritta al cuore.',
    '{A} afferra {B} da dietro e la lama fa il resto.',
    'Un lampo d\'acciaio: la lama di {A} apre la gola di {B}.',
    '{A} colpisce {B} al fianco con la lama, poi ancora, finché {B} smette di lottare.',
  ],
  ascia: [
    'L\'ascia di {A} si abbatte su {B} come su un ceppo.',
    '{A} fa roteare l\'ascia e la pianta nella schiena di {B} in fuga.',
    '{B} alza le braccia per proteggersi, ma l\'ascia di {A} passa lo stesso.',
  ],
  lancia: [
    '{A} tiene {B} a distanza con la lancia, poi affonda nel momento giusto.',
    'La lancia di {A} vola per venti metri e trova {B}.',
    '{A} inchioda {B} al terreno con la lancia.',
  ],
  arco: [
    'Da dietro un albero, {A} tende l\'arco e attende. La freccia raggiunge {B} senza un suono.',
    '{B} sente il sibilo un istante prima che la freccia di {A} arrivi.',
    '{A} scocca da lontano: {B} cade senza capire da dove sia arrivato il colpo.',
  ],
  fionda: [
    'Una pietra della fionda di {A} colpisce {B} alla tempia. {B} crolla nell\'erba.',
    '{A} carica la fionda con calma e colpisce {B} in piena fronte.',
  ],
  mani: [
    'Senz\'armi, {A} trascina {B} nell\'acqua e non lascia la presa.',
    '{A} colpisce {B} con una pietra raccolta da terra. Una volta sola basta.',
    '{A} e {B} lottano corpo a corpo nel fango, finché {B} non si muove più.',
    '{A} spinge {B} giù da una roccia alta. Il tonfo arriva dopo un secondo di troppo.',
  ],
};
export function killLine(rng, weapon, a, b, conArma) {
  const key = ['coltello', 'falcetto'].includes(weapon) ? 'lama' : KILL[weapon] ? weapon : 'mani';
  if (rng() < 0.4) return line(rng, 'fightKill', a, b, { conArma });
  return fill(draw(rng, `kill-${key}`, KILL[key]), { A: T(a), B: T(b) });
}

// l'uccisione più brutale della fase, descritta per intero (dura ma senza compiacimento)
const BRUTAL = {
  lama: [
    'L\'uccisione più feroce: {A} non dà a {B} il tempo di alzare le mani. La lama colpisce ancora e ancora, finché l\'erba intorno cambia colore.',
    'L\'uccisione più feroce: {A} blocca {B} contro un tronco e affonda la lama senza esitare. L\'ultimo grido di {B} si spegne in un sussurro.',
    'L\'uccisione più feroce: {A} incide il proprio segno sul corpo di {B}, perché tutti lo vedano dall\'alto.',
  ],
  ascia: [
    'L\'uccisione più feroce: l\'ascia di {A} cala su {B} con tutta la forza del corpo. Il secondo colpo non serviva, ma arriva lo stesso.',
    'L\'uccisione più feroce: {A} spezza la difesa di {B} con un solo fendente d\'ascia. Il rumore rimbomba in tutta la zona.',
    'L\'uccisione più feroce: {A} non si ferma neanche quando {B} è già a terra. L\'ascia si alza e cade finché le braccia reggono.',
  ],
  lancia: [
    'L\'uccisione più feroce: la lancia di {A} trapassa {B} da parte a parte, fino a toccare la terra.',
    'L\'uccisione più feroce: {A} carica a testa bassa e la punta della lancia non si ferma finché {B} non smette di muoversi.',
    'L\'uccisione più feroce: {A} solleva {B} sulla punta della lancia, poi lascia cadere nel fiume.',
  ],
  arco: [
    'L\'uccisione più feroce: la prima freccia di {A} ferma la corsa di {B}, le altre arrivano mentre {B} striscia ancora.',
    'L\'uccisione più feroce: {A} scocca tre frecce in un respiro. {B} le sente arrivare tutte.',
    'L\'uccisione più feroce: {A} colpisce {B} alle gambe, poi aspetta. La freccia finale arriva solo quando {B} smette di implorare.',
  ],
  fionda: [
    'L\'uccisione più feroce: le pietre di {A} colpiscono {B} alla testa una dopo l\'altra, con una precisione crudele.',
    'L\'uccisione più feroce: {A} finisce le pietre e continua con quelle raccolte da terra. {B} ha smesso di muoversi da un pezzo.',
  ],
  mani: [
    'L\'uccisione più feroce: senza armi, {A} e {B} rotolano nel fango. Si rialza solo {A}, con le nocche spaccate.',
    'L\'uccisione più feroce: {A} afferra {B} alla gola e non molla la presa. Il silenzio arriva lentamente.',
    'L\'uccisione più feroce: {A} tiene la testa di {B} sott\'acqua contando fino a cento, e poi ancora un po\'.',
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
    `Il giorno ${day} comincia con un silenzio irreale. Restano ${alive} tributi.`,
    `La nebbia si alza piano sull'arena. Giorno ${day}: ${alive} tributi ancora in gioco.`,
    `Gli uccelli tornano a cantare, come se niente fosse. Restano ${alive} tributi.`,
  ];
  const dusk = [
    `Cala la notte. Il freddo scende sull'arena e ${alive} tributi cercano riparo.`,
    `Il cielo si spegne. Nel buio, ${alive} tributi trattengono il respiro.`,
    `Il sole affonda dietro le barriere. ${alive} tributi si preparano alla notte più lunga.`,
    `Nel cielo compaiono i volti dei caduti. Ne restano ${alive} a guardarli.`,
    `La notte arriva in fretta. Per ${alive} tributi è il momento di nascondersi, o di cacciare.`,
  ];
  return pick(rng, time === 'giorno' ? dawn : dusk);
}

// frasi per gli eventi minori raggruppati: nomina i giocatori veri e pochi altri, poi conta il resto
export function joinList(items) {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}` : items[0] || '';
}
function listNames(people) {
  const ordered = [...people.filter((t) => t.isHuman), ...people.filter((t) => !t.isHuman)];
  const keep = Math.max(3, people.filter((t) => t.isHuman).length);
  if (ordered.length <= keep + 1) return joinList(ordered.map(T));
  return `${ordered.slice(0, keep).map(T).join(', ')} e altri ${ordered.length - keep} tributi`;
}
const GROUP = {
  move: ['{L} cambiano zona.', '{L} si rimettono in cammino verso nuove zone.', 'In movimento: {L}.'],
  moveNight: ['Nel buio, {L} cambiano zona.', '{L} approfittano della notte per spostarsi.'],
  fuga: ['{L} fuggono dal Monolite senza voltarsi.', '{L} scappano lontano dalla mischia.'],
  hide: ['{L} restano al riparo e riposano.', '{L} si nascondono e recuperano le forze.'],
  hideNight: ['{L} passano la notte nascosti al buio.', '{L} dormono a turni, con un occhio aperto.'],
  forageFood: ['{L} trovano cibo e acqua.', 'La caccia va bene per {L}: stasera si mangia.'],
  forageNothing: ['{L} cercano risorse, ma tornano a mani vuote.', 'Giornata avara per {L}: niente cibo, niente oggetti.'],
  ration: ['{L} mangiano le razioni messe da parte.'],
  protectIdle: ['{L} restano pronti a difendere i propri alleati, ma lo scontro non arriva.'],
  helpIdle: ['{L} restano al fianco dei propri alleati per dare man forte, ma oggi non serve combattere.'],
  monoliteLoot: ['{L} si gettano sulle casse del Monolite e ne escono armati.', 'Al Monolite è una corsa alle armi: {L} riescono ad arraffare qualcosa.'],
  monoliteEmpty: ['{L} arrivano alle casse troppo tardi: restano a mani vuote.'],
  margini: ['{L} restano ai margini, arraffano quello che possono e si disperdono.'],
  forageItem: ['{L} trovano qualcosa di utile frugando nella zona.', 'La ricerca premia {L}: ognuno torna con un oggetto prezioso.'],
  medkit: ['{L} si curano le ferite con i kit medici.'],
  hungerHurt: ['La fame comincia a farsi sentire per {L}.', '{L} sono allo stremo per la fame.'],
  sneakPast: ['Più di un incontro mancato per un soffio: {L} si sfiorano senza vedersi.'],
};
export function groupLine(rng, key, people, time) {
  const k = time === 'notte' && GROUP[`${key}Night`] ? `${key}Night` : key;
  return fill(draw(rng, `group-${k}`, GROUP[k] || ['{L}.']), { L: listNames(people) });
}

// quando restano pochi tributi il racconto si ferma per un momento di tensione
const SUSPENSE = [
  'Il cannone tace. Nell\'arena restano soltanto {n} tributi, e ognuno di loro sa che gli altri stanno ascoltando.',
  'Restano {n} tributi. Le telecamere si stringono sui volti, il pubblico di Velaria trattiene il fiato.',
  'Solo {n} cuori battono ancora nell\'arena. Da qui in avanti ogni passo può essere l\'ultimo.',
];
const NUM = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque'];
export function suspenseLine(rng, n) {
  return fill(pick(rng, SUSPENSE), { n: NUM[n] || n });
}
