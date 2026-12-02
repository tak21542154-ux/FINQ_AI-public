/**
 * aiPickLimitCap — 환경설정 「추천 종목수 제한」(`recommendLimit`)을 **실제로 거는** 한 벌.
 *
 * ★왜 생겼나 (조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ` · 2026-10-08 실측)★
 * 이 칸은 네 화면이 적어 저장하는데(`EnvSettingsModal.tsx:294` PC ·
 * `alpha-mobile/app/(tabs)/system.tsx:352` 폰 · `alpha-web-trading/SettingsModal.tsx:352` 웹 ·
 * 백엔드 `app/api/routes/settings.py:35` `recommendLimit: Optional[str] = "10"`),
 * ★그 값을 읽어 추천 수를 줄이는 코드가 저장소 전체에 0건★ 이었다. 고객이 「5」 를 적고
 * [적용] 을 눌러도 「🎯 AI 포착종목」 스트립은 백엔드가 주는 상위 후보를 그대로 다 그렸다.
 * 바로 위 조각 `ᵈʳᵛ-ᵉⁿᵛᵗᵒᵗᶜᵃᵖ`(총 매수금액 제한)은 ⟪서버가 세어야 하는 돈 한도⟫ 라
 * 말하는 쪽으로 닫았지만, 이 칸은 ★화면이 몇 장을 그리느냐⟫ 가 전부이므로
 * **읽는 쪽을 만드는 것이 가능한 일**이다 — 그래서 말이 아니라 기능을 이었다.
 *
 * ★0 은 ⟪끄기⟫ 가 아니다 — 말없이 다시 해석하지 않는다(§178)★
 * 「제한」 칸의 0·음수는 ⟪무제한⟫ 도 ⟪끄기⟫ 도 아닌 **제한으로 쓸 수 없는 값**이다 —
 * 그 사실을 적고 후보는 줄이지 않는다(0장 화면을 만들지 않는다).
 *
 * ★★여기부터 한 단락은 ⟪2026-10-08 그 회차의⟫ 사실이고, 바로 다음 조각이 닫았다★★
 * 아래 단락은 「`aiMode` 를 읽는 코드가 0건이라 그 손잡이를 안 적는다」는 그때의 판단이다.
 * 다음 조각 `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ` 가 `lib/aiModeHalt.ts` 로 그 칸을 ★실제로 멈추게★ 했으므로
 * 지금은 그 손잡이를 가리킨다(위 `cap <= 0` 갈래) — 기록은 지우지 않고 ⟪닫혔다⟫ 고 적는다.
 *
 * ★「끄려면 AI 모드를 정지로」 라고 적으려다 ⟪세어 보고⟫ 물렀다 — 그 회차에는 참이었다 (§178)★
 * 같은 모달에 「AI 모드 = 포착/정지」 칸이 있고(`EnvSettingsModal.tsx:288`) 백엔드 모델에도
 * 있지만(`settings.py:34`), `aiMode` 를 ★읽는 코드도 0건★ 이다(2026-10-08 grep ::
 * 선언 2줄 + 입력칸 1곳뿐) ⟹ 「정지」 로 둬도 이 스트립은 멈추지 않는다. 그래서 그
 * 손잡이를 가리키지 않고 ★이 칸에서 할 수 있는 일(1 이상을 적는다)★ 만 적는다 —
 * 지금 없는 기능을 안내 문구로 ⟪있는 것처럼⟫ 말하지 않는다.
 *
 * ★안 걸었으면 0픽셀★ 저장소 기본값은 `'10'` 이고 백엔드 `/api/ai/scan` 은 상위 10 후보까지
 * 준다(`aiPickStripFit.ts` 머리주석). 아무것도 안 고친 고객은 `cap=10 ≥ total` 이라
 * 뺀 것이 0개 ⟹ `note` 가 null ⟹ 화면이 한 글자도 안 바뀐다.
 *
 * ★이 한도는 ⟪돈이 나가는 자리⟫ 가 아니다★ 스트립에 몇 장을 그리느냐일 뿐이고, 등록은
 * 고객이 카드를 눌러야 일어난다 — 실자금 주문 경로와 무관하다.
 */

export interface AiPickLimitCap {
  /** 실제로 적용되는 상한(개). `null` = 제한을 걸지 않는다(후보를 그대로 그린다). */
  cap: number | null
  /** 상한 적용 뒤 그릴 후보 수. */
  kept: number
  /** 상한 때문에 목록에서 빠진 후보 수. `0` 이면 뺀 것이 없다. */
  trimmed: number
  /**
   * 카드 줄 **아래 전폭 줄**에 적는 한 문장. `null` = 한 글자도 적지 않는다(0픽셀).
   *
   * ★헤더가 아니라 전폭 줄인 사유★ 헤더 줄은 `shrink-0` 이라 짧은 배지 하나로도
   * 카드 장수를 깎는다 — 실측 `_measure_airecap.cjs`(128케이스) :: 헤더 폭 최대
   * +97.0px · 카드 2장→1장 18/96 · 가로 넘침 6건. 전폭 줄은 카드 장수 변화 0 ·
   * 가로 넘침 0 · 세로 +15.3~38.4px(`_measure_airecap2.cjs` 32케이스).
   */
  note: string | null
}

const NO_CAP = (total: number): AiPickLimitCap => ({
  cap: null, kept: total, trimmed: 0, note: null,
})

/**
 * @param raw   `useEnvSettingsStore` 의 `recommendLimit` 문자열(입력칸 값 그대로).
 * @param total 자산군 필터까지 끝난 **그릴 수 있는** 후보 수(`shownItems.length`).
 *
 * 세 갈래뿐이다:
 *  ⑴ 1 이상 → 그 수로 자른다. 뺀 것이 있으면(또는 적힌 값을 내림했으면) 그 사실을 적는다.
 *  ⑵ 0 이하 → 자르지 않고 ★그 사실과 끄는 방법★ 을 밝힌다(0 을 ⟪끄기⟫ 로 읽지 않는다).
 *  ⑶ 빈칸·숫자아님 → 아무 말 없이 종전 동작(적어 두지 않은 칸을 두고 말을 걸지 않는다).
 */
export function aiPickLimitCap(raw: string | null | undefined, total: number): AiPickLimitCap {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0
  // 그릴 후보가 0건인 화면에서는 제한 얘기를 꺼내지 않는다 — 빈 상태 문구가 이미 서 있다.
  if (safeTotal <= 0) return NO_CAP(0)

  const text = (raw ?? '').trim()
  if (!text) return NO_CAP(safeTotal)

  const n = Number(text)
  if (!Number.isFinite(n)) return NO_CAP(safeTotal)

  const cap = Math.floor(n)

  if (cap <= 0) {
    return {
      cap: null, kept: safeTotal, trimmed: 0,
      /* ★「AI 모드」를 가리킬 수 있게 됐다 — 그 칸이 ⟪실제로 멈추는⟫ 뒤에 적었다★
         이 문장을 처음 쓸 때(조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ`)는 `aiMode` 를 읽는 코드가 0건이라
         그 손잡이를 ⟪일부러⟫ 안 적었다. 다음 조각 `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ` 가 그것을
         `lib/aiModeHalt.ts` 로 실제로 멈추게 했으므로, 이제 그 말은 ★참★ 이다 —
         「0 을 끄기로 쓰려던」 고객에게 ⟪진짜 끄는 칸⟫ 을 가리킨다(§178). */
      note: `환경설정 「추천 종목수 제한」이 ${text} 라서 포착 후보 수를 줄이지 않습니다. `
        + '줄이려면 1 이상을, 아예 받지 않으려면 같은 창의 「AI 모드」를 「정지」로 두세요.',
    }
  }

  const kept = Math.min(safeTotal, cap)
  const trimmed = safeTotal - kept

  if (trimmed > 0) {
    return {
      cap, kept, trimmed,
      note: `환경설정 「추천 종목수 제한 ${cap}개」 때문에 포착 후보 ${trimmed}개를 목록에서 뺐습니다. `
        + '더 보려면 환경설정에서 그 수를 올리세요.',
    }
  }

  // 뺀 것은 없지만 ★적힌 값과 적용된 값이 다르다★ — 말없이 고쳐 놓지 않는다.
  if (cap !== n) {
    return {
      cap, kept, trimmed: 0,
      note: `환경설정 「추천 종목수 제한」에 적힌 ${text} 는 종목 수라서 ${cap}개로 봅니다. `
        + `지금 이 계좌에 맞는 후보는 ${safeTotal}개라 뺀 것은 없습니다.`,
    }
  }

  return { cap, kept, trimmed: 0, note: null }
}
