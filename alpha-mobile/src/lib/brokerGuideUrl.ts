/**
 * brokerGuideUrl — 고른 증권사·거래소의 **API 키 발급 페이지** 한 벌 (순수)
 *
 * ★2026-09-16 실측(BACKLOG ㋐ 대조 회차) — 추측 0건, 양쪽 소스로 셌다★
 *
 * PC 는 고객이 고른 곳의 발급 페이지를 **거래소별로** 알려 준다
 * (`alpha-desktop/src/lib/brokerCatalog.ts` `BROKER_GUIDE_URL` — 24곳).
 * 그런데 폰의 「인스턴스 추가」 화면에는 그런 표가 **0건**이었다. 대신
 * 어느 곳을 골랐든 늘 같은 안내 다섯 줄이 나갔다(`app/instance-add.tsx:504`):
 *
 *     • 키움: openapi.kiwoom.com → OpenAPI+ 신청
 *     • 한투: apiportal.koreainvestment.com → KIS REST
 *     • 이베스트/LS: xingAPI
 *     • 업비트: 마이페이지 → Open API
 *     • Binance/Bybit/OKX: Account → API Management
 *
 * 폰이 고르게 하는 곳은 **스물셋**인데 그중 이름이 적힌 것은 위 다섯 줄이 덮는
 * 여덟 곳뿐이다. 나머지 — 삼성증권 · 미래에셋증권 · DB증권 · 빗썸 · 코인원 ·
 * 탭비트 · 한국투자 해외주식 · Alpaca · Coinbase · Kraken · KuCoin · 현물 셋 —
 * 을 고른 고객은 **어디로 가야 키를 받는지 화면에서 알 수 없었다.** 게다가 그
 * 다섯 줄은 글자일 뿐이라 **누를 수도 없다**(폰에서 주소를 손으로 옮겨 적어야 했다).
 *
 * 값은 **PC 표에서 그대로 옮겼다** — 같은 곳을 두 앱이 다른 데로 보내면 안 된다.
 * 새 거래소가 `BROKERS` 에 들어오면 아래 테스트가 「발급 페이지가 없다」고 깨진다.
 */

import { BROKERS } from '../api/client';
import { brokerLabel } from './brokerLabel';

/**
 * 거래소별 API 키 발급 페이지.
 * ★PC `brokerCatalog.ts` 의 `BROKER_GUIDE_URL` 과 같은 값이다★ 지어낸 주소가
 * 한 건도 없다 — 옮겨 적기만 했다(§178).
 */
export const BROKER_GUIDE_URL: Record<string, string> = {
  // 국내주식
  kiwoom: 'https://openapi.kiwoom.com/',
  korea: 'https://apiportal.koreainvestment.com/',
  ebest: 'https://openapi.ls-sec.co.kr/',
  samsung: 'https://www.samsungpop.com/',
  mirae: 'https://securities.miraeasset.com/',
  // 2026-09-16 실측: 옛 값 `openapi.db-fi.com` 은 인증서 호스트 불일치라 브라우저가
  // 경고를 낸다. 아래는 그날 직접 열어 확인한 진짜 개발자 포털이다(200 ·
  // 제목 「DB증권 OPEN API」 · PC 와 같은 값).
  db: 'https://openapi.dbsec.co.kr/about-openapi',
  // 해외주식
  kis_us: 'https://apiportal.koreainvestment.com/',
  alpaca: 'https://alpaca.markets/',
  // 코인 — 국내
  upbit: 'https://upbit.com/mypage/open_api_management',
  // 2026-09-16 실측: 옛 값 `/openapi` 는 **404**, `/api-keys` 는 `coinone.co.kr/404` 로
  // 보내진다. 아래 둘은 그날 직접 열어 확인한 값이다(PC 와 같은 값).
  bithumb: 'https://www.bithumb.com/react/api-support/management-api',
  coinone: 'https://coinone.co.kr/mypage/api',
  // 코인 — 선물/무기한
  binance: 'https://www.binance.com/en/my/settings/api-management',
  bybit: 'https://www.bybit.com/app/user/api-management',
  okx: 'https://www.okx.com/account/my-api',
  tapbit: 'https://www.tapbit.com/',
  // 코인 — 현물
  binance_spot: 'https://www.binance.com/en/my/settings/api-management',
  bybit_spot: 'https://www.bybit.com/app/user/api-management',
  okx_spot: 'https://www.okx.com/account/my-api',
  coinbase: 'https://www.coinbase.com/settings/api',
  kraken: 'https://www.kraken.com/u/security/api',
  kucoin: 'https://www.kucoin.com/account/api',
};

/**
 * 발급 페이지가 **없는 것이 맞는** id 와 그 사유.
 * ★「빠뜨린 것」과 「없는 것이 맞는 것」을 갈라 적는다★ 아래 테스트가 이 둘
 * 중 하나에 반드시 들어가게 못박으므로, 새 거래소를 빠뜨리면 그때 깨진다.
 */
export const NO_GUIDE_REASON: Record<string, string> = {
  mock: '모의투자는 연결 키가 필요 없습니다.',
  nxt: '넥스트레이드(NXT)는 증권사가 아니라 대체거래소(ATS)라 키를 발급하지 않습니다.',
};

export interface BrokerGuide {
  /** 열 주소 */
  url: string;
  /** 고객이 «어디로 가는지» 보고 누르게 — 주소의 호스트만 */
  host: string;
  /** 누를 줄에 적을 말 */
  label: string;
}

/** 주소에서 호스트만 뽑는다(Hermes 의 URL 구현에 기대지 않는다). */
function hostOf(url: string): string {
  const m = /^https?:\/\/([^/?#]+)/i.exec(url);
  return m ? m[1] : url;
}

/**
 * 고른 거래소의 발급 페이지. 없으면 `null` —
 * **없는 주소를 지어내지 않는다**(§178).
 */
export function brokerGuide(brokerId: string | null | undefined): BrokerGuide | null {
  if (!brokerId) return null;
  const url = BROKER_GUIDE_URL[brokerId];
  if (!url) return null;
  return { url, host: hostOf(url), label: `${brokerLabel(brokerId)} 키 발급 페이지 열기` };
}

// ── 고른 곳의 «절차» 한 줄 ────────────────────────────────────────────────────
/**
 * 종전 「인스턴스 추가」 화면은 **어느 곳을 골랐든** 아래 다섯 줄을 한꺼번에
 * 내보냈다(`app/instance-add.tsx`). 삼성증권·미래에셋·DB증권·빗썸·코인원·
 * 탭비트·Alpaca·Coinbase·Kraken·KuCoin … 을 고른 고객은 **자기와 상관없는**
 * 다섯 줄을 먼저 읽고, 거기 자기 증권사가 없으니 「연동이 안 되나」 하고
 * 되묻는 자리였다(BACKLOG ㋐-2ᵇᶜ).
 *
 * ★글자는 한 자도 바꾸지 않고 그대로 옮겨 적었다 — 지어낸 절차가 0건이다(§178).★
 * 스물한 벌의 절차 문구를 새로 쓰는 일(㋐-2ᵇᶜ 가 막힌 이유)은 하지 않는다.
 * 여기 없는 곳은 **절차 줄이 없는 것이 맞다** — 그 대신 `brokerGuide()` 가
 * 돌려주는 «발급 페이지 열기» 를 누르면 된다.
 */
export const GUIDE_STEP_LINES: readonly string[] = [
  '키움: openapi.kiwoom.com → OpenAPI+ 신청',
  '한투: apiportal.koreainvestment.com → KIS REST',
  '이베스트/LS: xingAPI',
  '업비트: 마이페이지 → Open API',
  'Binance/Bybit/OKX: Account → API Management',
];

/**
 * 거래소 id → 위 다섯 줄 중 그 곳을 가리키는 줄.
 * `kis_us`·`kis` 는 한투(한국투자증권)의 같은 포털이라 한투 줄을 함께 쓴다 —
 * `BROKER_GUIDE_URL` 의 주소도 셋이 같은 `apiportal.koreainvestment.com` 이다.
 * 현물(`*_spot`)은 같은 거래소의 같은 API 관리 화면이라 같은 줄을 쓴다.
 */
const GUIDE_STEP: Record<string, string> = {
  kiwoom: GUIDE_STEP_LINES[0],
  korea: GUIDE_STEP_LINES[1],
  kis_us: GUIDE_STEP_LINES[1],
  kis: GUIDE_STEP_LINES[1],
  ebest: GUIDE_STEP_LINES[2],
  upbit: GUIDE_STEP_LINES[3],
  binance: GUIDE_STEP_LINES[4],
  binance_spot: GUIDE_STEP_LINES[4],
  bybit: GUIDE_STEP_LINES[4],
  bybit_spot: GUIDE_STEP_LINES[4],
  okx: GUIDE_STEP_LINES[4],
  okx_spot: GUIDE_STEP_LINES[4],
};

/**
 * 고른 곳의 절차 한 줄. 없으면 `null` — **지어내지 않는다**(§178).
 * 고른 것이 없으면(`null`) 도 `null` 이다: 그때는 화면이 다섯 줄을 그대로 낸다.
 */
export function brokerGuideStep(brokerId: string | null | undefined): string | null {
  if (!brokerId) return null;
  return GUIDE_STEP[brokerId] ?? null;
}
