# EVENTLY V2.3

Base della Pull Request `fix/evently-v2.2.1` al commit `5bc605d`. L'aggiornamento introduce lo schema 6 e mantiene le fonti, le partecipazioni consolidate e l'audit delle identità e del CRM.

## Funzionalità

- Catalogo geografico e operativo, classificazione singola o massiva con anteprima, audit e annullamento. Gli eventi storici partono da «Da classificare». Crea Milano, Sicilia o altri mercati dal catalogo prima di assegnarli.
- Filtro di mercato, distinzione tra nuovo globale e locale e pubblico Cross-Area basato sull'identità canonica.
- Customer Journey individuale e collettivo, transizioni con elenchi consultabili e traguardi ricalcolati dopo nuove importazioni, correzioni o modifiche di identità.
- Ritorni globali e locali a giorni oppure entro 3 o 5 occasioni. Le finestre immature o con copertura insufficiente sono indicate insieme ai conteggi osservati.
- Confronti per dimensioni strutturate, con sovrapposizione del pubblico, quantità, rapporti e fonti. Insight descrittivi con soglie e preferenze. Le azioni sulle persone passano dal CRM.
- Report geografico aggregato XLSX e liste strategiche CSV/XLSX. I report evento V2.2 PDF e XLSX restano accessibili.
- [Perimetro Financial Intelligence V2.4](FUTURE_FINANCIAL_V24_SCOPE.md).

## Verifiche sintetiche

La suite backend copre la migrazione, il rollback, le funzionalità esistenti e i nuovi casi geografici. I test V2.3 verificano 100/80 persone con 20 comuni, novità locale, classificazioni obsolete, ordinamento con orari incerti, ritorni locali e globali, importazioni retroattive, unioni e separazioni, sovrapposizione, accesso al CRM e preferenze degli insight. Chromium verifica classificazione da tastiera, coorti, apertura profili, confronto, report e layout mobile. La prova di aggiornamento confronta tutte le righe delle 29 tabelle precedenti, verifica integrità e riferimenti e riapre la coppia precedente di codice e database.

## Benchmark

Tre richieste per percorso con SQLite locale e FastAPI TestClient. La mediana include serializzazione e generazione dei file. La misura esclude il tempo di rendering del browser e la rete. I dataset sintetici contengono 24 eventi, due mercati e 6 presenze per profilo.

| Percorso | 2.000 profili | 10.000 profili |
|---|---:|---:|
| Overview globale | 144 ms | 752 ms |
| Overview Milano | 132 ms | 874 ms |
| Overview Sicilia | 138 ms | 899 ms |
| Journey individuale | 121 ms | 793 ms |
| Journey collettivo | 151 ms | 902 ms |
| Loyalty globale, 3 occasioni | 119 ms | 801 ms |
| Loyalty locale, 5 occasioni | 131 ms | 760 ms |
| Confronto mercati | 147 ms | 857 ms |
| Strategic Insights | 134 ms | 862 ms |
| Elenco coinvolti, prima pagina | 137 ms | 889 ms |
| Report geografico XLSX | 143 ms | 854 ms |
| Lista strategica CSV | 144 ms | 923 ms |
| Lista strategica XLSX | 293 ms | 1.984 ms |

[Misurazioni grezze](V23_BENCHMARK.json)

## Interpretazione e aggiornamento Mac

La prima presenza è quella conosciuta nel database. Lo storico senza stato di svolgimento esplicito contribuisce al calendario conosciuto. Per dichiarare un tasso definitivo occorre attestare la copertura dati nella scheda evento. Gruppi della stessa giornata con orari incerti non producono transizioni temporali direzionali. Il valore attribuito resta una misura convenzionale. Il benchmark misura richieste locali sulla macchina di collaudo.

Usa il pacchetto unico con `AGGIORNA_EVENTLY.command`. [Istruzioni e ripristino](../README.md). Finder e Gatekeeper richiedono una verifica sul Mac. Nessun database reale è stato usato per i test.
