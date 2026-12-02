// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * AI 포착 「간편 등록」이 **주문 접수 시간대를 고르게 하고 그 값을 실제로 보내는지**
 * 소스로 못박는다. (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ³ — 2026-09-11)
 *
 * ★왜 소스를 읽나★ `AIRecommendations.tsx` 는 vitest 렌더 대상이 아니다. 이 칸은
 * 순수 함수가 아니라 **고른 값이 요청에 실리느냐** 가 전부라, 셀렉트만 남고 배선이
 * 조용히 빠지는 꼴(또는 그 반대)을 잡으려면 이 방법뿐이다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없거나 블록을 못 가르면 깨뜨린다.
 * 잰 척하는 초록불이 배선이 빠진 것보다 나쁘다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/trading/AIRecommendations.tsx'),
  'utf-8',
)

/** `a` 로 시작해 `b` 직전까지를 잘라 낸다. 못 자르면 던진다(잰 척하지 않는다). */
function slice(a: string, b: string): string {
  const i = SRC.indexOf(a)
  const j = SRC.indexOf(b, i + a.length)
  if (i < 0 || j < 0) {
    throw new Error(`AIRecommendations.tsx 의 블록을 못 갈랐다: ${a} → ${b}`)
  }
  return SRC.slice(i, j)
}

/** 등록 요청을 만드는 곳. */
const BODY = slice('await createScheduled({', "note: 'AI포착 간편등록'")
/** 확인 팝오버 — 고르는 칸이 그려지는 곳. */
const MODAL = slice('{confirmItem && confirmItem.suggested && (', '아니오')

describe('AI 포착 간편 등록 — 주문 접수 시간대', () => {
  it('국내주식일 때만 고른 값을 보낸다 (그 밖의 자산군은 JSON 에 안 실린다)', () => {
    expect(BODY).toContain('venue: isStock ? venuePick : undefined,')
  })

  it('확인 팝오버가 국내주식일 때 셀렉트를 그린다', () => {
    expect(MODAL).toContain('{isStock && (')
    expect(MODAL).toContain('setVenue(e.target.value as ScheduledVenueFormChoice)')
  })

  it('고를 값·글자를 화면에서 다시 적지 않는다 — `scheduledVenue` 한 벌에서 뽑는다', () => {
    expect(MODAL).toContain('venueChoices.map')
    expect(MODAL).toContain('scheduledVenueChoiceLabel(c)')
    // 시간표를 이 화면에 베껴 적으면 등록 폼과 조용히 갈린다.
    expect(SRC).not.toContain('09:00~15:30')
    expect(SRC).not.toContain('08:00~20:00')
  })

  it('기본값은 `auto` — 이 화면이 여태 등록하던 값과 같다', () => {
    expect(SRC).toContain('useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)')
  })

  it('등록 중에는 못 바꾼다 — 보낸 값과 화면이 갈리지 않게', () => {
    expect(MODAL).toContain('disabled={submitting}')
  })

  it('국내주식 판정은 엔진과 같은 규칙이다', () => {
    expect(SRC).toContain("const isStock = assetClass === 'stock'")
  })
})

/**
 * 고른 칸이 **이 계좌의 증권사로 통하는지** 팝오버가 대조해서 말하는지.
 * (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ³ᵇ — 2026-09-11)
 *
 * 기본값 `auto`(SOR)는 20:00 까지 주문을 내는데, 그 계좌의 증권사가 넥스트레이드
 * 회원이 아니면 15:30 이후 주문이 거절되고 3연속이면 전략이 영구 정지된다.
 * 등록 폼·진행중 카드는 이미 대조하는데 이 팝오버만 0건이었다.
 */
describe('AI 포착 간편 등록 — 넥스트레이드 회원 대조', () => {
  it('판정을 화면에서 다시 쓰지 않는다 — `nxtVenueNote` 한 벌을 부른다', () => {
    /* ★한 줄로 붙여 쓰지 않는 이유★ `scripts/check_tracked_imports.py` 는 소스에서
       import 구문 꼴을 **문자열 안이든 아니든** 골라내 실제 파일을 찾는다. 여기서
       대조하는 경로는 `AIRecommendations.tsx`(src/components/trading/) 기준이라
       이 파일(src/lib/) 기준으로 풀면 없는 경로가 되어 게이트가 헛걸린다.
       끊어 적어도 「그 import 문이 그 경로로 있다」는 대조는 그대로다. */
    expect(SRC).toMatch(/import \{ nxtVenueNote \} from/)
    expect(SRC).toContain("/lib/nxtVenueNote'")
    expect(MODAL).toContain('const note = nxtVenueNote({')
    // 문구를 이 화면에 베껴 적으면 등록 폼·카드와 조용히 갈린다.
    expect(SRC).not.toContain('넥스트레이드 회원 목록에 없습니다')
    expect(SRC).not.toContain('3회 연속')
  })

  it('그 계좌의 증권사와 서버 목록을 넣어 부른다', () => {
    expect(MODAL).toContain('brokerType: activeInst?.brokerType,')
    expect(MODAL).toContain('members: nxtMembers,')
    expect(MODAL).toContain('venue: venuePick,')
  })

  it('이름표를 지어내지 않는다 — 모르면 받은 id 를 그대로 쓴다', () => {
    /* ★상수 함수를 넘기지 않는다★ `label` 은 **두 자리**에서 불린다 — ⑴ 내 계좌의
       `brokerType`, ⑵ `nxtMemberListText` 가 넘기는 **남의 증권사들**. 종전의
       `(id) => activeInst?.brokerName?.trim() || id` 는 `id` 를 아예 안 보는 상수라
       ⑵ 에서 회원 목록이 통째로 내 증권사 이름이 되고, `nxtMemberChips` 가 이름으로
       중복을 지워 목록이 한 칸·`total` 이 1 로 접혔다(`nxtVenueLabel` 머리말).
       판정은 그 한 벌이 쥐고, 여기서 못박는 것은 **그 한 벌을 넘기는 배선**이다. */
    expect(MODAL).toContain('label: nxtVenueLabel(activeInst),')
    expect(MODAL).not.toContain('brokerName?.trim() || id')
  })

  it('그릴 말이 없으면 한 글자도 안 그린다 (§178 — 목록을 못 받았을 때)', () => {
    expect(MODAL).toContain('if (!note) return null')
  })

  it('경고색은 `warn` 일 때만 — 확인 문구는 옅은 한 줄이다', () => {
    expect(MODAL).toContain("note.tone === 'warn'")
    expect(MODAL).toContain('border-loss/40')
  })

  it('조회는 «팝오버를 연» 국내주식 계좌일 때만 한다 (저사양 PC — 상시 폴링 화면)', () => {
    expect(SRC).toContain('if (!isStock || !confirmItem || nxtMembers !== null) return')
    //: ★조회는 「한 번」 이다 — 2026-10-09 부터 그 한 번에서 칸을 ★둘★ 견다★
    //: `fetchNxtMemberBrokers` 는 `GET /api/venues` 에서 회원 목록만 남기고 `venues[]`
    //: (그 날만 다른 시간표)를 버렸다 — 셀렉트 아래 한 줄이 그것을 쓰므로
    //: `fetchVenuesMeta` 로 바꿨다. ★그렇다고 조회가 늘지는 않는다★ — 같은 한 번 ·
    //: 같은 `useEffect` 다(배선은 `scheduledVenueFormTodayWiring.test.ts` 가 세운다).
    expect(SRC).toContain('fetchVenuesMeta().then(({ nxtMemberBrokers: rows, venues }) => {')
    expect(SRC).toContain('if (rows) setNxtMembers(rows)')
  })

  /* ★조회가 «실패로 끝난» 회를 «아직 오는 중» 과 갈라 화면이 말한다★
     `fetchNxtMemberBrokers()` 는 실패하면 `null` 이고 재시도가 없다. 종전에는
     그 `null` 을 버려서 두 회가 같은 침묵이었고, 그 침묵이 화면이 닫힐 때까지
     이어졌다 — 그동안 기본값 `auto`(SOR)는 20:00 까지 주문을 낸다.
     경고 문구 자체는 `nxtVenueNote` 한 벌이 내므로, 여기서 못박는 것은
     **그 사실을 넘기는 배선**이다. */
  it('회원 목록 조회 실패를 버리지 않고 `nxtVenueNote` 에 넘긴다', () => {
    expect(SRC).toContain('setNxtMembersFailed(rows === null)')
    expect(SRC).toContain('membersFailed: nxtMembersFailed,')
  })

  it('조회 실패는 `[]` 가 아니라 `null` 로 남는다 — 모든 증권사에 경고가 붙지 않게', () => {
    // `rows` 가 null 이면 setState 를 아예 안 부른다 → 초기값 null 유지.
    expect(SRC).toContain('useState<string[] | null>(null)')
  })
})

/**
 * 회원 증권사 계좌면 이 팝오버에서도 **장전·장후(NXT)를 고를 수 있는지**.
 * (BACKLOG ⁿˣᵗ-a — 2026-09-17)
 *
 * ★무엇을 못박나★ 등록 폼(`StrategyForm`)은 이미 회원 계좌에 NXT 칸을 여는데
 * 이 팝오버는 `SCHEDULED_VENUE_CHOICES` 를 직접 읽어 `auto`·`krx` 둘만 줬다 —
 * **같은 계좌인데 어느 화면에서 등록하느냐로 고를 수 있는 값이 갈렸다.**
 * 판정을 여기서 따로 하면 그 갈림이 조용히 되살아난다.
 */
describe('AI 포착 간편 등록 — 회원 계좌면 NXT 를 고를 수 있다', () => {
  it('판정을 화면에서 다시 하지 않는다 — 등록 폼과 같은 두 함수를 부른다', () => {
    expect(SRC).toContain('scheduledVenueFormChoices()')
    expect(SRC).toContain('scheduledVenueFormValue(venue, venueChoices)')
    // 회원 여부를 이 화면에서 직접 세면 폼과 갈린다.
    expect(SRC).not.toContain('nxt_member_brokers')
  })

  it('셀렉트·보내는 값·경고가 «같은 한 값»(`venuePick`)을 본다', () => {
    expect(MODAL).toContain('value={venuePick}')
    expect(BODY).toContain('venuePick')
    expect(MODAL).toContain('venue: venuePick,')
    // 화면에 없는 값이 등록되지 않게 — state(`venue`) 를 그대로 보내면 안 된다.
    expect(BODY).not.toContain('venue: isStock ? venue : undefined,')
  })

  it('값의 표를 이 화면에 베껴 적지 않는다', () => {
    expect(SRC).not.toContain("'nxt'")
    expect(SRC).not.toContain('넥스트레이드(NXT)')
  })
})
