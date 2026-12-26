# 언블라인드 PWA 디자인 기준

Apple HIG에서 읽기·탐색·접근성의 원칙을 가져와 웹에 맞게 적용한다. 사용자에게 익숙한 오렌지 로고, 하단 6개 진입점, iOS 홈 인디케이터와 이어지는 설치형 하단 안전 영역, 기존 데이터와 기능은 그대로 둔다.

| 화면 | 먼저 제공할 행동 | 레이아웃과 상태 |
| --- | --- | --- |
| 홈 | 앱 바로가기나 피드 열기 | 좁거나 글자가 크면 바로가기 열 수를 줄인다. 피드 정렬은 글자와 체크 표시로 구분한다. |
| 게시판 | 글을 읽거나 작성하기 | 한 열 읽기 표면을 쓰며 제목과 필터가 줄바꿈된다. 비어 있으면 조건 해제·글쓰기, 실패하면 같은 조건 재시도를 제공한다. |
| 검색 | 검색어로 게시글 찾기 | 빠른 검색은 헤더 아래의 한 행을 쓴다. 입력 후 Esc로 닫으면 뒤쪽의 내용을 건너뛰지 않고 기존 버튼으로 돌아간다. 검색 페이지는 입력 흐름 하나만 제공한다. |

공통 읽기 표면은 `--ub-surface-reading`을 사용한다. 본문은 기기 기본 서체와 `rem` 크기, 상대 행간을 쓴다. `--ub-color-brand`는 정체성, `--ub-color-brand-action`은 흰 글씨가 있는 중요 버튼, `--ub-color-brand-label`은 카드 위 강조 글씨에 쓴다. 앱 배경은 물결 이미지 없이 `--ub-app-background`의 멀티 래디얼 그라데이션으로 칠하고, 기기의 `prefers-color-scheme`에 따라 라이트(코랄·피치)와 다크(웜 옵시디언·엠버)가 자동으로 바뀐다. 그라데이션 위에 바로 놓이는 글씨는 `--ub-text-on-brand-primary`·`-secondary`·`-tertiary`, 강조 링크와 아이콘은 `--ub-text-on-brand-accent`를 쓰고 모두 가장 어두운 코랄 정지점(`#E45330`)과 가장 밝은 엠버 글로우에서 WCAG AA 4.5:1 이상을 유지한다. 글래스 카드·칩은 그라데이션 위에서도 글자가 읽히도록 충분히 불투명하게 유지한다. 글래스는 조작·탐색·일시적인 레이어에만 선택적으로 쓰고, 투명도 줄이기 환경에서 불투명하게 표시한다. 활성 상태는 색에만 의존하지 않는다.

네이티브 SF Symbols, 시스템 탭 바, Liquid Glass API 또는 HIG의 pt 값을 이 웹 앱의 CSS 정책으로 간주하지 않는다. 홈과 주요 화면 변경 시 320px 폭, 라이트·다크 모드, 키보드, 확대된 텍스트, 동작 줄이기, 설치형 하단 안전 영역을 확인한다.

공식 참고: [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields).
