# 지도 공급자 설정

운영 공개 옵션에서 지도 배경과 실제 도보 경로를 제공하는 설정이 확인되지 않았다. 지도 코드를 바꾸지 않고 아래 공급자 설정을 사용한다.

| 기능 | 기존 경로와 변수 | 설정과 비용 |
| --- | --- | --- |
| 지도 배경·마커·핀 | Kakao JavaScript SDK, `DAYLOG_KAKAO_JS_KEY` | Kakao Developers의 앱에서 **카카오맵 → 사용 설정**을 켜고, **플랫폼 키 → JavaScript 키 → JavaScript SDK 도메인**에 실제 운영 도메인, 승인된 Preview 주소, 로컬 검사 주소를 등록한다. 첫 활성화 앱 무료 일일 Web SDK 30만 건과 월간 공통 한도를 확인한다. 다른 앱과 초과 사용은 비용이 발생할 수 있다. [카카오 지도 설정](https://developers.kakao.com/docs/ko/kakaomap/common) · [무료 한도와 요금](https://developers.kakao.com/docs/ko/getting-started/quota) |
| 장소 검색 | 기존 SAIL로 카탈로그 및 공개 행사, 선택적 `DAYLOG_NOMINATIM_URL` | 카탈로그 검색은 기본 동작이다. 추가 검색에는 관리 가능한 전용 Nominatim URL을 등록한다. 공용 OSM Nominatim은 코드에서 차단한다. 운영 비용은 호스팅 계약에 따른다. [Nominatim 공용 서버 이용 정책](https://operations.osmfoundation.org/policies/nominatim/) |
| 주소의 위도·경도 | VWorld, `DAYLOG_VWORLD_KEY`, `DAYLOG_VWORLD_DOMAIN` | VWorld 개발자센터에서 주소 API 인증키를 발급하고 등록 도메인과 환경변수를 맞춘다. 일일 한도 및 증설은 발급 계정에서 확인한다. 상세 계정 조건은 미확인이다. [VWorld 개발자센터](https://www.vworld.kr/dev/v4dv_main.do) |
| 실제 도보 경로 | `DAYLOG_OSRM_URL` | 도보 프로필로 구축한 서버 기본 URL을 사용한다. `/route/v1/foot/…`을 통해 서버에서 호출한다. 자체 운영 또는 호스팅 비용은 공급 방식에 따른다. [OSRM 도보 프로필](https://project-osrm.org/docs/v26.4.0/profiles) |
| 스토리 배경 타일 | `DAYLOG_MAP_TILE_URL` | `{z}`, `{x}`, `{y}` 자리표시자가 있는 HTTPS XYZ URL을 사용하고, 재사용·표시 권리와 비용을 확인한다. 브라우저에 노출되므로 운영 비밀 키를 URL에 넣지 않는다. [OSM 타일 이용 정책](https://operations.osmfoundation.org/policies/tiles/) |

로컬에서는 프로젝트 `.env`에, Vercel에서는 **Settings → Environment Variables**의 승인된 Preview 또는 Production에 입력한다. Vercel은 새 배포에서 적용한다. Kakao JavaScript 키는 브라우저 표시용이다. VWorld와 Supabase 서비스 역할 키는 서버에만 둔다. 실제 키를 이 문서나 Git에 기록하지 않는다. [Vercel 환경변수 설정](https://vercel.com/academy/vercel-foundations/vercel-settings)

카카오·타일은 지도 배경이다. 경로 공급자가 꺼져 있거나 호출에 실패하면 화면에 **좌표 기반 직선 연결 · 실제 이동 경로 미확인**을 표시한다. 좌표가 없으면 방문 순서 도식으로 안내한다. 배 이동 애니메이션은 이 도식에서도 재생된다. 실제 공급자 키와 도메인을 설정한 후 주소 한 건, PC와 모바일 타일, 도보 경로 한 건을 확인한다.
