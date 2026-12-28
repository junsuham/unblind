# 바이블 월드 — Blender 기도의 방 1차 검토

목표는 콘셉트 시안의 전체 이미지를 붙이는 것이 아니라, 같은 카메라 높이에서 창빛·목재·성경책·카펫·마리아의 실루엣을 직접 조작 가능한 3D로 만드는 것이다. 운영 변경 범위는 기도실 한 장면과 마리아 모델이다. 지도와 착석 좌표, 이용자 데이터, 마을·골고다의 시각 에셋은 그대로 둔다.

## 검토하기

`node scripts/bible-world-art/qa.mjs --serve`로 로컬 전용 서버를 시작한다.

- [새 기도의 방](http://127.0.0.1:3148/pray/chapel/review)에서 방향키·조이스틱·바닥 탭으로 걷고, 장의자 옆에서 앉거나 기도 버튼을 누른다. 드래그로 다른 방향에서도 옷과 가구의 형태를 확인한다.
- 화면 오른쪽의 '기존 3D 보기'로 같은 조작을 유지한 채 기존 장면과 비교할 수 있다. 이 검토 페이지의 채팅은 새로고침하면 사라지는 로컬 대화로, 운영 서버에 전달하지 않는다.
- `/pray/chapel?art=review`와 `/pray/chapel?art=baseline` 선택은 로컬 **개발 서버**에서만 지원한다. 기본 기도실은 운영과 같은 모드로 시작한다. 두 모델을 다 불러오지 못하면 기존 3D에서 조작을 계속할 수 있다. 인증이 필요한 경로의 로컬 QA에는 테스트 계정과 모의 응답만 사용한다.

## 에셋과 재생성

- `scripts/bible-world-art/build_chapel.py` → `output/bible-world-art/chapel.blend`, `public/bible-world/art-v1/chapel.glb`. 도면의 앉는 높이와 아일을 맞춘 정적 기도실 메시다. Cycles에서 빛·그림자를 텍스처에 기록해 출력하고 Three.js에서 최종 색 보정을 중복하지 않는다.
- `scripts/bible-world-art/build_mary.py` → `output/bible-world-art/mary-pixel-v2.blend`, `public/bible-world/art-v1/mary-pixel-v2.glb`. [기존 도트와 새 3D 시트](bible-world-mary-pixel-v2.md)의 복식을 기준으로 하나의 스켈레톤에서 대기·걷기·달리기·착석·기도 자세를 연결한다. 위치와 충돌·입력은 앱이 결정한다.
- 두 빌드 스크립트는 각각 Blender에서 `--background --factory-startup --python <script>`로 실행한다. 그 후 `node scripts/bible-world-art/pack-glb.mjs chapel mary-pixel-v2`에서 정점·동작 데이터를 색과 형태 손실 없이 압축한다. 외부 이미지나 시안 합성 이미지를 배경으로 로딩하지 않는다. GLB 안에 모델과 텍스처를 담고, 정적 환경의 그림자와 이동 캐릭터의 접지 그림자를 구분한다.
- 단위 테스트는 파일 용량·내장 텍스처·실제 스킨과 동작을 확인한다. 브라우저 테스트는 실제 WebGL 첫 프레임, 입장·이동·앉기·기도·채팅, 실패 시 기존 장면 표시를 확인한다. 실물 아이폰의 장시간 성능은 별도 승인 전 확인 항목이다.

## 운영 배포 (2026-12-14)

- `unbd.vercel.app`의 배포 ID는 `dpl_53Yt854WMPhBynQTARxp1T34s5b1`이다. 직전 운영 빌드 `dpl_6oKXWjfcaErwVFJeycHj8435eeKd`의 스냅샷에 기도실 변경만 추가했다. 환경 변수·DB·PWA 매니페스트는 변경하지 않았다.
- 운영 에셋은 `chapel.glb`와 `mary-pixel-v2.glb`만 추가했다. 운영 도메인의 다운로드 바이트를 각각 로컬 원본과 대조했으며, 로컬 검토 URL은 운영에서 404다.
