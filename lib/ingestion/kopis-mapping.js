import { resolveMetropolitanAddress } from './metropolitan-regions.js';

const str = value => typeof value === 'string' ? value.trim() : '';
const url = value => {
  try { const parsed = new URL(value); return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : null; }
  catch { return null; }
};
const date = value => {
  const match = /^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/.exec(str(value));
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
};
const number = value => {
  const parsed = Number(value);
  return value === '' || value == null || !Number.isFinite(parsed) ? null : parsed;
};
const status = value => {
  const text = str(value);
  if (text.includes('취소')) return 'cancelled';
  if (text.includes('완료')) return 'completed';
  if (text.includes('변경')) return 'changed';
  if (text.includes('공연중') || text.includes('공연예정')) return 'scheduled';
  return 'unknown';
};

export function mapKopisPerformance(detail, facility, { categories = {}, collectedAt = new Date().toISOString() } = {}) {
  const externalId = str(detail?.mt20id);
  const venueId = str(detail?.mt10id);
  if (!/^PF\d+$/.test(externalId) || !/^FC\d+$/.test(venueId) || !str(detail?.prfnm)) {
    return { disposition: 'review_pending', reason: 'missing_identity' };
  }
  if (str(facility?.mt10id) && str(facility.mt10id) !== venueId) {
    return { disposition: 'review_pending', reason: 'facility_id_mismatch', externalId };
  }
  const region = resolveMetropolitanAddress(facility?.adres);
  if (region.status !== 'verified') return { disposition: region.status, reason: region.reason, externalId };
  const classification = categories[venueId];
  const classifiedForm = classification?.form || ({
    indoor_performance: 'indoor', street_performance: 'street',
  })[classification?.category];
  const performanceForm = url(classification?.evidenceUrl)
    && ['indoor', 'outdoor', 'street'].includes(classifiedForm) ? classifiedForm : 'unknown';
  const startDate = date(detail.prfpdfrom);
  const endDate = date(detail.prfpdto);
  if (!startDate || !endDate || endDate < startDate) {
    return { disposition: 'review_pending', reason: 'invalid_event_dates', externalId, region };
  }
  const lat = number(facility?.la);
  const lon = number(facility?.lo);
  const coordinatesValid = lat != null && lon != null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  const venueName = str(facility?.fcltynm) || str(detail.fcltynm);
  if (!venueName) return { disposition: 'review_pending', reason: 'missing_venue_name', externalId, region };
  const event = {
    title: str(detail.prfnm), category: 'performance',
    description: str(detail.sty) || null, operation_status: status(detail.prfstate),
    poster_url: url(detail.poster), start_date: startDate, end_date: endDate,
    details: {
      performance_form: performanceForm, genre: str(detail.genrenm) || null,
      cast: str(detail.prfcast) || null,
      runtime: str(detail.prfruntime) || null, age: str(detail.prfage) || null,
      price: str(detail.pcseguidance) || null, schedule_text: str(detail.dtguidance) || null,
    },
  };
  const venue = {
    name: venueName,
    ...region,
    latitude: coordinatesValid ? lat : null, longitude: coordinatesValid ? lon : null,
    location_status: 'unverified', region_status: 'verified',
  };
  delete venue.status;
  return {
    disposition: 'ready', externalId, venueExternalId: venueId, region,
    event, venue, occurrences: [],
    eventSource: {
      provider: 'kopis', external_id: externalId,
      source_url: `https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?mt20Id=${externalId}`,
      last_collected_at: collectedAt, last_verified_at: collectedAt,
    },
    venueSource: {
      provider: 'kopis', external_id: venueId,
      source_url: `https://www.kopis.or.kr/por/db/prfplc/prfplcView.do?mt10Id=${venueId}`,
      last_collected_at: collectedAt,
    },
  };
}
