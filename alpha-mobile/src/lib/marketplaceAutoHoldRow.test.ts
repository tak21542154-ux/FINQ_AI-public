import { describe, it, expect } from 'vitest';
import { autoHoldMobileFormNote, strategyRows } from './marketplace';

// 고객이 실제로 읽는 자리 — 전략마켓 상세(`app/marketplace-detail.tsx` 의 rows/clonedRows).
// PC 상세(`TemplateDetailModal.tsx:79~86`)와 **같은 행·같은 문구**여야 한다.
describe('strategyRows 자동보유선 행 (폰 전략마켓 상세)', () => {
  const base = { take_profit_pct: 2, stop_loss_pct: 1.5, half_sell_pct: 1 };
  const rowsOf = (extra: Record<string, unknown>) => strategyRows({ ...base, ...extra } as never);
  const auto = (extra: Record<string, unknown>) => rowsOf(extra).find((r) => r.label === '자동보유선');

  it('자동보유선 전략은 목표선만 보고 복제하지 않도록 행과 사유를 같이 낸다', () => {
    const r = auto({
      auto_hold_enabled: true,
      auto_hold_first_pct: 3,
      auto_hold_step_pct: 3,
      auto_hold_scale_pct: 30,
    });
    expect(r?.value).toBe('자동보유선 +3%부터 +3%마다 남은 보유의 30%씩');
    expect(r?.note).toContain('목표선(익절)·절반매도·트레일링은 엔진이 평가하지 않습니다');
    expect(r?.note).toContain('손절만 그대로 병행합니다');
  });

  it('저장된 목표선·손절선 행을 지우거나 고쳐 쓰지 않는다', () => {
    const rows = rowsOf({ auto_hold_enabled: true, auto_hold_first_pct: 5 });
    expect(rows.find((r) => r.label === '목표선(익절)')).toBeTruthy();
    expect(rows.find((r) => r.label === '절반매도')?.value).toBe('+1% 도달 시 절반 익절');
  });

  it('꺼진 전략에는 행을 만들지 않는다', () => {
    expect(auto({ auto_hold_enabled: false, auto_hold_first_pct: 3 })).toBeUndefined();
  });

  it('구버전 서버·2026-09-03 이전 공유본은 칸이 없어 침묵한다 (모르면 말하지 않는다)', () => {
    expect(auto({})).toBeUndefined();
  });

  it('다른 행에는 note 를 붙이지 않는다 — 붙는 자리는 이 행뿐이다', () => {
    const rows = rowsOf({ auto_hold_enabled: true, auto_hold_first_pct: 3 });
    expect(rows.filter((r) => r.note).map((r) => r.label)).toEqual(['자동보유선']);
  });
});

// 폰 등록 화면(`app/scheduled-new.tsx`)에는 `auto_hold` 가 0건이다 — 보유선은 토글 + % 한 칸
// (목표가보유선)뿐이라 자동보유선을 켤 방법이 없다. 그런데 이 상세·복제 카드는
// 「위 설정값으로 직접 입력하세요」라고 말한다(`marketplace-detail.tsx:354`) — 입력할 곳이
// 없는 값을 옮겨 적으라고 시키던 자리다. PC 는 그 칸이 다 있다(`StrategyForm.tsx:986~1014`).
describe('autoHoldMobileFormNote — 폰 등록 화면의 어느 칸에 넣는지', () => {
  const on = { enabled: true, firstPct: 3, stepPct: 3, scalePct: 30 };

  it('켜진 전략에는 어디서 등록해야 하는지까지 말한다', () => {
    const n = autoHoldMobileFormNote(on)!;
    expect(n).toContain('[자동보유선] 토글');
    expect(n).toContain('첫 목표가·상향 스텝·매도비중');
    // 폼에 칸이 생겼으므로 «없다»고 말하면 안 된다 — 이 파일이 그 회귀를 막는다.
    expect(n).not.toContain('입력칸이 없습니다');
  });

  it('꺼졌거나 모르는 전략에는 한 글자도 말하지 않는다 (§178)', () => {
    expect(autoHoldMobileFormNote({ enabled: false, firstPct: 3 })).toBeNull();
    expect(autoHoldMobileFormNote({})).toBeNull();
  });

  it('PC 의 트레일링 복제 고지를 베끼지 않는다 — 폰 폼에는 트레일링 칸이 있다', () => {
    expect(autoHoldMobileFormNote(on)).not.toContain('트레일링');
  });

  it('상세의 자동보유선 행 note 가 두 줄로 함께 나온다 — 규칙 설명 + 등록 위치', () => {
    const r = strategyRows({
      take_profit_pct: 2, auto_hold_enabled: true, auto_hold_first_pct: 3,
    } as never).find((x) => x.label === '자동보유선')!;
    expect(r.note).toContain('손절만 그대로 병행합니다');
    expect(r.note).toContain('[자동보유선] 토글');
    expect(r.note!.split('\n')).toHaveLength(2);
  });
});
