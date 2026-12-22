"""Review unusual synthetic observations from the existing network model."""


def network_anomalies(data, asset_id):
    analytics = getattr(data, 'analytics', None)
    if analytics is None or asset_id not in analytics.assets:
        return {'status': 'unavailable', 'asset_id': asset_id}
    return analytics.anomalies(asset_id)
