const sema = 'https://sema.seoul.go.kr/kr/whatson/exhibition/detail?exNo=1596752';
const mmca = 'https://www.mmca.go.kr/exhibitions/exhibitionsDetail.do?exhFlag=2&exhId=202601200002041';
const hogwarts = 'https://nol.yanolja.com/ticket/products/26015306';

export const officialEvents = [
  {
    id: 'sema-yomo-jomo-2026', title: '요모조모 이슬기', category: 'exhibition',
    startDate: '2026-11-26', endDate: '2027-02-28', area: '중구',
    posterUrl: 'https://sema.seoul.go.kr/common/imgFileView?FILE_ID=1036637',
    venue: '서울시립미술관 서소문본관', address: '서울특별시 중구 덕수궁길 61',
    schedule: '화~목 10:00–20:00 · 금 10:00–21:00 · 토·일·공휴일 10:00–18:00 (동절기)',
    closure: '1월 1일, 월요일(공휴일은 개관)', closedWeekdays: [1], closedDates: ['2027-01-01'], openDates: ['2027-02-08'],
    openWeekdays: [0, 2, 3, 4, 5, 6], price: '무료', station: '시청역 1번 출구',
    parking: '미술관 유료 주차장 (공간이 협소해 대중교통 권장)',
    ticketLinks: [{ name: '서울시립미술관 공식 전시 안내', url: sema }], sourceName: '서울시립미술관', editorialPriority: true,
  },
  {
    id: 'mmca-do-ho-suh-2026', title: '서도호', category: 'exhibition',
    startDate: '2026-08-27', endDate: '2027-02-09', area: '종로구',
    posterUrl: 'https://www.mmca.go.kr/upload/exhibition/2026/08/2026080601320984017478.png',
    venue: '국립현대미술관 서울', address: '서울특별시 종로구 삼청로 30',
    schedule: '월·화·목·금·일 10:00–18:00 · 수·토 10:00–21:00',
    closure: '1월 1일, 설날, 추석', closedDates: ['2026-12-01', '2027-01-01', '2027-02-06'],
    openWeekdays: [0, 1, 2, 3, 4, 5, 6], price: '8,000원', station: '안국역',
    parking: '미술관 유료 주차장',
    ticketLinks: [{ name: '국립현대미술관 공식 전시 안내', url: mmca }], sourceName: '국립현대미술관', editorialPriority: true,
  },
  {
    id: 'seongsu-hogwarts-2026', title: '해리포터 호그와트 특별전', category: 'exhibition',
    startDate: '2026-12-17', endDate: '2027-06-20', area: '성동구',
    venue: '더서울라이티움', address: '서울특별시 성동구 서울숲2길 32-14 갤러리아포레 지하 2층',
    latitude: 37.54576, longitude: 127.04252, schedule: '매일 10:00–19:00 (입장 마감 18:00)',
    price: '유료 (관람일·권종별 예매처 확인)', station: '서울숲역',
    parking: '갤러리아포레 유료 주차장',
    ticketLinks: [{ name: '주최 측 공식 안내·예매처', url: 'https://linktr.ee/HARRYPOTTER_CELEBRATE_HOGWARTS' },
      { name: 'NOL 운영시간·예매', url: hogwarts }], sourceName: '공식 예매처', editorialPriority: true,
  },
];
