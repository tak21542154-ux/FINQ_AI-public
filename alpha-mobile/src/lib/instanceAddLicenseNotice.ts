/**
 * instanceAddLicenseNotice — 폰 「인스턴스 추가」 화면이 ★고객이 치기 전에★ 말해야
 * 하는 등급 제약 (2026-10-04, 조각 `ᵈʳᵛ-ⁱⁿˢᵗᵃᵈᵈᵍᵃᵗᵉ` ㊁ — PC 는 `4e345e2b7`)
 *
 * ★고객이 겪던 것(소스로 셌다 · 추측 0건)★
 *   백엔드 `services/instance_manager._check_license_limit` 는 계좌 등록을 ★세 문★
 *   으로 막는다 ::
 *     ⑴ 자산군  — `can_use_asset_class(license_type, asset_class, is_mock)` 가 거짓이면
 *                 「{등급} 등급은 {자산군} 자산군을 사용할 수 없습니다」
 *     ⑵ 모의전용 — `is_mock_only(license_type)` 이고 실계좌면
 *                 「{등급} 등급은 모의투자만 사용할 수 있습니다」
 *     ⑶ 개수    — `current_count >= get_max_instances(license_type)` 이면
 *                 「현재 등급({등급})의 최대 인스턴스 수({N}개)에 도달했습니다」
 *   ★세 문 전부 «등록을 누른 뒤» 에만 열린다★ — 그 화면(`app/instance-add.tsx`,
 *   1,052줄)에 등급·한도를 적은 글자는 ★0자★ 였다(grep 실측 — `한도`·`limit`·
 *   `등급`·`license` 전부 0건 · `limited` 는 비교표 칸 색 이름이다). 그래서 폰
 *   고객은 ⟪자산군 고르기 → 증권사 고르기 → 연결 방식 고르기 → ★거래소·증권사
 *   홈페이지에서 API 키·시크릿을 발급받아 붙여넣기⟫ 를 전부 끝내고 [등록] 을 누른
 *   ★그때★ 처음 「쓸 수 없습니다」를 읽었다. 키를 받는 길은 앱 밖이라 되돌릴 수 없는
 *   수고다.
 *
 * ★같은 사실을 이 앱은 이미 「내 라이선스」에서 적고 있었다 — 추가 화면만 빠져 있었다★
 *   `app/my-license.tsx` 가 같은 응답(`GET /api/account/license` 의 `limits`·`usage`)을
 *   읽어 「🌐 허용 자산군」·「동시 인스턴스 1개 / 2개」·「모의투자만 가능합니다」를
 *   그린다. ⇒ 여기서 ★새 규칙도 새 낱말도 짓지 않는다★ ::
 *     · 세 갈래 판정은 `licenseAssetAccess.assetAccess` ★그 한 벌★
 *     · 「모의」 꼬리표는 `ASSET_ACCESS_BADGE['mock-only']` ★그 글자★
 *     · 그 뜻풀이 한 줄은 `mockOnlyAssetsNote()` ★그 문장★
 *     · 자산군 이름(`ASSET_LABELS`)·그리는 순서(`LICENSE_ASSET_CLASSES`)·인스턴스 줄
 *       이름(`INSTANCE_USAGE_LABEL`)은 ★이 파일로 옮겨★ 「내 라이선스」가 되읽는다 —
 *       사본을 두면 한쪽만 고쳐지는 날이 온다(고객이 읽는 글자는 0건 바뀜).
 *   ★PC 와 같은 갈래다★ 자산군 줄의 꼴(실계좌 먼저 · 모의 전용은 ` (모의)` 를 달아
 *   뒤에)은 PC `lib/instanceAddLicenseNotice`·`myLicenseView.licenseAssetClassLabels`
 *   와 같다. 낱말이 기기마다 다른 것(폰 「동시 인스턴스」 / PC 「트레이딩 인스턴스」)은
 *   ★이 조각이 만든 차이가 아니다★ — 각 기기의 「내 라이선스」가 쓰는 말 그대로 둔다.
 *
 * ★§178 — 모르면 아무 말도 하지 않는다★
 *   · 서버가 안 준 칸은 줄이 ★0개★ 다. 세 줄 다 비면 이 함수가 `null` 을 돌려주고
 *     화면은 ★0픽셀★ — 고침 전과 한 픽셀도 같다(라이선스 조회가 실패한 회도 같다).
 *   · 「무제한」은 서버가 `max_instances: null` 로 ★명시했을 때만★ 하는 말이다.
 *     칸이 아예 없는 회(낡은 백엔드)는 「무제한」이 아니라 ★모름★ 이라 줄이 없다.
 *   · ★막지 않는다 — 말만 한다★ 이 상자는 [등록]·[연결 확인] 을 ★잠그지 않는다★.
 *     까닭은 하나다 :: `_check_license_limit` 는 `is_admin` 이면 세 문을 ★전부
 *     건너뛴다★. 그런데 `GET /api/account/license` 응답에 `is_admin` 칸은 ★없다★ —
 *     화면은 ⟪이 사람이 면제인가⟫ 를 ★모른다★. 모르는 것으로 단추를 잠그면 운영자의
 *     계좌 등록을 우리가 막는 셈이다.
 *   · ★예고하지 않고 사실만 적는다★ 같은 까닭으로 「등록이 거절됩니다」라고 쓰지 않는다 —
 *     우리가 아는 것은 ⟪한도를 다 썼다⟫ 뿐이다.
 *   · ★이미 낸 돈을 또 내라고 하지 않는다★ 어느 줄에도 「등급을 올리세요」가 없다.
 *     살 곳을 말하는 자리는 「내 라이선스」(`licensePurchaseGuide`)다.
 */
import {
  assetAccess,
  mockOnlyAssetsNote,
  ASSET_ACCESS_BADGE,
  type LicenseAssetLimits,
} from './licenseAssetAccess';

/** 자산군 이름 — 「내 라이선스 › 🌐 허용 자산군」이 쓰는 글자 그대로. */
export const ASSET_LABELS: Record<string, string> = {
  stock: '🇰🇷 국내주식',
  us_stock: '🇺🇸 해외주식',
  crypto: '🪙 코인 KR',
  spot: '₿ 코인 현물',
  futures: '⚡ 코인 선물',
};

/** 이 앱이 그리는 자산군과 그 순서. `ASSET_LABELS` 와 짝이다. */
export const LICENSE_ASSET_CLASSES = ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const;

/** 인스턴스 사용량 줄 이름 — 「내 라이선스 › 📊 사용량」의 그 줄 그대로. */
export const INSTANCE_USAGE_LABEL = '동시 인스턴스';

/** 실계좌엔 없고 모의에만 있는 자산군에 다는 꼬리표 — PC 와 같은 꼴. */
export const MOCK_ASSET_SUFFIX = ` (${ASSET_ACCESS_BADGE['mock-only']})`;

/** 한도를 다 쓴 회에 적는 한 줄 — 예고도 권유도 하지 않는다(머리말 §178 참조). */
export const INSTANCE_LIMIT_REACHED_TEXT =
  `현재 등급의 ${INSTANCE_USAGE_LABEL} 한도를 다 쓰셨습니다.`;

/** 이 상자의 머리말 — PC 와 같은 글자. */
export const INSTANCE_ADD_LICENSE_HEAD = '내 등급으로 할 수 있는 것';

/** 이 함수가 읽는 응답의 모양 — `MyLicense` 에서 이 상자가 쓰는 칸만. */
export interface InstanceAddLicenseDto {
  limits?: (LicenseAssetLimits & { max_instances?: number | null }) | null;
  usage?: { instances_used?: number | null } | null;
}

export interface InstanceAddLicenseNotice {
  /** 「🇰🇷 국내주식 · 🪙 코인 KR · 🇺🇸 해외주식 (모의)」 — 서버가 말했을 때만. */
  assetLabels: string[] | null;
  /** 「모의」 꼬리표가 하나라도 붙은 회의 뜻풀이. 꼬리표가 없으면 `null`. */
  mockAssetsNote: string | null;
  /** 「모의투자 전용 (실전 주문 불가)」 / 「실전 매매 가능」. 모르면 `null`. */
  mockOnlyText: string | null;
  /** 「동시 인스턴스」 — 「내 라이선스」의 그 줄 이름 그대로. */
  instanceLabel: string;
  /** 「1개 / 2개」·「1개」·「무제한」 — 아는 쪽만 적는다. 둘 다 모르면 `null`. */
  instanceText: string | null;
  /** 한도를 다 썼다. 서버가 ★한도와 사용량을 둘 다★ 말한 회만 참이 될 수 있다. */
  instanceReached: boolean;
  /** `instanceReached` 인 회에만 서는 한 줄. */
  instanceReachedText: string | null;
}

/** 수로 읽을 수 있는 칸만 수로. 그 밖(문자열·`null`·없음)은 ★모름★. */
function countOrNull(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

/**
 * 「이용 가능 자산군」 줄.
 *
 * ★실계좌로 되는 것을 먼저, 모의에서만 되는 것을 꼬리표를 달아 뒤에★ (PC 와 같은 꼴)
 * 서버가 `asset_classes` 를 ★배열로 주지 않은 회는 `null`★ — 못 읽은 목록으로
 * 「이것만 됩니다」라고 말하지 않는다(§178).
 */
export function instanceAddAssetLabels(
  limits: InstanceAddLicenseDto['limits'],
): string[] | null {
  if (!Array.isArray(limits?.asset_classes)) return null;
  const out: string[] = [];
  for (const ac of LICENSE_ASSET_CLASSES) {
    if (assetAccess(limits, ac) === 'live') {
      const label = ASSET_LABELS[ac];
      if (label && !out.includes(label)) out.push(label);
    }
  }
  for (const ac of LICENSE_ASSET_CLASSES) {
    if (assetAccess(limits, ac) === 'mock-only') {
      const label = ASSET_LABELS[ac];
      if (label && !out.includes(label + MOCK_ASSET_SUFFIX)) out.push(label + MOCK_ASSET_SUFFIX);
    }
  }
  return out.length > 0 ? out : null;
}

/**
 * 「모의투자 전용인가」 한 줄.
 *
 * 서버가 `mock_only` 를 ★불리언으로 말했을 때만★ 적는다 — 실전 매매가 되는지를
 * 우리가 대신 답하지 않는다(과금·주문과 직결된 말이다 · PC 와 같은 글자).
 */
export function instanceAddMockOnlyText(
  limits: InstanceAddLicenseDto['limits'],
): string | null {
  const raw = limits?.mock_only;
  if (typeof raw !== 'boolean') return null;
  return raw ? '모의투자 전용 (실전 주문 불가)' : '실전 매매 가능';
}

/**
 * 추가 화면 맨 위에 세울 등급 제약. ★말할 것이 하나도 없으면 `null`★ (화면은 0픽셀).
 */
export function instanceAddLicenseNotice(
  dto: InstanceAddLicenseDto | null | undefined,
): InstanceAddLicenseNotice | null {
  const limits = dto?.limits ?? null;
  const assetLabels = instanceAddAssetLabels(limits);
  // ★자산군 줄을 못 그리는 회에는 그 뜻풀이도 하지 않는다★ 「모의」 꼬리표가 화면에
  //   한 개도 없는데 그 뜻만 적으면 고객은 어느 것이 모의인지 찾다가 못 찾는다
  //   (PC `licenseMockAssetsNote` 와 같은 규율).
  const note = assetLabels === null ? '' : mockOnlyAssetsNote(limits, LICENSE_ASSET_CLASSES);
  const mockAssetsNote = note.length > 0 ? note : null;
  const mockOnlyText = instanceAddMockOnlyText(limits);

  // ★`null`(무제한)과 «칸이 없음»(모름)은 다른 말이다★
  const hasLimits = !!limits && typeof limits === 'object';
  const limitKnown = hasLimits && 'max_instances' in (limits as object);
  const limitRaw = limitKnown ? (limits as { max_instances?: number | null }).max_instances : undefined;
  const limit = countOrNull(limitRaw);
  const unlimited = limitKnown && limitRaw === null;
  const used = countOrNull(dto?.usage?.instances_used);

  const limitText = unlimited ? '무제한' : limit !== null ? `${limit.toLocaleString('ko-KR')}개` : null;
  const usedText = used !== null ? `${used.toLocaleString('ko-KR')}개` : null;
  const instanceText =
    usedText !== null && limitText !== null ? `${usedText} / ${limitText}`
      : usedText ?? limitText;
  const instanceReached = limit !== null && used !== null && used >= limit && !unlimited;

  if (assetLabels === null && mockOnlyText === null && instanceText === null) return null;

  return {
    assetLabels,
    mockAssetsNote,
    mockOnlyText,
    instanceLabel: INSTANCE_USAGE_LABEL,
    instanceText,
    instanceReached,
    instanceReachedText: instanceReached ? INSTANCE_LIMIT_REACHED_TEXT : null,
  };
}
