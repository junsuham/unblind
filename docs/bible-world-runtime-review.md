# 바이블 월드: 3D 동작과 렌더링 검수

이전 화면과 시안은 검수 자료로만 사용한다. 마을의 교회 외관·예배당·바울·마리아는 Blender에서 만들며, 마을 주변과 골고다 지형·사람·소품은 Three.js에서 좌표에 맞게 조립한다. 환경 전체를 하나의 평면 이미지나 하나의 고정 모델로 로딩하지 않는다.

## 모델과 재질

프로젝트 루트에서 Blender 5.x로 실행한다. 아래의 blender는 macOS의 경우 /Applications/Blender.app/Contents/MacOS/Blender로 바꿀 수 있다.

```sh
blender -b --factory-startup --python-exit-code 1 --python scripts/bible-world-art/build_village_church.py -- --preview
blender -b --factory-startup --python-exit-code 1 --python scripts/bible-world-art/build_chapel.py -- --size 3328 --samples 28 --skip-preview
blender -b --factory-startup --python-exit-code 1 --python scripts/bible-world-art/build_mary.py
blender -b --factory-startup --python-exit-code 1 --python scripts/bible-world-art/build_paul.py
node scripts/bible-world-art/pack-glb.mjs village-church-v2 chapel mary-pixel-v2 paul-v1
```

- 편집 파일은 `output/bible-world-art/`, 앱의 자체 완결형 GLB는 `public/bible-world/art-v1/`에 저장한다. 압축기는 디코딩 후 바이트를 대조한다.
- 외관은 실제 아치·석재·종·문·창을 네 묶음으로 그린다. 정적 그림자는 모델이 준비된 시점에 한 번 더 갱신한다. 교회 파일만 실패할 경우 입장 가능한 간소화된 3D 교회를 유지한다.
- 예배당은 창을 통과하는 햇빛과 실내 반사광, 촛불을 3328px 조명 텍스처로 굽는다. 고정 메시와 움직이는 캐릭터의 조명은 분리한다. 손잡이, 의자나 문을 옮길 때는 게임의 충돌 영역과 앉는 지점도 맞춰야 한다.
- 머리와 의상을 수정한 경우 선택 화면용 768×960(2×) 투명 WebP도 새 GLB와 런타임 룩으로 함께 뽑는다. 같은 경로의 파일을 바꿀 때는 `src/lib/bibleWorld.ts`의 `BIBLE_WORLD_SCENE_REVISION`을 올려 탭·선택 화면·실시간 모델의 버전을 맞춘다.
- 바울·마리아 GLB는 로드될 때 [`src/app/pray/bibleWorldAvatarLook.ts`](../src/app/pray/bibleWorldAvatarLook.ts)가 실제 재질 이름(바울 19개·마리아 17개 슬롯)으로 부위를 분류해, Canvas로 만드는 절차적 256/128 px 직조 노멀·거칠기(외부 다운로드 0), 머리카락·수염 새틴 결, 눈 홍채·각막·캐치라이트의 유리 광택, 가죽·양피지·샌들 질감, 의상 sheen과 Fresnel 따뜻한 림라이트를 입힌다. 씬 광원은 늘리지 않고, 맵은 참조 카운트로 공유·해제한다.
- 이동 영역은 XZ 평면 위의 사각형과 원으로 캡슐의 바닥 단면을 근사한다. 시작점과 끝점 사이를 검사하고 남은 속도는 벽의 접선 방향으로 투영한다. 마을은 1/60초씩 시뮬레이션하며 복귀 시 입력과 누적 시간을 비운다. 골고다는 자유 이동 대신 정해진 길에서 좌우 이동한다.

## 로컬 재현

먼저 `node scripts/bible-world-art/qa.mjs --serve`를 실행하고 다른 터미널에서 아래 명령을 **한 번에 하나씩** 실행한다. 3148/3149 루프백 계정·참가자만 사용하며 운영 데이터에는 접근하지 않는다.

```sh
node scripts/bible-world-art/qa.mjs --reuse-server --character-selection --engine=webkit
node scripts/bible-world-art/qa.mjs --reuse-server --character-selection --engine=chromium --native-gpu
node scripts/bible-world-art/qa.mjs --reuse-server --playability --engine=webkit
node scripts/bible-world-art/qa.mjs --reuse-server --trail-walk --engine=webkit --tag=trail-final
node scripts/bible-world-art/qa.mjs --reuse-server --benchmark --engine=webkit --tag=release
node scripts/bible-world-art/qa.mjs --reuse-server --benchmark --engine=webkit --sustained --tag=mary-run
node scripts/bible-world-art/qa.mjs --reuse-server --benchmark --engine=webkit --sustained --paul --tag=paul-run
node scripts/bible-world-art/qa.mjs --reuse-server --art-pass --engine=webkit --both --street --tag=final
node scripts/bible-world-art/qa.mjs --reuse-server --art-pass --engine=webkit --wide --paul --tag=wide-final
node scripts/bible-world-art/qa.mjs --reuse-server --benchmark --engine=webkit --sustained --tag=direction-final
node scripts/bible-world-art/direction-report.mjs 마을시안.png 예배당과골고다시안.png --verify
```

세 화면 비교에는 앞서 촬영한 `output/bible-world-art/live-comparison/{village,church,street}.jpg`가 필요하다. 실행 결과는 `output/bible-world-art/direction/final/index.html`에 저장된다. --art-pass는 기본적으로 가상 동행자를 제외하고 실제 화면을 캡처한다. 교회 동시 입장 화면은 --peers를 추가해 별도 태그로 촬영한다. 서버를 미리 띄우지 않았다면 --reuse-server를 빼고 한 번에 한 명령씩 실행한다.

기본 측정은 410ms 이동 후 2.2초, 연장 측정은 5.5초 동안 그리기 명령을 실제로 제출한 프레임을 센다. 빈 requestAnimationFrame은 제외한다. 이동 중 60Hz, 정지 시 20Hz, 동작 줄이기 상태의 정지 시 10Hz를 목표로 한다. 지속해서 느리면 해상도를 86%, 74% 순으로 조정한다. 스냅샷·데이터는 `output/bible-world-art/playtest/<tag>`에 저장한다. 원본 비교본(before)과 위 결과가 있으면 `node scripts/bible-world-art/report.mjs 마을시안.png 예배당과골고다시안.png`으로 오프라인 HTML을 다시 만들 수 있다.

Chromium의 `--native-gpu`는 SwiftShader를 강제하지 않고 설치된 Playwright Chromium의 기본 GPU 경로로 시작한다. 옵션을 생략한 소프트웨어 렌더러에서는 시스템 부하에 따라 첫 화면·장면 재입장이 지연되거나 2D 지도로 전환될 수 있다.

WebKit의 화면 크기와 모바일 입력 에뮬레이션은 iPhone의 GPU, 배터리, 메모리 제한, 발열과 다르다. 실물 검증 시에는 홈 화면 PWA에서 10분 연속 이동, 기도실 동시 입장, 세로·가로 전환, 화면 잠금·복귀, 저전력 모드, 반복 입퇴장 후 메모리와 프레임 변화를 별도로 점검한다.
