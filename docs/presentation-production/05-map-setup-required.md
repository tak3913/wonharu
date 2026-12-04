# 지도 연결에 필요한 설정

운영 지도 옵션 검사에서 Kakao·타일 미설정 및 도보 모드 0개를 확인했다. 외부 지도 설정이 필요한 기능을 아래와 같이 분리한다.

| 기능 | 환경변수와 설정 |
| --- | --- |
| Kakao 배경 지도와 핀 | Kakao Developers 앱에서 카카오맵을 켠다. JavaScript 키를 `DAYLOG_KAKAO_JS_KEY`에 넣고 `https://duck-calender.vercel.app`, 승인된 Preview 주소, 로컬 개발 주소를 JavaScript SDK 도메인에 등록한다. 무료 카카오맵 적용 앱은 Web SDK 일일 30만 건과 공통 월간 한도를 확인한다. 무료 대상 외 앱이나 한도 초과는 별도 요금 조건을 확인한다. [Kakao 지도](https://developers.kakao.com/docs/ko/kakaomap/common) · [요금·한도](https://developers.kakao.com/docs/ko/getting-started/quota) |
| 장소 이름·행사 검색 | 카카오 장소 검색 API를 호출하지 않는다. 기존 카탈로그와 공개 행사를 사용하고, 확장 시 전용 `DAYLOG_NOMINATIM_URL`을 서버에 설정한다. 운영 비용은 공급자 계약에 따른다. [Nominatim 이용 정책](https://operations.osmfoundation.org/policies/nominatim/) |
| 주소를 좌표로 변환 | VWorld 개발자센터의 주소 API 인증키와 등록 도메인을 `DAYLOG_VWORLD_KEY`, `DAYLOG_VWORLD_DOMAIN`으로 서버에 설정한다. 해당 계정의 무료 사용량·증설·요금 조건을 먼저 확인한다. [VWorld 개발자센터](https://www.vworld.kr/dev/v4dv_main.do) |
| 스토리 배경 타일 | 운영·검수에 사용이 허용된 HTTPS XYZ 타일을 `DAYLOG_MAP_TILE_URL`에 넣는다. URL은 브라우저에 전달된다. 공개 도메인 제한이 가능한 키를 쓰고 공급자의 무료량·출처 표시 조건을 확인한다. [OSM 타일 이용 정책](https://operations.osmfoundation.org/policies/tiles/) |
| 실제 도보 경로 | 도보 프로필로 구성한 OSRM URL을 `DAYLOG_OSRM_URL`에 설정한다. 자체 호스팅 또는 서비스 계약 조건에 따라 비용이 발생한다. [OSRM 프로필](https://project-osrm.org/docs/v26.4.0/profiles) |

Vercel 프로젝트의 **Settings → Environment Variables**에서 Preview와 Production을 선택해 등록하고 다음 배포에서 적용한다. VWorld와 Supabase 서비스 역할 키는 서버에서만 사용한다. [Vercel 환경변수](https://vercel.com/docs/environment-variables)

공급자가 비어 있는 동안 좌표 기반 직선 연결 또는 방문 순서 도식과 스토리 배 애니메이션을 사용할 수 있다. 지도 키는 지도와 무관한 운영 검증의 선행 조건이 아니다.
