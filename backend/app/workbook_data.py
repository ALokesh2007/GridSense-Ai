"""Bounded XLSX ingestion and exact, source-scoped evidence queries.

The supplied workbook stays separate from the older kVA demo. In particular,
kW/kVA ratios are never silently promoted to valid transformer utilization.
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import threading
import uuid
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone

from .database.schema import apply_schema
from .rag.ingestion import Chunk
from .database.connection import connect_sqlite
from .ml.forecasting import weather_prediction
from .ml.risk_prediction import capacity_risk
from .safety import mask_pii

NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
TABLES = {'feeders', 'transformers', 'consumers', 'complaints', 'faults', 'maintenance',
          'feeder_load_hourly_2025', 'transformer_load_hourly_2025', 'feeder_load_daily_2025',
          'transformer_load_daily_2025', 'weather_daily_2025', 'overload_alerts', 'locations', 'README'}
REQUIRED = {'feeders': {'feeder_id', 'city', 'rated_capacity_kw'},
            'transformers': {'transformer_id', 'feeder_id', 'rated_capacity_kva'},
            'consumers': {'consumer_id', 'service_number', 'feeder_id', 'transformer_id', 'locality'}}


def _column(ref):
    value = 0
    for char in re.match(r'[A-Z]+', ref).group():
        value = value * 26 + ord(char) - 64
    return value - 1


def workbook_rows(content):
    """Read cell references (including sparse rows), cached values, shared strings."""
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        entries = archive.infolist()
        if len(entries) > 3000 or sum(item.file_size for item in entries) > 450 * 1024 * 1024:
            raise ValueError('Expanded workbook exceeds the 450 MB limit')
        # Reject DTD/entity declarations before parsing any XML.
        for item in entries:
            if item.filename.endswith('.xml'):
                with archive.open(item) as stream:
                    if re.search(br'<!\s*(?:DOCTYPE|ENTITY)', stream.read(8192), re.I):
                        raise ValueError('XML declarations are not permitted')
        shared = []
        if 'xl/sharedStrings.xml' in archive.namelist():
            for _, element in ET.iterparse(archive.open('xl/sharedStrings.xml'), events=('end',)):
                if element.tag.endswith('}si'):
                    shared.append(''.join(element.itertext()))
                    element.clear()
        relationships = {row.get('Id'): row.get('Target') for row in ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))}
        sheets = ET.fromstring(archive.read('xl/workbook.xml')).find('s:sheets', NS)
        total = 0
        for sheet in sheets:
            name = sheet.get('name')
            if name not in TABLES:
                continue
            target = relationships[sheet.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')]
            path = target.lstrip('/') if target.startswith('/') else 'xl/' + target
            headers = None
            for _, element in ET.iterparse(archive.open(path), events=('end',)):
                if not element.tag.endswith('}row'):
                    continue
                values = {}
                for cell in element:
                    ref = cell.get('r', '')
                    if not re.match(r'^[A-Z]+\d+$', ref):
                        continue
                    value = cell.find('s:v', NS)
                    text = value.text if value is not None else ''.join(cell.itertext())
                    if cell.get('t') == 's':
                        text = shared[int(text)]
                    values[_column(ref)] = text
                row_number = int(element.get('r', '0'))
                if headers is None:
                    headers = [values.get(index, '') for index in range(max(values, default=-1) + 1)]
                    if name in REQUIRED and not REQUIRED[name] <= set(headers):
                        raise ValueError(f'Missing required columns in {name}')
                elif any(str(value or '').strip() for value in values.values()):
                    total += 1
                    if total > 500000:
                        raise ValueError('Workbook exceeds 500,000 data rows')
                    yield name, row_number, {header: values.get(index) for index, header in enumerate(headers) if header}
                element.clear()


def _number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


class WorkbookData:
    def __init__(self, path=None):
        self.path = Path(path) if path else None
        self.lock = threading.RLock()

    @property
    def active(self):
        return bool(self.path and self.path.is_file())

    def connect(self):
        return connect_sqlite(self.path)

    def import_bytes(self, content: bytes, filename: str):
        if not self.path:
            raise ValueError('Configure GRID_SENSE_WORKBOOK_DB before importing')
        if not content or len(content) > 25 * 1024 * 1024 or not content.startswith(b'PK'):
            raise ValueError('Supply an XLSX workbook up to 25 MB')
        self.path.parent.mkdir(parents=True, exist_ok=True)
        stage = self.path.with_suffix('.' + uuid.uuid4().hex + '.tmp')
        with self.lock:
            try:
                report = self._build(stage, content, filename)
                os.replace(stage, self.path)
                return report
            except (zipfile.BadZipFile, ET.ParseError, KeyError, IndexError, TypeError) as exc:
                raise ValueError('Workbook structure or cell values are invalid') from exc
            finally:
                stage.unlink(missing_ok=True)

    def _build(self, stage, content, filename):
        digest = hashlib.sha256(content).hexdigest()
        with closing(sqlite3.connect(stage)) as db:
            apply_schema(db, "workbook")
            counts, duplicate_ids = Counter(), Counter()
            seen, assets, consumers = set(), {}, []
            conflicts = []
            for sheet, row_num, row in workbook_rows(content):
                counts[sheet] += 1
                key = next((row.get(field) for field in ('complaint_id', 'consumer_id', 'fault_id', 'maintenance_id', 'alert_id') if row.get(field)), None)
                asset = row.get('transformer_id') or row.get('asset_id') or row.get('feeder_id')
                feeder = row.get('feeder_id')
                area = row.get('city') or row.get('city_name')
                at = row.get('timestamp') or row.get('reported_at') or row.get('planned_start') or row.get('date')
                if sheet in {'feeders', 'transformers'}:
                    key = asset
                    kind = 'feeder' if sheet == 'feeders' else 'transformer'
                    rating = _number(row.get('rated_capacity_kw') if kind == 'feeder' else row.get('rated_capacity_kva'))
                    if rating is None or rating <= 0:
                        conflicts.append({'sheet': sheet, 'row': row_num, 'reason': 'invalid_capacity', 'id': key})
                        continue
                    current = (kind, feeder, area, rating)
                    if key in assets and assets[key] != current:
                        raise ValueError(f'Conflicting asset register entries for {key}')
                    assets[key] = current
                    db.execute('INSERT OR IGNORE INTO assets VALUES (?,?,?,?,?,?,?)', (key, kind, feeder, area, rating, 'kW' if kind == 'feeder' else 'kVA', row_num))
                if key and (sheet, key) in seen:
                    duplicate_ids[sheet] += 1
                    continue
                if key:
                    seen.add((sheet, key))
                db.execute('INSERT INTO records VALUES (?,?,?,?,?,?,?,?)', (sheet, row_num, key, asset, feeder, area, at, json.dumps(row, ensure_ascii=False)))
                if sheet == 'consumers':
                    consumers.append((row, row_num))
                if sheet in {'feeder_load_hourly_2025', 'transformer_load_hourly_2025'}:
                    load = _number(row.get('load_kw'))
                    if load is None or load < 0 or not at:
                        raise ValueError(f'Invalid load at {sheet} row {row_num}')
                    try:
                        datetime.fromisoformat(at)
                        db.execute('INSERT INTO loads VALUES (?,?,?,?,?,?,?)', (asset, at, load, _number(row.get('rated_capacity_kw') or row.get('rated_capacity_kva')), _number(row.get('utilization_pct')), row_num, sheet))
                    except (ValueError, sqlite3.IntegrityError) as exc:
                        raise ValueError(f'Invalid or duplicate timestamp for {asset}, {sheet} row {row_num}') from exc
            if not set(REQUIRED) <= set(counts):
                raise ValueError('Workbook must contain feeders, transformers and consumers')
            for row, row_num in consumers:
                asset, feeder = assets.get(row['transformer_id']), assets.get(row['feeder_id'])
                valid = bool(asset and feeder and asset[1] == row['feeder_id'] and asset[2] == row.get('city'))
                state = 'source_consistent' if valid else 'mapping_conflict'
                try:
                    db.execute('INSERT INTO services VALUES (?,?,?,?,?,?,?,?)', (row['service_number'], row['consumer_id'], row['transformer_id'], row['feeder_id'], row.get('city'), row['locality'], row_num, state))
                except sqlite3.IntegrityError as exc:
                    raise ValueError('Duplicate service number; resolve the workbook mapping first') from exc
                if not valid:
                    conflicts.append({'sheet': 'consumers', 'row': row_num, 'reason': state, 'id': row['consumer_id']})
            # Asset register owns topology and area; report inconsistent event labels.
            conflict_count = len(conflicts)
            for sheet, row_num, asset_id, feeder, area in db.execute("SELECT sheet,row_num,asset,feeder,area FROM records WHERE sheet IN ('overload_alerts','complaints','faults','maintenance')"):
                asset = assets.get(asset_id)
                if not asset or (feeder and asset[1] != feeder) or (area and asset[2] != area):
                    conflict_count += 1
                    if len(conflicts) < 100:
                        conflicts.append({'sheet': sheet, 'row': row_num, 'reason': 'asset_register_disagreement', 'id': asset_id})
            load_count, earliest, latest = db.execute('SELECT COUNT(*),MIN(at),MAX(at) FROM loads').fetchone()
            report = {'source': Path(filename).name, 'sha256': digest, 'namespace': 'workbook', 'synthetic': True,
                      'imported_at': datetime.now(timezone.utc).isoformat(), 'rows_by_sheet': dict(counts),
                      'duplicate_ids_skipped': dict(duplicate_ids), 'assets': len(assets), 'services': len(consumers),
                      'hourly_readings': load_count, 'history_start': earliest, 'history_end': latest,
                      'mapping_conflict_count': conflict_count, 'issues': conflicts[:100],
                      'limitations': ['Transformer kW loads and kVA ratings need a verified power factor before calculating utilization or overload.',
                                      'All workbook records are historical synthetic data. Source status does not authorise restoration.']}
            db.execute('INSERT INTO metadata VALUES (?)', (json.dumps(report),))
            db.commit()
        return report

    def report(self):
        with self.lock:
            if not self.active:
                return {'active': False}
            with closing(self.connect()) as db:
                return {'active': True, **json.loads(db.execute('SELECT payload FROM metadata').fetchone()[0])}

    def service(self, service_number):
        with self.lock:
            if not self.active:
                return None
            with closing(self.connect()) as db:
                row = db.execute('SELECT * FROM services WHERE service=?', (service_number,)).fetchone()
                return dict(row) if row else None

    def areas(self):
        with self.lock:
            if not self.active:
                return {'items': [], 'active': False}
            with closing(self.connect()) as db:
                items = []
                for area, in db.execute('SELECT DISTINCT area FROM assets ORDER BY area'):
                    assets = [dict(row) for row in db.execute('SELECT * FROM assets WHERE area=? ORDER BY kind,id', (area,))]
                    services = db.execute('SELECT COUNT(*) FROM services WHERE area=?', (area,)).fetchone()[0]
                    conflicts = db.execute("SELECT COUNT(*) FROM services WHERE area=? AND mapping_status!='source_consistent'", (area,)).fetchone()[0]
                    reports = db.execute("SELECT COUNT(*) FROM records WHERE sheet='complaints' AND area=?", (area,)).fetchone()[0]
                    alerts = db.execute("SELECT COUNT(*) FROM records r JOIN assets a ON a.id=r.asset WHERE r.sheet='overload_alerts' AND a.area=?", (area,)).fetchone()[0]
                    items.append({'area': area, 'feeders': sum(asset['kind']=='feeder' for asset in assets),
                                  'transformers': sum(asset['kind']=='transformer' for asset in assets), 'services': services,
                                  'mapping_conflicts': conflicts, 'historical_complaints': reports, 'reported_overload_alerts': alerts, 'assets': assets})
                report = self.report()
                return {'items': items, 'active': True, 'synthetic': True, 'source': report['source'],
                        'hourly_readings': report['hourly_readings'], 'history_end': report['history_end']}

    def forecast(self, asset_id):
        """Predict daily peak kW from workbook history with a temporal holdout."""
        from datetime import timedelta
        import numpy as np
        from sklearn.linear_model import Ridge
        with self.lock:
            if not self.active:
                raise ValueError('Import a workbook first')
            with closing(self.connect()) as db:
                asset = db.execute('SELECT * FROM assets WHERE id=?', (asset_id,)).fetchone()
                if not asset:
                    raise ValueError('Unknown workbook asset')
                rows = db.execute('SELECT substr(at,1,10) AS day,MAX(kw) AS peak,COUNT(*) AS readings FROM loads WHERE asset=? GROUP BY day HAVING COUNT(*)>=20 ORDER BY day', (asset_id,)).fetchall()
                report = json.loads(db.execute('SELECT payload FROM metadata').fetchone()[0])
        if len(rows) < 60:
            raise ValueError('At least 60 complete daily peaks are required')
        dates = [datetime.fromisoformat(row['day']) for row in rows]
        origin = dates[0]
        def features(day):
            elapsed = (day-origin).days
            return [elapsed/365, math.sin(elapsed*2*math.pi/365),math.cos(elapsed*2*math.pi/365), int(day.weekday()>=5)]
        x = np.asarray([features(day) for day in dates]); y = np.asarray([row['peak'] for row in rows])
        holdout = 30
        fitted = Ridge(alpha=1.0).fit(x[:-holdout], y[:-holdout])
        errors = np.abs(y[-holdout:] - fitted.predict(x[-holdout:]))
        baseline = [float(np.mean(y[max(0,index-7):index])) for index in range(len(y)-holdout,len(y))]
        radius = float(np.quantile(errors,.90))
        model = Ridge(alpha=1.0).fit(x,y)
        future = [dates[-1]+timedelta(days=step) for step in range(1,31)]
        predicted = np.maximum(0,model.predict(np.asarray([features(day) for day in future])))
        values = [{'date':day.date().isoformat(),'peak_kw':round(float(value),2),'lower_kw':round(max(0,float(value)-radius),2),'upper_kw':round(float(value)+radius,2)} for day,value in zip(future,predicted)]
        capacity = asset['capacity']
        comparable = asset['unit'] == 'kW' and capacity is not None and capacity > 0
        horizons = []
        for label, days in [('24h', 1), ('7d', 7), ('30d', 30)]:
            window = predicted[:days]
            peak_index = int(np.argmax(window))
            peak = float(window[peak_index])
            first_overload = next((day['date'] for day, load in zip(values, window) if load >= capacity), None) if comparable else None
            horizons.append({
                'horizon': label, 'predicted_peak_kw': values[peak_index]['peak_kw'],
                'peak_date': values[peak_index]['date'], 'first_expected_overload': first_overload,
                'peak_utilization_pct': round(100 * peak / capacity, 2) if comparable else None,
                'risk': capacity_risk(peak, peak + radius, capacity, comparable),
            })
        return {'asset_id':asset_id,'area':asset['area'],'as_of':dates[-1].date().isoformat(),'unit':'kW','target':'daily peak load',
                'method':'Ridge regression with trend, annual seasonality and weekend features; final 30 days held out',
                'capacity':asset['capacity'],'capacity_unit':asset['unit'],'utilization_comparable':comparable,
                'holdout_mae_kw':round(float(np.mean(errors)),2),'recent_average_mae_kw':round(float(np.mean(np.abs(y[-holdout:]-baseline))),2),
                'uncertainty':'Bounds use the 90th percentile of absolute holdout errors; future coverage is not guaranteed.',
                'source': f'workbook:{report["sha256"][:12]}:loads:{asset_id}',
                'dataset_name': report['source'],
                'horizons': horizons,
                'values':values,'synthetic':True,'historical_simulation':True,'approval_required':True,
                'limitations':['Forecast starts after the workbook history, not the current date.','Transformer overload requires power factor and verified ratings.','No live weather or network state is connected.']}

    def weather(self, asset_id):
        with self.lock:
            if not self.active:
                return {'status': 'unavailable', 'reason': 'Import the workbook first.'}
            with closing(self.connect()) as db:
                asset = db.execute('SELECT area FROM assets WHERE id=?', (asset_id,)).fetchone()
                if not asset:
                    return {'status': 'unavailable', 'reason': 'Unknown workbook asset.'}
                report = json.loads(db.execute('SELECT payload FROM metadata').fetchone()[0])
                rows = []
                for record in db.execute("SELECT payload FROM records WHERE sheet='weather_daily_2025' ORDER BY at"):
                    row = json.loads(record['payload'])
                    if row['city'] in {asset['area'], 'ALL_CITIES_SYNTHETIC'}:
                        rows.append({'date': row['date'], **{key: _number(row.get(key))
                                    for key in ('temperature_max_c', 'temperature_min_c', 'rainfall_mm')}})
        source = f'workbook:{report["sha256"][:12]}:weather_daily_2025'
        result = weather_prediction(rows, source, asset['area'])
        result['coverage'] = 'Workbook weather observations are shared across sample cities.'
        return result

    def evidence(self, query, role):
        if role not in {'admin', 'planner', 'operator', 'staff', 'field_coordinator'}:
            return []
        with self.lock:
            if not self.active:
                return []
            with closing(self.connect()) as db:
                report = json.loads(db.execute('SELECT payload FROM metadata').fetchone()[0])
                ids = {value.upper() for value in re.findall(r'\b[FT]-\d{2}\b', query, re.I)}
                areas = {row[0] for row in db.execute('SELECT DISTINCT area FROM assets') if row[0] and row[0].casefold() in query.casefold()}
                selected = [dict(row) for row in db.execute('SELECT * FROM assets') if row['id'] in ids or (row['feeder'] in ids and not any(value.startswith('T-') for value in ids)) or (not ids and row['area'] in areas)]
                selected = selected[:26]
                def chunk(sheet, row, text, kind):
                    return Chunk(f'workbook:{report["sha256"][:12]}:{sheet}:{row}', report['source'], report['sha256'][:12], (report['history_end'] or '')[:10] or 'unknown', f'{sheet} row {row}', mask_pii(text), kind, 'historical-synthetic', False)
                out = [chunk('import', 0, f'Workbook source {report["source"]}, {report["assets"]} distinct assets; {report["hourly_readings"]} hourly readings through {report["history_end"]}. {report["mapping_conflict_count"]} mapping disagreements flagged. ' + ' '.join(report['limitations']), 'workbook-quality')]
                for asset in selected:
                    aid = asset['id']
                    out.append(chunk('feeders' if asset['kind'] == 'feeder' else 'transformers', asset['row_num'], f'Workbook asset {aid}; {asset["kind"]}, feeder {asset["feeder"]}, area {asset["area"]}; capacity {asset["capacity"]} {asset["unit"]}. This register owns the workbook topology; it is separate from the PS03 demonstration.', 'workbook-mapping'))
                    if role in {'admin', 'planner', 'operator'}:
                        stats = db.execute('SELECT COUNT(*),AVG(kw),MAX(kw),MAX(at) FROM (SELECT kw,at FROM loads WHERE asset=? ORDER BY at DESC LIMIT 168)', (aid,)).fetchone()
                        if stats[0]:
                            pct = f'Observed peak utilization {100*stats[2]/asset["capacity"]:.2f}%.' if asset['unit'] == 'kW' else 'Utilization is unverified: kW load cannot be divided by kVA rating without power factor.'
                            out.append(chunk('loads', aid, f'{aid}: last {stats[0]} recorded hours; mean {stats[1]:.2f} kW; peak {stats[2]:.2f} kW; latest timestamp {stats[3]}. {pct}', 'workbook-history'))
                        if ids and any(word in query.casefold() for word in ('forecast','predict')):
                            try:
                                forecast = self.forecast(aid)
                                out.append(chunk('forecast', aid, f'{aid} synthetic historical forecast from {forecast["as_of"]}: {json.dumps(forecast["horizons"])}. Holdout MAE {forecast["holdout_mae_kw"]} kW; recent-average baseline MAE {forecast["recent_average_mae_kw"]} kW. {forecast["uncertainty"]} ' + ' '.join(forecast['limitations']), 'workbook-forecast'))
                            except ValueError:
                                pass
                    sheets = ('overload_alerts','faults','maintenance') if role == 'operator' else ('overload_alerts','faults','maintenance','complaints')
                    for sheet in sheets:
                        for record in db.execute('SELECT * FROM records WHERE sheet=? AND asset=? ORDER BY at DESC LIMIT 3', (sheet, aid)):
                            data = json.loads(record['payload'])
                            data.pop('consumer_id', None)
                            out.append(chunk(sheet, record['row_num'], f'{aid} source record: {json.dumps(data,ensure_ascii=False)}. Register area {asset["area"]}; record area {record["area"]}; area agreement {record["area"] == asset["area"]}. Historical report only; no confirmed current outage or restoration.', 'workbook-' + sheet))
                return out


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('file')
    parser.add_argument('--db', required=True)
    args = parser.parse_args()
    result = WorkbookData(args.db).import_bytes(Path(args.file).read_bytes(), Path(args.file).name)
    print(json.dumps({key: value for key, value in result.items() if key != 'issues'}, indent=2))
