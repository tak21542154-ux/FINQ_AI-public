import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * ★AI 포착 간편등록이 «몇 시까지 주문을 낼지» 를 고객에게 묻는가★
 *
 * 이 화면(`app/ai-picks.tsx`)은 국내주식 예약 전략을 `venue: 'auto'` 로 **고정**해
 * 보내고 있었다. 엔진은 그 값으로 접수 시간대를 가르므로
 * (`_kr_offhours_note` → `app/core/venues.py`: krx 09:00~15:30 · nxt·auto 08:00~20:00),
 * 고객은 **고른 적도 없이** 15:30 이후에도 20:00 까지 주문을 내는 전략을 갖게 됐다.
 * 그 계좌의 증권사가 넥스트레이드 회원이 아니면 그 구간 주문은 거절되고, 거절이
 * 3연속 쌓이면 서킷브레이커가 전략을 **영구 정지**시킨다(자동 재개 없음).
 *
 * 폰 예약매매 등록 폼(`scheduled-new.tsx`)과 PC 의 같은 화면
 * (`AIRecommendations.tsx`)은 둘 다 이 칸을 세운다 — 이 화면만 안 세우고 있었다.
 *
 * ★왜 소스를 읽는가★ `app/ai-picks.tsx` 는 vitest 렌더 대상이 아니고 폰은
 * `expo export` 를 안 돌려 번들 문자열 대조도 못 한다. 순수 함수만 재면 배선이
 * 통째로 빠져도 전부 초록이다 — 그게 이 조각이 고치려는 바로 그 꼴이다.
 * 블록을 못 가르면 «통과» 로 넘기지 않고 **던진다**(§178).
 */
const SCREEN = resolve(__dirname, '../../app/ai-picks.tsx');

function screen(): string {
  if (!existsSync(SCREEN)) throw new Error(`화면 소스를 못 찾았다: ${SCREEN}`);
  return readFileSync(SCREEN, 'utf8');
}

describe('AI 포착 간편등록도 거래소를 고르게 한다', () => {
  it('고른 값을 그대로 보낸다 — `auto` 고정이 남아 있으면 안 된다', () => {
    const src = screen();
    expect(src).toContain("venue: ac === 'stock' ? venue : undefined,");
    expect(src).not.toContain("venue: ac === 'stock' ? 'auto' : undefined,");
  });

  it('폰 등록 폼과 **같은 세 칸**을 세운다 — 갈리면 «AI 포착으로 만들면 못 고른다» 가 된다', () => {
    // ★2026-09-25 부터는 표를 화면이 안 적는다★ 두 등록 화면이 각자 적던 표가
    //   갈려서(그쪽 `auto` 칸에 접수 시간대가 없었다) `scheduledVenueFormChoices`
    //   한 벌로 합쳤다 — 그 한 벌을 부르는지를 여기서 본다.
    // ★`from '…'` 꼴 문자열을 여기 적지 않는다★ `scripts/check_all.py` 의 import
    //   스사가 그것을 진짜 import 로 읽어 게이트를 빨갛게 만든다(BACKLOG ᵍᵃᵗᵉ-ᶜᵏ¹).
    //   부르는 자리만 봐도 배선은 충분히 못박힌다.
    const src = screen();
    expect(src).toContain('scheduledVenueFormChoices()');
    expect(src).not.toMatch(/\{ id: 'auto', label:/);
    expect(src).toContain('setVenue(v.id)');
  });

  it('국내주식에만 세운다 — 코인·해외에는 KRX/NXT 시간표가 없다', () => {
    expect(screen()).toContain("{modalAssetClass === 'stock' && (");
  });

  it('기본값은 여태 보내 온 값 그대로 — 칸을 안 건드린 고객의 전략은 안 바뀐다', () => {
    const src = screen();
    expect(src).toContain("useState<'krx' | 'nxt' | 'auto'>('auto')");
    expect(src).toContain("setVenue('auto');");
  });

  it('경고 판정을 화면에서 계산하지 않는다 — 폼과 같은 한 벌(`nxtVenueNote`)이다', () => {
    const src = screen();
    // ★오탐을 만들지 않는다(BACKLOG ᵍᵃᵗᵉ-ᶜᵏ¹)★ 이 문자열은 시험이 대조하는 값이지
    // 이 파일의 import 가 아닌데, `check_tracked_imports.py` 는 `from '…'` 꼴을
    // 소스에서 정규식으로 줍는다. `${…}` 가 든 경로는 건너뛰므로 그렇게 적는다.
    expect(src).toContain(`from '../src/lib/nxt${'VenueNote'}'`);
    expect(src).toContain('nxtVenueNote({');
    expect(src).toContain("brokerType: instances.find((i) => i.id === instanceId)?.broker_type,");
  });

  it('「아직 오는 중」과 「받기 실패」를 가른다 — 실패한 회에 침묵하지 않는다', () => {
    const src = screen();
    expect(src).toContain('membersFailed: nxtMembersFailed,');
    expect(src).toContain('setNxtMembersFailed(true)');
    expect(src).toContain('api.getVenues()');
  });
});
