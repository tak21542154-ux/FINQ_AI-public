import { describe, it, expect } from 'vitest';
import { classVenueNames, classVenueNote } from './portfolioClassVenues';
import { brokerLabel } from './brokerLabel';

const L = brokerLabel;

describe('classVenueNames — 그 자산군 줄이 실제로 합친 곳만 센다', () => {
  it('자산군이 같은 계좌만 세고, 목록에 나온 순서를 지킨다', () => {
    const inst = [
      { asset_class: 'crypto', broker_type: 'upbit' },
      { asset_class: 'stock', broker_type: 'kiwoom' },
      { asset_class: 'crypto', broker_type: 'bithumb' },
    ];
    expect(classVenueNames(inst, 'crypto', L)).toEqual(['업비트', '빗썸']);
    expect(classVenueNames(inst, 'stock', L)).toEqual(['키움증권']);
  });

  it('같은 회사의 별칭을 두 번 세지 않는다 — 합쳤다고 거짓말하지 않는다', () => {
    // 백엔드는 별칭을 정규화하지 않고 받은 그대로 저장한다(nh·nhqv 는 NH투자증권).
    const inst = [
      { asset_class: 'stock', broker_type: 'nh' },
      { asset_class: 'stock', broker_type: 'nhqv' },
    ];
    expect(classVenueNames(inst, 'stock', L)).toEqual(['NH투자증권']);
  });

  it('빈 코드·빈 목록은 세지 않는다', () => {
    expect(classVenueNames([{ asset_class: 'crypto', broker_type: '' }], 'crypto', L)).toEqual([]);
    expect(classVenueNames([{ asset_class: 'crypto' }], 'crypto', L)).toEqual([]);
    expect(classVenueNames(null, 'crypto', L)).toEqual([]);
    expect(classVenueNames(undefined, 'crypto', L)).toEqual([]);
    expect(classVenueNames([{ asset_class: 'crypto', broker_type: 'upbit' }], '', L)).toEqual([]);
  });

  it('모르는 코드는 이름을 지어내지 않고 코드 그대로 적는다(§178)', () => {
    const inst = [
      { asset_class: 'crypto', broker_type: 'upbit' },
      { asset_class: 'crypto', broker_type: 'zzz_new' },
    ];
    expect(classVenueNames(inst, 'crypto', L)).toEqual(['업비트', 'zzz_new']);
  });
});

describe('classVenueNote — 합쳐진 줄에만 한 줄이 선다', () => {
  it('두 곳 이상을 합친 줄은 어디를 합쳤는지 적는다', () => {
    const inst = [
      { asset_class: 'crypto', broker_type: 'upbit' },
      { asset_class: 'crypto', broker_type: 'bithumb' },
    ];
    expect(classVenueNote(inst, 'crypto', L)).toBe(
      '이 줄은 업비트 · 빗썸 계좌를 합친 값입니다.',
    );
  });

  it('한 곳뿐인 고객의 화면은 한 픽셀도 바뀌지 않는다', () => {
    expect(classVenueNote([{ asset_class: 'crypto', broker_type: 'upbit' }], 'crypto', L)).toBeNull();
    // 계좌가 둘이어도 같은 거래소면 합친 것이 아니다.
    const two = [
      { asset_class: 'crypto', broker_type: 'upbit' },
      { asset_class: 'crypto', broker_type: 'upbit' },
    ];
    expect(classVenueNote(two, 'crypto', L)).toBeNull();
  });

  it('다른 자산군의 계좌 때문에 줄이 서지 않는다', () => {
    const inst = [
      { asset_class: 'crypto', broker_type: 'upbit' },
      { asset_class: 'stock', broker_type: 'kiwoom' },
    ];
    expect(classVenueNote(inst, 'crypto', L)).toBeNull();
    expect(classVenueNote(inst, 'stock', L)).toBeNull();
  });

  it('세 곳이면 셋 다 적는다 — 구분자는 표·도넛과 같은 한 벌( · )이다', () => {
    const inst = [
      { asset_class: 'crypto', broker_type: 'upbit' },
      { asset_class: 'crypto', broker_type: 'bithumb' },
      { asset_class: 'crypto', broker_type: 'coinone' },
    ];
    expect(classVenueNote(inst, 'crypto', L)).toBe(
      '이 줄은 업비트 · 빗썸 · 코인원 계좌를 합친 값입니다.',
    );
  });
});
