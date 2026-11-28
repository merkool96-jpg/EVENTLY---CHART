"""Structured event geography and reversible classification changes."""
import json
import secrets
import sqlite3
from datetime import time
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, field_validator

from .crm import normalized

Kind = Literal['market', 'region', 'city', 'venue', 'format', 'edition']
KINDS = ('market', 'region', 'city', 'venue', 'format', 'edition')
FIELDS = (*[kind + '_id' for kind in KINDS], 'start_time', 'occurrence', 'attendance_coverage', 'entry_mode')


def upgrade(path):
    with sqlite3.connect(path) as c:
        c.execute('PRAGMA foreign_keys=ON')
        c.execute('BEGIN IMMEDIATE')
        if c.execute('PRAGMA user_version').fetchone()[0] == 6:
            return
        c.execute("""CREATE TABLE geo_catalog(
            id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
            normalized TEXT NOT NULL, UNIQUE(kind, normalized))""")
        references = ','.join(f'{kind}_id INTEGER REFERENCES geo_catalog(id)' for kind in KINDS)
        c.execute(f"""CREATE TABLE geo_events(
            event_id INTEGER PRIMARY KEY REFERENCES events(id), {references},
            start_time TEXT, occurrence TEXT CHECK(occurrence IN ('held','planned','cancelled')),
            attendance_coverage TEXT CHECK(attendance_coverage IN ('complete','incomplete','unknown')),
            revision INTEGER NOT NULL)""")
        c.execute('CREATE INDEX geo_events_market_idx ON geo_events(market_id)')
        c.execute("""CREATE TABLE geo_changes(
            token TEXT PRIMARY KEY, changes TEXT NOT NULL, state TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""")
        c.execute('CREATE TABLE geo_preferences(key TEXT PRIMARY KEY, value TEXT NOT NULL)')
        c.execute('PRAGMA user_version=6')
        if c.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or c.execute('PRAGMA foreign_key_check').fetchall():
            raise RuntimeError('Verifica schema 6 non riuscita')


class CatalogEntry(BaseModel):
    name: str = Field(min_length=1, max_length=120)

    @field_validator('name')
    @classmethod
    def clean(cls, value):
        if not normalized(value):
            raise ValueError('Nome obbligatorio')
        return value.strip()


class Assignment(BaseModel):
    market_id: int | None = None
    region_id: int | None = None
    city_id: int | None = None
    venue_id: int | None = None
    format_id: int | None = None
    edition_id: int | None = None
    start_time: time | None = None
    occurrence: Literal['held', 'planned', 'cancelled'] | None = None
    entry_mode: Literal['free', 'paid', 'mixed'] | None = None
    attendance_coverage: Literal['complete', 'incomplete', 'unknown'] | None = None

    @field_validator('start_time')
    @classmethod
    def local_time(cls, value):
        if value and (value.tzinfo is not None or value.microsecond):
            raise ValueError('Usa un orario locale, senza fuso né frazioni di secondo')
        return value


class Batch(BaseModel):
    event_ids: list[int] = Field(min_length=1, max_length=10000)
    assignment: Assignment


def catalog(c):
    return [dict(row) for row in c.execute('SELECT id,kind,name FROM geo_catalog ORDER BY kind,name COLLATE NOCASE,id')]


def save_entry(c, kind, entry, entry_id=None):
    key = normalized(entry.name)
    if c.execute('SELECT 1 FROM geo_catalog WHERE kind=? AND normalized=? AND id!=?', (kind,key,entry_id or 0)).fetchone():
        raise HTTPException(409, 'Esiste già una classificazione equivalente')
    token = None
    if entry_id is None:
        entry_id = c.execute('INSERT INTO geo_catalog(kind,name,normalized) VALUES(?,?,?)', (kind,entry.name,key)).lastrowid
    else:
        row = c.execute('SELECT name FROM geo_catalog WHERE id=? AND kind=?', (entry_id,kind)).fetchone()
        if row is None:
            raise HTTPException(404, 'Classificazione non trovata')
        c.execute('UPDATE geo_catalog SET name=?,normalized=? WHERE id=?', (entry.name,key,entry_id))
        change = {'id':entry_id,'kind':kind,'before':row['name'],'after':entry.name}
        token = secrets.token_urlsafe(24)
        c.execute("INSERT INTO geo_changes(token,changes,state) VALUES(?,?,'catalog')", (token,json.dumps(change)))
    return {'id':entry_id,'token':token}


def preview(c, body, allow_unchanged=False):
    patch = body.assignment.model_dump(mode='json',exclude_unset=True)
    if not patch and not allow_unchanged:
        raise HTTPException(422, 'Modifica almeno un campo')
    kinds = {row['id']:row['kind'] for row in catalog(c)}
    for kind in KINDS:
        value = patch.get(kind + '_id')
        if value is not None and kinds.get(value) != kind:
            raise HTTPException(422, 'Classificazione inesistente o di tipo errato')
    events = {row['id']:row['name'] for row in c.execute('SELECT id,name FROM events')}
    assignments = {row['event_id']:dict(row) for row in c.execute('SELECT * FROM geo_events')}
    changes = []
    for eid in dict.fromkeys(body.event_ids):
        if eid not in events:
            raise HTTPException(404, 'Evento non trovato')
        before = assignments.get(eid, {'event_id':eid, **dict.fromkeys(FIELDS), 'revision':0})
        after = {**before, **patch}
        if before != after:
            after['revision'] += 1
            changes.append({'name':events[eid],'before':before,'after':after})
    if not changes:
        if allow_unchanged:
            return None
        raise HTTPException(422, 'Nessuna modifica da applicare')
    token = secrets.token_urlsafe(24)
    c.execute("INSERT INTO geo_changes(token,changes,state) VALUES(?,?,'preview')", (token,json.dumps(changes)))
    return {'token':token,'changes':changes}


def apply(c, token, undo=False):
    row = c.execute('SELECT * FROM geo_changes WHERE token=?', (token,)).fetchone()
    if undo and row and row['state']=='catalog':
        change = json.loads(row['changes'])
        current_entry = c.execute('SELECT name FROM geo_catalog WHERE id=?',(change['id'],)).fetchone()
        newer = c.execute("SELECT 1 FROM geo_changes WHERE state IN ('catalog','catalog_undone') AND rowid > (SELECT rowid FROM geo_changes WHERE token=?) AND json_extract(changes,'$.id')=?",
                          (token,change['id'])).fetchone()
        duplicate = c.execute('SELECT 1 FROM geo_catalog WHERE kind=? AND normalized=? AND id!=?',
                              (change['kind'],normalized(change['before']),change['id'])).fetchone()
        if newer or duplicate or not current_entry or current_entry['name']!=change['after']:
            raise HTTPException(409,'La voce del catalogo è cambiata')
        c.execute('UPDATE geo_catalog SET name=?,normalized=? WHERE id=?',
                  (change['before'],normalized(change['before']),change['id']))
        c.execute("UPDATE geo_changes SET state='catalog_undone' WHERE token=?",(token,))
        return {'ok':True}
    expected = 'applied' if undo else 'preview'
    if not row or row['state'] != expected:
        raise HTTPException(409, 'Operazione non disponibile')
    assignments = {item['event_id']:dict(item) for item in c.execute('SELECT * FROM geo_events')}
    target, source = ('before','after') if undo else ('after','before')
    for change in json.loads(row['changes']):
        before = {'entry_mode':None, **change[source]}
        eid = before['event_id']
        current_row = assignments.get(eid, {'event_id':eid, **dict.fromkeys(FIELDS), 'revision':0})
        if current_row != before:
            raise HTTPException(409, 'Classificazione cambiata. Riapri l’anteprima')
        values = {'entry_mode':None, **change[target], 'revision':before['revision'] + 1}
        columns = tuple(values)
        c.execute(
            f"INSERT INTO geo_events({','.join(columns)}) VALUES({','.join('?' for _ in columns)}) "
            f"ON CONFLICT(event_id) DO UPDATE SET {','.join(k+'=excluded.'+k for k in columns if k!='event_id')}",
            tuple(values.values()),
        )
    c.execute('UPDATE geo_changes SET state=? WHERE token=?', ('undone' if undo else 'applied',token))
    return {'ok':True}


def attach(c, events):
    if not c.execute("SELECT 1 FROM sqlite_master WHERE name='geo_events'").fetchone():
        return
    for row in c.execute('SELECT * FROM geo_events'):
        if row['event_id'] in events:
            events[row['event_id']].update({key:row[key] for key in FIELDS if key in row.keys()})
