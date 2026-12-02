import { describe, it, expect } from 'vitest';
import {
  scheduledConsentView,
  scheduledConsentFailNote,
  CONSENT_UNREAD_BLOCK_NOTE,
  CONSENT_LOADING_BLOCK_NOTE,
  CONSENT_EMPTY_NOTE,
} from './scheduledConsentGate';

describe('scheduledConsentView', () => {
  it('문구를 받았으면 그대로 보여 주고 동의할 수 있다', () => {
    const v = scheduledConsentView({ text: '본 서비스는 시스템 트레이딩...' });
    expect(v.body).toBe('본 서비스는 시스템 트레이딩...');
    expect(v.canAccept).toBe(true);
    expect(v.failNote).toBeNull();
    expect(v.blockReason).toBeNull();
    expect(v.canRetry).toBe(false);
  });

  it('★아직 못 읽었으면 동의할 수 없다★ — 읽는 중', () => {
    const v = scheduledConsentView({ text: null });
    expect(v.canAccept).toBe(false);
    expect(v.blockReason).toBe(CONSENT_LOADING_BLOCK_NOTE);
    // 읽는 중은 실패가 아니다 — 누를 것이 없으므로 [다시 읽기] 를 권하지 않는다.
    expect(v.canRetry).toBe(false);
    expect(v.failNote).toBeNull();
  });

  it('★조회가 실패하면 사유를 문서 칸 밖에 두고, 동의를 막고, 다시 읽게 한다★', () => {
    const v = scheduledConsentView({ text: null, loadError: '서버에 연결하지 못했습니다.' });
    // 옛 코드는 이 사유를 `consentText` 에 넣어 **문서인 척** 그렸다.
    expect(v.body).toBe('');
    expect(v.failNote).toBe('서버에 연결하지 못했습니다.');
    expect(v.canAccept).toBe(false);
    expect(v.blockReason).toBe(CONSENT_UNREAD_BLOCK_NOTE);
    expect(v.canRetry).toBe(true);
  });

  it('200 이어도 문구가 비었으면 동의를 받지 않는다 — 망 실패와 말이 다르다', () => {
    const v = scheduledConsentView({ text: '   ' });
    expect(v.body).toBe('');
    expect(v.failNote).toBe(CONSENT_EMPTY_NOTE);
    expect(v.canAccept).toBe(false);
    expect(v.canRetry).toBe(true);
  });

  it('실패 사유가 있으면 문구가 남아 있어도 «읽었다» 로 치지 않는다', () => {
    // 한 번 읽은 뒤 다시 읽다가 실패한 경우까지 같은 잣대로 본다.
    const v = scheduledConsentView({ text: '옛 문구', loadError: '서버에 연결하지 못했습니다.' });
    expect(v.canAccept).toBe(false);
    expect(v.body).toBe('');
  });
});

describe('scheduledConsentFailNote', () => {
  it('날것(Network request failed)을 고객 화면에 싣지 않는다', () => {
    const note = scheduledConsentFailNote(new Error('Network request failed'));
    expect(note).not.toContain('Network request failed');
    expect(note.length).toBeGreaterThan(0);
  });

  it('메시지 없는 객체로 거절돼도 [object Object] 를 싣지 않는다', () => {
    const note = scheduledConsentFailNote({ status: 500 });
    expect(note).not.toContain('[object Object]');
    expect(note.length).toBeGreaterThan(0);
  });
});
