/**
 * executedOrigin(폰) — 「체결」 표의 한 줄이 **어느 계좌의 체결인가** (순수).
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓐ-3ᵖ³⁸). 추측 0건, 소스로 셌다★
 *   · 체결 표(`/api/account/executed`)는 **두 장부를 합친 것**이다 —
 *     DB `Order` + 가동 중 인스턴스의 `broker.orders`
 *     (`alpha-backend/app/api/routes/account.py` `get_executed_orders`).
 *   · 그런데 응답에 **출처 칸이 0개**였다. 그래서 모의투자 인스턴스가 낸 체결과
 *     실제 돈이 나간 체결이 **구분 없이 나란히** 놓였다.
 *   · 바로 옆 탭인 「잔고」는 v18 부터 이 넷(`source`·`instance_id`·`instance_name`·
 *     `is_mock`)을 이미 받아 「모의 · 계좌이름」 뱃지를 그리고 있었다
 *     (`app/(tabs)/account.tsx` 의 `holdingOrigin`). 체결만 빠져 있었다.
 *
 * ★어휘를 두 벌로 만들지 않았다★ 「모의 / 실계좌」라는 말과 뱃지 색은 잔고 탭의
 * `holdingOrigin` 이 쓰는 그대로이고, 설명 문장은 체결 알림(`fillAccountTag.ts`)이
 * 쓰는 **같은 글자**다 — 같은 체결을 알림과 표가 다르게 부르면 안 된다.
 *
 * ★뱃지가 없다 = 모른다★ 여기서 «없음» 은 실계좌라는 뜻이 **아니다.** DB 장부 줄은
 * 어느 인스턴스의 체결인지 기록 자체가 없다(`models.Order` 에 컬럼이 0개다). 그것을
 * 실계좌로 그리면 §178 위반이다 — 대신 표 아래에 그 뜻을 한 줄로 적는다
 * (`executedOriginNote`).
 */

import { FILL_ACCOUNT_LIVE_NOTE, FILL_ACCOUNT_PAPER_NOTE } from './fillAccountTag';

/** 체결 한 줄 중 이 판정에 필요한 칸만. 구버전 백엔드면 넷 다 없이 온다. */
export interface ExecutedOriginRow {
  /** `"account"`(DB 장부) | `"instance"`(가동 중 인스턴스). 없으면 모른다. */
  source?: string | null;
  instance_name?: string | null;
  /** `null`/`undefined` = 알 수 없음. `false` 로 떨어뜨리지 않는다. */
  is_mock?: boolean | null;
}

export interface ExecutedOrigin {
  /** 뱃지 글자. */
  text: string;
  /** 실제로 돈이 나가는 계좌인가 — 색을 고르는 근거. */
  live: boolean;
  /** 한 문장 설명(접근성 라벨). 모의·실계좌가 갈린 줄에만 있다. */
  note: string | null;
}

/**
 * 체결 한 줄의 출처 뱃지. **모르면 `null`**(아무것도 그리지 않는다).
 *
 * 잔고 탭 `holdingOrigin` 과 같은 갈래다:
 *   · 인스턴스 체결 + `is_mock` 을 알면 → 「모의 · 이름」 / 「실계좌 · 이름」
 *   · 인스턴스 체결인데 `is_mock` 이 없으면 → 「인스턴스 · 이름」(단정하지 않는다)
 *   · DB 장부 줄(`account`)·출처 불명 → `null`
 *
 * ★DB 장부 줄에 「계좌 체결 누적」을 붙이지 않는다★ 잔고에서 그 말이 참인 이유는
 * 그 표의 줄이 실제로 **여러 체결이 쌓인 누적**이기 때문이다. 체결 표의 줄은
 * 체결 **한 건**이라 같은 말이 거짓이 된다.
 */
export function executedOrigin(row: ExecutedOriginRow | null | undefined): ExecutedOrigin | null {
  if (!row) return null;
  if (row.source !== 'instance') return null;
  const who = row.instance_name ? ` · ${row.instance_name}` : '';
  if (row.is_mock === true) return { text: `모의${who}`, live: false, note: FILL_ACCOUNT_PAPER_NOTE };
  if (row.is_mock === false) return { text: `실계좌${who}`, live: true, note: FILL_ACCOUNT_LIVE_NOTE };
  return { text: `인스턴스${who}`, live: false, note: null };
}

/** 표 아래 한 줄 — 뱃지 없는 줄의 «뜻». */
export const EXECUTED_ORIGIN_NOTE =
  '표시가 없는 줄은 어느 계좌의 체결인지 서버가 알려 주지 않은 줄입니다 — 실계좌라는 뜻이 아닙니다.';

/**
 * 그 한 줄을 낼지 정한다.
 *
 * ★뱃지가 실제로 붙은 줄이 있을 때만 말한다★ 부분체결 설명(`partialFillNote`)과
 * 같은 규약이다. 한 줄도 안 붙은 표(구버전 백엔드·인스턴스 체결 0건)에 이 문장만
 * 서 있으면, 있지도 않은 표시를 찾게 만든다.
 * ★안 붙은 줄이 하나도 없으면 말하지 않는다★ 설명할 «표시가 없는 줄» 이 없다.
 */
export function executedOriginNote(rows: ExecutedOriginRow[] | null | undefined): string | null {
  if (!rows || rows.length === 0) return null;
  let tagged = 0;
  let untagged = 0;
  for (const r of rows) {
    if (executedOrigin(r)) tagged += 1;
    else untagged += 1;
  }
  return tagged > 0 && untagged > 0 ? EXECUTED_ORIGIN_NOTE : null;
}
