# Folio

Lettore offline di schemi draw.io in italiano per iPhone e iPad. Consigliato iOS o iPadOS 17 o successivo. La libreria conserva una copia locale per ogni importazione, senza modificare il file originale. Non richiede un account.

## Pubblicazione e installazione

1. Esegui `python package.py`. Il comando genera `Folio.zip` e calcola la versione della cache dal contenuto dei file.
2. Pubblica il **contenuto estratto** su un hosting statico HTTPS, anche in una sottocartella. Mantieni insieme index.html, sw.js e gli altri file. Il server deve servire i moduli JS come JavaScript e non deve bloccare i file .drawio. Lo ZIP contiene solo l'app e gli esempi. Non includere gli schemi privati nella cartella pubblica.
3. In Safari apri l'indirizzo della cartella con la barra finale. Tocca **Condividi → Aggiungi alla schermata Home**. Se appare l'opzione **Apri come app web**, attivala.
4. Avvia Folio dall'icona con una connessione attiva. Attendi **Pronto offline**, poi usa **Importa schema**. Prova a riaprire l'app in modalità aereo.
5. Ripeti su ciascun dispositivo. La libreria non viene sincronizzata fra i dispositivi né necessariamente condivisa con Safari. Mantieni lo stesso indirizzo per gli aggiornamenti. Conserva gli originali perché iOS può liberare lo spazio di archiviazione.

## Utilizzo e limiti

Nel lettore, tocca la luna per attivare lo sfondo nero o il sole per tornare allo sfondo originale. Folio ricorda la scelta sul dispositivo anche offline.

Trascina per spostarti e pizzica per variare lo zoom. Un doppio tocco ingrandisce. Tocca la percentuale per tornare al 100% o il pulsante a destra per adattare lo schema. Puoi nascondere le barre e scegliere la pagina nei file multipagina.

Sono supportati file XML draw.io con mxGraphModel o mxfile, anche con pagine compresse. Le miniature importate sono rappresentazioni schematiche della prima pagina. Immagini remote, font esterni e risorse aggiuntive non sono necessari né scaricati. Usa immagini incorporate. Alcune forme personalizzate, formule e stili avanzati possono differire da diagrams.net. Non sono supportati PDF o diagrammi incorporati in PNG.

Un worker apre una pagina alla volta, separa le immagini base64 e genera versioni ridotte quando OffscreenCanvas è disponibile. Il lettore gestisce due richieste di immagini alla volta, privilegia il centro dello schermo e libera gli URL fuori campo. La prima lettura del file e la decompressione di una pagina richiedono comunque memoria proporzionale alla loro dimensione. Per documenti particolarmente pesanti conviene suddividere le foto in più pagine compresse o file.

## Sviluppo e test

- Dalla radice del progetto esegui `python -m http.server 3000 --bind 0.0.0.0`. L'app non richiede un processo di compilazione. Per lo sviluppo locale usa localhost. Il service worker richiede HTTPS sugli altri dispositivi.
- Durante lo sviluppo svuota la cache del service worker o aggiorna la versione in sw.js e il corrispondente riferimento in package.py. Per distribuire le modifiche rigenera il pacchetto.
- Il test `python tests/smoke.py` usa Python 3, Playwright, Pillow e Chromium (percorso configurabile con CHROMIUM). Con WebKit di Playwright installato esegui `WEBKIT=1 python tests/smoke.py`. Il test crea un server temporaneo, importa uno schema a due pagine con 400 immagini, spegne il server e verifica la lettura, lo zoom, lo spostamento, la gestione della libreria e un file non valido.

## Componenti inclusi

- [draw.io viewer-static.min.js](https://github.com/jgraph/drawio/blob/2b09b3e228467cb4b74c2318ad364d5542ec76fb/src/main/webapp/js/viewer-static.min.js) di JGraph, distribuito senza modifiche come vendor/viewer.js. Licenza Apache 2.0 in vendor/LICENSE.
- [Manrope](https://github.com/google/fonts/tree/main/ofl/manrope), licenza SIL Open Font License in vendor/Manrope-LICENSE.
