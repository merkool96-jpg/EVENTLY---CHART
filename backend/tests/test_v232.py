from datetime import date
import sqlite3

from backend.analytics_trust import acquisition, behavior, markets, second_visit
from backend.intelligence import History
from backend.migrations import migrate


def scenario():
    events={i:{'id':i,'name':'Evento sintetico '+str(i),'date':day,'market_id':market,
               'format_id':fmt,'entry_mode':entry,'attendance_coverage':'complete',
               'participant_value_cents':2000}
            for i,(day,market,fmt,entry) in enumerate([
                ('2025-01-01',1,10,'free'),('2025-01-01',1,10,'free'),
                ('2025-01-02',2,11,'paid'),('2025-01-03',1,11,'free'),
                ('2025-01-04',1,11,'paid'),('2025-01-05',1,10,'free'),
                ('2025-01-06',1,None,'mixed')],1)}
    people=[{'id':pid,'event_data':{eid:{'confirmed':True} for eid in visits}}
            for pid,visits in [(1,[1,2,3,4,5,6]),(2,[1]),(3,[3,4]),(4,[7])]]
    return people,events,{pid:pid for pid in range(1,5)}


def test_audit_reconciles_admissions_and_followup():
    report=scenario()
    h=History(None,date(2025,2,1),report)
    a=acquisition(h,[1,2,4],'global',1)
    rows={row['id']:row for row in a['rows']}
    assert rows[1]['segments']['ambiguous']['person_ids']==[1]
    assert rows[1]['segments']['new']['person_ids']==[2]
    assert rows[4]['segments']['known']['person_ids']==[1,3]
    assert acquisition(h,[4],'local',1)['groups']['new']['person_ids']==[3]
    assert all(row['total']==sum(g['count'] for g in row['segments'].values()) for row in rows.values())
    r=second_visit(h,[1,2],None,3)
    assert r['eligible']['person_ids']==[1,2] and r['returned']['person_ids']==[1] and r['rate']==.5
    assert r['months'][0]['observation_events']==[3,4,5]
    local=second_visit(h,[1,2],1,3)
    assert local['months'][0]['observation_events']==[4,5,6]
    assert second_visit(History(None,date(2025,1,3),report),[1],None,3)['states']['pending']['count']==2
    report[1][4]['attendance_coverage']='incomplete'
    r=second_visit(History(None,date(2025,2,1),report),[1],None,3)
    assert r['rate'] is None and r['states']['insufficient']['count']==2


def test_formats_and_markets_use_ids_and_structured_entry():
    h=History(None,date(2025,2,1),scenario())
    b=behavior(h,list(h.events),10,11,None,1,None,False,set())
    assert {key:row['person_ids'] for key,row in b['groups'].items()}=={
        'aperitivo':[2],'club':[3],'both':[1],'other':[4]}
    forward, reverse=b['transitions']
    assert forward['eligible']['person_ids']==[1,2] and forward['returned']['person_ids']==[1]
    assert reverse['returned']['person_ids']==[1]
    assert behavior(h,[1],10,11,1,1,'paid',False,set())['people']['count']==0
    assert behavior(h,[4],10,11,1,1,'paid',False,set())['people']['count']==0
    assert markets(h,list(h.events),[1,2],None)['shared']['person_ids']==[1,3]


def test_schema_7_preserves_unknown_entry_and_preexisting_audit(tmp_path):
    path=tmp_path/'sample.db'
    migrate(path,6)
    with sqlite3.connect(path) as c:
        c.execute("INSERT INTO events(id,name,date,participant_value_cents) VALUES(1,'Sintetico','2025-01-01',2000)")
        c.execute("INSERT INTO geo_events(event_id,attendance_coverage,revision) VALUES(1,'complete',1)")
    migrate(path)
    with sqlite3.connect(path) as c:
        assert c.execute('PRAGMA user_version').fetchone()[0]==7
        assert c.execute('SELECT entry_mode FROM geo_events').fetchone()[0] is None
        assert c.execute('SELECT participant_value_cents FROM events').fetchone()[0]==2000
    assert list((tmp_path/'backups').glob('*.db'))


def test_market_union_100_plus_80_with_twenty_shared():
    _, events, _ = scenario()
    events = {1:events[1],3:events[3]}
    individuals = [{'id':pid,'event_data':{eid:{'confirmed':True} for eid in visits}}
                   for pid,visits in [(i,[1] if i<=80 else [1,3] if i<=100 else [3]) for i in range(1,161)]]
    h = History(None,date(2025,2,1),(individuals,events,{i:i for i in range(1,161)}))
    result = markets(h,[1,3],[1,2],None)
    assert [row['audience']['count'] for row in result['markets']]==[100,80]
    assert result['people']['count']==160
    assert result['shared']['person_ids']==list(range(81,101))
    assert sum(row['count'] for row in result['overlap'])==160
