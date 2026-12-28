# 바이블 월드 입장 캐릭터

바이블 월드의 바울과 마리아는 홈 도트 원화의 3D 버전이다. 외형 기준은 같지만 캐릭터 선택과 저장은 서로 독립적이다. 홈에서 바이블 월드를 다시 열면 바울·마리아를 새로 고른다. 월드에서 현재 선택은 URL의 `character` 값으로 전달한다. 따라서 마을, 기도의 방, 골고다의 길, 마을로 돌아가기, 새로고침은 같은 캐릭터를 유지한다. 유효한 선택 없이 내부 공간을 열면 선택 화면으로 돌아간다. 계정 닉네임은 그대로 쓴다.

세 공간에서 바울은 `paul-v1.glb`, 마리아는 `mary-pixel-v2.glb`를 사용한다. 홈의 캐릭터 CSS·로컬 저장값·도트 스프라이트는 읽지 않는다. 기도의 방에서 이전 버전으로 접속한 상대의 기타 캐릭터 ID는 외형을 옮기지 않고 기본 3D 바울로 표시한다. WebGL이나 모델을 불러올 수 없는 경우 예전 캐릭터를 대신 그리지 않는다.

선택 화면의 그림은 각 3D 모델을 렌더링한 768×960(2×) 투명 WebP다. 세 공간의 GLB와 같은 런타임 룩(`src/app/pray/bibleWorldAvatarLook.ts`)과 스튜디오 조명으로 렌더한다. 바울의 얼굴, 수염, 주름진 자주색 겉옷과 샌들은 기존 도트와 [3면 제작 기준](../output/bible-world-art/paul-v1-turnaround.png)을 참조해 Blender에서 새로 제작한다. [이미지 생성 기록](../output/bible-world-art/paul-v1-image-prompt.md)과 작업 소스는 실제 게임 에셋과 구분해서 보관한다.

로컬 검증: `node scripts/bible-world-art/qa.mjs --character-selection --engine=webkit`. 로컬 가상 계정으로만 접속하고 홈의 캐릭터를 바꾼 뒤 월드에서 다른 인물을 선택한다. 3D 에셋, 공간 이동과 재방문, 잘못된 URL에서의 선택 화면, 남아 있는 홈 스프라이트 요청을 확인한다.

## 캐릭터 제작·검수 기준

- 3등신 실루엣을 유지한다. 큰 눈과 넓은 이마, 통통한 뺨, 짧은 목과 팔다리가 우선이다. 자연스러움은 사람의 신체 비율로 바꾸지 않고 눈 깜빡임, 무게중심 이동, 팔 흔들림으로 만든다.
- [바울 원화](../public/avatars/bible-v1/paul.webp): 앞이 트인 머리, 양옆에 모이는 갈색 머리카락과 수염, 아이보리색 튜닉, 자주색 숄과 두루마리. [마리아 원화](../public/avatars/bible-v1/mary.webp): 갈색 웨이브와 연하늘색 머릿수건, 아이보리색 옷 위로 대각선으로 흐르는 파란 천.
- 실제 GLB의 관절·정점 비율은 `tests/bibleWorldAvatarMotion.test.ts`로 검사한다. `node scripts/bible-world-art/qa.mjs --jerusalem --portraits --sprite-check --engine=webkit`으로 실제 게임 정면과 사선 및 뒷모습을 캡처한다. 바울은 `--paul`을 추가한다. 교회와 골고다는 같은 도구의 `--playability`로 검증한다.

## 운영 배포

- 2026-12-15 (KST): 운영 `dpl_Bhsjcm3v8wjEEysiMfTZUbS5k2JC`. 직전 운영 소스 `dpl_4GLYBr4G83qGKpcmMocXF5tcN4ab`에 캐릭터 선택·3D 렌더러, 바울 GLB, 바울·마리아 미리보기만 반영했다. DB, 환경 변수, 서비스 워커, 홈에 저장된 외형 설정은 변경하지 않았다.
- `node scripts/bible-world-art/smoke-live.mjs --character-picker --release=dpl_Bhsjcm3v8wjEEysiMfTZUbS5k2JC` 통과. 운영 배포 ID, 모델·이미지 5개 바이트 일치, 3개 보호 경로, 검토 URL 404, iPhone 크기 WebKit의 PWA 서비스 워커 유지 및 새 버전 조회를 확인했다. 기존 브라우저 계정은 커뮤니티 가입 동의 단계에 있어 운영의 로그인 후 선택 화면은 검증하지 않았다.
