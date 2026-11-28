# Modello V2.3

Schema 6 additivo con catalogo tipizzato (mercato, regione, città, locale, format, edizione), identificativi stabili, assegnazioni evento, audit e preferenze insight. I campi legacy degli eventi restano disponibili. Stato svolgimento, orario e completezza sono metadati di analisi. Le assegnazioni fanno riferimento agli eventi e alle voci di catalogo. L'audit conserva prima e dopo, e il ripristino verifica che le righe non siano state modificate nel frattempo.

Le metriche leggono una fotografia transazionale di eventi e persone consolidate. I risultati sono derivati e si ricostruiscono dopo ogni scrittura. L'aggiornamento produce una coppia codice/database ripristinabile e verifica integrità e riferimenti.
