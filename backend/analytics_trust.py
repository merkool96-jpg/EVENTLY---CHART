"""Reconciled analytics over the canonical V2.3 history snapshot."""
from bisect import bisect_right
from collections import Counter, defaultdict
from datetime import timedelta

from .intelligence import coverage


def group(ids):
    return {'count':len(ids), 'person_ids':sorted(ids)}


def audience(h, events):
    return set().union(*(h.audiences[eid] for eid in events))


def geographic_quality(h, ids):
    unknown = [eid for eid in ids if h.events[eid].get('market_id') is None]
    return {'unclassified_events':len(unknown),
            'unclassified_attendance':sum(len(h.audiences[eid]) for eid in unknown),
            'incomplete_events':sum(not coverage(h.events[eid]) for eid in ids)}


def acquisition(h, ids, scope, page, order='desc'):
    ordered = sorted(ids,key=lambda eid:(h.events[eid]['date'],h.events[eid]['name'].casefold(),eid),reverse=order=='desc')
    visible = set(ordered[(page-1)*25:page*25])
    totals = Counter()
    people = defaultdict(set)
    rows = {}
    for eid in ordered:
        event = h.events[eid]
        market = event.get('market_id')
        segments = {name:set() for name in ('new','known','ambiguous','unclassified')}
        for pid in h.audiences[eid]:
            if scope=='local' and market is None:
                state = 'unclassified'
            else:
                keys = h.local_keys if scope=='local' else h.keys
                visits = h.local[pid][market] if scope=='local' else h.visits[pid]
                first = keys[visits[0]]
                if first < keys[eid]:
                    state = 'known'
                else:
                    state = 'ambiguous' if len(visits)>1 and keys[visits[1]]==first else 'new'
            segments[state].add(pid)
        for name,pids in segments.items():
            totals[name] += len(pids)
            people[name].update(pids)
        if eid in visible:
            rows[eid] = {'id':eid,'name':event['name'],'date':event['date'],'market_id':market,
                         'format_id':event.get('format_id'),'total':len(h.audiences[eid]),
                         'complete':coverage(event),'segments':{name:group(pids) for name,pids in segments.items()}}
    total = sum(totals.values())
    ids_all = audience(h,ids)
    return {'events':len(ids),'rows':list(rows.values()),'page':page,'page_size':25,'attendance':total,
            'max_attendance':max((len(h.audiences[eid]) for eid in ids),default=0),'people':group(ids_all),'counts':dict(totals),'groups':{k:group(v) for k,v in people.items()},
            'known_rate':totals['known']/total if total else None}


def second_visit(h, ids, market, window):
    selected = set(ids)
    keys = h.local_keys if market is not None else h.keys
    timeline, calendar = h.calendars.get(market,([],{})) if market is not None else (h.global_keys,h.global_calendar)
    windows = {}
    monthly = defaultdict(lambda:defaultdict(set))
    evidence = defaultdict(set)
    initial = defaultdict(set)
    states = defaultdict(set)
    for pid, all_visits in h.visits.items():
        visits = h.local[pid].get(market,[]) if market is not None else all_visits
        if not visits:
            continue
        first_key = keys[visits[0]]
        first_ids = {eid for eid in visits if keys[eid]==first_key}
        if not selected.intersection(first_ids):
            continue
        stamp = first_key[0][:7]
        initial[stamp].update(first_ids)
        days = windows.get(first_key)
        if days is None:
            offset = bisect_right(timeline,first_key)
            chosen = timeline[offset:offset+window]
            observed = [eid for key in chosen for eid in calendar[key]]
            status = ('none' if not chosen else 'pending' if len(chosen)<window else
                      'insufficient' if not all(coverage(h.events[eid]) for eid in observed) else 'complete')
            days = windows[first_key] = status,set(observed)
        state, observed = days
        if state=='complete' and not all(coverage(h.events[eid]) for eid in calendar[first_key]):
            state='insufficient'
        evidence[stamp].update(observed)
        monthly[stamp][state].add(pid)
        states[state].add(pid)
        if state=='complete' and any(eid in observed for eid in visits):
            monthly[stamp]['returned'].add(pid)
            states['returned'].add(pid)

    def summarize(values):
        eligible,returned = values['complete'],values['returned']
        return {'eligible':group(eligible),'returned':group(returned),
                'rate':len(returned)/len(eligible) if eligible else None,
                'states':{k:group(values[k]) for k in ('complete','pending','insufficient','none')}}
    return {**summarize(states),'market_id':market,'window':window,
            'months':[{'month':stamp,**summarize(monthly[stamp]),'initial_events':sorted(initial[stamp]),
                       'observation_events':sorted(evidence[stamp])} for stamp in sorted(monthly)]}


def established(h, market, end):
    cutoff = min(end or h.today,h.today)
    start = cutoff-timedelta(days=364)
    events = h.cohort(market,start,cutoff)
    counts = Counter(pid for eid in events for pid in h.audiences[eid])
    return {'start':start,'end':cutoff,'three':group({pid for pid,n in counts.items() if n>=3}),
            'five':group({pid for pid,n in counts.items() if n>=5}),
            'incomplete_events':sum(not coverage(h.events[eid]) for eid in events)}


def behavior(h, ids, aperitivo, club, market, min_visits, entry, vip, tags):
    visits = defaultdict(list)
    for eid in ids:
        for pid in h.audiences[eid]:
            visits[pid].append(eid)
    groups = {key:set() for key in ('aperitivo','club','both','other')}
    for pid, events in visits.items():
        person = h.people[pid]
        if len(events)<min_visits or (vip and not person.get('vip')) or not tags.issubset(t['id'] for t in person.get('tags',[])):
            continue
        if entry and not any((h.events[eid].get('entry_mode') or 'unknown')==entry for eid in events):
            continue
        formats = {h.events[eid].get('format_id') for eid in events} - {None}
        a,b = aperitivo in formats,club in formats
        groups['both' if a and b else 'aperitivo' if a else 'club' if b else 'other'].add(pid)
    selected = set().union(*groups.values())
    selected_events = set(ids)
    configured = aperitivo is not None and club is not None and aperitivo!=club
    transitions = []
    if configured:
        keys = h.local_keys if market is not None else h.keys
        for source,target in (((aperitivo,'free'),(club,'paid')),((club,'paid'),(aperitivo,'free'))):
            def matches(eid, criterion):
                event = h.events[eid]
                return (event.get('format_id'),event.get('entry_mode'))==criterion
            successors = sorted(keys[eid] for eid in h.cohort(market) if matches(eid,target))
            verified = sorted(keys[eid] for eid in h.cohort(market) if matches(eid,target) and coverage(h.events[eid]))
            result = {key:set() for key in ('eligible','returned','none','insufficient')}
            for pid in selected:
                history = h.local[pid].get(market,[]) if market is not None else h.visits[pid]
                first = next((keys[eid] for eid in history if matches(eid,source)),None)
                if first is None or not any(eid in selected_events and keys[eid]==first and matches(eid,source) for eid in history):
                    continue
                if bisect_right(verified,first)==len(verified):
                    result['none' if bisect_right(successors,first)==len(successors) else 'insufficient'].add(pid)
                    continue
                result['eligible'].add(pid)
                if any(keys[eid]>first and matches(eid,target) and coverage(h.events[eid]) for eid in history):
                    result['returned'].add(pid)
            base = len(result['eligible'])
            transitions.append({'source':source,'target':target,**{k:group(v) for k,v in result.items()},
                                'rate':len(result['returned'])/base if base else None})
    return {'groups':{k:group(v) for k,v in groups.items()},'people':group(selected),
            'transitions':transitions,'configured':configured}


def markets(h, ids, market_ids, end):
    groups = defaultdict(set)
    audiences = {mid:audience(h,[eid for eid in ids if h.events[eid].get('market_id')==mid]) for mid in market_ids}
    memberships = defaultdict(list)
    for mid,pids in audiences.items():
        for pid in pids:
            memberships[pid].append(mid)
    pids = audience(h,ids)
    for pid in pids:
        groups[tuple(memberships[pid])].add(pid)
    comparisons = []
    for mid in market_ids:
        scoped = [eid for eid in ids if h.events[eid].get('market_id')==mid]
        global_counts = acquisition(h,scoped,'global',1)
        local_counts = acquisition(h,scoped,'local',1)
        formats = Counter()
        for eid in scoped:
            formats[h.events[eid].get('format_id') or 0] += len(h.audiences[eid])
        comparisons.append({
            'market_id':mid,'audience':group(audiences[mid]),
            'new_global':global_counts['groups'].get('new',group(set())),
            'new_market':local_counts['groups'].get('new',group(set())),
            'recurring_market':local_counts['groups'].get('known',group(set())),
            'format_groups':[{ 'id':fmt,'attendance':count,
                               'audience':group(audience(h,[eid for eid in scoped if (h.events[eid].get('format_id') or 0)==fmt]))}
                              for fmt,count in formats.items()],
            'retention':second_visit(h,scoped,mid,3),'established':established(h,mid,end)})
    return {'people':group(pids),'shared':group({pid for pid,scopes in memberships.items() if len(scopes)>1}),
            'overlap':[{'markets':scopes,**group(items)} for scopes,items in sorted(groups.items(),key=lambda i:(-len(i[1]),i[0]))],
            'markets':comparisons}
