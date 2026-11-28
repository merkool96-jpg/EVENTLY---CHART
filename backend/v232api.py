"""Analytics and reporting use the same reconciled result model."""
import csv
from datetime import date, datetime
from io import StringIO
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import Query
from fastapi.responses import Response

from .analytics_trust import acquisition, behavior, established, geographic_quality, markets, second_visit
from .geography import catalog
from .exporting import safe_text
from .intelligence import History
from .v23api import check_period

View = Literal['acquisition','retention','behavior','markets']


def register(app,db):
    @app.get('/api/v232/analytics/{view}')
    def analytics(view:View, market_id:int|None=None, start:date|None=None, end:date|None=None,
                  scope:Literal['global','local']='global', window:Literal['3','5']='3',
                  page:int=Query(1,ge=1), order:Literal['asc','desc']='desc',
                  aperitivo:int|None=None, club:int|None=None, min_visits:int=Query(1,ge=1),
                  entry:Literal['free','paid','mixed','unknown']|None=None,
                  vip:bool=False, tags:list[int]=Query(default=[]), report:bool=False):
        check_period(start,end)
        with db() as c:
            entries = catalog(c)
            history = History(c,datetime.now(ZoneInfo('Europe/Rome')).date())
        event_ids = history.cohort(market_id,start,end)
        areas = [item['id'] for item in entries if item['kind']=='market']
        formats = {item['name'].casefold():item['id'] for item in entries if item['kind']=='format'}
        if view=='acquisition':
            data=acquisition(history,event_ids,scope,page,order)
        elif view=='retention':
            shown=[market_id] if market_id is not None else [None,*areas]
            data={'series':[second_visit(history,history.cohort(mid,start,end),mid,int(window)) for mid in shown],
                  'established':established(history,market_id,end)}
        elif view=='behavior':
            data=behavior(history,event_ids,aperitivo or formats.get('aperitivo'),club or formats.get('club'),
                          market_id,min_visits,entry,vip,set(tags))
        else:
            event_ids=history.cohort(None,start,end)
            market_id=None
            data=markets(history,event_ids,areas,end)
        result={**data,'quality':geographic_quality(history,event_ids),'context':{
            'market_id':market_id,'start':start,'end':end,'reference':history.today,'observation_until':history.today}}
        if not report:
            return result
        output=StringIO()
        writer=csv.writer(output,delimiter=';')
        writer.writerow(['Indicatore','Valore'])
        def write(value,path):
            if isinstance(value,dict):
                for key,item in value.items():
                    if key!='person_ids':
                        write(item,[*path,key])
            elif isinstance(value,list):
                for index,item in enumerate(value,1):
                    write(item,[*path,str(index)])
            else:
                writer.writerow(['/'.join(path),safe_text(value) if isinstance(value,str) else value])
        write(result,[])
        return Response('\ufeff'+output.getvalue(),media_type='text/csv',
                        headers={'Content-Disposition':f'attachment; filename="EVENTLY-{view}.csv"'})
