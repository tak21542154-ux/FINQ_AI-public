/**
 * brokerKeyPaste — PC 에서 **증권사·거래소 API 키를 붙여넣는 자리**의 한 벌.
 *
 * ★왜 있나(2026-10-08 · 근거는 전부 소스 실측 · 추측 0건)★
 * - 고객이 키를 넣는 자리는 PC 에 ★셋★ 이다 — 최초 온보딩 `Step2Broker`(연결 테스트 ·
 *   계좌 생성) · 「증권사 추가」 `InstanceAddModal` · 「🔑 API 키 다시 넣기」
 *   `InstanceKeyRelinkModal`.
 * - 그중 ★「다시 넣기」만★ `apiKey.trim()` 으로 보냈다(`InstanceKeyRelinkModal.tsx:66`) ·
 *   ★폰도 이미 떼어낸다★(`alpha-mobile/app/instance-add.tsx:301`) ·
 *   그런데 ★온보딩과 「증권사 추가」는 붙여넣은 값을 그대로 보냈다★
 *   (`Step2Broker.tsx:252`·`:342` · `InstanceAddModal.tsx:142`).
 * - ★서버도 떼어내지 않는다★ `app/api/routes/instances.py:414` 가 `data.api_key` 를
 *   그대로 `_encrypt` 한다 — 바로 아래 `account_no` 는 `.strip()` 하는데(`:788`) 키는
 *   안 한다. 그래서 줄바꿈이 따라온 키가 ★그대로 암호화되어 저장★ 됐다.
 * - 빈 값 가드는 `.trim()` 으로 세는데(`keyFilled`) ★보내는 값은 원본★ 이라,
 *   「입력했다」로 통과한 뒤 증권사가 거절했다. 공백은 ★화면에서 안 보인다★ —
 *   고객은 맞는 키를 넣고도 「API 키/시크릿과 IP 허용을 확인해 주세요」만 되풀이했다.
 *
 * ★새 어휘를 짓지 않는다★ 보낼 값을 만드는 규칙은 폰·「다시 넣기」와 ★같은 `.trim()`★ 이다.
 * 이 파일이 새로 내는 문장은 ⟪붙여넣은 값에 공백이 섞인 회⟫ 에 하는 말뿐이다.
 *
 * ★막지 않는다★ 여기서 내는 것은 ⟪말⟫ 이고 [연결 테스트]·[등록] 을 잠그지 않는다 —
 * 증권사가 발급하는 키의 꼴을 우리가 단정하지 않는다(§178).
 */

/**
 * 서버로 보낼 값.
 *
 * ★앞뒤만 떼어낸다★ 가운데 공백은 ★건드리지 않는다★ — 고객이 넣은 글자를 우리가
 * 지우면 「무엇을 보냈는지」를 고객이 알 수 없다. 가운데 공백은 아래
 * `brokerKeyPasteNotes` 가 ⟪말로⟫ 알린다.
 */
export function brokerKeyToSend(v: string): string {
  return (v ?? '').trim()
}

/** 앞뒤에 공백·줄바꿈이 붙어 있는가. ⟪전부 공백⟫ 은 빈칸 가드가 이미 말하므로 뺀다. */
export function hasEdgeWhitespace(v: string): boolean {
  const raw = v ?? ''
  const t = raw.trim()
  return t !== '' && t !== raw
}

/** 가운데에 공백·줄바꿈이 있는가(앞뒤를 떼어낸 뒤에도 남는 공백). */
export function hasInnerWhitespace(v: string): boolean {
  return /\s/.test((v ?? '').trim())
}

export interface BrokerKeyPasteArgs {
  /** 화면이 쓰는 그 라벨 그대로 — 「App Key」·「Access Key」 (증권사마다 다르다). */
  keyLabel: string
  /** 「App Secret」·「Secret Key」. 시크릿 칸이 없는 회에는 쓰이지 않는다. */
  secretLabel: string
  apiKey: string
  apiSecret: string
  /** 시크릿 칸이 화면에 있는가. 없으면 그 값은 세지 않는다. */
  needsSecret?: boolean
}

/**
 * 붙여넣은 값에 공백이 섞인 회에 하는 말. 섞이지 않았으면 ★0줄★ (화면 0픽셀).
 *
 * 한 칸에 ★한 줄만★ 낸다 — 440px 모달이고, 가운데 공백이 있는 회에 「앞뒤는 떼어낸다」를
 * 같이 적으면 ⟪그러면 되는 것⟫ 으로 읽힌다. 가운데 공백이 먼저다(그 값은 거절된다).
 */
export function brokerKeyPasteNotes(args: BrokerKeyPasteArgs): string[] {
  const fields: { label: string; value: string }[] = [
    { label: args.keyLabel, value: args.apiKey },
  ]
  if (args.needsSecret !== false) {
    fields.push({ label: args.secretLabel, value: args.apiSecret })
  }

  const notes: string[] = []
  for (const f of fields) {
    if (hasInnerWhitespace(f.value)) {
      notes.push(
        `「${f.label}」 가운데에 빈칸·줄바꿈이 있습니다 — 증권사가 발급한 키에는 ` +
        `빈칸이 없어 이대로는 거절됩니다. 키 전체를 다시 복사해 붙여넣어 주세요.`,
      )
    } else if (hasEdgeWhitespace(f.value)) {
      notes.push(
        `「${f.label}」 앞뒤에 빈칸·줄바꿈이 붙어 있습니다 — 보낼 때 떼어냅니다. ` +
        `붙여넣기에 따라온 것이고 키 자체는 그대로 씁니다.`,
      )
    }
  }
  return notes
}
