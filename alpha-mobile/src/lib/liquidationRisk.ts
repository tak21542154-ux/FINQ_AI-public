/**
 * 레버리지 포지션의 **청산 위험 표시**를 롱·숏 한 곳에서 만든다.
 *
 * ★데스크톱 `alpha-desktop/src/lib/liquidationRisk.ts` 와 같은 규칙이다★
 * 두 화면이 서로 다른 식을 쓰면 둘 중 하나는 반드시 틀린다 — 실제로 숏의
 * 여유 계산이 롱 식 하나뿐이던 동안, 갓 진입해 33% 여유가 있는 숏이 0.5%
 * 남은 숏과 똑같이 빨갛게 칠해졌다(`74167b4c`). 규칙을 바꿀 일이 생기면
 * **두 파일을 함께** 고친다.
 *
 * 백엔드가 주는 `liquidation_gap_pct` 는 "청산까지 남은 여유(%)" 이고 롱·숏이
 * 같은 뜻이다(양수 = 여유, 음수 = 이미 지나침). 화면이 달라지는 것은
 * **가격이 어느 쪽으로 움직여야 죽는가** 뿐이다 — 롱은 내려가야, 숏은 올라가야
 * 죽는다. 그 한 가지만 방향으로 가르고 나머지는 공유한다.
 */

/** 청산까지 여유가 이 % 미만이면 위험으로 강조한다. 3배면 33%가 만석이다. */
export const LIQUIDATION_DANGER_PCT = 10;

export interface LiquidationRisk {
  /** 위험 강조(붉게) 대상인가. 여유를 모르면 강조하지 않는다. */
  danger: boolean;
  /** 청산가 옆에 붙는 괄호 문구. 붙일 것이 없으면 빈 문자열. */
  gapText: string;
  /**
   * 무슨 뜻인지 풀어 쓴 한 줄. 폰에는 마우스 오버가 없으므로 데스크톱처럼
   * 툴팁에 숨기지 않고 스크린리더에 읽히거나 화면에 그대로 쓴다.
   */
  title: string;
}

/**
 * @param qty  보유 수량. **음수면 숏**이다(백엔드 `Holding.is_short` 와 같은 규약).
 * @param gapPct 청산까지 남은 여유(%). 백엔드가 못 주면 null/undefined.
 */
export function liquidationRisk(
  qty: number | null | undefined,
  gapPct: number | null | undefined,
): LiquidationRisk {
  const isShort = (qty ?? 0) < 0;
  const known = gapPct !== null && gapPct !== undefined && Number.isFinite(gapPct);

  if (!known) {
    // ★모르는 것을 안전하다고 말하지 않는다★ 여유를 모르면 붉게도 칠하지 않고
    //   숫자도 지어내지 않는다 — 청산가만 그대로 보여준다(§178).
    return {
      danger: false,
      gapText: '',
      title: '이 가격에 닿으면 증거금 전액을 잃고 강제청산됩니다.',
    };
  }

  const gap = gapPct as number;

  if (gap < 0) {
    // 이미 청산가를 지나친 상태. 잔고 조회는 청산 판정과 별개라 이 순간이 실제로
    // 화면에 뜬다. "-1.6%" 처럼 아직 여유가 남은 것처럼 쓰면 거짓말이 된다.
    return {
      danger: true,
      gapText: ' (청산가 도달)',
      title: isShort
        ? '현재가가 청산가를 넘었습니다 — 다음 청산 점검에서 강제청산됩니다.'
        : '현재가가 청산가 아래로 내려갔습니다 — 다음 청산 점검에서 강제청산됩니다.',
    };
  }

  // 롱은 가격이 내려가야, 숏은 올라가야 청산된다.
  const sign = isShort ? '+' : '-';
  return {
    danger: gap < LIQUIDATION_DANGER_PCT,
    gapText: ` (${sign}${gap.toFixed(1)}%)`,
    title: isShort
      ? `현재가에서 ${gap.toFixed(1)}% 오르면 증거금 전액을 잃고 강제청산됩니다.`
      : `현재가에서 ${gap.toFixed(1)}% 내리면 증거금 전액을 잃고 강제청산됩니다.`,
  };
}
