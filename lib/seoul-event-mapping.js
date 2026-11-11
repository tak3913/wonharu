// Pure preparation adapter. No DB writes or changes to the existing display APIs.
const DISTRICTS = new Set([
  '강남구','강동구','강북구','강서구','관악구','광진구','구로구','금천구','노원구',
  '도봉구','동대문구','동작구','마포구','서대문구','서초구','성동구','성북구',
  '송파구','양천구','영등포구','용산구','은평구','종로구','중구','중랑구',
]);

function seoulDate(value) {
  const match = /^(\d{4})[.-](\d{2})[.-](\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

function publicUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function venueFromEvidence(evidence) {
  if (!evidence?.verified || typeof evidence.address !== 'string') return null;
  const match = /^서울(?:특별시)?\s+([^\s]+구)(?:\s|$)/.exec(evidence.address.trim());
  if (!match || !DISTRICTS.has(match[1]) || !evidence.name?.trim()) return null;
  if (evidence.district && evidence.district !== match[1]) return null;
  return {
    name: evidence.name.trim(), address: evidence.address.trim(), district: match[1],
    latitude: evidence.latitude ?? null, longitude: evidence.longitude ?? null,
    location_status: 'verified',
  };
}

function operationStatus(value) {
  if (value?.includes('취소')) return 'cancelled';
  if (value?.includes('완료')) return 'completed';
  if (value?.includes('변경')) return 'changed';
  if (value?.includes('공연중') || value?.includes('공연예정')) return 'scheduled';
  return 'unknown';
}

function skip(reason) { return { accepted: false, reason }; }

/**
 * Convert the normalized output of lib/kopis.js or lib/culture.js into draft DB rows.
 * venueEvidence must come from a separately verified Seoul address; `area` alone is not proof.
 * `occurrences` stays empty because a date range or free-text schedule is not a dated showtime.
 */
export function mapSeoulEvent(item, { venueEvidence, collectedAt = new Date().toISOString() } = {}) {
  if (!item || !['kopis', 'culture'].includes(item.source)) return skip('unsupported_provider');
  if (!item.title?.trim()) return skip('missing_title');
  if (item.area && !item.area.includes('서울')) return skip('outside_seoul');
  const venue = venueFromEvidence(venueEvidence);
  if (!venue) return skip('unverified_seoul_venue');

  let category;
  let externalId;
  if (item.source === 'kopis' && /^PF\d{6,}$/.test(item.id ?? '')) {
    // A KOPIS performance is not assumed to be an indoor show or a busking event.
    if (!['indoor','street'].includes(venueEvidence.kind)) return skip('unclassified_performance_venue');
    category = venueEvidence.kind === 'street' ? 'street_performance' : 'indoor_performance';
    externalId = item.id;
  } else if (item.source === 'culture' && /^culture:\d{1,12}$/.test(item.id ?? '')) {
    // The current culture.js endpoint returns exhibitions; they remain in the old API only.
    if (item.kind === 'exhibition') return skip('category_out_of_scope');
    if (item.genre?.includes('축제')) category = 'festival';
    else if (item.genre?.includes('플리마켓')) category = 'flea_market';
    else return skip('unclassified_culture_event');
    externalId = item.id.slice('culture:'.length);
  } else return skip('invalid_external_id');

  const startDate = seoulDate(item.startDate);
  const endDate = seoulDate(item.endDate);
  if (startDate && endDate && endDate < startDate) return skip('invalid_date_range');

  return {
    accepted: true,
    event: {
      title: item.title.trim(), category, description: item.synopsis || null,
      publication_status: 'draft', operation_status: operationStatus(item.status),
      poster_url: publicUrl(item.posterUrl), start_date: startDate, end_date: endDate,
      details: {
        genre: item.genre || null, cast: item.cast || null, crew: item.crew || null,
        runtime: item.runtime || null, age: item.age || null, price: item.price || null,
        schedule_text: item.schedule || null, phone: item.phone || null,
        ticket_links: (item.ticketLinks || []).filter(link => publicUrl(link.url)).map(link => ({
          name: link.name || '', url: publicUrl(link.url),
        })),
      },
    },
    venue,
    source: {
      provider: item.source, external_id: externalId,
      source_url: publicUrl(item.sourceUrl) || (item.source === 'culture' ? publicUrl(item.ticketLinks?.[0]?.url) : null),
      last_collected_at: collectedAt, last_verified_at: null,
    },
    occurrences: [],
  };
}
