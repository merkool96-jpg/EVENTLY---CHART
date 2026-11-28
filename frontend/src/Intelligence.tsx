import {useState} from 'react';
import {api,dateIt,euro,useData} from './V2Panels';

export type CatalogEntry = {id:number; kind:string; name:string};
type EventRef = {id:number; name:string; date:string; [key:string]:any};
type OpenPeople = (ids:number[]) => void;
const kinds:Record<string,string> = {market:'Mercato',region:'Regione',city:'Città',venue:'Locale',format:'Format',edition:'Edizione'};
const status:Record<string,string> = {complete:'Finestra completa',pending:'Finestra in corso',insufficient:'Dati di presenza insufficienti',none:'Nessuna opportunità',unclassified:'Mercato da classificare'};
const pricing:Record<string,string> = {free:'Gratuito',positive:'Valore attribuito positivo',undefined:'Valore da definire'};
const occurrence:Record<string,string> = {held:'Svolto',planned:'Pianificato',cancelled:'Cancellato'};
const coverage:Record<string,string> = {complete:'Completi',incomplete:'Incompleti',unknown:'Da verificare'};
const percent = (value:number|null) => value == null ? '—' : new Intl.NumberFormat('it-IT',{style:'percent',maximumFractionDigits:1}).format(value);
function params(values:Record<string,string|number|undefined>) {
  return new URLSearchParams(Object.entries(values).filter(([,value])=>value!==''&&value!==undefined).map(([key,value])=>[key,String(value)])).toString();
}
function label(catalog:CatalogEntry[],id:number|null) {
  return catalog.find(item=>item.id===id)?.name || 'Da classificare';
}
function Load({result}:{result:ReturnType<typeof useData>}) {
  if(result.error) return <div className="alert error" role="alert">{result.error} <button onClick={result.reload}>Riprova</button></div>;
  return result.loading ? <p role="status">Caricamento…</p> : null;
}
function PeopleLink({ids,open,text='Visualizza partecipanti'}:{ids:number[];open:OpenPeople;text?:string}) {
  return <button disabled={!ids.length} onClick={()=>open(ids)}>{text} ({ids.length})</button>;
}
function Choices({choices}:{choices:Record<string,string>}) {
  return <>{Object.entries(choices).map(([key,value])=><option key={key} value={key}>{value}</option>)}</>;
}
export function MarketSelect({catalog,market,change}:{catalog:CatalogEntry[];market:string;change:(v:string)=>void}) {
  return <label>Mercato analizzato
    <select aria-label="Mercato analizzato" value={market} onChange={e=>change(e.target.value)}>
      <option value="">Totale</option>
      {catalog.filter(c=>c.kind==='market').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  </label>;
}
export function Classification({events,catalog,onChange,initial,expanded,onExpanded}:{events:EventRef[];catalog:CatalogEntry[];onChange:()=>void;initial?:EventRef;expanded?:boolean;onExpanded?:(value:boolean)=>void}) {
  const [selected,select]=useState<number[]>(initial?[initial.id]:[]);
  const [patch,setPatch]=useState<Record<string,string>>({});
  const [kind,setKind]=useState('market'),[entry,setEntry]=useState(''),[name,setName]=useState('');
  const [draft,setDraft]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const history=useData('/v23/classification/history');
  const change=(key:string,value:string)=>{setPatch(old=>({...old,[key]:value}));setDraft(null);};
  const shown=(key:string)=>patch[key] ?? (initial?.[key]==null?'':String(initial[key]));
  async function run(action:()=>Promise<void>) {
    setError('');setMessage('');setBusy(true);
    try {await action();} catch(e){setError(String(e));} finally {setBusy(false);}
  }
  function refresh(text:string) {setDraft(null);setPatch({});setMessage(text);onChange();history.reload();}
  const fields=[...Object.entries(kinds).map(([kind,title])=>[kind+'_id',title]),['occurrence','Svolgimento'],['attendance_coverage','Dati di presenza'],['start_time','Ora']];
  const format=(key:string,value:any)=>key.endsWith('_id') ? label(catalog,value) :
    (key==='occurrence'?occurrence[value]:key==='attendance_coverage'?coverage[value]:value)||'Da verificare';
  const classified=events.filter(event=>event.market_id!=null).length;
  return <section aria-label={initial?'Classificazione del singolo evento':'Classificazione per mercato'}>
    {!initial&&<p className="hint">{classified} classificati per mercato · {events.length-classified} da classificare</p>}
    <details className="panel" open={expanded} onToggle={event=>onExpanded?.(event.currentTarget.open)}>
    <summary>{initial?'Classificazione evento':'Classifica eventi'}</summary>
    {initial&&<p>{label(catalog,initial.market_id)} · {dateIt(initial.date)}</p>}
    {error&&<p className="alert error" role="alert">{error}</p>}{message&&<p className="alert success" role="status">{message}</p>}
    {!initial&&<fieldset><legend>Eventi da aggiornare ({selected.length})</legend><div className="v23-scroll">
      {events.map(e=><label key={e.id}><input type="checkbox" checked={selected.includes(e.id)} onChange={v=>{select(old=>v.target.checked?[...old,e.id]:old.filter(id=>id!==e.id));setDraft(null);}}/> {e.name} · {dateIt(e.date)} · {label(catalog,e.market_id)}</label>)}
      {!events.length&&<p>Nessun evento da classificare.</p>}
    </div></fieldset>}
    <div className="mapping-grid">
      {Object.entries(kinds).map(([key,title])=><label key={key}>{title}<select aria-label={title} value={shown(key+'_id')} onChange={e=>change(key+'_id',e.target.value)}>
        <option value="">{initial?'Da classificare':'Mantieni valore'}</option>{!initial&&<option value="-">Rimuovi classificazione</option>}
        {catalog.filter(c=>c.kind===key).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>)}
      <label>Ora locale<input type="time" value={shown('start_time').slice(0,5)} onChange={e=>change('start_time',e.target.value)}/></label>
      <label>Svolgimento<select aria-label="Svolgimento" value={shown('occurrence')} onChange={e=>change('occurrence',e.target.value)}><option value="">{initial?'Stato storico da verificare':'Mantieni valore'}</option><Choices choices={occurrence}/></select></label>
      <label>Dati di presenza<select aria-label="Dati di presenza" value={shown('attendance_coverage')} onChange={e=>change('attendance_coverage',e.target.value)}><option value="">Da verificare / mantieni</option><Choices choices={coverage}/></select></label>
    </div>
    <div className="toolbar"><button disabled={busy||!selected.length||!Object.keys(patch).length} onClick={()=>run(async()=>{
      const assignment=Object.fromEntries(Object.entries(patch).filter(([,v])=>initial||v!=='').map(([key,v])=>[key,!v||v==='-'?null:key.endsWith('_id')?Number(v):v]));
      setDraft(await api('/v23/classification/preview','POST',{event_ids:selected,assignment}));
    })}>Anteprima classificazione</button><button onClick={()=>{setPatch({});setDraft(null);if(!initial)select([]);}}>Ripristina selezione</button></div>
    {draft&&<section className="profile-preview"><h3>Anteprima per {draft.changes.length} eventi</h3><div className="v23-scroll">
      {draft.changes.map((item:any)=><div key={item.before.event_id}><strong>{item.name}</strong><ul>
        {fields.filter(([key])=>item.before[key]!==item.after[key]).map(([key,title])=><li key={key}>{title} · {format(key,item.before[key])} → {format(key,item.after[key])}</li>)}
      </ul></div>)}
    </div><button className="primary" disabled={busy} onClick={()=>run(async()=>{await api('/v23/classification/'+draft.token+'/confirm','POST');refresh('Classificazione aggiornata');})}>Conferma classificazione</button></section>}
    <details><summary>Gestisci catalogo</summary><form className="toolbar" onSubmit={e=>{e.preventDefault();void run(async()=>{
      await api('/v23/catalog/'+kind+(entry?'/'+entry:''),entry?'PUT':'POST',{name});setName('');setEntry('');refresh('Catalogo aggiornato');
    });}}>
      <label>Tipo<select value={kind} onChange={e=>{setKind(e.target.value);setEntry('');setName('');}}><Choices choices={kinds}/></select></label>
      <label>Voce<select value={entry} onChange={e=>{setEntry(e.target.value);setName(e.target.value?label(catalog,Number(e.target.value)):'');}}>
        <option value="">Crea nuova voce</option>{catalog.filter(c=>c.kind===kind).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Nome<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label><button disabled={busy}>Salva nel catalogo</button>
    </form></details>
    <details><summary>Storico classificazioni</summary><Load result={history}/>{history.data?.filter((r:any)=>!initial||Array.isArray(r.changes)&&r.changes.some((c:any)=>c.before.event_id===initial.id)).map((row:any)=><div className="history-row" key={row.token}>
      <span>{row.created_at} · {Array.isArray(row.changes)?row.changes.map((c:any)=>c.name).join(', '):row.changes.before+' → '+row.changes.after}</span>
      {(row.state==='applied'||row.state==='catalog')&&<button disabled={busy} onClick={()=>run(async()=>{await api('/v23/classification/'+row.token+'/undo','POST');refresh('Classificazione annullata');})}>Annulla modifica</button>}
      {(row.state==='undone'||row.state==='catalog_undone')&&<span>Annullata</span>}
    </div>)}</details>
  </details></section>;
}

type Context = {market:string; version:number; catalog:CatalogEntry[]; events:EventRef[]; openPeople:OpenPeople; openEvent:(id:number)=>void};
export function GeoOverview({market,version,openPeople,openInsights}:{market:string;version:number;openPeople:OpenPeople;openInsights:()=>void}) {
  const r=useData('/v23/overview?'+params({market_id:market,revision:version}));
  const d=r.data;
  return <section className="panel"><h2>Community per mercato</h2><Load result={r}/>
    {!r.loading&&Array.isArray(d?.cross_ids)&&<><div className="metrics">
      {Object.entries({people:'Persone con presenza confermata',attendance:'Presenze confermate',new_global:'Nuovi per EVENTLY',new_market:'Nuovi nel mercato',unclassified_attendance:'Presenze da classificare'}).map(([key,title])=><div className="metric" key={key}><small>{title}</small><h3>{d[key]}</h3></div>)}
    </div><PeopleLink ids={d.cross_ids} open={openPeople} text="Partecipanti Cross-Area"/>{d.unclassified_events>0&&<p>{d.unclassified_events} eventi senza mercato assegnato.</p>}<button onClick={openInsights}>Apri Strategic Insights</button></>}
  </section>;
}
export function IndividualJourney({id,catalog,version,openEvent}:{id:number;catalog:CatalogEntry[];version:number;openEvent:(id:number)=>void}) {
  const r=useData('/v23/journey/'+id+'?revision='+version),d=r.data;
  return <section className="panel"><h3>Customer Journey</h3><Load result={r}/>{!r.loading&&d&&<>
    {!d.timeline.length&&<p>Nessuna presenza confermata nello storico disponibile.</p>}
    {d.markets.map((m:any)=><p key={m.market_id}>{label(catalog,m.market_id)} · {m.visits} presenze · {dateIt(m.first)} – {dateIt(m.last)}</p>)}
    {d.markets.length>=2&&<strong>Partecipante Cross-Area</strong>}
    {d.paths.length>0&&<p>Percorsi osservati · {d.paths.map(([a,b]:number[])=>label(catalog,a)+' → '+label(catalog,b)).join(' · ')}</p>}
    {d.cities.length>0&&<p>Città frequentate · {d.cities.map((id:number)=>label(catalog,id)).join(', ')}</p>}
    {d.formats.length>0&&<p>Format frequentati · {d.formats.map((id:number)=>label(catalog,id)).join(', ')}</p>}
    <ol>{d.timeline.map(({event,milestones}:any)=><li key={event.id}><button onClick={()=>openEvent(event.id)}>{event.name}</button> · {dateIt(event.date)} {event.start_time?.slice(0,5)} <small>{milestones.join(' · ')}</small></li>)}</ol>
    {!!d.awards.length&&<><h4>Riconoscimenti manuali</h4>{d.awards.map((a:any)=><p key={a.id}>{dateIt(a.date)} · {a.event_id?<button onClick={()=>openEvent(a.event_id)}>{a.name}</button>:a.name} · {a.status==='assigned'?'Assegnato':'Proposto'}</p>)}</>}
  </>}</section>;
}

type Period = {start:string;end:string};
type CommunityNavigation = {
  tab:string; changeTab:(tab:string)=>void; period:Period;
  setPeriod:(period:Period)=>void; changeMarket:(market:string)=>void; openClassification:()=>void;
};
const sections = {overview:'Panoramica Community','cross-area':'Geografia & Cross-Area',journey:'Customer Journey',loyalty:'Fedeltà & Ritorni',insights:'Strategic Insights'};

export function Intelligence({market,version,events,catalog,openPeople,openEvent,comparison=false,community}:Context&{comparison?:boolean;community?:CommunityNavigation}) {
  const tab=community?.tab??'compare';
  const [localPeriod,setLocalPeriod]=useState({start:'',end:''});
  const {start,end}=community?.period??localPeriod;
  const changePeriod=community?.setPeriod??setLocalPeriod;
  const [window,setWindow]=useState('3'),[scope,setScope]=useState('global');
  const [format,setFormat]=useState(''),[initial,setInitial]=useState(''),[economic,setEconomic]=useState(''),[min,setMin]=useState(''),[max,setMax]=useState('');
  const [dimension,setDimension]=useState('event'),[a,setA]=useState(''),[b,setB]=useState('');
  const [crossPage,setCrossPage]=useState(1),[actionError,setActionError]=useState('');
  const [inspect,setInspect]=useState(''),[showIgnored,setShowIgnored]=useState(false);
  const base={market_id:market,start,end,revision:version};
  const queries:Record<string,Record<string,string|number>>={
    loyalty:{...base,window,scope},journey:{...base,format_id:format,initial,pricing:economic,min_visits:min,max_visits:max},
    overview:base,insights:base,compare:{...base,dimension,a,b,scope},'cross-area':{...base,page:crossPage}
  };
  const r=useData(tab==='compare'&&(!a||!b)?null:'/v23/'+tab+'?'+params(queries[tab]));
  const d=r.loading||r.error?null:r.data;
  const rules=useData(tab==='insights'?'/v23/insights/rules':null);
  const eventName=(id:number)=>events.find(e=>e.id===id)?.name||'Evento '+id;
  const eventButton=(id:number)=><button key={id} onClick={()=>openEvent(id)}>{eventName(id)}</button>;
  const choice=dimension==='event'?events.filter(e=>!market||String(e.market_id)===market):dimension==='pricing'?
    Object.entries(pricing).map(([id,name])=>({id,name})):catalog.filter(c=>c.kind===dimension);
  const transitionLabel=(key:string,id:number)=>key==='event'?eventName(id):key==='pricing'?pricing[id]:label(catalog,id);
  const returnLabel=(row:any)=>row.base?row.returned+' / '+row.base+' · '+percent(row.rate):'Nessuna base completa';
  const coverageLabel=(row:any)=>Object.entries(row.status_counts).map(([key,n])=>status[key]+': '+n).join(' · ');
  async function update(path:string,body?:unknown) {try {setActionError('');await api(path,'PUT',body);r.reload();rules.reload();}catch(e){setActionError(String(e));}}
  function reset(){changePeriod({start:'',end:''});community?.changeMarket('');setFormat('');setInitial('');setEconomic('');setMin('');setMax('');setA('');setB('');setDimension('event');setScope('global');setWindow('3');setCrossPage(1);setShowIgnored(false);setInspect('');}
  return <div className="v23-intelligence">
    {community&&<nav className="analytics-nav" aria-label="Sottosezioni Community Insights">
      {Object.entries(sections).map(([key,title])=><button key={key} aria-current={tab===key?'page':undefined} onClick={()=>{community.changeTab(key);setCrossPage(1);setInspect('');}}>{title}</button>)}
    </nav>}
    <section className="panel analytics-filters" aria-label="Filtri analisi">
    <div className="mapping-grid">
      {community&&<MarketSelect catalog={catalog} market={market} change={value=>{community.changeMarket(value);setCrossPage(1);}}/>}
      <label>Periodo dal<input aria-label="Periodo dal" type="date" value={start} onChange={e=>{changePeriod({start:e.target.value,end});setCrossPage(1);}}/></label>
      <label>Periodo al<input aria-label="Periodo al" type="date" value={end} onChange={e=>{changePeriod({start,end:e.target.value});setCrossPage(1);}}/></label>
      {(tab==='loyalty'||tab==='compare')&&<label>Ambito del ritorno<select value={scope} onChange={e=>setScope(e.target.value)}><option value="global">Globale</option><option value="local">Stesso mercato</option></select></label>}
      {tab==='loyalty'&&<label>Finestra di osservazione<select aria-label="Finestra di osservazione" value={window} onChange={e=>setWindow(e.target.value)}>{[30,60,90,180,3,5].map(n=><option value={n} key={n}>{n} {n<10?'occasioni':'giorni'}</option>)}</select></label>}
      {tab==='journey'&&<>
        <label>Format iniziale<select value={format} onChange={e=>setFormat(e.target.value)}><option value="">Tutti</option>{catalog.filter(c=>c.kind==='format').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Evento iniziale<select value={initial} onChange={e=>setInitial(e.target.value)}><option value="">Tutti</option>{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
        <label>Valore iniziale<select value={economic} onChange={e=>setEconomic(e.target.value)}><option value="">Tutti</option><Choices choices={pricing}/></select></label>
        <label>Minimo presenze<input type="number" min="0" value={min} onChange={e=>setMin(e.target.value)}/></label>
        <label>Massimo presenze<input type="number" min="0" value={max} onChange={e=>setMax(e.target.value)}/></label>
      </>}
      {tab==='compare'&&<>
        <label>Confronta per<select aria-label="Confronta per" value={dimension} onChange={e=>{setDimension(e.target.value);setA('');setB('');}}><Choices choices={{event:'Evento',...kinds,pricing:'Valore convenzionale'}}/></select></label>
        {[[a,setA],[b,setB]].map(([value,set],i)=><label key={i}>Gruppo {i?'B':'A'}<select aria-label={i?"Gruppo B":"Gruppo A"} value={value as string} onChange={e=>(set as (v:string)=>void)(e.target.value)}><option value="">Seleziona</option>{choice.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>)}
      </>}
    </div>
    <div className="toolbar"><button onClick={reset}>Ripristina filtri</button><a href={'/api/v23/report?'+params(base)}>Scarica report geografico XLSX</a></div>
    {(tab==='loyalty'||tab==='journey')&&<small>Il periodo seleziona gli eventi iniziali della coorte. L’osservazione dei ritorni può continuare oltre la fine del periodo.</small>}
    </section>
    <section className="panel analytics-view" aria-label={comparison?'Event Comparison Pro':sections[tab as keyof typeof sections]}>
    <h2>{comparison?'Event Comparison Pro':sections[tab as keyof typeof sections]}</h2>
    <Load result={r}/>{actionError&&<p className="alert error" role="alert">{actionError}</p>}
    {tab==='overview'&&d&&<>
      <div className="metrics">{Object.entries({people:'Persone con presenza confermata',attendance:'Presenze confermate',events:'Eventi',new_global:'Nuovi per EVENTLY',new_market:'Nuovi nel mercato',unclassified_events:'Eventi da classificare'}).map(([key,title])=><div key={key} className="metric"><small>{title}</small><h3>{d[key]}</h3></div>)}</div>
      <PeopleLink ids={d.cross_ids} open={openPeople} text="Partecipanti Cross-Area"/>
      {!market&&<button onClick={()=>community?.changeTab('legacy')}>Apri analisi storica V2.2</button>}
    </>}
    {tab==='compare'&&(!a||!b)&&<p>Scegli due gruppi da confrontare.</p>}
    {tab==='loyalty'&&d&&<><p>La percentuale usa le partecipazioni iniziali con finestra completa. Le occasioni successive possono cadere fuori dal periodo selezionato.</p>
      <h3>{returnLabel(d)}</h3><p>{coverageLabel(d)}</p>
      {!d.rows.length&&<p>Nessun evento iniziale nel filtro.</p>}
      <div className="table-wrap"><table><thead><tr><th>Coorte iniziale</th><th>Ritornati / iniziali</th><th>Osservazione</th><th>Dettaglio</th></tr></thead><tbody>
        {d.rows.map((row:any)=><tr key={row.event_id}><td>{eventButton(row.event_id)}<small>{label(catalog,row.market_id)}</small></td><td>{row.returned} / {row.base} · {percent(row.rate)}</td>
          <td>{status[row.status]}<small>{dateIt(row.start)} – {dateIt(row.end)} · {row.opportunities} occasioni</small></td>
          <td><PeopleLink ids={row.person_ids} open={openPeople}/><details><summary>Eventi osservati</summary>{row.event_ids.map(eventButton)}</details></td></tr>)}
      </tbody></table></div>
    </>}
    {tab==='journey'&&d&&<><p>{d.base} persone nella coorte iniziale, osservate dal {dateIt(d.observed_from)} al {dateIt(d.observed_to)}. {d.counts.with_later_opportunity||0} con almeno un’occasione successiva. Le coorti recenti possono avere poche occasioni di ritorno.</p>
      <div className="metrics">{Object.entries({'2':'Almeno 2 presenze','3':'Almeno 3 presenze','5':'Almeno 5 presenze','10':'Almeno 10 presenze',starts_free:'Ingresso gratuito',free_to_positive:'Da gratuito a valore positivo',changed_market:'Cross-Area'}).map(([key,title])=><div className="metric" key={key}><small>{title}</small><h3>{d.counts[key]||0}</h3></div>)}</div>
      <p>Seconda occasione osservata per {d.ordered_second} persone. Tempo medio {d.mean_days?.toFixed(1)??'—'} giorni, mediano {d.median_days??'—'} giorni. Il valore attribuito è una misura convenzionale.</p>
      {[[d.first_formats,'Format di ingresso'],[d.second_formats,'Format della seconda occasione']].map(([rows,title])=><details key={title}><summary>{title}</summary>{rows.length===0&&<p>Nessun format classificato.</p>}{rows.map((row:any)=><div className="history-row" key={row.id}><span>{label(catalog,row.id)}</span><PeopleLink ids={row.person_ids} open={openPeople}/></div>)}</details>)}
      {!d.transitions.length&&<p>Nessuna transizione ordinabile nel filtro.</p>}
      <div className="v23-scroll">{d.transitions.map((t:any)=><div className="history-row" key={JSON.stringify([t.dimension,t.from,t.to])}><span>{transitionLabel(t.dimension,t.from)} → {transitionLabel(t.dimension,t.to)}</span><PeopleLink ids={t.person_ids} open={openPeople}/></div>)}</div>
    </>}
    {tab==='cross-area'&&d&&<>
      <p>Il gruppo include chi ha presenze confermate in almeno due mercati nello storico. Il filtro seleziona le persone con almeno un evento nel contesto scelto.</p>
      {d.unclassified_event_ids.length>0&&<div className="alert"><strong>{d.unclassified_event_ids.length} eventi storici ancora da classificare</strong><p>Questi eventi possono nascondere passaggi fra mercati.</p><button className="primary" onClick={community?.openClassification}>Classifica eventi</button></div>}
      {d.incomplete_event_ids.length>0&&<div className="alert"><strong>Dati di presenza insufficienti per {d.incomplete_event_ids.length} eventi storici.</strong><p>Verifica Completezza dati presenze nell’editor degli eventi.</p></div>}
      {d.count>0?<PeopleLink ids={d.person_ids} open={openPeople}/>
        : <p>{d.available_count>0?'I filtri attivi escludono le persone Cross-Area già rilevate.'
          : d.unclassified_event_ids.length||d.incomplete_event_ids.length?'Nessuna persona Cross-Area rilevata con i dati disponibili.'
          : !d.historical_events?'Nessun evento storico disponibile.'
          : !d.events_in_filter?'Nessun evento corrisponde ai filtri attivi.'
          : 'Nessuna persona ha presenze confermate in più mercati.'}</p>}
      {d.count>50&&<div className="pagination"><button disabled={crossPage===1} onClick={()=>setCrossPage(crossPage-1)}>Precedente</button><span>Pagina {crossPage}</span><button disabled={crossPage*50>=d.count} onClick={()=>setCrossPage(crossPage+1)}>Successiva</button></div>}
      {d.rows.map((row:any)=><div className="history-row" key={row.id}><span><strong>{row.name}</strong>{row.markets.map((m:any)=><small key={m.market_id}>{label(catalog,m.market_id)} · {m.visits} presenze · {dateIt(m.first)} – {dateIt(m.last)}</small>)}<small>{row.paths.map(([a,b]:number[])=>label(catalog,a)+' → '+label(catalog,b)).join(' · ')}</small></span><PeopleLink ids={[row.id]} open={openPeople}/></div>)}
    </>}
    {tab==='compare'&&d&&<><p>Nuovi e ricorrenti sono persone uniche per metrica. La stessa persona può essere nuova in un evento e ricorrente in un altro dello stesso gruppo.</p><p>{d.common} persone in comune · {d.common}/{d.a.people} di A ({percent(d.a_share)}) · {d.common}/{d.b.people} di B ({percent(d.b_share)}) · {d.common}/{d.union} nell’unione ({percent(d.union_share)})</p>
      <PeopleLink ids={d.person_ids} open={openPeople} text="Apri il pubblico in comune"/>
      <div className="v23-overlap">
        {[[d.a_share,'Quota A presente anche in B'],[d.b_share,'Quota B presente anche in A']].map(([share,title])=>share!=null&&<label key={title}>{title} <meter min="0" max="1" value={share} aria-label={title}/>{percent(share)}</label>)}
      </div>
      {(!d.a.events||!d.b.events)&&<p>Dati insufficienti per almeno un gruppo.</p>}
      <div className="table-wrap"><table><thead><tr><th>Metrica</th><th>Gruppo A</th><th>Gruppo B</th><th>Differenza B − A</th></tr></thead><tbody>
        {Object.entries({attendance:'Presenze',people:'Persone uniche',new_global:'Nuovi globali',new_market:'Nuovi nel mercato',recurring_global:'Ricorrenti globali',recurring_market:'Ricorrenti nel mercato',become_regular:'Diventati abituali dopo',free:'Presenze gratuite',positive:'Presenze a valore positivo',attributed_value:'Valore attribuito'}).map(([key,title])=><tr key={key}><th>{title}</th>{[d.a[key],d.b[key],d.b[key]-d.a[key]].map((val,i)=><td key={i}>{key==='attributed_value'?euro(val):val}{i===2&&d.a[key]!==0&&<small>{percent(val/d.a[key])} rispetto ad A</small>}</td>)}</tr>)}
        {d.a.return_windows.map((row:any,i:number)=>{const right=d.b.return_windows[i];const comparable=row.rate!=null&&right.rate!=null&&row.complete_events===d.a.events&&right.complete_events===d.b.events;return <tr key={row.window}><th>Ritorno {row.window} {row.window<10?'occasioni':'giorni'}</th><td>{returnLabel(row)}<small>{coverageLabel(row)}</small></td><td>{returnLabel(right)}<small>{coverageLabel(right)}</small></td><td>{comparable?percent(right.rate-row.rate):'Copertura insufficiente'}</td></tr>;})}
        <tr><th>Eventi</th><td>{d.a.event_ids.map(eventButton)}<PeopleLink ids={d.a.person_ids} open={openPeople}/></td><td>{d.b.event_ids.map(eventButton)}<PeopleLink ids={d.b.person_ids} open={openPeople}/></td><td>{d.b.events-d.a.events}</td></tr>
      </tbody></table></div>
    </>}
    {tab==='insights'&&<><Load result={rules}/>{rules.data&&<details><summary>Soglie degli insight</summary><form className="mapping-grid" key={JSON.stringify(rules.data)} onSubmit={e=>{e.preventDefault();const data=Object.fromEntries([...new FormData(e.currentTarget)].map(([key,val])=>[key,Number(val)]));void update('/v23/insights/rules',data);}}>
      {Object.entries({loyal_visits:'Presenze storiche minime',missed_occasions:'Occasioni mancate',min_events:'Eventi minimi per confronto',min_audience:'Partecipazioni minime per confronto',gap:'Scostamento minimo (quota)',acquisition:'Quota minima di nuovi',growth:'Aumento minimo presenze'}).map(([key,title])=><label key={key}>{title}<input required name={key} type="number" min={key==='gap'||key==='acquisition'?'.01':'1'} step={key==='gap'||key==='acquisition'?'.01':'1'} defaultValue={rules.data[key]}/></label>)}<button>Salva soglie</button>
    </form></details>}
    <label><input type="checkbox" checked={showIgnored} onChange={e=>setShowIgnored(e.target.checked)}/> Mostra ignorati</label>
    {d&&!d.some((row:any)=>showIgnored||row.preference!=='ignored')&&<p>Nessun insight visibile per questi filtri.</p>}
    {Object.entries({opportunity:'Opportunità',risk:'Criticità',quality:'Qualità dei dati'}).map(([group,title])=>{
      const rows=(d??[]).filter((row:any)=>(showIgnored||row.preference!=='ignored')&&
        (['cross','growth','format_high'].includes(row.kind)?'opportunity':['recovery','format_review'].includes(row.kind)?'risk':'quality')===group);
      return rows.length>0&&<section key={group} className="insight-group"><h3>{title}</h3>{rows.map((row:any)=><article className="profile-preview" key={row.id}>
      <h4>{row.title}</h4><p>{row.rule}</p><p>{row.people} persone · {row.events} eventi · {row.market_id?label(catalog,row.market_id):'Totale'} · {row.quality==='insufficient'?'Dati da verificare':'Evidenza osservata'}</p>
      <div className="toolbar"><button aria-expanded={inspect===row.id} onClick={()=>setInspect(inspect===row.id?'':row.id)}>Mostra i dati</button><PeopleLink ids={row.person_ids} open={openPeople}/>
        <label>Preferenza<select value={row.preference} onChange={e=>update('/v23/insights/'+row.id+'?status='+e.target.value)}><Choices choices={{new:'Nuovo',read:'Letto',ignored:'Ignorato',review:'Da riesaminare'}}/></select></label>
      </div>
      {inspect===row.id&&<><p>Generato il {dateIt(row.generated_on)} · {dateIt(row.period[0])} – {dateIt(row.period[1])}</p>{row.threshold!==null&&<p>Soglia · {typeof row.threshold==='object'?Object.entries(row.threshold).map(([key,val])=>key+' '+val).join(' · '):row.threshold}</p>}
        {Object.entries(row.details).map(([key,val])=><p key={key}>{key} · {String(val)}</p>)}<div className="toolbar">{row.event_ids.map(eventButton)}</div></>}
    </article>)}</section>})}</>}
  </section></div>;
}
