import { describe, it, expect } from 'vitest'
import {
  editFailureTitle, editFailureConsequence, editRetryLabel, editFailureSlot,
  isStaleAfterFailedUpdate, type ConditionEditFailure,
} from './conditionEditFailure'

const f = (over: Partial<ConditionEditFailure> = {}): ConditionEditFailure => ({
  action: 'update', reason: '서버가 응답하지 않습니다.', ...over,
})

describe('editFailureTitle', () => {
  it('새로 저장과 수정 저장을 갈라 적는다', () => {
    expect(editFailureTitle('create')).toBe('조건식을 저장하지 못했습니다')
    expect(editFailureTitle('update')).toBe('수정한 내용을 저장하지 못했습니다')
    expect(editFailureTitle('delete')).toBe('조건식을 삭제하지 못했습니다')
    expect(editFailureTitle('clone')).toBe('프리셋을 복제하지 못했습니다')
  })
})

describe('editFailureConsequence', () => {
  /*
    ★이 테스트가 이번 결함을 못박는다★ 수정 저장이 실패하면 빌더에는 고친 규칙이,
    목록 카드에는 옛 규칙이 남는다. 그 카드의 [▶ 실행] 은 `condition_id` 를 보내
    **서버에 저장된 옛 규칙**으로 훑는다. 화면이 그 말을 해야 한다(§178).
  */
  it('수정 저장 실패는 «목록은 아직 옛 규칙» 을 말한다', () => {
    const t = editFailureConsequence(f({ name: 'RSI 과매도', conditionId: 7 }))
    expect(t).toContain('「RSI 과매도」')
    expect(t).toContain('고치기 전 규칙')
    expect(t).toContain('옛 규칙으로 훑습니다')
  })

  it('수정 저장 실패는 «위 실행은 저장이 아니다» 도 말한다', () => {
    expect(editFailureConsequence(f({ name: 'A' }))).toContain('저장은 되지 않습니다')
  })

  it('이름을 모르면 이름을 지어내지 않는다', () => {
    const t = editFailureConsequence(f({ name: '   ' }))
    expect(t).not.toContain('「')
    expect(t).toContain('고치기 전 규칙')
  })

  it('새로 저장 실패는 «목록에 없다» 를 말한다', () => {
    const t = editFailureConsequence(f({ action: 'create', name: '새 조건식' }))
    expect(t).toContain('저장되지 않았습니다')
    expect(t).toContain('목록에 없습니다')
  })

  it('삭제 실패는 «아직 남아 있다» 를 말한다', () => {
    const t = editFailureConsequence(f({ action: 'delete', name: '옛 조건식' }))
    expect(t).toContain('「옛 조건식」')
    expect(t).toContain('아직 목록에 남아 있습니다')
  })

  it('복제 실패는 «원본은 그대로» 를 말한다', () => {
    const t = editFailureConsequence(f({ action: 'clone', name: '골든크로스' }))
    expect(t).toContain('복제본이 만들어지지 않았습니다')
    expect(t).toContain('프리셋 원본은 그대로입니다')
  })

  /* 이름은 고객이 짓는 값이라 조사를 붙이면 받침에 따라 틀린다 — 줄표로 끊는다. */
  it('이름 뒤에 조사를 붙이지 않는다', () => {
    for (const name of ['가나다', '홍길동', 'RSI']) {
      const t = editFailureConsequence(f({ action: 'delete', name }))
      expect(t).toContain(`「${name}」 —`)
    }
  })
})

describe('editRetryLabel', () => {
  it('무엇을 다시 하는지가 버튼에 적힌다', () => {
    expect(editRetryLabel('create')).toBe('다시 저장')
    expect(editRetryLabel('update')).toBe('다시 저장')
    expect(editRetryLabel('delete')).toBe('다시 삭제')
    expect(editRetryLabel('clone')).toBe('다시 복제')
  })
})

describe('editFailureSlot', () => {
  /* 좌열은 스크롤된다 — 실패가 난 자리 옆에 서야 화면 밖으로 밀려나지 않는다. */
  it('실패가 난 자리 옆에 선다', () => {
    expect(editFailureSlot('create')).toBe('builder')
    expect(editFailureSlot('update')).toBe('builder')
    expect(editFailureSlot('delete')).toBe('saved')
    expect(editFailureSlot('clone')).toBe('presets')
  })
})

describe('isStaleAfterFailedUpdate', () => {
  it('수정 저장이 실패한 그 카드에만 붙는다', () => {
    const fail = f({ conditionId: 7 })
    expect(isStaleAfterFailedUpdate(fail, 7)).toBe(true)
    expect(isStaleAfterFailedUpdate(fail, 8)).toBe(false)
  })

  it('실패가 없으면 아무 카드에도 안 붙는다', () => {
    expect(isStaleAfterFailedUpdate(null, 7)).toBe(false)
  })

  /* 새로 저장·삭제·복제 실패는 «목록의 그 카드가 옛 규칙» 이라는 뜻이 아니다. */
  it('수정 저장 말고 다른 실패에는 안 붙는다', () => {
    expect(isStaleAfterFailedUpdate(f({ action: 'create', conditionId: 7 }), 7)).toBe(false)
    expect(isStaleAfterFailedUpdate(f({ action: 'delete', conditionId: 7 }), 7)).toBe(false)
    expect(isStaleAfterFailedUpdate(f({ action: 'clone', conditionId: 7 }), 7)).toBe(false)
  })

  /* id 를 모르는 실패(새로 저장)는 `undefined` 다 — 그것이 어느 카드와도 같지 않아야 한다. */
  it('id 없는 실패는 카드와 맞지 않는다', () => {
    expect(isStaleAfterFailedUpdate(f({ conditionId: undefined }), 7)).toBe(false)
  })
})
