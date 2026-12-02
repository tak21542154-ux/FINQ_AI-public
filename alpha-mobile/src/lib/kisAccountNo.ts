/**
 * KIS(한국투자) 계좌번호 정규화·검증 — WO-B1 (폰 부분).
 * 서버도 같은 규칙(숫자 10자리 = 계좌 8 + 상품 2)으로 422 를 낸다.
 */
export const KIS_BROKER_IDS: readonly string[] = ['korea', 'kis', 'kis_us', 'hantu'];

export const KIS_ACCOUNT_NO_ERROR = 'KIS 계좌번호는 숫자 10자리(계좌 8 + 상품 2)';

export function isKisBroker(brokerId: string): boolean {
  return KIS_BROKER_IDS.includes(brokerId);
}

/** 숫자 외 문자(하이픈·공백 등)를 모두 제거한다. */
export function normalizeKisAccountNo(raw: string): string {
  return (raw ?? '').replace(/\D/g, '');
}

/** 오류 사유 문자열, 통과면 null. KIS 가 아니거나 openapi 가 아니면 검사하지 않는다. */
export function kisAccountNoError(
  brokerId: string,
  connectionType: string,
  raw: string,
): string | null {
  if (!isKisBroker(brokerId) || connectionType !== 'openapi') return null;
  return /^\d{10}$/.test(normalizeKisAccountNo(raw)) ? null : KIS_ACCOUNT_NO_ERROR;
}
