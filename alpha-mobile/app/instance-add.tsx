// 인스턴스 추가 화면 (v9 — 2026-05-11)
//
// 자산군 선택 → 브로커 선택 → API 키/계좌 입력 → 백엔드 /api/instances 등록.
// 등록 성공 시 useInstances refresh + 인스턴스 탭으로 복귀.

import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  Switch,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { isKisBroker, kisAccountNoError, normalizeKisAccountNo } from '../src/lib/kisAccountNo';
import SectionHeader from '../src/ui/SectionHeader';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { INSTANCE_ADD_LINE_HEIGHTS } from '../src/lib/instanceAddLineHeight';
import api, {
  BROKERS,
  fetchQuoteSources,
  type AssetClass,
  type MyLicense,
  type QuoteSourceRow,
} from '../src/api/client';
import { useInstances } from '../src/store/instances';
import { apiErrorText } from '../src/lib/apiErrorText';
import { paperFieldPlan, isAlwaysPaperBroker } from '../src/lib/paperMode';
import {
  brokerSupport,
  firstSelectable,
  selectableBrokerSummary,
  unselectableNote,
} from '../src/lib/brokerSupport';
import { autoInstanceName } from '../src/lib/instanceAutoName';
import { brokerGuide, brokerGuideStep, GUIDE_STEP_LINES } from '../src/lib/brokerGuideUrl';
import {
  connectionTypesForBroker,
  connectionTypeIsMoot,
  resolveConnectionType,
  connectionNotice,
} from '../src/lib/loginMethodHost';
import {
  assetSupportMatrix,
  delayedQuoteSummary,
  liveWarningLines,
  quoteColumnNotice,
  withQuoteSources,
  type QuoteFetchState,
} from '../src/lib/assetSupportMatrix';
import {
  canVerifyOnCreate,
  connectButtonLabel,
  unverifiedVerdict,
  verdictFromCryptoBalance,
  verdictFromCryptoBalanceError,
} from '../src/lib/connectCheck';
// ★치기 전에 읽는다 — 등급 제약(2026-10-04 · 조각 `ᵈʳᵛ-ⁱⁿˢᵗᵃᵈᵈᵍᵃᵗᵉ` ㊁ · PC 는 `4e345e2b7`)★
//   이 화면은 백엔드가 계좌 등록을 막는 세 문(자산군·모의전용·개수)을 ★0자★ 로 두어,
//   고객이 거래소·증권사에서 API 키를 받아 붙여넣은 ★뒤에야★ 「쓸 수 없습니다」를 읽었다.
//   규칙·글자는 `lib/instanceAddLicenseNotice` 한 벌이고, 그 한 벌은 「내 라이선스」가
//   쓰는 말(`licenseAssetAccess`·`ASSET_LABELS`·「동시 인스턴스」)에 되묻는다 — 새 낱말 0개.
import {
  instanceAddLicenseNotice,
  INSTANCE_ADD_LICENSE_HEAD,
} from '../src/lib/instanceAddLicenseNotice';

/**
 * 자산군 칸. ★`desc` 를 손으로 적지 않는다(2026-09-25)★ 여기 적힌 증권사 이름은
 * 바로 다음 화면의 목록과 **어긋나 있었다** — 「미래에셋」은 다음 화면이 막는데
 * 칸이 권하고, 실제로 고를 수 있는 「한국투자 해외주식」·「DB증권」·「탭비트」·
 * 「KuCoin」은 안 적혀 있었다. 이제 `BROKERS` 에서 **고를 수 있는 것만** 세어 온다
 * (`selectableBrokerSummary` 머리주석에 실측을 적어 뒀다).
 */
const ASSET_TABS: Array<{ id: AssetClass; label: string; desc: string; color: string }> =
  ([
    { id: 'stock',     label: '🇰🇷 국내주식', color: '#3B82F6' },
    { id: 'us_stock',  label: '🇺🇸 해외주식', color: '#818CF8' },
    { id: 'crypto',    label: '🪙 코인 KR',   color: '#F59E0B' },
    { id: 'spot',      label: '₿ 코인 현물',  color: '#FBBF24' },
    { id: 'futures',   label: '⚡ 코인 선물', color: '#A855F7' },
  ] as Array<{ id: AssetClass; label: string; color: string }>).map((t) => ({
    ...t,
    desc: selectableBrokerSummary(BROKERS.filter((b) => b.assetClass === t.id)),
  }));

/** 표 칸 색 — 되는 것/조건부/안 되는 것을 눈으로 가른다. */
const CELL_COLOR: Record<'ok' | 'limited' | 'no', string> = {
  ok: Colors.success,
  limited: Colors.warning,
  no: Colors.error,
};

export default function InstanceAddScreen() {
  const { refresh, setActive } = useInstances();
  // ★큰글씨 고객★ RN 은 StyleSheet 의 lineHeight 를 배율로 곱하지 않는다 —
  //   작은 안내 줄 다섯(연결 방식 설명 · 비교표 단서 · 「계좌를 어떻게 잇는가」 상자 셋 ·
  //   「왜 막혀 있는가」 ⚠️ 상자 둘 · 「어떤 키를 넣어야 하는가」 ⚠️ 상자)을 배율만큼
  //   같이 키운다.
  const { fontScale } = useWindowDimensions();
  const [assetClass, setAssetClass] = useState<AssetClass>('stock');
  // 2026-09-07 — 고르기 «전에» 자산군끼리 견주어 볼 자리(BACKLOG ⓐ-3′). 접어 둔다.
  const [showMatrix, setShowMatrix] = useState(false);
  // 2026-09-07 ⓐ-3⁗ — 자산군별 시세 출처. 서버만 아는 값이라 물어본다.
  //   ★못 받으면 null 로 남는다★ 그러면 '시세' 칸을 아예 그리지 않는다(§178).
  //   ★표를 펼칠 때 한 번만 부른다★ 폰이라 배터리·데이터를 아껴야 하고, 이 값은
  //     화면을 여는 동안 바뀌지 않는다(운영 환경변수가 정한다).
  const [quoteSources, setQuoteSources] = useState<QuoteSourceRow[] | null>(null);
  // ★'묻지 않았다'·'묻는 중'·'못 물어봤다'를 구별한다(BACKLOG ①ᶜ′)★ 종전에는
  //   실패도 성공도 `quoteSources = null` 하나로 뭉개져, 화면이 「시세」 칸을
  //   안 그리는 것과 「실시간이다」가 구별되지 않았다.
  const [quoteFetch, setQuoteFetch] = useState<QuoteFetchState>('idle');
  const [brokerType, setBrokerType] = useState<string>('kiwoom');
  const [name, setName] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [isMock, setIsMock] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // 등록은 끝났고 거래소에 잔고를 물어보는 중 — 버튼 글자를 하는 일에 맞춘다.
  const [verifying, setVerifying] = useState(false);
  // v15 — 연결 방식: 국내주식만 'ocx' 선택 가능
  const [connectionType, setConnectionType] = useState<'openapi' | 'ocx'>('openapi');
  // v16 — 데스크톱 부팅 시 자동 시작
  const [autoStart, setAutoStart] = useState<boolean>(true);

  /** ★내 등급이 무엇을 열어 주는가 — 고르기도 치기도 «전에» 읽는다★
   *  ★실패는 삼킨다(§178)★ 못 읽은 회는 `null` → 상자가 ★0픽셀★ 이라 고침 전과
   *  한 픽셀도 같다. 라이선스를 못 읽었다는 사유는 이 화면이 할 말이 아니다
   *  (「내 라이선스」가 `myLicenseFailNote` 로 한다).
   *  ★한 번만 묻는다★ 폰이라 배터리·데이터를 아껴야 하고, 이 값은 화면을 여는
   *  동안 바뀌지 않는다(비교표의 `quoteSources` 와 같은 규율). */
  const [license, setLicense] = useState<MyLicense | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .getMyLicense()
      .then(({ data }) => { if (alive) setLicense(data ?? null); })
      .catch(() => { if (alive) setLicense(null); });
    return () => { alive = false; };
  }, []);
  const licenseNotice = useMemo(() => instanceAddLicenseNotice(license), [license]);

  const brokersInClass = useMemo(
    () => BROKERS.filter((b) => b.assetClass === assetClass),
    [assetClass],
  );

  // 2026-09-10 — 앱키 접속 주소가 실재하지 않는 증권사(삼성·미래에셋)에는 그 방식을
  // 아예 내주지 않는다(src/lib/loginMethodHost.ts 실측). ★상태를 고치지 않고 파생값을
  // 쓴다★ 증권사를 바꾸는 순간과 [등록] 사이에 낡은 값이 남으면 화면에는 OCX 가
  // 켜져 있는데 서버에는 openapi 가 나간다.
  const connOptions = useMemo(
    () => connectionTypesForBroker(brokerType, assetClass),
    [brokerType, assetClass],
  );
  const conn = resolveConnectionType(brokerType, assetClass, connectionType);
  // 백엔드가 `connection_type` 을 읽지도 않는 조합에서는 라디오를 그리지 않는다
  // (loginMethodHost.ts 실측 — 모의투자는 `broker_type` 만 보고 MockBroker 로 간다).
  // 종전에는 여기서 🔌 OCX 를 누를 수 있었고, 그러면 HTS 설치·브리지 가동 지시와
  // 「모바일에서는 매매 X」 가 떴다 — 둘 다 이 계좌에는 해당하지 않는다(§178).
  const connMoot = useMemo(
    () => connectionTypeIsMoot(brokerType, assetClass),
    [brokerType, assetClass],
  );
  // 앱키 칸이 왜 사라졌는지 — 방식이 조용히 없어지면 고객은 이유를 모른다.
  const connNotice = useMemo(
    () => connectionNotice(brokerType, assetClass),
    [brokerType, assetClass],
  );

  // 2026-09-06 — 모의투자가 자산군마다 다른 곳에 붙는다(src/lib/paperMode.ts 실측표).
  // 종전 화면은 `!isMock && !apiSecret` 하나로 판정해, 코인 KR 모의는 안 쓰는 App Key 를
  // 막고, 시크릿을 실제로 쓰는 모의(국내주식 OpenAPI·해외주식·코인 현물/선물)는 비워도
  // 통과시켰다. PC 는 `edc153d37` 에서 이미 고쳤고 폰만 남아 있었다.
  const plan = useMemo(
    () => paperFieldPlan(assetClass, conn, brokerType, isMock),
    [assetClass, conn, brokerType, isMock],
  );
  const useOcx = assetClass === 'stock' && conn === 'ocx';

  // 고른 거래소의 API 키 발급 페이지. 종전 안내는 «어느 곳을 골랐든» 같은 다섯
  // 줄이라, 거기 없는 열다섯 곳을 고른 고객은 어디로 갈지 알 수 없었다.
  const guide = useMemo(() => brokerGuide(brokerType), [brokerType]);
  // 종전에는 «어느 곳을 골랐든» 늘 같은 다섯 줄이 나갔다 — 고른 곳이 그 다섯에
  // 없으면 고객은 자기와 상관없는 안내를 먼저 읽었다(BACKLOG ㋐-2ᵇᶜ).
  // 이제 고른 곳이 정해져 있으면 «그 곳의 줄만» 낸다. 그 곳의 줄이 없으면 한 줄도
  // 내지 않는다 — 그 자리는 바로 아래 «발급 페이지 열기» 가 진다.
  // 아직 아무 곳도 안 골랐을 때만 종전 다섯 줄 그대로다(지어낸 절차 0건, §178).
  const guideLines = useMemo(() => {
    const picked = brokerGuideStep(brokerType);
    if (picked) return [picked];
    if (guide) return [];
    return GUIDE_STEP_LINES;
  }, [brokerType, guide]);

  // 이 자산군에서 못 고르는 것(증권사가 아닌 것)이 있으면 그 안내 문단.
  const blockedNote = useMemo(() => unselectableNote(brokersInClass), [brokersInClass]);

  // 자산군 × (모의 / 실전 주문) 표 — 판정은 paperMode/실측표에서 온다(src/lib/assetSupportMatrix.ts).
  const baseMatrixRows = useMemo(() => assetSupportMatrix(ASSET_TABS.map((t) => t.id)), []);
  // 시세 칸은 서버가 답해 준 줄에만 얹는다 — 모의·실전 칸은 흔들리지 않는다.
  const matrixRows = useMemo(
    () => withQuoteSources(baseMatrixRows, quoteSources),
    [baseMatrixRows, quoteSources],
  );
  // 경고할 것이 없으면 아무 말도 하지 않는다.
  const matrixWarnings = useMemo(() => liveWarningLines(matrixRows), [matrixRows]);
  const delayedQuoteWarning = useMemo(() => delayedQuoteSummary(matrixRows), [matrixRows]);
  // 「시세」 칸이 없는 이유 — 없으면 null(아무 말도 하지 않는다).
  const quoteNote = useMemo(
    () => quoteColumnNotice(quoteFetch, matrixRows),
    [quoteFetch, matrixRows],
  );

  // 표를 펼칠 때 시세 출처를 한 번 물어본다. 실패하면 칸이 안 생기고, 왜 없는지를
  // 표 위에 적는다(조용히 넘어가면 실시간과 구별되지 않는다).
  const askQuoteSources = () => {
    setQuoteFetch('loading');
    setQuoteSources(null);
    fetchQuoteSources()
      .then((rows) => {
        setQuoteSources(rows);
        setQuoteFetch(rows ? 'ok' : 'failed');
      })
      .catch(() => {
        setQuoteSources(null);
        setQuoteFetch('failed');
      });
  };

  const onToggleMatrix = () => {
    setShowMatrix((v) => !v);
    if (quoteFetch !== 'idle') return;
    askQuoteSources();
  };

  const onSelectAsset = (ac: AssetClass) => {
    setAssetClass(ac);
    // ★기본값을 '고를 수 있는 것' 중에서 세운다★ 종전에는 목록의 첫 항목을 그냥
    //   세웠다. 그 자리에 붙지 않는 id 가 오면 고객이 아무것도 안 건드리고 [등록]
    //   을 눌렀을 때 시작되지 않는 인스턴스가 만들어진다.
    const first = firstSelectable(BROKERS.filter((b) => b.assetClass === ac));
    if (first) setBrokerType(first.id);
  };

  const onSubmit = async () => {
    // 이름 미입력 시 자동 생성 — 고객 입력 최소화 (예: '키움 실전')
    const brokerLabel = BROKERS.find((b) => b.id === brokerType)?.name ?? brokerType;
    // 그리드에서 이미 막았지만, 화면 밖에서 값이 들어오는 경로가 생겨도 죽은
    // 인스턴스가 만들어지지 않게 등록 직전에 한 번 더 본다.
    const sup = brokerSupport(brokerType);
    if (!sup.selectable) {
      Alert.alert(`${brokerLabel} 는 고르실 수 없습니다`, sup.text ?? '');
      return;
    }
    /* ★이름이 «토글» 이 아니라 «실제로 가상으로 도는가» 를 따른다★ (2026-09-16 실측)
       종전엔 `isMock ? '모의' : '실전'` 이라 화면 토글만 봤다. 그런데 국내주식
       「모의투자」 브로커는 **토글과 무관하게** 언제나 가상으로 체결된다 — 이 화면이
       스스로 그렇게 적는다. 그래서 토글이 꺼진 채 등록하면 이름이
       **「모의투자 실전」** 이 됐다(실제로 그렇게 만들어진 것을 눈으로 봤다).
       계좌 목록에서 고객이 가장 먼저 알아야 하는 것이 「이게 진짜 돈인가」인데
       그 자리에 서로 반대인 두 낱말이 붙어 있었다(`lib/instanceAutoName`). */
    const finalName =
      name.trim() ||
      autoInstanceName({
        brokerLabel,
        paper: plan.paper != null,
        alwaysPaper: isAlwaysPaperBroker(assetClass, brokerType),
      });
    // v15 — OCX 방식은 API 키 불필요. v17(2026-09-06) — 모의는 자산군마다 다르다.
    if (plan.needsKey && !apiKey.trim()) {
      Alert.alert('입력 누락', 'App Key 를 입력하세요. (증권사/거래소 홈페이지에서 발급)');
      return;
    }
    if (plan.needsSecret && !apiSecret.trim()) {
      Alert.alert(
        '입력 누락',
        plan.paper
          ? '이 모의투자는 App Secret 을 실제로 사용합니다. 비워 두면 증권사·거래소에 붙지 않고 핀큐AI 안의 가상체결로만 돕니다.'
          : '실계좌는 App Secret 이 필요합니다.',
      );
      return;
    }
    const acctErr = kisAccountNoError(brokerType, conn, accountNo);
    if (acctErr) {
      Alert.alert('계좌번호 확인', acctErr);
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.createInstance({
        name: finalName,
        broker_type: brokerType,
        account_no: isKisBroker(brokerType) && conn === 'openapi' ? normalizeKisAccountNo(accountNo) : accountNo.trim(),
        // 쓰지 않는 키는 보내지 않는다(안 쓰는 자격증명을 서버에 쌓지 않는다).
        api_key: plan.needsKey ? apiKey.trim() : '',
        api_secret: plan.needsSecret ? apiSecret.trim() : '',
        is_mock: isMock,
        asset_class: assetClass,
        connection_type: useOcx ? 'ocx' : 'openapi',
        auto_start: autoStart,
      });
      await refresh();
      if (res.data?.id) setActive(res.data.id);
      // ★2026-09-06 조각 ⓒ-3′★ 종전에는 여기서 「등록 완료」만 띄웠다. 그 200 은
      //   DB 에 한 줄 썼다는 뜻일 뿐 거래소·증권사에 붙어 본 적이 없다
      //   (`POST /api/instances` 에 어댑터 호출 0건 — connectCheck.ts 실측).
      //   코인 계좌는 저장된 키로 잔고를 한 번 읽어 **실제로** 확인할 수 있다
      //   (READ-ONLY · 주문 0건). 주식·선물옵션은 그 경로가 없어 확인했다고
      //   말하지 않는다.
      let verdict = unverifiedVerdict(assetClass, useOcx ? 'ocx' : 'openapi', !!plan.paper);
      if (res.data?.id && canVerifyOnCreate(assetClass, !!plan.paper)) {
        setVerifying(true);
        try {
          const bal = await api.getInstanceCryptoBalance(res.data.id);
          verdict = verdictFromCryptoBalance(bal.data);
        } catch (e) {
          // 확인에 실패해도 계좌는 이미 만들어졌다 — 없앤 척하지 않는다.
          // ★서버가 사유를 적어 보낸 회는 그 한 문장을 앞에 세운다(2026-09-24)★
          //   종전에는 예외를 인자로 받지도 않고 버려, 우리 서버가 못 한 회
          //   (503·404·400·인증 만료)에도 고객이 제 거래소 키를 뒤지게 했다.
          verdict = verdictFromCryptoBalanceError(e);
        } finally {
          setVerifying(false);
        }
      }
      Alert.alert(`'${res.data?.name ?? finalName}' — ${verdict.title}`, verdict.detail, [
        { text: '확인', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      // `String(e)` 는 `Error: ...` 를 고객에게 읽혔다.
      Alert.alert('등록 실패', apiErrorText(e, '인스턴스를 등록하지 못했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
    >
      <Stack.Screen options={{ title: '인스턴스 추가', headerBackTitle: '뒤로' }} />
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* ★내 등급으로 할 수 있는 것 — 자산군을 고르기 «전에» 선다★
            (2026-10-04 · 조각 `ᵈʳᵛ-ⁱⁿˢᵗᵃᵈᵈᵍᵃᵗᵉ` ㊁)
            ★글자는 「내 라이선스」 그대로다★ 자산군 이름·「모의」 꼬리표·그 뜻풀이·
              「모의투자 전용 (실전 주문 불가)」·「동시 인스턴스」 는 그 화면이 쓰는 말
              그대로고, 새 낱말은 0개다(`lib/instanceAddLicenseNotice` 머리말).
            ★단추를 잠그지 않는다★ `_check_license_limit` 는 `is_admin` 이면 세 문을
              전부 건너뛰는데 이 응답에 `is_admin` 칸이 없다 — 모르는 것으로 운영자의
              등록을 막지 않는다(§178). 그래서 「거절됩니다」도 적지 않는다.
            ★줄 높이를 박지 않는다★ 이 상자의 글은 `lineHeight` 를 두지 않아 큰글씨
              배율에 자연 줄상자로 같이 커진다(`INSTANCE_ADD_LINE_HEIGHTS` 에 새 칸 0개). */}
        {licenseNotice && (
          <View style={styles.licenseBox}>
            <Text style={styles.licenseHead}>{INSTANCE_ADD_LICENSE_HEAD}</Text>
            {licenseNotice.assetLabels && (
              <Text style={styles.licenseLine}>
                이용 가능 자산군{' '}
                <Text style={styles.licenseStrong}>{licenseNotice.assetLabels.join(' · ')}</Text>
              </Text>
            )}
            {!!licenseNotice.mockAssetsNote && (
              <Text style={styles.licenseSub}>{licenseNotice.mockAssetsNote}</Text>
            )}
            {!!licenseNotice.mockOnlyText && (
              <Text style={styles.licenseLine}>{licenseNotice.mockOnlyText}</Text>
            )}
            {!!licenseNotice.instanceText && (
              <Text style={styles.licenseLine}>
                {licenseNotice.instanceLabel}{' '}
                <Text style={licenseNotice.instanceReached ? styles.licenseWarn : styles.licenseStrong}>
                  {licenseNotice.instanceText}
                </Text>
              </Text>
            )}
            {!!licenseNotice.instanceReachedText && (
              <Text style={styles.licenseWarnLine}>{licenseNotice.instanceReachedText}</Text>
            )}
          </View>
        )}

        {/* 자산군 선택 */}
        <Text style={styles.label}>자산군 *</Text>
        <View style={styles.assetGrid}>
          {ASSET_TABS.map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[
                styles.assetCard,
                assetClass === t.id && { borderColor: t.color, backgroundColor: t.color + '15' },
              ]}
              onPress={() => onSelectAsset(t.id)}
            >
              <Text style={[styles.assetLabel, assetClass === t.id && { color: t.color }]}>
                {t.label}
              </Text>
              <Text style={styles.assetDesc}>{t.desc}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* 고르기 «전에» 자산군끼리 견주어 보는 표 — 접어 둔다(BACKLOG ⓐ-3′). */}
        <TouchableOpacity style={styles.matrixToggle} onPress={onToggleMatrix}>
          <Text style={styles.matrixToggleText}>
            {showMatrix ? '▾' : '▸'} 자산군별로 무엇이 되는지 보기
          </Text>
        </TouchableOpacity>
        {showMatrix && (
          <View style={styles.matrixBox}>
            {matrixWarnings.map((line) => (
              <Text
                key={line}
                style={[
                  styles.matrixWarn,
                  { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixWarn, fontScale) },
                ]}
              >
                ⚠️ {line}
              </Text>
            ))}
            {/* 실시간이 아닌 시세로 도는 자산군이 있을 때만 나온다(ⓐ-3⁗). */}
            {delayedQuoteWarning && (
              <Text
                style={[
                  styles.matrixWarn,
                  { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixWarn, fontScale) },
                ]}
              >
                ⚠️ {delayedQuoteWarning}
              </Text>
            )}
            {/* ★「시세」 칸이 없는 이유를 적는다(§178 · BACKLOG ①ᶜ′)★ 못 물어본 것을
                조용히 넘어가면 실시간과 구별되지 않는다. 값은 지어내지 않는다. */}
            {quoteNote && (
              <View
                style={
                  quoteNote.tone === 'warn' ? styles.matrixNoteBoxWarn : styles.matrixNoteBoxInfo
                }
              >
                <Text
                  style={
                    quoteNote.tone === 'warn'
                      ? [
                          styles.matrixNoteWarnText,
                          { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixNoteWarnText, fontScale) },
                        ]
                      : [
                          styles.matrixNoteInfoText,
                          { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixNoteInfoText, fontScale) },
                        ]
                  }
                >
                  {quoteNote.tone === 'warn' ? '⚠️ ' : '⏳ '}
                  {quoteNote.text}
                </Text>
                {quoteNote.retry && (
                  <TouchableOpacity onPress={askQuoteSources} style={styles.matrixRetryBtn}>
                    <Text style={styles.matrixRetryText}>다시 시도</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {matrixRows.map((row) => (
              <View
                key={row.id}
                style={[styles.matrixRow, row.assetClass === assetClass && styles.matrixRowActive]}
              >
                <Text style={styles.matrixRowLabel}>{row.label}</Text>
                <Text
                  style={[
                    styles.matrixCell,
                    { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixCell, fontScale) },
                  ]}
                >
                  <Text style={styles.matrixCellKey}>모의투자 </Text>
                  <Text style={{ color: CELL_COLOR[row.paper.state] }}>{row.paper.text}</Text>
                </Text>
                <Text
                  style={[
                    styles.matrixCell,
                    { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixCell, fontScale) },
                  ]}
                >
                  <Text style={styles.matrixCellKey}>실전 주문 </Text>
                  <Text style={{ color: CELL_COLOR[row.live.state] }}>{row.live.text}</Text>
                </Text>
                {/* 서버가 답해 준 줄에만 있다 — 모르면 칸 자체를 그리지 않는다(§178). */}
                {row.quote && (
                  <Text
                    style={[
                      styles.matrixCell,
                      { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixCell, fontScale) },
                    ]}
                  >
                    <Text style={styles.matrixCellKey}>시세 </Text>
                    <Text style={{ color: CELL_COLOR[row.quote.state] }}>{row.quote.text}</Text>
                  </Text>
                )}
              </View>
            ))}
            {/* §178 — 「검증됐다」가 아니라 「경로가 있다」까지만 말한다. */}
            <Text
              style={[
                styles.matrixFoot,
                { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixFoot, fontScale) },
              ]}
            >
              주문이 전송되는 경로가 있는지까지입니다 — 실제 체결은 증권사·거래소 계좌 상태와
              장 시간에 따릅니다.
            </Text>
          </View>
        )}

        {/* 브로커 그리드 */}
        <Text style={styles.label}>
          {assetClass === 'stock' ? '증권사 (한국)' :
           assetClass === 'us_stock' ? '증권사 (미국)' :
           assetClass === 'crypto' ? '거래소 (KRW)' :
           assetClass === 'spot' ? '거래소 (USDT 현물)' :
           '거래소 (USDT 선물)'} *
        </Text>
        <View style={styles.brokerGrid}>
          {brokersInClass.map((b) => {
            // 붙을 수 없는 것은 고르게 두지 않는다 — 고르면 계좌만 만들어지고
            // 인스턴스가 영영 시작되지 않는다(src/lib/brokerSupport.ts 실측).
            const sup = brokerSupport(b.id);
            if (!sup.selectable) {
              return (
                <View key={b.id} style={[styles.brokerBtn, styles.brokerBtnBlocked]}>
                  <Text style={styles.brokerTextBlocked}>
                    {b.name} · {sup.badge}
                  </Text>
                </View>
              );
            }
            return (
              <TouchableOpacity
                key={b.id}
                style={[
                  styles.brokerBtn,
                  brokerType === b.id && styles.brokerBtnActive,
                ]}
                onPress={() => setBrokerType(b.id)}
              >
                <Text
                  style={[
                    styles.brokerText,
                    brokerType === b.id && styles.brokerTextActive,
                  ]}
                >
                  {b.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 증권사 칸에 섞여 있던 '거래소' 안내 — 없으면 아무 말도 하지 않는다. */}
        {blockedNote && (
          <View style={styles.blockedNote}>
            <Text style={styles.blockedNoteTitle}>
              {blockedNote.icon} {blockedNote.label}
            </Text>
            <Text
              style={[
                styles.blockedNoteText,
                { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.blockedNoteText, fontScale) },
              ]}
            >
              {blockedNote.text}
            </Text>
          </View>
        )}

        {/* 이름 — 비워두면 '증권사 실전/모의' 로 자동 생성 */}
        <Text style={styles.label}>인스턴스 이름 (선택 — 비우면 자동)</Text>
        <TextInput
          style={styles.input}
          placeholder="예: 키움 실계좌 / 업비트 시스템 트레이딩"
          placeholderTextColor={Colors.textMuted}
          value={name}
          onChangeText={setName}
        />

        {/* 계좌번호 */}
        <Text style={styles.label}>
          {assetClass === 'stock' ? '계좌번호' :
           assetClass === 'us_stock' ? '계좌 닉네임' :
           '거래소 닉네임'}
        </Text>
        <TextInput
          style={styles.input}
          placeholder={
            isKisBroker(brokerType) ? '예: 8101234501 (숫자 10자리)' :
            assetClass === 'stock' ? '예: 81012345-01' :
            assetClass === 'us_stock' ? '예: alpaca-paper' :
            '예: 메인계좌'
          }
          placeholderTextColor={Colors.textMuted}
          value={accountNo}
          onChangeText={(t) =>
            setAccountNo(isKisBroker(brokerType) && conn === 'openapi' ? normalizeKisAccountNo(t) : t)
          }
          keyboardType={isKisBroker(brokerType) && conn === 'openapi' ? 'number-pad' : 'default'}
          maxLength={isKisBroker(brokerType) && conn === 'openapi' ? 10 : undefined}
          autoCapitalize="none"
        />
        {kisAccountNoError(brokerType, conn, accountNo) && accountNo.length > 0 ? (
          <Text style={{ color: Colors.error, fontSize: FontSize.xs, marginTop: 4 }}>
            {kisAccountNoError(brokerType, conn, accountNo)}
          </Text>
        ) : null}

        {/* v15 — 국내주식이면 OCX/OpenAPI 라디오 선택 (고를 것이 없는 곳은 빼고) */}
        {assetClass === 'stock' && !connMoot && (
          <>
            <Text style={styles.label}>연결 방식 *</Text>
            <View style={styles.connRow}>
              {connOptions.includes('openapi') && (
                <TouchableOpacity
                  style={[styles.connOpt, conn === 'openapi' && styles.connOptActive]}
                  onPress={() => setConnectionType('openapi')}
                >
                  <Text style={[styles.connOptTitle, conn === 'openapi' && styles.connOptTitleActive]}>
                    🌐 OpenAPI
                  </Text>
                  <Text
                    style={[
                      styles.connOptDesc,
                      { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.connOptDesc, fontScale) },
                    ]}
                  >
                    앱키 발급 후 입력 · 모바일/PC 어디서나
                  </Text>
                </TouchableOpacity>
              )}
              {connOptions.includes('ocx') && (
                <TouchableOpacity
                  style={[styles.connOpt, conn === 'ocx' && styles.connOptActive]}
                  onPress={() => setConnectionType('ocx')}
                >
                  <Text style={[styles.connOptTitle, conn === 'ocx' && styles.connOptTitleActive]}>
                    🔌 OCX
                  </Text>
                  <Text
                    style={[
                      styles.connOptDesc,
                      { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.connOptDesc, fontScale) },
                    ]}
                  >
                    영웅문/HTS 로그인 · PC 전용
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            {/* 방식이 조용히 사라지면 고객은 이유를 모른다 — 왜 없는지를 적는다. */}
            {connNotice && (
              <View style={styles.blockedNote}>
                <Text style={styles.blockedNoteTitle}>
                  {connNotice.icon} {connNotice.label}
                </Text>
                <Text
                  style={[
                    styles.blockedNoteText,
                    { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.blockedNoteText, fontScale) },
                  ]}
                >
                  {connNotice.text}
                </Text>
              </View>
            )}
          </>
        )}

        {/* OCX 방식 안내 (국내주식 + OCX 선택 시) */}
        {useOcx ? (
          <View style={styles.kisHelp}>
            <Text style={styles.kisHelpTitle}>🔌 OCX 자체 로그인 방식</Text>
            <Text
              style={[
                styles.kisHelpText,
                { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.kisHelpText, fontScale) },
              ]}
            >
              ✅ App Key 발급 불필요 — 평소 쓰시는 영웅문/HTS 그대로{'\n'}
              ✅ 본인 PC 에 HTS 설치 + Bridge 가동 필요 (실행_*.bat){'\n'}
              ✅ 공인인증서/PIN 은 HTS 가 직접 처리 (저희는 안 봅니다){'\n'}
              ✅ 모의/실전 선택은 HTS 로그인 창에서{'\n\n'}
              ※ 모바일에서는 매매 X (조회만). 실제 주문은 PC에서.
            </Text>
          </View>
        ) : !plan.needsKey ? (
          /* 이 조합은 백엔드가 키를 아예 쓰지 않는다 — 없는 키를 지어내게 하지 않는다. */
          <View style={styles.kisHelp}>
            <Text style={styles.kisHelpTitle}>🧪 연결 키가 필요 없습니다</Text>
            <Text
              style={[
                styles.kisHelpText,
                { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.kisHelpText, fontScale) },
              ]}
            >
              {plan.paper?.text ?? ''}
            </Text>
          </View>
        ) : (
          <>
            {/* OpenAPI 발급 안내 */}
            <View style={styles.kisHelp}>
              <Text style={styles.kisHelpTitle}>📖 공식 Open API 발급</Text>
              <Text
                style={[
                  styles.kisHelpText,
                  { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.kisHelpText, fontScale) },
                ]}
              >
                증권사/거래소 홈페이지에 접속해서 OpenAPI 키를 발급받으세요.{'\n'}
                {guideLines.map((line) => `• ${line}\n`).join('')}
                {'\n'}발급된 App Key / Secret 를 아래에 입력하세요.
              </Text>
              {/* 고른 곳의 발급 페이지를 바로 연다 — 없으면 아무것도 그리지 않는다. */}
              {guide ? (
                <TouchableOpacity
                  style={styles.guideLink}
                  onPress={() => { void Linking.openURL(guide.url); }}
                  accessibilityRole="link"
                  accessibilityLabel={guide.label}
                >
                  <Ionicons name="open-outline" size={16} color={Colors.primary} />
                  <View style={styles.guideLinkBody}>
                    <Text style={styles.guideLinkText}>{guide.label}</Text>
                    <Text style={styles.guideLinkHost}>{guide.host}</Text>
                  </View>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* 모의 전용 키를 넣어야 하는 자리 — 실계좌 키를 넣으면 안 붙는다. */}
            {plan.paper?.keyWarning ? (
              <View style={styles.paperWarn}>
                <Text
                  style={[
                    styles.paperWarnText,
                    { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.paperWarnText, fontScale) },
                  ]}
                >
                  ⚠️ {plan.paper.keyWarning}
                </Text>
              </View>
            ) : null}

            <Text style={styles.label}>App Key *</Text>
            <TextInput
              style={styles.input}
              placeholder="발급받은 App Key"
              placeholderTextColor={Colors.textMuted}
              value={apiKey}
              onChangeText={setApiKey}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {plan.needsSecret ? (
              <>
                <Text style={styles.label}>App Secret *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="발급받은 App Secret"
                  placeholderTextColor={Colors.textMuted}
                  value={apiSecret}
                  onChangeText={setApiSecret}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </>
            ) : null}
          </>
        )}

        {/* 모의투자 토글 */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>모의투자 모드</Text>
            {/* §178 — 자산군마다 붙는 곳이 다르다. 모르는 조합이면 아무 말도 하지 않는다. */}
            {plan.toggleText ? (
              <Text style={styles.toggleDesc}>{plan.toggleText}</Text>
            ) : null}
          </View>
          <Switch
            value={isMock}
            onValueChange={setIsMock}
            trackColor={{ false: Colors.border, true: Colors.warning }}
            thumbColor={Colors.textPrimary}
          />
        </View>

        {/* v16 — 자동 시작 토글 */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            {/* ★고객이 읽을 말로 적는다★ (2026-09-16)
                종전: 「자동 시작 **(v16)**」 / 「데스크톱/**백엔드** 시작 시 …
                매번 직접 **클릭** 불필요」. (v16)은 우리 내부 버전이고, 「백엔드」는
                고객이 모르는 말이며, 폰에서는 「클릭」도 하지 않는다. 설정 화면에서
                같은 종류((v12)·(서버))를 걷어낸 것과 같은 자리다. */}
            <Text style={styles.toggleLabel}>자동 시작</Text>
            <Text style={styles.toggleDesc}>
              핀큐AI 가 켜질 때 이 계좌를 자동으로 가동합니다. 한 번 켜 두면 매번 직접 시작하지 않아도 됩니다.
            </Text>
          </View>
          <Switch
            value={autoStart}
            onValueChange={setAutoStart}
            trackColor={{ false: Colors.border, true: Colors.success }}
            thumbColor={Colors.textPrimary}
          />
        </View>

        {/* 등록 버튼 */}
        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
          disabled={submitting}
          onPress={onSubmit}
        >
          {submitting ? (
            <>
              <ActivityIndicator color={Colors.textPrimary} />
              {verifying ? (
                <Text style={styles.submitText}>거래소에 연결 확인 중…</Text>
              ) : null}
            </>
          ) : (
            <>
              <Ionicons name="add-circle-outline" size={18} color={Colors.textPrimary} />
              <Text style={styles.submitText}>
                {connectButtonLabel(assetClass, !!plan.paper)}
              </Text>
            </>
          )}
        </TouchableOpacity>

        <View style={styles.disclaimerBox}>
          <Ionicons name="information-circle-outline" size={14} color={Colors.warning} />
          <Text
            style={[
              styles.disclaimerText,
              { lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.disclaimerText, fontScale) },
            ]}
          >
            API 키는 서버에서 AES-256 으로 암호화되어 저장됩니다.
            거래 권한만 부여하고 출금 권한은 제외하세요.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: Spacing.xl },
  label: {
    fontSize: FontSize.base,
    color: Colors.primary,    // ALPHA-LABEL — 빨간 섹션 라벨
    fontWeight: FontWeight.bold,
    marginTop: 18,
    marginBottom: 8,
  },
  input: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
  },
  // ★등급 제약 상자★ 자산군 버튼 «위» 에 선다. 라이선스를 못 읽은 회는 이 상자가
  //   그려지지 않아 화면이 고침 전과 한 픽셀도 같다(§178).
  licenseBox: {
    marginTop: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  licenseHead: {
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
    fontWeight: FontWeight.bold,
  },
  licenseLine: { fontSize: FontSize.xs, color: Colors.textSecondary },
  licenseStrong: { color: Colors.textPrimary, fontWeight: '600' },
  licenseSub: { fontSize: FontSize.xxs, color: Colors.textMuted },
  licenseWarn: { color: Colors.warning, fontWeight: '700' },
  licenseWarnLine: { fontSize: FontSize.xxs, color: Colors.warning },
  assetGrid: { flexDirection: 'row', gap: 6 },
  assetCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  assetLabel: {
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
  },
  assetDesc: {
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  matrixToggle: { marginTop: 10, alignSelf: 'flex-start' },
  matrixToggleText: {
    color: Colors.info,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
  },
  matrixBox: {
    marginTop: 8,
    padding: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.base,
    gap: 8,
  },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배율만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/instanceAddLineHeight`). 두 곳에 적으면 갈린다 — 시험이 못 박는다.
  matrixWarn: {
    color: Colors.textPrimary,
    fontSize: FontSize.xs,
    backgroundColor: Colors.warningBg,
    borderWidth: 1,
    borderColor: Colors.warningBorder,
    borderRadius: Radius.base,
    padding: 8,
  },
  // 「시세」 칸이 없는 이유를 적는 칸. matrixWarn 은 Text 전용이라 통을 따로 둔다.
  matrixNoteBoxWarn: {
    backgroundColor: Colors.warningBg,
    borderWidth: 1,
    borderColor: Colors.warningBorder,
    borderRadius: Radius.base,
    padding: 8,
  },
  matrixNoteBoxInfo: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.base,
    padding: 8,
  },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배율만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/instanceAddLineHeight`). 두 곳에 적으면 갈린다 — 시험이 못 박는다.
  matrixNoteWarnText: { color: Colors.textPrimary, fontSize: FontSize.xs },
  matrixNoteInfoText: { color: Colors.textMuted, fontSize: FontSize.xs },
  matrixRetryBtn: { marginTop: 6, alignSelf: 'flex-start' },
  matrixRetryText: {
    color: Colors.info,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
    textDecorationLine: 'underline',
  },
  matrixRow: { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 6 },
  matrixRowActive: { borderTopColor: Colors.primary },
  matrixRowLabel: {
    color: Colors.textPrimary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    marginBottom: 2,
  },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배울만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/instanceAddLineHeight`). 칸이 셋이라 배선도 셋이다.
  matrixCell: { fontSize: FontSize.xxs },
  matrixCellKey: { color: Colors.textMuted },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배율만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/instanceAddLineHeight`). 두 곳에 적으면 갈린다 — 시험이 못 박는다.
  matrixFoot: { color: Colors.textMuted, fontSize: FontSize.xxs },
  brokerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  brokerBtn: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.base,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  brokerBtnActive: {
    backgroundColor: Colors.errorBg,
    borderColor: Colors.primary,
  },
  brokerText: { fontSize: FontSize.sm, color: Colors.textMuted, fontWeight: FontWeight.semibold },
  brokerTextActive: { color: Colors.primary },
  // 고를 수 없는 항목 — 목록에서 지우지 않고 왜 못 고르는지 보이게 남긴다.
  brokerBtnBlocked: {
    backgroundColor: 'transparent',
    borderStyle: 'dashed',
    opacity: 0.6,
  },
  brokerTextBlocked: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    fontWeight: FontWeight.semibold,
    textDecorationLine: 'line-through',
  },
  blockedNote: {
    marginTop: 10,
    padding: 10,
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
    borderWidth: 1,
    borderRadius: Radius.base,
  },
  blockedNoteTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    marginBottom: 4,
  },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배율만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/instanceAddLineHeight`). 부르는 자리가 **둘**이다 — 한 쪽만 고치면
  //   다른 상자가 그대로 붙는다. 시험이 둘 다 못 박는다.
  blockedNoteText: { color: Colors.textPrimary, fontSize: FontSize.xs },

  kisHelp: {
    marginTop: 12, padding: 12,
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.base,
    borderLeftWidth: 3, borderLeftColor: Colors.primary,
  },
  kisHelpTitle: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold, marginBottom: 4 },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배율만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/instanceAddLineHeight`). 두 곳에 적으면 갈린다 — 시험이 못 박는다.
  kisHelpText: { color: Colors.textPrimary, fontSize: FontSize.xs },

  // 고른 곳의 발급 페이지를 여는 줄 — 주소(호스트)를 같이 적어 어디로 가는지 보고 누른다.
  guideLink: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginTop: 10, paddingTop: 10,
    borderTopWidth: 1, borderTopColor: Colors.border,
  },
  guideLinkBody: { flex: 1 },
  guideLinkText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  guideLinkHost: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 1 },

  // 모의 전용 키 경고 — 실계좌 키를 넣으면 안 붙는 자리에만 뜬다.
  paperWarn: {
    marginTop: 12,
    padding: 10,
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
    borderWidth: 1,
    borderRadius: Radius.base,
  },
  // 줄 높이는 StyleSheet 에 안 적는다 — 글씨 배율만큼 같이 키워야 한다
  // (`INSTANCE_ADD_LINE_HEIGHTS.paperWarnText` · JSX 에서 `scaledLineHeight`).
  paperWarnText: { color: Colors.textPrimary, fontSize: FontSize.xs },

  // v15 — 연결 방식 라디오
  connRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  connOpt: {
    flex: 1,
    padding: 10,
    backgroundColor: Colors.surface,
    borderRadius: Radius.base,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  connOptActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.errorBg,
  },
  connOptTitle: {
    color: Colors.textSecondary,
    fontSize: FontSize.base,
    fontWeight: FontWeight.semibold,
    marginBottom: 2,
  },
  connOptTitleActive: {
    color: Colors.primary,
  },
  // 줄 높이는 `src/lib/instanceAddLineHeight` 가 들고 JSX 에서 준다(위 matrixFoot 주석).
  connOptDesc: {
    color: Colors.textMuted,
    fontSize: FontSize.xxs,
  },

  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: Colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  toggleLabel: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: FontWeight.semibold },
  toggleDesc: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },

  submitBtn: {
    marginTop: 24,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: Radius.lg,
  },
  submitText: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },

  disclaimerBox: {
    marginTop: 16,
    padding: 12,
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    flexDirection: 'row',
    gap: 6,
  },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배율만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/instanceAddLineHeight`). 두 곳에 적으면 갈린다 — 시험이 못 박는다.
  disclaimerText: {
    flex: 1,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
});
