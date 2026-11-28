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
