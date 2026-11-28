import {useState} from 'react';
import {api} from './V2Panels';
import type {CatalogEntry} from './Intelligence';

const dimensions = {
  market:'Mercato operativo', region:'Regione', city:'Città',
  venue:'Locale', format:'Format', edition:'Edizione strutturata'
};

export function EventClassificationFields({event,catalog,onCatalogChanged}:{event:Record<string,unknown>|null;catalog:CatalogEntry[];onCatalogChanged:()=>void}) {
  const [added,setAdded]=useState<CatalogEntry[]>([]);
  const [selected,setSelected]=useState<Record<string,string>>({});
  const [pending,setPending]=useState('');
  const [error,setError]=useState('');
  async function create(kind:string,title:string) {
    const name=window.prompt('Nome · '+title)?.trim();
    if(!name) return;
    setPending(kind);setError('');
    try {
      const {id}=await api('/v23/catalog/'+kind,'POST',{name});
      setAdded(old=>[...old,{id,kind,name}]);
      setSelected(old=>({...old,[kind]:String(id)}));
      onCatalogChanged();
    } catch(e) {setError(String(e));} finally {setPending('');}
  }
  return <fieldset className="event-classification">
    <legend>Classificazione dell’evento</legend>
    {error&&<p role="alert" className="alert error">{error}</p>}
    <div className="mapping-grid">
      {Object.entries(dimensions).map(([kind,title])=>{
        const key=kind+'_id';
        const choices=[...catalog,...added.filter(item=>!catalog.some(row=>row.id===item.id))].filter(item=>item.kind===kind);
        const value=selected[kind]??String(event?.[key]??'');
        return <div className="classification-field" key={kind}>
          <label>{title}<select aria-label={title} name={key} value={value} onChange={e=>setSelected(old=>({...old,[kind]:e.target.value}))}>
            <option value="">{kind==='market'?'Da classificare':'Da definire'}</option>
            {value&&!choices.some(item=>String(item.id)===value)&&<option value={value}>Voce del catalogo #{value}</option>}
            {choices.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <button type="button" disabled={Boolean(pending)} aria-label={'Crea voce · '+title} onClick={()=>create(kind,title)}>+ Crea</button>
        </div>;
      })}
      <label>Modalità di ingresso<select aria-label="Modalità di ingresso" name="entry_mode" defaultValue={String(event?.entry_mode??'')}>
        <option value="">Non noto</option><option value="free">Gratuito</option><option value="paid">A pagamento</option><option value="mixed">Misto</option>
      </select><small>Descrive l’evento. Il valore per presenza resta separato.</small></label>
      <label>Completezza dati presenze<select aria-label="Completezza dati presenze" name="attendance_coverage" defaultValue={String(event?.attendance_coverage==='unknown'?'':event?.attendance_coverage??'')}>
        <option value="">Da verificare</option><option value="complete">Completi</option><option value="incomplete">Incompleti</option>
      </select><small>Riguarda chi ha partecipato all’evento.</small></label>
    </div>
  </fieldset>;
}

export function readClassification(form:FormData,event:Record<string,unknown>|null) {
  const classification:Record<string,string|number|null>={};
  for(const kind of Object.keys(dimensions)) {
    const key=kind+'_id', value=form.get(key);
    if(value!==null&&String(value)!==String(event?.[key]??'')) classification[key]=value?Number(value):null;
  }
  const entry=form.get('entry_mode');
  if(entry!==null&&String(entry)!==String(event?.entry_mode??'')) classification.entry_mode=entry?String(entry):null;
  const coverage=form.get('attendance_coverage');
  if(coverage!==null&&coverage!==event?.attendance_coverage&&!(coverage===''&&(!event?.attendance_coverage||event.attendance_coverage==='unknown'))) {
    classification.attendance_coverage=String(coverage||'unknown');
  }
  return classification;
}
