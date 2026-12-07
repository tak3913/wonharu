import { readFileSync } from 'node:fs';
import { findCourse, seoulToday } from './curated-courses.js';

const addresses = JSON.parse(readFileSync(new URL('../data/courses/recommendation-addresses.json', import.meta.url), 'utf8'));

export const recommendationSlugs = Object.keys(addresses);
export const recommendation = slug => Object.hasOwn(addresses, slug) ? findCourse(slug, { includeUnlisted: true }) : null;
export const recommendationCover = slug => '/assets/courses/recommendations/' + slug + '.webp';

export function recommendationDates(course) {
  if (course?.type !== 'limited') return null;
  return { from: course.event.startDate, to: course.validUntil };
}

export function permitsRecommendationDate(course, date = seoulToday()) {
  const range = recommendationDates(course);
  return !range || (date >= range.from && date <= range.to);
}

const toMinutes = time => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};

export function recommendationDraft(slug, cover = '') {
  const course = recommendation(slug);
  if (!course || addresses[slug].length !== course.stops.length) throw new Error('Missing recommendation addresses: ' + slug);
  const start = toMinutes(course.stops[0].arriveAt);
  const stops = course.stops.map((stop, index) => {
    const next = course.stops[index + 1];
    const stayMinutes = stop.stayMinutes ?? ((next ? toMinutes(next.arriveAt) : start + course.totalDuration)
      - toMinutes(stop.arriveAt) - (stop.walkMinutesToNext || 0));
    if (stayMinutes < 1 || stayMinutes > 720) throw new Error('Invalid visit duration: ' + slug + ' #' + (index + 1));
    return {
      name: stop.name, kind: stop.kind, address: addresses[slug][index],
      visitTime: stop.arriveAt, stayMinutes, note: stop.note || '', images: [],
      travelMode: next ? (slug === 'seongsu-forest-night-view' && index === 2 ? 'transit' : 'walk') : '',
      tips: [
        next && stop.walkMinutesToNext ? '다음 장소까지 도보 약 ' + stop.walkMinutesToNext + '분' : '',
        stop.alternative ? '대체 장소 · ' + stop.alternative.name : '',
      ].filter(Boolean).join(' · '),
      link: stop.kakaoPlaceUrl || stop.naverPlaceUrl,
    };
  });
  return {
    title: course.title, description: course.summary, region: slug.startsWith('mangwon-') ? 'mangwon' : 'seongsu',
    themes: course.themes, tags: [], cost: course.budgetPerPerson, estimatedMinutes: course.totalDuration,
    cover, images: [], stops,
  };
}
