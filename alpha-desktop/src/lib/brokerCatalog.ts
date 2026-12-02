/**
 * brokerCatalog — 증권사/거래소 선택 카탈로그 (2026-07 재설계)
 *
 * 회장님 지시: 증권사 선택을 자산군 계층으로 나눈다.
 *   대분류(주식/코인/선물옵션) → 소분류(국내·해외 / 현물·선물) → 거래소 → 로그인방식(+? 상세가이드)
 * 처음부터 앱키/시크릿을 요구하지 않고, 로그인 방식을 고른 뒤에만 필요한 입력을 노출한다.
 *
 * 온보딩(Step2Broker)과 인스턴스추가(InstanceAddModal)가 동일 카탈로그·컴포넌트를 공유한다.
 */
import { BROKERS, type AssetClass } from '../types'

// ── 로그인(연결) 방식 ────────────────────────────────────────────────────────
export type LoginMethodId = 'openapi' | 'ocx' | 'apikey'

export interface LoginMethod {
  id: LoginMethodId
  label: string
  short: string                       // 카드 한 줄 설명
  needsKey: boolean                   // App Key/Access Key 입력 필요
  needsSecret: boolean                // App Secret/Secret Key 입력 필요
  connectionType: 'openapi' | 'ocx'   // 백엔드 connection_type
  keyLabel: string                    // 입력칸 라벨(앱키 vs Access Key)
  secretLabel: string
  guideTitle: string
  guideSteps: string[]                // ? 물음표로 펼치는 상세 가이드
}

export const LOGIN_METHODS: Record<LoginMethodId, LoginMethod> = {
  openapi: {
    id: 'openapi',
    label: 'OpenAPI (앱키 발급)',
    short: '증권사에서 앱키를 발급받아 입력 · 24시간 클라우드 시스템 트레이딩 · 모바일도 연동',
    needsKey: true, needsSecret: true, connectionType: 'openapi',
    keyLabel: 'App Key', secretLabel: 'App Secret',
    guideTitle: 'OpenAPI 앱키 발급 · 연결 방법',
    guideSteps: [
      '증권사 홈페이지 로그인 → "OpenAPI"(또는 API 신청) 메뉴로 이동합니다.',
      '이용약관 동의 후 App Key와 App Secret을 발급받습니다. (모의/실전 키가 분리된 증권사도 있습니다)',
      '계좌번호(예: 12345678-01, 앞 8자리+뒤 2자리)를 확인합니다.',
      '아래 칸에 App Key · App Secret · 계좌번호를 입력하고 "연결 테스트"를 누릅니다.',
      '"모의투자 모드" 키로 연결하면 실제 자금이 오가지 않고, 실전 키로 연결하면 실계좌에 주문이 나갑니다.',
    ],
  },
  ocx: {
    id: 'ocx',
    label: 'HTS 로그인 (OCX)',
    short: '앱키 없이, 평소 쓰시던 영웅문/HTS 로그인 그대로 · PC 전용',
    needsKey: false, needsSecret: false, connectionType: 'ocx',
    keyLabel: '', secretLabel: '',
    guideTitle: 'HTS(영웅문 등) 로그인 연결 방법',
    guideSteps: [
      '본인 PC에 증권사 HTS(영웅문·eFriend 등)를 설치합니다.',
      '핀큐AI의 브리지 실행 파일(실행_증권사.bat)을 실행합니다. (최초 1회 설치)',
      'HTS 로그인 창이 뜨면 아이디/비밀번호·공인인증서·PIN을 입력합니다. (핀큐AI는 이 정보를 저장·열람하지 않습니다)',
      '모의투자/실전투자는 HTS 로그인 창에서 선택합니다.',
      '연결되면 앱키 입력 없이 바로 매매·조회가 가능합니다. (실주문은 PC에서만, 모바일은 조회 전용)',
    ],
  },
  apikey: {
    id: 'apikey',
    label: 'API 키 연결',
    short: '거래소에서 API 키(자산조회+주문 권한)를 발급받아 입력',
    needsKey: true, needsSecret: true, connectionType: 'openapi',
    keyLabel: 'Access Key', secretLabel: 'Secret Key',
    guideTitle: '거래소 API 키 발급 · 연결 방법',
    guideSteps: [
      '거래소 웹사이트 로그인 → 마이페이지 → "Open API"(또는 API 관리) 메뉴로 이동합니다.',
      '새 API 키를 생성하고 "자산 조회"와 "주문/거래" 권한을 모두 체크합니다.',
      '⚠️ 거래소가 IP 화이트리스트를 요구하면, 핀큐AI 서버 IP(안내드리는 주소)를 등록해야 실매매가 됩니다.',
      '발급된 Access Key와 Secret Key를 아래 칸에 입력합니다. (Secret은 최초 1회만 표시되니 꼭 복사해 두세요)',
      '입력한 키에 "주문/거래" 권한이 있으면, 연결 직후부터 그 키로 실제 주문이 나갑니다.',
    ],
  },
}

// ── 분류 트리 ────────────────────────────────────────────────────────────────
export interface SubCategory {
  id: string
  label: string          // '국내' / '해외' / '현물' / '선물'
  icon: string
  assetClasses: AssetClass[]   // 이 소분류에 속하는 자산군(코인 현물은 crypto+spot 둘 다)
  ready: boolean               // false면 '준비 중'(선택 비활성)
  note?: string
}

export interface Category {
  id: string
  label: string          // '주식' / '코인' / '선물옵션'
  icon: string
  subs: SubCategory[]
}

export const CATEGORIES: Category[] = [
  {
    id: 'stock', label: '주식', icon: '📈',
    subs: [
      { id: 'stock_kr', label: '국내', icon: '🇰🇷', assetClasses: ['stock'], ready: true },
      { id: 'stock_us', label: '해외', icon: '🇺🇸', assetClasses: ['us_stock'], ready: true },
    ],
  },
  {
    id: 'coin', label: '코인', icon: '🪙',
    subs: [
      { id: 'coin_spot', label: '현물', icon: '💠', assetClasses: ['crypto', 'spot'], ready: true },
      { id: 'coin_futures', label: '선물', icon: '⚡', assetClasses: ['futures'], ready: true },
    ],
  },
  {
    id: 'deriv', label: '선물옵션', icon: '📊',
    subs: [
      // 2026-07: 국내 선물옵션(KOSPI200 등) 구조 오픈 — KIS Open API.
      // ⚠️ 실주문은 미검증(스캐폴딩): 선물(kr_futures)·옵션(kr_options) 둘 다 동일
      //   KIS 계좌·어댑터로 라우팅한다.
      //
      // ★「(실키 검증 후 열립니다)」를 뺐다 — 고객이 할 수 있는 일처럼 읽혔다★
      //   (2026-09-20 실측 · 소스로 셌다 · 추측 0건) 주문을 막는 것은
      //   `kis_derivatives_broker.py:42` 의 **모듈 상수** `_LIVE_ORDER_ENABLED = False`
      //   이고, `_place()` 는 그 값만 보고 POST 전에 막는다 — 고객의 키를 **한 번도
      //   보지 않는다.** 그런데 여기 고지는 계좌를 «만들기 직전» 에 서는 자리다.
      //   「실키 검증 후 열립니다」는 「내 실계좌 앱키를 넣으면 열리겠구나」로 읽히고,
      //   고객은 아무것도 달라지지 않을 일에 **실계좌 앱키·시크릿을 넣게 된다**(§178).
      //   같은 제품의 다른 자리는 이미 사실대로 말한다 —
      //   `liveOrderBlockedNotice.manualOrderLiveOrderBlockedNotice`(주문 패널 배너,
      //   `f0d5c9412` 계열). 어휘를 그 한 벌에 맞춘다.
      { id: 'deriv_kr', label: '국내', icon: '🇰🇷',
        assetClasses: ['kr_futures', 'kr_options'], ready: true,
        note: '국내 선물·옵션 (KOSPI200 등) · KIS Open API. 시세·잔고 조회와 전략 가동은 되지만, '
            + '실주문은 아직 전송되지 않습니다 — 인스턴스를 만들어 전략을 돌려도 주문은 나가지 않고 '
            + '체결내역에도 아무것도 남지 않습니다. 증권사 앱키를 연동하셔도 지금은 같습니다 — '
            + '검증이 끝나면 알려 드립니다.' },
      { id: 'deriv_us', label: '해외', icon: '🌐', assetClasses: [], ready: false,
        note: '해외 선물·옵션 (CME 등) — 준비 중입니다. 곧 제공됩니다.' },
    ],
  },
]

// ── 거래소별 발급 링크(‘?’ 가이드 하단에 노출) ──────────────────────────────
export const BROKER_GUIDE_URL: Record<string, string> = {
  kiwoom: 'https://openapi.kiwoom.com/',
  korea: 'https://apiportal.koreainvestment.com/',
  mirae: 'https://securities.miraeasset.com/',
  samsung: 'https://www.samsungpop.com/',
  // 2026-09-16 실측(BACKLOG ㋐-2ᵇᵇ³): 옛 값 `obiz.kbsec.com` 은 **DNS 가 없다**
  // (`GetHostAddresses` → 「알려진 호스트가 없습니다」). 아래는 그날 직접 열어
  // 확인한 값이다 — 200 · `/intro` 로 넘어가며 제목 「KB증권 Open API 서비스 포탈」.
  // 같은 저장소의 `BROKERS`(types/index.ts:188)가 이미 이 호스트를 적고 있었다.
  // ★지금 고객이 이 링크에 닿지는 않는다★ `kb` 는 `UNSUPPORTED_BROKER_IDS`
  // (`brokerSupport.ts:40`)라 `BrokerPicker` 카드가 `disabled` 이고 `pickBroker()`
  // 가 먼저 막으며, 이 표를 읽는 ④ 단계는 `broker` 가 정해져야 그려진다
  // (두 호출자 `InstanceAddModal`·`Step2Broker` 모두 `EMPTY_SELECTION` 에서 시작).
  // 그래서 이것은 «지금 터지는 결함» 이 아니라 **함정**이다 — 백엔드에 KB 어댑터가
  // 생겨 목록에서 빠지는 날 죽은 주소가 그대로 고객에게 열린다.
  kb: 'https://openapi.kbsec.com/',
  ebest: 'https://openapi.ls-sec.co.kr/',
  // 2026-09-16 실측: 옛 값 `openapi.db-fi.com` 은 **인증서 호스트 불일치**라
  // 브라우저가 경고를 낸다(그 값은 백엔드 `healthcheck.py` 의 API 엔드포인트에서
  // 온 것이지 사람이 여는 발급 페이지가 아니었다). 아래는 그날 직접 열어 확인한
  // 진짜 개발자 포털이다 — 200 · 제목 「DB증권 OPEN API」 · 인증서 정상.
  db: 'https://openapi.dbsec.co.kr/about-openapi',
  yuanta: 'https://www.yuantakorea.com/',
  kis_us: 'https://apiportal.koreainvestment.com/',
  kis: 'https://apiportal.koreainvestment.com/',  // 국내 선물옵션(KIS) — 앱키 발급 포털
  alpaca: 'https://alpaca.markets/',
  upbit: 'https://upbit.com/mypage/open_api_management',
  // 2026-09-16 실측: 옛 값 `/openapi` 는 **404**, `/api-keys` 는 `coinone.co.kr/404` 로
  // 보내진다. 아래 둘은 그날 직접 열어 확인한 값이다(빗썸 200 · 코인원은 로그인으로
  // 보내며 `next=/mypage/api` — 업비트·OKX·쿠코인과 같은 꼴).
  bithumb: 'https://www.bithumb.com/react/api-support/management-api',
  coinone: 'https://coinone.co.kr/mypage/api',
  binance: 'https://www.binance.com/en/my/settings/api-management',
  binance_spot: 'https://www.binance.com/en/my/settings/api-management',
  bybit: 'https://www.bybit.com/app/user/api-management',
  bybit_spot: 'https://www.bybit.com/app/user/api-management',
  okx: 'https://www.okx.com/account/my-api',
  okx_spot: 'https://www.okx.com/account/my-api',
  tapbit: 'https://www.tapbit.com/',
  coinbase: 'https://www.coinbase.com/settings/api',
  kraken: 'https://www.kraken.com/u/security/api',
  kucoin: 'https://www.kucoin.com/account/api',
}


// ── 소분류 고지(제약 안내) ───────────────────────────────────────────────────
/**
 * 소분류를 고를 때 고객에게 띄울 안내.
 *
 * ★2026-09-06 실측으로 고친 것★ 종전 BrokerPicker 는 `!sub.ready` 일 때만 note 를
 * 그렸다. 그런데 국내 선물·옵션(deriv_kr)은 `ready: true` 라서 **note 가 화면에
 * 닿지 않았다** — 고객은 아무 경고 없이 인스턴스를 만들고, 전략이 돌아도 주문은
 * `kis_derivatives_broker._LIVE_ORDER_ENABLED=False` 에 막혀 한 건도 안 나갔다.
 * (수동 주문 화면 DerivativesOrderPanel 에는 배너가 있었지만, 인스턴스 생성
 *  경로 — 온보딩 Step2Broker · InstanceAddModal — 에는 아무것도 없었다.)
 *
 * 규칙: note 가 있으면 **ready 여부와 무관하게 항상** 보여 준다.
 *   - ready=false → '준비중'(선택 불가). 아직 못 쓴다.
 *   - ready=true  → '제약'(선택은 되지만 되는 범위가 다르다). §178 정직 고지.
 */
export type SubNoticeKind = 'pending' | 'limited'

export interface SubNotice {
  kind: SubNoticeKind
  icon: string
  /** 안내 앞에 붙는 짧은 꼬리표 */
  label: string
  text: string
}

export function subNotice(sub: SubCategory | null | undefined): SubNotice | null {
  if (!sub || !sub.note) return null
  return sub.ready
    ? { kind: 'limited', icon: '⚠️', label: '이 자산군은 되는 범위가 다릅니다', text: sub.note }
    : { kind: 'pending', icon: '⏳', label: '준비 중', text: sub.note }
}

// ── 헬퍼 ─────────────────────────────────────────────────────────────────────
export interface BrokerDef { id: string; name: string; apiUrl: string; assetClass: AssetClass }

/** 소분류에 속하는 거래소 목록 */
export function brokersInSub(sub: SubCategory): BrokerDef[] {
  return BROKERS.filter((b) => sub.assetClasses.includes(b.assetClass))
}

/**
 * 앱키(OpenAPI) 방식의 **REST 주소가 실재하지 않는** 국내주식 증권사 id
 * (2026-09-10 실측 · BACKLOG ㋐-4)
 *
 * ★실측 — 추측 0건, 이름을 물어봤다★ 백엔드 어댑터가 붙는 주소를 소스에서 뽑아
 * (`app/adapters/samsung_broker.py:7` `https://openapi.samsungpop.com` ·
 *  `app/adapters/mirae_broker.py:7` `https://openapi.miraeasset.com`)
 * 시스템 리졸버와 공개 리졸버(8.8.8.8) 양쪽에 물었다 — **둘 다 이름이 없다**
 * (NXDOMAIN). 같은 방법으로 물은 나머지는 전부 이름이 있다:
 * `openapi.kiwoom.com` · `openapi.ls-sec.co.kr` · `openapi.db-fi.com` ·
 * `openapi.koreainvestment.com` · `openapi.tossinvest.com`.
 * 도메인 자체가 막힌 것이 아니다 — `samsungpop.com` 과
 * `securities.miraeasset.com` 은 같은 리졸버에서 정상으로 뜬다.
 * 즉 **`openapi.` 호스트만 없다.**
 *
 * ★그래서 고객에게 무슨 일이 났나★ 두 곳은 PC 증권사 목록에 **고를 수 있게**
 * 있고(`types/index.ts` BROKERS `samsung`·`mirae`), 국내주식은 아래에서
 * 앱키(OpenAPI)를 늘 줬다. 어댑터도 실재한다
 * (`broker_registry.BROKER_MAP['samsung'|'mirae']`) — 그래서 계좌는 만들어지고
 * 화면도 초록이었다. 그런데 실제 연결은 `connection_type='openapi'` 갈래에서
 * `broker_registry.create_adapter()` → 없는 호스트로 나가 **이름 조회부터
 * 실패**한다(`unified_registry.py` stock 분기). 고객은 증권사 앱키·시크릿을
 * 다 넣고 나서야 벽을 만났다.
 *
 * ★막는 것은 «앱키» 방식뿐이다★ 증권사 자체를 막지 않는다 — 두 곳은
 * `BRIDGE_OCX_BROKERS` 에 있어 HTS 로그인(OCX) 경로가 따로 있고, 그 경로는
 * 이번에 재지 않았다. 재지 않은 것을 「안 된다」고 적지 않는다(§178).
 *
 * `openapi.` 호스트가 생기거나 주소가 바뀌면 이 목록에서 **빼야** 한다.
 */
export const OPENAPI_HOST_MISSING_BROKER_IDS: readonly string[] = ['samsung', 'mirae'] as const

/** 앱키(OpenAPI) 를 못 고르게 한 증권사에 붙는 사유 (없으면 null — 아무 말도 하지 않는다) */
export interface LoginMethodNotice {
  icon: string
  label: string
  text: string
}

export function loginMethodNotice(
  brokerId: string | null | undefined,
  assetClass: AssetClass | '' | null | undefined,
): LoginMethodNotice | null {
  const id = (brokerId ?? '').trim().toLowerCase()
  if (assetClass !== 'stock') return null
  if (!OPENAPI_HOST_MISSING_BROKER_IDS.includes(id)) return null
  return {
    icon: '⛔',
    label: '이 증권사는 앱키(OpenAPI) 로 연결할 수 없습니다',
    text: '증권사가 공개한 앱키 접속 주소가 실재하지 않아, 앱키와 시크릿을 넣어도 '
        + '연결이 이름 조회 단계에서 실패합니다. HTS 로그인(OCX) 방식으로 연결해 주세요.',
  }
}

/**
 * 백엔드가 `connection_type` 을 **아예 읽지 않는** 브로커 id (2026-09-10 · BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)
 *
 * ★이 목록을 늘리지 마라★ 「백엔드가 `connection_type` 을 읽지 않는 것」을 소스에서
 * 확인한 id 만 적는다(`unified_registry.py` — `bt == "mock"` 을 `connection_type`
 * 갈래보다 **먼저** 처리한다). 방식이 실제로 갈리면 여기서 뺀다.
 * (폰 쪽 같은 규약: `alpha-mobile/src/lib/loginMethodHost.ts` `CONNECTION_TYPE_MOOT_BROKER_IDS`)
 */
export const CONNECTION_TYPE_MOOT_BROKER_IDS: readonly string[] = ['mock'] as const

/**
 * 이 조합에서 「로그인 방식」을 **물어볼 이유가 있는가**.
 *
 * 화면은 이것이 `true` 면 라디오를 아예 그리지 않는다 — 고를 것이 하나뿐인데
 * 물어보면, 고객은 자기가 고른 것이 무언가를 바꾼다고 읽는다. 실제로 종전에는
 * 🔌 HTS(OCX) 를 눌러 「영웅문 설치 + Bridge 가동」 안내를 읽게 됐다.
 * ★「방식이 하나뿐이면 숨긴다」로 넓히지 않는다★ 삼성·미래에셋도 `['ocx']` 하나지만
 * 그쪽은 **왜 하나뿐인지**를 `loginMethodNotice` 로 말해 줘야 하는 자리다(§178).
 */
export function loginMethodIsMoot(
  brokerId: string | null | undefined,
  assetClass: AssetClass | '' | null | undefined,
): boolean {
  return assetClass === 'stock'
    && CONNECTION_TYPE_MOOT_BROKER_IDS.includes((brokerId ?? '').trim().toLowerCase())
}

/** 거래소가 지원하는 로그인 방식 목록 (국내주식만 OpenAPI/OCX 2종, 그 외는 API 키 1종) */
export function loginMethodsForBroker(brokerId: string, assetClass: AssetClass): LoginMethodId[] {
  if (assetClass === 'stock') {
    // 백엔드가 `connection_type` 을 아예 읽지 않는 곳 — 고를 것이 없으므로 한 벌만 준다.
    // 서버가 받는 기본값 그대로라 저장되는 값도 달라지지 않는다.
    if (loginMethodIsMoot(brokerId, assetClass)) return ['openapi']
    // 앱키 주소가 실재하지 않는 곳은 그 방식을 아예 내주지 않는다
    // (`OPENAPI_HOST_MISSING_BROKER_IDS` 참고 — 넣어 봐야 벽이다).
    return OPENAPI_HOST_MISSING_BROKER_IDS.includes((brokerId ?? '').trim().toLowerCase())
      ? ['ocx']
      : ['openapi', 'ocx']
  }
  // 국내 선물옵션(KIS) — 국내주식과 동일한 OpenAPI 앱키 방식(단, OCX 미지원 · 선물옵션 계좌).
  // ⚠️ 앱키에 '선물옵션' 권한이 있어야 하며, 실주문은 실키 검증 후 가능(현재 미검증).
  if (assetClass === 'kr_futures' || assetClass === 'kr_options') return ['openapi']
  return ['apikey']
}

/** 어떤 소분류에서 시작하는 브로커인지 역추적 (기존 인스턴스 편집/기본값용) */
export function subForAssetClass(assetClass: AssetClass): { category: Category; sub: SubCategory } | null {
  for (const c of CATEGORIES) {
    for (const s of c.subs) {
      if (s.assetClasses.includes(assetClass)) return { category: c, sub: s }
    }
  }
  return null
}
