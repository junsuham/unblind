# 바이블 월드 1.0 · 예루살렘

이 지도는 제2성전기 말, 주후 1세기 예루살렘을 배경으로 하는 **성경 체험용 재구성**이다. 특정 연도의 도시를 실측 복원한 지도는 아니다. 장소 사이의 방향과 고저 관계를 우선했고, 보행 시간·건물 크기·연대 차이는 압축했다. 플레이어인 바울과 마리아가 모든 사건을 직접 목격했다는 설정이 아니다. “교회”는 현대 사용자들이 함께 기도하기 위해 이동하는 별도 공간이다. 성전 자체나 당시 가정집 내부의 복원으로 표시하지 않는다.

## 장소와 근거

| 목록 순서 | 장소 | 본문과 제작 기준 |
| --- | --- | --- |
| 1 | 실로암 못 | 요 9:6–11. 남쪽의 낮은 못, 계단 사이의 넓은 참, 북쪽의 상점과 오르막 돌길. [City of David 발굴 해설](https://cityofdavid.org.il/en/the-pilgrims-road-to-the-temple-mount-and-the-stepped-street-eng/), [Reich·Shukron, 실로암 못](https://doi.org/10.1515/9781575066592-015). |
| 2 | 성전 남쪽 계단 | 눅 2:41–49. 헤롯 시대의 축대와 다듬은 돌, 남쪽 이중·삼중 출입구와 교대하는 단 너비, 왕실 주랑, 동쪽을 향한 성소. [성전산 복원 자료](https://www.biblicalarchaeology.org/daily/biblical-sites-places/temple-at-jerusalem/the-temple-mount-in-the-herodian-period/). 성소 내부에는 들어갈 수 없다. |
| 3 | 베데스다 못 | 요 5:1–9. 성전산 북쪽에 두 수조를 두고 주변 네 주랑과 가운데 주랑을 연결했다. [New Testament Studies, 요 5:2의 주랑과 발굴](https://www.cambridge.org/core/journals/new-testament-studies/article/pre70-ce-dating-of-the-gospel-of-john-there-is-in-jerusalem-a-pool-which-has-five-porticoes-52/6EB521B72901E535E1BB31A1A1473C94). |
| 4* | 다락방 | [막 14:12–26](https://bible.usccb.org/bible/mark/14). 서남부 평지붕 주택 위층의 저녁 식탁. 본문은 주소나 건물 외관을 정하지 않는다. [윗도시의 주거지](https://www.gov.il/en/pages/jerusalem-the-upper-city-during-the-second-temple-period). |
| 5* | 겟세마네 | [요 18:1–3](https://www.biblegateway.com/passage/?search=John%2018%3A1-3&version=NIV), 막 14:32–42. 동쪽 기드론 골짜기를 넘어 감람산 기슭의 감람나무 사이에서 기도한다. 야간 채광·바위·식생은 해석이다. |
| 6* | 골고다 | [요 19:17–20](https://bible.usccb.org/bible/john/19). 성 가까이, 성벽 밖에 놓았다. 북서쪽 위치는 추정이며 십자가를 지고 걷는 여섯 지점은 묵상용 구성이다. |
| 7* | 빈 무덤 | [요 19:41–42](https://bible.usccb.org/bible/john/19), [요 20:1–10](https://bible.usccb.org/bible/john/20). 골고다 근처 동산, 바위 입구와 옮겨진 돌, 새벽 장면. 현대의 특정 무덤을 확정하지 않는다. |
| 8 | 감람산 | [막 13:1–4](https://bible.usccb.org/bible/mark/13). 동쪽 높은 지점에서 골짜기를 넘어 성전 쪽을 바라본다. |
| 9* | 마가의 어머니 마리아의 집 | [행 12:12–16](https://bible.usccb.org/bible/acts/12). 주택과 대문을 배치하고 함께 기도하는 교회로 연결한다. 다락방과 동일한 집이라고 가정하지 않는다. |

표에 별표를 붙인 장소는 지도에서 선택하면 ‘추정 위치’로 표시된다. 모든 구역의 채색, 재질, 소도구, 수목과 골목, 성벽의 정확한 형태·문 위치, 골고다 경로와 전망대는 게임 연출이다. 못은 발굴지의 전체 범위를 복제하지 않는다. 외부 복원 이미지나 제3자 게임 모델을 가져오지 않았다.

## 구성과 재검수

- `src/lib/jerusalem.ts`: 장소별 도착 지점과 바라보는 방향, 묵상, 추정 여부, 지면 높이와 장애물. 북쪽은 −Z, 동쪽은 +X.
- `src/app/pray/jerusalemTemple.ts`, `jerusalemPools.ts`: 성전산·못의 3D 모델과 물 셰이더. 지형·거리·동산·건물은 `unblindWorldScenery.ts`에 결합한다.
- `src/app/pray/JerusalemMap.tsx`, `JerusalemTerrain.tsx`: 북쪽이 위인 축척 압축 지도. 지명과 건축물로 목적지를 고르면 현재 좌표부터 실제 도착 지점까지의 경로를 미리 표시한다. 소요 시간은 보행·달리기 속도로 계산한 근삿값이다. 지도에서 드래그·두 손가락 확대·축소·내 위치 찾기를 지원한다.
- `src/app/pray/UnblindWorld.tsx`: 지도와 자동 보행, 직접 조작에 의한 경로 중단, 장소별 상호작용. 골고다 정상에서 빈 무덤으로 넘어가도 선택한 캐릭터를 유지한다.
- `scripts/bible-world-art/build_paul.py`, `build_mary.py`: Blender 모델 생성. 기존 모델 URL과 동작 이름을 유지하고 공유 리비전으로 캐시를 구분한다.
- `node_modules/.bin/vitest run tests/jerusalem.test.ts`로 장소 간 72개와 시작점에서 나가는 9개 경로, 지면과 성전 경계, 도착 판정을 검사한다.
- `node scripts/bible-world-art/qa.mjs --engine=webkit --jerusalem --portraits`는 로컬 계정으로 마리아의 실제 게임 화면을 저장한다. 바울은 `--paul` 추가. `--jerusalem --portraits` 대신 `--character-selection`, `--playability`, `--trail-walk --paul`로 선택·조작·골고다 전 구간을 각각 확인한다. 실물 iPhone 또는 운영 환경 시험과는 구분한다.
