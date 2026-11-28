from contextlib import closing
from datetime import date
import sqlite3

from backend.migrations import migrate
from backend.geography import Assignment, Batch, CatalogEntry, apply, preview, save_entry
from backend.intelligence import History


def test_geography_and_loyalty(tmp_path):
    path = tmp_path / 'synthetic.db'
    migrate(path, 5)
    with closing(sqlite3.connect(path)) as c:
        c.execute("INSERT INTO people(id,name) VALUES(1,'Profilo sintetico')")
        c.executemany("INSERT INTO events(id,name,date) VALUES(?, 'Evento sintetico', ?)",
                      [(i,f'2025-10-{i:02d}') for i in range(1,8)])
        c.executemany("INSERT INTO attendance(event_id,person_id,status) VALUES(?,1,'confirmed')", [(1,),(2,)])
        c.commit()
    migrate(path)
    with closing(sqlite3.connect(path)) as c:
        c.row_factory = sqlite3.Row
        m1 = save_entry(c,'market',CatalogEntry(name='Milano'))['id']
        m2 = save_entry(c,'market',CatalogEntry(name='Sicilia'))['id']
        one = preview(c,Batch(event_ids=[1,3,4,5,6,7],assignment=Assignment(market_id=m1,attendance_coverage='complete')))
        two = preview(c,Batch(event_ids=[2],assignment=Assignment(market_id=m2,attendance_coverage='complete')))
        apply(c,one['token'])
        apply(c,two['token'])
        h = History(c,date(2026,1,1))
        assert h.metrics(h.cohort())[0]['people'] == 1
        assert h.metrics([2])[0]['new_market'] == 1
        assert h.metrics([2])[0]['new_global'] == 0
        assert h.cross_area() == [1]
        assert h.returns(1,3,'global')['rate'] == 1
        assert h.returns(1,5,'local')['rate'] == 0
        assert h.returns(5,3,'global')['status'] == 'pending'
        apply(c,two['token'],undo=True)
        h = History(c,date(2026,1,1))
        assert h.cross_area() == []
        assert h.returns(1,3,'global')['status'] == 'insufficient'
        assert h.metrics(h.cohort())[0]['unclassified_attendance'] == 1


def test_geographic_ui_api_and_cohorts(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    import importlib
    module = importlib.import_module('backend.app')
    path = tmp_path / 'cohorts.db'
    monkeypatch.setattr(module,'DB',str(path))
    migrate(path)
    client = TestClient(module.app)
    milano = client.post('/api/v23/catalog/market',json={'name':'Milano'}).json()['id']
    sicilia = client.post('/api/v23/catalog/market',json={'name':'Sicilia'}).json()['id']
    fmt = client.post('/api/v23/catalog/format',json={'name':'Format sintetico'}).json()['id']
    ids = []
    for day,cents in enumerate([0,2000,0,0,0,0,0],1):
        event = client.post('/api/events',json={'name':f'Evento sintetico {day}','date':f'2025-01-{day:02}','participant_value_cents':cents})
        ids.append(event.json()['id'])
    assignments = [
        (ids[0:1],milano), (ids[1:2],sicilia), (ids[2:6],milano)
    ]
    for events,market in assignments:
        draft = client.post('/api/v23/classification/preview',json={'event_ids':events,'assignment':{'market_id':market,'format_id':fmt,'occurrence':'held','attendance_coverage':'complete'}})
        assert draft.status_code==200,draft.text
        assert client.post('/api/v23/classification/'+draft.json()['token']+'/confirm').status_code==200
    assert client.post('/api/v23/classification/preview',json={'event_ids':[ids[0]],'assignment':{'city_id':milano}}).status_code==422
    with closing(sqlite3.connect(path)) as c:
        c.executemany('INSERT INTO people(id,name) VALUES(?,?)',[(i,f'Sintetico {i}') for i in range(1,161)])
        c.executemany("INSERT INTO attendance(event_id,person_id,status) VALUES(?,?,'confirmed')",
                      [(ids[0],i) for i in range(1,101)]+[(ids[1],i) for i in range(81,161)])
        c.execute("INSERT INTO attendance(event_id,person_id,status) VALUES(?,1,'confirmed')",(ids[-1],))
        c.commit()
    overall = client.get('/api/v23/overview').json()
    assert (overall['people'],overall['attendance'],overall['unclassified_attendance'])==(160,181,1)
    assert overall['cross_area']==20
    local = client.get(f'/api/v23/overview?market_id={sicilia}').json()
    assert (local['people'],local['new_global'],local['new_market'])==(80,60,80)
    result = client.get('/api/v23/loyalty?start=2025-01-01&end=2025-01-01&window=5').json()
    assert (result['base'],result['returned'],result['rate'])==(100,20,.2)
    local_result = client.get('/api/v23/loyalty?start=2025-01-01&end=2025-01-01&window=3&scope=local').json()
    assert (local_result['base'],local_result['returned'])==(100,0)
    overlap = client.get(f'/api/v23/compare?dimension=market&a={milano}&b={sicilia}').json()
    assert (overlap['common'],overlap['a_share'],overlap['b_share'],overlap['union_share'])==(20,.2,.25,.125)
    journey = client.get('/api/v23/journey?end=2025-01-01').json()
    assert journey['counts']['free_to_positive']==20
    assert 'pagante' not in str(journey)
    assert client.get('/api/v23/journey/81').json()['paths']==[[milano,sicilia]]
    drill = client.post('/api/v2/people/query',json={'filters':{'person_ids':overlap['person_ids']}})
    assert drill.json()['total']==20
    assert client.post('/api/v22/export/preview',json={'filters':{'person_ids':overlap['person_ids']}}).json()['count']==20
    assert client.get('/api/v23/report').content[:2]==b'PK'
    insight = next(row for row in client.get('/api/v23/insights').json() if row['kind']=='cross')
    assert client.put(f"/api/v23/insights/{insight['id']}?status=ignored").status_code==200
    changed = next(row for row in client.get('/api/v23/insights').json() if row['id']==insight['id'])
    assert changed['preference']=='ignored' and changed['person_ids']==insight['person_ids']
    with closing(sqlite3.connect(path)) as c:
        assert c.execute('SELECT count(*) FROM crm_records').fetchone()[0]==0
        c.execute('UPDATE events SET date=? WHERE id=?',('2025-01-01',ids[1]))
        c.commit()
    assert client.get('/api/v23/journey/81').json()['paths']==[]
    assert client.get('/api/v23/journey').json()['ordered_second']==1


def test_geography_undo_rejects_stale_batch_atomically(tmp_path):
    path = tmp_path / 'updates.db'
    migrate(path)
    with closing(sqlite3.connect(path)) as c:
        c.row_factory = sqlite3.Row
        c.executemany("INSERT INTO events(id,name,date) VALUES(?,'Sintetico','2025-07-01')",[(1,),(2,)])
        batch = preview(c,Batch(event_ids=[1,2],assignment=Assignment(attendance_coverage='complete')))
        apply(c,batch['token'])
        second = preview(c,Batch(event_ids=[2],assignment=Assignment(attendance_coverage='incomplete')))
        apply(c,second['token'])
        c.commit()
        from fastapi import HTTPException
        import pytest
        with pytest.raises(HTTPException), c:
            apply(c,batch['token'],undo=True)
        assert [row[0] for row in c.execute('SELECT attendance_coverage FROM geo_events ORDER BY event_id')]==['complete','incomplete']


def test_retroactive_import_merge_and_split_recompute(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    import importlib
    module=importlib.import_module('backend.app')
    path=tmp_path/'history.db'
    monkeypatch.setattr(module,'DB',str(path))
    migrate(path)
    client=TestClient(module.app)
    with module.db(True) as c:
        for market in ('Milano','Sicilia'):
            save_entry(c,'market',CatalogEntry(name=market))
        c.executemany('INSERT INTO events(id,name,date) VALUES(?,?,?)',
                      [(i,f'Evento {i}',f'2025-01-{i:02d}') for i in range(1,7)])
        for market,events in [(1,[1,2,3,4,5]),(2,[6])]:
            draft=preview(c,Batch(event_ids=events,assignment=Assignment(market_id=market,attendance_coverage='complete')))
            apply(c,draft['token'])
        c.executemany('INSERT INTO people(id,name,email) VALUES(?,?,?)',
                      [(1,'Sofia','example@example.test'),(2,'Sofia Test','example@example.test')])
        c.executemany("INSERT INTO attendance(event_id,person_id,status) VALUES(?,?,'confirmed')",
                      [(i,1) for i in range(2,6)]+[(6,2)])
    assert client.get('/api/v23/cross-area').json()['count']==0
    merged=client.post('/api/matches/decision',json={'a':1,'b':2,'action':'merge'})
    assert merged.status_code==200,merged.text
    assert client.get('/api/v23/cross-area').json()['count']==1
    with module.db() as c:
        link=c.execute('SELECT id FROM identity_links WHERE active=1').fetchone()[0]
    before=client.get('/api/v23/journey/1').json()
    assert before['timeline'][0]['event']['id']==2
    assert 'Quinta presenza' in before['timeline'][4]['milestones']
    assert client.post('/api/identity/links/'+str(link)+'/undo').status_code==200
    assert client.get('/api/v23/cross-area').json()['count']==0
    imported=client.post('/api/events/1/import',files={'file':('sintetico.csv',b'Nome completo,Email\nSofia,example@example.test\n')},data={'status':'confirmed'})
    assert imported.status_code==200,imported.text
    with module.db() as c:
        h=History(c)
        assert any(h.visits[pid][0]==1 for pid in h.audiences[1])


def test_calendar_and_recovery_use_held_verified_occasions(tmp_path):
    from backend.strategic_insights import Rules, generate
    path = tmp_path / 'calendar.db'
    migrate(path)
    with closing(sqlite3.connect(path)) as c:
        c.row_factory = sqlite3.Row
        area = save_entry(c,'market',CatalogEntry(name='Milano'))['id']
        foreign = save_entry(c,'market',CatalogEntry(name='Sicilia'))['id']
        c.execute("INSERT INTO people(id,name) VALUES(1,'Nome Sintetico')")
        c.executemany("INSERT INTO events(id,name,date,archived,include_analytics) VALUES(?,'Sintetico',?,?,?)",
                      [(1,'2025-01-01',0,1),(2,'2025-01-02',0,1),(3,'2025-01-03',0,1),
                       (4,'2025-01-03',0,1),(5,'2025-01-03',0,1),(6,'2025-01-04',1,1),
                       (7,'2025-01-05',0,1),(8,'2025-01-06',0,0),(9,'2025-01-07',0,1)])
        c.executemany("INSERT INTO attendance(event_id,person_id,status) VALUES(?,1,'confirmed')", [(i,) for i in (1,2,3)])
        for ids,assignment in [
            ([1,2,3,4,6,7,8,9],Assignment(market_id=area,occurrence='held',attendance_coverage='complete')),
            ([3],Assignment(start_time='12:00')),
            ([4],Assignment(start_time='18:00')),
            ([5],Assignment(market_id=foreign,occurrence='held',attendance_coverage='complete')),
            ([7],Assignment(occurrence='cancelled')),
            ([9],Assignment(occurrence='planned')),
        ]:
            apply(c,preview(c,Batch(event_ids=ids,assignment=assignment))['token'])
        h = History(c,date(2025,1,10))
        assert h.returns(3,3,'global')['event_ids']==[6]
        assert h.returns(3,3,'local')['event_ids']==[4,6]
        rules=Rules(loyal_visits=3,missed_occasions=2)
        start=date(2025,1,4)
        end=date(2025,1,10)
        late=generate(h,h.cohort(area,start,end),area,start,end,rules,{})
        assert all(i['kind']!='recovery' for i in late)
        start=date(2025,1,3)
        rows=generate(h,h.cohort(area,start,end),area,start,end,rules,{})
        recovery=next(row for row in rows if row['kind']=='recovery')
        assert (recovery['event_ids'],recovery['person_ids'])==([4,6],[1])
        c.execute("UPDATE geo_events SET attendance_coverage='incomplete' WHERE event_id=6")
        h = History(c,date(2025,1,10))
        assert all(i['kind']!='recovery' for i in generate(h,h.cohort(area,start,end),area,start,end,rules,{}))
        assert all(i['kind'] not in ('format_high','format_review') for i in rows)


def test_event_editor_updates_geography_atomically_and_keeps_legacy_data(tmp_path, monkeypatch):
    import importlib

    from fastapi.testclient import TestClient

    module = importlib.import_module('backend.app')
    path = tmp_path / 'editor.db'
    monkeypatch.setattr(module, 'DB', str(path))
    migrate(path)
    client = TestClient(module.app)
    milano = client.post('/api/v23/catalog/market', json={'name':'Milano'}).json()['id']
    sicilia = client.post('/api/v23/catalog/market', json={'name':'Sicilia'}).json()['id']
    fmt = client.post('/api/v23/catalog/format', json={'name':'Format sintetico'}).json()['id']
    payload = {'name':'Incontro sintetico','date':'2025-01-01','location':'Locale originale',
               'participant_value_cents':2000,'registration_complete':True}
    first = client.post('/api/events',json=payload).json()['id']
    second = client.post('/api/events',json={**payload,'date':'2025-01-02'}).json()['id']
    assert len(client.get('/api/v23/cross-area').json()['unclassified_event_ids'])==2
    for eid, market in [(first,milano),(second,sicilia)]:
        response=client.put(f'/api/events/{eid}',json={**payload,'date':f'2025-01-0{eid}',
                            'classification':{'market_id':market,'format_id':fmt,'attendance_coverage':'complete'}})
        assert response.status_code==200,response.text
    audit=client.get('/api/v23/classification/history').json()
    assert len(audit)==2
    rejected=client.put(f'/api/events/{first}',json={**payload,'location':'Modifica non valida',
                         'classification':{'market_id':fmt}})
    assert rejected.status_code==422
    event=next(row for row in client.get('/api/events').json() if row['id']==first)
    assert event['location']=='Locale originale' and event['participant_value_cents']==2000
    assert event['market_id']==milano and event['format_id']==fmt
    result=client.get('/api/v23/cross-area').json()
    assert result['count']==result['available_count']==0
    assert result['unclassified_event_ids']==result['incomplete_event_ids']==[]
    with module.db(True) as connection:
        connection.execute("INSERT INTO people(id,name) VALUES(1,'Nome Sintetico')")
        connection.executemany("INSERT INTO attendance(event_id,person_id,status) VALUES(?,1,'confirmed')",[(first,),(second,)])
    assert client.get('/api/v23/overview').json()['people']==1
    assert client.get('/api/v23/cross-area').json()['count']==1
    filtered=client.get('/api/v23/cross-area?start=2025-02-01').json()
    assert filtered['count']==0 and filtered['available_count']==1
    assert client.post(f"/api/v23/classification/{audit[-1]['token']}/undo").status_code==200
    assert client.get('/api/v23/cross-area').json()['unclassified_event_ids']==[first]
