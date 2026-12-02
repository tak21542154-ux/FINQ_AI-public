/**
 * leverageEntryNote — 폰 전략 등록 폼의 **「이 자산군은 증거금(레버리지) 거래다」** 한 줄 (순수)
 *
 * ★왜 생겼나(2026-10-16 · §178 · 추측 0건 · 소스로 셌다)★
 * PC 가 이 고지를 2026-10-16 에 세웠고(`377528534` · 조각 `ᵈʳᵛ-ˡᵛʳᵍᵉⁿᵗ`), 그
 * 조각이 ㊁ 에 「★폰은 다음 조각이다★ — 집기 전에 ⟪폰 등록 폼이 자산군 고지를
 * 세우는 자리가 있는가⟫ 부터 세라」 를 남겼다. ★세었다★ ::
 *   · 자리는 ⟪있다⟫ — `app/scheduled-new.tsx:1829` 의 `noOrderNotice` 상자가
 *     ⟪폼을 채우기 전에 자산군 사실을 먼저 말하는⟫ 그 자리다(노랑 한 벌).
 *     ⟹ ★없는 자리를 새로 만들지 않았다★(두 기기가 다른 꼴이 되는 것을 피했다 —
 *     앞 조각 `ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵖʰⁿ` 의 규율).
 *   · 그런데 그리는 자리는 ⟪0곳⟫ 이었다 — `git grep -n "강제청산\|증거금" --
 *     alpha-mobile/app/scheduled-new.tsx` ⇒ ★0건★ 이고 「레버리지」 1건은
 *     ⟪국내주식 신용융자 토글⟫ 의 말이라 이 자산군과 무관하다.
 *   ⟹ 폰만 쓰는 고객은 ⟪가입 전 랜딩에서는 읽었던 경고⟫(`trial.php:1418` ·
 *     서버 `trial.py:243` `_RULE_WARN_TEXT['leverage']`)를 정작 돈을 거는
 *     화면에서 끝까지 못 봤다.
 *
 * ★그냥 「조용했다」 가 아니다 — 엔진이 그 위험을 ⟪모른다⟫★
 * `grep -n "leverage\|liquidat" app/engine/scheduled_strategy_engine.py` → **0건**.
 * 엔진의 하방 보호는 ⟪손절선⟫ 하나인데, 증거금 거래에서는 거래소가 유지증거금
 * (`MARKETS['futures'].maintenance_margin_rate` = 0.4%)을 먼저 보고 ★손절선에
 * 닿기 전에 강제청산★ 할 수 있다. 그러면 고객이 적은 손절선은 한 번도 안 쓰인다.
 *
 * ★★PC 와 ⟪글자를 공유하지 않는다⟫ — 두 가지가 다르다(§178 · 재서 적는다)★★
 * ⑴ ★이름표가 다르다★ PC 는 `futures` 를 「글로벌 선물」 로 부르고, ★이 화면은
 *    「코인 선물」★ 이다(`assetClassLabel.ASSET_CLASS_NAMES` — 바로 위 계좌
 *    고르기 줄이 그 표로 같은 계좌를 그렇게 적는다). PC 글자를 베끼면 한 화면이
 *    같은 계좌를 두 이름으로 부른다 ⇒ ★이 화면의 표를 그대로 쓴다★.
 * ⑵ ★PC 가 가리키는 자리가 폰에 ⟪없다⟫★ PC 문장은 「배수는 [코인 선물] 주문
 *    화면에서 계좌에 설정한 값입니다」 인데, 폰에는 그 화면이 0곳이다
 *    (`git grep -n "futures/leverage" -- alpha-mobile` ⇒ 0건). 그대로 베끼면
 *    ⟪가리킬 자리가 없는 안내⟫ 가 된다 — 앞 조각 `ᵈʳᵛ-ʰˢᵐⁿᵒʳᵈᵐᵒᵛ` 가 같은
 *    사정으로 ⟪고치는 법만⟫ 이 화면의 것으로 바꿔 적은 그 규율이다.
 *    ⟹ 폰은 ⟪이 폼에 그 칸이 없고 거래소 계좌 설정값이 쓰인다⟫ 는 사실만 적는다
 *    (엔진이 배수를 한 번도 안 보내므로 거래소 설정값이 그대로 쓰인다 — 위 0건).
 *
 * ★배수를 숫자로 적지 않는다(§178)★ 서버 `MARKETS['futures'].leverage` 의 3.0 은
 * ⟪무료체험 모의투자 계좌⟫ 값이고 실계좌 배수는 고객이 거래소에 설정한 값이다 ⇒
 * ★어느 한 수도 단정하지 않는다★. 시험이 `not.toMatch(/\d+\s*배/)` 로 잠근다.
 *
 * ★`kr_futures`·`kr_options` 는 넣지 않았다★ ⑴ 서버 `MARKETS` 에 그 둘의
 * `leverage` 가 아예 없고(지어내지 않는다) ⑵ 그 둘은 주문이 증권사로 나가지도
 * 않아 이 화면이 이미 `noOrderNotice` 로 그 사실을 따로 말한다.
 * 서버가 레버리지를 싣는 자산군을 늘리면 아래 상수에 같이 더하라.
 */
import { assetClassLabelOrNull } from './assetClassLabel';

/** 서버 `MARKETS` 가 `leverage > 1` 로 싣는 자산군. 지금은 선물 하나다. */
export const LEVERAGED_ASSET_CLASSES = ['futures'] as const;

/** 이 자산군이 증거금(레버리지) 거래인가. 모르는 값은 ★참이 아니다★(§178). */
export function leveragedAssetClass(assetClass: string | null | undefined): boolean {
  const id = (assetClass ?? '').trim().toLowerCase();
  if (!id) return false;
  return (LEVERAGED_ASSET_CLASSES as readonly string[]).includes(id);
}

/**
 * 등록 전에 그 자리에서 읽을 한 줄. 레버리지 자산군이 아니면 `null`(0픽셀).
 *
 * ★`**` 를 쓰지 않는다★ 이 화면에는 `splitBoldParts` 배선이 0곳이라(그 함수는
 * `app/marketplace-detail.tsx` 한 화면만 쓴다) 표식을 적으면 ⟪별표가 그대로
 * 보인다⟫. 형제 고지들(`exitMinOrderNote` 등)과 같이 ⟪맨글자⟫ 로 둔다.
 */
export function leverageEntryNote(assetClass: string | null | undefined): string | null {
  if (!leveragedAssetClass(assetClass)) return null;
  const label = assetClassLabelOrNull(assetClass) ?? '이 자산군';
  return (
    `${label}은 증거금(레버리지) 거래입니다 — 손익이 투입금보다 크게 움직이고, ` +
    `손절선에 닿기 전에 거래소가 강제청산할 수 있습니다. ` +
    `배수를 정하는 칸은 이 폼에 없습니다 — 거래소 계좌에 설정된 값이 그대로 쓰입니다.`
  );
}
