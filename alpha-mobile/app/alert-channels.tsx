// 알림 멀티 채널 설정 (v12 — 2026-05-19)
//
// 텔레그램 / 디스코드 / 슬랙 3개 채널의 webhook URL 등록 + 토글 + 테스트 발송.
// 진입: 설정 → 알림 채널 관리

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Skeleton } from '@/src/ui';
import api, { type AlertChannels } from '../src/api/client';
import { apiErrorText } from '../src/lib/apiErrorText';
import { telegramChannelHint } from '../src/lib/telegramLinkGuide';
import { alertChannelTestNote } from '../src/lib/alertChannelTestNote';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { ALERT_CHANNEL_HINT_LINE_HEIGHTS } from '../src/lib/alertChannelHintLineHeight';
import {
  type AlertChannelsReadState,
  alertChannelsReadStateAfterLoad,
  canEditAlertChannels,
  alertChannelsUnknownNote,
  shouldOfferAlertChannelsReload,
  alertChannelsReloadLabel,
} from '../src/lib/alertChannelsState';

export default function AlertChannelsScreen() {
  // ★큰글씨 고객의 줄 높이★ RN 은 `fontSize` 만 시스템 배율로 곱하고 `StyleSheet` 의
  //   `lineHeight` 는 안 곱한다 — 채널 안내 네 자리가 배율을 올리면 붙었다.
  //   밑수는 `src/lib/alertChannelHintLineHeight` 한 곳에만 적는다.
  // ★자리가 둘이고 값이 다르다★ 카드 안내는 폭 310·fs 11(밑수 1.4545) · 머리 안내는
  //   폭 336·fs 12(밑수 1.5000) 다. 한 수로 뭉개면 한쪽이 틀린다.
  const { fontScale } = useWindowDimensions();
  const cardHintLH = {
    lineHeight: scaledLineHeight(ALERT_CHANNEL_HINT_LINE_HEIGHTS.cardHint, fontScale),
  };
  // ★이 줄이 «체결 알림이 여기로 간다» 를 말하는 유일한 자리다★ 100% 에 이미 두 줄이라
  //   한 줄로 끝나는 회가 0번이다 — 어느 배율에서도 이 계산이 실제로 닿는다.
  const introLH = {
    lineHeight: scaledLineHeight(ALERT_CHANNEL_HINT_LINE_HEIGHTS.intro, fontScale),
  };
  const [channels, setChannels] = useState<AlertChannels | null>(null);
  const [discordUrl, setDiscordUrl] = useState('');
  const [slackUrl, setSlackUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  // ★보이는 「꺼짐 · 미등록」 이 «내 설정» 인가★ 판정은 화면 밖 순수 함수에 있다
  //   (`src/lib/alertChannelsState.ts` — 왜 필요한지도 거기 적혀 있다).
  const [readState, setReadState] = useState<AlertChannelsReadState>('loading');
  const [readErr, setReadErr] = useState<unknown>(undefined);
  const [reloading, setReloading] = useState(false);

  // ★되읽기가 넘어진 회에 «손에 값이 있는가» 를 알아야 한다★ `load` 는 `[]` 로
  //   묶여 있어 `channels` 를 못 본다. 판정이 그 한 가지를 묻기 때문에 ref 로 남긴다.
  const channelsRef = useRef<AlertChannels | null>(null);
  const putChannels = useCallback((next: AlertChannels) => {
    channelsRef.current = next;
    setChannels(next);
  }, []);

  const load = useCallback(async () => {
    try {
      const { data } = await api.getAlertChannels();
      putChannels(data);
      setReadState('known');
      setReadErr(undefined);
    } catch (e: any) {
      // ★사유를 버리지 않는다★ 종전에는 알림창 한 번으로만 말하고 화면에는 아무
      //   표시도 남기지 않았다. 알림창은 포커스마다(`useFocusEffect`) 다시 떠서
      //   길을 막기만 했으므로, 사유를 **화면 안**으로 옮겨 그 자리에서 다시 읽게 한다.
      setReadErr(e);
      setReadState(
        alertChannelsReadStateAfterLoad({ hasChannels: channelsRef.current !== null, error: e }),
      );
    } finally {
      setLoading(false);
    }
  }, [putChannels]);

  const canEdit = canEditAlertChannels(readState);

  const reload = async () => {
    setReloading(true);
    try {
      await load();
    } finally {
      setReloading(false);
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  // ★연동하고 돌아온 고객이 「미등록」을 다시 보지 않게 한다★ 이 화면의 안내는
  //   고객을 `/telegram-link` 로 보내는데, 한 번만 읽으면 돌아와도 chat_id 가
  //   없던 그때 값 그대로라 토글이 계속 잠겨 있다(§178 — 낡은 값을 사실처럼 그린다).
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // 텔레그램 칸 안내 — 없는 이름(「텔레그램 등록 화면」)을 짚지 않는 한 벌.
  const telegramHint = telegramChannelHint(channels?.telegram.chat_id_set);

  const toggle = async (
    field: 'telegram_enabled' | 'discord_enabled' | 'slack_enabled',
    value: boolean,
  ) => {
    // ★화면만 잠그면 저장이 샌다★ 쓰는 쪽에서 한 번 더 막는다(`settings.tsx` 선례).
    if (!canEdit) return;
    setSaving(true);
    try {
      const { data } = await api.updateAlertChannels({ [field]: value });
      putChannels(data.channels);
    } catch (e: any) {
      Alert.alert('저장 실패', apiErrorText(e, '채널 사용 여부를 저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  const saveDiscord = async () => {
    // ★화면만 잠그면 저장이 샌다★ 쓰는 쪽에서 한 번 더 막는다(`settings.tsx` 선례).
    if (!canEdit) return;
    setSaving(true);
    try {
      const { data } = await api.updateAlertChannels({
        discord_webhook_url: discordUrl,
        discord_enabled: discordUrl.length > 0,
      });
      putChannels(data.channels);
      setDiscordUrl('');
      Alert.alert(
        '저장 완료',
        discordUrl ? '디스코드 webhook 등록됨' : '디스코드 webhook 해제됨',
      );
    } catch (e: any) {
      Alert.alert('저장 실패', apiErrorText(e, '디스코드 webhook 주소를 저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  const saveSlack = async () => {
    // ★화면만 잠그면 저장이 샌다★ 쓰는 쪽에서 한 번 더 막는다(`settings.tsx` 선례).
    if (!canEdit) return;
    setSaving(true);
    try {
      const { data } = await api.updateAlertChannels({
        slack_webhook_url: slackUrl,
        slack_enabled: slackUrl.length > 0,
      });
      putChannels(data.channels);
      setSlackUrl('');
      Alert.alert('저장 완료', slackUrl ? '슬랙 webhook 등록됨' : '슬랙 webhook 해제됨');
    } catch (e: any) {
      Alert.alert('저장 실패', apiErrorText(e, '슬랙 webhook 주소를 저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    // ★화면만 잠그면 저장이 샌다★ 쓰는 쪽에서 한 번 더 막는다(`settings.tsx` 선례).
    if (!canEdit) return;
    setTesting(true);
    try {
      const { data } = await api.testAlertChannels();
      // ★한 통도 안 나간 회에 「먼저 채널을 등록하세요」 라고 하지 않는다★ 등록은
      //   멀쩡한데 스위치만 꺼 둔 고객도 그 빈 배열을 받는다(판정 머리말 참고).
      const note = alertChannelTestNote(channels, data.result);
      Alert.alert(note.title, note.body);
    } catch (e: any) {
      Alert.alert('테스트 실패', apiErrorText(e, '테스트 알림을 보내지 못했습니다.'));
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: '알림 채널 관리', headerStyle: { backgroundColor: Colors.background } }} />
        <View style={{ padding: Spacing.lg }}>
          <Skeleton width="90%" height={12} />
          <Skeleton width="70%" height={12} style={{ marginTop: Spacing.sm, marginBottom: Spacing.lg }} />
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skeletonCard}>
              <View style={styles.skeletonCardHead}>
                <Skeleton width={20} height={20} radius={Radius.sm} />
                <Skeleton width={80} height={16} />
                <View style={{ flex: 1 }} />
                <Skeleton width={40} height={22} radius={Radius.pill} />
              </View>
              <Skeleton width="100%" height={38} radius={Radius.sm} style={{ marginTop: Spacing.lg }} />
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{ title: '알림 채널 관리', headerStyle: { backgroundColor: Colors.background } }}
      />
      <ScrollView contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}>
        {/* ★이 줄이 «무슨 알림이 이 채널로 오는가» 를 말하는 유일한 자리다★
            2026-10-02 — 종전에는 「체결/일일리포트/만료알림을 받을 채널을 …」 이라
            적었는데 셋 중 **둘이 0건**이었다(백엔드에서 소스로 셌다 ·
            `services/alert_fanout.CHANNEL_DELIVERS_NOTICE` 머리말이 그 셈이다) ::
            ⑴ 체결 — `notify_trade_fill` 은 운영 호출자가 0곳이고, 실제 체결 경로는
              앱 알림함 + 운영자 텔레그램 + 푸시를 쓴다. 디스코드·슬랙에 0건.
            ⑵ 일일리포트 — `daily_report` 는 운영자 채널·관리자 FCM 토큰으로 가고
              내용도 전체 회원 집계다. 고객 채널에 0건.
            ⑶ 만료 안내 — 참. 셋 중 이것 하나만 이 통로로 온다.
            ★고객이 잃던 것★ 디스코드를 등록한 고객이 「이제 체결이 여기로 온다」 고
            읽고 앱 「알림」·푸시를 안 봤다 — 시스템 트레이딩 고객에게 그것은
            **주문이 나간 사실을 모르는 일**이다. 그래서 체결이 실제로 오는 곳을
            같이 적는다(새 어휘 0글자 — 「알림」·「푸시」 는 홈 탭 카드의 그 글자다).
            ★발송 경로는 0줄 안 바꿨다★ 체결을 이 채널로 보내기로 하는 것은 통 수와
            비용이 느는 결정이라 사람이 정할 자리다. */}
        <Text style={[styles.intro, introLH]}>
          라이선스 만료 안내를 받을 채널을 선택하세요. 체결 알림은 앱 「알림」·푸시로
          옵니다. 디스코드/슬랙은 webhook URL만 등록하면 즉시 사용 가능합니다.
        </Text>

        {/* ★보이는 값이 «내 설정» 이 아닌 회에는 먼저 그 말을 한다(§178)★ 조회에
            성공하면 이 줄은 한 글자도 서지 않는다. 종전에는 알림창 한 번이 전부였고,
            화면은 등록해 둔 webhook 을 「미등록」 으로 그린 채 [해제] 를 눌리게 뒀다
            (`src/lib/alertChannelsState.ts` 머리말 — 그 한 번이 등록을 지웠다). */}
        {alertChannelsUnknownNote(readState, readErr) ? (
          <Text style={[styles.notice, introLH]}>
            {alertChannelsUnknownNote(readState, readErr)}
          </Text>
        ) : null}
        {/* ★못 읽은 회에 그 자리에서 다시 묻는 길★ 종전에는 화면을 나갔다 다시 여는
            것이 유일한 길이었다. 읽힌 회에는 이 버튼이 안 선다. */}
        {shouldOfferAlertChannelsReload(readState) ? (
          <TouchableOpacity
            style={[styles.reloadBtn, reloading && { opacity: 0.5 }]}
            onPress={reload}
            disabled={reloading}
            accessibilityRole="button"
            accessibilityLabel={alertChannelsReloadLabel(reloading)}
          >
            <Ionicons name="refresh" size={16} color={Colors.primary} />
            <Text style={styles.reloadBtnText}>{alertChannelsReloadLabel(reloading)}</Text>
          </TouchableOpacity>
        ) : null}

        {/* 텔레그램 — 아이콘 색은 각 서비스 공식 브랜드 컬러 (외부 브랜드 마크, 앱 테마 아님) */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="paper-plane" size={20} color="#0088CC" />
            <Text style={styles.cardTitle}>텔레그램</Text>
            <Switch
              value={channels?.telegram.enabled ?? false}
              onValueChange={(v) => toggle('telegram_enabled', v)}
              disabled={saving || !canEdit || !channels?.telegram.chat_id_set}
              trackColor={{ false: Colors.border, true: Colors.primary }}
            />
          </View>
          <Text style={[styles.cardHint, cardHintLH]}>{telegramHint.text}</Text>
          {telegramHint.action !== null && (
            <TouchableOpacity
              style={styles.linkBtn}
              onPress={() => router.push(telegramHint.action!.route as any)}
            >
              <Text style={styles.linkBtnText}>{telegramHint.action.label}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 디스코드 */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="chatbubbles" size={20} color="#5865F2" />
            <Text style={styles.cardTitle}>디스코드</Text>
            <Switch
              value={channels?.discord.enabled ?? false}
              onValueChange={(v) => toggle('discord_enabled', v)}
              disabled={saving || !canEdit || !channels?.discord.webhook_set}
              trackColor={{ false: Colors.border, true: Colors.primary }}
            />
          </View>
          {channels?.discord.webhook_set && channels.discord.webhook_preview && (
            <Text style={styles.preview}>등록된 webhook: {channels.discord.webhook_preview}</Text>
          )}
          <TextInput
            style={styles.input}
            placeholder="https://discord.com/api/webhooks/..."
            placeholderTextColor={Colors.textPlaceholder}
            value={discordUrl}
            onChangeText={setDiscordUrl}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={[styles.btn, styles.btnPrimary, !canEdit && { opacity: 0.5 }]}
              onPress={saveDiscord}
              disabled={saving || !canEdit}
            >
              <Text style={styles.btnTextPrimary}>
                {discordUrl ? '등록' : '해제'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.cardHint, cardHintLH]}>
            디스코드 채널 → ⚙ 채널 편집 → 연동 → Webhook → 새 Webhook → URL 복사
          </Text>
        </View>

        {/* 슬랙 */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="logo-slack" size={20} color="#4A154B" />
            <Text style={styles.cardTitle}>슬랙</Text>
            <Switch
              value={channels?.slack.enabled ?? false}
              onValueChange={(v) => toggle('slack_enabled', v)}
              disabled={saving || !canEdit || !channels?.slack.webhook_set}
              trackColor={{ false: Colors.border, true: Colors.primary }}
            />
          </View>
          {channels?.slack.webhook_set && channels.slack.webhook_preview && (
            <Text style={styles.preview}>등록된 webhook: {channels.slack.webhook_preview}</Text>
          )}
          <TextInput
            style={styles.input}
            placeholder="https://hooks.slack.com/services/..."
            placeholderTextColor={Colors.textPlaceholder}
            value={slackUrl}
            onChangeText={setSlackUrl}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={[styles.btn, styles.btnPrimary, !canEdit && { opacity: 0.5 }]}
              onPress={saveSlack}
              disabled={saving || !canEdit}
            >
              <Text style={styles.btnTextPrimary}>{slackUrl ? '등록' : '해제'}</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.cardHint, cardHintLH]}>
            슬랙 워크스페이스 → 앱 → "Incoming Webhooks" 추가 → 채널 선택 → URL 복사
          </Text>
        </View>

        {/* 테스트 발송 */}
        <TouchableOpacity
          style={[styles.testBtn, (testing || !canEdit) && { opacity: 0.5 }]}
          onPress={sendTest}
          disabled={testing || !canEdit}
        >
          <Ionicons name="send" size={18} color={Colors.textPrimary} />
          <Text style={styles.testBtnText}>
            {testing ? '발송 중...' : '활성화된 채널로 테스트 메시지 발송'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  // ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `introLH` 로 얹는다
  //   (밑수는 `src/lib/alertChannelHintLineHeight` 의 `intro`).
  intro: { color: Colors.textMuted, fontSize: FontSize.sm, marginBottom: Spacing.lg },

  // ★고지 줄★ `intro` 와 같은 크기(배율 줄 높이도 `introLH` 한 벌을 쓴다)지만,
  //   읽고 넘길 안내가 아니라 «지금 보이는 것이 틀렸다» 는 말이라 테두리로 가른다.
  notice: {
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  reloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
    marginBottom: Spacing.lg,
  },
  reloadBtnText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },

  // 로딩 스켈레톤
  skeletonCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  skeletonCardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  cardTitle: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.semibold,
  },
  // ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `cardHintLH` 로 얹는다
  //   (`src/lib/alertChannelHintLineHeight`).
  cardHint: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 6 },
  linkBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  linkBtnText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  preview: { color: Colors.textSecondary, fontSize: FontSize.xs, marginBottom: 6 },
  input: {
    backgroundColor: Colors.inputBg,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    marginTop: 8,
  },
  buttonRow: { flexDirection: 'row', marginTop: 8, gap: 8 },
  btn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  btnPrimary: { backgroundColor: Colors.primary },
  btnTextPrimary: { color: Colors.textPrimary, fontWeight: FontWeight.semibold, fontSize: FontSize.sm },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: Radius.md,
    marginTop: Spacing.md,
  },
  testBtnText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
