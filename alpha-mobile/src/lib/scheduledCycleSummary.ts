/**
 * 예약 매매 '전략 성과' 카드의 **반복매매 재진입 누적 회차** 한 줄을 만든다.
 *
 * ★고치기 전에 있던 것★ 서버는 진작부터 보내고 있었다 —
 * `app/api/routes/scheduled_strategy.py:1193` 이 내 전략 전부의 `cycle_count` 를
 * 더해 `total_cycles` 로 담는다. `cycle_count` 는 엔진이 **청산 후 자동 재시작
 * (반복매매)으로 재무장할 때만** 1씩 올린다
 * (`app/engine/scheduled_strategy_engine.py:3084`). 즉 '몇 번 다시 들어갔는가' 다.
 * 그런데 폰 카드(`app/(tabs)/scheduled.tsx`)도 목록 카드도 이 값을 안 읽었다 —
 * 고객은 `recursive`(청산 후 자동 재시작)를 켜 두고도 **실제로 재진입이 일어났는지**
 * 를 폰에서 볼 방법이 없었다.
 *
 * ★같은 응답의 `active`·`pending`·`status_counts` 는 일부러 안 그린다★
 * 조각 ㋙‴ 이 "목록 헤더가 세는 수와 서버 수가 같은지부터 재라, 겹치면 하지 마라"
 * 고 했고 실제로 쟀다 — 헤더 「진행중 (n)」 은
 * `items.filter(status==='pending_entry'||'entered').length`(`scheduled.tsx:157`)이고
 * 서버 `active`(=entered)+`pending`(=pending_entry) 는 **같은 상태 집합을 같은
 * 사용자 행에서** 센다. 같은 수를 두 번 적는 자리라 그리지 않는다.
 * (딱 한 군데서 갈린다 — 목록 라우트는 `.limit(200)`(`scheduled_strategy.py:1151`)
 *  이고 성과 라우트는 무제한이다. 전략 200개를 넘긴 고객만의 문제라 별도 조각으로
 *  BACKLOG 에 남겼다. 이 모듈에서 임의로 한쪽 편을 들지 않는다.)
 *
 * ★PC 짝이 생겼다 — 2026-10-08(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶜʸᶜ`)★ 종전에는 없었고
 * (`grep -rn 'ScheduledPerformance|scheduledPerf' alpha-desktop/src` 0건 · 조각 ㋙″)
 * 「데스크톱에 같은 카드를 만드는 회차가 오면 이 모듈을 옮겨서 쓰고 두 벌로 적지
 * 마라」 고 적어 두었다 — 그 회차가 와서 옮겼다.
 * ⟹ 사본은 `alpha-desktop/src/lib/scheduledCycleSummary.ts` 이고
 *    `scripts/check_qty_text_parity.py` 의 「예약매매 재진입 누계 줄」·「… 칸」 이
 *    둘을 ★글자까지★ 견준다. ★`scheduledCycleRow` 안에 빈 줄을 넣지 마라★ —
 *    그 검사는 선언 줄부터 첫 빈 줄 앞까지만 뽑으므로 빈 줄을 넣으면
 *    '반복매매 재진입'·'누적 N회' 두 낱말이 검사 밖으로 빠진다.
 * ★겹침 판정(`scheduledCycleRowRedundant`)은 PC 사본에만 있다★ PC 패널은 같은 상자에
 * 전략 한 벌짜리 재진입 줄(`recursiveCycleNote`)을 같이 그려서 전략이 하나뿐인 계정에
 * 두 수가 같아진다 — 폰 카드에는 그 줄이 없어 겹칠 것이 없다.
 *
 * 이 모듈은 판정·표기만 한다. 조회·등록·취소 호출 경로는 한 줄도 건드리지 않는다.
 */

export interface ScheduledCycleInput {
  /** 서버 `total_cycles` — 내 전략들의 완료된 재진입 사이클 합계. */
  totalCycles?: number | null;
}

export interface ScheduledCycleRow {
  label: string;
  /** 「3회」 — 숫자만 따로 쓰고 싶은 화면을 위해 회차 수도 같이 준다. */
  value: string;
  cycles: number;
}

/**
 * 재진입 누적 회차 줄. 그릴 것이 없으면 `null` 이다.
 *
 * ★0 은 그리지 않는다★ 이 응답만으로는 고객이 반복매매를 **켜 두기라도 했는지**
 * 알 수 없다(`total_cycles` 는 켠 적 없는 고객에게도 0 이다). 한 번도 안 쓴 기능의
 * '0회' 를 카드에 박아 두면 성과가 0 인 것처럼 읽힌다 — 없는 말을 하지 않는다(§178).
 * 재진입이 실제로 한 번이라도 일어난 고객에게만 나온다.
 */
export function scheduledCycleRow(input: ScheduledCycleInput): ScheduledCycleRow | null {
  const raw = input.totalCycles;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  // 사이클 수는 세는 값이다 — 소수·음수는 서버가 낼 수 없는 값이라 버린다
  // (반올림해서 있는 척하지 않는다).
  if (!Number.isInteger(raw) || raw <= 0) return null;
  return {
    label: '반복매매 재진입',
    value: `누적 ${raw.toLocaleString()}회`,
    cycles: raw,
  };
}
