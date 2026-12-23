from browser_env import BASE
"""Viewer interaction against isolated SQLite files; does not change demo records."""
import sys,json,sqlite3,tempfile
from contextlib import closing
from pathlib import Path
from threading import RLock
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from backend.app.database.inspector import DatabaseInspector,TABLES
from backend.app.database.schema import apply_schema

with tempfile.TemporaryDirectory(prefix='gridsense-explorer-') as directory:
    base=Path(directory)
    operations=base/'operations.sqlite';sessions=base/'sessions.sqlite'
    records={f'C-{i:03}':{'id':f'C-{i:03}','type':'Low voltage','village':'Village A','status':'Unverified','updated_at':'2026-12-22'} for i in range(1,26)}
    def save():
        with closing(sqlite3.connect(operations)) as db, db:
            db.execute("INSERT OR REPLACE INTO operations_state VALUES (1,?,'2026-12-22')",(json.dumps({'complaints':records}),))
    for name,path in [('operations',operations),('sessions',sessions)]:
        with closing(sqlite3.connect(path)) as db:apply_schema(db,name)
    save()
    with closing(sqlite3.connect(sessions)) as db, db:db.execute("INSERT INTO sessions VALUES ('DO-NOT-EXPOSE-HASH','private-user','2026-12-23')")
    sources={key:(None,None,RLock()) for key in TABLES};sources.update({'operations':(None,operations,RLock()),'sessions':(None,sessions,RLock())})
    inspector=DatabaseInspector(sources)
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':1000})
        errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
        page.route('**/api/auth/me',lambda route:route.fulfill(json={'id':'USR-admin','role':'admin','masked_name':'A***'}))
        page.route('**/api/workspace',lambda route:route.fulfill(json={'modules':[[] for _ in range(14)],'versions':{}}))
        def storage(route):
            from urllib.parse import urlparse,parse_qs
            parsed=urlparse(route.request.url);parts=parsed.path.split('/');query=parse_qs(parsed.query)
            if len(parts)==4:value=inspector.catalog()
            else:value=inspector.sample(parts[4],parts[5],int(query.get('offset',['0'])[0]),int(query.get('limit',['20'])[0]))
            route.fulfill(json=value)
        page.route('**/api/admin/storage**',storage)
        page.goto(BASE + '/#admin')
        page.get_by_role('button',name='Database explorer',exact=True).first.click()
        dialog=page.get_by_role('dialog',name='Database explorer',exact=True)
        expect(dialog.get_by_role('heading',name='How GridSense stores data')).to_be_visible()
        expect(dialog.get_by_role('status')).to_contain_text('25 stored records')
        expect(dialog.get_by_role('cell',name='C-025',exact=True)).to_be_visible()
        dialog.get_by_role('button',name='Next records',exact=True).click()
        expect(dialog.get_by_role('cell',name='C-001',exact=True)).to_be_visible()
        dialog.get_by_role('button',name='Previous records',exact=True).click()
        records['C-NEW']={'id':'C-NEW','type':'Low voltage','status':'Unverified','updated_at':'2026-12-23'};save()
        expect(dialog.get_by_role('status')).to_contain_text('26 stored records',timeout=15000)
        expect(dialog.get_by_role('cell',name='C-NEW',exact=True)).to_be_visible()
        dialog.get_by_role('button',name='sessions.sqlite',exact=False).click()
        expect(dialog.get_by_text('Authentication records are private.',exact=False)).to_be_visible()
        assert 'DO-NOT-EXPOSE-HASH' not in dialog.inner_text()
        assert 'private-user' not in dialog.inner_text()
        assert not errors,errors
        print('PASS: read-only database explorer, SQLite commit refresh, pagination and hidden authentication contents')
        browser.close()
