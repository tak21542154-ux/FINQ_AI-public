// 폰 코파일럿 화면 위쪽 사용량 배너의 한 줄을 만드는 규칙 (2026-09-30)
//
// ★왜 이 파일이 생겼나 — 배너가 창 이름을 «틀리게» 부르고 있었다★
//   `app/copilot.tsx` 의 배너는 `lic.usage.ai_used_30d` 를 「**이번 달** N회」라고
//   그렸다. 그런데 그 수의 창은 달력 달이 아니라 **굴러가는 30일**이다 — 세는 자리가
//   둘인데 둘 다 `now - 30일` 이다
//   (`alpha-backend/app/api/routes/account.py` 화면용 ·
//    `alpha-backend/app/api/routes/ai_copilot.py` 판정용 ·
//    창의 길이는 `app/services/ai_usage.py` 의 `AI_USAGE_WINDOW_DAYS`).
//   그래서 9월 28일에 한도를 다 쓴 고객은 10월 1일(=「다음 달」)에도 **여전히 막혀**
//   있고 실제로 풀리는 것은 10월 28일이다. 배너를 읽은 고객은 달이 바뀌면 0이 될
//   것으로 읽는다.
//
// ★새 어휘가 0글자다 — 이미 쓰는 말을 가져왔을 뿐이다★
//   「최근 30일」은 같은 앱의 `app/my-license.tsx`(「📊 사용량 (최근 30일)」)와
//   PC `alpha-desktop/src/lib/myLicenseView.ts`(「AI 코파일럿 (최근 30일)」)가
//   이미 쓰는 말이다. 종전에는 **한 앱이 같은 수를 두 이름**으로 불렀다.
//
// ★글자가 길어지는데 왜 배너가 안 밀리나 — 재고 나서 적는다(추측 0건)★
//   배너는 `flexDirection: 'row'` 에 아이콘·문장·「한도 초과」·등급 라벨·화살표가
//   **한 줄에 다섯**이고, 문장만 `flex: 1` 이라 문장 칸의 폭은 「전체 − 넷 − 간격」
//   으로 정해진다. 그래서 문장이 길어지면 배지가 밀리는 게 아니라 **줄이 늘어난다.**
//   `.ai-team/measure-copilot-banner.py` 로 화면 셋(320·360·412dp) × 등급 여덟 ×
//   글씨배율 넷 = **156회를 재었다** :: 「이번 달 100회 / 100회」(108px)보다
//   「최근 30일 100/100회」(103px)가 **더 좁다** — 줄이 늘어나는 회가 **0건**이고,
//   오히려 320dp 큰글씨에서 **3줄이던 넷이 2줄로 준다.**
//   ★그래서 단위 「회」를 한도 쪽에만 붙인다★ 양쪽에 붙이면(「100회 / 100회」)
//   같은 스크립트가 잰 대로 넓어져 5회가 두 줄이 된다.
//
// ★§178 — 모르는 수를 지어내지 않는다★ 서버가 사용량을 주지 않으면(낡은 백엔드 ·
//   숫자가 아닌 값) 배너를 **그리지 않는다**. 0 으로 채워 「아직 안 썼습니다」라고
//   말하지 않는다 — 그건 거짓이 될 수 있다.

/** 이 규칙이 읽는 칸만. 낡은 백엔드는 전부 빠뜨릴 수 있다. */
export interface AiUsageBannerDto {
  usage?: { ai_used_30d?: unknown } | null;
  limits?: { ai_monthly_limit?: unknown } | null;
}

export interface AiUsageBanner {
  /** '최근 30일 100/100회' · 무제한이면 '최근 30일 1,234/무제한' */
  text: string;
  /** 한도가 있고 그 수에 닿았다 → 「한도 초과」 배지를 그린다. */
  over: boolean;
}

/** 이 창의 이름. 화면 세 곳(폰 배너 · 폰 내 라이선스 · PC)이 같은 말을 쓴다. */
export const AI_USAGE_WINDOW_LABEL = '최근 30일';

/** 음이 아닌 정수만 값으로 인정한다. 그 밖(문자열·NaN·음수·undefined)은 모른다. */
function countOrNull(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null;
  return Math.floor(raw);
}

/**
 * 코파일럿 배너 한 줄. 사용량을 모르면 `null`(배너를 그리지 않는다).
 *
 * 한도는 세 갈래다 :: 수(그 수까지) · `null`(무제한) · 없음/못 읽음(모른다).
 * ★모르는 회는 한도를 지어내지 않고 사용량만 적는다★ — 「100/?」 같은 말도 안 쓴다.
 */
export function aiUsageBanner(lic: AiUsageBannerDto | null | undefined): AiUsageBanner | null {
  const used = countOrNull(lic?.usage?.ai_used_30d);
  if (used === null) return null;

  const limits = lic?.limits;
  const hasLimitField = !!limits && typeof limits === 'object' && 'ai_monthly_limit' in limits;
  const limitRaw = hasLimitField ? (limits as Record<string, unknown>).ai_monthly_limit : undefined;
  const unlimited = hasLimitField && limitRaw === null;
  const limit = countOrNull(limitRaw);

  const usedText = used.toLocaleString('ko-KR');
  if (unlimited) {
    return { text: `${AI_USAGE_WINDOW_LABEL} ${usedText}/무제한`, over: false };
  }
  if (limit === null) {
    // 한도를 모른다 — 창과 쓴 횟수만 말한다.
    return { text: `${AI_USAGE_WINDOW_LABEL} ${usedText}회`, over: false };
  }
  return {
    text: `${AI_USAGE_WINDOW_LABEL} ${usedText}/${limit.toLocaleString('ko-KR')}회`,
    over: used >= limit,
  };
}
