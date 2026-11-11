// 공연·전시·게시 행사 목록에 공통으로 쓰는 조회 기간. KOPIS 목록 조회 기간에 맞춰 최대 31일로 제한한다.
export const MAX_RANGE_DAYS = 31;
const ISO = /^(19|20)\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
const MONTH = /^(19|20)\d{2}-(0[1-9]|1[0-2])$/;
const time = value => Date.parse(`${value}T00:00:00Z`);

export function isIsoDate(value) {
  return ISO.test(value || '') && new Date(time(value)).toISOString().slice(0, 10) === value;
}

export function monthRange(month) {
  const [year, mon] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

// from/to(기간) → date(하루) → month(한 달) 순서로 해석한다. 잘못된 값은 Error.
export function resolveRange({ from, to, date, month } = {}) {
  if (from || to) {
    if (!isIsoDate(from) || !isIsoDate(to)) throw new Error('기간 형식이 올바르지 않습니다.');
    if (to < from) throw new Error('종료일이 시작일보다 빠릅니다.');
    if ((time(to) - time(from)) / 86400000 + 1 > MAX_RANGE_DAYS) throw new Error(`기간은 최대 ${MAX_RANGE_DAYS}일까지 선택할 수 있습니다.`);
    return { from, to };
  }
  if (date) {
    if (!isIsoDate(date)) throw new Error('날짜 형식이 올바르지 않습니다.');
    return { from: date, to: date };
  }
  if (month && MONTH.test(month)) return monthRange(month);
  throw new Error('조회할 월 또는 기간을 선택해주세요.');
}
