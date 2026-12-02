/**
 * instanceForAsset — 「이 자산군으로 등록하려면 **어느 계좌가 골라지는가**」 한 벌.
 *
 * ★왜 함수로 떼는가★ 이 규칙은 원래 `scheduled-new.tsx` 의 `preset_asset_class`
 * 효과 안에만 있었다. 그런데 전략마켓 상세가 **복제 결과를 미리 말하려면**(1회
 * 투입금을 폼이 넣을 수 있는지) 같은 규칙을 알아야 한다 — 두 벌로 적으면 화면이
 * 「못 넣습니다」라고 말해 놓고 폼은 넣는(또는 그 반대) 거짓이 난다(§178).
 *
 * 규칙은 그 효과에 있던 그대로다: **자산군이 같은 계좌 중 실행중인 것 우선**,
 * 하나도 없으면 `null`(아무것도 고르지 않는다 — 틀린 계좌를 골라 두면 고객이
 * 그대로 등록한다).
 *
 * ★2026-09-10 추가 — 죽은 계좌는 «자동으로» 골라 두지 않는다 (BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ)★
 * 계좌 목록은 PC·폰이 같은 `GET /api/instances` 한 벌이라, 백엔드에 붙을 어댑터가
 * 없는 증권사로 만들어진 행(400 게이트 이전 — BACKLOG ㋐-3″)이 그대로 섞여 온다.
 * 그런 계좌가 «실행중» 으로 서 있는 경우까지 있다 — 국내 갈래는 백엔드가 예외를
 * 삼키고 `status="running"` 으로 커밋해 버리기 때문이다
 * (`deadInstanceNotice.ts` 머리글 참고). 그래서 예전 규칙(`status === 'running'`
 * 우선)은 **죽은 계좌를 가장 먼저** 집기까지 했다. 고객은 계좌 칸을 한 번도
 * 안 건드리고 예약을 등록하고, 화면은 「등록됨」이라 말하는데 주문은 영영 안 나간다.
 * 판정은 계좌 탭·홈 배너·AI 픽과 **같은 한 벌**(`isDeadInstance`)이다.
 * ★목록에서 «빼는» 것이 아니다★ 여기는 «자동으로 골라 두는» 자리다. 화면은 죽은
 * 계좌도 그대로 그리고 왜 못 고르는지를 적는다.
 */
import { isDeadInstance } from './deadInstanceNotice';

export interface AssetInstanceLike {
  asset_class?: string | null;
  status?: string | null;
  broker_type?: string | null;
}

export function pickInstanceForAsset<T extends AssetInstanceLike>(
  instances: T[],
  want?: string | null,
): T | null {
  if (!want) return null;
  const match = instances.filter((i) => i.asset_class === want && !isDeadInstance(i));
  if (match.length === 0) return null;
  return match.find((i) => i.status === 'running') ?? match[0];
}
