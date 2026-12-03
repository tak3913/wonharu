// Isolated review content. Venue verification and photo clearance are tracked in
// docs/presentation-stabilization/05-demo-content-plan.md. Fixture art stays local.
const stop = (name, kind, address, stayMinutes, note, file, link, latitude, longitude) =>
  ({ name, kind, address, stayMinutes, note, file, link, latitude, longitude, travelMode: 'walk' });

export const presentationCourses = [
  {
    title: '성수동 감성 데이트 항해',
    description: '서울숲 산책으로 시작해 전시와 컨테이너 거리를 둘러보는 성수의 오후.',
    region: 'seongsu', themes: ['date', 'friends'], tags: ['산책', '전시'], audience: '반나절 데이트',
    difficulty: 'easy', estimatedMinutes: 155, file: 'seongsu.webp',
    stops: [
      stop('서울숲', '산책', '서울 성동구 뚝섬로 273', 45, '정원과 산책로를 천천히 걷기.', 'forest.webp', 'https://english.visitseoul.net/area/Seoul-Forest/ENP001838', 37.544298, 127.039623),
      stop('디뮤지엄', '전시', '서울 성동구 왕십리로 83-21', 60, '방문일 전시와 입장 방식을 확인하기.', 'gallery.webp', 'https://www.daelimmuseum.org/visit'),
      stop('언더스탠드에비뉴', '복합문화', '서울 성동구 왕십리로 63', 30, '컨테이너 거리와 운영 중인 공간 둘러보기.', 'seongsu.webp', 'https://www.sd.go.kr/tour/contents.do?key=1891'),
    ],
  },
  {
    title: '서울 전시와 문화생활 항해',
    description: '서소문과 정동을 거쳐 광화문에서 서울의 역사와 전시를 만난다.',
    region: '1114000000', themes: ['solo', 'date'], tags: ['전시', '역사'], audience: '미술관과 역사 산책을 즐기는 사람',
    difficulty: 'easy', estimatedMinutes: 195, file: 'gallery.webp',
    stops: [
      stop('서울시립미술관 서소문본관', '전시', '서울 중구 덕수궁길 61', 60, '관람 가능한 전시 하나를 골라 감상하기.', 'gallery.webp', 'https://sema.seoul.go.kr/kr/visit/seosomun'),
      stop('국립현대미술관 덕수궁관', '전시', '서울 중구 세종대로 99', 55, '궁 입장과 전시 예약을 각각 확인하기.', 'hanok.webp', 'https://www.mmca.go.kr/visitingInfo/deoksugungInfo.do'),
      stop('서울역사박물관', '박물관', '서울 종로구 새문안로 55', 55, '도시가 바뀌어 온 과정 살펴보기.', 'gallery.webp', 'https://museum.seoul.go.kr/'),
    ],
  },
  {
    title: '한강 산책과 야경 항해',
    description: '잠원에서 강변을 따라 반포로 걸으며 야경을 즐긴다.',
    region: '1165000000', themes: ['date', 'friends'], tags: ['한강', '야경'], audience: '저녁 산책을 즐기는 사람',
    difficulty: 'moderate', estimatedMinutes: 125, file: 'river.webp',
    stops: [
      stop('잠원한강공원', '산책', '서울 서초구 잠원로 221-124', 25, '안내센터를 출발점으로 강변 산책로 확인하기.', 'river.webp', 'https://hangang.seoul.go.kr/www/contents/657.do?mid=454'),
      stop('반포한강공원', '산책', '서울 서초구 신반포로11길 40', 30, '보행로에서 잠수교와 맞은편 강변 조망하기.', 'river.webp', 'https://hangang.seoul.go.kr/www/contents/663.do?mid=425'),
      stop('세빛섬', '야경', '서울 서초구 올림픽대로 2085-14', 30, '야외 조망 지점에서 조명과 강 풍경 감상하기.', 'river.webp', 'https://hangang.seoul.go.kr/www/contents/804.do?mid=528'),
    ],
  },
  {
    title: '서울 플리마켓과 소품샵 항해',
    description: '동묘의 벼룩시장, 빈티지 소품점, 창신동 완구 가게를 이어 걷는다.',
    region: '1111000000', themes: ['solo', 'friends'], tags: ['시장', '소품'], audience: '빈티지와 골목 쇼핑을 즐기는 사람',
    difficulty: 'easy', estimatedMinutes: 120, file: 'yeonnam.webp',
    stops: [
      stop('동묘 벼룩시장', '시장', '서울 종로구 숭인동 102-8 일대', 40, '좌판과 구제 상점의 물건을 천천히 둘러보기.', 'yeonnam.webp', 'https://korean.visitseoul.net/editorspicks/2026-Dongmyotour/KONn7nirg'),
      stop('만물상단', '소품샵', '서울 종로구 종로58길 41', 25, '빈티지 가구와 생활 소품 구경하기.', 'yeonnam.webp', 'https://english.visitseoul.net/editorspicks/2026-Dongmyotour/ENNn7nirg'),
      stop('승진완구', '완구점', '서울 종로구 종로52길 30', 25, '창신동 완구거리에서 관심 있는 물건 둘러보기.', 'yeonnam.webp', 'https://korean.visitseoul.net/attractions/2023100/KOPpp5dae', 37.571340, 127.014184),
    ],
  },
  {
    title: '서울 공연과 맛집 항해',
    description: '대학로에서 공원, 공연장, 칼국숫집을 한 코스로 즐긴다.',
    region: 'hyehwa', themes: ['date', 'friends'], tags: ['공연', '식사'], audience: '공연과 저녁을 함께 즐기는 사람',
    difficulty: 'easy', estimatedMinutes: 165, file: 'gallery.webp',
    stops: [
      stop('마로니에공원', '산책', '서울 종로구 대학로 104', 20, '공연 전 잠깐 쉬어 가는 만남 장소.', 'forest.webp', 'https://korean.visitseoul.net/area/마로니에공원/KOP002071', 37.581003, 127.002424),
      stop('아르코예술극장', '공연', '서울 종로구 대학로8길 7', 90, '공식 편성표에서 공연과 입장 시간을 확인하기.', 'gallery.webp', 'https://theater.arko.or.kr/theaterguide/location/arko'),
      stop('혜화칼국수', '식사', '서울 종로구 창경궁로35길 13', 40, '공연 종료 시간과 식당 주문 마감 시간을 대조하기.', 'yeonnam.webp', 'https://korean.visitseoul.net/dongdaemun-around/혜화칼국수-KR/KOP012739', 37.586508, 127.001498),
    ],
  },
];
