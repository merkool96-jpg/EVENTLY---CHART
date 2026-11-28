"""Geographic catalog, event classification and intelligence endpoints."""
from datetime import date
import json
from typing import Literal

from fastapi import HTTPException, Query
from fastapi.responses import Response

from . import geography
from .community import settings
from .exporting import safe_text
from .crm import states
from .intelligence import History, coverage, price
from .strategic_insights import Rules, generate


Scope = Literal['global','local']
Dimension = Literal['event','market','region','city','venue','format','edition','pricing']


def preference(c, key, value=None):
    if value is not None:
        c.execute('INSERT INTO geo_preferences(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',(key,value))
        return value
    row = c.execute('SELECT value FROM geo_preferences WHERE key=?',(key,)).fetchone()
    return row['value'] if row else None


def check_period(start, end):
    if start and end and start>end:
        raise HTTPException(422,'Periodo invertito')


def register(app, db):
    @app.get('/api/v23/catalog')
    def catalog():
        with db() as c:
            return geography.catalog(c)

    @app.post('/api/v23/catalog/{kind}')
    def create_catalog(kind:geography.Kind, body:geography.CatalogEntry):
        with db(True) as c:
            return geography.save_entry(c,kind,body)

    @app.put('/api/v23/catalog/{kind}/{entry_id}')
    def rename_catalog(kind:geography.Kind, entry_id:int, body:geography.CatalogEntry):
        with db(True) as c:
            return geography.save_entry(c,kind,body,entry_id)

    @app.get('/api/v23/classification/history')
    def history():
        with db() as c:
            return [{**dict(row),'changes':json.loads(row['changes'])} for row in c.execute(
                "SELECT * FROM geo_changes WHERE state!='preview' ORDER BY rowid DESC LIMIT 30")]

    @app.post('/api/v23/classification/preview')
    def preview(body:geography.Batch):
        with db(True) as c:
            return geography.preview(c,body)

    @app.post('/api/v23/classification/{token}/confirm')
    def confirm(token:str):
        with db(True) as c:
            return geography.apply(c,token)

    @app.post('/api/v23/classification/{token}/undo')
    def undo(token:str):
        with db(True) as c:
            return geography.apply(c,token,True)

    @app.get('/api/v23/overview')
    def overview(market_id:int|None=None, start:date|None=None, end:date|None=None):
        check_period(start,end)
        with db() as c:
            h = History(c)
            ids = h.cohort(market_id,start,end)
            metrics,pids = h.metrics(ids)
            cross = sorted(pids.intersection(h.cross_area(market_id)))
            return {**metrics,'cross_area':len(cross),'cross_ids':cross,'market_id':market_id}

    @app.get('/api/v23/cross-area')
    def cross_area(market_id:int|None=None, page:int=Query(1,ge=1), start:date|None=None,end:date|None=None):
        check_period(start,end)
        with db() as c:
            h = History(c)
            scoped = h.cohort(market_id,start,end)
            cohort = set().union(*(h.audiences[eid] for eid in scoped))
            pids = [pid for pid in h.cross_area(market_id) if pid in cohort]
            rows = [{'id':pid,'name':h.people[pid]['name'],'markets':h.geographic_profile(pid),
                     'paths':h.path_pairs(h.visits[pid],'market_id')} for pid in pids[(page-1)*50:page*50]]
            unclassified = [eid for eid,event in h.events.items() if event.get('market_id') is None]
            incomplete = [eid for eid,event in h.events.items() if not coverage(event)]
            return {'count':len(pids),'rows':rows,'person_ids':sorted(pids),
                    'available_count':len(h.cross_area()),
                    'unclassified_event_ids':sorted(unclassified),
                    'incomplete_event_ids':sorted(incomplete),
                    'events_in_filter':len(scoped),'historical_events':len(h.events)}

    @app.get('/api/v23/journey/{pid}')
    def individual(pid:int):
        with db() as c:
            h = History(c)
            if pid not in h.membership:
                raise HTTPException(404,'Persona non trovata')
            pid = h.membership[pid]
            visible,_ = states(c,h.membership)
            awards = [{'id':r['id'],'event_id':r['event_id'],'date':r['data'].get('date'),'name':r['data'].get('name'),'status':r['data'].get('status')}
                      for r in visible.get(pid,[]) if r['kind']=='reward']
            return {**h.timeline(pid,settings(c)),'awards':sorted(awards,key=lambda r:r['date'] or '')}

    @app.get('/api/v23/journey')
    def journey(market_id:int|None=None,start:date|None=None,end:date|None=None,format_id:int|None=None,
                initial:int|None=None,pricing:Literal['free','positive','undefined']|None=None,
                min_visits:int=Query(0,ge=0),max_visits:int|None=Query(None,ge=0)):
        check_period(start,end)
        if max_visits is not None and min_visits>max_visits:
            raise HTTPException(422,'Limiti presenze invertiti')
        with db() as c:
            h = History(c)
            return h.journey(h.cohort(market_id,start,end,format_id,initial,pricing),min_visits,max_visits,market_id)

    @app.get('/api/v23/loyalty')
    def loyalty(market_id:int|None=None,start:date|None=None,end:date|None=None,
                window:Literal['3','5','30','60','90','180']='3',scope:Scope='global'):
        check_period(start,end)
        with db() as c:
            h = History(c)
            return h.loyalty(h.cohort(market_id,start,end),int(window),scope)

    @app.get('/api/v23/compare')
    def compare(dimension:Dimension,a:str,b:str,market_id:int|None=None,start:date|None=None,end:date|None=None,scope:Scope='global'):
        check_period(start,end)
        if dimension!='pricing':
            try:
                a,b = int(a),int(b)
            except ValueError:
                raise HTTPException(422,'Scegli due elementi da confrontare')
        with db() as c:
            h = History(c)
            ids = h.cohort(None if dimension=='market' else market_id,start,end)
            def pick(value):
                return [eid for eid in ids if (eid if dimension=='event' else price(h.events[eid]) if dimension=='pricing' else h.events[eid].get(dimension+'_id'))==value]
            config = settings(c)
            return h.compare(pick(a),pick(b),scope,config['regular_visits'],config['regular_days'])

    @app.get('/api/v23/insights/rules')
    def rules():
        with db() as c:
            return Rules.model_validate_json(preference(c,'rules') or '{}')

    @app.put('/api/v23/insights/rules')
    def update_rules(body:Rules):
        with db(True) as c:
            preference(c,'rules',body.model_dump_json())
        return body

    @app.put('/api/v23/insights/{code}')
    def update_insight(code:str,status:Literal['new','read','ignored','review']):
        if len(code)!=24 or any(ch not in '0123456789abcdef' for ch in code):
            raise HTTPException(422,'Insight non valido')
        with db(True) as c:
            preference(c,'insight:'+code,status)
        return {'ok':True}

    @app.get('/api/v23/insights')
    def insights(market_id:int|None=None,start:date|None=None,end:date|None=None):
        check_period(start,end)
        with db() as c:
            h = History(c)
            config = Rules.model_validate_json(preference(c,'rules') or '{}')
            preferences = {r['key'][8:]:r['value'] for r in c.execute("SELECT * FROM geo_preferences WHERE key LIKE 'insight:%'")}
            return generate(h,h.cohort(market_id,start,end),market_id,start,end,config,preferences)

    @app.get('/api/v23/report')
    def report(market_id:int|None=None,start:date|None=None,end:date|None=None):
        check_period(start,end)
        from io import BytesIO
        from openpyxl import Workbook
        with db() as c:
            h = History(c)
            ids = h.cohort(market_id,start,end)
            metrics,_ = h.metrics(ids)
            windows = [(scope,h.loyalty(ids,n,scope,False)) for scope in ('global','local') for n in (3,5,30,60,90,180)]
            market_name = next((r['name'] for r in geography.catalog(c) if r['id']==market_id),'Totale')
        book = Workbook(write_only=True)
        sheet = book.create_sheet('Riepilogo')
        sheet.append(['Mercato',safe_text(market_name),'Inizio',str(start or ''),'Fine',str(end or '')])
        for key,value in metrics.items():
            sheet.append([key,value])
        sheet = book.create_sheet('Ritorno')
        sheet.append(['Ambito','Finestra','Unità','Tornati','Base','Quota','Stati'])
        for scope,row in windows:
            sheet.append([scope,row['window'],row['unit'],row['returned'],row['base'],row['rate'],json.dumps(row['status_counts'])])
        output = BytesIO()
        book.save(output)
        return Response(output.getvalue(),media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        headers={'Content-Disposition':'attachment; filename="EVENTLY-analisi-geografica.xlsx"'})
