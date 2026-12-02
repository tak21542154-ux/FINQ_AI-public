// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 전략패널 **등록 폼**이 주문 접수 시간대를 고르게 하고 그 값을 실제로 보내는지
 * 소스로 못박는다. (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ³ᵃ² — 2026-09-11)
 *
 * ★이 파일이 마지막 하나다★ `createScheduled` 를 부르는 PC 다섯 곳 중
 * `StrategyForm`·`AIRecommendations`·`RegisterConfirmModal`·`ImageProposeModal`
 * 넷은 이미 이 값을 보낸다. 여기가 안 보내던 마지막 자리였다.
 *
 * ★왜 소스를 읽나★ `ScheduledStrategyPanel.tsx` 는 vitest 렌더 대상이 아니다.
 * 이 칸은 순수 함수가 아니라 **고른 값이 요청에 실리느냐** 가 전부라, 셀렉트만
 * 남고 배선이 조용히 빠지는 꼴(또는 그 반대)을 잡으려면 이 방법뿐이다.
 *
 * ★같은 파일 안에 «바꾸기» 셀렉트가 따로 있다(`VenueRow`, `29d8fa8f8`)★
 * 그래서 파일 전체가 아니라 **등록 폼 블록만** 갈라 읽는다 — 두 벌이 섞이면
 * 등록 칸이 통째로 빠져도 초록불이 난다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없거나 블록을 못 가르면 깨뜨린다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
  'utf-8',
)

/** `a` 로 시작해 `b` 직전까지를 잘라 낸다. 못 자르면 던진다(잰 척하지 않는다). */
function slice(a: string, b: string): string {
  const i = SRC.indexOf(a)
  const j = SRC.indexOf(b, i + a.length)
  if (i < 0 || j < 0) {
    throw new Error(`ScheduledStrategyPanel.tsx 의 블록을 못 갈랐다: ${a} → ${b}`)
  }
  return SRC.slice(i, j)
}

/** 등록 요청을 만드는 곳. */
const BODY = slice('await createScheduled({', "toastSuccess('예약 매매 등록 완료')")
/** 등록 폼에서 고르는 칸이 그려지는 곳 — 「바꾸기」 셀렉트(`VenueRow`)와 갈라 읽는다. */
const FORM = slice("<span className=\"text-xxs text-slate-400\">주문 접수</span>", '{/* 만료 */}')

describe('전략패널 등록 폼 — 주문 접수 시간대', () => {
  it('국내주식일 때만 고른 값을 보낸다 (그 밖의 자산군은 JSON 에 안 실린다)', () => {
    expect(BODY).toContain("venue: ac === 'stock' ? venuePick : undefined,")
  })

  it('국내주식일 때만 셀렉트를 그린다', () => {
    expect(FORM).toContain('setVenue(e.target.value as ScheduledVenueFormChoice)')
    expect(SRC).toContain("{ac === 'stock' && (")
  })

  it('고를 값·글자를 화면에서 다시 적지 않는다 — `scheduledVenue` 한 벌에서 뽑는다', () => {
    expect(FORM).toContain('venueChoices.map')
    expect(FORM).toContain('scheduledVenueChoiceLabel(c)')
    // 시간표를 **그리는 자리에** 베껴 적으면 형제 넷과 조용히 갈린다.
    // (파일 위쪽 주석에는 근거로 같은 글자가 있다 — 그것은 화면에 안 나간다.)
    expect(FORM).not.toContain('09:00~15:30')
    expect(FORM).not.toContain('08:00~20:00')
  })

  it('기본값은 `auto` — 이 폼이 여태 등록하던 값과 같다', () => {
    expect(SRC).toContain('useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)')
  })

  it('고른 칸이 이 계좌로 통하는지 `nxtVenueNote` 한 벌로 대조한다', () => {
    expect(FORM).toContain('nxtVenueNote({')
    expect(FORM).toContain('members: nxtMembers,')
    // 판정을 화면에서 다시 계산하면 형제 넷과 갈린다.
    expect(FORM).not.toContain('includes(')
  })

  /**
   * ★회원 목록 조회가 **실패로 끝난** 회에도 말한다 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ — 2026-09-24)★
   * `nxtMembers === null` 하나가 「아직 오는 중」과 「받기 실패」를 겹쳐 쥐고 있었고
   * 조회 재시도가 없어(deps 가 `nxtMembers` 다) 한 번 실패하면 이 패널을 떠날 때까지
   * 대조가 한 글자도 안 섰다. 그동안 기본값 `auto`(SOR)는 20:00 까지 주문을 낸다.
   */
  it('조회가 실패로 끝났으면 그 사실을 `nxtVenueNote` 에 넘긴다 — 침묵하지 않는다', () => {
    expect(FORM).toContain('membersFailed: nxtMembersFailed,')
    // 실패를 «버리는» 종전 한 줄이 남아 있으면 안 된다.
    expect(SRC).not.toMatch(/then\(\(rows\) => \{ if \(alive && rows\)/)
    // 성공하면 다시 내린다 — 한 번 실패한 뒤 목록이 와도 경고가 남으면 거짓이다.
    expect(SRC).toContain('setNxtMembersFailed(rows === null)')
  })

  /**
   * ★줄 목록에도 이제 넘긴다 — 다만 **한 번만** 선다 (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ)★
   * `NxtRowNote` 가 그려지는 자리는 **두 곳**이고(`active_items`·`paused_items` ·
   * 「종료」 목록 `closed_items` 에는 0곳 — 주문이 안 나가므로 옳다) 둘 다 **전략
   * 한 줄마다** 그린다. 실패 갈래는 증권사 이름만 다르므로 그대로 넘기면 국내주식
   * `auto` 전략이 N개인 고객 화면에 **같은 붉은 상자가 N개** 선다. 그래서 어느 줄에
   * 세울지는 판정 한 벌(`scheduledRowNxtFailureRowIds`)이 고르고, 화면은 그 답만 쓴다.
   */
  it('줄 목록도 실패를 말한다 — 다만 판정 한 벌이 고른 줄에만 선다', () => {
    const rows = SRC.match(
      /<NxtRowNote s=\{s\} instances=\{instances\} members=\{nxtMembers\} membersFailed=\{nxtFailureRowIds\.has\(s\.id\)\} \/>/g,
    )
    expect(rows?.length).toBe(2)
    // 실패를 통째로 버리던 종전 꼴이 남아 있으면 안 된다.
    expect(SRC).not.toContain('<NxtRowNote s={s} instances={instances} members={nxtMembers} />')
    // 판정을 화면이 다시 하지 않는다 — 그리는 순서 그대로 한 벌에 넘긴다.
    expect(SRC).toContain('scheduledRowNxtFailureRowIds({')
    expect(SRC).toContain('rows: [...active_items, ...paused_items],')
    expect(SRC).toContain('membersFailed: nxtMembersFailed,')
  })

  /**
   * ★거래소를 «바꾸기» 전 확인창은 줄 목록과 다르다★ 누를 때 한 번만 뜨므로
   * 겹쳐 설 자리가 없다. 목록을 못 받은 채 넓히는 쪽(auto·nxt)으로 바꾸면 회원인지
   * 모르는 채 20:00 까지 주문을 내게 되고, 3연속 거절 정지는 되돌릴 수 없다.
   */
  it('거래소를 바꾸기 전 확인창에도 실패 사실을 넘긴다', () => {
    const pick = SRC.slice(SRC.indexOf('const onPickVenue'))
    expect(pick.slice(0, 1600)).toContain('membersFailed: nxtMembersFailed,')
  })

  it('첫 국내주식 전략을 만드는 고객에게도 회원 목록을 받는다', () => {
    // 여태 조회 조건이 `hasStockRow` 뿐이라, 돌고 있는 국내주식 전략이 0건이면
    // 등록 폼을 열어도 대조가 한 글자도 안 그려졌다.
    expect(SRC).toContain("const wantNxtMembers = hasStockRow || (showForm && ac === 'stock')")
    expect(SRC).toContain('need: wantNxtMembers,')
  })

  /**
   * ★한 번 실패하면 이 패널을 떠날 때까지 못 읽던 것 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ᶠᵒᶜ⁾ · 2026-09-26)★
   * 옛 가드는 `if (!wantNxtMembers || nxtMembers !== null) return` 하나였다 — 실패하면
   * 값이 `null` 에 머물고 deps 도 그 `null` 뿐이라 다시 나갈 길이 **0곳**이었다.
   * 그 글자가 되살아나면 결함도 같이 되살아나므로 여기서 막는다.
   */
  it('조회가 실패한 회에는 다시 묻는다 — 옛 「한 번만」 가드가 없다', () => {
    expect(SRC).not.toContain('if (!wantNxtMembers || nxtMembers !== null) return')
    // 판정은 화면에서 다시 하지 않는다 — 순수함수 한 벌(`lib/rereadAfterFail`)이 쥔다.
    // (경로를 통째로 적지 않는다 — `check_all.py` 의 「import 누락」 검사가 이 시험
    //  파일 자신의 import 로 읽어 깨진 경로라고 말한다.)
    //: ★한 import 문에서 **둘 이상** 받는 것은 막지 않는다 (2026-10-03 · 조각 ᵈʳᵛ-ⁿˣᵗˡˢᵗ)★
    //:   재시도 간격(`NXT_MEMBERS_RETRY_MS`)은 이 패널의 지역 상수였다 — 같은 조회를
    //:   하는 화면이 둘이 되면서 **판정과 같은 자리**(`lib/rereadAfterFail`)로 옮겼다.
    //:   이 잠금이 지켜야 하는 것은 «그 판정을 화면에서 다시 하지 않는다» 이고,
    //:   import 문에 이름이 몇 개 서는지가 아니다.
    expect(SRC).toMatch(/\{ shouldRereadAfterFail[,}]/)
    expect(SRC).toContain("lib/rereadAfterFail'")
    expect(SRC).toContain('if (!shouldRereadAfterFail({')
    // 「이미 받았으면 다시 안 묻는다」가 그 함수에 넘어가야 호출이 안 는다.
    expect(SRC).toContain('have: nxtMembers !== null,')
  })

  it('다시 물을 «때»는 이 패널이 이미 도는 주기 조회다 — 새 타이머를 안 만든다', () => {
    // `load()` 가 틱을 올리고, 그 틱이 조회 효과의 deps 에 들어 있어야 한다.
    expect(SRC).toContain('setRereadTick((n) => n + 1)')
    expect(SRC).toContain('}, [wantNxtMembers, nxtMembers, nxtMembersAt, rereadTick])')
    // 새 setInterval 은 늘리지 않는다(저사양 PC — `setVisibleInterval` 한 자리뿐).
    expect(SRC.match(/setVisibleInterval\(/g)?.length).toBe(1)
    expect(SRC).not.toContain('setInterval(')
  })

  it('같은 조회가 두 번 나가지 않게 «시작할 때» 시각을 올린다', () => {
    const eff = SRC.slice(SRC.indexOf('if (!shouldRereadAfterFail({'))
    const i = eff.indexOf('setNxtMembersAt(Date.now())')
    const j = eff.indexOf('fetchVenuesMeta()')
    expect(i).toBeGreaterThan(-1)
    expect(j).toBeGreaterThan(-1)
    expect(i).toBeLessThan(j)
  })
})

/**
 * 회원 증권사 계좌면 이 폼에서도 **장전·장후(NXT)를 고를 수 있는지**.
 * (BACKLOG ⁿˣᵗ-a — 2026-09-17)
 *
 * ★무엇을 못박나★ 이 폼은 회원 목록을 **이미 들고 있으면서도**(바로 위 시험)
 * 고를 값은 `SCHEDULED_VENUE_CHOICES` 를 직접 읽어 `auto`·`krx` 둘만 줬다 —
 * 같은 계좌인데 등록 폼(`StrategyForm`)에서는 NXT 가 서고 여기서는 안 섰다.
 */
describe('전략패널 등록 폼 — 회원 계좌면 NXT 를 고를 수 있다', () => {
  it('판정을 화면에서 다시 하지 않는다 — 등록 폼과 같은 두 함수를 부른다', () => {
    expect(SRC).toContain('scheduledVenueFormChoices()')
    expect(SRC).toContain('scheduledVenueFormValue(venue, venueChoices)')
    expect(SRC).not.toContain('nxt_member_brokers')
  })

  it('셀렉트·보내는 값·경고가 «같은 한 값»(`venuePick`)을 본다', () => {
    expect(FORM).toContain('value={venuePick}')
    expect(FORM).toContain('venue: venuePick,')
    // 화면에 없는 값이 등록되지 않게 — state(`venue`) 를 그대로 보내면 안 된다.
    expect(BODY).not.toContain("venue: ac === 'stock' ? venue : undefined,")
  })

  /**
   * ★같은 파일의 «바꾸기» 셀렉트도 등록 칸과 같은 세 칸이다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
   * 종전에는 「회원 증권사 계좌일 때만」이었다. 그래서 회원 목록에 안 뜨는 증권사
   * 고객과 `GET /api/venues` 가 한 번 실패한 고객은 **새 전략도, 돌고 있는 전략도**
   * 장전·장후(08:00~20:00)로 못 돌렸다. 목록은 백엔드가 «정보용» 이라 적어 둔
   * 것이므로 그것으로 칸을 숨기면 실제 회원까지 막으면서 단정하는 셈이다(§178).
   */
  it('★«바꾸기» 셀렉트가 등록 칸과 한 벌이다 — 판정을 화면이 또 적지 않는다★', () => {
    expect(SRC).toContain('scheduledVenueEditChoices(s.asset_class, s.venue)')
    // 회원 여부를 화면이 손으로 대조하면 갈린다
    // (위 시험의 `not.toContain('nxt_member_brokers')` 가 그 원본도 함께 막는다).
    expect(SRC).not.toMatch(/nxtMembers\??\.includes\(/)
  })

  /* ★칸을 연 대신 «누르기 전에» 묻는다 (2026-09-25)★ 비회원 증권사 계좌에서 15:30
     이후 거절이 3연속 쌓이면 서킷브레이커가 전략을 **영구 정지**시키고 자동 재개가
     없다 — 거래소는 되돌릴 수 있어도 그 정지는 못 되돌린다. 줄 아래 경고는 «저장된»
     값을 말하므로 바꾼 뒤에야 떴다. 폰 `(tabs)/scheduled.tsx` 와 같은 꼴이다. */
  it('★위험한 쪽으로 바꿀 때만 확인을 받는다 — 판정·문구는 줄 경고와 한 벌이다★', () => {
    const fn = SRC.slice(SRC.indexOf('const onPickVenue'), SRC.indexOf('const [resumingId'))
    expect(fn).toContain('scheduledRowNxtNote({')
    expect(fn).toContain("warn?.tone === 'warn'")
    expect(fn).toContain('confirm(')
    // 문구를 화면이 새로 짓지 않는다 — 줄 아래 경고와 같은 글자여야 한다.
    expect(fn).toContain('${warn.text}')
    // 좁히는 쪽·회원 계좌·모의 계좌에는 안 묻는다 — 그 판정은 `scheduledRowNxtNote`
    // 안에 한 벌로만 있다(`krx` → null · `mock` → null).
    expect(fn).not.toContain("=== 'krx'")
  })
})
