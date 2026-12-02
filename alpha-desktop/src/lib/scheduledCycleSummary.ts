/**
 * 예약 매매 '전략 성과' 상자의 **반복매매 재진입 누적 회차** 한 줄을 만든다.
 *
 * ★고치기 전에 PC 에 있던 것(2026-10-08 · 소스로 셌다 · 추측 0건)★
 * 서버는 진작부터 보내고 있었다 — `app/api/routes/scheduled_strategy.py:1948` 이
 * 내 전략 **전건**(`.limit` 없음)의 `cycle_count` 를 더해 `total_cycles` 로 담는다.
 * `cycle_count` 는 엔진이 **청산 후 자동 재시작(반복매매)으로 재무장할 때만**
 * 1씩 올린다 — 즉 '실제로 몇 번 다시 들어갔는가' 다.
 * PC 는 그 칸을 `api/backend.ts:2141` 에 `total_cycles: number` 로 **선언만** 해 두고
 * 그리는 자리가 ★0곳★ 이었다(`grep -rn total_cycles alpha-desktop/src` → 그 한 줄).
 * 폰은 「예약매매」 탭 성과 카드에 진작부터 적고 있다(`app/(tabs)/scheduled.tsx:845`).
 * ⟹ PC 로만 쓰는 고객은 반복매매를 켜 두고도 **재진입이 실제로 일어났는지**
 *    PC 에서 볼 방법이 0곳이었다.
 *
 * ★이 파일은 폰 정본(`alpha-mobile/src/lib/scheduledCycleSummary.ts`)을 옮긴 것이다★
 * 그 머리말이 「데스크톱에 같은 카드를 만드는 회차가 오면 **이 모듈을 옮겨서** 쓰고
 * 두 벌로 적지 마라」 고 적어 두었다 — 그래서 옮겼고 `scripts/check_qty_text_parity.py`
 * 가 두 사본을 ★글자까지★ 견준다. ★`scheduledCycleRow` 안에 빈 줄을 넣지 마라★
 * 그 검사는 선언 줄부터 첫 빈 줄 앞까지만 뽑는다.
 *
 * ★같은 응답의 `active`·`pending`·`status_counts` 는 일부러 안 그린다★
 * 패널이 제 손으로 세는 수와 같은 집합이다(폰·PC 둘 다 그렇게 재어 두었다).
 *
 * ★PC 에만 있는 겹침을 하나 더 센다 — `scheduledCycleRowRedundant`★
 * 이 패널에는 같은 화면에 **전략 한 벌짜리** 재진입 줄이 이미 선다
 * (`recursiveCycleNote` — 「반복매매 3회 중 2회 끝」 꼴). 전략이 하나뿐인 계정은
 * 그 줄의 수와 `total_cycles` 가 **같은 수**라, 그대로 그리면 같은 사실이 한 상자
 * 안에서 두 번 읽힌다. 그 회에는 누계 줄을 안 세운다(아래 함수 주석).
 *
 * 이 모듈은 판정·표기만 한다. 조회·등록·취소·주문 경로는 한 줄도 건드리지 않는다.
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

/** `scheduledCycleRowRedundant` 가 받는 것 — PC 패널에만 있는 겹침 판정의 재료다. */
export interface ScheduledCycleDupInput {
  /**
   * **지금 화면에 재진입 줄이 선** 전략들의 `cycle_count` 그대로.
   * 그 줄이 안 서는 전략(반복매매 OFF · 종료·만료·취소 · 구버전 서버)은 넣지 마라 —
   * 화면에 없는 줄을 「이미 적혀 있다」고 세면 누계가 통째로 사라진다.
   */
  shownCycleCounts: (number | null | undefined)[];
  /** 서버 `total_cycles` — 위 줄들과 같은 수인지 견주는 쪽이다. */
  totalCycles?: number | null;
}

/**
 * 누계 줄이 **같은 상자에 이미 적힌 말을 두 번 하는가**.
 *
 * ★왜 세는가★ 이 패널은 전략 행마다 `recursiveCycleNote` 로 「반복매매 3회 중 2회 끝」
 * 을 적는다. 그 수의 **합**이 `total_cycles` 다. 재진입이 일어난 전략이 화면에 딱
 * 하나뿐이고 그 수가 누계와 같으면, 누계 줄은 새로운 사실을 0건 더한다 — 고객은
 * 같은 「2회」를 두 줄로 읽고 **네 번 재진입한 줄로 셀 수도 있다**(§178).
 *
 * ★겹치지 않는 회는 반드시 그린다★ 누계는 ⟪목록에서 사라진 전략(청산·만료·취소)까지
 * 합한 수⟫ 다. 그래서 ⑴ 화면 줄이 둘 이상이면(합이 새 정보다) · ⑵ 화면 줄의 수보다
 * 누계가 크면(지나간 전략이 그만큼 더 돌았다는 뜻이다) · ⑶ 화면에 그 줄이 0개면
 * 반드시 그린다. 고객이 PC 에서 그 수를 볼 자리는 이 줄 하나뿐이다.
 */
export function scheduledCycleRowRedundant(input: ScheduledCycleDupInput): boolean {
  const total = input.totalCycles;
  if (typeof total !== 'number' || !Number.isInteger(total) || total <= 0) return false;
  // 재진입이 0회인 줄은 누계와 겹칠 것이 없다 — 「3회 중 0회 끝」 은 누계를 0 만큼 설명한다.
  const shown = (input.shownCycleCounts ?? []).filter(
    (n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0,
  );
  if (shown.length !== 1) return false;
  return shown[0] === total;
}
