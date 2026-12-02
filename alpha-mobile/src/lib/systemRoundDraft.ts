/**
 * systemRoundDraft — 「시스템」 탭 ⟪회차별 매도전략⟫ 열 벌을 ★지키는★ 한 벌.
 *
 * ★왜 생겼나 (조각 `ᵈʳᵛ-ᵖʰⁿʳⁿᵈᵏᵉᵉᵖ` · 2026-10-08 소스 실측 · 추측 0건)★
 * 폰 「시스템」 탭에 「회차별 매도전략 설정」 이 있고, 1차~10차 ★열 칸의 격자★ 가
 * 눌린다(`app/(tabs)/system.tsx` · `onPress={() => setActiveRound(r)}`). 누르면
 * 그 칸이 빨갛게 서므로 고객은 ⟪이제 2차를 적는다⟫ 고 읽는다. 그런데 세어 보니 ::
 *
 *   ⑴ ★고른 회차의 값을 불러오는 코드가 0곳★ 이었다 — `setActiveRound` 만 부르고
 *      입력칸 여덟은 ⟪화면에 있던 값(=1차 값)⟫ 그대로 남았다.
 *   ⑵ ★[적용] 이 나머지 아홉 회차를 기본값으로 되돌렸다★ — 저장 객체가
 *      `rounds: { ...DEFAULT_SETTINGS.rounds, [activeRound]: {…} }` 였다.
 *      ⟹ 1차를 적어 두고 2차를 고른 뒤 [적용] 을 누르면 ★1차에 적은 값이 사라졌다★.
 *   ⑶ 다시 열 때도 `s.rounds['1차']` 한 벌만 읽었다(`:171`).
 *
 * 그래서 그 화면의 [적용] 알림이 약속하는 「고르신 값은 다음에 이 화면을 열 때 그대로
 * 남아 있습니다」(`systemFormScope.ts`)가 ★회차별 칸에서는 거짓★ 이었다 — 고객이
 * 손으로 적은 값이 조용히 버려졌다(§178).
 *
 * ★이 파일이 하는 일 — 그리고 ⟪하지 않는 일⟫★
 * 열 벌을 ⟪한 record 로 들고 다니며⟫ 회차를 바꿀 때 ★적던 값을 먼저 넣어 두고★
 * 새 회차 값을 꺼낸다. 저장할 때는 그 record 를 그대로 적는다.
 * ★이 폼은 여전히 매매 엔진으로 가지 않는다★ (`systemFormScope.ts` 가 센 그대로 ·
 * 서버로 보내는 API 0건). 이 조각은 ⟪폰에 남는다⟫ 는 약속을 ★참으로 만드는 것⟫ 까지다 —
 * 없던 주문 경로를 켜지 않는다(실자금 경로 0줄).
 */

import { DEFAULT_SETTINGS, type RoundSellSettings } from '../store/settings';

/** 1차~10차. 저장소 기본값이 만든 열 칸과 ★같은 말⟫ 을 쓴다(격자가 여기서 그려진다). */
export const ROUND_KEYS: string[] = Object.keys(DEFAULT_SETTINGS.rounds);

/** 한 회차의 빈 값 한 벌(저장소 기본값에 그 회차가 없을 때의 바닥). */
const EMPTY_ROUND: RoundSellSettings = {
  targetPct: '',
  targetWeight: '0%',
  holdMode: '목표가보유',
  splitBuyN: '',
  splitBuyInterval: '',
  splitSellN: '',
  splitSellInterval: '',
  stopLossPct: '',
};

/**
 * 그 회차의 값 한 벌을 꺼낸다.
 *
 * ★없는 회차를 ⟪만들어 내지⟫ 않는다★ 저장된 record 에 그 칸이 없으면(옛 저장본은
 * 일부만 들고 있다) 저장소 기본값 → 그것도 없으면 빈 값으로 내려간다. 어느 쪽이든
 * ⟪고객이 적은 값⟫ 을 섞어 넣지 않는다.
 */
export function roundSellValues(
  rounds: Record<string, RoundSellSettings> | null | undefined,
  key: string,
): RoundSellSettings {
  const stored = rounds?.[key];
  const base = DEFAULT_SETTINGS.rounds[key] ?? EMPTY_ROUND;
  if (!stored) return { ...base };
  // 칸이 빠진 옛 저장본도 받는다 — 빠진 칸만 기본값으로 채운다.
  return { ...base, ...stored };
}

/** 그 회차 자리에 값 한 벌을 넣은 ★새 record★ 를 돌려준다(원본을 안 건드린다). */
export function withRoundSellValues(
  rounds: Record<string, RoundSellSettings> | null | undefined,
  key: string,
  values: RoundSellSettings,
): Record<string, RoundSellSettings> {
  return { ...(rounds ?? {}), [key]: { ...values } };
}

/**
 * 저장본의 회차 record 를 ⟪열 칸 전부 있는⟫ 꼴로 펼친다.
 * 저장된 값이 있으면 그것을, 없으면 기본값을 둔다 — ★덮어쓰지 않는다★.
 */
export function normalizeRounds(
  rounds: Record<string, RoundSellSettings> | null | undefined,
): Record<string, RoundSellSettings> {
  const out: Record<string, RoundSellSettings> = {};
  for (const key of ROUND_KEYS) out[key] = roundSellValues(rounds, key);
  // 저장본에만 있는 칸(앞으로 회차가 늘면)도 버리지 않는다.
  for (const key of Object.keys(rounds ?? {})) {
    if (!out[key]) out[key] = roundSellValues(rounds, key);
  }
  return out;
}

/**
 * ★그 회차에 고객이 ⟪적어 둔 것⟫ 이 있는가★ — 격자 칸에 점 하나를 세울지 가른다.
 * 기본값과 한 글자도 다르지 않으면 `false` 다(안 적은 고객에게 점이 서면 거짓이다).
 */
export function roundSellHasValues(
  rounds: Record<string, RoundSellSettings> | null | undefined,
  key: string,
): boolean {
  const v = rounds?.[key];
  if (!v) return false;
  const base = DEFAULT_SETTINGS.rounds[key] ?? EMPTY_ROUND;
  return (Object.keys(base) as (keyof RoundSellSettings)[]).some(
    (k) => (v[k] ?? '') !== base[k],
  );
}

/** 적어 둔 회차가 몇 개인지 — 화면이 「3개 회차에 적어 두셨습니다」로 쓴다. */
export function filledRoundKeys(
  rounds: Record<string, RoundSellSettings> | null | undefined,
): string[] {
  return ROUND_KEYS.filter((k) => roundSellHasValues(rounds, k));
}
