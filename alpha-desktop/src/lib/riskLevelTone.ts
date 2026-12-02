// 「AI 포트폴리오 조언」 카드의 **위험도 배지 색** (`UnifiedDashboard.tsx`, 조각 ㋿¹¹⁶).
//
// ★가르는 것은 '높다/낮다' 가 아니라 '판정했다/안 했다' 다★
//   백엔드(`ai_insights.py`)가 돌려주는 `risk_level` 에는 판정값(`높음`·`보통`·`낮음`)
//   말고 **판정을 안 했다는 표시**인 `-` 가 섞여 온다:
//   · `_empty_advice()` — 보유가 없거나 총액 0 (§178, 가짜로 채우지 않는다)
//   · `_no_fx_rate_advice()` — 환율을 못 구해 통화가 섞인 금액을 한 기준으로 못 맞춘 때
//     (조각 ㋿¹¹⁵. 환율 없이 더하면 위험이 실제보다 낮게 나오므로 **일부러 안 낸다**)
//   종전 배지는 `높음`→profit · `낮음`→loss · **그 밖 전부**→warn 이라, 이 `-` 가
//   실제 판정인 `보통` 과 같은 앰버로 찍혔다. 옆의 성향은 `판정 보류` 인데 배지 색만은
//   '보통 위험으로 판정됨' 이라고 말한 셈이다 — 화면이 실제 상태와 다른 말을 한다.
//
// ★판정값의 색은 한 픽셀도 안 바꾼다★ `높음`·`보통`·`낮음` 은 종전 클래스 그대로다.
//   이 모듈이 하는 일은 **판정 안 함만 회색으로 떼어내는 것**이다.

/** 판정을 안 했다는 표시. 백엔드가 이 자리에 넣는 값(`ai_insights.py`)과 같은 벌. */
const NOT_JUDGED = '-'

export type RiskLevelTone = {
  /** 배지에 먹일 tailwind 색 클래스 */
  className: string
  /** 실제로 판정된 값인가 — false 면 배지는 '판정 안 함' 을 뜻한다 */
  judged: boolean
  /** 스크린리더·툴팁용 한 줄. 판정값일 때는 `null`(배지 글자만으로 충분하다). */
  title: string | null
}

/**
 * 위험도 문자열 → 배지 색·판정 여부.
 *
 * 빈 문자열·`null`·공백도 **판정 안 함**으로 본다 — 판정값이 아닌 것을 판정값 색으로
 * 찍지 않기 위해서다(모르는 값을 '보통' 으로 말하지 않는다).
 */
export function riskLevelTone(raw: string | null | undefined): RiskLevelTone {
  const v = (raw ?? '').trim()
  if (v === '높음') return { className: 'text-profit', judged: true, title: null }
  if (v === '낮음') return { className: 'text-loss', judged: true, title: null }
  if (v === '보통') return { className: 'text-warn', judged: true, title: null }
  return {
    className: 'text-slate-500',
    judged: false,
    title:
      v === NOT_JUDGED || v === ''
        ? '위험도를 판정하지 않았습니다 — 요약의 사유를 확인하세요.'
        : `위험도를 판정하지 않았습니다(받은 값: ${v}) — 요약의 사유를 확인하세요.`,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 「AI 포트폴리오 조언」 카드의 **투자 성향 값** (같은 카드 · 조각 ㋿¹¹⁷).
//
// ★위험도와 같은 병인데, 규칙은 반대로 세워야 한다★
//   위험도(`risk_level`)는 닫힌 집합이라 «모르는 값 = 판정 안 함» 으로 봐도 참이었다.
//   성향(`tendency`)은 **열린 집합**이다 — LLM 갈래(`ai_insights.py:843·878`)가
//   모델이 준 문자열을 그대로 내보내므로, 새 성향 이름이 나올 수 있다.
//   그러니 여기서는 **비판정 문자열만 못박아** 떼어내고, 모르는 값은 판정으로 본다.
//   (모르는 값을 회색으로 찍으면 멀쩡한 LLM 판정이 '판정 안 함' 으로 보인다.)
//
// ★비판정은 정확히 둘이다★ `ai_insights.py` 의 `tendency=` 네 자리를 세어 확인했다:
//   · `:477` `_no_fx_rate_advice()` → `판정 보류` (환율을 못 구해 통화가 섞인 금액을
//     한 기준으로 못 맞춘 때 — 조각 ㋿¹¹⁵)
//   · `:508` `_empty_advice()` → `데이터 부족` (보유가 없거나 총액 0 · §178)
//   · `:577~583` 규칙 판정 → `공격형`·`방어형`·`균형형`
//   · `:878` LLM 갈래 → 모델 문자열 그대로
//
// 종전 화면은 `text-sm font-bold text-slate-100` **고정**이라 위 둘이 실제 성향과
// 같은 굵기·같은 흰색으로 섰다. 바로 옆 위험도 배지는 ㋿¹¹⁶ 이 갈라 놓았으니,
// 한 카드 안에서 두 자리가 서로 다른 규칙으로 말하던 상태다.

/** 백엔드가 «성향을 판정하지 않았다» 는 뜻으로 넣는 문자열(`ai_insights.py`)과 같은 벌. */
const TENDENCY_NOT_JUDGED = ['판정 보류', '데이터 부족'] as const

export type TendencyTone = {
  /** 성향 글자에 먹일 tailwind 클래스(색 + 굵기) */
  className: string
  /** 실제로 판정된 성향인가 — false 면 '판정 안 함' 을 뜻한다 */
  judged: boolean
  /** 툴팁·스크린리더용 한 줄. 판정값일 때는 `null`. */
  title: string | null
}

/**
 * 투자 성향 문자열 → 글자 색·굵기·판정 여부.
 *
 * 판정된 성향의 표시는 **종전 그대로**(`text-slate-100 font-bold`)다. 되던 것을
 * 뺏지 않는다. 비판정 둘과 빈 값만 회색·보통 굵기로 떼어낸다.
 */
export function tendencyTone(raw: string | null | undefined): TendencyTone {
  const v = (raw ?? '').trim()
  const notJudged = v === '' || (TENDENCY_NOT_JUDGED as readonly string[]).includes(v)
  if (!notJudged) return { className: 'text-slate-100 font-bold', judged: true, title: null }
  return {
    // 바로 옆 위험도 배지의 '판정 안 함' 과 **같은 회색**이다(㋿¹¹⁶). 한 카드 안에서
    // 두 자리가 서로 다른 색으로 같은 뜻을 말하지 않게 한다.
    className: 'text-slate-500 font-normal',
    judged: false,
    title: '투자 성향을 판정하지 않았습니다 — 요약의 사유를 확인하세요.',
  }
}
