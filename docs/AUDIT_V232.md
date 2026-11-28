# Audit V2.3.2

Base `74390dc`, tag V2.3.1 e schema 6. Il pacchetto include release-ui.zip legato all’impronta dei sorgenti. Il prototipo HTML non è disponibile nel workspace. La specifica funzionale guida le quattro viste integrate.

La V2.3.1 usa presenze confermate consolidate per identità. Il ritorno esistente è per evento, con denominatore ponderato per partecipazioni agli eventi iniziali. Può contare la stessa persona in più coorti. Un conteggio come 593/594 osservato in una riga provvisoria non dimostra un errore senza il database e la finestra corrispondenti. La vecchia acquisizione attribuisce come nuovo ciascun evento della stessa prima occasione. La nuova acquisizione isola questi casi. Valore attribuito e ingresso sono separati nello schema 7. Il valore storico rimane invariato.

## Sei indicatori

1. Acquisizione. Presenze al primo momento confermato globale o locale. Se diversi eventi condividono la prima occasione, ogni presenza coinvolta entra nel segmento ambiguo. In modalità locale, mercati mancanti entrano nel segmento non attribuibile.
2. Pubblico già conosciuto. Presenze con un precedente nel perimetro divise per tutte le presenze confermate degli eventi selezionati. Le fasce ambigue restano visibili.
3. Seconda partecipazione. Identità uniche con prima occasione nella coorte, tornate almeno una volta entro 3 o 5 occasioni successive. Denominatore limitato alle finestre complete e con presenze attestate. L’osservazione può superare il filtro. Date senza ordine verificabile costituiscono una sola occasione.
4. Fedeltà consolidata. Identità con almeno 3 o 5 presenze nei 365 giorni fino alla fine del periodo o alla data di riferimento.
5. Format. Gruppi esaustivi e disgiunti di persone con presenze nel filtro. Le presenze in altri format non nascondono i gruppi Aperitivo e Club quando sono stati osservati entrambi. Transizioni con primo evento sorgente storico e opportunità di destinazione successiva. Numeratore limitato a chi ha avuto almeno un’occasione con presenze verificabili.
6. Mercati. Unione di ID canonici, gruppi per combinazione di mercati e presenze da classificare. Il totale e i tassi locali sono calcolati direttamente.

Test sintetico di riferimento: una persona presente a un aperitivo gratuito, poi a un club a pagamento e in altre due occasioni deve produrre un solo ritorno verificabile entro tre occasioni. L’aggiunta di un altro evento senza orario nel giorno iniziale produce acquisizione ambigua, senza ritorno in quella stessa giornata.
