// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 이미지 제안 「일괄 등록」이 **주문 접수 시간대를 고르게 하고 그 값을 실제로 보내는지**
 * 소스로 못박는다. (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ³ᵃ¹ — 2026-09-11)
 *
 * ★왜 소스를 읽나★ `ImageProposeModal.tsx` 는 vitest 렌더 대상이 아니다. 이 칸은
 * 순수 함수가 아니라 **고른 값이 요청에 실리느냐** 가 전부라, 셀렉트만 남고 배선이
 * 조용히 빠지는 꼴(또는 그 반대)을 잡으려면 이 방법뿐이다. 형제 둘
 * (`aiPickVenueSource.test.ts` · `conditionVenueSource.test.ts`)과 같은 꼴로 둔다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없거나 블록을 못 가르면 깨뜨린다.
 * 잰 척하는 초록불이 배선이 빠진 것보다 나쁘다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/modals/ImageProposeModal.tsx'),
  'utf-8',
)

/** `a` 로 시작해 `b` 직전까지를 잘라 낸다. 못 자르면 던진다(잰 척하지 않는다). */
function slice(a: string, b: string): string {
  const i = SRC.indexOf(a)
  const j = SRC.indexOf(b, i + a.length)
  if (i < 0 || j < 0) {
    throw new Error(`ImageProposeModal.tsx 의 블록을 못 갈랐다: ${a} → ${b}`)
  }
  return SRC.slice(i, j)
}

/** 등록 요청을 만드는 곳(배치 루프 안). */
const BODY = slice('await createScheduled({', "note: 'AI 이미지 전략등록(배치)'")
/** 고르는 칸이 그려지는 곳. */
const FIELD = slice('htmlFor="image-venue"', '</div>')

describe('이미지 제안 일괄 등록 — 주문 접수 시간대', () => {
  it('국내주식일 때만 고른 값을 보낸다 (그 밖의 자산군은 JSON 에 안 실린다)', () => {
    expect(BODY).toContain('venue: isStock ? venuePick : undefined,')
  })

  it('배치 루프 «안» 에서 보낸다 — 종목 하나에만 걸리지 않는다', () => {
    const loop = slice('for (const it of items) {', 'ok += 1')
    expect(loop).toContain('venue: isStock ? venuePick : undefined,')
  })

  it('셀렉트가 그려지고 고른 값이 그 state 로 들어간다', () => {
    expect(FIELD).toContain('value={venuePick}')
    expect(FIELD).toContain('setVenue(e.target.value as ScheduledVenueFormChoice)')
  })

  it('고를 값·글자를 이 화면에서 다시 적지 않는다 — `scheduledVenue` 한 벌에서 뽑는다', () => {
    expect(FIELD).toContain('venueChoices.map')
    expect(FIELD).toContain('scheduledVenueChoiceLabel(c)')
  })

  it('기본값은 `auto` — 안 건드린 고객의 등록이 오늘과 같아야 한다', () => {
    expect(SRC).toContain('useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)')
  })

  it('시간표를 이 화면에 다시 적지 않는다 (한 벌에서만 온다)', () => {
    expect(SRC).not.toContain('09:00~15:30')
    expect(SRC).not.toContain('08:00~20:00')
  })

  it('한 칸이 «배치 전부» 에 걸린다고 말한다 — 고객이 모르고 누르지 않게', () => {
    expect(FIELD).toContain('전부에 같이 적용됩니다')
  })

  it('텔레그램 [예] 에도 같이 걸린다고 말한다 — 그리고 «발송 시점» 의 값이라고 말한다', () => {
    expect(FIELD).toContain('텔레그램 발송')
    expect(FIELD).toContain('같이 적용됩니다')
    expect(FIELD).toContain('보낼 때 고른 값으로 갑니다')
    // ★거짓말이 남아 있으면 깨뜨린다★ 배선이 붙은 뒤에도 「적용되지 않습니다」가
    //  남아 있으면 화면이 되는 일을 안 된다고 말한다(§178).
    expect(FIELD).not.toContain('적용되지 않습니다')
  })

  it('텔레그램 발송 호출도 같은 값을 싣는다 — 누른 곳에 따라 시간대가 갈리지 않게', () => {
    const send = slice('const handleSendTelegram = async () => {', 'const handleRegisterBatch')
    expect(send).toContain('postImagePropose(')
    expect(send).toContain('venue: isStock ? venuePick : undefined,')
    // 계좌와 같은 호출 한 벌에 실린다 — 둘이 갈리면 같은 화면의 두 버튼이 다른 일을 한다.
    expect(send).toContain('instanceId: targetInst?.backendId,')
  })

  it('「체결 거래소 지정」이라고 말하지 않는다 (§178 — 어댑터는 venue 를 받지도 않는다)', () => {
    expect(FIELD).toContain('실제 체결 거래소는 증권사가 정합니다')
  })
})

/**
 * 고른 칸이 **이 계좌의 증권사로 통하는지** 이 창도 대조해서 말하는지,
 * 그리고 **이 창도 형제 넷과 같은 세 칸을 여는지**. (BACKLOG ⁿˣᵗ-a — 2026-09-17 ·
 * ᵈʳᵛ-h⁴ᵐ⁶¹ 에서 «열지 않는다» 를 뒤집었다 — 2026-09-25)
 *
 * ★종전에는 이 창만 갈라 두었다 — 근거가 없어졌다★ 갈라 둔 이유는 이 창의 셀렉트가
 * 인앱 [예] **와 [텔레그램 발송] 양쪽**에 실리는데 그쪽 백엔드
 * (`PROPOSAL_VENUE_CHOICES`)가 `nxt` 를 400 으로 거절한다는 것이었다. 그런데 그
 * 거절의 근거는 다시 「PC 등록 폼도 auto·krx 둘뿐이다」 하나였고, PC 는 그 잣대를
 * 2026-09-25 에 걷어냈다(`scheduledVenueFormChoices` docstring ⓐⓑⓒ — 백엔드에 회원
 * 게이트가 없고, 회원 목록은 «정보용» 이며, 조회가 한 번 실패하면 영영 못 고른다).
 * 그래서 같은 회차에 **백엔드가 셋을 받게** 하고 이 창도 형제 넷과 같은 한 벌을 쓴다.
 *
 * ★막는 대신 말한다★ 기본값 `auto` 가 20:00 까지 주문을 내는 것은 이 창도 같고,
 * 여기는 한 번에 N개가 걸린다 — 경고는 `nxtVenueNote` 한 벌이 형제 넷과 똑같이 한다.
 */
describe('이미지 배치 등록 — 넥스트레이드 회원 대조', () => {
  it('★이 창도 형제 넷과 «같은 세 칸» 을 연다 — 이 창에서만 NXT 를 못 고르지 않는다★', () => {
    // 고를 값은 한 벌에서만 온다. 이 창이 제 목록을 다시 들면 또 갈린다.
    expect(FIELD).toContain('venueChoices.map')
    expect(SRC).toContain('scheduledVenueFormChoices()')
    expect(SRC).toContain('useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)')
    // 백엔드가 그 셋을 실제로 받는지는 `tests/test_proposal_batch_venue.py` 가 센다.
    expect(SRC).toContain('PROPOSAL_VENUE_CHOICES')
  })

  it('경고 문구를 화면에서 다시 쓰지 않는다 — `nxtVenueNote` 한 벌을 부른다', () => {
    /* 한 줄로 붙여 쓰지 않는 이유는 형제(`aiPickVenueSource.test.ts`)와 같다 —
       `scripts/check_tracked_imports.py` 가 문자열 안의 import 꼴도 골라내 실제
       파일을 찾는데, 여기 적힌 경로는 `ImageProposeModal.tsx` 기준이다. */
    expect(SRC).toMatch(/import \{ nxtVenueNote \} from/)
    expect(SRC).toContain("/lib/nxtVenueNote'")
    expect(SRC).toContain('const note = nxtVenueNote({')
    expect(SRC).not.toContain('넥스트레이드 회원 목록에 없습니다')
    expect(SRC).not.toContain('3회 연속')
  })

  it('★활성 계좌가 아니라 «등록될» 계좌로 잰다★', () => {
    // 이 창은 언제나 국내주식 계좌를 따로 골라 등록한다(`pickImageProposeTarget`).
    expect(SRC).toContain('brokerType: targetInst?.brokerType,')
    // 이름표도 그 계좌로 만든다 — 상수를 넘기면 회원 목록이 통째로 그 이름이 된다
    // (까닭은 `nxtVenueLabel` 머리말 · 형제 `aiPickVenueSource.test.ts`).
    expect(SRC).toContain('label: nxtVenueLabel(targetInst),')
    expect(SRC).not.toContain('brokerName?.trim() || id')
  })

  it('그릴 말이 없으면 한 글자도 안 그린다 (§178 — 목록을 못 받았을 때)', () => {
    expect(SRC).toContain('if (!note) return null')
    expect(SRC).toContain("note.tone === 'warn'")
  })

  it('조회는 국내주식일 때만·한 번만 하고, 실패하면 `null` 로 남는다', () => {
    expect(SRC).toContain('if (!isStock || nxtMembers !== null) return')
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
    // `[]` 로 떨어뜨리면 «모든 증권사가 비회원» 이 되어 전부에 경고가 붙는다.
    expect(SRC).toContain('useState<string[] | null>(null)')
  })
})
