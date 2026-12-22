"""Historical weather predictions kept separate from observed conditions."""
from datetime import date, timedelta
from math import cos, pi, sin

import numpy as np
from sklearn.linear_model import Ridge

WEATHER_FIELDS = ('temperature_max_c', 'temperature_min_c', 'rainfall_mm')


def weather_prediction(observations, source, area):
    rows = sorted(observations, key=lambda row: row['date'])
    if len(rows) < 60:
        return {'status': 'unavailable', 'source': source, 'area': area,
                'reason': 'At least 60 daily weather observations are needed.'}
    last_day = date.fromisoformat(rows[-1]['date'])
    future = [last_day + timedelta(days=i) for i in range(1, 31)]

    def features(day):
        phase = 2 * pi * day.timetuple().tm_yday / 365.25
        return [sin(phase), cos(phase), sin(2 * phase), cos(2 * phase)]

    x = [features(date.fromisoformat(row['date'])) for row in rows]
    values = [{'date': day.isoformat()} for day in future]
    metrics = {}
    for field in WEATHER_FIELDS:
        if any(row.get(field) is None for row in rows):
            continue
        y = np.array([row[field] for row in rows], dtype=float)
        model = Ridge(alpha=1.0).fit(x[:-30], y[:-30])
        absolute_error = np.abs(model.predict(x[-30:]) - y[-30:])
        metrics[field] = round(float(np.mean(absolute_error)), 2)
        radius = float(np.quantile(absolute_error, .90))
        model.fit(x, y)
        predictions = model.predict([features(day) for day in future])
        for i, estimate in enumerate(predictions):
            if field == 'rainfall_mm':
                estimate = max(0, estimate)
            lower = estimate - radius
            values[i][field] = round(float(estimate), 2)
            values[i][field + '_range'] = [
                round(float(max(0, lower) if field == 'rainfall_mm' else lower), 2),
                round(float(estimate + radius), 2),
            ]
    for row in values:
        if ('temperature_max_c' in row and 'temperature_min_c' in row
                and row['temperature_min_c'] > row['temperature_max_c']):
            row['temperature_min_c'] = row['temperature_max_c']
            row['temperature_min_c_range'][0] = min(row['temperature_min_c_range'][0], row['temperature_min_c'])
    horizons = []
    for name, length in [('24h', 1), ('7d', 7), ('30d', 30)]:
        window = values[:length]
        temperature = [day['temperature_max_c'] for day in window if 'temperature_max_c' in day]
        rain = [day['rainfall_mm'] for day in window if 'rainfall_mm' in day]
        horizons.append({'horizon': name, 'max_temperature_c': max(temperature, default=None),
                         'total_rainfall_mm': round(sum(rain), 2) if rain else None})
    return {
        'status': 'available' if metrics else 'unavailable',
        'source': source,
        'area': area,
        'as_of': last_day.isoformat(),
        'observed_recent': rows[-7:],
        'horizons': horizons,
        'values': values,
        'holdout_mae': metrics,
        'method': 'Seasonal ridge regression. Final 30 days held out. Ranges use the 90th percentile absolute holdout error.',
        'synthetic': True,
        'limitation': 'Weather is projected from the historical synthetic series. It is not current meteorological guidance.',
    }


def network_weather(data, asset_id):
    analytics = getattr(data, 'analytics', None)
    if analytics is None or asset_id not in analytics.assets:
        return {'status': 'unavailable', 'reason': 'No weather history is attached to this asset.'}
    daily = {}
    for at, _, temperature, *_ in analytics.history.get(asset_id, []):
        day = at[:10]
        daily[day] = max(float(temperature), daily.get(day, float('-inf')))
    source = analytics.bundle['version'] + ':weather:' + asset_id
    area = analytics.assets[asset_id].get('village') or asset_id
    return weather_prediction(
        [{'date': day, 'temperature_max_c': value} for day, value in daily.items()], source, area,
    )
