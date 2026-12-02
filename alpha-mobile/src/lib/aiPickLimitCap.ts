/**
 * aiPickLimitCap — 폰 환경설정 「추천 종목수 제한」(`recommendLimit`)을 **실제로 거는** 한 벌.
 *
 * ★왜 생겼나 (조각 `ᵈʳᵛ-ᵖʰⁿʳᶜᵛˡⁱᵐ` · 2026-10-08 실측 · 추측 0건)★
 * 폰 「시스템」 탭 › 시스템 트레이딩 설정에 「추천 종목수 제한 ___ 개」 칸이 있다
 * (`app/(tabs)/system.tsx:351`) — ★고객이 실제로 숫자를 칠 수 있는 칸★ 이고
 * (`DarkInput` · `onChangeText={setRecommendLimit}`) [적용] 로 저장된다
 * (`src/store/settings.ts:34`·`:64`). 그런데 2026-10-08 폰 전수 grep 으로 세니
 * `recommendLimit` 은 ⟪선언 2줄 + 그 화면 4줄⟫ 뿐 — ★그 수를 읽어 포착 후보를
 * 줄이는 코드가 폰 전체에 0건★ 이었다. 그래서 「5」 를 적고 [적용] 을 누른 고객이
 * 「AI 포착」 화면(`app/ai-picks.tsx`)을 열면 ★후보가 그대로 다 떴다★.
 *
 * ★PC 의 `src/lib/aiPickLimitCap.ts` 와 ⟪같은 잣대⟫ 다 — 다만 한 벌을 나눠 쓸 수 없다★
 * PC 는 바로 앞 조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ`(`b6bfa5441`)이 같은 칸을 같은 세 갈래로 닫았다.
 * 폰은 별 패키지라 그 파일을 import 할 수 없어 ★잣대만 그대로 옮긴다★(세 갈래·내림·
 * 0 을 끄기로 읽지 않음). 어느 쪽을 고치든 다른 쪽이 조용히 끌려가지 않게, 수를
 * 베끼지 않고 ★규칙을 적는다★.
 *
 * ★★PC 와 ⟪한 군데⟫ 달랐다 — 그 한 군데가 2026-10-08 에 닫혔다(조각 `ᵈʳᵛ-ᵖʰⁿᶜᵛˡⁱᵐᵃⁱ`)★★
 * ★아래 단락은 ⟪그 회차의⟫ 사실이고 지우지 않는다(§178) — 지금은 참이 아니다★
 * 지금 `cap <= 0` 갈래는 ★「AI 모드」를 「정지」로★ 가리킨다. 그 칸은 바로 위 행이고
 * (`app/(tabs)/system.tsx` :: 「AI 모드」 → 「추천 종목수 제한」 순서다) 조각
 * `ᵈʳᵛ-ᵖʰⁿᵃⁱᵐᵒᵈᵉ`(`f89e1887f`)가 ⓐ 고를 수 있는 칩 둘로 바꾸고 ⓑ 「정지」가 실제로
 * 이 화면을 ★카드 0장 · 조회 0회★ 로 멈추게 했다(`src/lib/aiModeHalt.ts`) ⟹
 * ★없는 길이 아니라 도는 길★ 이므로 가리킨다. 가리키는 말은 베끼지 않고 그 한 벌의
 * `AI_MODE_HALT` 를 읽는다 — 두 벌이 갈라지면 ⟪없는 값⟫ 을 알려 주는 날이 온다.
 *
 * ── 2026-10-08 이전의 사실(닫혔다) ──
 * PC 의 `cap <= 0` 갈래는 「아예 받지 않으려면 바로 위 「AI 모드」를 「정지」로
 * 두세요」 라고 가리킨다. 폰의 그 칸은 ★누를 수 없다★ — `DropTrigger` 가 `onPress`
 * 없이 서 있어(`src/ui/FormRow.tsx:90` :: 핸들러가 없으면 ▾ 조차 안 그린다) 고객이
 * 값을 고를 길이 0곳이고, 기본값은 타입에 없는 말 `'중지'` 다(`settings.ts:63`).
 * ⟹ 그 손잡이를 가리키면 ★없는 길을 알려 주는 것★ 이라 적지 않는다(§178) —
 * 이 칸에서 **할 수 있는 일**만 적는다.
 *
 * ★0 은 ⟪끄기⟫ 가 아니다 — 말없이 다시 해석하지 않는다(§178)★
 * 「제한」 칸의 0·음수는 ⟪무제한⟫ 도 ⟪끄기⟫ 도 아닌 **제한으로 쓸 수 없는 값**이다 —
 * 그 사실을 적고 후보는 줄이지 않는다(0장 화면을 만들지 않는다).
 *
 * ★안 적은 고객은 0픽셀★ 폰 저장소 기본값은 ★빈칸★ 이다(`settings.ts:64` :: `''`) —
 * PC 의 `'10'` 과 달라 ⟪아무것도 안 건드린 고객⟫ 은 ⑶ 갈래로 가 `note` 가 `null` ·
 * 자르는 수도 없다 ⟹ 어제와 한 픽셀도 같다.
 *
 * ★이 한도는 ⟪돈이 나가는 자리⟫ 가 아니다★ 「AI 포착」 은 참고 후보 목록이고 등록은
 * 고객이 카드를 눌러 동의·서명해야 일어난다 — 실자금 주문 경로와 무관하다.
 * 그리고 이 값은 ★폰 안에만 있다★(AsyncStorage · `src/lib/systemFormScope.ts` 가
 * 센 그대로 서버로 가는 API 가 0건이다) — 매매 엔진에 거는 것이 아니라
 * ★이 화면이 몇 장을 그리느냐★ 뿐이고, 그래서 그 폼의 안내문
 * (「매매 엔진으로는 전달되지 않습니다」)과 어긋나지 않는다.
 */

/* ★가리키는 값을 ⟪베끼지 않는다⟫★ 「정지」 라는 말은 멈춤 판정을 하는 한 벌이 갖고
   있다 — 여기에 문자열을 또 적으면 그쪽이 바뀌는 날 이 안내가 ⟪없는 값⟫ 을
   알려 준다(그리고 그 어긋남은 화면에서만 드러난다). */
import { AI_MODE_HALT } from './aiModeHalt';

export interface AiPickLimitCap {
  /** 실제로 적용되는 상한(개). `null` = 제한을 걸지 않는다(후보를 그대로 그린다). */
  cap: number | null;
  /** 상한 적용 뒤 그릴 후보 수. */
  kept: number;
  /** 상한 때문에 목록에서 빠진 후보 수. `0` 이면 뺀 것이 없다. */
  trimmed: number;
  /** 카드 줄 **위 전폭 줄**에 적는 한 문장. `null` = 한 글자도 적지 않는다(0픽셀). */
  note: string | null;
}

const NO_CAP = (total: number): AiPickLimitCap => ({
  cap: null,
  kept: total,
  trimmed: 0,
  note: null,
});

/** 고객에게 그 칸이 어디 있는지 ⟪폰 화면 이름 그대로⟫ 알려 준다. */
const WHERE = '「시스템」 탭 › 시스템 트레이딩 설정';

/**
 * @param raw   `loadSystemSettings()` 의 `recommendLimit` 문자열(입력칸 값 그대로).
 * @param total 무시 처리까지 끝난 **그릴 수 있는** 후보 수(`visible.length`).
 *
 * 세 갈래뿐이다:
 *  ⑴ 1 이상 → 그 수로 자른다. 뺀 것이 있으면(또는 적힌 값을 내림했으면) 그 사실을 적는다.
 *  ⑵ 0 이하 → 자르지 않고 ★그 사실★ 을 밝힌다(0 을 ⟪끄기⟫ 로 읽지 않는다).
 *  ⑶ 빈칸·숫자아님 → 아무 말 없이 종전 동작(적어 두지 않은 칸을 두고 말을 걸지 않는다).
 */
export function aiPickLimitCap(
  raw: string | null | undefined,
  total: number,
): AiPickLimitCap {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  // 그릴 후보가 0건인 화면에서는 제한 얘기를 꺼내지 않는다 — 빈 상태 문구가 이미 서 있다.
  if (safeTotal <= 0) return NO_CAP(0);

  const text = (raw ?? '').trim();
  if (!text) return NO_CAP(safeTotal);

  const n = Number(text);
  if (!Number.isFinite(n)) return NO_CAP(safeTotal);

  const cap = Math.floor(n);

  if (cap <= 0) {
    return {
      cap: null,
      kept: safeTotal,
      trimmed: 0,
      /* ★두 길을 다 적는다★ ⟪줄이는 길⟫ 은 이 칸이고, ⟪아예 안 받는 길⟫ 은 바로 위
         「AI 모드」다 — 0 을 적은 고객이 바란 것은 뒤쪽일 수 있는데 종전에는 그 길이
         이 화면에 0글자였다(그 칸이 누를 수 없던 동안에는 그게 맞았다 · 머리주석). */
      note:
        `${WHERE}의 「추천 종목수 제한」이 ${text} 라서 포착 후보 수를 줄이지 않습니다. ` +
        `줄이려면 1 이상을, 아예 받지 않으려면 바로 위 「AI 모드」를 「${AI_MODE_HALT}」로 두세요.`,
    };
  }

  const kept = Math.min(safeTotal, cap);
  const trimmed = safeTotal - kept;

  if (trimmed > 0) {
    return {
      cap,
      kept,
      trimmed,
      note:
        `${WHERE}의 「추천 종목수 제한 ${cap}개」 때문에 포착 후보 ${trimmed}개를 목록에서 뺐습니다. ` +
        '더 보려면 그 수를 올려 주세요.',
    };
  }

  // 뺀 것은 없지만 ★적힌 값과 적용된 값이 다르다★ — 말없이 고쳐 놓지 않는다.
  if (cap !== n) {
    return {
      cap,
      kept,
      trimmed: 0,
      note:
        `${WHERE}의 「추천 종목수 제한」에 적힌 ${text} 는 종목 수라서 ${cap}개로 봅니다. ` +
        `지금 포착된 후보는 ${safeTotal}개라 뺀 것은 없습니다.`,
    };
  }

  return { cap, kept, trimmed: 0, note: null };
}

export default aiPickLimitCap;
