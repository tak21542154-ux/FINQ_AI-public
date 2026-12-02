/**
 * ★백엔드가 꺼져 있을 때의 「성공」은 실계좌를 본 것이 아니다
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²)★
 *
 * 실측 — `Step2Broker.handleTest` 는 `checkBackendHealth()` 가 false 면 fallback 으로
 * 내려간다. 거기서 키 불요(OCX) 방식은 **아무것도 안 보고** `success` 를 적고,
 * 키 방식은 `apiKey.length >= 16` **글자 수만** 보고 `success` 를 적는다.
 * 그런데 화면은 그 경우에도 「연결 성공! **실계좌가 확인되었습니다.**」 라고 적었다 —
 * 확인한 것은 글자 수뿐이고, 증권사에는 한 번도 닿지 않았다. §178 자리다.
 *
 * ★왜 「어느 길로 났는지」를 같이 실어야 하나★ `testResult` 는 `'success' | 'fail' | null`
 * 뿐이라 백엔드가 실제로 계좌를 확인한 성공과 형식만 본 성공이 **같은 값**이었다.
 * 화면이 둘을 가르려면 결과와 함께 그 근거를 들고 있어야 한다.
 *
 * ★지어내지 않는다 (§178)★
 * · `backend` — 백엔드 `POST /api/brokers/test` 가 답한 경우에만 「실계좌가 확인되었습니다」.
 * · `offline` — 서버에 닿지 못했다고 **먼저** 말하고, 무엇까지 봤는지(형식 / 아무것도)를
 *   그 방식에 맞게 적는다. 「성공」이라는 말을 쓰지 않는다.
 * · `unknown` — 도중에 예외가 나 어느 길이었는지 모르는 경우. 아는 것만 적는다
 *   (실패했다는 사실뿐) — 서버 이야기도, 형식 이야기도 하지 않는다.
 *
 * ★열리는 조건은 안 건드린다★ 확인 버튼의 `disabled` 는 그대로 `testResult === 'success'`
 * 를 본다. 백엔드가 깨어나는 동안(최대 2분) 고객을 막아 세우지 않기 위해서다 — 이 조각은
 * **무엇을 확인했는지 정직하게 말하는 것**이지 길을 막는 것이 아니다.
 */

/** 결과가 «어느 길»로 났는지. */
export type BrokerTestPath = 'backend' | 'offline' | 'unknown'

export interface BrokerTestOutcomeInput {
  result: 'success' | 'fail' | null
  /** 아직 한 번도 안 눌렀거나 선택이 바뀌어 무효화됐으면 `null`. */
  path: BrokerTestPath | null
  /** 그 방식이 키를 받는가 — offline 에서 본 것이 «형식»인지 «아무것도»인지 가른다. */
  needsKey: boolean
  /**
   * **서버가 한 말** (`/api/broker/test` 의 `message`). 서버가 답하지 않았거나
   * (`source !== 'server'`) 말이 없으면 `null`.
   *
   * ★2026-09-13 조각 ㋐-2ᵃ⁵ᵃ′ — 실측으로 찾은 자리★ 백엔드는 왜 안 되는지를 이미
   * 한국어로 말하고 있었다(`broker_auth.py:113~`): 「bridge 미가동: 알파시스템 EXE 를
   * 실행해주세요」·「OCX 미연결 — ASTx 로그인 필요」·「App Secret 이 필요합니다」·
   * 「App Key 형식이 올바르지 않습니다 (최소 16자)」. 그런데 화면은 `r.ok` 만 읽고
   * `message` 를 **버렸고**, 네 경우 모두 「연결 실패. 입력값을 확인해주세요.」 한 문장이
   * 됐다. 키움 고객에게 그것은 **틀린 안내다** — 입력값은 멀쩡하고 EXE 를 켜야 한다.
   */
  serverMessage?: string | null
  /**
   * **서버가 무엇을 확인했는지** (`/api/broker/test` 의 `verified`, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ).
   *
   * ★2026-09-13 실측 — 「백엔드가 답했다」는 실계좌를 봤다는 뜻이 아니었다★
   * 그 라우트가 키움을 뺀 **모든** 증권사에서 한 일은 `len(api_key) >= 16` 과
   * `api_secret` 이 비었는지, 둘뿐이다(증권사 호출 0건). 그래서 성공 응답 문장도
   * 「키 형식 OK (실제 발급 검증은 백엔드 어댑터 등록 후)」였다. 그런데 화면은
   * `path === 'backend'` 라는 것만 보고 「실계좌가 확인되었습니다」라고 적었다 —
   * fallback 이 「글자 수만 보고 성공」이라 적던 것과 **같은 거짓말**이다.
   *
   * ★문장 내용으로 가르지 않는다★ 서버 문구가 바뀌면 조용히 틀린다. 백엔드가
   * 「무엇을 봤는가」를 값으로 말하게 했고, 화면은 그 값만 본다.
   * ★없으면 «모른다»★ 배포된 백엔드가 아직 안 보내면 `undefined` 다 — 그때
   * 「확인되었습니다」를 적으면 종전 거짓말이 그대로 남으므로, 적지 않는다.
   */
  serverVerified?: 'account' | 'format' | 'none' | null
}

export interface BrokerTestOutcome {
  /** 화면 색·아이콘. `warn` 은 초록(성공)도 빨강(실패)도 아니다. */
  tone: 'ok' | 'warn' | 'fail'
  text: string
}

/** 결과 칸에 적을 한 줄. 아직 결과가 없으면 `null`. */
export function brokerTestOutcome(i: BrokerTestOutcomeInput): BrokerTestOutcome | null {
  if (i.result === null) return null

  // 결과는 있는데 길을 모르면 **모르는 채로 취급한다** — 근거 없이 「확인되었습니다」를
  // 적지 않기 위해서다(§178).
  const path: BrokerTestPath = i.path ?? 'unknown'

  if (i.result === 'fail') {
    // ★서버가 사유를 말했으면 그 말을 싣는다 — 지어낸 안내로 덮지 않는다(§178)★
    //   「입력값을 확인해주세요」는 이 갈래에서 **틀린 지시**가 될 수 있다(키움 bridge
    //   미가동·OCX 미로그인은 입력값 문제가 아니다). 앞에 붙이는 「연결 실패 —」 는
    //   무엇이 실패했는지를 말할 뿐 사유를 고르지 않는다.
    const said = (i.serverMessage ?? '').trim()
    if (path === 'backend' && said) {
      return { tone: 'fail', text: `연결 실패 — ${said}` }
    }
    if (path === 'offline') {
      return {
        tone: 'fail',
        text: '지금은 서버에 닿지 않아 입력 «형식»만 확인했고, 그 형식이 맞지 않습니다. 빠뜨린 칸이 없는지 확인해주세요.',
      }
    }
    return { tone: 'fail', text: '연결 실패. 입력값을 확인해주세요.' }
  }

  if (path === 'backend') {
    // ★서버가 실계좌를 봤다고 «말한» 경우에만 그렇게 적는다(§178)★
    if (i.serverVerified === 'account') {
      return { tone: 'ok', text: '연결 성공! 실계좌가 확인되었습니다.' }
    }
    // 형식만 봤거나(`format`), 무엇을 봤는지 서버가 말하지 않은 경우.
    // 둘 다 실계좌에는 닿지 않았다 — 고객에게 **다음에 무엇을 보면 되는지**까지 적는다.
    return {
      tone: 'warn',
      text: '입력 «형식»까지만 확인했습니다 — 실계좌는 아직 확인되지 않았습니다. 계좌를 만든 뒤 메인 화면에서 확인해주세요.',
    }
  }
  if (path === 'offline') {
    return i.needsKey
      ? {
        tone: 'warn',
        text: '서버에 닿지 않아 실계좌는 확인하지 못했습니다. 입력 «형식»까지만 확인했습니다 — 메인 화면에서 다시 확인해주세요.',
      }
      : {
        tone: 'warn',
        text: '서버에 닿지 않아 연결을 확인하지 못했습니다. 설치·HTS 로그인 상태는 메인 화면에서 확인됩니다.',
      }
  }
  // unknown — 아는 것이 없다. 확인했다고도, 못 했다고도 적지 않는다.
  return { tone: 'warn', text: '연결을 확인하지 못했습니다. 메인 화면에서 다시 확인해주세요.' }
}
