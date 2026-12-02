// 한국 주요 상장 종목 — 자동완성/검색용
// (KOSPI/KOSDAQ 시가총액 상위 + 자주 거래되는 종목)
//
// 실제 운영 단계에서는 종목 마스터 API 로 동기화하지만, 오프라인에서도
// 즉시 검색이 가능하도록 하드코딩된 목록을 함께 둔다.

export interface StockEntry {
  code: string
  name: string
  market: 'KOSPI' | 'KOSDAQ'
  // 검색 보조용 키워드 (별칭/약칭)
  aliases?: string[]
}

export const STOCK_LIST: StockEntry[] = [
  // ── KOSPI 시총 상위 ────────────────────────────────────────────────
  { code: '005930', name: '삼성전자',          market: 'KOSPI',  aliases: ['삼전', 'samsung'] },
  { code: '000660', name: 'SK하이닉스',        market: 'KOSPI',  aliases: ['하이닉스', 'sk'] },
  { code: '373220', name: 'LG에너지솔루션',    market: 'KOSPI',  aliases: ['엘엔솔', 'LG엔솔', 'lges'] },
  { code: '207940', name: '삼성바이오로직스',   market: 'KOSPI',  aliases: ['삼바', 'samsungbio'] },
  { code: '005380', name: '현대차',            market: 'KOSPI',  aliases: ['hyundai', '현대자동차'] },
  { code: '000270', name: '기아',              market: 'KOSPI',  aliases: ['kia'] },
  { code: '068270', name: '셀트리온',          market: 'KOSPI',  aliases: ['celltrion'] },
  { code: '105560', name: 'KB금융',           market: 'KOSPI',  aliases: ['kb'] },
  { code: '055550', name: '신한지주',          market: 'KOSPI',  aliases: ['shinhan', '신한'] },
  { code: '012330', name: '현대모비스',        market: 'KOSPI',  aliases: ['mobis'] },
  { code: '006400', name: '삼성SDI',          market: 'KOSPI',  aliases: ['sdi'] },
  { code: '035420', name: 'NAVER',            market: 'KOSPI',  aliases: ['네이버', 'naver'] },
  { code: '035720', name: '카카오',            market: 'KOSPI',  aliases: ['kakao'] },
  { code: '028260', name: '삼성물산',          market: 'KOSPI' },
  { code: '005490', name: 'POSCO홀딩스',      market: 'KOSPI',  aliases: ['포스코', '포스코홀딩스', 'posco'] },
  { code: '051910', name: 'LG화학',           market: 'KOSPI',  aliases: ['lg', '엘지화학'] },
  { code: '034730', name: 'SK',               market: 'KOSPI' },
  { code: '015760', name: '한국전력',          market: 'KOSPI',  aliases: ['한전', 'kepco'] },
  { code: '009150', name: '삼성전기',          market: 'KOSPI',  aliases: ['삼전기'] },
  { code: '066570', name: 'LG전자',           market: 'KOSPI',  aliases: ['lg', '엘지전자', 'lge'] },
  { code: '003550', name: 'LG',               market: 'KOSPI',  aliases: ['lg', '엘지'] },
  { code: '034020', name: '두산에너빌리티',    market: 'KOSPI',  aliases: ['두산', '두에너'] },
  { code: '329180', name: 'HD현대중공업',     market: 'KOSPI',  aliases: ['현대중공업', 'hhi'] },
  { code: '009540', name: 'HD한국조선해양',   market: 'KOSPI',  aliases: ['한국조선해양', '현대중공업지주'] },
  { code: '010130', name: '고려아연',          market: 'KOSPI' },
  { code: '011200', name: 'HMM',              market: 'KOSPI',  aliases: ['hmm', '에이치엠엠'] },
  { code: '316140', name: '우리금융지주',     market: 'KOSPI',  aliases: ['우리금융', 'woori'] },
  { code: '086790', name: '하나금융지주',     market: 'KOSPI',  aliases: ['하나금융', 'hana'] },
  { code: '030200', name: 'KT',               market: 'KOSPI',  aliases: ['kt', '케이티'] },
  { code: '017670', name: 'SK텔레콤',          market: 'KOSPI',  aliases: ['skt', 'skT'] },
  { code: '032830', name: '삼성생명',          market: 'KOSPI' },
  { code: '018260', name: '삼성에스디에스',   market: 'KOSPI',  aliases: ['samsungsds', 'sds'] },
  { code: '010950', name: 'S-Oil',            market: 'KOSPI',  aliases: ['에스오일', 's-oil', 'soil'] },
  { code: '096770', name: 'SK이노베이션',      market: 'KOSPI',  aliases: ['이노베이션', 'skinno'] },
  { code: '267260', name: 'HD현대일렉트릭',   market: 'KOSPI',  aliases: ['일렉트릭', 'hd일렉'] },
  { code: '402340', name: 'SK스퀘어',         market: 'KOSPI',  aliases: ['스퀘어'] },
  { code: '011170', name: '롯데케미칼',        market: 'KOSPI',  aliases: ['롯데'] },
  { code: '047810', name: '한국항공우주',      market: 'KOSPI',  aliases: ['kai', '한국항공'] },
  { code: '012450', name: '한화에어로스페이스', market: 'KOSPI', aliases: ['한화', '에어로스페이스'] },
  { code: '079550', name: 'LIG넥스원',        market: 'KOSPI',  aliases: ['ligNex1', 'lignex1'] },
  { code: '042660', name: '한화오션',          market: 'KOSPI',  aliases: ['대우조선해양', '한화오션'] },
  { code: '180640', name: '한진칼',           market: 'KOSPI' },
  { code: '003670', name: '포스코퓨처엠',     market: 'KOSPI',  aliases: ['포스코', 'futurem'] },
  { code: '352820', name: '하이브',            market: 'KOSPI',  aliases: ['hybe', '빅히트'] },
  { code: '293490', name: '카카오게임즈',     market: 'KOSPI',  aliases: ['kakaogames'] },
  { code: '247540', name: '에코프로비엠',     market: 'KOSDAQ', aliases: ['에코프로', 'ecopro'] },
  { code: '086520', name: '에코프로',          market: 'KOSDAQ', aliases: ['ecopro'] },
  { code: '091990', name: '셀트리온헬스케어',  market: 'KOSDAQ', aliases: ['셀트리온', 'celltrionh'] },
  { code: '263750', name: '펄어비스',          market: 'KOSDAQ', aliases: ['pearlabyss', 'pa'] },
  { code: '251270', name: '넷마블',            market: 'KOSPI',  aliases: ['netmarble'] },
  { code: '036570', name: '엔씨소프트',        market: 'KOSPI',  aliases: ['ncsoft', 'nc'] },
  { code: '041510', name: 'SM',               market: 'KOSDAQ', aliases: ['smentertainment', '에스엠'] },
  { code: '035900', name: 'JYP Ent.',         market: 'KOSDAQ', aliases: ['jyp', 'jypentertainment'] },
  { code: '122870', name: '와이지엔터테인먼트', market: 'KOSDAQ', aliases: ['yg', 'ygentertainment'] },
  { code: '041960', name: '코미팜',            market: 'KOSDAQ' },
  { code: '196170', name: '알테오젠',          market: 'KOSDAQ' },
  { code: '328130', name: '루닛',              market: 'KOSDAQ', aliases: ['lunit'] },
  { code: '293480', name: '하이브',            market: 'KOSPI' },
  { code: '278280', name: '천보',              market: 'KOSDAQ' },
  { code: '450080', name: '에코프로머티',      market: 'KOSDAQ', aliases: ['에코프로'] },
  { code: '058470', name: '리노공업',          market: 'KOSDAQ' },
  { code: '042700', name: '한미반도체',        market: 'KOSPI',  aliases: ['한미', 'hanmi'] },
  { code: '005935', name: '삼성전자우',        market: 'KOSPI',  aliases: ['삼전우'] },
  { code: '028050', name: '삼성E&A',          market: 'KOSPI',  aliases: ['삼성엔지니어링'] },
  { code: '089860', name: '롯데렌탈',          market: 'KOSPI' },
  { code: '003490', name: '대한항공',          market: 'KOSPI',  aliases: ['kal'] },
  { code: '047050', name: '포스코인터내셔널',  market: 'KOSPI',  aliases: ['포스코'] },
  { code: '139480', name: '이마트',            market: 'KOSPI',  aliases: ['emart'] },
  { code: '000720', name: '현대건설',          market: 'KOSPI',  aliases: ['hyundai'] },
  { code: '000810', name: '삼성화재',          market: 'KOSPI' },
  { code: '004020', name: '현대제철',          market: 'KOSPI' },
  { code: '161390', name: '한국타이어앤테크놀로지', market: 'KOSPI', aliases: ['한국타이어'] },
  { code: '161890', name: '한국콜마',          market: 'KOSPI' },
  { code: '008770', name: '호텔신라',          market: 'KOSPI' },
  { code: '023530', name: '롯데쇼핑',          market: 'KOSPI',  aliases: ['lotte'] },
  { code: '097950', name: 'CJ제일제당',        market: 'KOSPI',  aliases: ['cj'] },
  { code: '001040', name: 'CJ',               market: 'KOSPI',  aliases: ['cj'] },
  { code: '120110', name: '코오롱인더',        market: 'KOSPI' },
  { code: '011070', name: 'LG이노텍',         market: 'KOSPI',  aliases: ['lg', 'lginnotek', '엘지이노텍'] },
  { code: '000990', name: 'DB하이텍',          market: 'KOSPI',  aliases: ['db', 'dbhitek'] },
  { code: '028300', name: 'HLB',              market: 'KOSDAQ', aliases: ['hlb'] },
  { code: '035250', name: '강원랜드',          market: 'KOSPI' },
  { code: '093370', name: '후성',              market: 'KOSPI' },
  { code: '079160', name: 'CJ CGV',           market: 'KOSPI',  aliases: ['cgv', 'cj'] },
  { code: '035250', name: '강원랜드',          market: 'KOSPI' },
  { code: '383310', name: '에코프로에이치엔',  market: 'KOSDAQ', aliases: ['에코프로'] },
  { code: '048410', name: '현대바이오',        market: 'KOSDAQ', aliases: ['현대'] },
  { code: '053800', name: '안랩',              market: 'KOSDAQ' },
  { code: '067310', name: '하나마이크론',      market: 'KOSDAQ' },
  { code: '095340', name: 'ISC',              market: 'KOSDAQ' },
  { code: '218410', name: 'RFHIC',            market: 'KOSDAQ' },
  { code: '281820', name: '케이씨텍',          market: 'KOSDAQ' },
  { code: '108230', name: '톱텍',              market: 'KOSDAQ' },
  { code: '178320', name: '서원인텍',          market: 'KOSDAQ' },
]

// 종목코드 → 종목명 빠른 lookup
export const CODE_TO_NAME: Record<string, string> = Object.fromEntries(
  STOCK_LIST.map((s) => [s.code, s.name])
)

// 한글 자모 분해 (초성 검색을 단순화)
function normalizeQuery(s: string): string {
  return s.toLowerCase().replace(/\s+/g, '')
}

// 검색 — 코드/이름/별칭 부분 일치 (대소문자/공백 무시)
export function searchStocks(query: string, limit = 8): StockEntry[] {
  const q = normalizeQuery(query)
  if (!q) return []

  // 6자리 코드 정확 일치
  if (/^\d{6}$/.test(q)) {
    const exact = STOCK_LIST.find((s) => s.code === q)
    return exact ? [exact] : []
  }

  // 부분 코드(앞자리) 우선
  if (/^\d{1,5}$/.test(q)) {
    return STOCK_LIST.filter((s) => s.code.startsWith(q)).slice(0, limit)
  }

  // 이름/별칭 부분 일치 (시작 일치 우선)
  const startsWith: StockEntry[] = []
  const includes:   StockEntry[] = []
  for (const s of STOCK_LIST) {
    const name = normalizeQuery(s.name)
    const aliasMatch = (s.aliases || []).some((a) => normalizeQuery(a).includes(q))
    if (name.startsWith(q) || (s.aliases || []).some((a) => normalizeQuery(a).startsWith(q))) {
      startsWith.push(s)
    } else if (name.includes(q) || aliasMatch) {
      includes.push(s)
    }
    if (startsWith.length + includes.length >= limit * 3) break
  }
  return [...startsWith, ...includes].slice(0, limit)
}
