/**
 * leverageEntryNote — 전략 등록 폼의 **「이 자산군은 증거금(레버리지) 거래다」** 한 줄 (순수)
 *
 * ★왜 생겼나(2026-10-16 · §178 · 추측 0건 · 소스로 셌다)★
 * 공개 체험 화면(`_homepage_cafe24/trial.php`)은 ⟪가입 전부터⟫ 레버리지를 경고한다 —
 * 백엔드 `trial.py:243` 의 `_RULE_WARN_TEXT['leverage']` 가 「레버리지 자산군 —
 * 이익도 손실도 배로 커짐」 이고, 그 화면(`trial.php:1418`)이 `rule.leverage > 1` 일 때
 * 그 줄을 세운다. 값은 서버가 `/market-rules`(`routes/public_candles.py:962`
 * `"leverage": float(cfg.get("leverage", 1.0))`)로 ⟪진작부터⟫ 내려주고 있다.
 *
 * ★그런데 ⟪실제로 돈을 거는⟫ 전략 등록 폼은 그 사실을 0글자로 두었다★
 * `grep -c 레버리지 alpha-desktop/src/components/trading/StrategyForm.tsx` → **0** ·
 * 「강제청산」·「증거금」 도 각 0건이었다(폰 `app/scheduled-new.tsx` 의 1건은
 * ⟪국내주식 신용융자 토글⟫ 의 말이라 이 자산군과 무관하다).
 * ⟹ 글로벌 선물 계좌가 활성인 고객은 ⟪가입 전 랜딩에서는 읽었던 경고⟫ 를
 * 정작 전략을 거는 화면에서는 끝까지 못 봤다.
 *
 * ★그냥 「조용했다」 가 아니다 — 엔진이 그 위험을 ⟪모른다⟫★
 * `grep -n "leverage\|liquidat" app/engine/scheduled_strategy_engine.py` → **0건** 이다.
 * 엔진이 가진 하방 보호는 ⟪손절선⟫ 하나인데, 증거금 거래에서는 거래소가
 * 유지증거금(`MARKETS['futures'].maintenance_margin_rate` = 0.4%)을 먼저 보고
 * ★손절선에 닿기 전에 강제청산★ 할 수 있다. 그러면 손절선은 한 번도 안 쓰인다.
 *
 * ★배수를 숫자로 적지 않는다(§178)★ 서버 `MARKETS['futures'].leverage` 의 3.0 은
 * ⟪무료체험 모의투자 계좌⟫ 의 값이고(그 주석이 「기본 3배 — 체험 계좌에서 10배로
 * 시작하면 대부분 첫날 청산된다」 라고 적어 두었다), 실계좌의 배수는 고객이
 * 거래소에 설정한 값이다(이 앱의 [코인 선물] 주문 화면 — `CoinOrderPanel.tsx:611`
 * → `POST /api/futures/leverage`). 둘이 다르므로 ★어느 한 수도 단정하지 않고★
 * 그 값을 정하는 자리만 가리킨다.
 *
 * ★`kr_futures`·`kr_options` 는 넣지 않았다★ 현실에서 증거금 거래인 것은 같지만
 * ⑴ 서버 `MARKETS` 에 그 둘의 `leverage` 가 ⟪아예 없다⟫(지어내지 않는다) ·
 * ⑵ 엔진이 그 둘의 주문을 ★증권사로 내보내지도 않는다★
 * (`scheduled_strategy_engine.py:3069`) — 그 사실은 이미 다른 줄이 말한다.
 * 서버가 레버리지를 싣는 자산군을 늘리면 아래 상수에 같이 더하라.
 */

/** 서버 `MARKETS` 가 `leverage > 1` 로 싣는 자산군. 지금은 글로벌 선물 하나다. */
export const LEVERAGED_ASSET_CLASSES = ['futures'] as const

/** 자산군 라벨 — 형제 `finqConditionEntryScope.ASSET_CLASS_LABEL` 과 같은 말이다. */
const LEVERAGED_LABEL: Record<string, string> = {
  futures: '글로벌 선물',
}

/** 이 자산군이 증거금(레버리지) 거래인가. */
export function leveragedAssetClass(assetClass: string | null | undefined): boolean {
  if (!assetClass) return false
  return (LEVERAGED_ASSET_CLASSES as readonly string[]).includes(assetClass)
}

/**
 * 등록 전에 그 자리에서 읽을 한 줄. 레버리지 자산군이 아니면 `null`(0픽셀).
 *
 * ★굵게 다는 자리★ 부르는 쪽(`StrategyForm`)이 `splitBoldParts` 로 `**…**` 를
 * 가르므로 형제 고지들과 같은 꼴을 쓴다 — 새 렌더 경로 0개다.
 */
export function leverageEntryNote(assetClass: string | null | undefined): string | null {
  if (!leveragedAssetClass(assetClass)) return null
  const label = LEVERAGED_LABEL[String(assetClass)] ?? '이 자산군'
  return (
    `**${label}** 은 증거금(레버리지) 거래입니다 — 손익이 투입금보다 크게 움직이고, ` +
    `**손절선에 닿기 전에 거래소가 강제청산**할 수 있습니다. ` +
    `배수는 [코인 선물] 주문 화면에서 계좌에 설정한 값입니다.`
  )
}
