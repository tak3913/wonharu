import { pathToFileURL } from 'node:url';
import { recommendation, recommendationCover, recommendationDraft, recommendationSlugs } from '../lib/sailro-recommendations.js';

export const releaseCandidates = () => recommendationSlugs.map((slug, index) => {
  const course = recommendation(slug);
  return {
    slug, coverFile: 'public' + recommendationCover(slug), draft: recommendationDraft(slug),
    official: {
      official: true, featured: true, priority: 100 - index, checkedOn: '2026-12-04',
      sources: course.stops.map(stop => stop.kakaoPlaceUrl || stop.naverPlaceUrl).filter(Boolean).join('\n'),
    },
  };
});

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(releaseCandidates(), null, 2));
}
