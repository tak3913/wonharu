import { METRO_REGIONS } from './tour-source.js';
import { mapTourEvent } from './tour-mapping.js';

// 미리보기 전용. DB에 쓰지 않고 후보 목록과 판정 결과만 돌려준다.
export async function previewTourEvents({ source, today, regions = Object.keys(METRO_REGIONS), rows = 100, maxPages = 10, withDetails = true, limit = null, includeExpo = true }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today || '')) throw new Error('기준일은 YYYY-MM-DD 형식이어야 합니다.');
  const items = [];
  const failures = [];
  const seen = new Set();
  for (const region of regions) {
    if (!Object.hasOwn(METRO_REGIONS, region)) throw new Error('지역 코드는 11, 41, 28만 사용할 수 있습니다.');
    for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
      let page;
      try { page = await source.listFestivals({ region, eventStartDate: today.replaceAll('-', ''), pageNo, numOfRows: rows }); }
      catch (error) { failures.push({ region, pageNo, kind: error.kind || 'unknown' }); break; }
      for (const item of page.items) {
        if (seen.has(String(item.contentid))) continue;
        seen.add(String(item.contentid));
        items.push(item);
      }
      if (pageNo * rows >= page.totalCount || !page.items.length) break;
    }
  }
  const selected = limit ? items.slice(0, limit) : items;
  const results = [];
  for (const item of selected) {
    let common = null; let intro = null;
    if (withDetails) {
      try { common = await source.detailCommon(item.contentid); } catch (error) { failures.push({ contentId: item.contentid, step: 'detailCommon2', kind: error.kind || 'unknown' }); }
      try { intro = await source.detailIntro(item.contentid, item.contenttypeid || 15); } catch (error) { failures.push({ contentId: item.contentid, step: 'detailIntro2', kind: error.kind || 'unknown' }); }
    }
    results.push(mapTourEvent(item, { common, intro, today, includeExpo }));
  }
  const count = key => results.filter(result => result.disposition === key).length;
  const byCategory = results.reduce((acc, result) => { const key = (result.event?.category !== 'unclassified' && result.event?.category) || (result.suggestedCategory ? `미정(추천:${result.suggestedCategory}${result.event?.details?.genre === '박람회' ? '·박람회' : ''})` : result.disposition === 'excluded' ? '제외' : '미정'); acc[key] = (acc[key] || 0) + 1; return acc; }, {});
  return {
    today, fetched: items.length, checked: results.length,
    ready: count('ready'), needsReview: count('needs_review'), excluded: count('excluded'), reviewPending: count('review_pending'),
    byCategory, failures, items: results,
  };
}
