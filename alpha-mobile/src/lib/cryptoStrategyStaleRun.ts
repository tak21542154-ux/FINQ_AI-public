/**
 * cryptoStrategyStaleRun — 「실행중」이라고 켜져 있는 코인 전략이 **서버에서는
 * 이미 안 돌고 있을 때**, 폰 화면이 그 사실을 말하게 한다 (순수)
 *
 * ★2026-09-10 실측(BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹²ᵃ 를 재다가 나온 자리)★ 추측 0건,
 * 백엔드 소스로 셌다.
 *
 * 코인 전략의 러너는 `CoinStrategyManager._runners` 라는 **메모리 딕셔너리**에만
 * 산다(`app/services/coin_strategy_engine.py`). 그리고 그 딕셔너리를 부팅 때
 * 되살리는 자리가 **없다** — `start_strategy()` 를 부르는 곳은 시작 라우트
 * `POST /api/crypto/strategy/{id}/start` **하나뿐**이다(grep 으로 셈).
 *
 * 그런데 [시작] 은 DB 에 흔적을 남긴다(`crypto.py`):
 *   `strategy.is_active = True` · `settings["status"] = "running"`
 *
 * 그래서 **배포·재시작이 한 번 나면** 러너는 0개인데 DB 는 그대로 「running」이다.
 * 목록 라우트는 러너가 없으면 그 DB 값을 그대로 내보냈고(`status`), `enabled` 는
 * 아예 `is_active` 다. 폰 카드는 `enabled` 하나만 보고 초록 「실행중」을 켰다 —
 * ★고객은 전략이 도는 줄 알지만 시세 폴링도, 주문도 한 건이 없다★(§178).
 *
 * 이제 서버가 **러너가 확실히 사라졌는가**를 따로 말한다
 * (`engine_lost`, `crypto.py` `CryptoStrategyOut`). 이 파일은 그 칸과
 * 「고객이 켜 둔 사실」(`enabled`)이 **어긋나는 경우만** 문장을 만든다.
 *
 * ★반대쪽으로도 거짓말하면 안 된다★ 「이 워커에 러너가 있는가」(`engine_running`)
 * 를 그대로 쓰면 안 된다 — 운영은 워커를 **둘** 띄우므로(`alpha-backend/Dockerfile`
 * `--workers 2`) [시작] 을 받은 워커와 목록을 주는 워커가 다를 수 있고, 그때는
 * **멀쩡히 도는 전략**에도 러너가 안 보인다. 그래서 서버가 «증명되는 것만»
 * True 로 주는 칸(`_engine_lost()` — 이 프로세스가 [시작] 시각보다 뒤에 떴을
 * 때만)을 쓴다. §178 은 양쪽 거짓말을 다 금지한다.
 *
 * ★모르면 말하지 않는다★ `engine_lost` 가 응답에 없으면(옛 백엔드) `null` 이
 * 오고, 그때는 `null` 을 돌려준다 — 「멈췄다」고 단정하지 않는다.
 *
 * ★고칠 길을 함께 적는다★ 이 상태는 고객이 스스로 풀 수 있다. 「실행중」을 눌러
 * 중지로 되돌리면 서버가 `is_active=False` 로 정리하고, 다시 누르면 러너가 새로
 * 뜬다(`crypto.py` stop → start). 그래서 문장이 그 두 번을 짚어 준다.
 *
 * (PC 의 같은 규약: `alpha-desktop/src/lib/deadInstanceNotice.ts` 의 ⛔ 와 같은
 *  표식을 쓴다 — 목록을 훑는 눈에 같은 뜻으로 걸려야 한다.)
 */

/** 목록을 훑을 때 눈에 걸리는 표식 — 죽은 계좌 고지와 같은 글자를 쓴다. */
export const CRYPTO_STALE_RUN_MARK = '⛔';

export interface CryptoStaleRunNotice {
  /** 줄 앞에 붙는 표식 */
  mark: string;
  /** 카드에 그대로 적는 전문 — 폰에는 툴팁이 없다. */
  text: string;
  /** 토글 버튼에 대신 적는 짧은 말. 「실행중」이라고 하면 안 된다. */
  buttonLabel: string;
}

/**
 * 켜져 있다고 그려진 전략이 실제로는 안 도는가 — 도는 경우/모르는 경우는 `null`.
 *
 * @param enabled    고객이 켜 둔 사실(DB `is_active`).
 * @param engineLost 서버가 «증명한» 러너 사라짐. 모르면 `null`.
 */
export function cryptoStrategyStaleRun(
  enabled: boolean,
  engineLost: boolean | null,
): CryptoStaleRunNotice | null {
  // 서버가 말해 주지 않았으면 아무 말도 하지 않는다(§178).
  if (engineLost === null) return null;
  // 꺼 둔 전략은 안 도는 것이 맞다 — 어긋난 것이 아니다.
  if (!enabled) return null;
  if (!engineLost) return null;

  return {
    mark: CRYPTO_STALE_RUN_MARK,
    text:
      '켜 두셨지만 지금은 돌고 있지 않습니다 — 서버가 다시 시작되면서 실행이 사라졌습니다. ' +
      '기다려도 주문이 나가지 않습니다. [멈춰 있음] 을 눌러 중지로 되돌린 뒤, 다시 눌러 시작해 주세요.',
    buttonLabel: '멈춰 있음',
  };
}

/**
 * 토글이 **성공한 직후** 그 줄의 `engineLost` 가 무엇이 되어야 하는가 (순수)
 *
 * ★2026-09-12 실측 — BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹ᵃ 를 재다가 나온 자리★
 *
 * 위 문장은 고객에게 **할 일을 시킨다** — 「[멈춰 있음] 을 눌러 중지로 되돌린 뒤,
 * 다시 눌러 시작해 주세요」. 그런데 폰은 토글이 성공하면 그 줄의 `enabled` 만
 * 뒤집고 `engineLost` 는 **받아 둔 옛 값 그대로** 두었다
 * (`app/(tabs)/crypto-home.tsx` `toggleStrategy`, 목록을 다시 안 부른다).
 *
 * 그래서 고객이 시킨 대로 두 번 눌러 전략이 **정상으로 다시 뜬 직후에도**
 * 카드는 다시 ⛔ 「멈춰 있음」을 켰다. 손익 줄도 계속 감춰진다
 * (`s.enabled && !stale && ...`). 화면을 당겨 새로 고치기 전까지 고객은
 * 같은 안내를 다시 읽고 같은 두 번을 또 누른다 — **빠져나갈 수 없는 고리**다.
 *
 * ★지어내지 않는다(§178)★ [시작] 이 200 을 돌려준 회차에 «러너가 살아 있다» 는
 * 것은 **증명된다** — 그 라우트는 성공할 때 `settings["started_at"]` 을 **지금**
 * 으로 적고(`crypto.py` `start_strategy`), 서버의 `_engine_lost()` 는 오직
 * 「이 프로세스가 뜬 시각이 [시작] 시각보다 뒤일 때」만 True 다. 살아 있는 워커는
 * 전부 그 시각보다 **앞**에 떴으므로, 어느 워커가 목록을 주더라도 `false` 다.
 * 그래서 `false` 는 우리가 아는 사실이지 낙관이 아니다.
 *
 * [중지] 쪽은 다르다 — 러너를 지웠다는 것 말고 우리가 «잰» 것이 없고, 꺼 둔 줄은
 * 위 판정이 어차피 아무 말도 안 한다. 그래서 「모름」(`null`)으로 되돌린다.
 *
 * @param wasEnabled 누르기 **전에** 켜져 있었는가(=이번에 나간 것이 [중지]인가).
 */
export function cryptoEngineLostAfterToggle(wasEnabled: boolean): boolean | null {
  return wasEnabled ? null : false;
}
