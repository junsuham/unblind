# 바이블 월드: 격리 계정 검증

## 로컬 도구 준비 (Apple Silicon)

프로젝트의 Node, Playwright 및 브라우저가 설치된 상태에서 시작한다. `TOOLS`는 프로젝트 밖에 `mktemp -d /private/tmp/bible-account-qa.XXXXXXXX`로 생성한 현재 사용자 전용 경로다. 운영 URL, 기존 DB, .env 파일, 실제 회원 로그인 정보는 받지 않는다.

1. [Supabase Auth v2.199.0](https://github.com/supabase/auth/releases/tag/v2.199.0)의 `auth-v2.199.0-darwin-arm64.tar.gz`와 [PostgREST v16.8](https://github.com/PostgREST/postgrest/releases/tag/v16.8)의 `postgrest-v16.8-macos-aarch64.tar.xz`를 해당 경로에 내려받는다. `shasum -a 256`으로 각 배포 페이지의 SHA-256과 대조한 후 같은 경로에 압축을 풀어 `auth`, `migrations/`, `postgrest`를 둔다.
2. 프로젝트 밖의 도구 폴더에만 설치한다: `npm install --prefix "$TOOLS" --ignore-scripts --no-save --no-audit --no-fund --package-lock=false @embedded-postgres/darwin-arm64@17.12.0-beta.19 pg@8.16.3`.
3. 아래 명령은 프로젝트 루트에서 실행한다. API 테스트와 UI 서버는 서로 다른 임시 DB를 사용한다.

## 실행

```sh
node scripts/bible-world-art/account-qa.mjs "$TOOLS"
node scripts/bible-world-art/account-qa.mjs "$TOOLS" --ui
```

두 번째 명령에서 준비 메시지가 뜨면 별도 터미널에서 동일한 TOOLS 경로로 다음 중 하나를 실행한다.

```sh
node scripts/bible-world-art/account-play.mjs "$TOOLS"
node scripts/bible-world-art/account-play.mjs "$TOOLS" --chromium --mary
node scripts/bible-world-art/account-play.mjs "$TOOLS" --chat
```

기본은 WebKit·바울이다. `--chromium`과 `--mary`는 개별 선택 가능하다. `--chat`은 두 계정의 WebKit 채팅 검증이다. 각 완주 검증은 버전 0에서 시작해야 하므로 매번 UI 서버를 종료한 후 새로 띄운다. 스냅샷에는 기동 시점의 소스가 들어간다. A와 B의 닉네임은 DB 트리거가 무작위로 부여하므로 캐릭터명과 다를 수 있다.

Ctrl+C 또는 SIGTERM으로 종료한다. 종료 시 임시 로그인 파일, DB, 앱 복제본을 정리하며 UI 서버는 최대 90분만 유지된다. 강제 종료로 남은 도구 폴더는 외부로 복사하지 말고 세션 파일과 임시 DB를 확인한다.

## 범위

- 독립 GoTrue에 실제 테스트 계정 2개를 등록하고 비밀번호로 로그인한다. 가입 완료 프로필과 Google·카카오 공급자 **속성만** 테스트 값이다. 실제 SNS 동의·운영 회원·실물 단말 검증은 아니다.
- 공식 인증 스키마 뒤에 프로젝트 SQL을 순차 적용한다. 과거 관리자 시드의 이메일은 임시 주소로 치환하고, 관련 없는 Storage DDL에는 빈 테이블만 제공한다. 모든 통신은 로컬 전용이며 실제 Next 라우트·PostgREST·PostgreSQL을 통과한다.
- API 검증: 동시·중복 저장, 오래된 요청, 잘못된 단서, 강제 쓰기 실패 후 복구, 재로그인, 계정 변경, 직접 조회 금지, 가입 자격 철회·회복. 채팅은 양방향 차단 및 복구, 중복 신고, 증거 접근 제한, 일반 계정과 테스트용 관리자 권한의 처리 차이 및 증거 삭제를 확인한다.
- 식별정보 없는 검사 결과: `output/bible-world-qa-20261217/account/checks.json`. 브라우저 증거는 같은 경로의 `webkit/`, `chromium/`, `chat/`에 저장된다.

## 마니또 설치형 웹 앱 재접속 검증

정상 종료한 빈 격리 환경에서 `node scripts/bible-world-art/account-qa.mjs "$TOOLS" --ui --production`을 실행한다. 준비 메시지 이후 다른 터미널에서 `node scripts/manitto-maker/account-play.mjs "$TOOLS" --pwa`를 실행한다. 화면이 필요하면 `--screenshots=output/manitto-pwa-qa`를 추가한다.

실제 로컬 프로덕션 빌드, 서비스 워커, 테스트 계정과 DB를 사용한다. WebKit에서 홈 화면 모드를 모사하고, 첫 홈 응답의 배포 ID만 구버전으로 바꿔 앱의 자동 갱신을 검증한다. 방장·참가자 브라우저를 모두 닫은 뒤 동일한 영속 프로필을 다시 열어 별도 로그인이나 저장소 복사 없이 배정 결과와 저장 상태를 비교한다. 실물 iPhone이나 운영 회원 데이터를 쓰는 검사는 아니다.
