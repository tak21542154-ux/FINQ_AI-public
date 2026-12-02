/**
 * AutoHoldBadge — 자동보유선(#8 계단식 트레일링 익절) 전략의 «실제 매도» 고지 (2026-09-03)
 *
 * ★값이 멀쩡한데도 안 도는 자리라 다른 배지가 대신하지 못한다★ 트레일링 배지는
 * '켠 트레일링이 안 돈다', 익절손절 배지는 '0 으로 저장돼 안 돈다' 인데, 여기는
 * `TP +2%` 가 제대로 저장돼 있어도 엔진이 **그 분기에서 매 폴링 `return`** 하므로
 * 한 번도 평가되지 않는다(`scheduled_strategy_engine.py:3002~3030`).
 * 등록 폼은 이 모드를 보내기만 했고(`StrategyForm.tsx:588~591`) 목록·패널 어디에도
 * 다시 보여주는 자리가 없었다 — 폰이 먼저 고쳤고(`1841cf8be`) PC 예약매매 패널이
 * 그 짝이다(`9b83f9abd`).
 *
 * ★PC 안에서 두 벌로 갈라지지 않게 여기로 뺐다★ 예약매매 패널(`ScheduledStrategyPanel`)과
 * 포트폴리오 탭 전략매매 현황(`StrategyRunList`)이 **같은 이 컴포넌트**를 쓴다 —
 * 문구가 한쪽에서만 바뀌면 같은 전략을 두 화면으로 보는 고객이 서로 다른 말을 듣는다.
 * 문자열 자체는 `lib/autoHoldNote.ts` 한 벌이고 폰과는 `check_qty_text_parity.py` 가 대조한다.
 *
 * 꺼진 전략·구버전 서버(`undefined`)는 침묵한다 — 안 쓰는 고객 화면은 0픽셀도 안 바뀐다.
 */

import { autoHoldApplies, autoHoldNote, autoHoldSpecText } from '../../lib/autoHoldNote'

/** 목록 DTO 중 이 배지가 읽는 다섯 칸만 받는다(패널·현황이 서로 다른 타입을 넘겨도 된다). */
export interface AutoHoldBadgeProps {
  auto_hold_enabled?: boolean | null
  auto_hold_first_pct?: number | null
  auto_hold_step_pct?: number | null
  auto_hold_scale_pct?: number | null
  auto_hold_level?: number | null
}

/**
 * ★`compact` — ⟪고르는 자리⟫ 한 곳에만 쓴다(§178: 두 벌이 아니라 한 벌의 두 길이다)★
 * 공유 템플릿 고르기(`ShareTemplateModal`)는 전략을 ⟪읽는⟫ 화면이 아니라 ⟪집는⟫
 * 화면이고, 거기 줄들은 `text-[0.5625rem]`·`truncate` 로 한 줄씩 서 있다. 아직 돌지
 * 않는 템플릿은 `auto_hold_level` 이 0 이라 아래 문단이 「되밀림 전량청산선은
 * 없습니다」 로 끝나 — ★집는 데 도움이 0이고 줄만 세 배로 늘린다★. 그래서 그 한
 * 곳만 종전 그대로(한 줄 + `title`)이고, 전략을 읽는 PC 세 화면은 문단을 글자로 적는다.
 */
export default function AutoHoldBadge({ s, compact = false }: { s: AutoHoldBadgeProps; compact?: boolean }) {
  const input = {
    enabled: s.auto_hold_enabled,
    firstPct: s.auto_hold_first_pct,
    stepPct: s.auto_hold_step_pct,
    scalePct: s.auto_hold_scale_pct,
    level: s.auto_hold_level,
  }
  if (!autoHoldApplies(input)) return null
  if (compact) {
    return (
      <div className="text-warn text-xxs mt-0.5 leading-relaxed" title={autoHoldNote(input) ?? undefined}>
        ⚠ 실제 매도: {autoHoldSpecText(input)} — 위 목표선(익절)·절반매도·트레일링은 돌지 않습니다(손절만 병행).
      </div>
    )
  }
  return (
    <>
      <div className="text-warn text-xxs mt-0.5 leading-relaxed">
        ⚠ 실제 매도: {autoHoldSpecText(input)}
      </div>
      {/* ★이 줄이 2026-10-14 까지 PC 세 화면에서 ⟪0픽셀⟫ 이었다 — `title` 뿐이었다★
          위 줄(`autoHoldSpecText`)은 ⟪무슨 규칙으로 파는가⟫ 만 말한다. 그런데 그 규칙
          안에서 **지금 어디까지 왔는지**(`auto_hold_level` 을 먹인 다음 목표 +N%)와
          **되밀리면 어느 선에서 남은 전량이 나가는지**(플로어 — `first + (level-2)*step`
          이라 ★본전(0%)·손실 구간일 수 있다★)는 `autoHoldNote` 만 말하고, PC 는 그것을
          `title=` 안에 넣어 두었다 ⇒ 마우스를 얹고 기다려야 들리는 말이었다.
          ★폰 카드는 2026-09 부터 이 문단을 ⟪글자로⟫ 적고 있었다★
          (`alpha-mobile/app/(tabs)/scheduled.tsx:1858` — 같은 `autoHoldNote` 한 벌) ⇒
          같은 전략을 폰으로 본 고객만 「-2%(손실 구간) 아래로 되밀리면 전량 청산」 을
          읽었다. 이제 PC 세 화면(「전략」 목록·전략 상세·예약매매 패널)이 같이 적는다.
          ★새 낱말 0글자★ 문장은 `lib/autoHoldNote` 그대로다(폰과 `check_qty_text_parity.py`
          로 묶인 한 벌) — 화면 안에 사본을 만들지 않는다. 위 줄의 꼬리말
          「위 목표선(익절)·…돌지 않습니다(손절만 병행)」 은 이 문단의 마지막 문장이
          ★같은 말을 더 정확히★ 하므로 두 번 적지 않는다.
          ★`break-words`★ 형제 조각(`a80806f2c`)이 같은 폭의 패널에서 ⟪안 접히는 토막⟫
          으로 가로 스크롤을 만든 자리다 — 한글은 접히지만 숫자·기호 토막까지 접히게 둔다. */}
      <div className="text-warn text-xxs leading-relaxed break-words">
        ⚠ {autoHoldNote(input)}
      </div>
    </>
  )
}
