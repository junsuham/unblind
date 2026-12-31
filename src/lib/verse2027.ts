/**
 * 2027 바이블 월드 말씀카드 뽑기 — 말씀 데이터와 뽑기 규칙.
 *
 * 모든 본문은 개역한글(KRV, 대한성서공회) 원문이다. 기억이나 개역개정으로 짐작하지 않고
 * 절마다 bibleweb.co.kr/ko/krv 원문과 토씨까지 대조했으며, lines.join(' ') === text 가
 * 항목마다 성립한다(tests/verse2027.test.ts).
 * 출처(절별 원문): https://bibleweb.co.kr/ko/krv/{book}/{chapter}/#v{verse}
 *   예) 이사야 43:19 https://bibleweb.co.kr/ko/krv/isaiah/43/#19
 * 시편의 표제([다윗의 시] 등)는 절 본문이 아니므로 떼고 옮겼고,
 * 예레미야애가 3:22-23은 한 문장으로 이어지는 대구라 두 절을 함께 담았다.
 */

export type VerseTheme = '평안' | '지혜' | '소망' | '동행' | '사명'
export type VerseSkin = 'dark' | 'light'

export type Verse2027 = {
  id: string
  theme: VerseTheme
  reference: string
  bookLabel: string
  lines: string[]
  text: string
}

export const VERSE_2027_PAGE_PATH = '/bible-world/2027-verse'
export const VERSE_2027_TRANSLATION = '개역한글'
export const VERSE_2027_CAPSULE = '2027 MY VERSE'
export const VERSE_2027_BRAND = 'UNBLIND · BIBLE WORLD'
export const VERSE_2027_STORAGE_KEY = 'unblind.bible-world.verse-2027.v1'
/** 카드 스킨은 수동 토글 없이 스마트폰의 시스템 모드(prefers-color-scheme)를 따른다. */
export const VERSE_2027_COLOR_SCHEME_QUERY = '(prefers-color-scheme: dark)'
export const VERSE_2027_NAME_MAX = 12
/** 9:16 저장 이미지 해상도. */
export const VERSE_2027_CARD_WIDTH = 1080
export const VERSE_2027_CARD_HEIGHT = 1920
export const VERSE_2027_BACKGROUNDS: Record<VerseSkin, string> = {
  dark: '/bible-world/verse-2027/bg-dark.webp',
  light: '/bible-world/verse-2027/bg-light.webp',
}

export type VerseThemeInfo = { theme: VerseTheme; caption: string; hint: string }
export const VERSE_2027_THEMES: readonly VerseThemeInfo[] = [
  { theme: '평안', caption: '마음이 흔들릴 때', hint: '주시는 평안' },
  { theme: '지혜', caption: '길을 고를 때', hint: '비추는 지혜' },
  { theme: '소망', caption: '새해를 앞두고', hint: '품는 소망' },
  { theme: '동행', caption: '혼자 걷지 않도록', hint: '함께하시는 주님' },
  { theme: '사명', caption: '부르심에 답하는', hint: '한 해의 사명' },
]

export const VERSES_2027: readonly Verse2027[] = [
  { id: "peace-john-14-27", theme: "평안", reference: "요한복음 14장 27절", bookLabel: "요한복음", lines: ["평안을 너희에게 끼치노니", "곧 나의 평안을 너희에게 주노라", "내가 너희에게 주는 것은", "세상이 주는 것 같지 아니하니라", "너희는 마음에 근심도 말고", "두려워하지도 말라"], text: "평안을 너희에게 끼치노니 곧 나의 평안을 너희에게 주노라 내가 너희에게 주는 것은 세상이 주는 것 같지 아니하니라 너희는 마음에 근심도 말고 두려워하지도 말라" },
  { id: "peace-philippians-4-7", theme: "평안", reference: "빌립보서 4장 7절", bookLabel: "빌립보서", lines: ["그리하면 모든 지각에 뛰어난", "하나님의 평강이", "그리스도 예수 안에서", "너희 마음과 생각을 지키시리라"], text: "그리하면 모든 지각에 뛰어난 하나님의 평강이 그리스도 예수 안에서 너희 마음과 생각을 지키시리라" },
  { id: "peace-psalms-4-8", theme: "평안", reference: "시편 4장 8절", bookLabel: "시편", lines: ["내가 평안히 눕고 자기도 하리니", "나를 안전히 거하게 하시는 이는", "오직 여호와시니이다"], text: "내가 평안히 눕고 자기도 하리니 나를 안전히 거하게 하시는 이는 오직 여호와시니이다" },
  { id: "peace-psalms-29-11", theme: "평안", reference: "시편 29장 11절", bookLabel: "시편", lines: ["여호와께서 자기 백성에게", "힘을 주심이여", "여호와께서 자기 백성에게", "평강의 복을 주시리로다"], text: "여호와께서 자기 백성에게 힘을 주심이여 여호와께서 자기 백성에게 평강의 복을 주시리로다" },
  { id: "peace-isaiah-26-3", theme: "평안", reference: "이사야 26장 3절", bookLabel: "이사야", lines: ["주께서 심지가 견고한 자를", "평강에 평강으로 지키시리니", "이는 그가 주를 의뢰함이니이다"], text: "주께서 심지가 견고한 자를 평강에 평강으로 지키시리니 이는 그가 주를 의뢰함이니이다" },
  { id: "peace-matthew-11-28", theme: "평안", reference: "마태복음 11장 28절", bookLabel: "마태복음", lines: ["수고하고 무거운 짐진 자들아", "다 내게로 오라", "내가 너희를 쉬게 하리라"], text: "수고하고 무거운 짐진 자들아 다 내게로 오라 내가 너희를 쉬게 하리라" },
  { id: "peace-colossians-3-15", theme: "평안", reference: "골로새서 3장 15절", bookLabel: "골로새서", lines: ["그리스도의 평강이", "너희 마음을 주장하게 하라", "평강을 위하여", "너희가 한 몸으로 부르심을 받았나니", "또한 너희는 감사하는 자가 되라"], text: "그리스도의 평강이 너희 마음을 주장하게 하라 평강을 위하여 너희가 한 몸으로 부르심을 받았나니 또한 너희는 감사하는 자가 되라" },
  { id: "peace-john-16-33", theme: "평안", reference: "요한복음 16장 33절", bookLabel: "요한복음", lines: ["이것을 너희에게 이름은", "너희로 내 안에서 평안을", "누리게 하려 함이라", "세상에서는 너희가 환난을 당하나", "담대하라", "내가 세상을 이기었노라 하시니라"], text: "이것을 너희에게 이름은 너희로 내 안에서 평안을 누리게 하려 함이라 세상에서는 너희가 환난을 당하나 담대하라 내가 세상을 이기었노라 하시니라" },
  { id: "wisdom-proverbs-2-6", theme: "지혜", reference: "잠언 2장 6절", bookLabel: "잠언", lines: ["대저 여호와는 지혜를 주시며", "지식과 명철을", "그 입에서 내심이며"], text: "대저 여호와는 지혜를 주시며 지식과 명철을 그 입에서 내심이며" },
  { id: "wisdom-proverbs-3-5", theme: "지혜", reference: "잠언 3장 5절", bookLabel: "잠언", lines: ["너는 마음을 다하여", "여호와를 의뢰하고", "네 명철을 의지하지 말라"], text: "너는 마음을 다하여 여호와를 의뢰하고 네 명철을 의지하지 말라" },
  { id: "wisdom-proverbs-3-6", theme: "지혜", reference: "잠언 3장 6절", bookLabel: "잠언", lines: ["너는 범사에 그를 인정하라", "그리하면 네 길을 지도하시리라"], text: "너는 범사에 그를 인정하라 그리하면 네 길을 지도하시리라" },
  { id: "wisdom-proverbs-4-23", theme: "지혜", reference: "잠언 4장 23절", bookLabel: "잠언", lines: ["무릇 지킬만한 것보다", "더욱 네 마음을 지키라", "생명의 근원이 이에서 남이니라"], text: "무릇 지킬만한 것보다 더욱 네 마음을 지키라 생명의 근원이 이에서 남이니라" },
  { id: "wisdom-proverbs-9-10", theme: "지혜", reference: "잠언 9장 10절", bookLabel: "잠언", lines: ["여호와를 경외하는 것이", "지혜의 근본이요", "거룩하신 자를 아는 것이", "명철이니라"], text: "여호와를 경외하는 것이 지혜의 근본이요 거룩하신 자를 아는 것이 명철이니라" },
  { id: "wisdom-psalms-119-105", theme: "지혜", reference: "시편 119장 105절", bookLabel: "시편", lines: ["주의 말씀은 내 발에 등이요", "내 길에 빛이니이다"], text: "주의 말씀은 내 발에 등이요 내 길에 빛이니이다" },
  { id: "wisdom-james-1-5", theme: "지혜", reference: "야고보서 1장 5절", bookLabel: "야고보서", lines: ["너희 중에 누구든지", "지혜가 부족하거든", "모든 사람에게 후히 주시고", "꾸짖지 아니하시는 하나님께 구하라", "그리하면 주시리라"], text: "너희 중에 누구든지 지혜가 부족하거든 모든 사람에게 후히 주시고 꾸짖지 아니하시는 하나님께 구하라 그리하면 주시리라" },
  { id: "wisdom-psalms-111-10", theme: "지혜", reference: "시편 111장 10절", bookLabel: "시편", lines: ["여호와를 경외함이", "곧 지혜의 근본이라", "그 계명을 지키는 자는", "다 좋은 지각이 있나니", "여호와를 찬송함이 영원히 있으리로다"], text: "여호와를 경외함이 곧 지혜의 근본이라 그 계명을 지키는 자는 다 좋은 지각이 있나니 여호와를 찬송함이 영원히 있으리로다" },
  { id: "hope-jeremiah-29-11", theme: "소망", reference: "예레미야 29장 11절", bookLabel: "예레미야", lines: ["나 여호와가 말하노라", "너희를 향한 나의 생각은 내가 아나니", "재앙이 아니라", "곧 평안이요", "너희 장래에 소망을 주려하는 생각이라"], text: "나 여호와가 말하노라 너희를 향한 나의 생각은 내가 아나니 재앙이 아니라 곧 평안이요 너희 장래에 소망을 주려하는 생각이라" },
  { id: "hope-isaiah-40-31", theme: "소망", reference: "이사야 40장 31절", bookLabel: "이사야", lines: ["오직 여호와를 앙망하는 자는", "새 힘을 얻으리니", "독수리의 날개치며 올라감 같을 것이요", "달음박질하여도 곤비치 아니하겠고", "걸어가도 피곤치 아니하리로다"], text: "오직 여호와를 앙망하는 자는 새 힘을 얻으리니 독수리의 날개치며 올라감 같을 것이요 달음박질하여도 곤비치 아니하겠고 걸어가도 피곤치 아니하리로다" },
  { id: "hope-romans-15-13", theme: "소망", reference: "로마서 15장 13절", bookLabel: "로마서", lines: ["소망의 하나님이", "모든 기쁨과 평강을", "믿음 안에서 너희에게 충만케 하사", "성령의 능력으로", "소망이 넘치게 하시기를 원하노라"], text: "소망의 하나님이 모든 기쁨과 평강을 믿음 안에서 너희에게 충만케 하사 성령의 능력으로 소망이 넘치게 하시기를 원하노라" },
  { id: "hope-psalms-42-11", theme: "소망", reference: "시편 42장 11절", bookLabel: "시편", lines: ["내 영혼아 네가 어찌하여 낙망하며", "어찌하여 내 속에서 불안하여 하는고", "너는 하나님을 바라라", "나는 내 얼굴을 도우시는", "내 하나님을 오히려 찬송하리로다"], text: "내 영혼아 네가 어찌하여 낙망하며 어찌하여 내 속에서 불안하여 하는고 너는 하나님을 바라라 나는 내 얼굴을 도우시는 내 하나님을 오히려 찬송하리로다" },
  { id: "hope-lamentations-3-22-23", theme: "소망", reference: "예레미야애가 3장 22-23절", bookLabel: "예레미야애가", lines: ["여호와의 자비와 긍휼이 무궁하시므로", "우리가 진멸되지 아니함이니이다", "이것이 아침마다 새로우니", "주의 성실이 크도소이다"], text: "여호와의 자비와 긍휼이 무궁하시므로 우리가 진멸되지 아니함이니이다 이것이 아침마다 새로우니 주의 성실이 크도소이다" },
  { id: "hope-romans-8-28", theme: "소망", reference: "로마서 8장 28절", bookLabel: "로마서", lines: ["우리가 알거니와", "하나님을 사랑하는 자", "곧 그 뜻대로 부르심을 입은 자들에게는", "모든 것이 합력하여 선을 이루느니라"], text: "우리가 알거니와 하나님을 사랑하는 자 곧 그 뜻대로 부르심을 입은 자들에게는 모든 것이 합력하여 선을 이루느니라" },
  { id: "hope-hebrews-11-1", theme: "소망", reference: "히브리서 11장 1절", bookLabel: "히브리서", lines: ["믿음은 바라는 것들의 실상이요", "보지 못하는 것들의 증거니"], text: "믿음은 바라는 것들의 실상이요 보지 못하는 것들의 증거니" },
  { id: "hope-psalms-130-5", theme: "소망", reference: "시편 130장 5절", bookLabel: "시편", lines: ["나 곧 내 영혼이 여호와를 기다리며", "내가 그 말씀을 바라는도다"], text: "나 곧 내 영혼이 여호와를 기다리며 내가 그 말씀을 바라는도다" },
  { id: "walk-isaiah-41-10", theme: "동행", reference: "이사야 41장 10절", bookLabel: "이사야", lines: ["두려워 말라 내가 너와 함께 함이니라", "놀라지 말라 나는 네 하나님이 됨이니라", "내가 너를 굳세게 하리라", "참으로 너를 도와주리라", "참으로 나의 의로운 오른손으로", "너를 붙들리라"], text: "두려워 말라 내가 너와 함께 함이니라 놀라지 말라 나는 네 하나님이 됨이니라 내가 너를 굳세게 하리라 참으로 너를 도와주리라 참으로 나의 의로운 오른손으로 너를 붙들리라" },
  { id: "walk-psalms-23-1", theme: "동행", reference: "시편 23장 1절", bookLabel: "시편", lines: ["여호와는 나의 목자시니", "내가 부족함이 없으리로다"], text: "여호와는 나의 목자시니 내가 부족함이 없으리로다" },
  { id: "walk-matthew-28-20", theme: "동행", reference: "마태복음 28장 20절", bookLabel: "마태복음", lines: ["내가 너희에게 분부한 모든 것을", "가르쳐 지키게 하라", "볼지어다 내가 세상 끝날까지", "너희와 항상 함께 있으리라 하시니라"], text: "내가 너희에게 분부한 모든 것을 가르쳐 지키게 하라 볼지어다 내가 세상 끝날까지 너희와 항상 함께 있으리라 하시니라" },
  { id: "walk-deuteronomy-31-8", theme: "동행", reference: "신명기 31장 8절", bookLabel: "신명기", lines: ["여호와 그가 네 앞서 행하시며", "너와 함께 하사", "너를 떠나지 아니하시며", "버리지 아니하시리니", "너는 두려워 말라 놀라지 말라"], text: "여호와 그가 네 앞서 행하시며 너와 함께 하사 너를 떠나지 아니하시며 버리지 아니하시리니 너는 두려워 말라 놀라지 말라" },
  { id: "walk-psalms-139-10", theme: "동행", reference: "시편 139장 10절", bookLabel: "시편", lines: ["곧 거기서도 주의 손이 나를 인도하시며", "주의 오른손이 나를 붙드시리이다"], text: "곧 거기서도 주의 손이 나를 인도하시며 주의 오른손이 나를 붙드시리이다" },
  { id: "walk-isaiah-43-2", theme: "동행", reference: "이사야 43장 2절", bookLabel: "이사야", lines: ["네가 물 가운데로 지날 때에", "내가 함께할 것이라", "강을 건널 때에", "물이 너를 침몰치 못할 것이며", "네가 불 가운데로 행할 때에", "타지도 아니할 것이요", "불꽃이 너를 사르지도 못하리니"], text: "네가 물 가운데로 지날 때에 내가 함께할 것이라 강을 건널 때에 물이 너를 침몰치 못할 것이며 네가 불 가운데로 행할 때에 타지도 아니할 것이요 불꽃이 너를 사르지도 못하리니" },
  { id: "walk-psalms-46-1", theme: "동행", reference: "시편 46장 1절", bookLabel: "시편", lines: ["하나님은 우리의 피난처시요", "힘이시니", "환난 중에 만날 큰 도움이시라"], text: "하나님은 우리의 피난처시요 힘이시니 환난 중에 만날 큰 도움이시라" },
  { id: "walk-psalms-27-1", theme: "동행", reference: "시편 27장 1절", bookLabel: "시편", lines: ["여호와는 나의 빛이요 나의 구원이시니", "내가 누구를 두려워하리요", "여호와는 내 생명의 능력이시니", "내가 누구를 무서워하리요"], text: "여호와는 나의 빛이요 나의 구원이시니 내가 누구를 두려워하리요 여호와는 내 생명의 능력이시니 내가 누구를 무서워하리요" },
  { id: "mission-isaiah-43-19", theme: "사명", reference: "이사야 43장 19절", bookLabel: "이사야", lines: ["보라 내가 새 일을 행하리니", "이제 나타낼 것이라", "너희가 그것을 알지 못하겠느냐", "정녕히 내가 광야에 길과", "사막에 강을 내리니"], text: "보라 내가 새 일을 행하리니 이제 나타낼 것이라 너희가 그것을 알지 못하겠느냐 정녕히 내가 광야에 길과 사막에 강을 내리니" },
  { id: "mission-matthew-28-19", theme: "사명", reference: "마태복음 28장 19절", bookLabel: "마태복음", lines: ["그러므로 너희는 가서", "모든 족속으로 제자를 삼아", "아버지와 아들과 성령의 이름으로", "세례를 주고"], text: "그러므로 너희는 가서 모든 족속으로 제자를 삼아 아버지와 아들과 성령의 이름으로 세례를 주고" },
  { id: "mission-acts-1-8", theme: "사명", reference: "사도행전 1장 8절", bookLabel: "사도행전", lines: ["오직 성령이 너희에게 임하시면", "너희가 권능을 받고", "예루살렘과 온 유대와 사마리아와", "땅 끝까지 이르러", "내 증인이 되리라 하시니라"], text: "오직 성령이 너희에게 임하시면 너희가 권능을 받고 예루살렘과 온 유대와 사마리아와 땅 끝까지 이르러 내 증인이 되리라 하시니라" },
  { id: "mission-isaiah-6-8", theme: "사명", reference: "이사야 6장 8절", bookLabel: "이사야", lines: ["내가 또 주의 목소리를 들은즉 이르시되", "내가 누구를 보내며", "누가 우리를 위하여 갈꼬", "그 때에 내가 가로되", "내가 여기 있나이다 나를 보내소서"], text: "내가 또 주의 목소리를 들은즉 이르시되 내가 누구를 보내며 누가 우리를 위하여 갈꼬 그 때에 내가 가로되 내가 여기 있나이다 나를 보내소서" },
  { id: "mission-philippians-4-13", theme: "사명", reference: "빌립보서 4장 13절", bookLabel: "빌립보서", lines: ["내게 능력 주시는 자 안에서", "내가 모든 것을 할 수 있느니라"], text: "내게 능력 주시는 자 안에서 내가 모든 것을 할 수 있느니라" },
  { id: "mission-colossians-3-23", theme: "사명", reference: "골로새서 3장 23절", bookLabel: "골로새서", lines: ["무슨 일을 하든지", "마음을 다하여 주께 하듯 하고", "사람에게 하듯 하지 말라"], text: "무슨 일을 하든지 마음을 다하여 주께 하듯 하고 사람에게 하듯 하지 말라" },
  { id: "mission-mark-16-15", theme: "사명", reference: "마가복음 16장 15절", bookLabel: "마가복음", lines: ["또 가라사대", "너희는 온 천하에 다니며", "만민에게 복음을 전파하라"], text: "또 가라사대 너희는 온 천하에 다니며 만민에게 복음을 전파하라" },
  { id: "mission-ephesians-2-10", theme: "사명", reference: "에베소서 2장 10절", bookLabel: "에베소서", lines: ["우리는 그의 만드신 바라", "그리스도 예수 안에서", "선한 일을 위하여 지으심을 받은 자니", "이 일은 하나님이 전에 예비하사", "우리로 그 가운데서 행하게 하려 하심이니라"], text: "우리는 그의 만드신 바라 그리스도 예수 안에서 선한 일을 위하여 지으심을 받은 자니 이 일은 하나님이 전에 예비하사 우리로 그 가운데서 행하게 하려 하심이니라" },
] as const

const themeSet = new Set<string>(VERSE_2027_THEMES.map((item) => item.theme))
const verseById = new Map<string, Verse2027>(VERSES_2027.map((verse) => [verse.id, verse]))

export function isVerseTheme(value: unknown): value is VerseTheme {
  return typeof value === 'string' && themeSet.has(value)
}

export function isVerseSkin(value: unknown): value is VerseSkin {
  return value === 'dark' || value === 'light'
}

/**
 * 시스템 모드 하나로 스킨을 정한다. `(prefers-color-scheme: dark)` 의 matches 를 그대로 받으면
 * 어두우면 'dark', 밝으면 'light'. 브라우저가 알려 주지 않으면(SSR 등) 'dark' 로 둔다.
 */
export function verseSkinFromPrefersDark(prefersDark: boolean | null | undefined): VerseSkin {
  return prefersDark === false ? 'light' : 'dark'
}

export function versesForTheme(theme: VerseTheme): Verse2027[] {
  return VERSES_2027.filter((verse) => verse.theme === theme)
}

export function findVerse2027(id: string | null | undefined): Verse2027 | undefined {
  return typeof id === 'string' ? verseById.get(id) : undefined
}

/** 무작위 뽑기. excludeId를 주면 같은 구절을 피한다(다시 뽑기 규칙). */
export function pickVerse2027(
  theme: VerseTheme,
  options: { excludeId?: string; random?: () => number } = {},
): Verse2027 {
  const all = versesForTheme(theme)
  const pool = options.excludeId ? all.filter((verse) => verse.id !== options.excludeId) : all
  const choices = pool.length ? pool : all
  const roll = options.random ? options.random() : Math.random()
  const clamped = Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0
  return choices[Math.floor(clamped * choices.length)]
}

/** 이름/닉네임은 선택이다. 앞뒤 공백을 정리하고 12자(코드 포인트)까지만 남긴다. */
export function normalizeVerse2027Name(input: string | null | undefined): string {
  if (typeof input !== 'string') return ''
  const cleaned = input.replace(/\s+/g, ' ').trim()
  return Array.from(cleaned).slice(0, VERSE_2027_NAME_MAX).join('')
}

export function verse2027NameLine(name: string | null | undefined): string {
  const clean = normalizeVerse2027Name(name)
  return clean ? `${clean}님에게 주신 2027년 말씀` : '당신에게 주신 2027년 말씀'
}

export type Verse2027State = {
  verseId: string
  theme: VerseTheme
  name: string
  redrawUsed: boolean
  drawnAt: string
}

export type Verse2027DrawOptions = { random?: () => number; now?: () => string }

const defaultNow = () => new Date().toISOString()

/** 처음 뽑기. 테마가 없으면 null. */
export function beginVerse2027Draw(
  theme: VerseTheme,
  name: string | null | undefined,
  options: Verse2027DrawOptions = {},
): Verse2027State | null {
  if (!isVerseTheme(theme)) return null
  const verse = pickVerse2027(theme, { random: options.random })
  return {
    verseId: verse.id,
    theme,
    name: normalizeVerse2027Name(name),
    redrawUsed: false,
    drawnAt: (options.now ?? defaultNow)(),
  }
}

export function canRedrawVerse2027(state: Verse2027State | null | undefined): boolean {
  return !!state && !state.redrawUsed && !!findVerse2027(state.verseId)
}

/** 다시 뽑기는 올해 딱 1번. 같은 구절은 피하고, 이미 썼거나 상태가 이상하면 null. */
export function redrawVerse2027(
  state: Verse2027State | null | undefined,
  options: { random?: () => number; now?: () => string } = {},
): Verse2027State | null {
  if (!canRedrawVerse2027(state)) return null
  const current = state as Verse2027State
  const next = pickVerse2027(current.theme, { excludeId: current.verseId, random: options.random })
  return { ...current, verseId: next.id, redrawUsed: true, drawnAt: (options.now ?? defaultNow)() }
}

export function serializeVerse2027State(state: Verse2027State): string {
  return JSON.stringify({
    verseId: state.verseId,
    theme: state.theme,
    name: normalizeVerse2027Name(state.name),
    redrawUsed: !!state.redrawUsed,
    drawnAt: typeof state.drawnAt === 'string' ? state.drawnAt : '',
  })
}

/**
 * localStorage에 남은 값이 깨졌거나 예전 형식이어도 앱은 멈추지 않는다.
 * 예전 버전이 수동 스킨으로 저장한 `skin` 값은 스킨이 시스템 모드를 따르게 되면서 더 이상 쓰지 않고,
 * 저장된 말씀·테마·이름·다시 뽑기 여부·뽑은 시각은 그대로 복원한다.
 */
export function parseVerse2027State(raw: string | null | undefined): Verse2027State | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  const verse = findVerse2027(record.verseId as string)
  if (!verse) return null
  if (record.theme !== verse.theme) return null
  if (typeof record.name !== 'string') return null
  if (typeof record.redrawUsed !== 'boolean') return null
  if (typeof record.drawnAt !== 'string') return null
  return {
    verseId: verse.id,
    theme: verse.theme,
    name: normalizeVerse2027Name(record.name),
    redrawUsed: record.redrawUsed,
    drawnAt: record.drawnAt,
  }
}
