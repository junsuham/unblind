/**
 * 바이블 방탈출 — 3개 테마 × 5개 방의 순수 데이터·정답 검증·진행 상태 로직.
 * React에 의존하지 않는 순수 모듈이라 단위 테스트에서 그대로 검증한다.
 */

export type EscapeThemeId = 'jesus' | 'old-testament' | 'acts'
export type EscapeDifficulty = '하' | '중' | '상'

export type EscapeHotspot = {
  id: string
  /** 4:3 씬 이미지 안의 핫스팟 박스(%) — 왼쪽/위/너비/높이. */
  x: number
  y: number
  w: number
  h: number
  /** 버튼의 접근성 이름이자 단서/장식 토스트 제목. */
  label: string
  /** 있으면 단서 인벤토리에 쌓이는 단서 id. 없으면 장식(오답 탭)이다. */
  clueId?: string
  /** 단서가 아닌 장식 오브젝트를 눌렀을 때 보여 줄 한 줄 설명. */
  flavor?: string
}

export type EscapeClue = {
  id: string
  icon: string
  label: string
  detail: string
  verse: string
}

export type EscapeSequenceItem = {
  id: string
  label: string
}

export type EscapeChoiceOption = {
  id: string
  label: string
}

export type EscapePuzzle =
  | {
      kind: 'dial'
      prompt: string
      digits: number
      code: string
      wheelLabels: string[]
    }
  | {
      kind: 'sequence'
      prompt: string
      items: EscapeSequenceItem[]
      /** 정답 순서(아이템 id 배열). */
      order: string[]
      /** 화면에 처음 보여 줄 뒤섞인 순서. */
      displayOrder: string[]
    }
  | {
      kind: 'keyword'
      prompt: string
      placeholder: string
      answers: string[]
    }
  | {
      kind: 'choice'
      prompt: string
      options: EscapeChoiceOption[]
      answerId: string
    }

export type EscapeRoom = {
  id: string
  index: number
  title: string
  scripture: string
  scene: string
  sceneAlt: string
  intro: string
  hotspots: EscapeHotspot[]
  clues: EscapeClue[]
  puzzle: EscapePuzzle
  hints: [string, string, string]
  clearedMessage: string
  clearedVerse: string
}

export type EscapeTheme = {
  id: EscapeThemeId
  title: string
  subtitle: string
  difficulty: EscapeDifficulty
  estimatedMinutes: string
  /** 로비 카드 대표 그림(테마 첫 방 씬). */
  cover: string
  closingMessage: string
  closingVerse: string
  rooms: EscapeRoom[]
}

export const ESCAPE_STORAGE_KEY = 'unblind-bible-escape-v1'
export const ESCAPE_PROGRESS_VERSION = 1
export const ESCAPE_HINT_LEVELS = 3

const jesusRooms: EscapeRoom[] = [
  {
    id: 'jesus-1',
    index: 0,
    title: '갈릴리 해변',
    scripture: '마태복음 4:18-20',
    scene: '/escape/jesus-1.jpg',
    sceneAlt: '해변에 닻을 내린 작은 나무배와 그물, 노, 등불이 놓인 갈릴리 호숫가의 아침',
    intro: '아침 햇살이 비치는 갈릴리 해변. 어부들의 물건 속에서 부르심의 단서를 찾아보세요.',
    hotspots: [
      { id: 'net', x: 6, y: 64, w: 28, h: 22, label: '그물 더미', clueId: 'net' },
      { id: 'boat', x: 23, y: 52, w: 35, h: 13, label: '나무배', clueId: 'boat' },
      { id: 'oars', x: 36, y: 65, w: 19, h: 16, label: '노 두 개', clueId: 'oars' },
      { id: 'lantern', x: 83, y: 65, w: 14, h: 19, label: '등불', clueId: 'lantern' },
      { id: 'sun', x: 62, y: 28, w: 12, h: 13, label: '떠오르는 해', flavor: '동이 트는 갈릴리 호수 — 어부들의 하루가 시작됩니다.' },
    ],
    clues: [
      {
        id: 'net',
        icon: '🕸️',
        label: '찢어진 그물',
        detail: '그물을 던지고 있던 두 형제. 예수님은 그들에게 말씀하셨어요. "나를 따라오라, 내가 너희로 사람을 낚는 어부가 되게 하리라."',
        verse: '마태복음 4:19',
      },
      {
        id: 'boat',
        icon: '⛵',
        label: '갈릴리 바다의 작은 배',
        detail: '배에서 그물을 던지던 어부들. 그들을 부르신 곳은 갈릴리 해변입니다.',
        verse: '마태복음 4:18',
      },
      {
        id: 'oars',
        icon: '🛶',
        label: '노 두 개',
        detail: '노와 그물, 배 — 이 모든 물건이 "어부"를 가리킵니다. 부르심은 그들의 일상 한가운데 찾아왔어요.',
        verse: '마태복음 4:20',
      },
      {
        id: 'lantern',
        icon: '🏮',
        label: '새벽 등불',
        detail: '등불이 켜진 이른 아침. 어부들은 곧 그물을 버려두고 예수님을 따랐습니다.',
        verse: '마태복음 4:20',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: "예수님이 베드로와 안드레에게 하신 말씀의 빈칸을 채우세요 — '내가 너희로 사람을 __는 어부가 되게 하리라'",
      placeholder: '한 글자',
      answers: ['낚', '낚는'],
    },
    hints: [
      '그물과 배, 노가 있는 왼쪽 해변을 차례로 살펴보세요.',
      '마태복음 4장 19절을 찾아보세요.',
      "정답은 '낚' — 사람을 낚는 어부.",
    ],
    clearedMessage: '"나를 따라오라" 하신 부르심이 갈릴리 해변의 어부들을 제자로 불렀습니다.',
    clearedVerse: '예수께서 이르시되 나를 따라오라 내가 너희로 사람을 낚는 어부가 되게 하리라 (마태복음 4:19)',
  },
  {
    id: 'jesus-2',
    index: 1,
    title: '가나 혼인잔치',
    scripture: '요한복음 2:1-11',
    scene: '/escape/jesus-2.jpg',
    sceneAlt: '초저녁 혼인 잔치 마당에 놓인 여섯 개의 돌항아리와 빈 포도주잔, 등불이 걸린 마당',
    intro: '사흘째 되는 날 갈릴리 가나의 혼인 잔치. 빈 잔과 돌항아리 사이에 표적의 단서가 숨어 있어요.',
    hotspots: [
      { id: 'jars', x: 2, y: 57, w: 42, h: 31, label: '돌항아리들', clueId: 'jars' },
      { id: 'table', x: 62, y: 51, w: 35, h: 22, label: '연회 탁자와 포도주잔', clueId: 'cup' },
      { id: 'scroll', x: 81, y: 75, w: 13, h: 14, label: '두루마리 초대장', clueId: 'feast' },
      { id: 'sunset', x: 38, y: 18, w: 18, h: 16, label: '마당 너머 노을', flavor: '석양이 드는 잔치 마당 — 손님들이 모여 앉았습니다.' },
    ],
    clues: [
      {
        id: 'jars',
        icon: '🏺',
        label: '돌항아리 여섯 개',
        detail: '유대인의 정결 예식에 쓰는 돌항아리 — 모두 여섯 개, 각각 두세 통씩 담는 크기였습니다.',
        verse: '요한복음 2:6',
      },
      {
        id: 'cup',
        icon: '🍷',
        label: '빈 포도주잔',
        detail: '포도주가 떨어져 잔만 비어 있습니다. 예수님의 어머니가 "포도주가 없는 줄을 아시오니이다" 하고 말씀드렸지요.',
        verse: '요한복음 2:3',
      },
      {
        id: 'feast',
        icon: '📜',
        label: '혼인 잔치 초대',
        detail: '사흘째 되는 날 갈릴리 가나에서 혼인 잔치가 있었고, 예수님의 어머니가 거기 계셨습니다.',
        verse: '요한복음 2:1',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '물을 포도주로 바꾸신 가나의 첫 표적 — 돌항아리 수와 표적 번호를 맞추세요.',
      digits: 2,
      code: '61',
      wheelLabels: ['돌항아리 수', '첫 표적 번호'],
    },
    hints: [
      '왼쪽에 줄지어 선 돌항아리를 세어 보고, 연회 탁자의 초대 두루마리를 확인하세요.',
      '요한복음 2장 6절(항아리 여섯 개)과 11절(첫 번째 표적)을 찾아보세요.',
      '항아리 6개 + 첫 번째 표적 1 → 61.',
    ],
    clearedMessage: '물을 포도주로 바꾸신 첫 표적 — 영광이 나타나고 제자들이 예수님을 믿게 되었습니다.',
    clearedVerse: '예수께서 이 첫 표적을 갈릴리 가나에서 행하여 그의 영광을 나타내시매 제자들이 그를 믿으니라 (요한복음 2:11)',
  },
  {
    id: 'jesus-3',
    index: 2,
    title: '들판의 식탁',
    scripture: '마가복음 6:38-44',
    scene: '/escape/jesus-3.jpg',
    sceneAlt: '초록 들판의 보자기 위에 놓인 다섯 보리떡과 두 마리 생선, 오른쪽에 쌓인 바구니 더미',
    intro: '오천 명이 먹고도 남은 들판의 식탁. 보자기 위의 숫자를 세어 잠금장치를 여세요.',
    hotspots: [
      { id: 'bread', x: 12, y: 61, w: 25, h: 21, label: '보리떡', clueId: 'bread' },
      { id: 'fish', x: 37, y: 69, w: 23, h: 17, label: '물고기', clueId: 'fish' },
      { id: 'baskets', x: 58, y: 48, w: 34, h: 38, label: '바구니 더미', clueId: 'baskets' },
      { id: 'sun', x: 61, y: 14, w: 12, h: 12, label: '오후의 해', flavor: '해가 기울어 가는 들판 — 무리가 가까이 모여 있었습니다.' },
    ],
    clues: [
      {
        id: 'bread',
        icon: '🍞',
        label: '보리떡 다섯 개',
        detail: '"너희에게 떡 몇 개나 있는지 가서 보라" 하시자, "떡 다섯 개와 물고기 두 마리"라 대답했습니다.',
        verse: '마가복음 6:38',
      },
      {
        id: 'fish',
        icon: '🐟',
        label: '물고기 두 마리',
        detail: '한 아이가 가져온 작은 도시락 — 그러나 예수님의 손에 들리자 오천 명이 배불리 먹었습니다.',
        verse: '마가복음 6:41',
      },
      {
        id: 'baskets',
        icon: '🧺',
        label: '열두 바구니',
        detail: '모두 먹고 남은 떡 조각과 생선 조각을 거두니 바구니가 열둘에 가득 찼습니다.',
        verse: '마가복음 6:43',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '들판의 식탁 — 빵과 물고기의 수, 그리고 남은 바구니 수를 맞추세요.',
      digits: 4,
      code: '5212',
      wheelLabels: ['빵', '물고기', '바구니 십', '바구니 일'],
    },
    hints: [
      '보자기 위의 빵과 물고기, 오른쪽 바구니 더미의 단서를 모두 확인하세요.',
      '마가복음 6장 38~43절 — 떡 다섯, 물고기 둘, 바구니 열둘.',
      '5, 2, 12 → 5212.',
    ],
    clearedMessage: '다섯 떡과 두 물고기로 오천 명이 배불리 먹고, 열두 바구니가 남았습니다.',
    clearedVerse: '떡 다섯 개와 물고기 두 마리를 가지사 하늘을 우러러 축하시고 떡을 떼어 제자들에게 주어 사람들에게 나누어 주게 하시고 (마가복음 6:41)',
  },
  {
    id: 'jesus-4',
    index: 3,
    title: '겟세마네의 밤',
    scripture: '마태복음 26:36-45',
    scene: '/escape/jesus-4.jpg',
    sceneAlt: '달빛 아래 감람나무와 등불, 바위 곁에 잠든 세 제자가 있는 겟세마네 동산',
    intro: '달빛 아래 겟세마네 동산. 감람나무와 등불, 잠든 제자들이 세 번의 기도를 가리키고 있어요.',
    hotspots: [
      { id: 'olive', x: 3, y: 34, w: 27, h: 40, label: '감람나무', clueId: 'olive' },
      { id: 'lantern', x: 30, y: 65, w: 12, h: 17, label: '돌 위의 등불', clueId: 'lantern' },
      { id: 'rock', x: 42, y: 66, w: 10, h: 14, label: '평평한 바위', flavor: '예수님이 엎드려 기도하신 자리. 눈을 드니 제자들이 잠들어 있었습니다.' },
      { id: 'disciples', x: 60, y: 63, w: 36, h: 28, label: '잠든 제자들', clueId: 'disciples' },
      { id: 'moon', x: 63, y: 9, w: 13, h: 15, label: '보름달', flavor: '유월절 밤을 밝히는 보름달이 동산 위로 떠올랐습니다.' },
    ],
    clues: [
      {
        id: 'olive',
        icon: '🫒',
        label: '감람나무 그늘 — 첫 번째 기도',
        detail: '"아버지여, 할 수 있거든 이 잔을 내게서 지나가게 하시옵소서. 그러나 나의 원대로 마시옵고 아버지의 원대로 하옵소서."',
        verse: '마태복음 26:39',
      },
      {
        id: 'lantern',
        icon: '🏮',
        label: '등불 곁 — 두 번째 기도',
        detail: '"아버지여, 만일 내가 마시지 않고서는 이 잔이 내게서 지나갈 수 없거든 아버지의 뜻대로 하시옵소서."',
        verse: '마태복음 26:42',
      },
      {
        id: 'disciples',
        icon: '😴',
        label: '잠든 제자들 — 세 번째 기도',
        detail: '예수님은 같은 말씀으로 세 번째 기도하셨습니다. 제자들은 피곤하여 눈을 뜰 수 없었어요.',
        verse: '마태복음 26:44-45',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '세 번의 기도를 마태복음에 기록된 순서대로 눌러 배열하세요.',
      items: [
        { id: 'p1', label: '할 수 있거든 이 잔을 내게서 지나가게 하시옵소서' },
        { id: 'p2', label: '아버지의 뜻대로 하시옵소서' },
        { id: 'p3', label: '같은 말씀으로 다시 기도하시니' },
      ],
      order: ['p1', 'p2', 'p3'],
      displayOrder: ['p2', 'p3', 'p1'],
    },
    hints: [
      '감람나무·등불·잠든 제자를 눌러 세 기도의 기록을 확인하세요.',
      '마태복음 26장 39 → 42 → 44절 순서입니다.',
      "1. '잔을 지나가게 하시옵소서' → 2. '아버지의 뜻대로' → 3. '같은 말씀으로 다시 기도'.",
    ],
    clearedMessage: '세 번 기도하시고, 아버지의 뜻을 마시며 겟세마네를 걸어 나오셨습니다.',
    clearedVerse: '아버지여 만일 내가 마시지 않고서는 이 잔이 내게서 지나갈 수 없거든 아버지의 뜻대로 하시옵소서 (마태복음 26:42)',
  },
  {
    id: 'jesus-5',
    index: 4,
    title: '새벽의 빈 무덤',
    scripture: '요한복음 20:1-8',
    scene: '/escape/jesus-5.jpg',
    sceneAlt: '새벽 햇살이 비치는 동산, 굴려진 큰 돌과 열린 무덤 입구, 돌 위에 놓인 세마포와 수건',
    intro: '동이 트는 동산의 무덤. 굴려진 돌과 남겨진 세마포가 마지막 문의 열쇠입니다.',
    hotspots: [
      { id: 'entrance', x: 61, y: 40, w: 12, h: 27, label: '열린 무덤 입구', clueId: 'entrance' },
      { id: 'stone', x: 73, y: 40, w: 20, h: 28, label: '굴려진 큰 돌', clueId: 'stone' },
      { id: 'linen', x: 71, y: 68, w: 11, h: 15, label: '세마포', clueId: 'linen' },
      { id: 'napkin', x: 82, y: 68, w: 12, h: 13, label: '머리 수건', clueId: 'napkin' },
      { id: 'sunrise', x: 26, y: 26, w: 16, h: 13, label: '새벽 해', flavor: '동틀 녘 햇살이 동산을 비춥니다 — 안식 후 첫날 이른 아침이었습니다.' },
    ],
    clues: [
      {
        id: 'entrance',
        icon: '🕳️',
        label: '텅 빈 무덤 안',
        detail: '안식 후 첫날 이른 아침, 막달라 마리아가 무덤에 이르러 돌이 무덤에서 굴려진 것을 보았습니다. 무덤 안은 비어 있었어요.',
        verse: '요한복음 20:1',
      },
      {
        id: 'stone',
        icon: '🪨',
        label: '굴려진 큰 돌',
        detail: '무덤 문을 막았던 큰 돌이 굴려져 있습니다. 아무도 옮긴 사람이 없는데 말이죠.',
        verse: '요한복음 20:1',
      },
      {
        id: 'linen',
        icon: '🤍',
        label: '세마포',
        detail: '베드로가 무덤에 들어가 세마포가 놓인 것과 머리 수건이 따로 개켜진 것을 보았습니다.',
        verse: '요한복음 20:6-7',
      },
      {
        id: 'napkin',
        icon: '🧻',
        label: '따로 개켜진 수건',
        detail: '머리 수건은 세마포와 함께 놓이지 않고 따로 한 곳에 개켜 있었습니다. 그제서야 그들은 성경을 믿었습니다.',
        verse: '요한복음 20:7-9',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: '빈 무덤이 증언하는 소식 — 예수님의 무엇일까요?',
      placeholder: '두 글자',
      answers: ['부활', '부활하심', '살아나심', '다시 살아나심'],
    },
    hints: [
      '굴려진 돌, 열린 무덤 입구, 무덤 앞 세마포와 수건을 모두 살펴보세요.',
      '요한복음 20장 1~8절을 찾아보세요.',
      "정답은 '부활' — 무덤이 비어 있는 이유입니다.",
    ],
    clearedMessage: '빈 무덤과 개켜진 수건 — 예수님은 다시 살아나셨습니다!',
    clearedVerse: '예수께서 이르시되 나는 부활이요 생명이니 나를 믿는 자는 죽어도 살겠고 (요한복음 11:25)',
  },
]

const oldTestamentRooms: EscapeRoom[] = [
  {
    id: 'ot-1',
    index: 0,
    title: '시내산과 장막',
    scripture: '출애굽기 20장 · 25장',
    scene: '/escape/ot-1.jpg',
    sceneAlt: '광야에 세운 장막 성소와 일곱 등잔 금등대, 진설병 상, 분향단, 두 돌판',
    intro: '시내산 아래 세워진 장막. 두 돌판과 성소의 기구들이 언약의 길을 가리킵니다.',
    hotspots: [
      { id: 'tablets', x: 11, y: 70, w: 23, h: 22, label: '두 돌판', clueId: 'tablets' },
      { id: 'lampstand', x: 8, y: 37, w: 19, h: 31, label: '금등대', clueId: 'lampstand' },
      { id: 'incense', x: 39, y: 63, w: 22, h: 18, label: '분향단', clueId: 'incense' },
      { id: 'bread', x: 70, y: 55, w: 24, h: 27, label: '진설병 상', clueId: 'bread' },
      { id: 'tent', x: 30, y: 26, w: 40, h: 26, label: '성소의 휘장', flavor: '하나님이 이스라엘 가운데 거하시는 장막 — 구름이 성막 위에 머물렀습니다 (출애굽기 40:34).' },
    ],
    clues: [
      {
        id: 'tablets',
        icon: '🪨',
        label: '십계명의 두 돌판',
        detail: '하나님이 직접 새기신 언약의 말씀 — 시내산에서 이스라엘 백성에게 주셨습니다.',
        verse: '출애굽기 20:1-17',
      },
      {
        id: 'lampstand',
        icon: '🕎',
        label: '순금 등대',
        detail: '성소 왼쪽에 둔 일곱 등잔 금등대. 마른 등잔을 끄지 않고 밤마다 불을 밝히게 하셨습니다.',
        verse: '출애굽기 25:31-37',
      },
      {
        id: 'incense',
        icon: '🏺',
        label: '분향단',
        detail: '아침저녁으로 향을 사르며 하나님께 드리는 분향단. 향기로운 단이 성소 입구를 지켰습니다.',
        verse: '출애굽기 30:1-8',
      },
      {
        id: 'bread',
        icon: '🍞',
        label: '진설병 상',
        detail: '성소 오른쪽 떡상 위에 열두 떡을 두고 매 안식일마다 새 떡으로 바쳤습니다.',
        verse: '출애굽기 25:30',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '언약의 여정 — 출애굽기의 사건을 일어난 순서대로 눌러 배열하세요.',
      items: [
        { id: 'exodus', label: '애굽에서 탈출' },
        { id: 'redsea', label: '홍해를 건넘' },
        { id: 'sinai', label: '시내산에서 언약을 받음' },
        { id: 'tabernacle', label: '성막을 지음' },
      ],
      order: ['exodus', 'redsea', 'sinai', 'tabernacle'],
      displayOrder: ['sinai', 'tabernacle', 'exodus', 'redsea'],
    },
    hints: [
      '돌판·등대·분향단·진설병 상을 모두 눌러 단서를 모으세요.',
      '출애굽기 12장(탈출) → 14장(홍해) → 19~20장(시내산 언약) → 25~40장(성막).',
      '애굽 탈출 → 홍해 → 시내산 언약 → 성막.',
    ],
    clearedMessage: '구원하시고 언약을 주시고 함께 거하시는 하나님 — 장막의 길이 열렸습니다.',
    clearedVerse: '여호와께서 이르시되 내가 애굽 사람에게 행한 것을 너희가 보았고 독수리 날개로 너희를 업어 내게로 인도하였음을 너희가 보았느니라 (출애굽기 19:4)',
  },
  {
    id: 'ot-2',
    index: 1,
    title: '애굽의 마지막 밤',
    scripture: '출애굽기 7-12장',
    scene: '/escape/ot-2.jpg',
    sceneAlt: '밤의 애굽 거리, 피를 바른 문설주와 문 안의 가족, 나일 강가의 개구리, 하늘의 메뚜기 떼와 검은 폭풍',
    intro: '열 가지 재앙이 지나간 밤. 재앙과 유월절의 단서를 차례로 찾아 순서를 밝히세요.',
    hotspots: [
      { id: 'doorpost', x: 11, y: 32, w: 24, h: 13, label: '피를 바른 문설주', clueId: 'doorpost' },
      { id: 'lamp', x: 38, y: 37, w: 10, h: 17, label: '집의 등불', flavor: '문 안에서는 가족이 허리에 띠를 띠고 서둘러 유월절 음식을 먹고 있습니다.' },
      { id: 'locusts', x: 52, y: 12, w: 27, h: 22, label: '메뚜기 떼', clueId: 'locusts' },
      { id: 'darkness', x: 72, y: 40, w: 23, h: 22, label: '사흘 어둠', clueId: 'darkness' },
      { id: 'frogs', x: 59, y: 74, w: 38, h: 22, label: '개구리 떼', clueId: 'frogs' },
    ],
    clues: [
      {
        id: 'doorpost',
        icon: '🚪',
        label: '어린 양의 피',
        detail: '가족이 어린 양을 잡아 그 피를 문설주와 인방에 바르고, 급히 먹는 것이 유월절입니다.',
        verse: '출애굽기 12:7-11',
      },
      {
        id: 'frogs',
        icon: '🐸',
        label: '개구리 재앙',
        detail: '둘째 재앙 — 나일 강에 개구리가 가득 올라와 바로의 궁과 모든 집을 덮었습니다.',
        verse: '출애굽기 8:2-6',
      },
      {
        id: 'locusts',
        icon: '🦗',
        label: '메뚜기 재앙',
        detail: '여덟째 재앙 — 동풍이 불어온 메뚜기 떼가 밭의 모든 채소를 먹어 버렸습니다.',
        verse: '출애굽기 10:12-15',
      },
      {
        id: 'darkness',
        icon: '🌑',
        label: '어둠 재앙',
        detail: '아홉째 재앙 — 사흘 동안 캄캄한 어둠이 애굽 온 땅을 덮었습니다.',
        verse: '출애굽기 10:21-23',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '재앙과 마지막 밤을 일어난 순서대로 눌러 배열하세요.',
      items: [
        { id: 'frogs', label: '개구리의 재앙' },
        { id: 'locusts', label: '메뚜기의 재앙' },
        { id: 'darkness', label: '어둠의 재앙' },
        { id: 'passover', label: '어린 양의 피, 유월절 밤' },
      ],
      order: ['frogs', 'locusts', 'darkness', 'passover'],
      displayOrder: ['locusts', 'passover', 'darkness', 'frogs'],
    },
    hints: [
      '피를 바른 문설주, 개구리, 메뚜기, 어두운 하늘을 차례로 누르세요.',
      '출애굽기 8:2(개구리) → 10:4(메뚜기) → 10:22(어둠) → 12:7(유월절).',
      '개구리 → 메뚜기 → 어둠 → 어린 양의 피.',
    ],
    clearedMessage: '유월절 어린 양의 피로 죽음이 넘어가고, 이스라엘은 애굽에서 걸어 나왔습니다.',
    clearedVerse: '내가 피를 볼 때에 너희를 넘어가리니 재앙이 너희에게 임하지 아니하리니 (출애굽기 12:13)',
  },
  {
    id: 'ot-3',
    index: 2,
    title: '여리고 성문',
    scripture: '여호수아 6:1-20',
    scene: '/escape/ot-3.jpg',
    sceneAlt: '굳게 닫힌 여리고 성벽과 성문, 양각 나팔을 부는 제사장들, 언약궤를 멘 제사장들',
    intro: '굳게 닫힌 여리고 성. 하루 한 바퀴, 일곱째 날 일곱 바퀴 — 세 개의 숫자를 맞히세요.',
    hotspots: [
      { id: 'walls', x: 13, y: 27, w: 48, h: 34, label: '여리고 성벽과 성문', clueId: 'walls' },
      { id: 'shofars', x: 11, y: 65, w: 36, h: 29, label: '나팔 부는 제사장들', clueId: 'shofars' },
      { id: 'ark', x: 60, y: 61, w: 23, h: 20, label: '언약궤', clueId: 'ark' },
      { id: 'crowd', x: 84, y: 65, w: 12, h: 18, label: '행군하는 백성', flavor: '일곱째 날, 백성은 소리치지 않고 제사장의 나팔 소리에 맞춰 성을 돌았습니다.' },
    ],
    clues: [
      {
        id: 'walls',
        icon: '🏰',
        label: '굳게 닫힌 성문',
        detail: '여리고는 이스라엘 자손 때문에 굳게 닫혀 있었습니다. "너희는 성을 돌되 여섯 날 동안 성을 돌고…"',
        verse: '여호수아 6:1-3',
      },
      {
        id: 'shofars',
        icon: '📯',
        label: '일곱 제사장의 나팔',
        detail: '제사장 일곱 명이 양각 나팔을 들고 궤 앞에서 행진하며, 일곱째 날에는 일곱 번 성을 돌고 나팔을 불었습니다.',
        verse: '여호수아 6:4 · 6:15',
      },
      {
        id: 'ark',
        icon: '📦',
        label: '언약궤',
        detail: '이스라엘 군사들이 여호와의 궤를 앞세우고 하루에 한 번씩 성을 돌았습니다.',
        verse: '여호수아 6:6-9',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '여섯째 날까지 하루 한 바퀴, 일곱째 날 일곱 바퀴, 일곱 제사장의 나팔 — 세 숫자를 맞추세요.',
      digits: 3,
      code: '677',
      wheelLabels: ['하루씩 돈 날', '일곱째 날 바퀴', '나팔 수'],
    },
    hints: [
      '성벽, 나팔 부는 제사장들, 언약궤를 눌러 단서를 모두 모으세요.',
      '여호수아 6장 3~4절과 15절 — 6일, 7바퀴, 7나팔.',
      '도는 날 6, 일곱째 날 바퀴 7, 나팔 7 → 677.',
    ],
    clearedMessage: '나팔 소리와 큰 외침과 함께 성벽이 무너져 내렸습니다.',
    clearedVerse: '백성이 외치며 나팔을 불매 백성이 나팔 소리를 내는 동시에 크게 소리 지르니 성이 무너져 내린지라 (여호수아 6:20)',
  },
  {
    id: 'ot-4',
    index: 3,
    title: '다윗의 동굴',
    scripture: '사무엘상 17장 · 24장',
    scene: '/escape/ot-4.jpg',
    sceneAlt: '광야 동굴 안, 바위 위의 물맷돌 주머니와 두루마리, 벽에 기댄 수금, 동굴 밖 양 떼',
    intro: '광야의 동굴. 물맷돌 다섯 개와 수금, 두루마리가 다윗의 이야기를 들려줍니다.',
    hotspots: [
      { id: 'cave', x: 12, y: 25, w: 28, h: 36, label: '동굴 입구', clueId: 'cave' },
      { id: 'sling', x: 5, y: 70, w: 31, h: 20, label: '물맷돌 주머니', clueId: 'sling' },
      { id: 'scroll', x: 41, y: 72, w: 22, h: 21, label: '펼친 두루마리', clueId: 'scroll' },
      { id: 'harp', x: 78, y: 50, w: 19, h: 38, label: '수금', clueId: 'harp' },
      { id: 'sheep', x: 62, y: 52, w: 16, h: 13, label: '양 떼', flavor: '동굴 밖 계곡의 양 떼 — 다윗은 목동이었습니다.' },
    ],
    clues: [
      {
        id: 'cave',
        icon: '🕳️',
        label: '엔게디의 동굴',
        detail: '사울이 양의 우리 곁에 이르러 동굴에 들어갔고, 다윗은 그 옷자락을 가만히 베었지만 그를 죽이지 않았습니다.',
        verse: '사무엘상 24:3-7',
      },
      {
        id: 'sling',
        icon: '🪨',
        label: '물맷돌 다섯 개',
        detail: '다윗이 시냇가에서 오리발이 고운 돌 다섯 개를 주워 주머니에 넣고 물맷돌을 손에 들었습니다.',
        verse: '사무엘상 17:40',
      },
      {
        id: 'scroll',
        icon: '📜',
        label: '두루마리의 빈칸',
        detail: '"이 전쟁은 여호와의 싸움이니라." 다윗은 골리앗을 향해 그 싸움의 주인이 누구인지 선포했습니다.',
        verse: '사무엘상 17:47',
      },
      {
        id: 'harp',
        icon: '🎵',
        label: '수금',
        detail: '악기를 잘 다루던 베들레헴의 목동 — 사울을 살려 주고도 왕관을 탐하지 않았습니다.',
        verse: '사무엘상 16:18 · 24:6',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: "두루마리 빈칸 암호 — '이 전쟁은 ______의 싸움이니라'",
      placeholder: '이름',
      answers: ['여호와', '하나님', '여호와의'],
    },
    hints: [
      '동굴 입구, 물맷돌 주머니, 두루마리, 수금을 모두 눌러 보세요.',
      '사무엘상 17장 45~47절과 24장을 찾아보세요.',
      "정답은 '여호와' ('하나님'도 인정) — 이 전쟁은 여호와의 싸움입니다.",
    ],
    clearedMessage: '목동의 물맷돌과 용서의 마음 — 다윗은 여호와의 싸움을 믿었습니다.',
    clearedVerse: '또 이 온 회중이 여호와께서 구원하시는 것은 창과 칼로 하심이 아니라 하는 것을 알게 되리니 이 전쟁은 여호와께 속하였음이니라 (사무엘상 17:47)',
  },
  {
    id: 'ot-5',
    index: 4,
    title: '바벨론 창문',
    scripture: '다니엘 6:10-23',
    scene: '/escape/ot-5.jpg',
    sceneAlt: '달빛 드는 바벨론 다락방, 예루살렘을 향해 열린 창가에서 기도하는 다니엘과 마을 아래 사자굴',
    intro: '포로로 끌려온 바벨론의 다락방. 열린 창과 사자굴이 기도하는 사람의 비밀을 품고 있어요.',
    hotspots: [
      { id: 'window', x: 57, y: 11, w: 34, h: 38, label: '열린 창문', clueId: 'window' },
      { id: 'man', x: 16, y: 44, w: 22, h: 44, label: '기도하는 다니엘', clueId: 'man' },
      { id: 'table', x: 39, y: 60, w: 28, h: 20, label: '등불과 두루마리', clueId: 'table' },
      { id: 'lions', x: 70, y: 50, w: 20, h: 14, label: '사자굴', clueId: 'lions' },
      { id: 'shelf', x: 21, y: 28, w: 16, h: 14, label: '벽 선반의 등불', flavor: '벽 선반엔 기름 항아리와 등불이 놓여 있습니다 — 다니엘의 방.' },
    ],
    clues: [
      {
        id: 'window',
        icon: '🪟',
        label: '예루살렘을 향한 창',
        detail: '다니엘은 자기의 집에 들어가 다락방의 창을 열고, 예루살렘을 향하여 무릎을 꿇고 기도했습니다.',
        verse: '다니엘 6:10',
      },
      {
        id: 'man',
        icon: '🙏',
        label: '하루 세 번의 기도',
        detail: '그가 전에 하던 대로 하루 세 번씩 기도하며 감사하였습니다. 금령이 내려도 멈추지 않았어요.',
        verse: '다니엘 6:10',
      },
      {
        id: 'table',
        icon: '🏮',
        label: '해 질 무렵에도 켜진 등불',
        detail: '해가 질 무렵에도 창가의 등불을 켜고 두루마리를 펼친 채 기도했습니다.',
        verse: '다니엘 6:10',
      },
      {
        id: 'lions',
        icon: '🦁',
        label: '사자굴',
        detail: '다니엘이 사자굴에 던져졌으나 하나님께서 천사를 보내 사자의 입을 막으셨습니다. 해가 하나도 없었습니다.',
        verse: '다니엘 6:16-22',
      },
    ],
    puzzle: {
      kind: 'choice',
      prompt: '다니엘은 하루에 몇 번, 어느 방향을 향해 기도했을까요?',
      options: [
        { id: 'b', label: '하루 한 번, 동쪽을 향해' },
        { id: 'a', label: '하루 세 번, 예루살렘을 향해' },
        { id: 'c', label: '하루 일곱 번, 사자를 마주 보고' },
        { id: 'd', label: '안식일마다, 성전 뜰을 향해' },
      ],
      answerId: 'a',
    },
    hints: [
      '창문, 기도하는 다니엘, 창가의 두루마리, 사자굴을 눌러 보세요.',
      '다니엘 6장 10절과 16~22절을 확인하세요.',
      '하루 세 번, 예루살렘을 향해 — 예루살렘을 향한 창 앞에서 기도했습니다.',
    ],
    clearedMessage: '금령보다 하나님을 택한 다니엘 — 사자굴도 창문 앞의 기도를 막지 못했습니다.',
    clearedVerse: '내 하나님이 천사를 보내사 사자의 입을 봉하셨으므로 사자가 나를 상하지 못하였고 (다니엘 6:22)',
  },
]

const actsRooms: EscapeRoom[] = [
  {
    id: 'acts-1',
    index: 0,
    title: '마가의 다락방',
    scripture: '사도행전 2:1-12',
    scene: '/escape/acts-1.jpg',
    sceneAlt: '바람에 커튼이 날리는 다락방, 기도하는 무리 머리 위의 불의 혀와 오른쪽 탁자',
    intro: '오순절, 한 곳에 모인 무리. 바람과 불의 혀, 모인 사람 수가 잠금장치의 단서!',
    hotspots: [
      { id: 'window', x: 5, y: 18, w: 23, h: 40, label: '바람에 날리는 창', clueId: 'wind' },
      { id: 'flames', x: 29, y: 42, w: 45, h: 16, label: '불의 혀', clueId: 'flames' },
      { id: 'people', x: 22, y: 58, w: 44, h: 32, label: '모여 기도하는 무리', clueId: 'crowd' },
      { id: 'table', x: 67, y: 58, w: 17, h: 27, label: '떡과 잔의 탁자', flavor: '탁자 위에 떡과 잔이 놓여 있습니다 — 오순절에 함께 모인 다락방.' },
      { id: 'scroll', x: 84, y: 64, w: 14, h: 14, label: '두루마리', flavor: '펼쳐진 두루마리 — 성령 강림 전부터 오순절을 기다리며 모인 자리였습니다.' },
    ],
    clues: [
      {
        id: 'wind',
        icon: '💨',
        label: '급하고 강한 바람',
        detail: '홀연히 하늘로부터 급하고 강한 바람 같은 소리가 있어 온 집에 가득하였습니다.',
        verse: '사도행전 2:2',
      },
      {
        id: 'flames',
        icon: '🔥',
        label: '불의 혀',
        detail: '불의 혀같이 갈라지는 것이 각 사람 위에 임하여 성령의 충만함을 받았습니다.',
        verse: '사도행전 2:3-4',
      },
      {
        id: 'crowd',
        icon: '👥',
        label: '약 120명이 모인 무리',
        detail: '오순절 전에 한 곳에 모여 기도하던 무리는 약 120명이었습니다.',
        verse: '사도행전 1:15',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '마가의 다락방에 함께 모인 제자의 수를 맞추세요.',
      digits: 3,
      code: '120',
      wheelLabels: ['백의 자리', '십의 자리', '일의 자리'],
    },
    hints: [
      '바람에 날리는 창, 불의 혀, 모여 있는 무리를 눌러 보세요.',
      '사도행전 1장 15절과 2장 1~4절을 찾아보세요.',
      '약 120명 → 120.',
    ],
    clearedMessage: '성령이 임하시고 다락방의 무리가 담대히 증인으로 나아가기 시작했습니다.',
    clearedVerse: '오직 성령이 너희에게 임하시면 너희가 권능을 받고 땅 끝까지 이르러 내 증인이 되리라 (사도행전 1:8)',
  },
  {
    id: 'acts-2',
    index: 1,
    title: '빌립보 감옥의 밤',
    scripture: '사도행전 16:25-34',
    scene: '/escape/acts-2.jpg',
    sceneAlt: '한밤중 돌 감옥, 왼쪽 기둥의 쇠사슬과 열린 철문, 창가 달빛, 탁자 위의 쪽지와 등불',
    intro: '한밤중 빌립보 감옥. 쇠사슬과 달빛, 간수의 쪽지가 밤의 비밀을 가리킵니다.',
    hotspots: [
      { id: 'chains', x: 6, y: 30, w: 18, h: 40, label: '쇠사슬', clueId: 'chains' },
      { id: 'gate', x: 25, y: 28, w: 22, h: 52, label: '열린 감옥 문', clueId: 'gate' },
      { id: 'lamp', x: 47, y: 54, w: 17, h: 21, label: '돌턱 위의 등불', flavor: '등불이 감옥 안을 비춥니다 — 기도와 찬송이 울리던 밤이었습니다.' },
      { id: 'window', x: 74, y: 18, w: 20, h: 36, label: '달빛 드는 창', clueId: 'window' },
      { id: 'note', x: 71, y: 62, w: 28, h: 22, label: '탁자의 쪽지', clueId: 'note' },
    ],
    clues: [
      {
        id: 'chains',
        icon: '⛓️',
        label: '쇠사슬과 매 맞은 등',
        detail: '바울과 실라는 옷을 벗겨 매를 맞고 옥에 갇혔으나, 한밤중에 기도하고 하나님을 찬송했습니다.',
        verse: '사도행전 16:23-25',
      },
      {
        id: 'gate',
        icon: '🚪',
        label: '열린 감옥 문',
        detail: '갑자기 큰 지진이 나서 옥터가 움직이고 문이 모두 열리고 각 사람의 결박이 풀렸습니다.',
        verse: '사도행전 16:26',
      },
      {
        id: 'window',
        icon: '🌙',
        label: '한밤중의 달빛',
        detail: '때는 한밤중 — 죄수들이 듣는 가운데 바울과 실라가 기도하고 찬송했습니다.',
        verse: '사도행전 16:25',
      },
      {
        id: 'note',
        icon: '🗒️',
        label: '간수의 질문',
        detail: '간수가 떨며 물었습니다. "내가 어떻게 하여야 구원을 받으리이까?"',
        verse: '사도행전 16:29-31',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: "간수의 질문의 빈칸 — '내가 어떻게 하여야 ______을 받으리이까?'",
      placeholder: '두 글자',
      answers: ['구원', '구원을'],
    },
    hints: [
      '쇠사슬, 열린 문, 달빛 드는 창, 탁자의 쪽지를 모두 눌러 보세요.',
      '사도행전 16장 25~31절을 찾아보세요.',
      "정답은 '구원' — '주 예수를 믿으라. 그리하면 너와 네 집이 구원을 받으리라.'",
    ],
    clearedMessage: '한밤중의 찬송이 감옥 문을 열고, 간수와 그의 온 집이 구원을 받았습니다.',
    clearedVerse: '이르되 주 예수를 믿으라 그리하면 너와 네 집이 구원을 받으리라 하고 (사도행전 16:31)',
  },
  {
    id: 'acts-3',
    index: 2,
    title: '전도여행 지도',
    scripture: '사도행전 13-19장',
    scene: '/escape/acts-3.jpg',
    sceneAlt: '탁자 위 지중해 지도, 불꽃·깃발·기둥 표식과 섬, 나침반과 배 모형',
    intro: '책상 위에 펼쳐진 지중해 지도. 네 표식을 찾아 바울의 발자취를 순서대로 이어 보세요.',
    hotspots: [
      { id: 'antioch', x: 70, y: 42, w: 11, h: 17, label: '불꽃 표식', clueId: 'antioch' },
      { id: 'cyprus', x: 41, y: 57, w: 22, h: 12, label: '바다 위의 섬', clueId: 'cyprus' },
      { id: 'pisidian', x: 31, y: 50, w: 10, h: 16, label: '깃발 표식', clueId: 'pisidian' },
      { id: 'ephesus', x: 12, y: 58, w: 10, h: 16, label: '기둥 표식', clueId: 'ephesus' },
      { id: 'ship', x: 5, y: 21, w: 21, h: 22, label: '배 모형', flavor: '배를 타고 항해하며 복음을 전하던 전도 여행 (사도행전 13:4).' },
      { id: 'compass', x: 74, y: 67, w: 17, h: 21, label: '나침반', flavor: '땅 끝까지 이르라는 증인의 길을 가리키는 나침반.' },
    ],
    clues: [
      {
        id: 'antioch',
        icon: '🔥',
        label: '안디옥 — 1차 여행의 출발지',
        detail: '시리아 안디옥 교회가 바울과 바나바에게 안수하고 전도여행을 떠나보냈습니다.',
        verse: '사도행전 13:1-3',
      },
      {
        id: 'cyprus',
        icon: '🏝️',
        label: '구브로 섬',
        detail: '두 사람은 배를 타고 구브로 섬 살라미에 이르러 유대인의 회당에서 하나님의 말씀을 전했습니다.',
        verse: '사도행전 13:4-5',
      },
      {
        id: 'pisidian',
        icon: '🚩',
        label: '비시디아 안디옥',
        detail: '안디옥에서 육로로 올라가 회당에서 담대히 전파하며 이방인에게까지 복음이 이르렀습니다.',
        verse: '사도행전 13:14-16',
      },
      {
        id: 'ephesus',
        icon: '🏛️',
        label: '에베소',
        detail: '2차 여행의 끝이자 3차 여행의 거점 — 바울이 두 해 동안 하나님의 말씀을 가르친 곳입니다.',
        verse: '사도행전 18:19 · 19:1-10',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '바울의 전도여행 — 발자취 순서대로 눌러 배열하세요.',
      items: [
        { id: 'antioch', label: '안디옥' },
        { id: 'cyprus', label: '구브로' },
        { id: 'pisidian', label: '비시디아 안디옥' },
        { id: 'ephesus', label: '에베소' },
      ],
      order: ['antioch', 'cyprus', 'pisidian', 'ephesus'],
      displayOrder: ['pisidian', 'ephesus', 'antioch', 'cyprus'],
    },
    hints: [
      '지도 위 불꽃·섬·깃발·기둥 표식을 차례로 눌러 보세요.',
      '사도행전 13:1~4 → 13:14 → 18:19~19:1 순서입니다.',
      '안디옥 → 구브로 → 비시디아 안디옥 → 에베소.',
    ],
    clearedMessage: '안디옥에서 에베소까지 — 복음의 발자취가 지중해를 가로질렀습니다.',
    clearedVerse: '그들이 섬기는 것을 우리가 알지 못하되 이는 너희가 알지 못하는 신이라 하였도다 내가 너희에게 알게 하여 주려 하노니 (사도행전 17:23)',
  },
  {
    id: 'acts-4',
    index: 3,
    title: '아덴 아레오바고',
    scripture: '사도행전 17:22-31',
    scene: '/escape/acts-4.jpg',
    sceneAlt: '노을 지는 아덴 언덕, 제단과 철학자들, 별이 뜨는 하늘, 바위 위 두루마리와 아크로폴리스',
    intro: '철학자들이 모인 아덴 아레오바고. "알지 못하는 신" 제단이 가리키는 분을 찾아보세요.',
    hotspots: [
      { id: 'philosophers', x: 11, y: 43, w: 30, h: 36, label: '철학자들', clueId: 'philosophers' },
      { id: 'altar', x: 41, y: 54, w: 19, h: 27, label: '제단', clueId: 'altar' },
      { id: 'stars', x: 52, y: 2, w: 46, h: 22, label: '별자리', clueId: 'stars' },
      { id: 'scroll', x: 68, y: 66, w: 28, h: 26, label: '바위 위 두루마리', clueId: 'scroll' },
      { id: 'acropolis', x: 60, y: 28, w: 34, h: 21, label: '아크로폴리스', flavor: '언덕 위 아덴의 신전들 — 바울은 그 도시의 모든 우상에 마음이 답답하여 이곳에 섰습니다 (사도행전 17:16).' },
    ],
    clues: [
      {
        id: 'philosophers',
        icon: '🏛️',
        label: '에피쿠로스와 스토아 철학자들',
        detail: '철학자들이 바울과 논쟁하며 "그가 전하는 이 새 교훈은 무엇인가" 하고 아레오바고로 데려갔습니다.',
        verse: '사도행전 17:18-19',
      },
      {
        id: 'altar',
        icon: '🔥',
        label: '알지 못하는 신에게',
        detail: '바울이 지나가다가 본 제단에 "알지 못하는 신에게"라 새겨져 있었습니다. 바울은 그 신을 알려 주기 시작했습니다.',
        verse: '사도행전 17:23',
      },
      {
        id: 'stars',
        icon: '✨',
        label: '별자리와 하늘',
        detail: '"우주와 그 가운데 있는 만물을 지으신 하나님은 하늘과 땅의 주이시니" — 바울은 창조주를 선포했습니다.',
        verse: '사도행전 17:24-26',
      },
      {
        id: 'scroll',
        icon: '📜',
        label: '아레오바고의 선포',
        detail: '"우리가 그를 힘입어 살며 기동하며 존재하느니라" — 바울은 아덴의 시인까지 인용하며 하나님을 전했습니다.',
        verse: '사도행전 17:28',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: "바울이 아덴에서 전한 분 — '천지와 바다와 만물을 지으신 ______'",
      placeholder: '세 글자',
      answers: ['하나님', '창조주', '참하나님'],
    },
    hints: [
      '철학자들, 제단, 별자리, 바위 위 두루마리를 모두 눌러 보세요.',
      '사도행전 17장 22~31절을 찾아보세요.',
      "정답은 '하나님' ('창조주'도 인정) — 천지와 만물을 지으신 분입니다.",
    ],
    clearedMessage: '"알지 못하는 신"이 아니라 — 천지를 지으신 살아 계신 하나님을 아덴에서 선포했습니다.',
    clearedVerse: '우주와 그 가운데 있는 만물을 지으신 하나님께서는 하늘과 땅의 주시라 (사도행전 17:24)',
  },
  {
    id: 'acts-5',
    index: 4,
    title: '멜리데 섬과 로마',
    scripture: '사도행전 27-28장',
    scene: '/escape/acts-5.jpg',
    sceneAlt: '동이 트는 멜리데 해변, 부서진 배와 닻, 모닥불과 독사, 오른쪽 오두막과 이정표',
    intro: '난파 끝에 닿은 멜리데 섬. 마지막 잠금장치 — 배에 함께 탄 사람의 수를 맞히세요.',
    hotspots: [
      { id: 'ship', x: 4, y: 30, w: 25, h: 34, label: '난파선', clueId: 'ship' },
      { id: 'anchor', x: 29, y: 58, w: 12, h: 18, label: '해변의 닻', clueId: 'anchor' },
      { id: 'basket', x: 43, y: 69, w: 8, h: 13, label: '빵 바구니', flavor: '모닥불 곁 빵 한 바구니 — 멜리데 사람들이 차려 준 음식입니다.' },
      { id: 'fire', x: 51, y: 54, w: 13, h: 18, label: '모닥불', clueId: 'fire' },
      { id: 'viper', x: 64, y: 68, w: 12, h: 14, label: '독사', clueId: 'viper' },
      { id: 'hut', x: 71, y: 29, w: 27, h: 32, label: '원주민의 오두막', clueId: 'hut' },
      { id: 'milestone', x: 86, y: 66, w: 10, h: 16, label: '길가의 표석', clueId: 'milestone' },
    ],
    clues: [
      {
        id: 'ship',
        icon: '🚢',
        label: '난파선',
        detail: '알렉산드리아 배를 타고 가던 사람이 모두 276명이었습니다. 배는 파선하고 모두 안전하게 뭍에 닿았습니다.',
        verse: '사도행전 27:37 · 27:44',
      },
      {
        id: 'anchor',
        icon: '⚓',
        label: '닻 넷',
        detail: '배의 고물에서 닻 네 개를 던지고 날이 새기를 기다렸습니다.',
        verse: '사도행전 27:29',
      },
      {
        id: 'fire',
        icon: '🔥',
        label: '모닥불',
        detail: '비 오고 추운 날이라 멜리데 사람들이 불을 피워 바울 일행을 영접했습니다.',
        verse: '사도행전 28:2',
      },
      {
        id: 'viper',
        icon: '🐍',
        label: '독사',
        detail: '바울이 전나무 가지를 담아 불에 넣을 때 독사가 나와 손에 붙었으나 아무 해가 없었습니다.',
        verse: '사도행전 28:3-5',
      },
      {
        id: 'hut',
        icon: '🏠',
        label: '보블리오의 집',
        detail: '섬의 우두머리 보블리오의 집에 머물며 병든 사람들을 고쳐 주었습니다.',
        verse: '사도행전 28:7-9',
      },
      {
        id: 'milestone',
        icon: '🪧',
        label: '로마로 향하는 길',
        detail: '두 달 후 알렉산드리아 배를 타고 로마에 이르러, 가택에 머물며 담대히 하나님의 나라를 전했습니다.',
        verse: '사도행전 28:11-31',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '난파한 배에 함께 탄 사람은 모두 몇 명일까요?',
      digits: 3,
      code: '276',
      wheelLabels: ['백의 자리', '십의 자리', '일의 자리'],
    },
    hints: [
      '닻, 모닥불, 독사, 난파선, 오두막과 표석을 모두 눌러 보세요.',
      '사도행전 27장 37절 — 한 배에 탄 자가 모두 몇 명인지 적혀 있습니다.',
      '276명 → 276.',
    ],
    clearedMessage: '난파와 독사와 사자 굴을 지나 — 복음은 땅 끝 로마까지 도착했습니다.',
    clearedVerse: '바울이 거주하는 그 집에 이르도록 그를 지키게 하였더라 (사도행전 28:16)',
  },
]

export const ESCAPE_THEMES: readonly EscapeTheme[] = [
  {
    id: 'jesus',
    title: '예수님의 공생애',
    subtitle: '갈릴리에서 빈 무덤까지',
    difficulty: '하',
    estimatedMinutes: '8~10분',
    cover: '/escape/jesus-1.jpg',
    closingMessage: '갈릴리 해변의 부르심에서 빈 무덤의 소망까지 — 예수님의 공생애를 따라 걸었습니다.',
    closingVerse: '예수께서 이르시되 내가 곧 길이요 진리요 생명이니 나로 말미암지 않고는 아버지께로 올 자가 없느니라 (요한복음 14:6)',
    rooms: jesusRooms,
  },
  {
    id: 'old-testament',
    title: '구약',
    subtitle: '언약의 열쇠, 출애굽에서 포로기까지',
    difficulty: '중',
    estimatedMinutes: '12~15분',
    cover: '/escape/ot-1.jpg',
    closingMessage: '두 돌판에서 사자굴까지 — 언약의 열쇠를 차례로 열었습니다.',
    closingVerse: '그런즉 너는 오늘 알라. 네 하나님 여호와는 하나님이시요 신실하신 하나님이시라. 그를 사랑하고 그의 계명을 지키는 자에게는 천 대까지의 언약을 이행하시며 인애를 베푸시되 (신명기 7:9)',
    rooms: oldTestamentRooms,
  },
  {
    id: 'acts',
    title: '사도행전',
    subtitle: '안디옥에서 로마까지',
    difficulty: '상',
    estimatedMinutes: '15~20분',
    cover: '/escape/acts-1.jpg',
    closingMessage: '다락방에서 로마까지 — 사도행전의 증인의 길을 끝까지 달렸습니다.',
    closingVerse: '오직 성령이 너희에게 임하시면 너희가 권능을 받고 예루살렘과 온 유대와 사마리아와 땅 끝까지 이르러 내 증인이 되리라 하시니라 (사도행전 1:8)',
    rooms: actsRooms,
  },
] as const

export const ESCAPE_THEME_IDS: readonly EscapeThemeId[] = ESCAPE_THEMES.map((theme) => theme.id)

export function isValidThemeId(value: string): value is EscapeThemeId {
  return (ESCAPE_THEME_IDS as readonly string[]).includes(value)
}

export function getTheme(themeId: EscapeThemeId): EscapeTheme {
  const theme = ESCAPE_THEMES.find((item) => item.id === themeId)
  if (!theme) throw new Error(`Unknown escape theme: ${themeId}`)
  return theme
}

export function getNextTheme(themeId: EscapeThemeId): EscapeTheme | null {
  const index = ESCAPE_THEME_IDS.indexOf(themeId)
  return ESCAPE_THEMES[index + 1] ?? null
}

export function getRoom(themeId: EscapeThemeId, roomIndex: number): EscapeRoom | undefined {
  return getTheme(themeId).rooms[roomIndex]
}

export function getHotspot(room: EscapeRoom, hotspotId: string): EscapeHotspot | undefined {
  return room.hotspots.find((spot) => spot.id === hotspotId)
}

export function getClue(room: EscapeRoom, clueId: string): EscapeClue | undefined {
  return room.clues.find((clue) => clue.id === clueId)
}

/** 방의 단서 핫스팟(장식 제외)만 반환. */
export function getClueHotspots(room: EscapeRoom): EscapeHotspot[] {
  return room.hotspots.filter((spot) => Boolean(spot.clueId) && Boolean(getClue(room, spot.clueId as string)))
}

export function getRoomHints(room: EscapeRoom): string[] {
  return room.hints.slice(0, ESCAPE_HINT_LEVELS)
}

export function normalizeKeyword(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[.,!?~"'`’‘“”·…\-_()[\]{}]/g, '')
    .trim()
}

export type EscapePuzzleAnswer = string | string[]

/** 방 잠금장치 정답 검증 — dial: 코드 문자열, sequence: 순서 id 배열, keyword: 문자열, choice: 선택지 id. */
export function isPuzzleSolved(room: EscapeRoom, answer: EscapePuzzleAnswer): boolean {
  const puzzle = room.puzzle
  switch (puzzle.kind) {
    case 'dial':
      return typeof answer === 'string' && answer.length === puzzle.digits && answer === puzzle.code
    case 'sequence':
      return (
        Array.isArray(answer) &&
        answer.length === puzzle.order.length &&
        answer.every((id, index) => id === puzzle.order[index])
      )
    case 'keyword': {
      if (typeof answer !== 'string') return false
      const normalized = normalizeKeyword(answer)
      if (!normalized) return false
      return puzzle.answers.some((candidate) => normalizeKeyword(candidate) === normalized)
    }
    case 'choice':
      return typeof answer === 'string' && answer === puzzle.answerId
  }
}

/** 방마다 필요한 기본 숫자 다이얼 상태. */
export function createDialValue(room: EscapeRoom): string {
  return room.puzzle.kind === 'dial' ? '0'.repeat(room.puzzle.digits) : ''
}

// ── 진행 상태 (localStorage) ──────────────────────────────────────────────

export type EscapeBestRecord = {
  elapsedMs: number
  hintsUsed: number
  achievedAt: number
}

export type EscapeThemeProgress = {
  /** 이어서 풀 현재 방 index (0..4). 완료 후에는 4. */
  roomIndex: number
  /** 방 id → 수집한 단서 id 목록. */
  collected: Record<string, string[]>
  /** 방 id → 열어 본 힌트 단계 (0..3). */
  hintLevels: Record<string, number>
  /** 테마 전체에서 사용한 힌트 수. */
  hintsUsed: number
  /** 테마 전체 누적 시간(ms). */
  elapsedMs: number
  clearedRooms: string[]
  completed: boolean
  /** 마지막 완료 결과. */
  lastResult: { elapsedMs: number; hintsUsed: number } | null
  best: EscapeBestRecord | null
}

export type EscapeProgress = {
  version: number
  themes: Partial<Record<EscapeThemeId, EscapeThemeProgress>>
}

export function createThemeProgress(): EscapeThemeProgress {
  return {
    roomIndex: 0,
    collected: {},
    hintLevels: {},
    hintsUsed: 0,
    elapsedMs: 0,
    clearedRooms: [],
    completed: false,
    lastResult: null,
    best: null,
  }
}

export function createProgress(): EscapeProgress {
  return { version: ESCAPE_PROGRESS_VERSION, themes: {} }
}

export function getThemeProgress(progress: EscapeProgress, themeId: EscapeThemeId): EscapeThemeProgress {
  return progress.themes[themeId] ?? createThemeProgress()
}

function cloneProgress(progress: EscapeProgress): EscapeProgress {
  return {
    version: ESCAPE_PROGRESS_VERSION,
    themes: Object.fromEntries(
      Object.entries(progress.themes).map(([id, value]) => [id, cloneThemeProgress(value as EscapeThemeProgress)]),
    ) as Partial<Record<EscapeThemeId, EscapeThemeProgress>>,
  }
}

function cloneThemeProgress(progress: EscapeThemeProgress): EscapeThemeProgress {
  return {
    roomIndex: progress.roomIndex,
    collected: Object.fromEntries(Object.entries(progress.collected).map(([key, value]) => [key, [...value]])),
    hintLevels: { ...progress.hintLevels },
    hintsUsed: progress.hintsUsed,
    elapsedMs: progress.elapsedMs,
    clearedRooms: [...progress.clearedRooms],
    completed: progress.completed,
    lastResult: progress.lastResult ? { ...progress.lastResult } : null,
    best: progress.best ? { ...progress.best } : null,
  }
}

function sanitizeThemeProgress(raw: unknown, theme: EscapeTheme): EscapeThemeProgress {
  const fallback = createThemeProgress()
  if (!raw || typeof raw !== 'object') return fallback
  const value = raw as Record<string, unknown>
  const roomIds = new Set(theme.rooms.map((room) => room.id))
  const next = createThemeProgress()

  if (typeof value.roomIndex === 'number' && Number.isFinite(value.roomIndex)) {
    next.roomIndex = Math.min(theme.rooms.length - 1, Math.max(0, Math.floor(value.roomIndex)))
  }

  if (value.collected && typeof value.collected === 'object') {
    for (const room of theme.rooms) {
      const ids = (value.collected as Record<string, unknown>)[room.id]
      if (!Array.isArray(ids)) continue
      const valid = room.clues.map((clue) => clue.id)
      next.collected[room.id] = ids.filter((id): id is string => typeof id === 'string' && valid.includes(id))
    }
  }

  if (value.hintLevels && typeof value.hintLevels === 'object') {
    for (const room of theme.rooms) {
      const level = (value.hintLevels as Record<string, unknown>)[room.id]
      if (typeof level === 'number' && Number.isFinite(level)) {
        next.hintLevels[room.id] = Math.min(ESCAPE_HINT_LEVELS, Math.max(0, Math.floor(level)))
      }
    }
  }

  if (typeof value.hintsUsed === 'number' && Number.isFinite(value.hintsUsed)) {
    next.hintsUsed = Math.max(0, Math.floor(value.hintsUsed))
  }
  if (typeof value.elapsedMs === 'number' && Number.isFinite(value.elapsedMs)) {
    next.elapsedMs = Math.max(0, Math.floor(value.elapsedMs))
  }
  if (Array.isArray(value.clearedRooms)) {
    next.clearedRooms = value.clearedRooms.filter(
      (id): id is string => typeof id === 'string' && roomIds.has(id),
    )
  }
  if (typeof value.completed === 'boolean') next.completed = value.completed
  if (value.lastResult && typeof value.lastResult === 'object') {
    const last = value.lastResult as Record<string, unknown>
    if (typeof last.elapsedMs === 'number' && typeof last.hintsUsed === 'number') {
      next.lastResult = {
        elapsedMs: Math.max(0, Math.floor(last.elapsedMs)),
        hintsUsed: Math.max(0, Math.floor(last.hintsUsed)),
      }
    }
  }
  if (value.best && typeof value.best === 'object') {
    const best = value.best as Record<string, unknown>
    if (typeof best.elapsedMs === 'number' && typeof best.hintsUsed === 'number') {
      next.best = {
        elapsedMs: Math.max(0, Math.floor(best.elapsedMs)),
        hintsUsed: Math.max(0, Math.floor(best.hintsUsed)),
        achievedAt: typeof best.achievedAt === 'number' ? best.achievedAt : 0,
      }
    }
  }

  return next
}

export function parseProgress(raw: string | null | undefined): EscapeProgress {
  const empty = createProgress()
  if (!raw) return empty
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return empty
  }
  if (!parsed || typeof parsed !== 'object') return empty
  const themes = (parsed as { themes?: unknown }).themes
  if (!themes || typeof themes !== 'object') return empty

  const next = createProgress()
  for (const theme of ESCAPE_THEMES) {
    const entry = (themes as Record<string, unknown>)[theme.id]
    if (entry) next.themes[theme.id] = sanitizeThemeProgress(entry, theme)
  }
  return next
}

export function serializeProgress(progress: EscapeProgress): string {
  return JSON.stringify({ version: ESCAPE_PROGRESS_VERSION, themes: progress.themes })
}

export type EscapeStorage = Pick<Storage, 'getItem' | 'setItem'>

export function loadProgress(storage: EscapeStorage | null | undefined): EscapeProgress {
  if (!storage) return createProgress()
  try {
    return parseProgress(storage.getItem(ESCAPE_STORAGE_KEY))
  } catch {
    return createProgress()
  }
}

export function saveProgress(storage: EscapeStorage | null | undefined, progress: EscapeProgress): boolean {
  if (!storage) return false
  try {
    storage.setItem(ESCAPE_STORAGE_KEY, serializeProgress(progress))
    return true
  } catch {
    return false
  }
}

function ensureTheme(progress: EscapeProgress, themeId: EscapeThemeId): EscapeThemeProgress {
  if (!progress.themes[themeId]) progress.themes[themeId] = createThemeProgress()
  return progress.themes[themeId] as EscapeThemeProgress
}

/** 방에서 단서를 수집한다. 이미 가진 단서라도 중복 저장하지 않는다. */
export function collectClue(
  progress: EscapeProgress,
  themeId: EscapeThemeId,
  roomId: string,
  clueId: string,
): EscapeProgress {
  const theme = getTheme(themeId)
  const room = theme.rooms.find((item) => item.id === roomId)
  if (!room || !getClue(room, clueId)) return progress
  const next = cloneProgress(progress)
  const themeProgress = ensureTheme(next, themeId)
  const current = themeProgress.collected[roomId] ?? []
  if (!current.includes(clueId)) {
    themeProgress.collected[roomId] = [...current, clueId]
  }
  return next
}

export type HintRevealResult = {
  progress: EscapeProgress
  level: number
  hint: string | null
  /** 이번에 새 힌트를 열었는지 여부. */
  revealed: boolean
}

/** 다음 힌트 단계를 한 단계 공개하고 사용 횟수를 1 늘린다. 이미 3단계면 변화 없음. */
export function revealNextHint(
  progress: EscapeProgress,
  themeId: EscapeThemeId,
  roomId: string,
): HintRevealResult {
  const room = getTheme(themeId).rooms.find((item) => item.id === roomId)
  if (!room) return { progress, level: 0, hint: null, revealed: false }
  const currentLevel = getThemeProgress(progress, themeId).hintLevels[roomId] ?? 0
  const hints = getRoomHints(room)
  if (currentLevel >= hints.length) {
    return { progress, level: currentLevel, hint: null, revealed: false }
  }
  const nextLevel = currentLevel + 1
  const next = cloneProgress(progress)
  const themeProgress = ensureTheme(next, themeId)
  themeProgress.hintLevels[roomId] = nextLevel
  themeProgress.hintsUsed += 1
  return { progress: next, level: nextLevel, hint: hints[nextLevel - 1], revealed: true }
}

/** 경과 시간을 누적한다(음수/비정상 값 무시). */
export function addElapsed(
  progress: EscapeProgress,
  themeId: EscapeThemeId,
  deltaMs: number,
): EscapeProgress {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return progress
  const next = cloneProgress(progress)
  const themeProgress = ensureTheme(next, themeId)
  themeProgress.elapsedMs += Math.floor(deltaMs)
  return next
}

function isBetterRecord(elapsedMs: number, hintsUsed: number, best: EscapeBestRecord | null): boolean {
  if (!best) return true
  if (elapsedMs !== best.elapsedMs) return elapsedMs < best.elapsedMs
  return hintsUsed < best.hintsUsed
}

export type RoomClearResult = {
  progress: EscapeProgress
  /** 마지막 방을 깨서 테마 전체가 완료되었는지. */
  themeCompleted: boolean
  /** 이번 클리어로 최고 기록을 갱신했는지. */
  newBest: boolean
  /** 결과 화면에 쓸 이번 테마 결과. */
  result: { elapsedMs: number; hintsUsed: number }
}

/** 방을 클리어 처리한다. 마지막 방이면 테마 완료와 최고 기록 갱신을 함께 처리한다. */
export function completeRoom(
  progress: EscapeProgress,
  themeId: EscapeThemeId,
  roomId: string,
  now: number = Date.now(),
): RoomClearResult {
  const theme = getTheme(themeId)
  const room = theme.rooms.find((item) => item.id === roomId)
  if (!room) {
    const current = getThemeProgress(progress, themeId)
    return {
      progress,
      themeCompleted: current.completed,
      newBest: false,
      result: current.lastResult ?? { elapsedMs: current.elapsedMs, hintsUsed: current.hintsUsed },
    }
  }

  const next = cloneProgress(progress)
  const themeProgress = ensureTheme(next, themeId)
  if (!themeProgress.clearedRooms.includes(roomId)) {
    themeProgress.clearedRooms.push(roomId)
    themeProgress.clearedRooms.sort((a, b) => {
      const ai = theme.rooms.findIndex((item) => item.id === a)
      const bi = theme.rooms.findIndex((item) => item.id === b)
      return ai - bi
    })
  }

  const isLast = room.index === theme.rooms.length - 1
  const allCleared = theme.rooms.every((item) => themeProgress.clearedRooms.includes(item.id))
  let themeCompleted = false
  let newBest = false

  if (isLast && allCleared) {
    themeCompleted = true
    const result = { elapsedMs: themeProgress.elapsedMs, hintsUsed: themeProgress.hintsUsed }
    themeProgress.completed = true
    themeProgress.roomIndex = theme.rooms.length - 1
    themeProgress.lastResult = result
    if (isBetterRecord(result.elapsedMs, result.hintsUsed, themeProgress.best)) {
      themeProgress.best = { ...result, achievedAt: now }
      newBest = true
    }
  } else if (!themeProgress.completed) {
    themeProgress.roomIndex = Math.min(theme.rooms.length - 1, room.index + 1)
  }

  const result = isLast
    ? (themeProgress.lastResult ?? { elapsedMs: themeProgress.elapsedMs, hintsUsed: themeProgress.hintsUsed })
    : { elapsedMs: themeProgress.elapsedMs, hintsUsed: themeProgress.hintsUsed }

  return { progress: next, themeCompleted, newBest, result }
}

/** 처음부터 다시 하기 — 최고 기록은 남기고 진행만 초기화한다. */
export function resetTheme(progress: EscapeProgress, themeId: EscapeThemeId): EscapeProgress {
  const next = cloneProgress(progress)
  const previous = next.themes[themeId]
  const fresh = createThemeProgress()
  fresh.best = previous?.best ?? null
  next.themes[themeId] = fresh
  return next
}

export function getClearedRoomCount(progress: EscapeProgress, themeId: EscapeThemeId): number {
  return getThemeProgress(progress, themeId).clearedRooms.length
}

export function isThemeInProgress(progress: EscapeProgress, themeId: EscapeThemeId): boolean {
  const entry = progress.themes[themeId]
  if (!entry || entry.completed) return false
  return entry.elapsedMs > 0 || entry.clearedRooms.length > 0 || Object.keys(entry.collected).length > 0
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60)
    return `${hours}시간 ${minutes % 60}분`
  }
  if (minutes === 0) return `${seconds}초`
  return `${minutes}분 ${seconds}초`
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function buildShareText(
  theme: EscapeTheme,
  result: { elapsedMs: number; hintsUsed: number },
): string {
  const hintLabel = result.hintsUsed === 0 ? '노힌트 ✨' : `힌트 ${result.hintsUsed}개`
  return [
    `🔐 바이블 방탈출 — ${theme.title} (난이도 ${theme.difficulty})`,
    `⏱ ${formatElapsed(result.elapsedMs)} · ${hintLabel}`,
    `${theme.subtitle}`,
    `"${theme.closingVerse}"`,
    '언블라인드 · 바이블 방탈출',
  ].join('\n')
}
