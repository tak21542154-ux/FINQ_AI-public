/**
 * cryptoToggleConfirm — 폰 코인 홈 「전략 현황」의 실행/중지 버튼을 누르기 **전에**
 * 무슨 주문이 나가는지 말한다 (순수)
 *
 * ★2026-09-10 실측(BACKLOG ᵃ⁴-①′ᵐ 이 「먼저 잴 것」이라 남긴 자리)★ 추측 0건,
 * 백엔드 소스로 셌다.
 *
 * ★잰 것 ① — 코인 전략에는 모의 경로가 **아예 없다**★
 *   `CoinStrategyManager.start_strategy()`(`app/services/coin_strategy_engine.py`)
 *   에는 `is_mock` 을 보는 자리가 **0건**이다. 시작 라우트
 *   (`POST /api/crypto/strategy/{id}/start`, `app/api/routes/crypto.py`)는
 *   `ExchangeCredential` 의 **실키**를 복호화해 실거래소 어댑터에 물린다.
 *   즉 이 버튼이 여는 것은 언제나 **실계좌**다.
 *
 * ★잰 것 ② — 그런데 폰은 **확인 한 번 없이** 그 라우트를 쳤다★
 *   `app/(tabs)/crypto-home.tsx` 의 버튼은 `onPress={() => toggleStrategy(...)}`
 *   로 곧장 `api.post` 를 불렀다. 목록을 훑다 손이 스치면 그대로 실주문이다.
 *   그리드는 **첫 틱에** 설정 가격대 전체에 매수·매도 지정가를 건다
 *   (`GridStrategy.run_cycle` — `initialized` 분기). 틱 루프는 시작 직후 뜬다.
 *
 * ★잰 것 ③ — [중지] 도 실주문이다. 그리고 유형마다 다르다★
 *   · 그리드      `GridStrategy.on_stop`  → 미체결 **전부 취소**
 *   · DCA        `DCAStrategy.on_stop`   → **로그만** 남긴다(주문 0건)
 *   · 변동성돌파  `VolatilityBreakoutStrategy.on_stop` → 보유분 **시장가 매도**
 *   · 모멘텀      `MomentumCoinStrategy.on_stop`       → 보유분 **시장가 매도**
 *   넷을 한 문장으로 뭉치면 셋 중 둘에게 거짓이 된다(§178).
 *
 * ★잰 것 ④ — 러너가 사라진 줄은 중지해도 주문이 안 나간다★
 *   `stop_strategy()` 는 `_runners` 에 없으면 `on_stop` 을 부르지 않고 `None` 을
 *   돌려준다. 그 회차의 라우트는 상태만 「중지됨」으로 적는다(조각 `d0a515974`).
 *   그래서 `engineLost === true` 인 줄에 「매도합니다」라고 하면 거짓이다.
 *
 * ★없는 사실을 지어내지 않는다★ 유형을 못 알아본 줄(`unknown`)에는 유형별 문장을
 * 붙이지 않고 **모른다고 적는다.** `symbol` 이 빈 문자열이면 종목을 말하지 않는다.
 *
 * ★2026-09-10 추가 실측(BACKLOG ᵃ⁴-①′ᵐ¹ᶜ — 「거래소 칸이 있는지 세지 않았다」)★
 *   **있다.** `CryptoStrategyOut.exchange`(`app/api/routes/crypto.py`)가
 *   `settings.get("coinExchange", "upbit")` 를 그대로 실어 보낸다. 그리고 시작
 *   라우트가 실키를 찾을 때 쓰는 값이 **바로 그 칸**이다 —
 *   `_get_user_exchange_cred(db, user.id, exchange)` · 없으면
 *   `400 {exchange} API KEY 미등록`. 즉 이 확인창이 「어느 계좌냐」고 물으면
 *   답은 이 칸 하나로 정해진다. 그런데 폰 파서가 그 칸을 **버리고 있었다**
 *   (`cryptoStrategyList.ts` — 이번에 함께 실어 온다).
 *   이름은 새로 만들지 않는다 — 폰이 이미 쓰는 `brokerLabel()` 한 벌
 *   (`BROKERS` 의 `upbit`=업비트 · `bithumb`=빗썸 · `coinone`=코인원)을 그대로 쓴다.
 *   모르는 코드는 `brokerLabel` 이 **지어내지 않고** 코드 그대로 돌려주므로,
 *   그 회차에는 코드가 적힌다(§178 — 「업비트겠지」로 메우지 않는다).
 *
 * ★이 파일은 주문 경로를 0줄도 건드리지 않는다★ 백엔드·어댑터·`_LIVE_ORDER_ENABLED`
 * 는 그대로다. 여기서 하는 일은 **누르기 전에 사실을 적는 것** 하나뿐이다.
 */

import type { CryptoStrategyType } from './cryptoStrategyList';
import { brokerLabel } from './brokerLabel';

export interface CryptoToggleConfirm {
  /** Alert 제목 — 무슨 일이 벌어지는지 한 줄로. */
  title: string;
  /** Alert 본문 전문. 폰에는 툴팁이 없으니 여기 다 적는다. */
  body: string;
  /** 진행 버튼 글자 */
  confirmLabel: string;
  /** 물러나는 버튼 글자 */
  cancelLabel: string;
}

export const CRYPTO_TOGGLE_CANCEL_LABEL = '취소';

/** 시작할 때 유형마다 실제로 나가는 주문. 모르는 유형은 `null` — 지어내지 않는다. */
const START_BY_TYPE: Record<CryptoStrategyType, string | null> = {
  grid: '시작 직후 설정하신 가격대에 매수·매도 지정가 주문이 한꺼번에 걸립니다.',
  dca: '설정하신 주기·시각이 되면 자동으로 매수 주문이 나갑니다.',
  breakout: '돌파 조건이 맞으면 자동으로 매수·매도 주문이 나갑니다.',
  momentum: '지표 조건이 맞으면 자동으로 매수·매도 주문이 나갑니다.',
  unknown: null,
};

/**
 * 중지할 때 유형마다 실제로 나가는 주문(위 실측 ③). 모르는 유형은 `null`.
 * `text` 가 **어느 계좌인지**(`account`)를 받는 것은 그 주문이 나가는 곳이
 * 거래소마다 다르기 때문이다 — 실측 ⑤ 참고.
 */
const STOP_BY_TYPE: Record<
  CryptoStrategyType,
  { title: string; text: (account: string) => string } | null
> = {
  grid: {
    title: '미체결 주문을 취소합니다',
    text: (a) =>
      `중지하면 ${a}에 아직 체결되지 않은 주문을 전부 취소합니다. 이미 체결된 물량은 그대로 남습니다.`,
  },
  dca: {
    title: '전략을 중지합니다',
    // 이 갈래만 주문이 0건이다 — 계좌를 적을 자리가 없다(없는 주문을 있는 것처럼 쓰지 않는다).
    text: () => '중지해도 주문은 나가지 않습니다. 이미 매수한 물량은 그대로 남습니다.',
  },
  breakout: {
    title: '보유 물량을 시장가로 매도합니다',
    text: (a) => `중지하면 이 전략이 ${a}에서 보유 중인 물량을 시장가로 전부 매도합니다.`,
  },
  momentum: {
    title: '보유 물량을 시장가로 매도합니다',
    text: (a) => `중지하면 이 전략이 ${a}에서 보유 중인 물량을 시장가로 전부 매도합니다.`,
  },
  unknown: null,
};

/**
 * 「어느 계좌에 주문이 나가는가」를 한 마디로.
 *
 * ★코인 전략은 **언제나 실계좌**다★(위 실측 ①) — 그래서 「실계좌」는 거래소를
 * 알든 모르든 늘 적는다. 거래소를 알면 그 앞에 이름을 붙인다.
 * ★모르면 지어내지 않는다(§178)★ 서버가 `exchange` 를 안 주면(빈 문자열) 거래소를
 * 말하지 않고 「실계좌」로만 적는다. `brokerLabel` 이 모르는 코드는 코드 그대로
 * 돌려주므로, 그 회차에는 코드가 적힌다 — 틀린 이름을 적는 것보다 낫다.
 */
export function cryptoAccountPhrase(exchange?: string | null): string {
  const ex = (exchange ?? '').trim();
  if (!ex) return '실계좌';
  return `${brokerLabel(ex)} 실계좌`;
}

function nameLine(name: string, symbol: string): string {
  const s = (symbol ?? '').trim();
  const n = (name ?? '').trim();
  const who = n ? `「${n}」` : '이 전략';
  return s ? `${who} · ${s}` : who;
}

/**
 * 실행/중지 버튼을 누르기 전에 띄울 확인 문구.
 *
 * @param enabled    지금 켜져 있는가. 켜져 있으면 **중지**, 아니면 **시작**이다
 *                   (`strategyToggleUrl` 과 같은 규약).
 * @param type       화면 유형 키. 모르면 `'unknown'`.
 * @param name       전략 이름.
 * @param symbol     종목(마켓). 없으면 빈 문자열.
 * @param engineLost 서버가 «증명한» 러너 사라짐. 모르면 `null`.
 * @param exchange   거래소 코드(`upbit`·`bithumb`·`coinone`…). 서버의
 *                   `CryptoStrategyOut.exchange` 를 그대로 넣는다. 없거나 빈
 *                   값이면 거래소를 말하지 않는다(§178).
 */
export function cryptoToggleConfirm(args: {
  enabled: boolean;
  type: CryptoStrategyType;
  name: string;
  symbol: string;
  engineLost?: boolean | null;
  exchange?: string | null;
}): CryptoToggleConfirm {
  const head = nameLine(args.name, args.symbol);
  // 「어느 계좌에 나가는가」는 한 자리에서만 만든다 — 시작·중지 문장이 갈리지 않게.
  const account = cryptoAccountPhrase(args.exchange);
  const ex = (args.exchange ?? '').trim();
  const keyOwner = ex ? `${brokerLabel(ex)} API 키` : '거래소 API 키';

  if (!args.enabled) {
    const detail = START_BY_TYPE[args.type] ?? START_BY_TYPE.unknown;
    const lines = [
      `${head} 을(를) 시작합니다.`,
      '',
      `이 전략에는 모의 실행 경로가 없습니다 — 회원님이 등록하신 ${keyOwner}로 ` +
        `${account}에 실제 주문이 나갑니다.`,
    ];
    if (detail) lines.push(detail);
    else lines.push('앱이 이 전략의 유형을 알아보지 못해, 어떤 주문이 언제 나가는지는 말씀드릴 수 없습니다.');
    return {
      title: `${account}에 실제 주문이 나갑니다`,
      body: lines.join('\n'),
      confirmLabel: '시작',
      cancelLabel: CRYPTO_TOGGLE_CANCEL_LABEL,
    };
  }

  // ── 중지 ────────────────────────────────────────────────────────────────
  if (args.engineLost === true) {
    return {
      title: '전략을 중지합니다',
      body:
        `${head} 을(를) 중지합니다.\n\n` +
        '이 전략은 서버에서 도는 실행이 이미 없습니다 — 중지해도 주문은 나가지 않고, ' +
        '표시만 「중지」로 바뀝니다.',
      confirmLabel: '중지',
      cancelLabel: CRYPTO_TOGGLE_CANCEL_LABEL,
    };
  }

  const stop = STOP_BY_TYPE[args.type];
  return {
    title: stop ? stop.title : '전략을 중지합니다',
    body:
      `${head} 을(를) 중지합니다.\n\n` +
      (stop
        ? stop.text(account)
        : '앱이 이 전략의 유형을 알아보지 못해, 중지할 때 어떤 주문이 나가는지는 말씀드릴 수 없습니다.'),
    confirmLabel: '중지',
    cancelLabel: CRYPTO_TOGGLE_CANCEL_LABEL,
  };
}
