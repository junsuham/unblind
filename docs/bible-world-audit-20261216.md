# 바이블 월드 · 예루살렘 01 | 로컬 검증 기록

2026-12-16 KST · 기존 Next.js 앱 작업 트리 기준. **운영 배포·운영 DB 변경 없음.** 이번 결과는 내부 시연본이다. 아래의 **작동 확인**은 기재한 범위에서 직접 재현한 것만 뜻한다. [기획서·근거](bible-world-episode-01.md) · [브라우저 증거](../output/bible-world-qa-20261216/).

## 1단계 · 원본 실사 / P0

### 1. 확인한 현재 상태

| 항목 | 판정 | 근거와 한계 |
|---|---|---|
| 운영 경로 | 작동 확인(비회원) / 접근 제한으로 미검증(회원) | unbd.vercel.app/pray?character=paul 익명 GET: 외부 HTTP 200, HTML refresh=/login, Next redirect 307. 본문 200을 게임 입장으로 간주하지 않음. 운영 계정·DB로 플레이하지 않음. 직전 배포 준비본과 작업 시작 전 src/app/pray 차이는 로컬 chapel/review뿐. |
| 구조·배포 | 작동 확인(로컬) / 코드만 존재(운영 설정) | Next 16.4.6 App Router, Three.js WebGL2, 기존 GLB와 절차적 지형, Vercel 설정, Supabase Auth·Postgres. src/app/pray/page.tsx → UnblindWorld → 동적 renderer. 별도 엔진/앱 없음. |
| 로그인·권한 | 작동 확인(가상 회원) / 접근 제한으로 미검증(실제 OAuth) | requireBetaUser → 가입·차단·동의 확인. 로컬 가상 Google 회원의 서명 세션과 루프백 Auth·프로필 응답. Google·카카오 실제 인증/운영 관리자 로그인은 미검증. |
| 캐릭터·이동·시점 | 작동 확인 | 기존 홈과 독립된 바울·마리아 선택, 세 장면 이동과 복귀, 키보드·포인터, 조이스틱, 1/60초 이동. 광장 z=-18.82, 제단 z=-4.28에서 전진 차단. 기울어진 발·가려짐은 표본 외 미검증. |
| 지도·기존 상호작용 | 작동 확인(동선·장소·예배당) | src/lib/jerusalem.ts의 9개 장소, 지형 및 충돌 경로. 실측은 네 장소의 자동 보행, 교회 앉기·기도·일어서기, 골고다 정지·재개·성문 도착과 두 번 복귀. 나머지 지도 기능은 아래 별도 표기. |
| 기존 퀘스트/저장 | 미구현(이번 여정에 한함) | 위치별 묵상·골고다 체험은 존재. 시작 전에는 이 세 기록을 잇는 사건 과제와 계정별 진행 저장이 없었음. URL의 캐릭터·귀환 위치는 퀘스트 저장이 아님. |
| 채팅·멀티 | 작동 확인(UI) / 코드만 존재(다인 동기화) | 3.2초 폴링, 마을과 교회 공용 대화. 마을은 고정 presence, 원격 아바타 없음. 교회는 위치·기도 자세·좌석과 피어 렌더링. 가상 응답으로 채팅·공간 이동 확인. 실제 두 회원/부하 검증 없음. |
| 관리자·운영 | 코드만 존재 / 접근 제한으로 미검증 | 관리자 보고·문의함과 탈퇴 API 존재. 실회원 신고·삭제, 백업 주기·복구, 실제 모니터링/알림 수신은 미확인. |

### 2–4. 보존한 경험·파일과 기존 수치

- 기존 컨트롤·채팅·묵상·교회·골고다 유지. 작업 전 Git HEAD 356c8f1002c4a7f65a1e96ec7d66f562628692bb, 다수 미커밋·미추적 파일이 있어 HEAD만으로 복구하지 않는다. 백업은 아래 참조.
- 변경 전 Apple GPU WebKit 390×844 휴대폰 **화면 모사**: 마을/교회/골고다 각 5.5초, 렌더 제출 329프레임, 60.0fps, p95 18ms. 평균 드로콜 89/31/60, 삼각형 248552/133183/163312. [원본 로그](../output/bible-world-art/playtest/bw-before-1216/webkit.json). 실물 iOS 연결 0대. Android 실기기 미검증.


### 5. 상용화 차단 상위 5개 (영향 우선, 같은 등급은 적은 작업 우선)

| 순위 | 등급·영향 / 작업량 | 근거 · 남은 조건 |
|---|---|---|
| 1 | P0 매우 큼 / 중 | 채팅 노출과 미성년자 안전. 연락처·위협 및 이전 계정 전송 방어를 보강했지만 우회 가능. 메시지별 신고·차단·검토·해제의 폐쇄 루프가 없음. |
| 2 | P0 매우 큼 / 중~대 | 개인정보 보유와 장애 대응. 조회 15분과 실제 삭제 시점이 다르고 일일 정리 오류도 성공 응답 가능. 복구 문서만으로는 유실 시 복원 가능 여부 불명. |
| 3 | P1 큼 / 중 | 기존에는 여정·진행 저장이 없음. 로컬 통과 뒤에도 별도 검수 DB의 실제 권한, 동시 요청과 세션 전환 확인 필요. |
| 4 | P1 큼 / 중 | 기존 29개 말씀 역본·허가 증빙, 신학·교육 검수 및 초행자 8–12분 검증 필요. |
| 5 | P2 큼 / 대 | 실제 모바일 렌더링·발열·잠금 복귀, 여러 회원의 접속/차단과 서버 부하 미측정. 단일 Mac 측정치를 기기 전체로 일반화 불가. |

### 6. 다음 작업과 복구

최소 단위를 기존 경로 위에서 마무리한 뒤 별도 관찰 렌즈 추가, 다시 플레이하는 순서로 진행했다. 공통 복구 절차는 문서 끝에 있다.

## 2단계 · P1 세로로 연결된 첫 에피소드

1. **상태** — 로컬에서 실제 화면과 신규 SQL까지 연결해 검증. 사건 요약과 독립적인 관찰 지점. 조각 배열·진행 단계는 서버가 검증하지만 사용자가 실제로 현장에 다녀왔는지 서버가 증명하지는 않는다.
2. **플레이** — 바울 또는 마리아 선택 → 마을 우측 상단 여정(J) → 시작 → 집·베데스다·성전 중 선택해 직접 또는 자동 보행 → 반경 2.3 이내 조사 → 지점별 세부 관찰 3개 → 삽화 복원 → 사건 기록 수집 → 감람산에서 세 사건을 시간순으로 조합 → 결말과 행 11:25–26 안내. 기도·채팅·글쓰기·신앙 고백 불필요. 기존 장소 버튼은 그대로다.
3. **구조** — src/app/pray/{UnblindWorld,EpisodeJournal,JournalArt}.tsx, EpisodeJournal.module.css, src/lib/bibleEpisodeState.ts, src/app/api/bible-world/episode/route.ts, supabase/migrations/20261216100000_bible_episode.sql. GET은 계정 레코드를 만들지 않는다. POST는 인증 세션→회원 검증→출처·속도 제한→명령 검증→버전 비교 갱신. 0 미시작 → 1 시작 → 2~4 지점별 복원 → 5 완료. user_id, 발견 순서, 완료 여부, 생성 버전만 저장. 위치·자유문·기도·채팅·정답은 저장하지 않는다. RLS와 직접 접근 권한 회수, service_role 전용 함수, 계정 삭제 연쇄 처리.
4. **검증** — 최초 403은 Next 개발 서버 localhost와 브라우저 127.0.0.1의 출처 불일치였다. [실패 기록](../output/bible-world-qa-20261216/first-run-403.json). 테스트 주소만 변경. 양쪽 브라우저에서 순서 오답 422와 의도한 단일 503 후 같은 과제 재시도, v2 중간 복구, v5 완료·새로고침·새 저장소의 같은 테스트 회원 복구. 409 중복/오래된 요청은 PostgreSQL에서 확인. 오류 중에는 완료로 표시하지 않음.
5. **차단** — 현재 보상·순위가 없는 개인 여정이다. 정답값만으로 위치나 행동을 증명할 수 없으므로 경쟁·보상·인증에 사용 금지. 자동 경로와 정답을 아는 스크립트 소요 시간은 초행자 속도가 아니다.
6. **다음** — 초행자 관찰 후 동선과 발견 난이도를 조정한다. 저장 지점은 복원 단위다. 완료 전 나간 관찰·그림 조각, 정확한 좌표는 저장하지 않는다. 다시 열어 여정에서 마지막 복원 기록부터 이어간다. 기존 데이터 초기화 없음.


## 3단계 · 근거와 각색

1. **확인** — [행 9:26–30](https://bible.usccb.org/bible/acts/9), [갈 1:17–19](https://bible.usccb.org/bible/galatians/1), [행 13:9](https://bible.usccb.org/bible/acts/13) 대조. 회심 직후, 사도 전원, 특정 집에서의 소개라고 단정하지 않는다. 기존 말씀 역본 불명은 허가 완료가 아니다.
2. **경험** — 두려워한 사람·사이를 이은 사람·함께 걷는 사람의 관점으로 사건을 복원한다. 플레이 결과로 역사적 결말은 바뀌지 않는다.
3. **자료** — [본문 요약·장절](../src/lib/bibleEpisodeContent.ts), [게임적 각색·관찰 좌표와 문안](../src/lib/bibleFieldNotes.ts), [역사·학술 근거 및 권리 출처](bible-world-episode-01.md). 서기 66년의 박물관 모형은 시대 비교용이며 당시의 정확한 회동 장소가 아니다. 제목·삽화·탐험 동선·관찰 안내는 모두 게임적 각색이다.
4. **실측** — 3곳×3개 렌즈와 결말 화면을 브라우저별로 캡처. 초반 집의 등불 그림 좌우를 실시간 모델에 맞춰 수정. [등불](../output/bible-world-qa-20261216/webkit/house-detail-0.png) · [주랑](../output/bible-world-qa-20261216/webkit/bethesda-detail-1.png) · [입구](../output/bible-world-qa-20261216/webkit/temple-detail-1.png).
5. **차단** — 이번 신규 시나리오에는 특정 번역본 본문·직접 대사가 없다. 기존 홈 말씀 및 기도·골고다 전체 콘텐츠의 역본·저작권·연대 전수 검수는 별도다.
6. **후속** — 신학·교육 검수자가 요약 및 각색 문구를 검토하고 제품 소유자가 사용 허가를 확인해야 한다. 검수 전 P3 추가 편은 만들지 않는다.

## 4단계 · P0 방어 / P2 체감 품질

### 1–3. 상태 · 경험 · 파일

- 계정: src/lib/worldViewer.ts, 두 page.tsx, 두 API, PrayerRoomScene 및 PrayerRoomLive. 서버에서 세션으로 회원을 확정한다. 새 클라이언트의 계정 표식은 오래된 화면의 오발송을 막는 용도이고 인증 수단이 아니다. 구버전 무헤더 요청은 호환하며, 계정 전환 시점의 차단은 새 버전에 해당한다. 실제 서로 다른 로그인 브라우저 두 대는 미검증.
- 마을: 첫 안내 10초, 방향키·WASD, Q/R 회전, J 여정, Esc 닫기, 터치 걷기·회전. 조작과 탐험 안내 → 출발점 복귀. 모달·채팅·IME 입력 분리. 3D 주제 관찰은 기존 scene의 별도 카메라로만 그리며 시점 변경 시에만 렌더링. 원래 카메라와 위치를 바꾸지 않는다.
- 접근성: WorldPreferences.tsx와 CSS, unblindWorldRenderer.ts. 화면과 소리에서 마을 저해상도/자동, OS 동작 감소 우선, 발견 효과음(기본 무음) 조절. 설정은 기기 한정이며 개인 여정을 담지 않는다. 관찰 결과는 텍스트와 선택 표시로도 제공한다. 녹음 대사 없음. 모든 보조공학·청각 검수 통과를 뜻하지 않는다.
- 채팅: src/lib/prayerRoomLive.ts, PrayerRoomLive.tsx 및 CSS, api/prayer-room/live. 공용 15분 대화 안내, 서버 연락 유도·모욕·위협 차단, 인증 상실 시 대화·입력·참여자 제거. 글의 맥락이나 모든 우회까지 보장하지 않는다. 교회 기도 자세는 같은 공간의 다른 회원에게 보이며 별도 기도문을 요구하지 않는다.


### 4. 실제 로컬 검증 수치

| 환경 | 조작 가능 시점¹ / 전송량 | 검사 결과 |
|---|---|---|
| [Chromium 1280×800](../output/bible-world-qa-20261216/chromium/episode.json) | 1,478ms / 4,808,853B | 키보드 이동·마우스 회전, 39.5초 자동 검사(재시도·새 세션 포함). [화면 복구](../output/bible-world-qa-20261216/chromium/recovery.json): 1400×875→1036×647, 2D 전환→3D 재시도, 출발점 복귀, 401 이후 메시지·입력란 삭제. |
| [WebKit 390×844](../output/bible-world-qa-20261216/webkit/episode.json) | 1,497ms / 4,713,591B | 터치 탭·마우스 포인터 드래그, 37.8초 자동 검사. [화면 복구](../output/bible-world-qa-20261216/webkit/recovery.json): 468×1012→346×749, 같은 복구 절차 통과. WebKit 힙 수치는 미제공. |
| [Apple M1 Max Chromium 연속 이동](../output/bible-world-qa-20261216/chromium/soak.json) | 180초 측정 | 10,800 렌더 프레임, 60fps, p95 18.3ms. 평균 111회 그리기/256,767 삼각형. JS 힙 36.2→33.5MB, 30초 간격 최고 표본 44.5MB. 기기 RAM·VRAM이나 장시간 누수 검증이 아니다. |
| [WebKit 재측정](../output/bible-world-art/playtest/bw-after-1216/webkit.json) | 장면별 5.5초 | 세 장면 모두 60fps, p95 19ms(전 18ms), 드로콜 변화 없음. 단일 전후 표본으로 향상 단정 금지. |
| 실제 중급형 Android·iPhone 홈 화면 PWA | 미측정 | 물리 기기 없음. 스와이프·화면 키보드·잠금·발열·배터리·설치형 캐시·기기 간 복구 미판정. |

¹ 로컬 개발 서버 탐색 시작부터 첫 조작 가능 확인까지 한 번씩. 브라우저 Resource Timing 기준, SW 비활성. 운영망 다운로드·기기 성능 수치가 아니다. 목표는 이 환경에서 평균 58fps 이상·p95 20ms 이하, 조작 가능 2.5초 이내. 실기기 목표는 먼저 기기별 10분 기준치를 수집한 뒤 정한다. 기존 인스턴싱·동적 해상도·동적 임포트는 유지했다.

- 브라우저별 미처리 페이지 오류 0. 콘솔의 422·503 각 1건은 의도적. Chromium에서 채팅·텔레메트리·로고 요청 취소 13건, WebKit 0건. 개발 서버에 페이지 전환/종료 무렵 ECONNRESET 기록. 저장 요청 실패와 구분되나 운영 재현·정확한 원인 미확인. 가상 홈 회원 검사에서 /api/faith-checkin 401도 관찰(제한된 픽스처). 운영 오류 없음으로 간주하지 않는다.
- 지도 9개 표시·확대·패닝·경로·320×568, 844×390 라벨 범위 통과. 마을↔교회 공용 채팅은 3종 화면에서 두 메시지, 타이핑 중 이동하지 않음, 골고다 입력창 부재까지 확인. 교회 타 사용자/채팅 응답은 모의이며 실제 전송이 아니다.
- Vitest 86파일 509건, PGlite 별도 검사 5건(상위 포함), tsc 및 변경 파일 ESLint 통과. 임시 빌드 폴더의 이전 스냅샷까지 검사해 최초 타입 오류 → 분리 뒤 운영 형식 webpack 빌드 58/58 통과. 복구 준비 검사 41개 마이그레이션·운영 문서 확인.


### 5. 차단과 운영 주의

- 공용 채팅 열람은 최근 15분, 4초 간격 및 분당 38회 보호. 마을은 실제 위치 공유가 아니다. 양방향 차단 SQL은 있으나 채팅별 직접 신고·차단 UI는 없다. /support 링크와 게시물·댓글용 신고만으로 충분하지 않다. 관리자 검토·보존 근거·미성년자 보호 검증 필요.
- 일일 정리 작업(keepalive) 성공 가정 시 열람 종료 후 약 24시간 더 남을 수 있다. 정리 실패도 HTTP 200일 수 있어 경보·재시도·삭제 영수증 필요. 기존 [복구 절차](INCIDENT_AND_RESTORE.md)의 RPO 24시간·RTO 4시간은 목표다. 실제 백업·복구, 장기 보존 기준, 개인정보 삭제 요청 처리 전 과정은 미검증.

### 6. 재현 · 다음 작업 · 롤백

실제 DB 키를 쓰지 않는다. Node 24, 기존 프로젝트 의존성과 Playwright Chromium·WebKit, 별도 임시 모듈 @electric-sql/pglite 0.6.3 필요. 각 명령은 독립 실행한다. 포트 3148·3149를 사용하며 에피소드마다 새 메모리 DB로 시작한다. QA 종료 시 메모리 DB 폐기.

```sh
export BIBLE_QA_PGLITE=/private/tmp/bible-world-db.gmVZHv/node_modules/@electric-sql/pglite/dist/index.js
node --test tests/bibleEpisodePostgres.mjs
node scripts/bible-world-art/qa.mjs --episode --engine=chromium
node scripts/bible-world-art/qa.mjs --episode --engine=webkit
node scripts/bible-world-art/qa.mjs --episode --resilience --engine=webkit
node scripts/bible-world-art/qa.mjs --resilience --engine=chromium --soak
node scripts/bible-world-art/qa.mjs --world-chat --engine=webkit
node scripts/bible-world-art/qa.mjs --playability --paul --engine=webkit
node scripts/bible-world-art/qa.mjs --jerusalem --paul --map-only --engine=webkit
node scripts/bible-world-art/qa.mjs --benchmark --paul --sustained --tag=review --engine=webkit
```


첫 export의 임시 경로가 만료되면 프로젝트 밖 임시 디렉터리에 위 버전을 설치하고 dist/index.js 경로를 지정한다. 두 엔진을 한 번에 같은 DB로 실행하지 않는다.

- [작업 전 압축본](../output/bible-world-qa-20261216/before.tgz) SHA-256: 35ac59920a8d450334a2d1934202641fbf6409737ba0ab5fde704e03c9620a9a. 별도 위치에 풀어 실제 대조했다. env·의존성·기존 영상·운영 DB 행은 포함하지 않았다.
- 작업 후 변경이 섞이지 않도록 별도 폴더에서 아래 변경 목록과 대조한 뒤 이전 버전이 있는 파일만 복원하고, 이번 신규 파일은 별도 보관 후 제외한다. 전체 초기화 금지. 운영 DB에 적용한 것이 없으므로 DROP 불필요. 향후 적용 후 롤백하더라도 진행 테이블은 보존하고 우선 이전 앱으로 전환한다.
- 다음 작업: P0 신고·차단 루프 및 보유·복원 검증 → 검수용 Supabase에서 동시 편집·로그인 검증 → 실기기와 초행자 테스트. P3 협동·추가 이야기·꾸미기·결제는 제외. 공개 배포 전 별도 승인 필수.

### 변경 목록

기존 파일 수정

- [src/app/pray/UnblindWorld.tsx](../src/app/pray/UnblindWorld.tsx)
- [src/app/pray/unblindWorldRenderer.ts](../src/app/pray/unblindWorldRenderer.ts)
- [src/app/pray/PrayerRoomScene.tsx](../src/app/pray/PrayerRoomScene.tsx)
- [src/app/pray/page.tsx](../src/app/pray/page.tsx)
- [src/app/pray/chapel/page.tsx](../src/app/pray/chapel/page.tsx)
- [src/app/components/PrayerRoomLive.tsx](../src/app/components/PrayerRoomLive.tsx)
- [src/app/components/PrayerRoomLive.module.css](../src/app/components/PrayerRoomLive.module.css)
- [src/app/api/prayer-room/live/route.ts](../src/app/api/prayer-room/live/route.ts)
- [src/lib/prayerRoomLive.ts](../src/lib/prayerRoomLive.ts)
- [scripts/bible-world-art/qa.mjs](../scripts/bible-world-art/qa.mjs)
- [scripts/bible-world-art/benchmark.mjs](../scripts/bible-world-art/benchmark.mjs)
- [tests/prayerRoomLive.test.ts](../tests/prayerRoomLive.test.ts)

신규 파일

- [src/app/api/bible-world/episode/route.ts](../src/app/api/bible-world/episode/route.ts)
- [src/app/pray/EpisodeJournal.tsx](../src/app/pray/EpisodeJournal.tsx)
- [src/app/pray/EpisodeJournal.module.css](../src/app/pray/EpisodeJournal.module.css)
- [src/app/pray/JournalArt.tsx](../src/app/pray/JournalArt.tsx)
- [src/app/pray/WorldPreferences.tsx](../src/app/pray/WorldPreferences.tsx)
- [src/app/pray/WorldPreferences.module.css](../src/app/pray/WorldPreferences.module.css)
- [src/lib/bibleEpisodeContent.ts](../src/lib/bibleEpisodeContent.ts)
- [src/lib/bibleEpisodeState.ts](../src/lib/bibleEpisodeState.ts)
- [src/lib/bibleFieldNotes.ts](../src/lib/bibleFieldNotes.ts)
- [src/lib/worldViewer.ts](../src/lib/worldViewer.ts)
- [supabase/migrations/20261216100000_bible_episode.sql](../supabase/migrations/20261216100000_bible_episode.sql)
- [tests/bibleEpisodePostgres.mjs](../tests/bibleEpisodePostgres.mjs)
- [tests/bibleEpisodeRoute.test.ts](../tests/bibleEpisodeRoute.test.ts)
- [scripts/bible-world-art/episode-db.mjs](../scripts/bible-world-art/episode-db.mjs)
- [scripts/bible-world-art/episode-play.mjs](../scripts/bible-world-art/episode-play.mjs)
- [scripts/bible-world-art/world-resilience.mjs](../scripts/bible-world-art/world-resilience.mjs)
- [docs/bible-world-episode-01.md](../docs/bible-world-episode-01.md)
- [docs/bible-world-audit-20261216.md](../docs/bible-world-audit-20261216.md)
