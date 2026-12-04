# Vercel 배포 상태

- **운영 URL** [duck-calender.vercel.app](https://duck-calender.vercel.app). 새 Preview와 새 Production 배포를 생성하지 않았다.
- **코드 기준** 로컬 및 원격 추적 브랜치의 기준 커밋은 `971b49f`다. Phase B의 후기 재시도와 사진 중복 방지 코드는 작업 트리에 있다. 배포 후보의 새 커밋은 생성되지 않았다. 유저 작업과 기존 감사 자료를 유지했다.
- **배포 상태 증거** 운영 `app.js`, `editor.js`, `story.js`, `voyage.js` 네 개의 SHA-256이 GitHub main `971b49f`와 일치한다. Phase B가 변경한 로컬 두 파일은 운영과 다르다. GitHub의 이 커밋에 연결된 Vercel 배포 상태는 성공이다. 공개 Auth 설정과 Supabase 프로젝트 연결은 일치한다. [GitHub 기준과 Vercel 검사](logs/remote-status.log) · [기준 커밋 해시 대조](logs/base-hashes.log) · [Phase B 비교](logs/production-probe.log)
- **배포 후보 테스트** 로컬 Node 24.22.0의 격리 복제본에서 전체 빌드와 113/113 테스트를 통과했다. 프로젝트 배포 설정은 Node 26.x다. Chrome 12종을 실행했다. [빌드](logs/build.log) · [유닛·통합](logs/unit.log)
- **다음 배포** 운영 DB 선행 점검과 복원을 완료한 후, Phase B 파일만 대상으로 커밋을 확정한다. Vercel에서 보안이 설정된 Preview와 Production 대상 Supabase URL을 확인한다. Preview의 빌드/테스트 및 권한 응답을 검증한다. 운영에 반영되면 정적 파일 해시와 실제 URL에서 스모크 테스트를 진행한다.
- **복구** GitHub가 이 커밋에 연결한 [기존 배포](https://vercel.com/jang-a0ed/sailro/3aDNViGkNn6n1G1yEsWYsDuQY5ut)의 실제 Production 도메인 매핑을 배포 직전에 재확인한다. 문제가 발생하면 Vercel에서 해당 배포로 트래픽을 되돌린다. SQL 롤백에는 별도 판단이 필요하다. [Vercel 롤백](https://vercel.com/docs/deployments/instant-rollback)
