"""One filter contract for paginated UI, Top 50, segments and exports."""
from bisect import bisect_right
from datetime import date,timedelta
from pydantic import BaseModel,Field,field_validator,model_validator
from .reporting import matches_filter

class Filters(BaseModel):
    person_ids:list[int]|None=None
    search_text:str=''
    community_segment:str=''
    segment_start:str=''
    segment_end:str=''
    vip:bool|None=None
    tag_ids:list[int]=Field(default_factory=list)
    reward_campaign:int|None=None
    reward_status:str=''
    asof:str=''

    market_id:int|None=None
    event_id:int|None=None
    category:str=''
    start:str=''
    end:str=''
    global_min_visits:int=Field(default=0,ge=0)
    min_visits:int=Field(default=0,ge=0)
    max_visits:int|None=Field(default=None,ge=0)
    min_value:int=Field(default=0,ge=0)
    max_value:int|None=Field(default=None,ge=0)
    last_before:str=''
    segment:str=''
    pricing:str=''
    quality:str=''
    inactive_days:int|None=Field(default=None,ge=0)

    @field_validator('start','end','last_before','segment_start','segment_end','asof')
    @classmethod
    def valid_date(cls,value):
        if value:date.fromisoformat(value)
        return value

    @model_validator(mode='after')
    def bounds(self):
        if self.start and self.end and self.start>self.end:raise ValueError('Periodo non valido')
        if self.segment_start and self.segment_end and self.segment_start>self.segment_end:raise ValueError('Periodo segmento non valido')
        if self.community_segment and self.community_segment not in ('super','regular','new','recovery','positive','vip_candidates','increased','cross_area'):raise ValueError('Segmento non valido')
        if self.max_visits is not None and self.max_visits<self.min_visits:raise ValueError('Limiti presenze invertiti')
        if self.max_value is not None and self.max_value<self.min_value:raise ValueError('Limiti valore invertiti')
        return self


def select_people(report,filters=None,q='',sort='visits',direction='desc',ranked=False):
    f=filters if isinstance(filters,Filters) else Filters(**(filters or {}))
    people,events,_=report
    market_events = {eid:e for eid,e in events.items() if e.get("market_id")==f.market_id} if f.market_id is not None else events
    today = date.today().isoformat()
    event_days = sorted(e['date'] for e in market_events.values() if e['date']<=today and e.get('occurrence') not in ('planned','cancelled'))
    selected=[]
    person_ids=set(f.person_ids) if f.person_ids is not None else None
    scoped=bool(f.market_id or f.event_id or f.category or f.start or f.end or f.pricing)
    for original in people:
        if person_ids is not None and original['id'] not in person_ids:continue
        if f.vip is not None and original.get('vip',False)!=f.vip:continue
        if f.tag_ids and not set(f.tag_ids)<={t['id'] for t in original.get('tags',[])}:continue
        if (f.reward_campaign is not None or f.reward_status) and not any((f.reward_campaign is None or r['campaign_id']==f.reward_campaign) and (not f.reward_status or r['status']==f.reward_status) for r in original.get('_reward_info',[])):continue
        if f.community_segment == 'cross_area':
            from .community import cross_area
            if not cross_area(original,events,f.market_id,f.asof or today):continue
        elif f.community_segment:
            from .community import match
            scoped_person = original if f.market_id is None else {**original,'event_data':{eid:v for eid,v in original['event_data'].items() if events[eid].get('market_id')==f.market_id}}
            scoped_events = events if f.market_id is None else market_events
            if not match(scoped_person,scoped_events,f.community_segment,original.get('_community_settings',{}),f.asof or None,f.segment_start,f.segment_end):continue
        if f.search_text and not matches_filter(original,f.search_text):continue
        if not matches_filter(original,q) or original['visits']<f.global_min_visits:continue
        p={**original};p['first_seen_global']=p['first_seen'];p['last_seen_global']=p['last_seen']
        visits={eid:v for eid,v in p['event_data'].items() if (f.market_id is None or events[eid].get('market_id')==f.market_id) and (not f.event_id or eid==f.event_id) and (not f.category or events[eid]['category']==f.category) and (not f.start or events[eid]['date']>=f.start) and (not f.end or events[eid]['date']<=f.end) and (not f.pricing or (f.pricing=='free' and events[eid]['participant_value_cents']==0) or (f.pricing=='paid' and events[eid]['participant_value_cents'] is not None and events[eid]['participant_value_cents']>0) or (f.pricing=='undefined' and events[eid]['participant_value_cents'] is None))}
        if scoped and not visits:continue
        confirmed=[eid for eid,v in visits.items() if v['confirmed']]
        p.update(event_data=visits,visits=len(confirmed),value=sum(events[eid]['participant_value_cents'] or 0 for eid in confirmed),undefined_values=sum(events[eid]['participant_value_cents'] is None for eid in confirmed),last_seen=max((events[eid]['date'] for eid in confirmed),default=None))
        p.update(first_seen=min((events[eid]['date'] for eid in confirmed),default=None),actual_spend=sum(v['amount'] for v in visits.values()),conflicts=sum(v['conflict'] for v in visits.values()))
        p.update({key:sum(v[state] for v in visits.values()) for key,state in [('registrations','registered'),('unknown','unknown'),('absent','absent'),('cancelled','cancelled')]})
        if ranked and not p['visits']:continue
        if p['visits']<f.min_visits or (f.max_visits is not None and p['visits']>f.max_visits):continue
        if p['value']<f.min_value or (f.max_value is not None and p['value']>f.max_value):continue
        if f.last_before and (not p['last_seen'] or p['last_seen']>f.last_before):continue
        first_in_scope=min((events[eid]['date'] for eid in confirmed),default=None)
        if f.segment=='new' and (not first_in_scope or first_in_scope!=p['first_seen_global']):continue
        if f.segment=='returning' and (not first_in_scope or not p['first_seen_global'] or p['first_seen_global']>=first_in_scope):continue
        if f.quality=='incomplete' and not p['incomplete']:continue
        if f.quality=='no_email' and p['email']:continue
        if f.quality=='no_contacts' and (p['email'] or p['phone']):continue
        if f.quality=='conflict' and not any(v['conflict'] for v in visits.values()):continue
        if f.inactive_days is not None and (not original['last_seen'] or original['last_seen']>(date.today()-timedelta(days=f.inactive_days)).isoformat()):continue
        last = original['last_seen'] if f.market_id is None else p['last_seen']
        p['later_events']=len(event_days)-bisect_right(event_days,last) if last else 0
        selected.append(p)
    if sort not in ('name','visits','registrations','value','last_seen'):sort='visits'
    selected.sort(key=lambda p:(-p['visits'],''.join(chr(255-ord(ch)) for ch in (p['last_seen'] or '')),p['name'].casefold(),p['id']))
    selected.sort(key=lambda p:(p[sort].casefold() if sort=='name' else p[sort] or '' if sort=='last_seen' else p[sort]),reverse=direction=='desc')
    if sort=='last_seen':selected.sort(key=lambda p:p['last_seen'] is None)
    return selected
