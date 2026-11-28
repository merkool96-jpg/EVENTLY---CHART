import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Users,
  CalendarDays,
  Trophy,
  GitMerge,
  LayoutDashboard,
  Upload,
  Plus,
  ArrowUpRight,
  ChevronRight,
  X,
  Search,
  Euro,
  Sparkles,
  Check,
  Pencil,
  Trash2,
} from "lucide-react";
import "./style.css";
import {Classification,GeoOverview,IndividualJourney,Intelligence,MarketSelect} from "./Intelligence";
import {Analytics232,analyticsViews,useAnalyticsPreference} from "./Analytics232";
import {EventClassificationFields,readClassification} from "./EventClassificationFields";
import { EventsPage } from "./EventsPage";
import {CommunitySegments,VIPConsole,CRMProfile,EventComparison} from "./CommunityUI";
import { ParticipantsChart } from "./ParticipantsChart";
import { ImportWizard } from "./ImportWizard";
import { MergeDialog, EditPersonDialog, ExportDialog } from "./PersonDialogs";
import {PeoplePage,EventWorkspace,ReviewPage,QualityPage,AnalyticsPage,SettingsPage,ImportHistory,useData,states as statusLabels} from './V2Panels';
import {
  defaultPeopleSort,
  nextPeopleSort,
  sortPeople,
  sortLabels,
  type PeopleSort,
  type PeopleSortKey,
} from "./peopleSorting";

type Person = {
  id: number;
  name: string;
  first_name: string;
  last_name: string;
  aliases: string[];
  email: string;
  phone: string;
  visits: number;
  registrations: number;
  unknown: number;
  value: number;
  actual_spend: number;
  undefined_values: number;
  last_seen: string | null;
  members: Person[];
  incomplete: boolean;
};
type Event = {
  market_id?: number | null;
  id: number;
  name: string;
  date: string;
  location: string;
  category:string;
  edition:string;
  archived:number;
  cost: number;
  cost_defined?:boolean;
  participant_value_cents: number | null;
  participants: number;
  registrations: number;
  unknown: number;
  actual_spend: number;
  attributed_value: number | null;
  amount?: number;
  status?: string;
  records?: { id: number; person_id: number; status: string }[];
};
type History = {
  id: number;
  action: string;
  a: number;
  b: number;
  link_id: number | null;
  active: number | null;
  reason: string;
  created_at: string;
};
type ImportEntry = {
  id: number;
  filename: string;
  sheet: string;
  status: string;
  created_at: string;
};
type Match = { a: Person; b: Person; evidence: string; reason: string };
type Stats = {
  people: number;
  events: number;
  attributed_value: number;
  undefined_events: number;
  actual_spend: number;
  category:string;
  edition:string;
  archived:number;
  cost: number;
  attendance: number;
  registrations: number;
  unknown: number;
  returning: number;
  timeline: Event[];
};
const euro = (n: number|null) =>
  n===null?'Non definito':new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(n / 100);
const day = (d: string) =>
  new Date(d + "T12:00:00").toLocaleDateString("it-IT", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const initials = (s: string) =>
  s
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
async function api(path: string, options: RequestInit = {}) {
  const r = await fetch("/api" + path, options);
  const d = await r.json();
  if (!r.ok)
    throw new Error(
      typeof d.detail === "string" ? d.detail : "Controlla i campi inseriti",
    );
  return d;
}
const json = (body: unknown, method = "POST") => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
function App() {
  const [creatingForImport,setCreatingForImport]=useState(false);
  const [workspace,setWorkspace]=useState<number|null>(null);
  const [showArchived,setShowArchived]=useState(false);
  const [panelVersion,setPanelVersion]=useState(0);
  const [mergeTarget, setMergeTarget] = useState<{
    a: number;
    b: number;
  } | null>(null);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [page, setPage] = useState("Dashboard"),
    [people, setPeople] = useState<Person[]>([]),
    [events, setEvents] = useState<Event[]>([]),
    [matches, setMatches] = useState<Match[]>([]),
    [stats, setStats] = useState<Stats | null>(null),
    [query, setQuery] = useState(""),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [modal, setModal] = useState<"event" | "import" | null>(null),
    [edit, setEdit] = useState<Event | null>(null),
    [profile, setProfile] = useState<(Person & { events: Event[] }) | null>(
      null,
    ),
    [target, setTarget] = useState(""),
    [history, setHistory] = useState<History[]>([]),
    [imports, setImports] = useState<ImportEntry[]>([]);
  const [peoplePreset,setPeoplePreset]=useState<any>(null);
  const [market,setMarket]=useAnalyticsPreference('market','');
  const [analyticsTab,setAnalyticsTab]=useAnalyticsPreference('view','acquisition');
  const [period,setPeriod]=useAnalyticsPreference('period',{start:'',end:''});
  const [classifying,setClassifying]=useState(false);
  const [performanceView,setPerformanceView]=useState('pro');
  const openClassification=()=>{setClassifying(true);setPage('Eventi')};
  const catalogResult=useData('/v23/catalog');
  const catalog=catalogResult.data||[];
  const analysisPage=['Dashboard','Partecipanti','Top 50','Segmenti Community','Community Analytics','Performance eventi'].includes(page);
  const marketPath=market?'?market_id='+market:'';
  const catalogChanged=()=>{catalogResult.reload();setPanelVersion(v=>v+1);void refresh()};
  const openPeople=(ids:number[],criterion?:string)=>{setPeoplePreset({person_ids:ids,analysisCriterion:criterion});setPanelVersion(v=>v+1);setPage('Partecipanti')};
  const openAnalysisEvent=(id:number)=>{setProfile(null);setWorkspace(id)};
  const intelligence={market,catalog,events,version:panelVersion,openPeople,openEvent:openAnalysisEvent};
  const dataRequest = useRef(0);
  const reviewRequest = useRef(0);
  async function refresh(scope: "all" | "review" = "all") {
    // Ignore older responses after a newer decision, without blocking the KPI.
    const reviewVersion = ++reviewRequest.current;
    const dataVersion =
      scope === "all" ? ++dataRequest.current : dataRequest.current;
    const load = (
      path: string,
      apply: (data: any) => void,
      kind: "data" | "review",
    ) => {
      const current = () =>
        kind === "data"
          ? dataRequest.current === dataVersion
          : reviewRequest.current === reviewVersion;
      return api(path)
        .then((value) => {
          if (current()) apply(value);
        })
        .catch((error) => {
          if (current()) setError("Aggiornamento incompleto: " + String(error));
        });
    };
    const tasks = [

      load("/identity/history", setHistory, "review"),
    ];
    if (scope === "all")
      tasks.push(
        load("/people?limit=3"+(market?"&market_id="+market:""), setPeople, "data"),
        load("/events?include_archived=true", setEvents, "data"),
        load("/dashboard"+marketPath, setStats, "data"),
        load("/imports", setImports, "data"),
      );
    await Promise.all(tasks);
  }
  useEffect(() => {
    void refresh();
  }, [market]);
  async function act(
    fn: () => Promise<unknown>,
    message: string,
    scope: "all" | "review" = "all",
  ) {
    setBusy(true);
    setError("");
    try {
      await fn();
      if (message) setNotice(message);
      await refresh(scope);
      if(scope==='all')setPanelVersion(v=>v+1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  function openEvent(e: Event | null = null) {
    setEdit(e);
    setModal("event");
  }
  async function showProfile(p: Person) {
    try {
      setProfile(await api("/people/" + p.id));
    } catch (e) {
      setError(String(e));
    }
  }
  const [peopleSort, setPeopleSort] = useState<PeopleSort>(defaultPeopleSort);
  const orderedPeople = sortPeople(people, peopleSort);
  const rankedPeople = orderedPeople.filter((p) => p.visits > 0).slice(0, 50);
  const tablePeople = page === "Top 50" ? rankedPeople : orderedPeople;
  const filtered = tablePeople.filter((p) =>
    (p.name + " " + p.email + " " + p.phone + " " + (p.aliases || []).join(" "))
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  function sortButton(key: PeopleSortKey, label: string) {
    const active = peopleSort.key === key;
    const next = nextPeopleSort(peopleSort, key);
    return (
      <button
        className={"column-sort " + (active ? "selected" : "")}
        aria-label={"Ordina per " + label}
        title={
          "Ordina per " +
          label +
          " in ordine " +
          (next.direction === "asc" ? "crescente" : "decrescente")
        }
        onClick={() => setPeopleSort((current) => nextPeopleSort(current, key))}
      >
        {label}
        <span aria-hidden="true">
          {active ? (peopleSort.direction === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    );
  }
  function sortHeader(key: PeopleSortKey, label: string) {
    return (
      <th
        aria-sort={
          peopleSort.key === key
            ? peopleSort.direction === "asc"
              ? "ascending"
              : "descending"
            : "none"
        }
      >
        {sortButton(key, label)}
      </th>
    );
  }
  const openSegment=(filters:any)=>{setPeoplePreset(filters);setPanelVersion(v=>v+1);setPage('Partecipanti')};
  const nav = [
    {icon:LayoutDashboard,label:'Dashboard'},{icon:CalendarDays,label:'Eventi'},{icon:Upload,label:'Importazioni'},
    {icon:Users,label:'Partecipanti'},{icon:Trophy,label:'Top 50'},{icon:Users,label:'Segmenti Community'},{icon:Trophy,label:'VIP & Rewards'},
    {icon:GitMerge,label:'Identità'},{icon:Check,label:'Qualità Dati'},{icon:Sparkles,label:'Community Analytics'},{icon:CalendarDays,label:'Performance eventi'},{icon:Users,label:'Impostazioni'},
  ];
  return (
    <div className="shell">
      <aside>
        <a className="brand" href="#" onClick={() => setPage("Dashboard")}>
          <span className="brand-icon">e</span>
          <span>
            evently<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="workspace">
          <span className="avatar">S</span>
          <div>
            Il mio workspace<small>Locale · Gratuito</small>
          </div>
          <ChevronRight size={14} />
        </div>

        <nav>
          {nav.map(({ icon: I, label }) => (
            <React.Fragment key={label}>{({Dashboard:'Operatività',Partecipanti:'Community','Community Analytics':'Analisi',Impostazioni:'Impostazioni'} as any)[label]&&<p className="nav-label">{({Dashboard:'Operatività',Partecipanti:'Community','Community Analytics':'Analisi',Impostazioni:'Impostazioni'} as any)[label]}</p>}
            <button
              aria-label={label==='Community Analytics'?'Community Insights':label}
              key={label}
              className={page === label ? "active" : ""}
              onClick={() => {
                setPeoplePreset(null);
                if(label==='Eventi')setClassifying(false);
                setPage(label);
                setQuery("");
              }}
            >
              <I size={19} />
              <span>{label==="Dashboard"?"Overview":label==="Identità"?"Centro Verifica":label==='Community Analytics'?'Community Insights':label}</span>
              {label === "Identità" && matches.length > 0 && (
                <b>{matches.length}</b>
              )}
            </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="local-card">
          <i className="dot" /> Tutto nel tuo spazio
          <p>I tuoi dati restano nel database locale. Nessun abbonamento.</p>
          <small>SQLite · archiviazione persistente</small>
        </div>
        <div className="sidebar-bottom">
          <span className="avatar">EV</span>
          <div>
            EVENTLY Studio<small>Le persone, al centro.</small>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <span>
            Workspace <ChevronRight size={13} /> <strong>{page==='Community Analytics'?'Community Insights':page}</strong>
          </span>
          <div>
            <i className="dot" /> Ambiente locale{" "}
            <span className="avatar small">EV</span>
          </div>
        </header>
        <div className="content">
          <div className="page-title">
            <div>
              <p className="eyebrow">IL TUO NETWORK, UNA STORIA ALLA VOLTA</p>
              <h1>{page === "Dashboard" ? "Ogni incontro conta." : page==='Community Analytics'?'Community Insights':page}</h1>
              <p>
                {
                  (
                    {
                      Dashboard:
                        "Una visione chiara dei tuoi eventi e delle persone che li rendono speciali.",
                      Eventi: "Organizza gli incontri. Misura il loro impatto.",
                      Partecipanti:
                        "Conosci le persone, oltre una semplice lista.",
                      "Top 50":
                        "La continuità conta: chi torna ai tuoi eventi, incontro dopo incontro.",
                      Identità:
                        "Un network pulito inizia da identità riconosciute.",
                    } as Record<string, string>
                  )[page]
                }
              </p>
            </div>
            <button
              className="primary"
              onClick={() => {
                setTarget(String(events[0]?.id || ""));
                setModal("import");
              }}
            >
              <Upload size={16} /> Importa partecipanti
            </button>
          </div>
          {error && (
            <div role="alert" className="alert error">
              {error}
              <button aria-label="Chiudi errore" onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div role="status" className="alert success">
              <Check size={17} />
              {notice}
              <button
                aria-label="Chiudi notifica"
                onClick={() => setNotice("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {analysisPage&&page!=='Community Analytics'&&<div className="toolbar"><MarketSelect catalog={catalog} market={market} change={setMarket}/>{page==='Partecipanti'&&peoplePreset?.person_ids&&<small>{peoplePreset.analysisCriterion||"Gruppo selezionato"} · Metriche profilo sull’intero storico.</small>}{catalogResult.error&&<span role="alert">{catalogResult.error}</span>}</div>}
          {page==='Dashboard'&&<GeoOverview market={market} version={panelVersion} openPeople={openPeople} openInsights={()=>{setAnalyticsTab('insights');setPage('Community Analytics')}}/>}
          {stats && page === "Dashboard" && (
            <>
              {stats.unknown > 0 && (
                <div className="info-banner">
                  <Check size={22} />
                  <div>
                    <strong>Presenze storiche da verificare</strong>
                    <p>
                      {stats.unknown} partecipazioni V1 non avevano uno stato
                      attendibile. Confermale dai profili: fino ad allora
                      restano escluse da classifica e valore attribuito.
                    </p>
                  </div>
                </div>
              )}
              <div className="metrics">
                {[
                  {
                    label: "Partecipanti unici",
                    value: stats.people,
                    icon: Users,
                    detail: "Profili unificati, non righe importate",
                  },
                  {
                    label: "Eventi inclusi nelle analisi",
                    value: stats.events,
                    icon: CalendarDays,
                    detail: "Comprende lo storico archiviato incluso",
                  },
                  {
                    label: "Valore attribuito",
                    value: euro(stats.attributed_value),
                    icon: Euro,
                    detail: `${stats.undefined_events} eventi con valore non definito`,
                  },
                  {
                    label: "Presenze confermate",
                    value: stats.attendance,
                    icon: Sparkles,
                    detail: `${stats.registrations} registrazioni · ${stats.unknown} da verificare`,
                  },
                ].map(({ label, value, icon: I, detail }) => (
                  <section className="metric" key={label} title={label==='Partecipanti unici'?'Gruppi di identità dopo le unioni, incluse persone senza presenza.':label==='Valore attribuito'?'Somma del valore convenzionale degli eventi per le presenze confermate. Non sono incassi; valori mancanti indicano un subtotale.':label==='Presenze confermate'?'Una presenza per persona unificata per evento incluso. Iscrizioni, assenze e stati in conflitto non aumentano questo totale.':'Eventi con inclusione nelle analisi attiva, anche archiviati; non include quelli esplicitamente esclusi.'}>
                    <div>
                      {label}
                      <I size={17} />
                    </div>
                    <h2>{value}</h2>
                    <small>{detail}</small>
                  </section>
                ))}
              </div>
              <div className="dashboard-grid">
                <ParticipantsChart events={stats.timeline} actualSpend={stats.actual_spend} onEvent={setWorkspace}/>
                <section className="panel spotlight">
                  <span className="tag">PERSONE CHE FANNO LA DIFFERENZA</span>
                  <Trophy size={31} />
                  <h3>
                    Il tuo network ha
                    <br />
                    persone speciali.
                  </h3>
                  <p>
                    La classifica premia gli eventi distinti con presenza
                    confermata, senza usare gli importi.
                  </p>
                  {people[0]?.visits > 0 && (
                    <button className="spot-person" onClick={()=>showProfile(people[0])} aria-label={'Apri profilo '+people[0].name}>
                      <span className="avatar">{initials(people[0].name)}</span>
                      <div>
                        <strong>{people[0].name}</strong>
                        <small>
                          {people[0].visits} presenze · {euro(people[0].value)}
                          <span>Ultima presenza: {day(people[0].last_seen||'')}</span>
                        </small>
                      </div>
                    </button>
                  )}
                  <button onClick={() => setPage("Top 50")}>
                    Esplora la Top 50 <ArrowUpRight size={17} />
                  </button>
                </section>
              </div>
              <div className="section-heading">
                <div>
                  <h3>Gli ultimi eventi</h3>
                  <p>
                    Esperienze che diventano relazioni. Valori e costi restano
                    distinti.
                  </p>
                </div>
                <button
                  className="text-button"
                  onClick={() => setPage("Eventi")}
                >
                  Tutti gli eventi <ChevronRight size={15} />
                </button>
              </div>
              <div className="event-grid">
                {events.filter(e=>!market||String(e.market_id)===market).slice(0, 3).map((e, i) => (
                  <EventCard
                    key={e.id}
                    event={e}
                    index={i}
                    onEdit={() => setWorkspace(e.id)}
                  />
                ))}
              </div>
              {!events.length && (
                <section className="panel empty">
                  <h3>Benvenuto in EVENTLY</h3>
                  <p>Crea il tuo primo evento o esplora i dati dimostrativi.</p>
                  <button
                    disabled={busy}
                    className="primary"
                    onClick={() =>
                      act(
                        () => api("/demo", { method: "POST" }),
                        "Dati dimostrativi caricati",
                      )
                    }
                  >
                    Esplora la demo
                  </button>
                </section>
              )}
            </>
          )}
          {page==='Eventi'&&<Classification events={events} catalog={catalog} onChange={catalogChanged} expanded={classifying} onExpanded={setClassifying}/>}
          {page==='Eventi'&&<EventsPage events={events} catalog={catalog} onOpen={setWorkspace} onEdit={openEvent} onCreate={()=>openEvent()} onImport={id=>{setTarget(String(id));setModal('import')}} onArchive={e=>{void act(()=>api('/v2/events/'+e.id+'/archive',json({archived:!e.archived})),e.archived?'Evento ripristinato':'Evento archiviato')}}/>}
          {(page==='Partecipanti'||page==='Top 50')&&<PeoplePage key={page+":"+String(peoplePreset?panelVersion:"")} market={peoplePreset?.person_ids?'':market} version={panelVersion} ranked={page==='Top 50'} onOpen={showProfile} preset={peoplePreset}/>}
          {page==='Importazioni'&&<ImportHistory/>}
          {page==='Segmenti Community'&&<CommunitySegments market={market} onSegment={openSegment} version={panelVersion}/>}
          {page==='VIP & Rewards'&&<VIPConsole onSegment={openSegment} onOpen={showProfile} version={panelVersion}/>}
          {page==='Performance eventi'&&<>
            <nav className="analytics-nav" aria-label="Analisi performance eventi">
              <button aria-pressed={performanceView==='pro'||Boolean(market)} onClick={()=>setPerformanceView('pro')}>Event Comparison Pro</button>
              {!market&&<button aria-pressed={performanceView==='legacy'} onClick={()=>setPerformanceView('legacy')}>Confronto storico</button>}
            </nav>
            {(performanceView==='pro'||market)?<Intelligence {...intelligence} comparison/>:<EventComparison version={panelVersion}/>}
          </>}
          {page==='Community Analytics'&&<>
            {!(analyticsTab in analyticsViews)&&<nav className="analytics-nav" aria-label="Approfondimenti"><button onClick={()=>setAnalyticsTab(analyticsTab==='journey'?'behavior':analyticsTab==='loyalty'?'retention':analyticsTab==='legacy'?'acquisition':'markets')}>Torna alle analisi della community</button></nav>}
            {analyticsTab==='legacy'
              ? <AnalyticsPage version={panelVersion} onEvent={setWorkspace} onSegment={openSegment}/>
              : analyticsTab in analyticsViews
                ? <Analytics232 view={analyticsTab as keyof typeof analyticsViews} setView={setAnalyticsTab} market={market} setMarket={setMarket}
                    period={period} setPeriod={setPeriod} catalog={catalog} version={panelVersion} openPeople={openPeople} openEvent={openAnalysisEvent} classify={openClassification}/>
                : <Intelligence {...intelligence} community={{tab:analyticsTab,changeTab:setAnalyticsTab,period,setPeriod,changeMarket:setMarket,openClassification}}/>}
          </>}
          {page==='Qualità Dati'&&<QualityPage onOpen={showProfile} onEvent={setWorkspace} onChange={()=>{void refresh()}}/>}
          {page==='Impostazioni'&&<SettingsPage/>}
          {page==='Identità'&&<><ReviewPage key={panelVersion} onMerge={(a,b)=>setMergeTarget({a,b})} onOpen={showProfile} onChange={(aggregates=false)=>{void refresh(aggregates?'all':'review')}}/><section className="panel history-panel"><h3>Storico decisioni</h3>{history.slice(0,100).map(h=><div className="history-row" key={h.id}><div><strong>{h.action} · #{h.a}{h.b?' / #'+h.b:''}</strong><small>{h.reason} · {h.created_at} UTC</small></div>{h.action==='merge'&&h.active===1&&<button disabled={busy} onClick={()=>act(()=>api('/identity/links/'+h.link_id+'/undo',{method:'POST'}),'Unione annullata').then(()=>setPanelVersion(v=>v+1))}>Annulla unione</button>}</div>)}</section></>}
          <footer>
            EVENTLY <span>Fatto per connettere. Progettato per durare.</span>
            <span>100% locale · Nessun servizio a pagamento</span>
          </footer>
        </div>
      </main>
      {modal && (
        <div className="overlay">
          <section
            className={"dialog wide-dialog " + (modal === "event" ? "event-editor" : "")}
            role="dialog"
            aria-modal="true"
            aria-label={modal === "event" ? "Evento" : "Importazione"}
          >
            <button
              className="close"
              aria-label="Chiudi"
              onClick={() => setModal(null)}
            >
              <X />
            </button>
            {modal === "event" ? (
              <>
                <h2>{edit ? "Modifica evento" : "Un nuovo incontro"}</h2>
                <p>
                  Il valore per partecipante è convenzionale: non è un prezzo né
                  un ricavo.
                </p>
                {error && (
                  <div role="alert" className="alert error">
                    {error}
                  </div>
                )}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const value = String(f.get("participant_value") || "");
                    try{if(!edit){const possible=await api('/v2/events/similar?'+new URLSearchParams({name:String(f.get('name')),day:String(f.get('date'))}));if(possible.length&&!confirm('Esiste un evento simile nella stessa data: '+possible.map((e:any)=>e.name).join(', ')+'. Vuoi creare comunque un evento distinto?'))return;}}catch(e){setError('Non è stato possibile verificare eventi già presenti. Riprova.');return;}
                    let createdId:number|undefined;
                    const ok = await act(
                      async () =>
                        {const result=await api(
                          "/events" + (edit ? "/" + edit.id : ""),
                          json(
                            {
                              name: f.get("name"),
                              classification: readClassification(f,edit),
                              date: f.get("date"),
                              location: f.get("location"),
                          category:f.get("category"),edition:f.get("edition"),registration_complete:f.get("registration_complete")==="on",
                              cost: Math.round(Number(f.get("cost")) * 100),cost_defined:String(f.get("cost")||'')!=='',
                              participant_value_cents:
                                value === ""
                                  ? null
                                  : Math.round(Number(value) * 100),
                            },
                            edit ? "PUT" : "POST",
                          ),
                        );createdId=result.id;return result;},
                      "Evento salvato.",
                    );
                    if(ok){if(creatingForImport){setCreatingForImport(false);if(createdId)setTarget(String(createdId));setModal("import")}else setModal(null)}
                  }}
                >
                  <label>
                    Nome evento
                    <input
                      name="name"
                      required
                      maxLength={200}
                      defaultValue={edit?.name}
                    />
                  </label>
                  <label>
                    Data
                    <input
                      type="date"
                      name="date"
                      required
                      defaultValue={edit?.date}
                    />
                  </label>
                  <label>
                    Luogo (testo)
                    <input name="location" defaultValue={edit?.location} />
                  </label>
                  <label>Categoria (testo)<input name="category" defaultValue={edit?.category}/></label><label>Edizione / riferimento (testo)<input name="edition" defaultValue={edit?.edition}/></label><EventClassificationFields key={edit?.id??"new"} event={edit} catalog={catalog} onCatalogChanged={catalogResult.reload}/>
                  <label className="checkbox-label"><input type="checkbox" name="registration_complete" defaultChecked={Boolean((edit as any)?.registration_complete)}/> Elenco iscritti completo</label><small>Riguarda le registrazioni, comprese le persone che non hanno partecipato.</small><p className="hint">Eventi simili nella stessa data: {events.filter(e=>e.date===edit?.date&&e.id!==edit?.id).map(e=>e.name).join(', ')||'controlla nome e data prima di creare una nuova edizione'}</p>
                  <label>
                    Valore per presenza confermata (€)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      name="participant_value"
                      placeholder="Non definito"
                      defaultValue={
                        edit?.participant_value_cents == null
                          ? ""
                          : edit.participant_value_cents / 100
                      }
                    />
                    <small>
                      Vuoto = non definito · 0 = gratuito · positivo = valore
                      attribuito
                    </small>
                  </label>
                  <label>
                    Costo organizzativo (€)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      name="cost"
                      placeholder="Non definito"
                      defaultValue={edit?.cost_defined||edit?.cost?edit.cost/100:""}
                    />
                  </label>
                  <button disabled={busy} className="primary">
                    {busy ? "Salvataggio…" : "Salva evento"}
                  </button>
                </form>
              </>
            ) : (
              <ImportWizard
                onNavigate={destination=>{setModal(null);setPage(destination as typeof page);void refresh()}}
                events={events}
                initialEvent={target}
                onCreate={() => {setCreatingForImport(true);openEvent()}}
                onDone={(message) => {
                  setNotice(message);
                  setModal(null);
                  setPanelVersion(v=>v+1);
                  void refresh();
                }}
              />
            )}
          </section>
        </div>
      )}
      {mergeTarget && (
        <MergeDialog
          a={mergeTarget.a}
          b={mergeTarget.b}
          onClose={() => setMergeTarget(null)}
          onDone={(message) => {
            setMergeTarget(null);
            setPanelVersion(v=>v+1);
            setNotice(message);
            void refresh();
          }}
        />
      )}
      {editingPerson && (
        <EditPersonDialog
          person={editingPerson}
          onClose={() => setEditingPerson(null)}
          onDone={() => {
            const p = editingPerson;
            setEditingPerson(null);
            setNotice("Anagrafica aggiornata");
              setPanelVersion(v=>v+1);
            void refresh();
            void showProfile(p);
          }}
        />
      )}
      {exportOpen && (
        <ExportDialog
          query={query}
          onClose={() => setExportOpen(false)}
          onDone={(message) => {
            setExportOpen(false);
            setNotice(message);
          }}
        />
      )}
      {workspace!==null&&<EventWorkspace version={panelVersion} id={workspace} catalog={catalog} onClose={()=>setWorkspace(null)} onOpen={p=>{setWorkspace(null);void showProfile(p)}} onChange={()=>{void refresh();setPanelVersion(v=>v+1)}}/>}
      {profile && (
        <div className="overlay">
          <section
            className="dialog wide-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Profilo partecipante"
          >
            <button
              className="close"
              aria-label="Chiudi"
              onClick={() => setProfile(null)}
            >
              <X />
            </button>
            <span className="avatar large">{initials(profile.name)}</span>
            <h2>{profile.name}</h2>
            <button
              className="text-button"
              onClick={() => {
                setEditingPerson(profile);
                setProfile(null);
              }}
            >
              <Pencil size={15} /> Modifica anagrafica
            </button>
            <p className="hint">Alias: {(profile.aliases || []).join(" · ")}</p>
            <p>
              {profile.email} {profile.phone && "· " + profile.phone}
            </p>
            {error && (
              <div role="alert" className="alert error">
                {error}
              </div>
            )}
            <div className="profile-stats">
              <div>
                <small>Eventi con presenza confermata</small>
                <h2>{profile.visits}</h2>
              </div>
              <div>
                <small>Valore attribuito</small>
                <h2>{euro(profile.value)}</h2>
                <small>
                  {profile.undefined_values} eventi con valore non definito
                </small>
              </div>
            </div>
            <p>
              Spesa riportata: {euro(profile.actual_spend)} · Registrazioni:{" "}
              {profile.registrations} · Da verificare: {profile.unknown}
            </p>
            <h3>Identità originali del gruppo</h3>
            {profile.members.map((member) => (
              <div className="history-row" key={member.id}>
                <div>
                  <strong>
                    #{member.id} · {member.name}
                  </strong>
                  <small>
                    {member.email || "Email assente"} ·{" "}
                    {member.phone || "Telefono assente"}
                  </small>
                </div>
                {profile.members.length > 1 && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      if (
                        confirm(
                          "Separare questa identità dal gruppo? Le sue righe originali resteranno collegate e il blocco sarà permanente.",
                        )
                      ) {
                        const ok = await act(
                          () =>
                            api("/identity/" + member.id + "/split", {
                              method: "POST",
                            }),
                          "Identità separata. Classifica aggiornata.",
                        );
                        if (ok) setProfile(null);
                      }
                    }}
                  >
                    Separa identità
                  </button>
                )}
              </div>
            ))}
<IndividualJourney id={profile.id} catalog={catalog} version={panelVersion} openEvent={openAnalysisEvent}/>
<CRMProfile id={profile.id} onChanged={()=>{setPanelVersion(v=>v+1);void refresh()}}/>
            <h3 className="profile-subtitle">La storia degli incontri</h3>
            {profile.events.map((e) => (
              <div className="profile-event" key={e.id}>
                <div>
                  <strong>{e.name}</strong>
                  <small>
                    {day(e.date)} · {e.location}
                  </small>
                  <span className={"status-pill " + e.status}>
                    {statusLabels[e.status||'unknown']}
                  </span>
                  <small>
                    Valore attribuito:{" "}
                    {e.attributed_value === null
                      ? "non definito"
                      : euro(e.attributed_value || 0)}{" "}
                    · Spesa riportata: {euro(e.amount || 0)}
                  </small>
                  {e.records?.length?<label className="status-control">Stato consolidato della partecipazione<select aria-label={'Stato partecipazione '+e.id} disabled={busy} value={e.status} onChange={async ev=>{const ok=await act(()=>api('/attendance/'+e.records![0].id,json({status:ev.target.value},'PATCH')),'Stato aggiornato');if(ok)await showProfile(profile)}}>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>:null}<details><summary>Registrazioni originali e fonti</summary>{e.records?.map(record=><p key={record.id}>Identità #{record.person_id} · {statusLabels[record.status]}</p>)}</details>

                </div>
              </div>
            ))}
            {!profile.events.length && <p>Nessuna partecipazione.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Users size={26} />
      <p>{text}</p>
    </div>
  );
}
function EventCard({
  event: e,
  index,
  onEdit,
}: {
  event: Event;
  index: number;
  onEdit: () => void;
}) {
  return (
    <article className="event-card">
      <button className={"event-cover cover-" + (index % 3)} onClick={onEdit}>
        <span className="cover-orbit" />
        <span className="cover-caption">EVENTLY EXPERIENCES</span>
        <span className="cover-title">{e.name}</span>
        <ArrowUpRight size={23} />
      </button>
      <div className="event-body">
        <span className="event-date">{day(e.date)}</span>

        <p>{e.location || "Luogo da definire"}</p>
        <div>
          <span>
            <Users size={14} /> {e.participants} presenze
          </span>
          <strong>
            {e.attributed_value === null
              ? "Non definito"
              : euro(e.attributed_value)}
          </strong>
        </div>
        <small>
          {e.registrations} registrazioni · {e.unknown} da verificare
        </small>
        <small>
          Valore per presenza:{" "}
          {e.participant_value_cents === null
            ? "non definito"
            : euro(e.participant_value_cents)}{" "}
          · Costo: {euro(e.cost_defined?e.cost:null)}
        </small>
      </div>
    </article>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
