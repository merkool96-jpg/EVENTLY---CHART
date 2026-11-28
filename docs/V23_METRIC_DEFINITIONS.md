# Metriche V2.3

Unità di presenza: coppia evento e ID canonico con stato confermato. Persone uniche: cardinalità degli ID canonici. Esclusi eventi cancellati, pianificati, futuri o esclusi dalle analisi. Gli archiviati svolti contano. Gli eventi storici senza stato esplicito restano nel calendario noto ma la copertura presenze è sconosciuta.

Ordine temporale: ogni data con almeno un orario assente o ambiguo fra gli eventi del calendario pertinente costituisce un solo blocco. Se tutti gli orari sono disponibili si distinguono gli orari uguali o diversi. La coorte iniziale viene filtrata indipendentemente dall'osservazione successiva. Prime presenze globali e locali sono calcolate su tutto lo storico noto. In caso di parità più eventi possono appartenere alla prima occasione.

Ritorno entro N occasioni: almeno una presenza dopo l'occasione iniziale e fino alla N-esima inclusa. Giorni: stesso criterio con scadenza a N giorni. Locale: calendario del mercato iniziale. La percentuale usa solo coorti con tempo trascorso e dati completi, inclusa la base. Nel riepilogo l'unità è una partecipazione confermata a un evento iniziale. Nessun tasso con denominatore zero.

Journey: traguardi per numero di presenze, transizioni solo con ordine osservabile. I tempi in giorni usano le date, le medie e mediane usano solo sequenze osservate. Valore attribuito positivo è una convenzione. Confronto pubblico: intersezione/|A|, intersezione/|B| e intersezione/|A∪B|. Insight format: stesso mercato e finestra, minimo di eventi e partecipazioni, scostamento configurabile; recupero richiede occasioni con presenze complete.
