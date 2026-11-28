"""Descriptive rules backed by the same cohort and return model as comparison."""
from collections import defaultdict
from datetime import timedelta
import hashlib
import json

from pydantic import BaseModel, Field

from .intelligence import coverage


class Rules(BaseModel):
    loyal_visits: int = Field(default=5,ge=2,le=10000)
    missed_occasions: int = Field(default=3,ge=1,le=100)
    min_events: int = Field(default=3,ge=2,le=100)
    min_audience: int = Field(default=30,ge=5,le=10000)
    gap: float = Field(default=.10,gt=0,le=1)
    acquisition: float = Field(default=.40,gt=0,le=1)
    growth: int = Field(default=2,ge=1,le=100)


def generate(h, ids, market, start, end, rules, preferences):
    results = []
    period = [str(start) if start else None,str(end) if end else None]
    def add(kind, title, people=(), events=(), rule='', threshold=None, details=None, quality='observed', scope=market, key=''):
        code = hashlib.sha256(json.dumps([kind,scope,period,key]).encode()).hexdigest()[:24]
        pids,eids = sorted(set(people)),sorted(set(events))
        results.append({'id':code,'kind':kind,'title':title,'person_ids':pids,'event_ids':eids,
                        'people':len(pids),'events':len(eids),'rule':rule,'threshold':threshold,
                        'period':period,'market_id':scope,'generated_on':h.today,'details':details or {},
                        'quality':quality,'preference':preferences.get(code,'new')})

    cross = h.cross_area(market)
    cohort_people = set().union(*(h.audiences[eid] for eid in ids))
    if cross := cohort_people.intersection(cross):
        add('cross','Partecipanti Cross-Area',cross,rule='Presenze confermate in almeno due mercati',threshold=2)
    for label,field in [('Mercato da classificare','market_id'),('Format da classificare','format_id')]:
        missing = [eid for eid in ids if h.events[eid].get(field) is None]
        if missing:
            add(field,label,events=missing,rule='Classificazione mancante',quality='insufficient')
    incomplete = [eid for eid in ids if h.returns(eid,3,'global')['status'] != 'complete']
    if incomplete:
        add('windows','Finestre di ritorno da verificare',events=incomplete,rule='Copertura o calendario insufficienti entro 3 occasioni',quality='insufficient')
    incomplete_data = [eid for eid in ids if not coverage(h.events[eid])]
    if incomplete_data:
        add('coverage','Storico delle presenze da verificare',events=incomplete_data,
            rule='Completezza delle presenze non attestata sulla scheda evento',quality='insufficient')
    unconfirmed = [eid for eid in ids if h.unconfirmed[eid]]
    if unconfirmed:
        add('unconfirmed','Partecipazioni da verificare',events=unconfirmed,rule='Stati diversi da confermato',
            details={'Partecipazioni':sum(h.unconfirmed[eid] for eid in unconfirmed)},quality='insufficient')
    markets = {h.events[eid].get('market_id') for eid in ids} - {None}
    recovery = defaultdict(set)
    recovery_events = defaultdict(set)
    cutoff = str(end or h.today)
    for pid in h.people:
        for area,visits in h.local[pid].items():
            if area not in markets:
                continue
            visited = [eid for eid in visits if h.local_keys[eid][0] <= cutoff]
            if len(visited) < rules.loyal_visits:
                continue
            keys,calendar = h.calendars[area]
            missed = [k for k in keys if h.local_keys[visited[-1]] < k and (not start or str(start)<=k[0]) and k[0] <= cutoff]
            if len(missed) >= rules.missed_occasions and all(coverage(h.events[eid]) for k in missed for eid in calendar[k]):
                recovery[area].add(pid)
                recovery_events[area].update(eid for k in missed for eid in calendar[k])
    for area,pids in recovery.items():
        add('recovery','Partecipanti fedeli da recuperare',pids,recovery_events[area],scope=area,
            rule='Presenze storiche nel mercato e occasioni complete senza ritorno',
            threshold={'Presenze minime':rules.loyal_visits,'Occasioni mancate':rules.missed_occasions})
    if start and end:
        previous = start-(end-start+timedelta(days=1))
        recent = set(ids)
        older = set(h.cohort(market,previous,start-timedelta(days=1)))
        if older and recent and all(coverage(h.events[eid]) for eid in older|recent):
            growth = [pid for pid in cohort_people if sum(eid in recent for eid in h.visits[pid])-sum(eid in older for eid in h.visits[pid]) >= rules.growth]
            if growth:
                add('growth','Partecipanti in crescita',growth,recent|older,
                    rule='Incremento delle presenze in due periodi consecutivi di pari durata',threshold=rules.growth)
    by_format = defaultdict(list)
    for eid in ids:
        event = h.events[eid]
        if event.get('market_id') and event.get('format_id') and h.returns(eid,3,'local')['status']=='complete':
            by_format[event['market_id'],event['format_id']].append(eid)
    for (area,fmt), group in by_format.items():
        other = [eid for (m,f),items in by_format.items() if m==area and f!=fmt for eid in items]
        own = h.loyalty(group,3,'local',False)
        benchmark = h.loyalty(other,3,'local',False)
        if min(len(group),len(other))<rules.min_events or min(own['base'],benchmark['base'])<rules.min_audience:
            continue
        delta = own['rate']-benchmark['rate']
        metrics,pids = h.metrics(group)
        acquisition = metrics['new_global']/metrics['people']
        if delta >= rules.gap or (delta <= -rules.gap and acquisition >= rules.acquisition):
            strong = delta > 0
            add('format_high' if strong else 'format_review',
                'Format ad alta fidelizzazione' if strong else 'Format da approfondire',pids,group+other,
                scope=area,key=fmt,rule='Confronto locale entro 3 occasioni con altri format a finestra completa',
                threshold={'Scostamento minimo':rules.gap,'Minimo eventi':rules.min_events,'Minimo partecipazioni iniziali':rules.min_audience,'Quota nuovi':rules.acquisition},
                details={'Format':fmt,'Eventi del format':len(group),'Eventi di riferimento':len(other),
                         'Ritorni format':own['returned'],'Base format':own['base'],
                         'Ritorni confronto':benchmark['returned'],'Base confronto':benchmark['base'],
                         'Nuovi globali':metrics['new_global'],'Persone uniche del format':metrics['people']},quality='complete')
    return results
