# 마리아 — 도트 원본에서 3D로

이번 모델의 외형 기준은 언블라인드의 기존 마리아 도트([원본](../public/avatars/bible-v1/mary.webp))다. 원본을 입력해 [정면·측면·후면 3D 시트](../output/bible-world-art/mary-pixel-v2-turnaround.png)를 만든 뒤 그 시트에 맞춰 Blender에서 실제 형태를 제작했다.

| 원본에서 지킬 특징 | 모델에서 확인하는 곳 |
| --- | --- |
| 큰 갈색 눈과 둥근 얼굴, 짧은 팔다리 | 정면과 옆모습의 비율과 실루엣 |
| 갈색 물결머리 위에 덮인 연하늘색 천 | 머리 옆과 뒤를 잇는 머릿수건의 주름과 끝선 |
| 발목까지 오는 아이보리 기본복, 한쪽 어깨에서 반대편 골반까지 감긴 슬레이트 블루 천 | 앞뒤로 이어지는 겹옷의 형태와 색상. 땋은 머리, 별도 허리띠, 청록 원피스는 사용하지 않음 |
| 가는 짙은 갈색 샌들 | 서기·걷기·앉기·무릎 꿇기의 발 높이와 바닥 접촉 |

이전 Blender 예배당과 조작은 그대로 쓰고 캐릭터만 교체한다. [로컬 검토본](http://127.0.0.1:3148/pray/chapel/review)에는 별도의 정지 이미지를 그리지 않는다. Blender 원본에는 시트를 작업용 참고 자료로 두고, 앱용 GLB에는 메시·텍스처·리그·애니메이션만 들어간다.

이전 청록 복식의 `mary.glb`와 `mary.blend`는 로컬 비교용으로 남긴다. 운영 기도실은 기존 아바타 선택을 유지하고 마리아에게만 새 리그를 쓴다. 모바일 부하를 제한하기 위해 한 화면에 새 마리아를 두 명까지 표시하고, 참가자 본인이 마리아를 쓰면 우선 적용한다. 새 파일을 못 읽으면 기존 3D 화면과 조작을 유지한다. 생성에 사용한 문장과 파일 해시는 [제작 기록](../output/bible-world-art/mary-pixel-v2-image-prompt.md)에 남겼다.

편집용 [Blender 파일](../output/bible-world-art/mary-pixel-v2.blend), [정면 렌더](../output/bible-world-art/mary-pixel-v2-front.png), [기도 렌더](../output/bible-world-art/mary-pixel-v2-prayer.png)를 함께 제공한다. 게임용 [GLB](../public/bible-world/art-v1/mary-pixel-v2.glb)는 약 1 MB로 압축했으며, 하나의 스킨과 대기·걷기·달리기·착석·기도 애니메이션을 담고 있다. 선택 화면 미리보기([mary-preview.webp](../public/bible-world/art-v1/mary-preview.webp))는 768×960(2×) 투명 WebP로, 바울과 같은 런타임 룩(`src/app/pray/bibleWorldAvatarLook.ts`)과 Three.js 스튜디오 조명으로 렌더한다.
