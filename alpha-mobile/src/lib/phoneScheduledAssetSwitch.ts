/**
 * phoneScheduledAssetSwitch — 폰 「예약 매매」 등록 폼(`app/scheduled-new.tsx`)에서
 * **계좌를 바꿨을 때** 이미 적혀 있던 ★돈 칸 둘★ 중 «뜻이 달라진 것» 을 가려내고,
 * 왜 비웠는지 한 줄로 말한다 (순수 · 폰).
 *
 * ★고객이 겪던 것 (2026-10-02 · 폰 소스로 셌다 · 추측 0건)★
 *   이 화면은 PC 와 달리 계좌를 **고객이 직접 누른다**(`:1144` `setInstanceId(i.id)`).
 *   자산군은 그 계좌에서 나온다(`:346` `selected?.asset_class ?? 'stock'`). 그런데
 *   자산군이 바뀔 때 도는 것은 **두 벌뿐**이었다 ::
 *     ⑴ `:575` `setEntrySizeType(sizeTypeForAsset(assetClass))` — ★단위 라벨만★ 바꾼다
 *     ⑵ `:593` 마켓 복제 프리필 — `sizePayloadRef` 가 있고 고객이 손대지 않은
 *        회에만 돈다(`sizeTouchedRef`). 손으로 적은 고객·마켓에서 안 온 고객에게는
 *        ★0건★ 이다.
 *   ⇒ ‹진입 가격›(`entryValue`)·‹진입 사이즈›(`entrySizeValue`) 의 **숫자는 그대로
 *   남고 옆 단위만 바뀌었다.**
 *
 * ★두 칸 다 조용히 실패하지 않는다 — 더 나쁘게 실패한다★
 *   · ‹진입 가격› : 국내주식 계좌에서 `70000`(삼성전자)을 적어 두고 해외주식 계좌로
 *     바꾸면 AAPL(약 $185)은 **언제나 그 아래**라 「가격이하」가 즉시 참이 돼
 *     시장가처럼 체결된다(`entryPriceUnit.ts` 머리주석이 같은 사실을 적어 둔다).
 *   · ‹진입 사이즈› : 이 칸은 ★비어 있지도 않다★ — 폼이 `100000` 을 미리 채운다
 *     (`:125 DEFAULT_ENTRY_SIZE`). 즉 **아무것도 안 친 고객**이 해외주식 계좌로
 *     바꾸면 그 숫자가 `$100,000`(≈1.4억원)이 되고, 국내 선물 계좌로 바꾸면
 *     단위가 「계약」 이라 `100,000계약` 이 된다.
 *
 * ★placeholder 로는 못 막는다★ placeholder 는 칸이 **빈 회에만** 보인다 — 이 경로는
 *   프리필된 값·고객이 타자한 값 **위**를 지나간다.
 * ★서버도 안 막는다 — 세었다★ 폼은 `asset_class` 를 고른 계좌에서 그대로 뽑아 보내고,
 *   백엔드는 그 값과 사이즈 **단위**의 정합만 본다(`us_stock`/`spot`/`futures` 가
 *   `krw` 를 거절하는 가드) — ★숫자의 자릿수★ 를 보는 검사는 0건이다.
 *
 * ★종목 두 칸은 이 조각이 손대지 않는다 — 까닭이 있다★ ‹종목 코드›·‹종목명› 은
 *   이 화면이 **등록 전에 대조해서 사유를 낸다**(`symCheck`·`symCheckFail`) — 즉
 *   고객에게 **말하고** 실패한다. 위 두 돈 칸만 아무 말 없이 지나간다. PC 는 네 칸을
 *   한꺼번에 봤지만(`alpha-desktop/src/lib/scheduledAssetSwitch.ts`) 그 판정은 종목
 *   코드 형식표(`webhookAssetSwitch`)에 기대고 있고 폰에는 그 표가 0건이다 —
 *   표를 지어내지 않는다(§178). 남은 두 칸은 BACKLOG 조각으로 남긴다.
 *
 * ★새 표를 짓지 않는다 — 폰이 이미 쓰는 두 벌에 되묻는다★
 *   · 가격의 뜻 : `entryPriceUnit(ac)` (원 · USD($) · USDT · pt) — 이 폼의 가격 칸이
 *     옆에 찍는 그 단위 그대로다(`:1314` 주석).
 *   · 사이즈의 뜻 : `sizeUnitText(sizeTypeForAsset(ac), ac)` — 이 폼의 사이즈 칸이
 *     옆에 찍는 그 단위 그대로다(`:1457`).
 *   ⇒ 「고객이 읽는 단위가 달라졌는가」 가 곧 「비울 것인가」 다. 자산군이 늘어도
 *     이 함수를 고칠 일이 없다.
 * ★안내 문장은 PC 와 ★글자 그대로★ 같다★ `alpha-desktop/src/lib/webhookAssetSwitch.ts`
 *   의 `assetSwitchNotice` 를 그대로 옮겼다 — 같은 일을 PC 와 폰이 다르게 말하면
 *   고객이 두 화면을 같은 제품으로 읽지 못한다.
 */
import { assetClassLabelOrNull } from './assetClassLabel';
import { entryPriceUnit, entryValueIsPrice } from './entryPriceUnit';
import { sizeTypeForAsset } from './marketplaceSizePrefill';
import { sizeUnitText } from './sizeUnitText';

/** 계좌를 바꾸는 순간 폼이 들고 있던 ★돈 칸 둘★ 의 값. */
export interface PhoneScheduledTypedValues {
  /** ‹진입 가격› — `entryValue`. 진입 조건에 따라 RSI 임계·MA 기간일 수도 있다. */
  entryValue: string;
  /** ‹진입 사이즈› — `entrySizeValue`. 폼이 `100000` 을 미리 채운다. */
  entrySize: string;
}

export interface PhoneScheduledAssetSwitchPlan {
  clearEntryValue: boolean;
  clearEntrySize: boolean;
  /** 왜 비웠는지 — ★비운 칸이 0개면 `null`★ (아무 일도 안 했는데 말하지 않는다). */
  notice: string | null;
}

const NOTHING: PhoneScheduledAssetSwitchPlan = {
  clearEntryValue: false,
  clearEntrySize: false,
  notice: null,
};

/**
 * 안내문에 적을 칸 이름 — ★이 폼이 **제 입으로 이미 쓰는 말** 그대로다★
 *   「진입 가격」   = `:1312` 의 폴백 글자 · `ENTRY_TYPES` 의 `valueLabel` 이 없을 때
 *   「진입 사이즈」 = `<Text style={styles.label}>진입 사이즈 *</Text>`(`:1430`) ·
 *                    `Alert.alert('사이즈 누락', '진입 사이즈를 입력하세요.')`(`:845`)
 */
export const PHONE_SCHEDULED_SWITCH_FIELD_LABEL = {
  entryValue: '진입 가격',
  entrySize: '진입 사이즈',
} as const;

/** 그 자산군에서 ‹진입 사이즈› 가 **무엇을 세는지** — 폼의 단위 뱃지와 같은 한 벌. */
function sizeUnitOf(assetClass: string): string {
  return sizeUnitText(sizeTypeForAsset(assetClass), assetClass);
}

/**
 * 계좌(자산군)가 `from` → `to` 로 바뀔 때 무엇을 비우고 무엇을 말할 것인가.
 *
 * 같은 자산군 계좌끼리 옮기는 회에는 ★한 칸도 비우지 않는다★ · 이름을 모르는
 * 자산군에서도 ★한 칸도 비우지 않는다★(§178 — 고객이 적은 값을 추측으로 날리지 않는다).
 * 빈 칸은 비울 것이 없으므로 **그 이름이 안내에도 안 적힌다**.
 */
export function phoneScheduledAssetSwitchPlan(
  from: string | null | undefined,
  to: string | null | undefined,
  entryType: string | null | undefined,
  typed: PhoneScheduledTypedValues,
): PhoneScheduledAssetSwitchPlan {
  const a = (from ?? '').trim().toLowerCase();
  const b = (to ?? '').trim().toLowerCase();
  if (!a || !b || a === b) return NOTHING;

  const fromName = assetClassLabelOrNull(a);
  const toName = assetClassLabelOrNull(b);
  if (!fromName || !toName) return NOTHING;

  const filled = (v: string) => (v ?? '').trim() !== '';
  const plan = {
    // ★가격일 때만★ — RSI 임계(0~100)·MA 기간(5~120)은 자산군을 타지 않는다.
    clearEntryValue:
      filled(typed.entryValue)
      && entryValueIsPrice(entryType)
      && entryPriceUnit(a) !== entryPriceUnit(b),
    clearEntrySize: filled(typed.entrySize) && sizeUnitOf(a) !== sizeUnitOf(b),
  };

  // 화면에 선 순서 그대로 적는다 — ‹진입 가격› 이 ‹진입 사이즈› 보다 위다.
  const fields: string[] = [];
  if (plan.clearEntryValue) fields.push(PHONE_SCHEDULED_SWITCH_FIELD_LABEL.entryValue);
  if (plan.clearEntrySize) fields.push(PHONE_SCHEDULED_SWITCH_FIELD_LABEL.entrySize);
  if (fields.length === 0) return NOTHING;

  return {
    ...plan,
    // ★PC 의 `assetSwitchNotice` 와 글자 그대로 같다★
    notice:
      `계좌를 바꿨습니다 — 자산군 ${fromName} → ${toName}. `
      + '자산군마다 코드 형식과 금액 단위가 다릅니다 — '
      + `${fields.join('·')} 칸을 비웠습니다. 다시 입력해 주세요.`,
  };
}
