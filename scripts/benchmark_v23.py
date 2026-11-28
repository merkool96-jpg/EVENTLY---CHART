"""Measure V2.3 requests on isolated synthetic installations."""
from datetime import date, timedelta
from pathlib import Path
import json
import os
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter

from fastapi.testclient import TestClient


def sample(client, path, body=None):
    durations = []
    for _ in range(3):
        start = perf_counter()
        response = client.get(path) if body is None else client.post(path,json=body)
        durations.append(round((perf_counter()-start)*1000,2))
        response.raise_for_status()
    return {'median_ms':median(durations),'samples_ms':durations}


def main():
    with TemporaryDirectory(prefix='evently-v23-benchmark-') as folder:
        os.environ['EVENTLY_DB'] = str(Path(folder)/'startup.db')
        import importlib
        module = importlib.import_module('backend.app')
        client = TestClient(module.app)
        output = []
        for size in (2000,10000):
            module.DB = str(Path(folder)/f'{size}.db')
            module.init()
            start = date(2025,1,1)
            with module.db(True) as c:
                c.executemany('INSERT INTO geo_catalog(id,kind,name,normalized) VALUES(?,?,?,?)',
                              [(1,'market','Milano','milano'),(2,'market','Sicilia','sicilia'),
                               (3,'format','Sintetico A','sintetico a'),(4,'format','Sintetico B','sintetico b')])
                c.executemany('INSERT INTO events(id,name,date,participant_value_cents) VALUES(?,?,?,?)',
                              [(i,f'Evento sintetico {i}',str(start+timedelta(days=i*7)),0 if i%2 else 2000)
                               for i in range(1,25)])
                c.executemany("INSERT INTO geo_events(event_id,market_id,format_id,occurrence,attendance_coverage,revision) VALUES(?,?,?,'held','complete',1)",
                              [(i,1+i%2,3+i%4//2) for i in range(1,25)])
                c.executemany('INSERT INTO people(id,name,email) VALUES(?,?,?)',
                              [(i,f'Profilo sintetico {i}',f'p{i}@example.test') for i in range(1,size+1)])
                c.executemany("INSERT INTO attendance(event_id,person_id,status) VALUES(?,?,'confirmed')",
                              [(1+(i*17+n*5)%24,i) for i in range(1,size+1) for n in range(6)])
            overview = client.get('/api/v23/overview').json()
            encoded = {'filters':{'person_ids':overview['cross_ids']}}
            paths = {
                'overview_legacy':'/api/dashboard',
                'overview_total':'/api/v23/overview','overview_milano':'/api/v23/overview?market_id=1',
                'overview_sicilia':'/api/v23/overview?market_id=2','journey_profile':'/api/v23/journey/1',
                'journey_cohort':'/api/v23/journey?market_id=1','loyalty_global_3':'/api/v23/loyalty?window=3',
                'loyalty_local_5':'/api/v23/loyalty?window=5&scope=local',
                'comparison':'/api/v23/compare?dimension=market&a=1&b=2',
                'insights':'/api/v23/insights?start=2025-02-01&end=2025-05-01',
                'report_xlsx':'/api/v23/report?market_id=1',
            }
            measured = {name:sample(client,path) for name,path in paths.items()}
            measured['people_page'] = sample(client,'/api/v2/people/query',encoded)
            measured['csv'] = sample(client,'/api/v22/export',{**encoded,'format':'csv'})
            measured['xlsx'] = sample(client,'/api/v22/export',{**encoded,'format':'xlsx'})
            output.append({'profiles':size,'events':24,'visits':size*6,'cross_area':overview['cross_area'],'requests':measured})
        print(json.dumps({'method':'Three sequential FastAPI TestClient requests per endpoint, milliseconds, synthetic local SQLite, includes serialization, excludes network and browser','results':output},indent=2))


if __name__=='__main__':
    main()
