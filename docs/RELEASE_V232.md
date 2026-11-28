# EVENTLY V2.3.2

La base è V2.3.1, commit `74390dc`. [Audit e definizioni dei sei indicatori](AUDIT_V232.md).

- **Acquisizione & Crescita** distingue a livello di evento presenze nuove, conosciute, ambigue e senza mercato. Le barre aprono gli ID del gruppo nel CRM.
- **Fidelizzazione** misura l'ingresso e il ritorno una sola volta per identità e finestra. Il grafico mensile interrompe le linee sui periodi privi di misura. La fedeltà consolidata ha una finestra separata di 365 giorni. I ritorni per evento, incluse le finestre a giorni, restano negli approfondimenti.
- **Comportamenti & Format** confronta gruppi osservati e mostra i passaggi in entrambe le direzioni. L'ingresso nominale ora è strutturato nell'editor. Il valore convenzionale resta distinto.
- **Mercati & Community** confronta lo stesso periodo per tutti i mercati, deduplica i profili globali e apre le combinazioni di pubblico. Customer Journey, Strategic Insights e Cross-Area restano accessibili nelle viste pertinenti.

## Collaudo

139 test backend con dati sintetici, build Vite e scenari Chromium desktop e mobile. Le regressioni browser V2.2, V2.3 e V2.3.1 passano. L'aggiornamento da V2.3.1 alla versione SQLite 7 è testato su copia con CRM, identità, presenze e classificazioni, con verifica di backup e rollback. La dashboard compilata è inclusa nell'archivio.

Gli screenshot sono di EVENTLY in esecuzione su Chromium con dati sintetici. Il prototipo HTML approvato non era allegato al materiale disponibile. L'esecuzione nativa su Mac e Gatekeeper non sono stati verificati.

- [Acquisizione](screenshots/v232/acquisizione.png)
- [Fidelizzazione](screenshots/v232/fidelizzazione.png)
- [Comportamenti e format](screenshots/v232/format.png)
- [Mercati e community](screenshots/v232/mercati.png)

## Benchmark

Mediane di tre richieste FastAPI TestClient su SQLite sintetico locale con 24 eventi, dati parziali e pubblico condiviso. I valori includono serializzazione ed export, escludono rete e rendering del browser.

| Percorso | 2.000 | 10.000 |
|---|---:|---:|
| Acquisizione | 152 ms | 882 ms |
| Fidelizzazione | 162 ms | 915 ms |
| Comportamenti | 143 ms | 871 ms |
| Mercati | 159 ms | 955 ms |
| Cambio filtro | 134 ms | 895 ms |
| Apertura lista CRM | 139 ms | 827 ms |
| CSV di riepilogo | 136 ms | 867 ms |
| CSV strategico | 159 ms | 950 ms |
| XLSX strategico | 300 ms | 1.990 ms |

[Dati grezzi](V232_BENCHMARK.json) · [Installazione e controlli](../README.md)
