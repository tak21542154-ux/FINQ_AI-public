// settingsSync — PC·폰이 「같은 값」을 보게 하는 번역기 (2026-10-11)
//
// ── 왜 생겼나 ──────────────────────────────────────────────────────────────
// 백엔드에는 이미 사용자별 설정 저장 API(`GET/PATCH /api/settings`)가 있었다.
// 그런데 PC는 `localStorage`에만, 폰은 `AsyncStorage`에만 적고 있어서 둘 중
// 어느 쪽도 그 API를 안 썼다. 거기다 같은 개념을 서로 다른 이름으로 썼다
// (예: 총 매수금 제한 — PC `totalBuyLimit` · 폰 `totalCap` · 서버
// `maxBuyTotal`). 그대로 복사하면 서버에 세 벌의 "같은 뜻, 다른 이름" 칸이
// 쌓인다. ★폰 쪽에 먼저 짠 같은 이름의 파일(`alpha-mobile/src/lib/
// settingsSync.ts`)과 **왕복 계약이 같다** — 서버 field 이름·roundSettings
// 모양을 그대로 맞췄다.
//
// ── 무엇을 동기화하는가 ───────────────────────────────────────────────────
// ★전역값 9개★ — 매수금 제한(총액·종목당)·하락폭·배수·연속매수금지·
// 전략모드·AI모드·추천종목수·알림. 이름만 다르지 PC·폰이 완전히 같은 개념이다.
// ★1차 매도전략 6개★ — 목표선·분할매수(횟수·간격)·분할매도(횟수·간격)·손절선.
// PC는 회차 슬롯이 1개뿐이고(폼 기본값 1벌 — 머리말 주석 "환경설정 값 =
// 전략폼 기본값"), 폰은 1~10차를 각각 저장한다. 그래서 PC의 그 1벌을 폰의
// "1차"에 맞춰 동기화한다 — 폰의 2~10차는 PC에 아직 그 화면이 없어 당분간
// 폰 전용으로 남는다(값이 다른 게 아니라 PC에 없는 기능이다).
// ★보유수량 1개(2026-10-12 추가 · 조각 `ᵈʳᵛ-ʰˢᵗᵉˡᵉᵍ` ㊀㉡)★ PC 「목표선 ›
// 보유수량」(`holdQty`). ★이 한 칸이 돈이 나가는 자리를 가른다★ — 100 미만이면
// PC 의 ⟪네 등록 경로 전부⟫ 가 `half_sell_pct` 를 싣고(`envHalfSellEntry.ts`),
// 100 이면 목표선에서 전량이 팔린다. 그런데 이 칸만 그 PC 의 localStorage 에
// 남아 있어서, 집 PC 에서 50% 로 둔 고객이 ★다른 PC·재설치 뒤★ 에 올린 전략은
// 말없이 ⟪전량 청산⟫ 으로 등록됐다(나머지 15칸은 2026-10-11 에 따라오게 됐다).
//   ★폰과 이름이 부딪히지 않는다 — 세고 적는다(§178)★ 폰의 절반익절은 ⟪환경설정
//   칸⟫ 이 아니라 ⟪전략마다 켜는 토글⟫ 이다(`alpha-mobile/src/lib/halfSellEntry.ts`
//   — 「★폰 전용이다★」). 폰 환경설정의 `targetWeight`·`holdMode` 는 그 토글과
//   다른 칸이라 ⟪같은 뜻 다른 이름⟫ 이 아니다 ⟹ 맞출 상대가 애초에 0개다.
//   그래서 ★roundSettings 안이 아니라 맨 위에★ 둔다 — 폰의 `toServerCommon` 은
//   `roundSettings['1차']` 를 통째로 새로 쓰므로 거기 넣으면 폰이 저장할 때마다
//   서버에서 지워진다. 맨 위 칸은 PATCH 병합이라 폰이 건드리지 않는다.
// ★반복매매 2개(2026-10-13 추가 · 조각 `ᵈʳᵛ-ʳᶜʸᶜˢʸⁿᶜ`)★ PC 「반복매매」
// (`recursive`)와 「최대 반복 횟수」(`recursiveMaxCycles`). ★이 두 칸도 돈이
// 나가는 자리를 가른다★ — PC 의 ⟪네 등록 경로 전부⟫ 가 이 값을 그대로 싣고
// (`envRecursiveEntry.ts` — `StrategyForm`·`RegisterConfirmModal`·
// `ImageProposeModal`·`AIRecommendations`), 켜 두면 엔진이 청산 뒤 ⟪스스로 다시
// 진입⟫ 한다. 그런데 이 두 칸만 그 PC 의 localStorage 에 남아 있어서, 집 PC 에서
// 「사용 · 3회」로 둔 고객이 ★다른 PC·재설치 뒤★ 에 올린 전략은 말없이 ⟪한 바퀴
// 돌고 끝⟫ 으로 등록됐다(그 세 경로에는 반복매매 컨트롤이 ★따로도 0개★ 라
// 그 화면에서는 고칠 길조차 없다).
//   ★폰과 이름이 부딪히지 않는다 — 세고 적는다(§178)★ 폰의 반복매매는 ⟪환경설정
//   칸⟫ 이 아니라 ⟪전략 폼마다 켜는 토글⟫ 이다(`alpha-mobile/app/scheduled-new.tsx`
//   `useState(false)` · 폰 설정 저장소 `src/store/settings.ts` 에 `recursive`
//   ★0건★) ⟹ 맞출 상대가 애초에 0개다. 보유수량과 ★같은 이유로 맨 위에★ 둔다 —
//   폰의 `toServerCommon` 은 `roundSettings['1차']` 를 통째로 새로 쓴다.
//   서버 이름은 ⟪이미 쓰는 말⟫ 을 따랐다 :: `recursiveMode` 는 `strategyMode`·
//   `aiMode` 와 같은 꼴(한글 두 갈래 문자열)이고 `recursiveMaxCycles` 는 PC 이름
//   그대로다(서버에 같은 뜻의 다른 이름이 0개라 번역할 상대가 없다).
// ★보유선 2개(2026-10-13 추가 · 조각 `ᵈʳᵛ-ʰˡⁿˢʸⁿᶜ`)★ PC 「보유선」
// (`holdLineMode` — `'목표가보유선'|'손절선사용'`)과 그 옆 [완](`holdLineDone`).
// ★모드 쪽은 돈이 나가는 자리를 가른다★ — 「목표가보유」일 때만 전략폼에
// 보유선 칸이 서고(`StrategyForm.tsx:1554`) 그 칸에 든 수가 `hold_line_pct` 로
// 실린다(`:1011`·`:1033`). 그 칸이 실리면 엔진은 ★손절선을 아예 평가하지
// 않는다★(`scheduled_strategy_engine.py:804~808` — `elif` 다 · 보유선이 섰으면
// `stop_loss_pct` 로는 못 내려간다). ⟹ 집 PC 에서 「손절선사용」으로 두어
// 그 칸을 ⟪숨겨 둔⟫ 고객이 다른 PC·재설치 뒤에 폼을 열면 기본값
// 「목표가보유」로 돌아가 그 칸이 다시 섰다.
//   ★[완] 은 ⟪돈이 나가는 자리를 0개 가른다⟫ — 세고 적는다(§178)★ `holdLineDone`
//   은 요약 줄의 「·완」 한 토막(`formHoldSummaryLabel`)과 그 단추 색에만 쓰이고
//   등록 페이로드에는 ★0개★ 다(`StrategyForm.tsx` 에서 `holdDone` 이 닿는 자리가
//   그 둘뿐이다). 그래도 ⟪고객이 켜 둔 토글⟫ 이라 같이 따라오게 한다 —
//   모드와 한 쌍으로 그려지는 칸이다.
//   ★폰과 이름이 부딪히지 않는다 — 세고 적는다(§178)★ 폰 「보유선」 의
//   `holdMode` 는 ⟪눌리지 않는 드롭다운⟫ 이다(`app/(tabs)/system.tsx:485`
//   `<DropTrigger value={holdMode} />` — `onPress` 0개 · `setHoldMode` 는 복원
//   경로에서만 불린다) · 값도 `'목표가보유'`(선 없다) 한 가지뿐이고
//   `roundSettings['N차']` 안에 산다 · 폰 `settingsSync.ts:130` 이 제 입으로
//   「★안 맞춘 칸은 폰이 가진 값을 지킨다★」 라 서버로 보내지도 않는다.
//   ⟹ 맞출 상대가 애초에 0개다. 보유수량·반복매매와 ★같은 이유로 맨 위에★
//   둔다 — 폰의 `toServerCommon` 은 `roundSettings['1차']` 를 통째로 새로 쓴다.
// ★회차 1개(2026-10-13 추가 · 조각 `ᵈʳᵛ-ᵗⁱᵉʳˢʸⁿᶜ`)★ PC 「매수전략 › 회차」
// (`maxTiers` — 1~10). ★이 한 칸이 ⟪얼마가 나가는가⟫ 를 가른다★ — PC 의
// ⟪네 등록 경로 전부⟫ 가 이 값을 `dca_max_tiers` 로 싣는다(`StrategyForm.tsx:520`
// `limitStep` · `RegisterConfirmModal.tsx:163` · `ImageProposeModal.tsx:344` ·
// `AIRecommendations.tsx:313`·`:711` → `aiPickOrderPlan`). 회차는 ⟪배수⟫ 와
// 곱해져 총 투입액을 정하므로, 3 차로 둔 고객이 다른 PC 에서 10 차로 등록되면
// 같은 전략이 ⟪몇 배의 돈⟫ 을 쓴다. 그런데 이 칸만 그 PC 의 localStorage 에
// 남아 있어서, 집 PC 에서 「3차」로 둔 고객이 ★다른 PC·재설치 뒤★ 에 올린
// 전략은 말없이 ⟪기본값 3차⟫ 로 돌아갔다(10 차로 둔 고객에게는 ⟪일곱 차수가
// 사라진⟫ 전략이 등록된다).
//   ★서버 이름은 지어내지 않았다 — ⟪이미 쓰는 말⟫ 이 있다★ 백엔드 payload 에
//   `defaultRound`(`routes/settings.py:31` · 기본값 `"4차"`)가 선언돼 있고,
//   웹 트레이딩(`alpha-web-trading/src/components/SettingsModal.tsx:325`)이
//   ★같은 열 값(`'1차'~'10차'`)★ 으로 이미 그 칸을 읽고 쓴다. 폰
//   (`store/settings.ts` `round: '1차'`)도 같은 꼴이다. ⟹ PC 의 수(1~10)를
//   ★그 말(`'N차'`)로 번역해서★ 싣는다 — 네 번째 "같은 뜻 다른 이름"을
//   만들지 않는다. `defaultBuyRatio`·`defaultMultiplier` 와 같은 줄의 칸이라
//   `roundSettings` 밖(맨 위)이다.
//
// ── 값이 다른 말을 쓰는 자리 ──────────────────────────────────────────────
// `alarmSound`: 서버는 문자열("소리"/"무음"), PC·폰은 불린이라 변환한다.
// `defaultRound`: 서버·웹·폰은 `'N차'` 문자열, PC 는 수(1~10)라 변환한다.
// `strategyMode`·`aiMode`: PC 기본값이 이미 서버와 같은 말('실행'/'정지'·
// '포착'/'정지')이라 변환이 필요 없다 — 낡은 말을 쓰는 쪽은 폰이었다.

import type { EnvSettings } from '../store/useEnvSettingsStore'
import { FORM_SAVE_RECURSIVE_MAX } from './scheduledEntry'

/** 서버가 쓰는 이름의 공통 설정 — PATCH 본문으로 그대로 보낸다. */
export interface CommonServerSettings {
  maxBuyTotal?: string
  maxBuyPerStock?: string
  defaultBuyRatio?: string
  defaultMultiplier?: string
  consecutiveBuyBlock?: boolean
  strategyMode?: string
  aiMode?: string
  recommendLimit?: string
  alarmSound?: string
  /**
   * PC 「매수전략 › 회차」(`dca_max_tiers`) — ★`'1차'~'10차'` 문자열★ 이다.
   * 서버 payload(`routes/settings.py:31`)·웹 트레이딩 select·폰 저장소가
   * 전부 이 꼴을 쓰므로 PC 의 수(1~10)를 그 말로 번역해 싣는다(머리말 참고).
   */
  defaultRound?: string
  /**
   * PC 「목표선 › 보유수량」(%) — `'100'|'75'|'50'|'25'` 넷 중 하나.
   * 100 미만이면 등록이 `half_sell_pct` 를 싣는다(= 목표선에서 절반만 판다).
   * ★폰에는 맞출 상대가 0개다★(머리말 참고) — 그래서 `roundSettings` 밖이다.
   */
  holdQtyPct?: string
  /**
   * PC 「반복매매」 — `'사용'|'사용안함'` 둘 중 하나(`strategyMode`·`aiMode` 와
   * 같은 꼴이다). `'사용'` 이면 등록이 `recursive: true` 를 싣는다
   * (= 청산 뒤 엔진이 스스로 다시 진입한다).
   * ★폰에는 맞출 상대가 0개다★(머리말 참고) — 그래서 `roundSettings` 밖이다.
   */
  recursiveMode?: string
  /**
   * PC 「최대 반복 횟수」(`recursive_max_cycles` · 0~100) — ★빈칸·`'0'` 은
   * 「반복 0회」가 아니라 ⟪만료까지 무제한⟫ 이다★(`envRecursiveEntry.ts` 머리말).
   */
  recursiveMaxCycles?: string
  /**
   * PC 「보유선」 — `'목표가보유선'|'손절선사용'` 둘 중 하나.
   * `'목표가보유선'` 일 때만 전략폼에 보유선 칸이 서고, 그 칸이 실리면 엔진은
   * ★손절선을 평가하지 않는다★(머리말 참고).
   * ★폰에는 맞출 상대가 0개다★ — 그래서 `roundSettings` 밖이다.
   */
  holdLineMode?: string
  /** PC 「보유선 › [완]」 — 요약 줄의 「·완」 한 토막에만 쓰인다(페이로드 0개). */
  holdLineDone?: boolean
  roundSettings?: Record<string, Round1Common>
}

/**
 * 환경설정 「보유수량」 select 가 고르게 하는 값 전부
 * (`EnvSettingsModal.tsx:390` 의 option 목록과 ★같은 네 값★).
 * 서버에서 이 밖의 값이 오면 ★얹지 않는다★ — select 에 없는 값이 들어가면
 * 그 칸이 빈칸으로 그려져, 고객이 제 설정을 읽을 수 없게 된다.
 */
export const HOLD_QTY_CHOICES = ['100', '75', '50', '25'] as const

/**
 * 환경설정 「반복매매」 select 가 고르게 하는 값 전부
 * (`EnvSettingsModal.tsx` 의 option 둘과 ★같은 두 값★).
 * 서버에서 이 밖의 값이 오면 ★얹지 않는다★ — select 에 없는 값이 들어가면
 * 그 칸이 빈칸으로 그려져, 고객이 제 설정을 읽을 수 없게 된다.
 */
export const RECURSIVE_CHOICES = ['사용안함', '사용'] as const

/**
 * 환경설정 「보유선」 select 가 고르게 하는 값 전부
 * (`EnvSettingsModal.tsx:394` 의 option 둘과 ★같은 두 값★).
 * 서버에서 이 밖의 값이 오면 ★얹지 않는다★ — 특히 전략폼에만 있는 셋째 값
 * `'자동보유선'`(`StrategyForm.tsx:534`)은 환경설정 select 에 ★0개★ 라,
 * 얹으면 그 칸이 빈칸으로 그려져 고객이 제 설정을 읽을 수 없게 된다.
 */
export const HOLD_LINE_MODE_CHOICES = ['목표가보유선', '손절선사용'] as const

/**
 * 환경설정 「회차」 select 가 고르게 하는 수 전부
 * (`EnvSettingsModal.tsx:329` 의 option 열 개와 ★같은 열 값★).
 * 등록 경로들도 이 범위로 깎는다(`clamp(…, 1, 10)`).
 */
export const MAX_TIERS_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const

/**
 * PC 의 수(1~10) → 서버·웹·폰이 쓰는 말(`'N차'`).
 * ★select 에 없는 수는 ⟪깎지 않고 뺀다⟫★ — 0·11·2.5·NaN 같은 값을 억지로
 * 1 이나 10 으로 줄여 올리면 ⟪고객이 고른 적 없는 회차⟫ 가 다른 PC 에 가서
 * 돈이 그만큼 더(또는 덜) 나간다. 보낼 수 없으면 `undefined` 라 PATCH 본문에서
 * 빠지고, 그 PC 의 값은 어제와 한 바이트도 같다(§178).
 */
export function serverRoundLabel(raw: unknown): string | undefined {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return undefined
  if (!(MAX_TIERS_CHOICES as readonly number[]).includes(raw)) return undefined
  return `${raw}차`
}

/**
 * 서버·웹·폰이 쓰는 말(`'N차'`) → PC 의 수(1~10).
 * 그 꼴이 아니거나 범위 밖이면 `undefined` — PC 값을 그대로 둔다.
 */
export function parseServerRound(raw: unknown): number | undefined {
  if (typeof raw !== 'string') return undefined
  const m = /^(\d{1,2})차$/.exec(raw)
  if (!m) return undefined
  const n = Number(m[1])
  return (MAX_TIERS_CHOICES as readonly number[]).includes(n) ? n : undefined
}

/**
 * 「최대 반복 횟수」를 ★얹어도 되는가★ — 그 칸은 `type="number" min=0 max=100
 * step=1` 이고(`EnvSettingsModal.tsx`), 등록이 싣는 수는
 * `formSentRecursiveMaxCycles` 가 ★그 범위로 깎아★ 만든다.
 * ⟹ 범위 밖·소수·빈칸 아닌 비수(非數)를 얹으면 ★화면에 보이는 수와 실리는 수가
 * 달라진다★(예: 「200」이 보이는데 100 이 실린다) — 그래서 ⟪깎지 않고 뺀다⟫.
 * 빈칸(`''`)은 그 칸이 ⟪무제한⟫ 을 뜻하는 정식 값이라 얹는다.
 */
export function isSyncableRecursiveMaxCycles(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  if (raw === '') return true
  if (!/^\d{1,3}$/.test(raw)) return false
  const n = Number(raw)
  return n >= FORM_SAVE_RECURSIVE_MAX.min && n <= FORM_SAVE_RECURSIVE_MAX.max
}

/** 1차 매도전략 중 PC·폰 둘 다 뜻이 분명한 칸만. */
export interface Round1Common {
  targetPct?: string
  splitBuyN?: string
  splitBuyInterval?: string
  splitSellN?: string
  splitSellInterval?: string
  stopLossPct?: string
}

const ROUND1_KEY = '1차'

/** PC 설정 → 서버가 읽는 공통 이름. PATCH 본문을 그대로 만든다. */
export function toServerCommon(s: EnvSettings): CommonServerSettings {
  return {
    maxBuyTotal: s.totalBuyLimit,
    maxBuyPerStock: s.perStockBuyLimit,
    defaultBuyRatio: s.dropPct,
    defaultMultiplier: s.multiplier,
    consecutiveBuyBlock: s.blockConsecutive,
    strategyMode: s.strategyMode,
    aiMode: s.aiMode,
    recommendLimit: s.recommendLimit,
    alarmSound: s.alertSound ? '소리' : '무음',
    // select 에 없는 수는 올리지 않는다 — `undefined` 는 PATCH 본문에서 빠진다(§178).
    defaultRound: serverRoundLabel(s.maxTiers),
    holdQtyPct: s.holdQty,
    recursiveMode: s.recursive,
    // 옛 localStorage(`alpha-env-settings-v1`)에는 이 칸이 ★없다★ — `undefined` 는
    // JSON 에서 빠지므로 PATCH 본문이 한 바이트도 안 늘어난다(§178).
    recursiveMaxCycles: typeof s.recursiveMaxCycles === 'string' ? s.recursiveMaxCycles : undefined,
    holdLineMode: s.holdLineMode,
    // 옛 localStorage 에 이 칸이 없으면 `undefined` 라 PATCH 본문에서 빠진다(§178).
    holdLineDone: typeof s.holdLineDone === 'boolean' ? s.holdLineDone : undefined,
    roundSettings: {
      [ROUND1_KEY]: {
        targetPct: s.targetPct,
        splitBuyN: s.splitBuyCount,
        splitBuyInterval: s.splitBuyInterval,
        splitSellN: s.splitSellCount,
        splitSellInterval: s.splitSellInterval,
        stopLossPct: s.stopLossPct,
      },
    },
  }
}

/**
 * 서버 값을 PC 설정에 얹는다. ★서버가 이긴다★ — 다른 기기에서 마지막으로
 * 적은 값이 더 최신이라고 본다(토니 지시: 바뀔 때마다 서버에 적고, 실행할
 * 때 그 값을 가져온다). 서버에 없는 칸(처음 동기화)은 PC 값을 그대로 둔다.
 * ★서버에 없는 값 모양은 얹지 않는다★ select·토글이 고르게 하는 값일 때만
 * 얹고, 그 밖이면 PC 값을 지킨다.
 *
 * ★보유수량은 ⟪select 가 고르게 하는 네 값⟫ 일 때만 얹는다★ 그 밖의 값이면
 * PC 값을 그대로 둔다 — 지어낸 값으로 덮어쓰면 ⟪고객이 고른 적 없는 매도
 * 방식⟫ 으로 다음 등록이 나간다(§178).
 */
export function applyServerCommon(
  local: EnvSettings,
  server: Partial<CommonServerSettings> | null | undefined,
): EnvSettings {
  if (!server) return local
  const next: EnvSettings = { ...local }
  if (typeof server.maxBuyTotal === 'string') next.totalBuyLimit = server.maxBuyTotal
  if (typeof server.maxBuyPerStock === 'string') next.perStockBuyLimit = server.maxBuyPerStock
  if (typeof server.defaultBuyRatio === 'string') next.dropPct = server.defaultBuyRatio
  if (typeof server.defaultMultiplier === 'string') next.multiplier = server.defaultMultiplier
  if (typeof server.consecutiveBuyBlock === 'boolean') next.blockConsecutive = server.consecutiveBuyBlock
  if (typeof server.strategyMode === 'string') next.strategyMode = server.strategyMode as EnvSettings['strategyMode']
  if (typeof server.aiMode === 'string') next.aiMode = server.aiMode as EnvSettings['aiMode']
  if (typeof server.recommendLimit === 'string') next.recommendLimit = server.recommendLimit
  if (typeof server.alarmSound === 'string') next.alertSound = server.alarmSound === '소리'
  const serverTiers = parseServerRound(server.defaultRound)
  if (serverTiers !== undefined) next.maxTiers = serverTiers
  if (
    typeof server.holdQtyPct === 'string' &&
    (HOLD_QTY_CHOICES as readonly string[]).includes(server.holdQtyPct)
  ) {
    next.holdQty = server.holdQtyPct
  }
  if (
    typeof server.recursiveMode === 'string' &&
    (RECURSIVE_CHOICES as readonly string[]).includes(server.recursiveMode)
  ) {
    next.recursive = server.recursiveMode as EnvSettings['recursive']
  }
  if (isSyncableRecursiveMaxCycles(server.recursiveMaxCycles)) {
    next.recursiveMaxCycles = server.recursiveMaxCycles
  }
  if (
    typeof server.holdLineMode === 'string' &&
    (HOLD_LINE_MODE_CHOICES as readonly string[]).includes(server.holdLineMode)
  ) {
    next.holdLineMode = server.holdLineMode as EnvSettings['holdLineMode']
  }
  if (typeof server.holdLineDone === 'boolean') next.holdLineDone = server.holdLineDone

  const r1 = server.roundSettings?.[ROUND1_KEY]
  if (r1) {
    if (typeof r1.targetPct === 'string') next.targetPct = r1.targetPct
    if (typeof r1.splitBuyN === 'string') next.splitBuyCount = r1.splitBuyN
    if (typeof r1.splitBuyInterval === 'string') next.splitBuyInterval = r1.splitBuyInterval
    if (typeof r1.splitSellN === 'string') next.splitSellCount = r1.splitSellN
    if (typeof r1.splitSellInterval === 'string') next.splitSellInterval = r1.splitSellInterval
    if (typeof r1.stopLossPct === 'string') next.stopLossPct = r1.stopLossPct
  }
  return next
}
