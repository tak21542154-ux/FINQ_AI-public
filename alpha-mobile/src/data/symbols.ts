// 5자산군 종목 라이브러리 (v10.3 — 2026-05-14)
//
// 사용자 피드백: "종목명과 설정이 한계적이야. 완전 다양하고 중복 없도록"
// → 자산군별 분류 + 중복 코드 제거 + 풍부한 종목 (KOSPI 50 + 코스닥 + 미국 50 + 코인)

import { CRYPTO_KR_MARKET, GLOBAL_PERP_MARKET, GLOBAL_SPOT_MARKET } from '../lib/symbolMarketLabel'

export type AssetClass = 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'

export interface SymbolItem {
  code: string         // 005930 / AAPL / KRW-BTC / BTC/USDT
  name: string
  // 이 종목이 속한 **시장**. 상장 시장이 하나로 정해진 갈래는 그 이름이 그대로
  // 시장 이름이다(KOSPI / KOSDAQ / NASDAQ / NYSE). 코인은 — 글로벌이든 국내
  // 원화든 — 시세를 받는 순간에야 거래소가 정해지므로 **거래소를 적지 않는다** —
  // `lib/symbolMarketLabel.ts` 를 보라.
  market?: string
  assetClass: AssetClass
  sector?: string
}

// ── 국내주식 (50종) ────────────────────────────────────────────────────────
export const KR_STOCKS: SymbolItem[] = [
  { code: '005930', name: '삼성전자',         market: 'KOSPI', assetClass: 'stock', sector: '반도체' },
  { code: '000660', name: 'SK하이닉스',       market: 'KOSPI', assetClass: 'stock', sector: '반도체' },
  { code: '373220', name: 'LG에너지솔루션',   market: 'KOSPI', assetClass: 'stock', sector: '2차전지' },
  { code: '207940', name: '삼성바이오로직스', market: 'KOSPI', assetClass: 'stock', sector: '바이오' },
  { code: '035420', name: 'NAVER',            market: 'KOSPI', assetClass: 'stock', sector: '인터넷' },
  { code: '035720', name: '카카오',           market: 'KOSPI', assetClass: 'stock', sector: '인터넷' },
  { code: '005380', name: '현대차',           market: 'KOSPI', assetClass: 'stock', sector: '자동차' },
  { code: '000270', name: '기아',             market: 'KOSPI', assetClass: 'stock', sector: '자동차' },
  { code: '012330', name: '현대모비스',       market: 'KOSPI', assetClass: 'stock', sector: '자동차부품' },
  { code: '068270', name: '셀트리온',         market: 'KOSPI', assetClass: 'stock', sector: '바이오' },
  { code: '051910', name: 'LG화학',           market: 'KOSPI', assetClass: 'stock', sector: '화학' },
  { code: '006400', name: '삼성SDI',          market: 'KOSPI', assetClass: 'stock', sector: '2차전지' },
  { code: '028260', name: '삼성물산',         market: 'KOSPI', assetClass: 'stock', sector: '지주사' },
  { code: '055550', name: '신한지주',         market: 'KOSPI', assetClass: 'stock', sector: '금융' },
  { code: '105560', name: 'KB금융',           market: 'KOSPI', assetClass: 'stock', sector: '금융' },
  { code: '086790', name: '하나금융지주',     market: 'KOSPI', assetClass: 'stock', sector: '금융' },
  { code: '316140', name: '우리금융지주',     market: 'KOSPI', assetClass: 'stock', sector: '금융' },
  { code: '138930', name: 'BNK금융지주',      market: 'KOSPI', assetClass: 'stock', sector: '금융' },
  { code: '017670', name: 'SK텔레콤',         market: 'KOSPI', assetClass: 'stock', sector: '통신' },
  { code: '030200', name: 'KT',               market: 'KOSPI', assetClass: 'stock', sector: '통신' },
  { code: '032640', name: 'LG유플러스',       market: 'KOSPI', assetClass: 'stock', sector: '통신' },
  { code: '096770', name: 'SK이노베이션',     market: 'KOSPI', assetClass: 'stock', sector: '정유' },
  { code: '011170', name: '롯데케미칼',       market: 'KOSPI', assetClass: 'stock', sector: '화학' },
  { code: '010130', name: '고려아연',         market: 'KOSPI', assetClass: 'stock', sector: '비철금속' },
  { code: '010950', name: 'S-Oil',            market: 'KOSPI', assetClass: 'stock', sector: '정유' },
  { code: '000810', name: '삼성화재',         market: 'KOSPI', assetClass: 'stock', sector: '보험' },
  { code: '015760', name: '한국전력',         market: 'KOSPI', assetClass: 'stock', sector: '전력' },
  { code: '011200', name: 'HMM',              market: 'KOSPI', assetClass: 'stock', sector: '해운' },
  { code: '009540', name: 'HD한국조선해양',   market: 'KOSPI', assetClass: 'stock', sector: '조선' },
  { code: '042660', name: '한화오션',         market: 'KOSPI', assetClass: 'stock', sector: '조선' },
  { code: '259960', name: '크래프톤',         market: 'KOSPI', assetClass: 'stock', sector: '게임' },
  { code: '251270', name: '넷마블',           market: 'KOSPI', assetClass: 'stock', sector: '게임' },
  { code: '036570', name: '엔씨소프트',       market: 'KOSPI', assetClass: 'stock', sector: '게임' },
  { code: '293490', name: '카카오게임즈',     market: 'KOSDAQ',assetClass: 'stock', sector: '게임' },
  { code: '086280', name: '현대글로비스',     market: 'KOSPI', assetClass: 'stock', sector: '물류' },
  { code: '003490', name: '대한항공',         market: 'KOSPI', assetClass: 'stock', sector: '항공' },
  { code: '047810', name: '한국항공우주',     market: 'KOSPI', assetClass: 'stock', sector: '방산' },
  { code: '012450', name: '한화에어로스페이스',market:'KOSPI', assetClass: 'stock', sector: '방산' },
  { code: '267260', name: 'HD현대일렉트릭',   market: 'KOSPI', assetClass: 'stock', sector: '전력' },
  { code: '003670', name: '포스코퓨처엠',     market: 'KOSPI', assetClass: 'stock', sector: '2차전지' },
  { code: '247540', name: '에코프로비엠',     market: 'KOSDAQ',assetClass: 'stock', sector: '2차전지' },
  { code: '086520', name: '에코프로',         market: 'KOSDAQ',assetClass: 'stock', sector: '2차전지' },
  { code: '091990', name: '셀트리온헬스케어', market: 'KOSDAQ',assetClass: 'stock', sector: '바이오' },
  { code: '058470', name: '리노공업',         market: 'KOSDAQ',assetClass: 'stock', sector: '반도체' },
  { code: '196170', name: '알테오젠',         market: 'KOSDAQ',assetClass: 'stock', sector: '바이오' },
  { code: '042700', name: '한미반도체',       market: 'KOSDAQ',assetClass: 'stock', sector: '반도체' },
  { code: '112040', name: '위메이드',         market: 'KOSDAQ',assetClass: 'stock', sector: '게임' },
  { code: '041510', name: 'SM',               market: 'KOSDAQ',assetClass: 'stock', sector: '엔터' },
  { code: '352820', name: '하이브',           market: 'KOSPI', assetClass: 'stock', sector: '엔터' },
  { code: '122870', name: '와이지엔터테인먼트',market:'KOSDAQ',assetClass: 'stock', sector: '엔터' },
]

// ── 해외주식 (미국 50종) ────────────────────────────────────────────────────
export const US_STOCKS: SymbolItem[] = [
  { code: 'AAPL',  name: 'Apple',             market: 'NASDAQ', assetClass: 'us_stock', sector: 'Tech' },
  { code: 'MSFT',  name: 'Microsoft',         market: 'NASDAQ', assetClass: 'us_stock', sector: 'Tech' },
  { code: 'GOOGL', name: 'Alphabet (A)',      market: 'NASDAQ', assetClass: 'us_stock', sector: 'Tech' },
  { code: 'AMZN',  name: 'Amazon',            market: 'NASDAQ', assetClass: 'us_stock', sector: 'Tech' },
  { code: 'NVDA',  name: 'NVIDIA',            market: 'NASDAQ', assetClass: 'us_stock', sector: 'Semi' },
  { code: 'META',  name: 'Meta Platforms',    market: 'NASDAQ', assetClass: 'us_stock', sector: 'Tech' },
  { code: 'TSLA',  name: 'Tesla',             market: 'NASDAQ', assetClass: 'us_stock', sector: 'Auto' },
  { code: 'BRK.B', name: 'Berkshire Hathaway B', market: 'NYSE', assetClass: 'us_stock', sector: 'Finance' },
  { code: 'JPM',   name: 'JPMorgan Chase',    market: 'NYSE',   assetClass: 'us_stock', sector: 'Finance' },
  { code: 'V',     name: 'Visa',              market: 'NYSE',   assetClass: 'us_stock', sector: 'Finance' },
  { code: 'MA',    name: 'Mastercard',        market: 'NYSE',   assetClass: 'us_stock', sector: 'Finance' },
  { code: 'WMT',   name: 'Walmart',           market: 'NYSE',   assetClass: 'us_stock', sector: 'Retail' },
  { code: 'PG',    name: 'Procter & Gamble',  market: 'NYSE',   assetClass: 'us_stock', sector: 'Consumer' },
  { code: 'JNJ',   name: 'Johnson & Johnson', market: 'NYSE',   assetClass: 'us_stock', sector: 'Health' },
  { code: 'UNH',   name: 'UnitedHealth',      market: 'NYSE',   assetClass: 'us_stock', sector: 'Health' },
  { code: 'XOM',   name: 'ExxonMobil',        market: 'NYSE',   assetClass: 'us_stock', sector: 'Energy' },
  { code: 'CVX',   name: 'Chevron',           market: 'NYSE',   assetClass: 'us_stock', sector: 'Energy' },
  { code: 'HD',    name: 'Home Depot',        market: 'NYSE',   assetClass: 'us_stock', sector: 'Retail' },
  { code: 'COST',  name: 'Costco',            market: 'NASDAQ', assetClass: 'us_stock', sector: 'Retail' },
  { code: 'MCD',   name: 'McDonald’s',        market: 'NYSE',   assetClass: 'us_stock', sector: 'Consumer' },
  { code: 'KO',    name: 'Coca-Cola',         market: 'NYSE',   assetClass: 'us_stock', sector: 'Consumer' },
  { code: 'PEP',   name: 'PepsiCo',           market: 'NASDAQ', assetClass: 'us_stock', sector: 'Consumer' },
  { code: 'AVGO',  name: 'Broadcom',          market: 'NASDAQ', assetClass: 'us_stock', sector: 'Semi' },
  { code: 'AMD',   name: 'AMD',               market: 'NASDAQ', assetClass: 'us_stock', sector: 'Semi' },
  { code: 'INTC',  name: 'Intel',             market: 'NASDAQ', assetClass: 'us_stock', sector: 'Semi' },
  { code: 'QCOM',  name: 'Qualcomm',          market: 'NASDAQ', assetClass: 'us_stock', sector: 'Semi' },
  { code: 'TSM',   name: 'TSMC',              market: 'NYSE',   assetClass: 'us_stock', sector: 'Semi' },
  { code: 'ASML',  name: 'ASML',              market: 'NASDAQ', assetClass: 'us_stock', sector: 'Semi' },
  { code: 'MU',    name: 'Micron',            market: 'NASDAQ', assetClass: 'us_stock', sector: 'Semi' },
  { code: 'ORCL',  name: 'Oracle',            market: 'NYSE',   assetClass: 'us_stock', sector: 'Tech' },
  { code: 'CRM',   name: 'Salesforce',        market: 'NYSE',   assetClass: 'us_stock', sector: 'Tech' },
  { code: 'ADBE',  name: 'Adobe',             market: 'NASDAQ', assetClass: 'us_stock', sector: 'Tech' },
  { code: 'NFLX',  name: 'Netflix',           market: 'NASDAQ', assetClass: 'us_stock', sector: 'Media' },
  { code: 'DIS',   name: 'Disney',            market: 'NYSE',   assetClass: 'us_stock', sector: 'Media' },
  { code: 'BA',    name: 'Boeing',            market: 'NYSE',   assetClass: 'us_stock', sector: 'Defense' },
  { code: 'LMT',   name: 'Lockheed Martin',   market: 'NYSE',   assetClass: 'us_stock', sector: 'Defense' },
  { code: 'CAT',   name: 'Caterpillar',       market: 'NYSE',   assetClass: 'us_stock', sector: 'Industrial' },
  { code: 'GE',    name: 'GE Aerospace',      market: 'NYSE',   assetClass: 'us_stock', sector: 'Industrial' },
  { code: 'F',     name: 'Ford',              market: 'NYSE',   assetClass: 'us_stock', sector: 'Auto' },
  { code: 'GM',    name: 'General Motors',    market: 'NYSE',   assetClass: 'us_stock', sector: 'Auto' },
  { code: 'PYPL',  name: 'PayPal',            market: 'NASDAQ', assetClass: 'us_stock', sector: 'Fintech' },
  { code: 'SQ',    name: 'Block',             market: 'NYSE',   assetClass: 'us_stock', sector: 'Fintech' },
  { code: 'SHOP',  name: 'Shopify',           market: 'NYSE',   assetClass: 'us_stock', sector: 'Ecommerce' },
  { code: 'COIN',  name: 'Coinbase',          market: 'NASDAQ', assetClass: 'us_stock', sector: 'Crypto' },
  { code: 'PLTR',  name: 'Palantir',          market: 'NYSE',   assetClass: 'us_stock', sector: 'AI' },
  { code: 'SNOW',  name: 'Snowflake',         market: 'NYSE',   assetClass: 'us_stock', sector: 'Data' },
  { code: 'UBER',  name: 'Uber',              market: 'NYSE',   assetClass: 'us_stock', sector: 'Mobility' },
  { code: 'ABNB',  name: 'Airbnb',            market: 'NASDAQ', assetClass: 'us_stock', sector: 'Travel' },
  { code: 'SBUX',  name: 'Starbucks',         market: 'NASDAQ', assetClass: 'us_stock', sector: 'Consumer' },
  { code: 'NKE',   name: 'Nike',              market: 'NYSE',   assetClass: 'us_stock', sector: 'Apparel' },
]

// ── 코인 KR (KRW마켓 — 거래소는 시세를 받을 때 정해진다) ──────────────────
// ★이 표는 «고를 수 있는 줄»이다★ 검색 목록(`StockSearchModal`)이 그대로 그린다.
// 그러므로 여기 있는 심볼은 업비트·빗썸·코인원 원화 마켓에 **실제로 상장돼 있어야
// 한다** — 없는 줄은 눌러도 시세도 호가도 안 나온다(백엔드가 사유와 함께 503 을 낸다).
// 2026-09-11 세 거래소 공개 상장 목록 전수 대조: MATIC → POL 개명 · LTC·FLOW 상장폐지.
// 백엔드 `crypto.COIN_META` 도 같은 자리를 함께 고쳤다(두 벌이라 같이 봐야 한다).
export const CRYPTO_KR: SymbolItem[] = [
  { code: 'KRW-BTC',  name: '비트코인',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-ETH',  name: '이더리움',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-XRP',  name: '리플',         market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-SOL',  name: '솔라나',       market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-ADA',  name: '에이다',       market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-DOGE', name: '도지코인',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-AVAX', name: '아발란체',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-DOT',  name: '폴카닷',       market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-POL',  name: '폴리곤',       market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-LINK', name: '체인링크',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-ATOM', name: '코스모스',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-NEAR', name: '니어프로토콜', market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-APT',  name: '앱토스',       market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-ARB',  name: '아비트럼',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-OP',   name: '옵티미즘',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-SUI',  name: '수이',         market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-TRX',  name: '트론',         market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-XLM',  name: '스텔라루멘',   market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-BCH',  name: '비트코인캐시', market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-ETC',  name: '이더리움클래식',market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-SAND', name: '샌드박스',     market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-MANA', name: '디센트럴랜드', market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
  { code: 'KRW-AXS',  name: '엑시인피니티', market: CRYPTO_KR_MARKET, assetClass: 'crypto' },
]

// ── 코인 현물 (USDT 마켓 — 거래소는 시세를 받을 때 정해진다) ──────────────
export const CRYPTO_SPOT: SymbolItem[] = [
  { code: 'BTC/USDT',  name: 'Bitcoin',      market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'ETH/USDT',  name: 'Ethereum',     market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'BNB/USDT',  name: 'BNB',          market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'SOL/USDT',  name: 'Solana',       market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'XRP/USDT',  name: 'XRP',          market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'ADA/USDT',  name: 'Cardano',      market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'DOGE/USDT', name: 'Dogecoin',     market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'TRX/USDT',  name: 'TRON',         market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'AVAX/USDT', name: 'Avalanche',    market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'LINK/USDT', name: 'Chainlink',    market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'DOT/USDT',  name: 'Polkadot',     market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'MATIC/USDT',name: 'Polygon',      market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'SHIB/USDT', name: 'Shiba Inu',    market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'LTC/USDT',  name: 'Litecoin',     market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'NEAR/USDT', name: 'NEAR',         market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'APT/USDT',  name: 'Aptos',        market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'ARB/USDT',  name: 'Arbitrum',     market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'OP/USDT',   name: 'Optimism',     market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'SUI/USDT',  name: 'Sui',          market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'ATOM/USDT', name: 'Cosmos',       market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'PEPE/USDT', name: 'Pepe',         market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'BCH/USDT',  name: 'Bitcoin Cash', market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'ETC/USDT',  name: 'Ethereum Classic', market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'FIL/USDT',  name: 'Filecoin',     market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
  { code: 'INJ/USDT',  name: 'Injective',    market: GLOBAL_SPOT_MARKET, assetClass: 'spot' },
]

// ── 코인 선물 (USDT 무기한 — 거래소는 시세를 받을 때 정해진다) ────────────
export const CRYPTO_FUTURES: SymbolItem[] = CRYPTO_SPOT.slice(0, 20).map((s) => ({
  ...s,
  market: GLOBAL_PERP_MARKET,
  assetClass: 'futures',
}))

// ── 전체 검색 ─────────────────────────────────────────────────────────────
export const ALL_SYMBOLS: SymbolItem[] = [
  ...KR_STOCKS,
  ...US_STOCKS,
  ...CRYPTO_KR,
  ...CRYPTO_SPOT,
  ...CRYPTO_FUTURES,
]

// 중복 코드 제거 — 같은 코드가 다른 자산군에 있을 수 있어 (code, assetClass) 페어 unique
const seen = new Set<string>()
export const UNIQUE_SYMBOLS = ALL_SYMBOLS.filter((s) => {
  const key = `${s.assetClass}:${s.code}`
  if (seen.has(key)) return false
  seen.add(key)
  return true
})

export function getSymbolsForAsset(ac: AssetClass | 'all'): SymbolItem[] {
  if (ac === 'all') return UNIQUE_SYMBOLS
  return UNIQUE_SYMBOLS.filter((s) => s.assetClass === ac)
}

export function searchSymbols(query: string, ac: AssetClass | 'all' = 'all'): SymbolItem[] {
  const q = query.trim().toLowerCase()
  const base = getSymbolsForAsset(ac)
  if (!q) return base
  // 시장도 검색 대상이다 — 라벨을 참으로 고친 뒤에야 쓸모가 생긴다.
  // 'kospi' · '원화' · '무기한' 으로 그 시장의 종목을 한 번에 부를 수 있다.
  return base.filter(
    (s) =>
      s.code.toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      (s.sector ?? '').toLowerCase().includes(q) ||
      (s.market ?? '').toLowerCase().includes(q),
  )
}

export const ASSET_TABS: Array<{ value: AssetClass | 'all'; label: string; icon: string }> = [
  { value: 'all', label: '전체', icon: '🌐' },
  { value: 'stock', label: '국내주식', icon: '🇰🇷' },
  { value: 'us_stock', label: '해외주식', icon: '🇺🇸' },
  { value: 'crypto', label: '코인 KR', icon: '🪙' },
  { value: 'spot', label: '코인 현물', icon: '₿' },
  { value: 'futures', label: '코인 선물', icon: '⚡' },
]
