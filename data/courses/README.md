# 세일로 운영 코스 넣는 방법

코스는 `data/courses/courses.json` 한 파일에 있습니다. 파일을 고치고 GitHub에 push하면 Vercel이 다시 배포하면서 반영됩니다(1~2분).
배포할 때 테스트가 이 파일을 검사합니다. 형식이 틀리면 **배포가 실패**하고, 운영 화면은 바뀌지 않습니다.

## 순서

1. `courses.json`에서 예시 코스 하나를 복사해 `courses` 배열 끝에 붙입니다(쉼표 주의).
2. 아래 표대로 값을 고칩니다. `published`를 `true`로 바꿔야 화면에 나옵니다.
3. 로컬에서 확인합니다.
   ```sh
   npm run courses:check        # 형식 검사 (틀린 곳을 한국어로 알려 줍니다)
   npm run dev                  # http://localhost:3000/courses/<slug>
   ```
   `published: false`인 코스까지 로컬에서 보려면 `SAILRO_INCLUDE_DRAFT_COURSES=1 npm run dev`로 실행합니다(운영에서는 무시됩니다).
4. commit, push합니다.

## 코스 필드

| 필드 | 필수 | 설명 |
| --- | --- | --- |
| `slug` | ✓ | 주소에 쓰는 이름. 영문 소문자·숫자·하이픈. 한 번 공유한 뒤에는 바꾸지 마세요. |
| `voyageSlug` |  | 출항으로 연결할 공개 코스의 slug. 확인한 주소·좌표와 사용 권리를 확보한 사진으로 코스를 만들고 공개한 뒤 설정합니다. 미확인 또는 비공개 코스에는 출항 버튼이 표시되지 않습니다. |
| `published` | ✓ | `true`면 공개, `false`면 숨김(초안) |
| `title` | ✓ | 코스 제목(60자 이내) |
| `summary` | ✓ | 한 줄 소개(140자 이내) |
| `author` |  | `{ "name", "intro" }` 코스를 만든 사람. 홈 카드와 숏츠에 보인다. 없으면 '세일로 에디터' |
| `featured` |  | 1~9. 작을수록 홈 '추천 항로' 위쪽(상위 3개가 큰 카드) |
| `type` | ✓ | `limited`(행사에 묶인 기간 한정 코스) 또는 `permanent`(상시 코스) |
| `eventId` | limited | 묶인 행사. 홈 행사 목록의 ID와 같아야 '이 행사로 만든 코스 N개'에 잡힙니다. DB 행사 `db:<uuid>`(/events/<uuid> 주소의 uuid), KOPIS `kopis:PF…`, 문화포털 `culture:<번호>` |
| `event` | limited | `{ "title", "startDate", "endDate", "venue" }`. 코스 화면에 바로 보이는 행사 정보 |
| `validUntil` | limited | 코스 유효 종료일(보통 행사 종료일). 이 날짜가 지나면 목록·검색·행사 코스 수에서 자동으로 빠집니다(삭제되지 않고, 이미 저장·공유한 링크는 '종료됨'으로 열립니다). |
| `neighborhood` | ✓ | `seongsu` 또는 `yeonnam-mangwon` (동네 목록은 `config/sailro.json`) |
| `themes` |  | 코스 찾기 테마. 기본 `["date"]` |
| `image` |  | 대표 사진. 없으면 첫 장소 사진. **카카오톡 미리보기에 쓰이므로 JPG/PNG 권장**(800×400 이상) |
| `totalDuration` | ✓ | 총 소요 시간(분) |
| `budgetPerPerson` | ✓ | 1인 예상 비용(원). 0이면 '무료' |
| `stops` | ✓ | 장소 1~8곳(아래) |

## 장소(stops) 필드

| 필드 | 필수 | 설명 |
| --- | --- | --- |
| `order` | ✓ | 1부터 차례대로 |
| `name` | ✓ | 장소 이름 |
| `kind` | ✓ | 시간표에 보일 짧은 말(점심, 플리마켓, 카페 …) |
| `photo` |  | 대표 사진 1장. `/assets/...` 경로 또는 https 주소. **직접 찍었거나 사용 허락을 받은 사진만** 쓰세요. |
| `arriveAt` | ✓ | 권장 도착 시각 `HH:MM` |
| `naverPlaceUrl` / `kakaoPlaceUrl` | 둘 중 하나 | 네이버·카카오 장소 페이지 주소. 영업시간은 저장하지 않고 이 링크로 안내합니다. |
| `walkMinutesToNext` | ✓ | 다음 장소까지 도보(분). 마지막 장소는 `null` |
| `lastVerifiedAt` | ✓ | 마지막으로 영업·위치를 확인한 날짜 `YYYY-MM-DD`. 화면에 '○월 ○일 확인'으로 보입니다. |
| `note` |  | 만든 사람의 한마디(120자). 숏츠 화면과 장소 카드에 보인다 |
| `photos` |  | 숏츠에서 이어서 보여 줄 추가 사진(최대 5장) |
| `alternative` |  | `{ "name", "url" }` 대체 장소 |
| `lat`, `lng` |  | 좌표. 모든 장소에 있으면 지도 핀이 실제 위치 비율로 놓입니다. 없으면 한 줄로 놓입니다. |

사진 파일은 `public/assets/courses/` 폴더에 넣고 `/assets/courses/파일명.jpg`로 적으면 됩니다.
