import {useEffect,useState} from 'react';
import {MarketSelect,type CatalogEntry} from './Intelligence';
import {dateIt,useData} from './V2Panels';

export const analyticsViews = {
  acquisition:'Acquisizione & Crescita',retention:'Fidelizzazione',
  behavior:'Comportamenti & Format',markets:'Mercati & Community',
};
type View = keyof typeof analyticsViews;
type Cohort = {count:number;person_ids:number[]};
type Open = (ids:number[],criterion?:string)=>void;
type Period = {start:string;end:string};
const segmentLabels:Record<string,string> = {new:'Nuovi',known:'Già conosciuti',ambiguous:'Prima presenza ambigua',unclassified:'Mercato da classificare'};
const stateLabels:Record<string,string> = {complete:'Verificabile',pending:'In osservazione',insufficient:'Non verificabile',none:'Nessuna opportunità'};
const entries = {free:'Gratuito',paid:'A pagamento',mixed:'Misto',unknown:'Non noto'};
const formatGroups:Record<string,string> = {aperitivo:'Solo aperitivi tra i format selezionati',club:'Solo club tra i format selezionati',both:'Aperitivi e club',other:'Altri format o format sconosciuti'};
const pct = (value:number|null) => value==null?'—':new Intl.NumberFormat('it-IT',{style:'percent',maximumFractionDigits:1}).format(value);

function People({group,open,label}:{group?:Cohort;open:Open;label:string}) {
  return <button className="trust-link" disabled={!group?.count} onClick={()=>group&&open(group.person_ids,label)}>{label} ({group?.count??0})</button>;
}

function GroupBar({title,group,total,open}:{title:string;group:Cohort;total:number;open:Open}) {
  return <button className="trust-comparison" type="button" disabled={!group.count}
      aria-label={title+' ('+group.count+')'} onClick={()=>open(group.person_ids,title)}>
    <span>{title} ({group.count})</span>
    <meter aria-hidden="true" min={0} max={Math.max(1,total)} value={group.count}/>
  </button>;
}

function Tile({title,value,definition,group,open}:{title:string;value:string|number;definition:string;group?:Cohort;open:Open}) {
  return <div className="metric trust-tile"><span>{title}</span><strong>{value}</strong><small>{definition}</small>
    {group&&<People group={group} open={open} label="Apri persone"/>}
  </div>;
}

const lineColors=['#23644a','#785681','#946025','#416b8e'];
function Trend({series,label,open}:{series:any[];label:(id:number|null)=>string;open:Open}) {
  const stamps=[...new Set<string>(series.flatMap(row=>row.months.map((m:any)=>m.month)))].sort();
  const index=(value:string)=>{const [year,month]=value.split('-').map(Number);return year*12+month;};
  const first=stamps[0],last=stamps.at(-1);
  const x=(month:string)=>first&&last&&first!==last?54+(index(month)-index(first))*550/(index(last)-index(first)):329;
  const y=(rate:number)=>173-rate*151;
  const hasData=series.some(row=>row.months.some((m:any)=>m.rate!=null));
  return <>
    {hasData?<svg className="trust-line-chart" viewBox="0 0 650 205" role="group" aria-label="Percentuale mensile di seconda partecipazione. I dati e le liste sono riportati nella tabella sotto.">
      {[0,.25,.5,.75,1].map(tick=><g key={tick}><line x1="54" x2="605" y1={y(tick)} y2={y(tick)} stroke="#d6e3d8"/><text x="8" y={y(tick)+4}>{pct(tick)}</text></g>)}
      {series.map((row,i)=>row.months.map((m:any,j:number)=>{
        if(m.rate==null) return null;
        const previous=row.months[j-1],color=lineColors[i%lineColors.length];
        return <g key={String(row.market_id)+m.month}>
          {previous?.rate!=null&&index(m.month)-index(previous.month)===1&&<line x1={x(previous.month)} y1={y(previous.rate)} x2={x(m.month)} y2={y(m.rate)} stroke={color} strokeWidth="3"/>}
          <circle cx={x(m.month)} cy={y(m.rate)} r="6" fill={color} role="button" tabIndex={0}
            aria-label={label(row.market_id)+' · '+m.month+' · '+m.returned.count+' di '+m.eligible.count+' tornati'}
            onClick={()=>open(m.returned.person_ids,'Seconda partecipazione · '+label(row.market_id)+' · '+m.month)}
            onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open(m.returned.person_ids,'Seconda partecipazione · '+label(row.market_id)+' · '+m.month);}}}><title>{label(row.market_id)} · {m.month} · {m.returned.count} su {m.eligible.count}</title></circle>
        </g>;
      }))}
      {first&&<text x={x(first)} y="197" textAnchor="middle">{first}</text>}
      {last&&last!==first&&<text x={x(last)} y="197" textAnchor="middle">{last}</text>}
    </svg>:<p>Le coorti nel periodo non hanno ancora una misura verificabile. Consulta lo stato dell’osservazione per ciascun mercato.</p>}
    <div className="trust-legend">{series.map((row,i)=><span key={row.market_id??'total'} style={{borderLeftColor:lineColors[i%lineColors.length]}}>{label(row.market_id)}</span>)}</div>
    <details><summary>Dettaglio mensile, basi e gruppi</summary>
      <div className="table-wrap"><table><thead><tr><th>Mercato / coorte</th><th>Ritornati / verificabili</th><th>Stato</th><th>Eventi di riferimento</th></tr></thead><tbody>
        {series.flatMap(row=>row.months.map((m:any)=><tr key={String(row.market_id)+m.month}>
          <td>{label(row.market_id)} · {m.month}</td><td>{pct(m.rate)} <People group={m.returned} open={open} label="Ritornati"/> <People group={m.eligible} open={open} label="Verificabili"/></td>
          <td>{Object.entries(m.states).map(([key,value])=><People key={key} group={value as Cohort} open={open} label={stateLabels[key]}/>)}</td>
          <td>Iniziali #{m.initial_events.join(', #')||'—'} · osservazione #{m.observation_events.join(', #')||'—'}</td>
        </tr>))}
      </tbody></table></div>
    </details>
  </>;
}

export function useAnalyticsPreference<T>(name:string, initial:T) {
  const key='evently-v232-'+name;
  const [value,setValue]=useState<T>(()=>{
    try { const stored=sessionStorage.getItem(key);return stored===null?initial:JSON.parse(stored) as T; }
    catch {return initial;}
  });
  useEffect(()=>{try {sessionStorage.setItem(key,JSON.stringify(value));} catch { /* session storage can be disabled */ }},[key,value]);
  return [value,setValue] as const;
}

type Props = {view:View;setView:(view:string)=>void;market:string;setMarket:(value:string)=>void;
  period:Period;setPeriod:(value:Period)=>void;catalog:CatalogEntry[];version:number;
  openPeople:Open;openEvent:(id:number)=>void;classify:()=>void};
export function Analytics232({view,setView,market,setMarket,period,setPeriod,catalog,version,openPeople,openEvent,classify}:Props) {
  const [scope,setScope]=useAnalyticsPreference('scope','global'),[window,setWindow]=useAnalyticsPreference('window','3'),[page,setPage]=useState(1),[order,setOrder]=useAnalyticsPreference('order','desc');
  const [aperitivo,setAperitivo]=useAnalyticsPreference('aperitivo',''),[club,setClub]=useAnalyticsPreference('club',''),[minimum,setMinimum]=useAnalyticsPreference('minimum','1');
  const [entry,setEntry]=useAnalyticsPreference('entry',''),[vip,setVip]=useAnalyticsPreference('vip',false),[tag,setTag]=useAnalyticsPreference('tag','');
  const filters=new URLSearchParams({revision:String(version)});
  if(market&&view!=='markets')filters.set('market_id',market);
  if(period.start)filters.set('start',period.start);
  if(period.end)filters.set('end',period.end);
  if(view==='acquisition') {filters.set('scope',scope);filters.set('page',String(page));filters.set('order',order);}
  if(view==='retention')filters.set('window',window);
  if(view==='behavior') {
    if(aperitivo)filters.set('aperitivo',aperitivo);
    if(club)filters.set('club',club);
    if(entry)filters.set('entry',entry);
    if(vip)filters.set('vip','true');
    if(tag)filters.append('tags',tag);
    filters.set('min_visits',minimum);
  }
  const path='/v232/analytics/'+view+'?'+filters;
  const result=useData(path);
  const tags=useData(view==='behavior'?'/v22/tags':null);
  const data=result.loading||result.error?null:result.data;
  const marketLabel=(id:number|null)=>id==null?'Totale':catalog.find(entry=>entry.id===id)?.name??'Mercato #'+id;
  const formatLabel=(id:number|null)=>catalog.find(entry=>entry.id===id)?.name??'Da classificare';
  const formats=catalog.filter(entry=>entry.kind==='format');
  function reset() {
    setMarket('');setPeriod({start:'',end:''});setPage(1);setOrder('desc');setScope('global');setWindow('3');
    setAperitivo('');setClub('');setMinimum('1');setEntry('');setVip(false);setTag('');
  }
  return <>
    <nav className="analytics-nav" aria-label="Analisi della community">{Object.entries(analyticsViews).map(([key,title])=><button key={key} aria-current={view===key?'page':undefined} onClick={()=>setView(key)}>{title}</button>)}</nav>
    <section className="panel trust-filters" aria-label="Filtri di analisi"><div className="mapping-grid">
      {view!=='markets'&&<MarketSelect catalog={catalog} market={market} change={value=>{setMarket(value);setPage(1);}}/>}
      <label>Periodo dal<input type="date" value={period.start} onChange={e=>{setPeriod({...period,start:e.target.value});setPage(1);}}/></label>
      <label>Periodo al<input type="date" value={period.end} onChange={e=>{setPeriod({...period,end:e.target.value});setPage(1);}}/></label>
      {view==='acquisition'&&<><label>Criterio nuovi<select aria-label="Criterio nuovi" value={scope} onChange={e=>{setScope(e.target.value);setPage(1);}}><option value="global">Nuovo per EVENTLY</option><option value="local">Nuovo nel mercato</option></select></label>
        <label>Ordine eventi<select aria-label="Ordine eventi" value={order} onChange={e=>{setOrder(e.target.value);setPage(1);}}><option value="desc">Più recenti</option><option value="asc">Meno recenti</option></select></label></>}
      {view==='retention'&&<label>Finestra di osservazione<select aria-label="Finestra di osservazione" value={window} onChange={e=>setWindow(e.target.value)}><option value="3">3 occasioni</option><option value="5">5 occasioni</option></select></label>}
      {view==='behavior'&&<>
        <label>Format Aperitivo<select aria-label="Format Aperitivo" value={aperitivo} onChange={e=>setAperitivo(e.target.value)}><option value="">Aperitivo (nome nel catalogo)</option>{formats.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label>Format Club<select aria-label="Format Club" value={club} onChange={e=>setClub(e.target.value)}><option value="">Club (nome nel catalogo)</option>{formats.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label>Presenze minime<select aria-label="Presenze minime" value={minimum} onChange={e=>setMinimum(e.target.value)}>{[1,3,5].map(n=><option key={n}>{n}</option>)}</select></label>
        <label>Modalità di ingresso<select aria-label="Modalità di ingresso" value={entry} onChange={e=>setEntry(e.target.value)}><option value="">Tutte</option>{Object.entries(entries).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>
        <label>Tag<select aria-label="Tag" value={tag} onChange={e=>setTag(e.target.value)}><option value="">Tutti</option>{tags.data?.map((t:any)=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="checkbox-label"><input type="checkbox" checked={vip} onChange={e=>setVip(e.target.checked)}/> Solo VIP</label>
      </>}
    </div><div className="toolbar"><button onClick={reset}>Ripristina filtri</button><a href={'/api'+path+'&report=true'}>Scarica riepilogo CSV</a></div></section>
    <section className="panel trust-view" aria-labelledby="trust-title">
      <h2 id="trust-title">{analyticsViews[view]}</h2>
      {result.loading&&<p role="status">Calcolo degli indicatori…</p>}
      {result.error&&<p className="alert error" role="alert">{result.error} <button onClick={result.reload}>Riprova</button></p>}
      {data&&<>
        <p className="trust-context">{marketLabel(data.context.market_id)} · {period.start?dateIt(period.start):'Inizio storico'} – {period.end?dateIt(period.end):'oggi'} · dati al {dateIt(data.context.reference)}</p>
        {(data.quality.unclassified_events>0||data.quality.incomplete_events>0)&&<div className="trust-notice">
          {data.quality.unclassified_events>0&&<p>{data.quality.unclassified_events} eventi senza mercato · {data.quality.unclassified_attendance} presenze confermate coinvolte. I risultati locali possono essere parziali. <button onClick={classify}>Classifica eventi</button></p>}
          {data.quality.incomplete_events>0&&<p>{data.quality.incomplete_events} eventi nel periodo hanno una copertura presenze da verificare.</p>}
        </div>}
        {view==='acquisition'&&<>
          <p>Le barre contano presenze confermate per evento. La classificazione dei nuovi consulta anche lo storico precedente al periodo selezionato.</p>
          <div className="trust-kpis">
            <Tile title="Presenze confermate" value={data.attendance} definition="Una presenza per persona ed evento." group={data.people} open={openPeople}/>
            <Tile title="Persone uniche" value={data.people.count} definition="Identità deduplicate nel periodo." group={data.people} open={openPeople}/>
            <Tile title="Nuovi" value={data.counts.new??0} definition="Presenze attribuite alla prima occasione senza ambiguità." group={data.groups.new} open={openPeople}/>
            <Tile title="Quota già conosciuti" value={pct(data.known_rate)} definition={(data.counts.known??0)+' presenze già note su '+data.attendance+' confermate.'} group={data.groups.known} open={openPeople}/>
          </div>
          <div className="trust-legend">{Object.entries(segmentLabels).map(([key,title])=><span key={key} className={'trust-'+key}>{title}</span>)}</div>
          {!data.rows.length&&<p>Nessun evento nel periodo e mercato selezionati.</p>}
          {data.rows.map((row:any)=><article className="trust-event" key={row.id}>
            <div><button className="trust-link" onClick={()=>openEvent(row.id)}>{row.name}</button><small>{dateIt(row.date)} · {row.market_id==null?'Mercato da classificare':marketLabel(row.market_id)} · {formatLabel(row.format_id)} · {row.total} confermate{!row.complete?' · copertura da verificare':''}</small></div>
            <div className="trust-stack" style={{width:row.total?Math.max(8,100*row.total/data.max_attendance)+"%":"100%"}}>{Object.entries(row.segments).map(([key,segment])=>{const part=segment as Cohort;return part.count>0&&<button key={key} type="button" className={'trust-'+key} style={{flex:part.count}} title={segmentLabels[key]+' · '+part.count} aria-label={row.name+' · '+segmentLabels[key]+' · '+part.count} onClick={()=>openPeople(part.person_ids,row.name+" · "+segmentLabels[key]+" · "+(scope==="global"?"Nuovo per EVENTLY":"Nuovo nel mercato"))}>{part.count}</button>;})}</div>
          </article>)}
          {data.events>25&&<div className="pagination"><button disabled={page<=1} onClick={()=>setPage(page-1)}>Precedente</button><span>Pagina {page}</span><button disabled={page*25>=data.events} onClick={()=>setPage(page+1)}>Successiva</button></div>}
          <button onClick={()=>setView('legacy')}>Apri analisi storica V2.2</button>
        </>}
        {view==='retention'&&<>
          <p>Una persona entra dalla prima occasione confermata. Le occasioni successive si osservano fino al {dateIt(data.context.observation_until)}, anche oltre il periodo selezionato. Tre occasioni possono avere durate diverse nei mercati.</p>
          <div className="trust-kpis">{data.series.map((row:any)=><Tile key={row.market_id??'total'} title={'Seconda partecipazione · '+marketLabel(row.market_id)} value={pct(row.rate)}
            definition={row.eligible.count?row.returned.count+' persone tornate su '+row.eligible.count+' verificabili.':'Nessuna persona con finestra completa e presenze attestate.'} group={row.returned} open={openPeople}/>)}</div>
          <Trend series={data.series} label={marketLabel} open={openPeople}/>
          <h3>Fedeltà consolidata</h3><p>Presenze dal {dateIt(data.established.start)} al {dateIt(data.established.end)}, finestra di 365 giorni.{data.established.incomplete_events?' Alcuni eventi hanno copertura da verificare.':''}</p>
          <div className="trust-kpis">{[['three',3],['five',5]].map(([key,n])=><Tile key={key} title={'Almeno '+n+' presenze'} value={data.established[key].count} definition="Persone uniche nella finestra." group={data.established[key]} open={openPeople}/>)}</div>
          <button onClick={()=>setView('loyalty')}>Approfondisci ritorni per evento e a giorni</button>
        </>}
        {view==='behavior'&&<>
          <p>Gruppi basati sulle presenze osservate. La modalità di ingresso descrive l’evento e non identifica acquisti individuali.</p>
          {!data.configured&&<p>Seleziona due format strutturati distinti per confrontarli e calcolare i passaggi.</p>}
          {Object.entries(data.groups).map(([key,row])=><GroupBar key={key} group={row as Cohort} open={openPeople} title={formatGroups[key]} total={data.people.count}/>)}
          {data.transitions.map((row:any)=><article className="trust-path" key={row.source.join(':')}>
            <h3>{formatLabel(row.source[0])} · {entries[row.source[1] as keyof typeof entries]} → {formatLabel(row.target[0])} · {entries[row.target[1] as keyof typeof entries]}</h3>
            <p>Prima presenza sorgente nel periodo, poi almeno un evento di destinazione con dati completi, anche dopo la fine del periodo.</p>
            <div className="toolbar"><People group={row.eligible} open={openPeople} label="Con opportunità verificabile"/><People group={row.returned} open={openPeople} label="Passaggi osservati"/><strong>{pct(row.rate)}</strong></div>
            <People group={row.none} open={openPeople} label="Senza opportunità"/> <People group={row.insufficient} open={openPeople} label="Dati insufficienti"/>
          </article>)}
          <button onClick={()=>setView('journey')}>Approfondisci Customer Journey</button>
        </>}
        {view==='markets'&&<>
          <p>I mercati sono confrontati nello stesso periodo. La stessa identità conta una sola volta nel totale.</p>
          <div className="trust-kpis">
            <Tile title="Persone uniche globali" value={data.people.count} definition="Unione delle persone con presenze nel periodo." group={data.people} open={openPeople}/>
            <Tile title="Pubblico condiviso" value={data.shared.count} definition="Presenze in almeno due mercati nel periodo." group={data.shared} open={openPeople}/>
          </div>
          {!data.overlap.length&&<p>Nessuna presenza confermata nel periodo.</p>}
          {data.overlap.map((row:any)=>{const title=row.markets.length===1?'Solo '+marketLabel(row.markets[0]):row.markets.map(marketLabel).join(' + ')||'Solo eventi senza mercato';return <GroupBar key={row.markets.join(':')} title={title} group={row} open={openPeople} total={data.people.count}/>;})}
          <div className="table-wrap"><table><thead><tr><th>Mercato</th><th>Nuovi globali / locali · persone</th><th>Già conosciuti locali</th><th>Seconda partecipazione · 3 occasioni</th><th>Abituali · 365 giorni</th><th>Presenze per format</th></tr></thead><tbody>
            {data.markets.map((row:any)=><tr key={row.market_id}><td><People label={marketLabel(row.market_id)} group={row.audience} open={openPeople}/></td><td><People group={row.new_global} open={openPeople} label="Globali"/> <People group={row.new_market} open={openPeople} label="Locali"/></td><td><People group={row.recurring_market} open={openPeople} label="Già noti"/></td><td>{pct(row.retention.rate)} · {row.retention.returned.count}/{row.retention.eligible.count} verificabili <People group={row.retention.returned} open={openPeople} label="Ritornati"/></td><td><People group={row.established.three} open={openPeople} label="3+ presenze"/> <People group={row.established.five} open={openPeople} label="5+ presenze"/></td><td>{row.format_groups.map((item:any)=><div key={item.id}><People label={formatLabel(item.id)+' · '+item.attendance+' presenze'} group={item.audience} open={openPeople}/></div>)}</td></tr>)}
          </tbody></table></div>
          <div className="toolbar"><button onClick={()=>setView('cross-area')}>Approfondisci Cross-Area</button><button onClick={()=>setView('insights')}>Apri Strategic Insights</button></div>
        </>}
      </>}
    </section>
  </>;
}
