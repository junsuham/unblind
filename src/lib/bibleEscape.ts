/**
 * 바이블 방탈출 — 4개 테마 × 5개 방의 순수 데이터·정답 검증·진행 상태 로직.
 * React에 의존하지 않는 순수 모듈이라 단위 테스트에서 그대로 검증한다.
 */

export type EscapeThemeId = 'new-year' | 'jesus' | 'old-testament' | 'acts'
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

const newYearRooms: EscapeRoom[] = [
  {
    id: 'newyear-1',
    index: 0,
    title: '에벤에셀의 돌단',
    scripture: '사무엘상 7:2-17',
    scene: '/escape/newyear-1.jpg',
    sceneAlt: '별이 쏟아지는 밤 언덕, 불씨가 놓인 둥근 돌단과 세워 둔 기념의 돌, 돌 위의 등불과 물 항아리, 두루마리 상자',
    intro: '한 해의 끝자락, 별이 뜨는 밤 언덕. 돌단과 항아리, 두루마리 상자와 기념의 돌에서 미스바 그날의 숫자를 모아 다이얼을 여세요.',
    hotspots: [
      { id: 'ebenezer-stone', x: 15.5, y: 16.5, w: 17, h: 29.5, label: '세워 둔 기념의 돌', clueId: 'ebenezer' },
      { id: 'altar', x: 22, y: 47.5, w: 30.5, h: 29.5, label: '불 피운 돌단', clueId: 'offering' },
      { id: 'lantern', x: 68, y: 43.5, w: 11.5, h: 22, label: '돌 위의 등불', flavor: '별빛 아래 놓인 등불 — 이스라엘이 미스바에서 온종일 금식하며 기도하던 밤입니다 (사무엘상 7:6).' },
      { id: 'jar', x: 8.5, y: 66.5, w: 14.5, h: 23, label: '물 항아리', clueId: 'water' },
      { id: 'scrollbox', x: 66.5, y: 71, w: 23, h: 23, label: '두루마리 상자', clueId: 'circuit' },
      { id: 'stars', x: 58, y: 4, w: 36, h: 18, label: '별 쏟아지는 밤하늘', flavor: '한 해의 마지막 밤, 언덕 위로 별이 쏟아집니다 — "여호와께서 여기까지 우리를 도우셨다."' },
    ],
    clues: [
      {
        id: 'water',
        icon: '🏺',
        label: '물 항아리',
        detail: '이스라엘 자손이 미스바에 모여 물을 길어 여호와 앞에 붓고 그 날 종일 금식하며 "우리가 여호와께 범죄하였나이다" 하고 고백했습니다. 미스바의 회개는 온종일 이어졌습니다.',
        verse: '사무엘상 7:6',
      },
      {
        id: 'offering',
        icon: '🔥',
        label: '불 피운 돌단',
        detail: '블레셋 사람들이 쳐들어오자 사무엘이 젖 먹는 어린 양 하나를 가져다가 온전한 번제를 여호와께 드리고 이스라엘을 위하여 부르짖으매, 여호와께서 응답하셨습니다.',
        verse: '사무엘상 7:9',
      },
      {
        id: 'circuit',
        icon: '📜',
        label: '두루마리 상자',
        detail: '사무엘은 해마다 벧엘과 길갈과 미스바로 순회하여 그 모든 곳에서 이스라엘을 다스렸고, 자기 집이 있는 라마로 돌아오곤 했습니다.',
        verse: '사무엘상 7:16-17',
      },
      {
        id: 'ebenezer',
        icon: '🪨',
        label: '세워 둔 기념의 돌',
        detail: '궤가 기럇여아림에 들어간 날부터 이십 년 동안 오래 있은지라 이스라엘 온 족속이 여호와를 사모하니라. 그 뒤 사무엘이 돌을 취하여 미스바와 센 사이에 세워 이르되 "여호와께서 여기까지 우리를 도우셨다" 하고 그 이름을 에벤에셀이라 하니라.',
        verse: '사무엘상 7:2 · 7:12',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt:
        '미스바의 밤 — ① 궤가 기럇여아림에 들어간 날부터 이스라엘이 여호와를 사모하기까지 흐른 세월(년) ② 사무엘이 번제로 드린 어린 양의 수 ③ 사무엘이 해마다 순회하며 이스라엘을 다스린 성읍의 수. 네 자리를 맞추세요.',
      digits: 4,
      code: '2013',
      wheelLabels: ['세월 십', '세월 일', '어린 양', '순회 성읍'],
    },
    hints: [
      '기념의 돌, 돌단, 물 항아리, 두루마리 상자의 단서를 모두 모으세요.',
      '기념의 돌에서 기럇여아림의 세월을, 돌단에서 어린 양의 수를, 두루마리 상자에서 사무엘이 순회한 성읍을 세어 보세요.',
      '이십 년(20) · 어린 양 1 · 순회한 성읍 3곳(벧엘·길갈·미스바) → 2013.',
    ],
    clearedMessage: '"여호와께서 여기까지 우리를 도우셨다" — 한 해를 돌아보는 언덕 위에 에벤에셀의 돌이 세워졌습니다.',
    clearedVerse: '사무엘이 돌을 취하여 미스바와 센 사이에 세워 이르되 여호와께서 여기까지 우리를 도우셨다 하고 그 이름을 에벤에셀이라 하니라 (사무엘상 7:12)',
  },
  {
    id: 'newyear-2',
    index: 1,
    title: '감사의 등불과 방',
    scripture: '데살로니가전서 5:16-18',
    scene: '/escape/newyear-2.jpg',
    sceneAlt: '따뜻한 목조 다락방, 천장에 매달린 세 개의 등불과 눈 내리는 창, 기도 방석과 펼친 책, 감사 쪽지와 머그컵, 한 해의 짐 보따리',
    intro: '한 해의 짐을 내려놓고 감사로 채우는 목조 다락방. 등불과 기도 방석, 감사 쪽지가 가리키는 말씀의 순서를 밝히세요.',
    hotspots: [
      { id: 'lanterns', x: 19.5, y: 17.5, w: 21, h: 22, label: '세 개의 등불', clueId: 'rejoice' },
      { id: 'window', x: 65.5, y: 20, w: 23, h: 37, label: '눈 내리는 창', flavor: '창밖에는 눈이 소리 없이 쌓입니다 — 한 해의 마지막 밤, 다락방은 등불로 따뜻합니다.' },
      { id: 'book', x: 52, y: 59.5, w: 18, h: 12, label: '펼쳐진 책', flavor: '의자 위에 펼쳐진 책 — 등불 아래에서 말씀을 묵상하던 자리입니다.' },
      { id: 'cushion', x: 39, y: 72, w: 24, h: 15, label: '기도 방석', clueId: 'pray' },
      { id: 'note', x: 76.5, y: 68, w: 23, h: 22, label: '감사 쪽지와 머그컵', clueId: 'thanks' },
      { id: 'bundles', x: 2.5, y: 58.5, w: 26, h: 29, label: '한 해의 짐 보따리', clueId: 'load' },
    ],
    clues: [
      {
        id: 'rejoice',
        icon: '🏮',
        label: '세 개의 등불',
        detail: '"항상 기뻐하라" — 꺼질 듯 기울던 밤에도 세 개의 등불은 꺼지지 않았습니다. 바울은 형편이 아니라 주 안에서 늘 기뻐하라고 명했습니다.',
        verse: '데살로니가전서 5:16',
      },
      {
        id: 'pray',
        icon: '🙏',
        label: '기도 방석',
        detail: '"쉬지 말고 기도하라" — 방 한가운데 무릎 꿇는 자리가 놓여 있습니다. 기도는 끊긴 숨을 다시 이어 주는 등불입니다.',
        verse: '데살로니가전서 5:17',
      },
      {
        id: 'thanks',
        icon: '💌',
        label: '감사 쪽지',
        detail: '"범사에 감사하라" — 쪽지에는 한 해 동안 받은 작은 은혜들이 빼곡합니다. 좋은 일만이 아니라 모든 일 가운데 감사를 적어 두었습니다.',
        verse: '데살로니가전서 5:18',
      },
      {
        id: 'load',
        icon: '🎒',
        label: '한 해의 짐 보따리',
        detail: '무거운 짐을 내려놓고 보니 남는 것은 감사뿐입니다. 바울은 "이것이 그리스도 예수 안에서 너희를 향하신 하나님의 뜻이니라" 하고 답합니다.',
        verse: '데살로니가전서 5:18',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '감사의 등불과 방 — 데살로니가전서 5장, 바울이 남긴 세 가지 명령과 그 결론을 성경에 기록된 순서대로 눌러 배열하세요.',
      items: [
        { id: 'rejoice', label: '항상 기뻐하라' },
        { id: 'pray', label: '쉬지 말고 기도하라' },
        { id: 'thanks', label: '범사에 감사하라' },
        { id: 'voice', label: '이것이 그리스도 예수 안에서 너희를 향하신 하나님의 뜻이니라' },
      ],
      order: ['rejoice', 'pray', 'thanks', 'voice'],
      displayOrder: ['thanks', 'voice', 'rejoice', 'pray'],
    },
    hints: [
      '천장의 등불 세 개, 기도 방석, 감사 쪽지, 짐 보따리를 차례로 눌러 절 표시를 확인하세요.',
      '절 표시 순서는 16절(기뻐하라) → 17절(기도하라) → 18절(감사하라, 하나님의 뜻)입니다.',
      '항상 기뻐하라 → 쉬지 말고 기도하라 → 범사에 감사하라 → 이것이 하나님의 뜻이니라.',
    ],
    clearedMessage: '한 해의 짐을 내려놓은 다락방에 감사의 등불이 환히 켜졌습니다.',
    clearedVerse: '항상 기뻐하라 쉬지 말고 기도하라 범사에 감사하라 이것이 그리스도 예수 안에서 너희를 향하신 하나님의 뜻이니라 (데살로니가전서 5:16-18)',
  },
  {
    id: 'newyear-3',
    index: 2,
    title: '새 옷을 입는 거울의 방',
    scripture: '고린도후서 5:17',
    scene: '/escape/newyear-3.jpg',
    sceneAlt: '아침 햇살 드는 방, 가운데 세워진 큰 거울과 왼쪽 벽의 낡은 망토, 작은 의자 위 모래시계, 오른쪽의 새 흰 겉옷과 올리브 가지, 창밖의 새 길',
    intro: '새 옷을 입는 거울의 방. 낡은 망토와 모래시계, 새 흰 겉옷과 거울이 가리키는 말씀을 거울 앞에서 밝히세요.',
    hotspots: [
      { id: 'cloak', x: 13, y: 20.5, w: 13.5, h: 40.5, label: '낡은 망토', clueId: 'old' },
      { id: 'hourglass', x: 6.5, y: 61.5, w: 9.5, h: 17, label: '모래시계', clueId: 'time' },
      { id: 'mirror', x: 28.5, y: 19, w: 25.5, h: 58, label: '큰 거울', clueId: 'creature' },
      { id: 'robe', x: 58.5, y: 24.5, w: 16.5, h: 46, label: '새 흰 겉옷', clueId: 'new' },
      { id: 'window', x: 77, y: 12, w: 18.5, h: 44, label: '창밖의 새 길', flavor: '창밖으로 아침 길이 굽어 보입니다 — 이전 것은 지나갔으니 새 길이 열렸습니다 (고린도후서 5:17).' },
      { id: 'olive', x: 78, y: 58, w: 19.5, h: 36, label: '올리브 가지', flavor: '화병에 꽂힌 올리브 가지 — 홍수 뒤 새 잎을 물고 온 비둘기처럼, 새 계절의 표징입니다 (창세기 8:11).' },
    ],
    clues: [
      {
        id: 'old',
        icon: '🧥',
        label: '낡은 망토',
        detail: '"이전 것은 지나갔으니" — 한 해 동안 입었던 낡은 망토는 이제 벗어 겁니다. 바울은 지나간 것이 끝났다고 선언합니다.',
        verse: '고린도후서 5:17',
      },
      {
        id: 'time',
        icon: '⏳',
        label: '모래시계',
        detail: '모래가 다 떨어져 갑니다. 그 변화는 시간이 흘러 저절로 되는 일이 아니라, 그리스도 안에 있을 때 일어납니다.',
        verse: '고린도후서 5:17',
      },
      {
        id: 'creature',
        icon: '🪞',
        label: '큰 거울',
        detail: '"그런즉 누구든지 그리스도 안에 있으면 새로운 피조물이라." 거울이 비추는 것은 겉모습이 아니라 그리스도 안에서 새로워진 사람입니다.',
        verse: '고린도후서 5:17',
      },
      {
        id: 'new',
        icon: '🤍',
        label: '새 흰 겉옷',
        detail: '낡은 망토 대신 입은 새 흰 겉옷. 바울은 이처럼 새로워진 사람을 두고 "보라" 하고 외칩니다 — 그 뒤에 이어지는 두 글자가 거울의 잠금 열쇠입니다.',
        verse: '고린도후서 5:17',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: "거울의 방 — '이전 것은 지나갔으니 보라' 다음에 이어지는 말씀을 두 글자로 입력하세요.",
      placeholder: '두 글자',
      answers: ['새것', '새것이되었도다', '보라새것이되었도다'],
    },
    hints: [
      '낡은 망토, 모래시계, 거울, 새 흰 겉옷의 단서를 모두 모아 고린도후서 5:17을 떠올려 보세요.',
      '"이전 것은 지나갔으니 보라" 다음에 이어지는 말씀을 찾아보세요 — \'새로운 피조물\'이라 부르는 이유이기도 합니다.',
      "정답은 '새것' — '보라 새 것이 되었도다.'",
    ],
    clearedMessage: '낡은 망토를 벗고 새 흰 옷을 입듯 — 그리스도 안에서 새 피조물이 되었습니다.',
    clearedVerse: '그런즉 누구든지 그리스도 안에 있으면 새로운 피조물이라 이전 것은 지나갔으니 보라 새 것이 되었도다 (고린도후서 5:17)',
  },
  {
    id: 'newyear-4',
    index: 3,
    title: '파수꾼의 새벽 망대',
    scripture: '시편 130:5-6 · 이사야 60:1',
    scene: '/escape/newyear-4.jpg',
    sceneAlt: '밤이 저물고 동이 트는 성벽 위 망대, 탑 안의 청동 종과 하늘의 새벽별, 벽의 등불, 난간 위 모래시계와 나침반, 멀리 분홍빛 지평선',
    intro: '자정에서 새벽으로 넘어가는 성벽 위 망대. 청동 종과 모래시계, 등불과 새벽별의 단서에서 세 자리를 세어 내세요.',
    hotspots: [
      { id: 'star', x: 28, y: 12, w: 10, h: 10, label: '새벽별', clueId: 'morningstar' },
      { id: 'bell', x: 68.5, y: 15, w: 14, h: 25, label: '탑 안의 청동 종', clueId: 'bell' },
      { id: 'sunrise', x: 5, y: 40, w: 38, h: 17, label: '동이 트는 지평선', flavor: '멀리 도시 너머로 첫빛이 번집니다 — 밤이 깊을수록 아침은 가까워집니다.' },
      { id: 'lamp', x: 30.5, y: 62, w: 9, h: 18, label: '성벽의 등불', clueId: 'watch' },
      { id: 'hourglass', x: 5, y: 67, w: 9, h: 17, label: '난간 위 모래시계', clueId: 'hourglass' },
      { id: 'compass', x: 49.5, y: 75, w: 13.5, h: 20, label: '펼쳐진 나침반', flavor: '나침반 바늘이 가리키는 곳은 동쪽 — 해가 뜨는 새 아침의 방향입니다.' },
    ],
    clues: [
      {
        id: 'bell',
        icon: '🔔',
        label: '탑 안의 청동 종',
        detail: '탑 안의 청동 종은 밤이 가장 깊어질 때 — 자정, 곧 밤 열두 시에 울립니다. 종소리와 함께 한 해가 저물고 새해가 시작됩니다.',
        verse: '시편 130:6',
      },
      {
        id: 'hourglass',
        icon: '⏳',
        label: '난간 위 모래시계',
        detail: '"파수꾼이 아침을 기다림보다 내 영혼이 주를 더 기다리나니 참으로 파수꾼이 아침을 기다림보다 더하도다." — 시편 130편 6절. 이 한 절에 \'아침\'이라는 말이 몇 번 나오는지 세어 보세요.',
        verse: '시편 130:6',
      },
      {
        id: 'watch',
        icon: '🏮',
        label: '성벽의 등불',
        detail: '"나 곧 내 영혼은 여호와를 기다리며 나는 주의 말씀을 바라는도다." 꺼지지 않는 등불처럼 파수꾼은 주의 말씀을 기다리며 밤을 지킵니다.',
        verse: '시편 130:5',
      },
      {
        id: 'morningstar',
        icon: '✨',
        label: '새벽별',
        detail: '"일어나라 빛을 발하라 이는 네 빛이 이르렀고 여호와의 영광이 네 위에 임하였음이니라." 새벽별이 지기 전에 새해의 빛이 떠오릅니다.',
        verse: '이사야 60:1',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt:
        "자정의 종과 파수꾼의 노래 — ① 탑 안의 종이 울리는 자정의 시각(시) ② 모래시계 단서에 적힌 시편 130편 6절에서 '아침'이 나오는 횟수. 세 자리를 맞추세요.",
      digits: 3,
      code: '122',
      wheelLabels: ['자정 십', '자정 일', '아침 횟수'],
    },
    hints: [
      '탑 안의 청동 종, 난간 위 모래시계, 성벽의 등불, 하늘의 새벽별의 단서를 모두 모으세요.',
      "종은 자정(밤 열두 시)에 울리고, 시편 130편 6절에는 '아침'이 몇 번 나오는지 세어 보세요.",
      '자정 12시 + 아침 2회 → 122.',
    ],
    clearedMessage: '자정의 종이 열두 번 울리고 — 파수꾼은 아침을 기다리며 새해의 빛을 맞았습니다.',
    clearedVerse: '나 곧 내 영혼은 여호와를 기다리며 나는 주의 말씀을 바라는도다 파수꾼이 아침을 기다림보다 내 영혼이 주를 더 기다리나니 (시편 130:5-6)',
  },
  {
    id: 'newyear-5',
    index: 4,
    title: '새 아침의 문',
    scripture: '요한계시록 21:5 · 예레미야 29:11',
    scene: '/escape/newyear-5.jpg',
    sceneAlt: '황금빛 새벽이 쏟아지는 활짝 열린 성문, 왼쪽 빛줄기와 돌 위의 황금 열쇠, 오른쪽 빈 두루마리와 올리브 나무 위의 비둘기',
    intro: '황금빛 새벽이 쏟아져 들어오는 열린 성문. 두루마리와 비둘기에게 나뉘어 적힌 약속을 하나로 이어 보세요.',
    hotspots: [
      { id: 'rays', x: 4, y: 10, w: 21, h: 21, label: '빛줄기', flavor: '구름 사이로 쏟아지는 새벽 빛줄기 — 새 아침이 문 안으로 들어옵니다.' },
      { id: 'key', x: 10.5, y: 68.5, w: 13.5, h: 12.5, label: '돌 위의 황금 열쇠', clueId: 'key' },
      { id: 'gate', x: 34, y: 33, w: 32.5, h: 40, label: '활짝 열린 성문', clueId: 'gate' },
      { id: 'dove', x: 74, y: 15, w: 22, h: 22, label: '올리브 나무 위 비둘기', clueId: 'promise' },
      { id: 'scroll', x: 73, y: 70.5, w: 20, h: 20.5, label: '펼쳐진 두루마리', clueId: 'scroll' },
    ],
    clues: [
      {
        id: 'gate',
        icon: '🚪',
        label: '활짝 열린 성문',
        detail: '한 해의 문이 닫히고 새 아침의 문이 활짝 열렸습니다. 보좌에 앉으신 이가 이르시되 "보라 내가 만물을 새롭게 하노라" 하시고 또 이르시되 "이 말은 신실하고 참되니 기록하라" 하십니다.',
        verse: '요한계시록 21:5',
      },
      {
        id: 'key',
        icon: '🗝️',
        label: '돌 위의 황금 열쇠',
        detail: '새해의 문을 여는 열쇠는 어제의 실패가 아니라 오늘 주시는 새 마음입니다. "보라 내가 만물을 새롭게 하노라" — 새 아침의 약속이 열쇠입니다.',
        verse: '요한계시록 21:5',
      },
      {
        id: 'scroll',
        icon: '📜',
        label: '펼쳐진 두루마리',
        detail: '두루마리에는 예레미야 29:11의 앞부분이 적혀 있습니다. "여호와의 말씀이니라 너희를 향한 나의 생각을 내가 아나니 평안이요 재앙이 아니니라 …" — 뒷부분은 올리브 나무 위 비둘기가 알려 줍니다.',
        verse: '예레미야 29:11',
      },
      {
        id: 'promise',
        icon: '🕊️',
        label: '올리브 나무 위 비둘기',
        detail: '바벨론에서 칠십 년이 차면 너희를 돌아오게 하겠다는 약속에 이어, 예레미야 29:11은 이렇게 끝납니다. "… 너희에게 미래와 희망을 주는 것이니라."',
        verse: '예레미야 29:11',
      },
    ],
    puzzle: {
      kind: 'choice',
      prompt: '새 아침의 문 — 두루마리와 비둘기에게 나뉘어 적힌 예레미야 29:11의 말씀을 바르게 이은 것을 고르세요.',
      options: [
        { id: 'b', label: '평안이요 너희에게 재앙이 아니요 너희에게 소망을 주는 생각이니라' },
        { id: 'a', label: '평안이요 재앙이 아니니라 너희에게 미래와 희망을 주는 것이니라' },
        { id: 'c', label: '재앙이요 평안이 아니니라 너희에게 미래와 희망을 주는 것이니라' },
        { id: 'd', label: '평안이요 재앙이 아니니라 너희에게 미래와 희망을 주는 것은 너희의 몫이라' },
      ],
      answerId: 'a',
    },
    hints: [
      '두루마리와 올리브 나무 위 비둘기의 단서를 합쳐 예레미야 29:11을 완성해 보세요.',
      "앞부분은 '평안이요 재앙이 아니니라', 뒷부분은 '너희에게 미래와 희망을 주는 것이니라' — 예레미야 29:11 개역개정 본문입니다.",
      "정답은 '평안이요 재앙이 아니니라 너희에게 미래와 희망을 주는 것이니라' — 두 단서의 문장을 그대로 이은 것입니다.",
    ],
    clearedMessage: '황금빛 새벽이 문을 열고 — "보라 내가 만물을 새롭게 하노라" 하신 약속으로 새해가 시작됩니다.',
    clearedVerse: '보좌에 앉으신 이가 이르시되 보라 내가 만물을 새롭게 하노라 하시고 또 이르시되 이 말은 신실하고 참되니 기록하라 하시고 (요한계시록 21:5)',
  },
]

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
        detail: '호숫가에서 그물을 던지고 있던 두 형제에게 예수님이 찾아오셨어요. "나를 따라오라" 하신 부르심 앞에서 그들은 곧 그물을 버려두고 주님을 따랐습니다.',
        verse: '마태복음 4:19-20',
      },
      {
        id: 'boat',
        icon: '⛵',
        label: '갈릴리 바다의 작은 배',
        detail: '배에서 그물을 던지던 어부들 가운데 한 사람은 베드로라 하는 시몬이었습니다. 그가 그물을 던지던 그 순간, 배 곁에는 그의 형제도 함께 있었어요.',
        verse: '마태복음 4:18',
      },
      {
        id: 'oars',
        icon: '🛶',
        label: '노 두 개',
        detail: '노와 그물, 배 — 이 모든 물건은 그들이 "어부"였음을 보여 줍니다. 부르심은 그들의 일상 한가운데 찾아왔어요.',
        verse: '마태복음 4:20',
      },
      {
        id: 'lantern',
        icon: '🏮',
        label: '새벽 등불',
        detail: '등불이 켜진 이른 아침, 어부들은 배를 그대로 두고 예수님을 따라 나섰습니다.',
        verse: '마태복음 4:20',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: '예수님은 "베드로라 하는 시몬"과 함께 그물을 던지던 그의 형제도 제자로 부르셨습니다. 그의 이름은 무엇일까요?',
      placeholder: '이름',
      answers: ['안드레'],
    },
    hints: [
      '그물·배·노·등불을 차례로 눌러 단서를 모으세요.',
      '마태복음 4장 18절 — 베드로라 하는 시몬의 "형제" 이름을 찾아보세요.',
      "정답은 '안드레' — 베드로의 형제로, 두 사람 모두 그물을 버려두고 예수님을 따랐습니다.",
    ],
    clearedMessage: '"나를 따라오라" 하신 부르심이 갈릴리 해변의 두 형제를 제자로 불렀습니다.',
    clearedVerse: '예수께서 이르시되 나를 따라오라 내가 너희로 사람을 낚는 어부가 되게 하리라 (마태복음 4:19)',
  },
  {
    id: 'jesus-2',
    index: 1,
    title: '가나 혼인잔치',
    scripture: '요한복음 2:1-11',
    scene: '/escape/jesus-2.jpg',
    sceneAlt: '초저녁 혼인 잔치 마당에 놓인 여러 돌항아리와 빈 포도주잔, 등불이 걸린 마당',
    intro: '갈릴리 가나의 혼인 잔치. 빈 잔과 돌항아리 사이에 표적의 단서가 숨어 있어요.',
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
        label: '줄지어 선 돌항아리',
        detail: '유대인의 정결 예식에 쓰는 돌항아리들이 마당에 줄지어 놓여 있습니다. 요한복음은 이 항아리의 수와 담기는 분량까지 또박또박 기록해 두었어요.',
        verse: '요한복음 2:6',
      },
      {
        id: 'cup',
        icon: '🍷',
        label: '빈 포도주잔',
        detail: '포도주가 떨어져 잔만 비어 있습니다. 예수님의 어머니가 이 상황을 먼저 알아채고 아드님께 말씀드렸지요.',
        verse: '요한복음 2:3',
      },
      {
        id: 'feast',
        icon: '📜',
        label: '혼인 잔치 초대',
        detail: '갈릴리 가나에서 혼인 잔치가 열렸고, 예수님의 어머니가 거기 계셨습니다. 요한복음은 이 잔치가 열린 날이 며칠째였는지까지 적어 두었어요.',
        verse: '요한복음 2:1',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '물을 포도주로 바꾸신 가나의 표적 — 잔치가 열린 날(며칠째), 정결 예식의 돌항아리 수, 이 표적이 몇 번째 표적인지 차례로 맞추세요.',
      digits: 3,
      code: '361',
      wheelLabels: ['잔치 며칠째', '돌항아리', '몇 번째 표적'],
    },
    hints: [
      '마당 왼쪽의 돌항아리와 오른쪽 탁자, 두루마리 초대장을 차례로 눌러 보세요.',
      '요한복음 2장 1절(잔치가 열린 날), 6절(돌항아리), 11절(몇 번째 표적)을 찾아보세요.',
      '잔치 사흘째, 돌항아리 여섯, 첫 번째 표적 → 361.',
    ],
    clearedMessage: '물을 포도주로 바꾸신 가나의 표적 — 영광이 나타나고 제자들이 예수님을 믿게 되었습니다.',
    clearedVerse: '예수께서 이 첫 표적을 갈릴리 가나에서 행하여 그의 영광을 나타내시매 제자들이 그를 믿으니라 (요한복음 2:11)',
  },
  {
    id: 'jesus-3',
    index: 2,
    title: '들판의 식탁',
    scripture: '마가복음 6:38-44',
    scene: '/escape/jesus-3.jpg',
    sceneAlt: '초록 들판의 보자기 위에 놓인 보리떡과 생선, 오른쪽에 쌓인 바구니 더미',
    intro: '큰 무리가 배불리 먹고도 남은 들판의 식탁. 보자기 위의 음식과 바구니 더미에서 잠금장치의 답을 찾으세요.',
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
        label: '보리떡',
        detail: '예수님이 제자들에게 "너희에게 떡 몇 개나 있는지 가서 보라" 하고 물으셨어요. 들판의 사람들이 다 함께 나누어 먹은 떡은 보리떡이었습니다.',
        verse: '마가복음 6:38',
      },
      {
        id: 'fish',
        icon: '🐟',
        label: '물고기',
        detail: '떡과 함께 놓인 물고기 — 한 아이가 가져온 작은 도시락이었지만, 예수님이 축하하시고 나누어 주시자 들판의 큰 무리가 배불리 먹었습니다.',
        verse: '마가복음 6:41',
      },
      {
        id: 'baskets',
        icon: '🧺',
        label: '바구니 더미',
        detail: '모두 먹고 난 뒤 제자들이 남은 떡 조각과 물고기 조각을 거두니, 바구니가 가득 찼습니다. 마가복음은 그 바구니의 수도 적어 두었어요.',
        verse: '마가복음 6:43',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '들판의 식탁 — 떡의 수, 물고기의 수, 그리고 남은 바구니의 수를 차례로 맞추세요. (뒤의 두 칸은 바구니 수의 십의 자리와 일의 자리입니다)',
      digits: 4,
      code: '5212',
      wheelLabels: ['떡 개수', '물고기', '바구니 십', '바구니 일'],
    },
    hints: [
      '보자기 위의 떡과 물고기, 오른쪽 바구니 더미를 모두 눌러 단서를 모으세요.',
      '마가복음 6장 38절(떡·물고기)과 43절(남은 바구니)의 수를 확인하세요.',
      '떡 5, 물고기 2, 남은 바구니 12 → 5212.',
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
    sceneAlt: '달빛 아래 감람나무와 등불, 바위 곁에 잠든 제자들이 있는 겟세마네 동산',
    intro: '달빛 아래 겟세마네 동산. 감람나무와 등불, 잠든 제자들이 그 밤의 장면을 가리키고 있어요.',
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
        label: '감람나무 그늘',
        detail: '예수님이 제자들과 함께 겟세마네라 하는 곳에 이르사 얼굴을 땅에 대시고 엎드려 기도하셨어요. "아버지여 만일 할 만하시거든 이 잔을 내게서 지나가게 하옵소서. 그러나 나의 원대로 마시옵고 아버지의 원대로 하옵소서."',
        verse: '마태복음 26:36 · 26:39',
      },
      {
        id: 'lantern',
        icon: '🏮',
        label: '돌 위의 등불',
        detail: '기도를 마치고 제자들에게 오시니 그들이 자고 있었습니다. 예수님은 베드로에게 "너희가 나와 함께 한 시간도 이렇게 깨어 있을 수 없더냐" 하고 말씀하셨어요.',
        verse: '마태복음 26:40',
      },
      {
        id: 'disciples',
        icon: '😴',
        label: '잠든 제자들',
        detail: '예수님은 같은 말씀으로 다시 기도하시고 제자들에게 오사 "때가 가까웠으니 인자가 죄인의 손에 팔리느니라. 일어나라 함께 가자" 하셨습니다.',
        verse: '마태복음 26:44-46',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '겟세마네의 밤 — 마태복음에 기록된 순서대로 네 장면을 눌러 배열하세요.',
      items: [
        { id: 'enter', label: '제자들을 데리고 겟세마네에 이르러 기도하심' },
        { id: 'pray1', label: '"할 만하시거든 이 잔을 내게서 지나가게 하옵소서" 기도하심' },
        { id: 'sleep', label: '잠든 제자들에게 "한 시간도 깨어 있을 수 없더냐" 하심' },
        { id: 'rise', label: '"때가 가까웠으니 일어나라 함께 가자" 하심' },
      ],
      order: ['enter', 'pray1', 'sleep', 'rise'],
      displayOrder: ['sleep', 'enter', 'rise', 'pray1'],
    },
    hints: [
      '감람나무·등불·잠든 제자를 눌러 밤의 장면을 확인하세요.',
      '마태복음 26장 36~37절 → 39절 → 40절 → 45~46절 순서입니다.',
      '겟세마네 도착 → "이 잔을 지나가게" 기도 → 잠든 제자와 "한 시간도" → "일어나라 함께 가자".',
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
    sceneAlt: '새벽 햇살이 비치는 동산, 굴려진 큰 돌과 열린 무덤 입구, 돌 위에 놓인 흰 천과 수건',
    intro: '동이 트는 동산의 무덤. 굴려진 돌과 남겨진 흰 천이 마지막 문의 열쇠입니다.',
    hotspots: [
      { id: 'entrance', x: 61, y: 40, w: 12, h: 27, label: '열린 무덤 입구', clueId: 'entrance' },
      { id: 'stone', x: 73, y: 40, w: 20, h: 28, label: '굴려진 큰 돌', clueId: 'stone' },
      { id: 'linen', x: 71, y: 68, w: 11, h: 15, label: '놓여 있던 천', clueId: 'linen' },
      { id: 'napkin', x: 82, y: 68, w: 12, h: 13, label: '머리 수건', clueId: 'napkin' },
      { id: 'sunrise', x: 26, y: 26, w: 16, h: 13, label: '새벽 해', flavor: '동틀 녘 햇살이 동산을 비춥니다 — 안식 후 첫날 이른 아침이었습니다.' },
    ],
    clues: [
      {
        id: 'entrance',
        icon: '🕳️',
        label: '텅 빈 무덤 입구',
        detail: '안식 후 첫날 이른 아침, 막달라 마리아가 무덤에 이르러 돌이 굴려진 것을 보고 시몬 베드로와 예수께서 사랑하시던 다른 제자에게 달려가 알렸습니다.',
        verse: '요한복음 20:1-2',
      },
      {
        id: 'stone',
        icon: '🪨',
        label: '굴려진 큰 돌',
        detail: '무덤 문을 막았던 큰 돌이 굴려져 있었습니다. 아직 어두울 때였지만 무덤 안은 텅 비어 있었어요.',
        verse: '요한복음 20:1',
      },
      {
        id: 'linen',
        icon: '🤍',
        label: '놓여 있던 천',
        detail: '먼저 도착한 다른 제자는 무덤 안으로 들어가지 않고 몸을 굽혀 놓여 있던 천을 보았습니다. 뒤이어 베드로가 무덤에 들어가 그 천이 놓인 것과 머리 수건이 따로 개켜진 것을 보았습니다.',
        verse: '요한복음 20:5-7',
      },
      {
        id: 'napkin',
        icon: '🧻',
        label: '따로 개켜진 수건',
        detail: '머리 수건은 몸을 쌌던 천과 함께 놓이지 않고 따로 한 곳에 개켜 있었습니다. 그제서야 그들은 성경을 믿었습니다.',
        verse: '요한복음 20:7-9',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: '베드로가 무덤에 들어가 보니 몸을 쌌던 천이 놓여 있고, 머리 수건은 따로 개켜 있었습니다. 베드로가 그 안에서 본, 놓여 있던 그 천을 무엇이라 할까요?',
      placeholder: '천의 이름',
      answers: ['세마포', '세마포천'],
    },
    hints: [
      '열린 무덤 입구, 굴려진 돌, 놓여 있던 천과 머리 수건을 모두 살펴보세요.',
      '요한복음 20장 5~7절 — 베드로가 무덤 안에서 본 천의 이름을 찾아보세요.',
      "정답은 '세마포' — 머리 수건은 따로 개켜져 있었습니다.",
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
    sceneAlt: '광야에 세운 장막 성소와 금등대, 진설병 상, 분향단, 두 돌판',
    intro: '시내산 아래 세워진 장막. 두 돌판과 성소의 기구들이 언약의 길을 가리킵니다.',
    hotspots: [
      { id: 'tablets', x: 11, y: 70, w: 23, h: 22, label: '두 돌판', clueId: 'tablets' },
      { id: 'lampstand', x: 8, y: 37, w: 19, h: 31, label: '금등대', clueId: 'lampstand' },
      { id: 'incense', x: 39, y: 63, w: 22, h: 18, label: '분향단', clueId: 'incense' },
      { id: 'bread', x: 70, y: 55, w: 24, h: 27, label: '진설병 상', clueId: 'bread' },
      { id: 'tent', x: 30, y: 26, w: 40, h: 26, label: '성소의 휘장', flavor: '뜰 문을 들어서면 번제단과 물두멍이 먼저 반기고, 휘장 안 성소와 지성소로 이어집니다 — 구름이 성막 위에 머물렀습니다 (출애굽기 40:34).' },
    ],
    clues: [
      {
        id: 'tablets',
        icon: '🪨',
        label: '십계명의 두 돌판',
        detail: '하나님이 직접 새기신 언약의 말씀 — 시내산에서 이스라엘 백성에게 주셨습니다. 이 두 돌판은 나중에 언약궤 안에 넣어 두었습니다.',
        verse: '출애굽기 20:1-17',
      },
      {
        id: 'lampstand',
        icon: '🕎',
        label: '순금 등대',
        detail: '성소 안 왼쪽에 둔 순금 등대. 일곱 등잔에서 밤마다 불을 밝혀 성소를 비추게 하셨습니다.',
        verse: '출애굽기 25:31-37',
      },
      {
        id: 'incense',
        icon: '🏺',
        label: '분향단',
        detail: '성소와 지성소 사이의 휘장 앞에 둔 분향단. 아침저녁으로 향을 사르며 하나님께 드렸습니다.',
        verse: '출애굽기 30:1-8',
      },
      {
        id: 'bread',
        icon: '🍞',
        label: '진설병 상',
        detail: '성소 안 오른쪽 떡상 위에 떡을 두고 매 안식일마다 새 떡으로 바쳤습니다.',
        verse: '출애굽기 25:30',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '성막 동쪽 문을 들어가서 지성소까지 — 만나는 순서대로 네 기구를 눌러 배열하세요.',
      items: [
        { id: 'altar', label: '번제단' },
        { id: 'laver', label: '물두멍' },
        { id: 'holy', label: '떡상과 금등대' },
        { id: 'ark', label: '속죄소(언약궤)' },
      ],
      order: ['altar', 'laver', 'holy', 'ark'],
      displayOrder: ['holy', 'ark', 'altar', 'laver'],
    },
    hints: [
      '돌판·등대·분향단·진설병 상을 모두 눌러 성막 기구들을 확인하세요.',
      '출애굽기 27장(번제단) → 30:18(물두멍) → 25:23~40(떡상·금등대) → 25:10~22(언약궤·속죄소)의 배치를 떠올려 보세요.',
      '동쪽 문에서 안으로: 번제단 → 물두멍 → 떡상과 금등대 → 속죄소(언약궤).',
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
    intro: '재앙이 지나간 애굽의 밤. 문설주와 거리, 강가의 단서를 모아 재앙의 순서를 밝히세요.',
    hotspots: [
      { id: 'doorpost', x: 11, y: 32, w: 24, h: 13, label: '피를 바른 문설주', clueId: 'doorpost' },
      { id: 'lamp', x: 38, y: 37, w: 10, h: 17, label: '집의 등불', flavor: '문 안에서는 가족이 허리에 띠를 띠고 서둘러 유월절 음식을 먹고 있습니다.' },
      { id: 'locusts', x: 52, y: 12, w: 27, h: 22, label: '메뚜기 떼', clueId: 'locusts' },
      { id: 'darkness', x: 72, y: 40, w: 23, h: 22, label: '어둠이 덮인 거리', clueId: 'darkness' },
      { id: 'frogs', x: 59, y: 74, w: 38, h: 22, label: '개구리 떼', clueId: 'frogs' },
    ],
    clues: [
      {
        id: 'doorpost',
        icon: '🚪',
        label: '어린 양의 피',
        detail: '마지막 재앙이 임하기 전 밤, 가족이 어린 양을 잡아 그 피를 문설주와 인방에 바르고 급히 먹었습니다. 이것이 유월절입니다.',
        verse: '출애굽기 12:7-11',
      },
      {
        id: 'frogs',
        icon: '🐸',
        label: '개구리 재앙',
        detail: '나일 강에 개구리가 가득 올라와 바로의 궁과 모든 집을 덮었습니다. 개구리가 죽은 뒤에도 바로는 마음을 완악하게 하여, 들의 가축이 돌림병으로 쓰러지는 것을 보게 됩니다.',
        verse: '출애굽기 8:2-15 · 9:3',
      },
      {
        id: 'locusts',
        icon: '🦗',
        label: '메뚜기 떼',
        detail: '우박으로 밭의 채소가 쓰러진 뒤, 동풍이 불어온 메뚜기 떼가 남은 것을 먹어 버렸습니다. 그리고 캄캄한 어둠이 애굽을 덮었습니다.',
        verse: '출애굽기 10:12-15',
      },
      {
        id: 'darkness',
        icon: '🌑',
        label: '흑암의 재앙',
        detail: '사흘 동안 캄캄한 어둠이 애굽 온 땅을 덮었습니다. 애굽 사람들은 아무도 자기 처소에서 일어나지 못했지만, 이스라엘 백성이 사는 곳에는 빛이 있었습니다.',
        verse: '출애굽기 10:21-23',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '출애굽기의 재앙 — 일어난 순서대로 네 재앙을 눌러 배열하세요.',
      items: [
        { id: 'frogs', label: '개구리의 재앙' },
        { id: 'disease', label: '가축의 돌림병' },
        { id: 'hail', label: '우박의 재앙' },
        { id: 'darkness', label: '흑암의 재앙' },
      ],
      order: ['frogs', 'disease', 'hail', 'darkness'],
      displayOrder: ['hail', 'frogs', 'darkness', 'disease'],
    },
    hints: [
      '문설주·개구리·메뚜기·어둠 핫스팟을 눌러 재앙의 단서를 모으세요.',
      '출애굽기 8:2(개구리) → 9:3(가축의 돌림병) → 9:22(우박) → 10:22(어둠)을 찾아보세요.',
      '개구리 → 가축의 돌림병 → 우박 → 흑암.',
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
    intro: '굳게 닫힌 여리고 성. 날마다 성을 돈 행군 기록에서 잠금장치의 세 숫자를 계산하세요.',
    hotspots: [
      { id: 'walls', x: 13, y: 27, w: 48, h: 34, label: '여리고 성벽과 성문', clueId: 'walls' },
      { id: 'shofars', x: 11, y: 65, w: 36, h: 29, label: '나팔 부는 제사장들', clueId: 'shofars' },
      { id: 'ark', x: 60, y: 61, w: 23, h: 20, label: '언약궤', clueId: 'ark' },
      { id: 'crowd', x: 84, y: 65, w: 12, h: 18, label: '행군하는 백성', flavor: '마지막 날, 백성은 소리를 지르지 않고 제사장의 나팔 소리에 맞춰 성을 돌았습니다.' },
    ],
    clues: [
      {
        id: 'walls',
        icon: '🏰',
        label: '굳게 닫힌 성문',
        detail: '여리고는 이스라엘 자손 때문에 굳게 닫혀 있었습니다. 하나님은 여호수아에게 성을 돌라고 명하셨고, 백성은 명령대로 날마다 성을 돌았습니다. 마지막 날의 행군은 그 전과 달랐지요.',
        verse: '여호수아 6:1-3 · 6:14-15',
      },
      {
        id: 'shofars',
        icon: '📯',
        label: '나팔 부는 제사장들',
        detail: '양각 나팔을 든 제사장들이 여호와의 궤 앞에서 행진하며 나팔을 불었습니다. 여호수아서는 그 제사장들의 수와 나팔 수를 함께 적어 두었습니다.',
        verse: '여호수아 6:4 · 6:8',
      },
      {
        id: 'ark',
        icon: '📦',
        label: '언약궤',
        detail: '이스라엘 군사들이 여호와의 궤를 앞세우고 성을 돌았습니다. 날마다 성을 돌고 난 뒤에는 궤로 돌아왔고, 마지막 날에는 그 길을 여러 번 돌았습니다.',
        verse: '여호수아 6:6-15',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '여리고 성 잠금장치 — 이스라엘이 성을 돈 총 바퀴 수(모든 날을 합쳐)와, 양각 나팔을 든 제사장의 수를 맞추세요.',
      digits: 3,
      code: '137',
      wheelLabels: ['총 바퀴 십', '총 바퀴 일', '나팔 제사장'],
    },
    hints: [
      '성벽, 나팔 부는 제사장들, 언약궤를 눌러 단서를 모두 모으세요.',
      '여호수아 6장 3~4절과 14~15절 — 엿새 동안은 하루 한 바퀴, 마지막 날은 여러 바퀴, 나팔을 든 제사장의 수도 확인하세요.',
      '앞 엿새 동안 6바퀴 + 마지막 날 7바퀴 = 총 13바퀴, 나팔 제사장 7명 → 137.',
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
    intro: '광야의 동굴. 물맷돌 주머니와 수금, 두루마리가 다윗의 이야기를 들려줍니다.',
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
        label: '양 우리 곁의 동굴',
        detail: '사울이 블레셋 사람들을 쫓다 돌아오는 길에 길 가의 양 우리 곁 동굴로 들어갔습니다. 그 안에 숨어 있던 다윗은 사울의 겉옷 자락을 가만히 베었지만, 그를 해하지 않았습니다. 이 사건이 일어난 광야의 지명은 어디일까요?',
        verse: '사무엘상 24:1-7',
      },
      {
        id: 'sling',
        icon: '🪨',
        label: '물맷돌 주머니',
        detail: '다윗이 시냇가에서 오리발이 고운 돌 다섯 개를 주워 주머니에 넣고 물맷돌을 손에 들었습니다. 골리앗 앞에서 다윗이 믿은 것은 "이 전쟁은 여호와께 속하였다"는 것이었습니다.',
        verse: '사무엘상 17:40 · 17:47',
      },
      {
        id: 'scroll',
        icon: '📜',
        label: '펼친 두루마리',
        detail: '다윗은 사울을 향해 말했습니다. "여호와께서 나와 당신 사이에 판단하시고 나를 대신하여 당신에게 갚아 주시리이다." 그는 왕관을 탐하지 않고 원수를 하나님께 맡겼습니다.',
        verse: '사무엘상 24:12-13',
      },
      {
        id: 'harp',
        icon: '🎵',
        label: '수금',
        detail: '악기를 잘 다루던 베들레헴의 목동 — 왕이 된 뒤에도 사울을 죽일 기회가 왔을 때 손을 대지 않고 그의 옷자락만 베었습니다.',
        verse: '사무엘상 16:18 · 24:5-6',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: '사울이 양 우리 곁 동굴에 들어갔던, 사무엘상 24장에 기록된 사막 광야의 지명은 어디일까요?',
      placeholder: '지명',
      answers: ['엔게디', '엔게디광야'],
    },
    hints: [
      '동굴 입구, 물맷돌 주머니, 두루마리, 수금을 모두 눌러 보세요.',
      '사무엘상 24장 1~7절 — 사울이 양 우리 곁 동굴로 들어간 광야의 지명을 찾아보세요.',
      "정답은 '엔게디' — 사울이 양 우리 곁 동굴에 들어갔던 엔게디 광야입니다.",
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
    sceneAlt: '달빛 드는 바벨론 다락방, 창가에서 기도하는 다니엘과 마을 아래 사자굴',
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
        label: '열린 다락방 창',
        detail: '다니엘은 자기의 집에 들어가 다락방의 창을 열었습니다. 창문이 향한 곳은 왕의 금령을 내린 바벨론이 아니라, 조상들의 성전이 있던 고국이었습니다.',
        verse: '다니엘 6:10',
      },
      {
        id: 'man',
        icon: '🙏',
        label: '기도하는 다니엘',
        detail: '금령이 반포된 뒤에도 다니엘은 전에 하던 대로 하나님께 기도하며 감사하였습니다. 왕의 법에 인이 찍힌 날부터 며칠 동안 이 기도가 이어졌는지, 하루에 몇 번이었는지 다니엘서가 적어 두었습니다.',
        verse: '다니엘 6:10',
      },
      {
        id: 'table',
        icon: '🏮',
        label: '해 질 무렵에도 켜진 등불',
        detail: '해가 질 무렵에도 창가의 등불을 켜고 두루마리를 펼친 채 기도했습니다. 다니엘의 기도는 금령으로 막을 수 없었습니다.',
        verse: '다니엘 6:10',
      },
      {
        id: 'lions',
        icon: '🦁',
        label: '사자굴',
        detail: '다니엘이 사자굴에 던져졌으나 하나님께서 천사를 보내 사자의 입을 막으셨습니다. 사자가 다니엘을 조금도 해하지 못하였습니다.',
        verse: '다니엘 6:16-22',
      },
    ],
    puzzle: {
      kind: 'choice',
      prompt: '다리오 왕의 금령과 다니엘의 기도 — 금령 기간, 하루 기도 횟수, 기도 방향이 모두 맞는 조합을 고르세요.',
      options: [
        { id: 'b', label: '40일 · 하루 3번 · 예루살렘' },
        { id: 'a', label: '30일 · 하루 3번 · 예루살렘' },
        { id: 'c', label: '30일 · 하루 2번 · 성전' },
        { id: 'd', label: '7일 · 하루 3번 · 예루살렘' },
      ],
      answerId: 'a',
    },
    hints: [
      '열린 창문, 기도하는 다니엘, 등불과 두루마리, 사자굴을 눌러 단서를 모으세요.',
      '다니엘 6장 8절(금령 기간), 10절(기도 횟수와 방향), 16~22절(사자굴)을 확인하세요.',
      "정답은 '30일 · 하루 3번 · 예루살렘' — 다니엘은 예루살렘을 향한 창 앞에서 하루 세 번 기도했습니다.",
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
    intro: '오순절, 한 곳에 모인 무리. 바람과 불의 혀, 모인 사람 수와 베드로의 말이 잠금장치의 단서!',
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
        detail: '오순절에 제자들이 한 곳에 모여 있을 때, 홀연히 하늘로부터 급하고 강한 바람 같은 소리가 있어 온 집에 가득하였습니다.',
        verse: '사도행전 2:1-2',
      },
      {
        id: 'flames',
        icon: '🔥',
        label: '불의 혀',
        detail: '불의 혀같이 갈라지는 것이 각 사람 위에 임하여 성령의 충만함을 받았습니다. 그들은 성령이 주시는 대로 다른 방언으로 말하기 시작했습니다.',
        verse: '사도행전 2:3-4',
      },
      {
        id: 'crowd',
        icon: '👥',
        label: '한 곳에 모인 무리',
        detail: '오순절 전, 예루살렘의 다락방에 모여 기도하던 무리가 있었습니다. 베드로가 사도 중에 일어나 말할 때, 그 모인 형제의 수가 사도행전에 기록되어 있습니다.',
        verse: '사도행전 1:15',
      },
    ],
    puzzle: {
      kind: 'dial',
      prompt: '마가의 다락방 — 한 곳에 모여 기도하던 무리의 수와, 오순절에 베드로가 "지금은 제 몇 시"라며 가리킨 이른 아침 시각을 차례로 맞추세요.',
      digits: 4,
      code: '1203',
      wheelLabels: ['무리 백', '무리 십', '무리 일', '제 몇 시'],
    },
    hints: [
      '바람에 날리는 창, 불의 혀, 모여 기도하는 무리 핫스팟을 눌러 보세요.',
      '사도행전 1장 15절(모인 무리의 수)과 2장 14~15절(베드로가 말한 시각)을 찾아보세요.',
      '모인 무리 120명, 베드로가 말한 제삼시 → 1203.',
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
        detail: '바울과 실라는 빌립보에서 옷을 벗겨 매를 맞고 옥에 갇혔습니다. 그러나 한밤중에 기도하고 하나님을 찬송하며, 앉아 있는 죄수들의 말을 들었습니다.',
        verse: '사도행전 16:22-25',
      },
      {
        id: 'gate',
        icon: '🚪',
        label: '열린 감옥 문',
        detail: '갑자기 큰 지진이 나서 옥터가 움직이고 문이 모두 열리며 각 사람의 결박이 풀렸습니다. 그러나 바울과 실라는 도망가지 않았습니다.',
        verse: '사도행전 16:26-28',
      },
      {
        id: 'window',
        icon: '🌙',
        label: '한밤중의 달빛',
        detail: '한밤중, 옥 안에서 바울과 실라의 기도와 찬송이 울려 퍼졌습니다. 빌립보에서 복음을 처음 받아들인 사람은 감옥 간수가 아니라, 강가 기도처에서 바울의 말에 마음을 연 한 여인이었습니다.',
        verse: '사도행전 16:13-15 · 16:25',
      },
      {
        id: 'note',
        icon: '🗒️',
        label: '간수의 질문',
        detail: '간수가 떨며 물었습니다. "내가 어떻게 하여야 구원을 받으리이까?" 이어서 그와 그의 온 집이 세례를 받았습니다. 그런데 빌립보에서 가장 먼저 세례를 받은 사람은 이 간수가 아니라, 두아디라 시에서 자색 옷감을 팔던 여인이었습니다. 여호와를 경외하던 그녀는 바울의 말을 듣고 온 집과 함께 세례를 받아 자기 집을 사역팀에게 내어 주었습니다.',
        verse: '사도행전 16:14-15 · 16:29-34',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: '빌립보에서 복음을 처음 받아들여 자기 집을 사역팀에게 열어 준, 두아디라 출신 자색 옷감 장사의 이름은 무엇일까요?',
      placeholder: '이름',
      answers: ['루디아'],
    },
    hints: [
      '쇠사슬, 열린 문, 달빛 드는 창, 탁자의 쪽지를 모두 눌러 보세요.',
      '사도행전 16장 13~15절 — 빌립보 강가 기도처에서 바울의 말을 듣고 세례를 받은 자색 옷감 장사의 이름을 찾아보세요.',
      "정답은 '루디아' — 두아디라 출신 자색 옷감 장사로, 빌립보의 첫 성도입니다.",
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
    intro: '책상 위에 펼쳐진 지중해 지도. 표식과 배, 나침반을 살펴 바울의 발자취를 순서대로 이어 보세요.',
    hotspots: [
      { id: 'antioch', x: 70, y: 42, w: 11, h: 17, label: '불꽃 표식', clueId: 'antioch' },
      { id: 'cyprus', x: 41, y: 57, w: 22, h: 12, label: '바다 위의 섬', clueId: 'cyprus' },
      { id: 'pisidian', x: 31, y: 50, w: 10, h: 16, label: '깃발 표식', clueId: 'pisidian' },
      { id: 'ephesus', x: 12, y: 58, w: 10, h: 16, label: '기둥 표식', clueId: 'ephesus' },
      { id: 'ship', x: 5, y: 21, w: 21, h: 22, label: '배 모형', flavor: '배를 타고 항해하며 복음을 전하던 전도 여행 — 1차 여행의 배는 구브로로, 2차 여행의 배는 빌립보로 향했습니다 (사도행전 13:4 · 16:11).' },
      { id: 'compass', x: 74, y: 67, w: 17, h: 21, label: '나침반', flavor: '2차 여행에서 빌립보를 거쳐 아덴과 고린도를 지나, 3차 여행에는 에베소에 오래 머물렀습니다.' },
    ],
    clues: [
      {
        id: 'antioch',
        icon: '🔥',
        label: '불꽃 표식 — 안디옥',
        detail: '1차 여행은 시리아 안디옥 교회에서 시작되었습니다. 하지만 배를 타고 처음 닿은 곳은 본토가 아니라 섬이었습니다. 출발지 안디옥은 세지 말고, 첫 항해지부터 세어 보세요.',
        verse: '사도행전 13:1-4',
      },
      {
        id: 'cyprus',
        icon: '🏝️',
        label: '구브로 섬',
        detail: '바울과 바나바는 배를 타고 구브로 섬 살라미에 이르러 유대인의 회당에서 하나님의 말씀을 전했습니다.',
        verse: '사도행전 13:4-5',
      },
      {
        id: 'pisidian',
        icon: '🚩',
        label: '비시디아 안디옥',
        detail: '구브로에서 배를 타고 본토로 건너가 육로로 올라간 곳 — 회당에서 담대히 전파하며 이방인에게까지 복음이 이르렀습니다.',
        verse: '사도행전 13:13-16',
      },
      {
        id: 'ephesus',
        icon: '🏛️',
        label: '기둥 표식 — 에베소',
        detail: '2차 여행 끝자락에 잠시 들렀다가, 3차 여행 때 오래 머물며 하나님의 말씀을 가르친 곳입니다. 그 전에 바울은 고린도에서 오래 머물렀지요.',
        verse: '사도행전 18:19 · 19:1-10',
      },
    ],
    puzzle: {
      kind: 'sequence',
      prompt: '바울의 전도여행 — 사도행전에 기록된 첫 방문 순서대로 다섯 곳을 눌러 배열하세요.',
      items: [
        { id: 'cyprus', label: '구브로' },
        { id: 'pisidian', label: '비시디아 안디옥' },
        { id: 'philippi', label: '빌립보' },
        { id: 'corinth', label: '고린도' },
        { id: 'ephesus', label: '에베소' },
      ],
      order: ['cyprus', 'pisidian', 'philippi', 'corinth', 'ephesus'],
      displayOrder: ['philippi', 'ephesus', 'cyprus', 'corinth', 'pisidian'],
    },
    hints: [
      '지도 위 불꽃·섬·깃발·기둥 표식과 배·나침반을 눌러 보세요.',
      '사도행전 13:4(구브로) → 13:14(비시디아 안디옥) → 16:11~12(빌립보) → 18:1(고린도) → 18:19·19:1(에베소) 순서입니다.',
      '구브로 → 비시디아 안디옥 → 빌립보 → 고린도 → 에베소.',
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
    intro: '철학자들이 모인 아덴 아레오바고. "알지 못하는 신" 제단이 가리키는 분과, 바울의 말을 믿은 관리의 이름을 찾아보세요.',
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
        detail: '아덴을 거닐던 바울은 에피쿠로스와 스토아 철학자들과 논쟁하게 되었습니다. 그들은 바울을 아레오바고로 데려가 새 교훈을 듣고자 했습니다.',
        verse: '사도행전 17:18-19',
      },
      {
        id: 'altar',
        icon: '🔥',
        label: '"알지 못하는 신에게" 제단',
        detail: '바울은 지나가다가 "알지 못하는 신에게"라고 새긴 제단을 보고, 아덴 사람들이 알지 못하고 섬기는 그분을 알려 주기 시작했습니다.',
        verse: '사도행전 17:23',
      },
      {
        id: 'stars',
        icon: '✨',
        label: '별자리와 하늘',
        detail: '"우주와 그 가운데 있는 만물을 지으신 하나님은 하늘과 땅의 주이시니" — 바울은 창조주를 선포했고, 사람들은 부활에 대해 듣다가 조롱하거나 유보했습니다.',
        verse: '사도행전 17:24-32',
      },
      {
        id: 'scroll',
        icon: '📜',
        label: '아레오바고의 선포',
        detail: '바울의 아덴 설교를 듣고 믿은 사람이 있었습니다. 사도행전 17장 34절은 그를 아레오바고 관리라고 소개하며, 여자 한 사람과 또 다른 사람들도 함께 믿었다고 전합니다. 아레오바고 관리의 이름은 무엇일까요? (다섯 글자)',
        verse: '사도행전 17:34',
      },
    ],
    puzzle: {
      kind: 'keyword',
      prompt: '바울의 아덴 설교를 듣고 믿은 "아레오바고 관리"의 이름은 무엇일까요? (다섯 글자)',
      placeholder: '이름',
      answers: ['디오누시오'],
    },
    hints: [
      '철학자들, 제단, 별자리, 바위 위 두루마리를 모두 눌러 보세요.',
      '사도행전 17장 34절 — 바울의 설교를 듣고 믿은 아레오바고 관리의 이름을 찾아보세요.',
      "정답은 '디오누시오' — 아레오바고 관리로, 아덴에서 바울을 믿은 사람입니다.",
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
    intro: '난파 끝에 닿은 멜리데 섬. 배를 덮친 광풍의 이름에서 마지막 잠금장치의 열쇠를 찾으세요.',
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
        detail: '알렉산드리아 배를 타고 로마로 향하던 바울 일행은 그레데 섬의 항구를 떠난 지 얼마 안 되어, 섬에서 부는 사나운 광풍을 만났습니다. 배는 파선했지만 바울의 말대로 모든 사람이 안전하게 뭍에 닿았습니다. 사도행전 27장 14절은 이 광풍의 이름을 적어 두었지요.',
        verse: '사도행전 27:14 · 27:44',
      },
      {
        id: 'anchor',
        icon: '⚓',
        label: '배의 닻',
        detail: '배의 고물에서 닻을 내리고 날이 새기를 기다렸습니다. 그들은 바람에 밀려 여러 날 밤낮으로 해와 별도 보지 못한 채 표류했습니다.',
        verse: '사도행전 27:20 · 27:29',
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
        detail: '바울이 전나무 가지를 담아 불에 넣을 때 독사가 나와 손에 붙었으나 아무 해가 없었습니다. 섬 사람들은 그를 신이라 하며 기이히 여겼습니다.',
        verse: '사도행전 28:3-6',
      },
      {
        id: 'hut',
        icon: '🏠',
        label: '보블리오의 집',
        detail: '섬의 우두머리 보블리오의 집에 머물며 병든 사람들을 고쳐 주었습니다. 섬 이름은 멜리데였습니다.',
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
      kind: 'keyword',
      prompt: '사도행전 27장 14절 — 바울 일행의 배를 덮친, 섬에서 불어온 사나운 광풍의 이름은 무엇일까요?',
      placeholder: '광풍 이름',
      answers: ['유라굴로'],
    },
    hints: [
      '난파선, 닻, 모닥불, 독사, 오두막과 표석을 모두 눌러 보세요.',
      '사도행전 27장 14절 — 그레데 해협을 지나던 배를 덮친 광풍의 이름을 찾아보세요.',
      "정답은 '유라굴로' — 바울 일행의 배를 덮친 사나운 광풍입니다.",
    ],
    clearedMessage: '난파와 독사와 사자 굴을 지나 — 복음은 땅 끝 로마까지 도착했습니다.',
    clearedVerse: '바울이 거주하는 그 집에 이르도록 그를 지키게 하였더라 (사도행전 28:16)',
  },
]

export const ESCAPE_THEMES: readonly EscapeTheme[] = [
  {
    id: 'new-year',
    title: '송구영신 · 새해의 문',
    subtitle: '한 해를 감사로 마치고 새해를 새롭게 여는 밤',
    difficulty: '중',
    estimatedMinutes: '10~12분',
    cover: '/escape/newyear-1.jpg',
    closingMessage: '한 해를 감사로 마치고 새해의 문을 열었습니다. "보라 내가 만물을 새롭게 하노라" — 새 아침이 시작됩니다.',
    closingVerse: '보좌에 앉으신 이가 이르시되 보라 내가 만물을 새롭게 하노라 하시고 또 이르시되 이 말은 신실하고 참되니 기록하라 하시고 (요한계시록 21:5)',
    rooms: newYearRooms,
  },
  {
    id: 'jesus',
    title: '예수님의 공생애',
    subtitle: '갈릴리에서 빈 무덤까지',
    difficulty: '하',
    estimatedMinutes: '10~12분',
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
    estimatedMinutes: '15~18분',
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
    estimatedMinutes: '18~25분',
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
  options: { showHints?: boolean } = {},
): string {
  const showHints = options.showHints ?? true
  const timeLine = showHints
    ? `⏱ ${formatElapsed(result.elapsedMs)} · ${
        result.hintsUsed === 0 ? '노힌트 ✨' : `힌트 ${result.hintsUsed}개`
      }`
    : `⏱ ${formatElapsed(result.elapsedMs)}`
  return [
    `🔐 바이블 방탈출 — ${theme.title} (난이도 ${theme.difficulty})`,
    timeLine,
    `${theme.subtitle}`,
    `"${theme.closingVerse}"`,
    '언블라인드 · 바이블 방탈출',
  ].join('\n')
}
