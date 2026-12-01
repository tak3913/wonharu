import { readFileSync } from 'node:fs';

const registry = JSON.parse(readFileSync(new URL('../data/metropolitan-legal-dong-20260630.json', import.meta.url), 'utf8'));
const districts = registry.regions.filter(region => region.sido === '서울특별시' && region.name);
const districtIds = new Map(districts.map(district => [district.name, district.code]));
const neighborhoods = [
  ['seongsu', '성수', '성동구'], ['hongdae', '홍대', '마포구'], ['yeonnam', '연남동', '마포구'],
  ['ikseon', '익선동', '종로구'], ['bukchon', '북촌', '종로구'], ['jamsil', '잠실', '송파구'],
  ['yeouido', '여의도', '영등포구'], ['gangnam', '강남', '강남구'], ['sinsa', '신사', '강남구'],
  ['hyehwa', '혜화', '종로구'], ['itaewon', '이태원', '용산구'], ['hannam', '한남동', '용산구'],
  ['mangwon', '망원동', '마포구'], ['hapjeong', '합정', '마포구'],
];
export const regions = [
  { id: '1100000000', name: '서울', type: 'city', aliases: ['서울특별시'] },
  ...districts.map(({ code: id, name }) => ({ id, name, type: 'district', parent: '1100000000' })),
  ...neighborhoods.map(([id, name, district]) => ({ id, name, type: 'neighborhood', parent: districtIds.get(district) })),
];
export const categories = [
  { id: 'date', name: '데이트', icon: 'heart' }, { id: 'solo', name: '혼놀', icon: 'coffee' },
  { id: 'friends', name: '친구', icon: 'users' }, { id: 'fandom', name: '덕질', icon: 'sparkles' },
  { id: 'dog', name: '반려견', icon: 'paw' }, { id: 'family', name: '가족', icon: 'sun' },
];
const image = key => '/assets/daylog/' + key + '.webp';
const stop = (name, kind, photo, visitTime, stayMinutes, note) => ({ name, kind, image: image(photo), visitTime, stayMinutes, note });
const samples = [
  ['seongsu-slow-day', '성수, 천천히 걷는 하루', 'seongsu', ['date', 'friends'], 'seongsu', '소금', 185, 324, 118, '붉은 벽돌 골목에서 커피를 마시고, 전시를 보고, 나무 그늘 아래에서 하루를 마무리해요.', [
    stop('벽돌집 커피', '카페', 'seongsu', '13:00', 45, '마당이 보이는 자리를 골라 커피와 빵부터 즐겨요.'),
    stop('블루룸 갤러리', '전시', 'gallery', '14:00', 55, '작품 사이를 천천히 걸으며 각자 마음에 드는 색을 찾아보세요.'),
    stop('숲길 쉼터', '산책', 'forest', '15:15', 50, '걷기 좋은 길을 따라 오늘의 마지막 사진을 남겨보세요.'),
  ]],
  ['ikseon-hanok', '익선동 한옥 골목 한 바퀴', 'ikseon', ['date', 'family'], 'hanok', '단비', 150, 281, 96, '낮은 지붕 사이로 들어오는 빛을 따라, 한옥 골목과 찻집을 만나요.', [
    stop('한옥 골목 입구', '산책', 'hanok', '11:00', 45, '골목 사이에 내려앉는 빛을 찾아 걸어요.'),
    stop('기와 아래 찻집', '카페', 'hanok', '12:00', 65, '창가에서 따뜻한 차를 마시며 쉬어가요.'),
  ]],
  ['yeonnam-small-shops', '연남동, 작은 가게 수집', 'yeonnam', ['friends', 'fandom'], 'yeonnam', '모래', 195, 245, 87, '각자 마음에 드는 작은 가게를 발견하고 서로의 취향을 나눠요.', [
    stop('골목 소품점', '편집숍', 'yeonnam', '13:00', 50, '오래 곁에 두고 싶은 작은 물건을 찾아보세요.'),
    stop('토요일 사진관', '체험', 'yeonnam', '14:00', 55, '서로 고른 소품을 들고 사진으로 남겨요.'),
    stop('창가 커피', '카페', 'seongsu', '15:15', 55, '산책에서 찾은 것들을 함께 꺼내봐요.'),
  ]],
  ['yeouido-river-picnic', '여의도 한강 피크닉', 'yeouido', ['family', 'dog'], 'river', '윤슬', 130, 199, 84, '강가 바람을 맞으며 간식을 먹고, 반려견과 느긋하게 걸어요.', [
    stop('강가 잔디마당', '피크닉', 'river', '14:00', 60, '볕이 좋은 자리에 돗자리를 펴고 쉬어요.'),
    stop('바람 산책길', '산책', 'river', '15:10', 45, '강을 보며 걷고 그늘에서 잠깐 쉬어가요.'),
  ]],
  ['hongdae-blue-hour', '홍대, 전시 보고 한 잔', 'hongdae', ['solo', 'fandom'], 'gallery', '해온', 100, 147, 48, '혼자 걷기 좋은 골목에서 전시 한 편과 커피 한 잔을 즐겨요.', [
    stop('골목 전시실', '전시', 'gallery', '13:30', 45, '가장 오래 바라보고 싶은 작품 앞에 잠시 서보세요.'),
    stop('조용한 커피바', '카페', 'seongsu', '14:25', 45, '여운을 메모에 남기며 하루를 정리해요.'),
  ]],
  ['seongsu-green-trail', '나무 그늘 따라 서울숲', 'seongsu', ['dog', 'solo'], 'forest', '여울', 85, 137, 65, '나무가 우거진 길을 따라 잠깐 도시의 속도에서 벗어나요.', [
    stop('숲길 입구', '산책', 'forest', '10:00', 35, '가장 가까운 나무 그늘부터 천천히 걸어요.'),
    stop('꽃길 쉼터', '휴식', 'forest', '10:45', 30, '물을 마시고 산책에서 만난 색을 사진으로 남겨요.'),
  ]],
  ['bukchon-light', '북촌의 오후 햇살', 'bukchon', ['solo', 'date'], 'hanok', '이안', 140, 128, 42, '담장과 지붕 사이에 길게 드리운 오후 빛을 따라 걸어요.', [
    stop('고요한 담장길', '산책', 'hanok', '14:00', 45, '동네의 일상을 배려하며 조용히 둘러봐요.'),
    stop('창호 옆 작은 찻집', '카페', 'hanok', '15:00', 55, '차를 마시며 다음 산책을 계획해요.'),
  ]],
  ['jamsil-weekend', '잠실에서 보내는 느슨한 주말', 'jamsil', ['family', 'friends'], 'river', '하람', 245, 104, 37, '탁 트인 광장과 물가를 따라 오래간만에 보는 사람과 시간을 보내요.', [
    stop('주말 광장', '산책', 'river', '11:00', 50, '모두 모이면 광장부터 가볍게 걸어요.'),
    stop('동네 점심집', '음식점', 'yeonnam', '12:00', 80, '점심을 먹으며 주말 이야기를 나눠요.'),
    stop('물가 산책로', '산책', 'river', '13:35', 70, '시간에 여유가 있으면 끝까지 걸어봐요.'),
    stop('작은 정원', '휴식', 'forest', '15:00', 30, '서둘러 돌아가기 전에 함께 잠깐 쉬어요.'),
  ]],
];
export const demoCourses = samples.map(([slug, title, region, themes, photo, author, duration, likes, completions, description, stops], index) => ({
  slug, title, region, themes, image: image(photo), author, duration, likes, completions, description, stops,
  source: 'mock', featured: index === 0, publishedAt: `2026-11-${String(index + 20).padStart(2, '0')}`,
}));
