# 바이블 월드 바울 3D 캐릭터

바울은 앱의 기존 [도트 원본](../public/avatars/bible-v1/paul.webp)에서 짧은 팔다리, 깊게 올라간 머리선, 짙은 갈색 수염, 이중 선이 있는 자주색 겉옷, 아이보리 속옷과 갈색 샌들을 계승한다. [정면·측면·후면 콘셉트](../output/bible-world-art/paul-v1-turnaround.png)를 시각 기준으로 사용했으며, 실제 메시·재질·리그·동작은 Blender에서 별도로 만들었다.

- [게임용 GLB](../public/bible-world/art-v1/paul-v1.glb): 한 개의 스킨, 33,884 삼각형, 18개의 재질, 내장 직물 노멀맵. 텍스처를 외부 서버에서 가져오지 않는다.
- [선택 화면에 쓰는 실제 모델 이미지](../public/bible-world/art-v1/paul-preview.webp): 768×960(2×) 투명 WebP. 실제 `paul-v1.glb`에 런타임 룩([`bibleWorldAvatarLook.ts`](../src/app/pray/bibleWorldAvatarLook.ts))을 적용한 모습을 Three.js 스튜디오 조명으로 1536×1920에서 렌더해 768×960으로 줄였다. 게임과 같은 대기(`Idle`) 자세이며 256 px 직조 노멀·거칠기, 새틴 머리카락, 촉촉한 눈과 따뜻한 림라이트가 반영된다.
- [편집용 Blender 원본](../output/bible-world-art/paul-v1.blend): 기존 도트와 콘셉트 자료를 참고 이미지로 포함한다.
- [선 자세](../output/bible-world-art/paul-v1-front.png), [옆모습](../output/bible-world-art/paul-v1-profile.png), [뒷모습](../output/bible-world-art/paul-v1-back.png), [걷기](../output/bible-world-art/paul-v1-walk.png), [착석](../output/bible-world-art/paul-v1-sit.png), [기도](../output/bible-world-art/paul-v1-pray.png), [짐을 진 자세](../output/bible-world-art/paul-v1-carry.png).

대기(`Idle`), 걷기(`Walk`), 달리기(`Run`), 앉기(`Sit`), 무릎 꿇고 기도(`Pray`), 십자가를 메고 정지(`CarryIdle`)·이동(`CarryWalk`)은 별도의 스켈레탈 클립이다. 골고다의 십자가 자체는 GLB에 붙이지 않고 공용 런타임 에셋으로 왼쪽 어깨에 배치한다. 위치 이동은 게임이 결정하며 클립은 그 자리에서 재생된다. Blender의 위는 +Z, 정면은 -Y다. glTF 변환 후 위는 +Y, 정면은 +Z가 된다.

## 빌드하기

프로젝트 루트에서 Blender 5.3과 프로젝트의 Node 의존성을 사용한다.

~~~sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -t 5 --python scripts/bible-world-art/build_paul.py -- --render
node scripts/bible-world-art/pack-glb.mjs paul-v1
# 선택 화면 프리뷰(768×960 투명 WebP)는 런타임 룩을 적용한 GLB를 Three.js 스튜디오 조명으로 1536×1920 렌더한 뒤 sharp로 768×960 WebP(quality 94, alphaQuality 100)로 줄여 만든다.
~~~

내보낼 때 GLB 파일 구조, 일곱 클립, 스킨, 외부 리소스 부재를 검사한다. 두 번째 단계는 웹용 모바일 GLB를 손실 없이 압축한다.
