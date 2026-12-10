import { env } from '../config/env.js';
export const GPS_SOURCE_LABELS = {
    real_gps: 'Real GPS Telemetry',
    simulated_demo: 'Simulated Demo Position',
    last_known: 'Last Known Position (Cached)',
};
class StandardGpsAdapter {
    getSourceLabel(source) {
        return GPS_SOURCE_LABELS[source];
    }
    providerMode() {
        return env.gpsProvider === 'traccar' ? 'Traccar Live GPS Adapter' : 'Demo Telemetry Provider (Explicitly Labeled)';
    }
}
export function getGpsAdapter() {
    return new StandardGpsAdapter();
}
