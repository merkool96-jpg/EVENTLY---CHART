"""V2.3 analysis on one current canonical identity and event snapshot."""
from bisect import bisect_right
from collections import Counter, defaultdict
from datetime import date, timedelta
from statistics import mean, median
from itertools import groupby

from .reporting import people_report


def price(event):
    value = event['participant_value_cents']
    return 'undefined' if value is None else 'positive' if value > 0 else 'free'


def coverage(event):
    return event.get('attendance_coverage') == 'complete'


class History:
    def __init__(self, c, today=None, report=None):
        self.today = today or date.today()
        people, events, self.membership = report if report is not None else people_report(c)
        upper = self.today.isoformat()
        self.events = {
            eid:e for eid,e in events.items()
            if e['date'] <= upper and e.get('occurrence') not in ('planned','cancelled')
        }
        def occasion_keys(events, by_market=False):
            groups = defaultdict(list)
            for event in events:
                groups[event.get('market_id') if by_market else None,event['date']].append(event)
            result = {}
            for (_, day), same_day in groups.items():
                timed = all(e.get('start_time') for e in same_day)
                for e in same_day:
                    result[e['id']] = (day,e['start_time'] if timed else '')
            return result

        self.keys = occasion_keys(self.events.values())
        self.local_keys = occasion_keys(self.events.values(),True)
        self.audiences = {eid:set() for eid in self.events}
        self.visits = {}
        self.local = {}
        self.people = {person['id']:person for person in people}
        self.unconfirmed = Counter()
        for person in people:
            pid = person['id']
            known = []
            for eid, state in person['event_data'].items():
                if eid not in self.events:
                    continue
                if state['confirmed']:
                    known.append(eid)
                    self.audiences[eid].add(pid)
                else:
                    self.unconfirmed[eid] += 1
            self.visits[pid] = sorted(known,key=lambda eid:(self.keys[eid],eid))
            local = defaultdict(list)
            for eid in self.visits[pid]:
                market = self.events[eid].get('market_id')
                if market is not None:
                    local[market].append(eid)
            self.local[pid] = {area:sorted(ids,key=lambda eid:(self.local_keys[eid],eid)) for area,ids in local.items()}
        calendars = defaultdict(lambda:defaultdict(list))
        self.global_calendar = defaultdict(list)
        for eid,event in self.events.items():
            self.global_calendar[self.keys[eid]].append(eid)
            calendars[event.get('market_id')][self.local_keys[eid]].append(eid)
        self.calendars = {key:(sorted(items),items) for key,items in calendars.items()}
        self.global_keys = sorted(self.global_calendar)
        self._returns = {}

    def cohort(self, market=None, start=None, end=None, format_id=None, initial=None, pricing=None):
        return [
            eid for eid,event in self.events.items()
            if (market is None or event.get('market_id') == market)
            and (not start or event['date'] >= str(start)) and (not end or event['date'] <= str(end))
            and (format_id is None or event.get('format_id') == format_id)
            and (initial is None or eid == initial) and (not pricing or price(event) == pricing)
        ]

    def metrics(self, ids):
        unique, new, recurring, local_new, local_recurring = (set() for _ in range(5))
        totals = Counter()
        for eid in ids:
            event = self.events[eid]
            market = event.get('market_id')
            audience = self.audiences[eid]
            unique.update(audience)
            totals[price(event)] += len(audience)
            totals['attendance'] += len(audience)
            totals['attributed_value'] += (event['participant_value_cents'] or 0)*len(audience)
            for pid in audience:
                (new if self.keys[self.visits[pid][0]] == self.keys[eid] else recurring).add(pid)
                if market is not None:
                    (local_new if self.local_keys[self.local[pid][market][0]] == self.local_keys[eid] else local_recurring).add(pid)
        return {
            **dict.fromkeys(('free','positive','undefined','attendance','attributed_value'),0),
            **totals,'people':len(unique),'new_global':len(new),'new_market':len(local_new),
            'recurring_global':len(recurring),'recurring_market':len(local_recurring),
            'events':len(ids),'unclassified_events':sum(self.events[eid].get('market_id') is None for eid in ids),'unclassified_attendance':sum(len(self.audiences[eid]) for eid in ids if self.events[eid].get('market_id') is None)
        },unique

    def returns(self, eid, window, scope):
        key = (eid,window,scope)
        if key in self._returns:
            return self._returns[key]
        event = self.events[eid]
        market = event.get('market_id')
        first = (self.local_keys if scope == 'local' else self.keys)[eid]
        base = self.audiences[eid]
        keys, calendar = self.calendars.get(market,([],{})) if scope == 'local' else (self.global_keys,self.global_calendar)
        offset = bisect_right(keys,first)
        if window in (3,5):
            chosen = keys[offset:offset+window]
            mature = len(chosen) == window
        else:
            limit = date.fromisoformat(first[0]) + timedelta(days=window)
            chosen = keys[offset:bisect_right(keys,(limit.isoformat(),'99'))]
            mature = self.today >= limit
        later = [i for k in chosen for i in calendar[k]]
        enough = coverage(event) and all(coverage(self.events[i]) for i in later)
        status = ('unclassified' if scope == 'local' and market is None else
                  'none' if not chosen else 'pending' if not mature else
                  'insufficient' if not enough else 'complete')
        if status == 'unclassified':
            later = []
        returned = base.intersection(set().union(*(self.audiences[i] for i in later)))
        row = {
            'event_id':eid,'market_id':market,'status':status,'base':len(base),
            'returned':len(returned),'rate':len(returned)/len(base) if base and status == 'complete' else None,
            'person_ids':sorted(returned),'event_ids':later,'opportunities':len(chosen) if later else 0,
            'start':first[0],'end':chosen[-1][0] if later else None
        }
        self._returns[key] = row
        return row

    def loyalty(self, ids, window, scope, detail=True):
        rows = [self.returns(eid,window,scope) for eid in ids]
        complete = [r for r in rows if r['status'] == 'complete']
        base = sum(r['base'] for r in complete)
        returned = sum(r['returned'] for r in complete)
        return {'window':window,'scope':scope,'base':base,'returned':returned,
                'rate':returned/base if base else None,'complete_events':len(complete),
                'status_counts':dict(Counter(r['status'] for r in rows)),
                'unit':'Partecipazioni confermate agli eventi iniziali con finestra completa',
                **({'rows':rows} if detail else {})}

    def cross_area(self, market=None):
        return [pid for pid, markets in self.local.items() if len(markets)>=2 and (market is None or market in markets)]

    def geographic_profile(self, pid):
        return [{'market_id':market,'visits':len(ids),'first':self.keys[ids[0]][0],'last':self.keys[ids[-1]][0]}
                for market,ids in self.local[pid].items()]

    def timeline(self, pid, settings):
        visits = self.visits[pid]
        seen = set()
        timeline = []
        positive = 0
        milestones = {1:'Prima presenza conosciuta',2:'Seconda presenza',3:'Terza presenza',5:'Quinta presenza',10:'Decima presenza'}
        blocks = {key:list(items) for key,items in groupby(visits, key=self.keys.__getitem__)}
        positions = {eid:n for n,eid in enumerate(visits,1)}
        for eid in visits:
            event = self.events[eid]
            group = blocks[self.keys[eid]]
            interval = range(positions[group[0]],positions[group[-1]]+1)
            tags = []
            if len(group)>1:
                reached = [name for n,name in milestones.items() if n in interval]
                if reached:
                    tags.append('Occasione condivisa, ordine indeterminato: '+', '.join(reached))
            elif positions[eid] in milestones:
                tags.append(milestones[positions[eid]])
            if settings['super_visits'] in interval:
                tags.append('Ingresso nei Super Fedeli')
            economic = price(event)
            if economic == 'positive':
                positive += 1
                if positive == settings['positive_visits']:
                    tags.append('Ingresso nei Frequentatori con valore positivo')
            for kind,value,label in (
                ('value',economic if economic != 'undefined' else None,'Primo evento gratuito' if economic == 'free' else 'Primo evento con valore attribuito positivo'),
                ('market',event.get('market_id'),'Prima presenza nel mercato'),
                ('format',event.get('format_id'),'Prima presenza nel format'),
            ):
                if value is not None and (kind,value) not in seen:
                    seen.add((kind,value))
                    tags.append(label)
                    if kind=='market' and sum(k=='market' for k,_ in seen)==2:
                        tags.append('Ingresso nei Partecipanti Cross-Area')
            timeline.append({'event':event,'milestones':tags,'occasion':self.keys[eid]})
        paths = self.path_pairs(visits, 'market_id')
        return {'timeline':timeline,'markets':self.geographic_profile(pid),'paths':paths,
                'cities':sorted({self.events[eid]['city_id'] for eid in visits if self.events[eid].get('city_id')}),
                'formats':sorted({self.events[eid]['format_id'] for eid in visits if self.events[eid].get('format_id')})}

    def path_pairs(self, visits, dimension):
        occasions = defaultdict(set)
        for eid in visits:
            value = self.events[eid].get(dimension)
            occasions[self.keys[eid]].add(value)
        pairs = []
        ordered = sorted(occasions)
        for start,end in zip(ordered,ordered[1:]):
            a,b = occasions[start],occasions[end]
            if len(a)==len(b)==1 and None not in a|b:
                pairs.append([next(iter(a)),next(iter(b))])
        return pairs

    def journey(self, ids, min_visits=0, max_visits=None, market=None):
        cohort = set(ids)
        transitions = defaultdict(set)
        qualified = set()
        counts = Counter()
        gaps = []
        first_formats, second_formats = defaultdict(set), defaultdict(set)
        for pid, visits in self.visits.items():
            if not visits or len(visits)<min_visits or (max_visits is not None and len(visits)>max_visits):
                continue
            history = self.local[pid].get(market,[]) if market is not None else visits
            if not history:
                continue
            keys = self.local_keys if market is not None else self.keys
            first_local_key = keys[history[0]]
            first = [eid for eid in history if keys[eid]==first_local_key]
            first_key = self.keys[first[0]]
            if not cohort.intersection(first):
                continue
            qualified.add(pid)
            for format_id in {self.events[eid].get('format_id') for eid in first} - {None}:
                first_formats[format_id].add(pid)
            counts['with_later_opportunity'] += bisect_right(self.global_keys,first_key)<len(self.global_keys)
            observed = [eid for eid in visits if self.keys[eid]>=first_key]
            for n in (2,3,5,10):
                counts[str(n)] += len(observed)>=n
            observed_markets = {self.events[eid].get('market_id') for eid in observed} - {None}
            counts['changed_market'] += len(observed_markets)>=2
            prices = {price(self.events[eid]) for eid in first}
            starts_free = prices == {'free'}
            if starts_free:
                counts['starts_free'] += 1
                if any(self.keys[eid]>first_key and price(self.events[eid])=='positive' for eid in visits):
                    counts['free_to_positive'] += 1
                    transitions['pricing','free','positive'].add(pid)
            follow = [eid for eid in visits if self.keys[eid]>first_key]
            if not follow:
                continue
            second_key = self.keys[follow[0]]
            second = [eid for eid in follow if self.keys[eid]==second_key]
            for format_id in {self.events[eid].get('format_id') for eid in second} - {None}:
                second_formats[format_id].add(pid)
            gaps.append((date.fromisoformat(second_key[0])-date.fromisoformat(first_key[0])).days)
            for dimension in ('event','format_id','market_id'):
                a,b = [{eid if dimension=='event' else self.events[eid].get(dimension) for eid in group} for group in (first,second)]
                if len(a)==len(b)==1 and None not in a|b:
                    transitions[dimension,next(iter(a)),next(iter(b))].add(pid)
        return {'base':len(qualified),'counts':dict(counts),'ordered_second':len(gaps),
                'first_formats':[{'id':fmt,'person_ids':sorted(pids)} for fmt,pids in sorted(first_formats.items(),key=lambda item:-len(item[1]))],
                'second_formats':[{'id':fmt,'person_ids':sorted(pids)} for fmt,pids in sorted(second_formats.items(),key=lambda item:-len(item[1]))],
                'observed_from':min((self.keys[eid][0] for eid in ids),default=None),
                'observed_to':self.today,'mean_days':mean(gaps) if gaps else None,'median_days':median(gaps) if gaps else None,
                'transitions':[{'dimension':dimension,'from':a,'to':b,'count':len(pids),'person_ids':sorted(pids)}
                               for (dimension,a,b),pids in sorted(transitions.items(),key=lambda item:(-len(item[1]),item[0]))]}

    def compare(self, a, b, scope, regular_visits=3, regular_days=365):
        subjects = set().union(*(self.audiences[eid] for eid in a+b))
        reached = {}
        for pid in subjects:
            visits = self.visits[pid]
            days = [date.fromisoformat(self.keys[eid][0]) for eid in visits]
            reached[pid] = next((self.keys[visits[i]] for i,day in enumerate(days)
                                 if i+1>=regular_visits and (day-days[i+1-regular_visits]).days<regular_days),None)

        def group(ids):
            result, people = self.metrics(ids)
            later_regular = {pid for eid in ids for pid in self.audiences[eid]
                             if reached[pid] and reached[pid]>self.keys[eid]}
            result.update(return_windows=[self.loyalty(ids,w,scope,False) for w in (3,5,30,90)],
                          event_ids=ids,person_ids=sorted(people),become_regular=len(later_regular))
            return result,people
        left,p1 = group(a)
        right,p2 = group(b)
        both = p1&p2
        return {'a':left,'b':right,'common':len(both),'person_ids':sorted(both),
                'a_share':len(both)/len(p1) if p1 else None,'b_share':len(both)/len(p2) if p2 else None,
                'union_share':len(both)/len(p1|p2) if p1|p2 else None,'union':len(p1|p2)}
