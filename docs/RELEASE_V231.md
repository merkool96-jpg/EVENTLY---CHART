# EVENTLY V2.3.1

## Correzioni

- **Eventi → Modifica** mostra mercato operativo, regione, città, locale, format ed edizione strutturata, anche alla creazione di un evento. Il salvataggio di dati e classificazione avviene nella stessa transazione. Luogo, categoria ed edizione testuali restano disponibili. La copertura delle presenze è distinta dalla completezza delle iscrizioni.
- **Classifica eventi** ha conteggi visibili, selezione multipla, anteprima, conferma, storico e annullamento. Il mercato degli eventi storici si assegna manualmente.
- **Community Insights** ha cinque viste. La barra condivisa mantiene mercato e periodo durante il cambio di vista. Il periodo definisce le coorti e la finestra di osservazione definisce il ritorno. L’analisi storica V2.2 è accessibile da Panoramica Community in una vista separata a mercato Totale.
- **Geografia & Cross-Area** distingue mercato mancante, dati di presenza incompleti, filtri che escludono risultati e assenza di presenze in più mercati. L’avviso apre direttamente la classificazione.
- **Strategic Insights** raggruppa opportunità, criticità e qualità dei dati. **Performance eventi** apre Event Comparison Pro come vista principale. Le formule Journey e Loyalty restano quelle V2.3.

[Audit delle cause](AUDIT_V231.md) · [Istruzioni di aggiornamento e verifica](../README.md)

## Verifiche

- 135 test backend e build TypeScript/Vite. Test Chromium per V2.3.1 e regressioni V2.3, V2.2 e V2.1. Dataset sintetici.
- Aggiornamento dallo ZIP V2.3 su una copia sintetica con identità unite, decisioni, note, VIP, tag, premio e classificazioni. Schema 6 conservato. Confronto delle tabelle, backup verificato e riapertura del codice precedente.
- Il pacchetto include gli asset frontend compilati. La prova scarica l’HTML e il JavaScript dall’app aggiornata e verifica che servano l’editor e la navigazione V2.3.1.
- Le prove riguardano Linux e Chromium. Finder, Gatekeeper e il database reale sul Mac restano fuori dal collaudo.

## Screenshot

Prima e dopo con lo stesso scenario sintetico, in Chromium a 1440 × 1000. Le immagini reali del Mac citate nella specifica non erano accessibili nell’allegato.

| Vista | V2.3 | V2.3.1 |
|---|---|---|
| Modifica evento | [Prima](screenshots/v231/prima-editor.png) | [Dopo](screenshots/v231/dopo-editor.png) |
| Community Insights, Cross-Area | [Prima](screenshots/v231/prima-community.png) | [Dopo](screenshots/v231/dopo-community.png) |
| Event Comparison Pro | | [Dopo](screenshots/v231/dopo-confronto.png) |
