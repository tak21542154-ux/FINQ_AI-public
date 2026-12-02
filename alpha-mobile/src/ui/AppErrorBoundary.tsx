// 화면이 오류로 멈췄을 때 고객이 보는 화면 (2026-09-10)
//
// ★무엇을 바꾸는가★ expo-router 의 기본 오류 화면은 운영 빌드에서
// "Something went wrong" / "Error: <원문>" / "Retry" **영어 세 줄**만 보여 준다
// (`node_modules/expo-router/build/views/ErrorBoundary.js` — 읽고 확인했다).
// 그 자리를 이 화면이 대신한다. **경계 자체는 그대로 expo-router 것**이다 —
// `app/_layout.tsx` 가 `ErrorBoundary` 라는 이름으로 이 컴포넌트를 내보내면
// 라우터가 잡은 오류를 여기에 넘겨 준다(`ErrorBoundaryProps`).
//
// 말할 내용은 전부 `src/lib/appCrashNotice.ts`(순수)가 정한다 — 여기는 그리기만 한다.

import { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import Constants from 'expo-constants';
import { Colors } from '@/constants/colors';
import {
  CRASH_TITLE,
  CRASH_TRADING_NOTE,
  CRASH_REPORT_NOTE,
  CRASH_COPY_HINT,
  CRASH_KEPT_NOTE,
  crashReason,
  crashDetail,
  crashCopyText,
  crashLogEntry,
  crashRepeatCount,
  crashRepeatNote,
  crashRestartFailedNote,
  CRASH_BOARD_BUTTON,
} from '../lib/appCrashNotice';
import { markCrashSeen, takeCrashSeenMark } from '../lib/crashSeenMark';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { recentErrors } from '../lib/recentErrors';
import { requestSupportBoard, supportOpenPostId } from '../lib/supportOpenRequest';
import {
  CRASH_SUBMIT_BUTTON,
  CRASH_SUBMIT_SENDING,
  crashReportNote,
  crashReportPost,
  crashSubmittedText,
  crashSubmitFailText,
  crashPostBlockedReason,
  type CrashSubmitStage,
} from '../lib/crashReportSubmit';
import api from '../api/client';
import { scaledLineHeight } from '../lib/scaledLineHeight';
import { CRASH_REASON_LINE_HEIGHTS } from '../lib/crashReasonLineHeight';
import { CRASH_NOTICE_LINE_HEIGHTS } from '../lib/crashNoticeLineHeight';

export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // 큰글씨 고객의 사유 줄(`lib/crashReasonLineHeight`)과 안내 일곱 줄
  // (`lib/crashNoticeLineHeight`)의 줄 높이를 배율만큼 같이 키운다 —
  // RN 은 `fontSize` 만 배율로 곱하고 `StyleSheet` 의 `lineHeight` 는 곱하지 않는다.
  const { fontScale } = useWindowDimensions();

  // ★앱 버전을 못 읽어도 화면은 떠야 한다★ 여기는 «이미 뭔가 깨진» 자리라
  // 이 화면이 또 던지면 고객이 보는 것이 아무것도 없어진다.
  const appVersion = useMemo(() => {
    try {
      return Constants.expoConfig?.version ?? null;
    } catch {
      return null;
    }
  }, []);

  // 사유는 **모르면 null** 이고, 그러면 아래에서 그 줄을 아예 안 그린다(§178).
  const reason = useMemo(() => crashReason(error), [error]);

  // ★시각은 오류마다 한 번만 잰다★ 보고서에 적는 시각과 기록에 담는 시각이 서로
  //   달라지면, 고객이 붙여 넣은 글과 「최근 오류」 줄이 다른 사건처럼 보인다.
  const atMs = useMemo(() => Date.now(), [error]);

  // ★[다시 시도] 를 눌러도 무슨 일이었는지 말할 수 있게 담아 둔다★ 지금까지 이
  //   화면의 오류는 어디에도 안 남아, 아래 칸을 길게 눌러 고르지 않은 고객은
  //   게시판에 「그냥 안 됩니다」밖에 적을 수 없었다.
  //   담다가 터져도 이 화면까지 죽이지 않는다 — 여기는 마지막 화면이다.
  //   ★폰에는 컴포넌트 테스트 판이 없다★ vitest 가 `src/lib/**` 만 읽으므로
  //   (`vitest.config.mts`) 여기는 `tsc` 까지만 잰다. 담는 규칙 자체는
  //   `crashLogEntry`·`recentErrors` 쪽 테스트가 못박는다.
  // ★같은 오류가 몇 번째인지★ 모르면 `null` 이고, 그러면 아래에서 그 줄을 아예 안
  //   그린다(§178). 담아 둔 것을 읽어 오는 일(`hydrate`)은 비동기라 아직 안 끝났을
  //   수 있는데, 그때 나오는 값은 **적게 세어진 값**이라 거짓말이 되지 않는다
  //   (`crashRepeatNote` 가 1 이하면 아무 말도 하지 않는다).
  const [repeatCount, setRepeatCount] = useState<number | null>(null);

  // ★시킨 대로 앱을 껐다 켰는데 또 난 것인지(조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★ 쪽지를 **실제로 집어
  //   든 경우에만** 켜진다. 저장소가 막혀 못 담았으면 종전 화면 그대로다(§178).
  const [restartFailed, setRestartFailed] = useState(false);

  useEffect(() => {
    try {
      const { key, text } = crashLogEntry(error);
      recentErrors.record(key, text, atMs);
      // ★열쇠로 찾지 않고 **고객이 읽는 문장**으로 모아 센다(조각 ⓐ-1ᵃ¹)★ 담는 열쇠는
      //   다듬기 전 원문이라, `apiErrorText` 가 서로 다른 원문을 같은 문장으로 모으는
      //   경우(경로만 다른 API 실패·네트워크 실패 계열) 같아 보이는 두 오류가 따로
      //   세어진다 — 두 번 본 고객이 되풀이 안내를 한 줄도 못 받았다. 담는 규칙은
      //   그대로 두고(이 폰의 7일치·PC 와 갈리지 않게) 읽는 쪽에서 모은다.
      setRepeatCount(crashRepeatCount(recentErrors.list(), text));
    } catch {
      /* 기록은 부수적이다 */
    }
    // ★「앱이 다시 뜬 뒤에도」를 여기서 집는다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★ 다시 뜬 앱의 경계는
    //   메모리가 비어 있으므로 「이 오류 화면을 봤다」만 저장소에 담아 두었다가 여기서
    //   집어 가며 지운다(한 번 쓰고 버린다). 같은 판에서 [다시 시도] 로 두 번 잡힌
    //   회는 판 id 가 같아 false 다 — 일어나지 않은 「다시 뜸」을 지어내지 않는다.
    //   집다가 터져도 이 마지막 화면까지 죽이지 않는다.
    let alive = true;
    void (async () => {
      try {
        const { key } = crashLogEntry(error);
        const seenBefore = await takeCrashSeenMark(AsyncStorage, key, atMs);
        if (alive && seenBefore) setRestartFailed(true);
        // ★이 회도 담아 둔다★ 다음 판에서 같은 오류가 나면 그때 말할 수 있다.
        await markCrashSeen(AsyncStorage, key, atMs);
      } catch {
        /* 못 집었으면 없던 일이다 — 그 줄을 안 그린다(§178) */
      }
    })();
    return () => {
      alive = false;
    };
  }, [error, atMs]);

  const repeatNote = useMemo(
    () => crashRepeatNote(repeatCount, { restartFailed }),
    [repeatCount, restartFailed],
  );
  const restartFailedNote = useMemo(() => crashRestartFailedNote(restartFailed), [restartFailed]);

  // ★[다시 시도하고 고객 게시판 열기]★ 여기서는 이동할 수 없다 — 이 화면이 떠 있는
  //   동안 `<Stack>` 은 언마운트된 상태다(`lib/supportOpenRequest.ts` 머리말).
  //   그래서 쪽지를 남기고 `retry()` 를 부른다. 다시 뜬 트리의 `useSupportBoardRequest`
  //   가 그 쪽지를 집어 `/support` 로 보낸다.
  //   ★「열립니다」를 이 화면에 적지 않는다(§178)★ 적어 봐야 고객은 못 읽는다 —
  //   `retry()` 가 이 컴포넌트를 언마운트하고, 같은 오류가 또 나면 **새 인스턴스**가
  //   뜨므로 여기 세운 상태는 남지 않는다(`views/Try.js`: 자식을 다시 그린다).
  //   그때 고객이 읽을 말은 이미 있다 — 위의 「N번째」 줄(`crashRepeatNote`)이다.
  const openBoard = () => {
    try {
      // ★접수한 그 글로 보낸다 (2026-09-17, 조각 ⓐ-3⁴)★ 번호를 모르면 칸이 안 실려
      //   종전 그대로 글쓰기가 열린다 — 한 글자도 달라지지 않는다.
      requestSupportBoard(Date.now(), { postId: submittedPostId });
    } catch {
      /* 쪽지는 메모리다 — 여기까지 올 일은 없지만 이 화면을 죽이지 않는다 */
    }
    try {
      void retry();
    } catch {
      /* 다시 그리지 못하면 화면은 그대로다 — 아래 복사 안내가 그대로 살아 있다 */
    }
  };

  // ★보고서와 접수 글이 «같은 한 건»이어야 한다★ 화면 아래 칸에 펼친 원문과 [오류
  //   바로 접수] 가 보내는 본문이 서로 다른 시각·다른 버전으로 만들어지면, 고객이
  //   붙여 넣은 글과 접수된 글이 다른 사건처럼 보인다. 그래서 **한 번만** 만든다.
  const detail = useMemo(() => {
    let at: string | null = null;
    try {
      at = new Date(atMs).toISOString();
    } catch {
      at = null;
    }
    // expo-router 의 경계는 componentStack 을 넘겨 주지 않는다 — 없는 것을 지어내지 않는다.
    return crashDetail(error, null, appVersion, at);
  }, [error, appVersion, atMs]);

  const report = useMemo(() => crashCopyText(detail), [detail]);

  // ★못 할 일을 손잡이로 보여 주지 않는다★ 게시판 경로는 전부 인증 경로라
  //   (`app/api/routes/support.py`) 토큰이 없으면 눌러도 401 이다. 그때는 버튼을
  //   내놓지 않고 여태 쓰던 문장(길게 눌러 고르기 → 게시판)을 그대로 적는다.
  const canSubmit = useMemo(() => {
    try {
      return api.hasToken();
    } catch {
      return false;   // 토큰을 못 읽으면 «보낼 수 있다»고 말하지 않는다
    }
  }, []);

  // ★누르기 전에는 한 글자도 안 보낸다(§178)★ `idle` 이 그 사실이다.
  const [submitStage, setSubmitStage] = useState<CrashSubmitStage>('idle');
  // ★서버가 답한 뒤에만 채운다★ 보내는 동안에는 버튼 글자만 바뀌고 이 줄은 없다.
  const [submitNote, setSubmitNote] = useState<string | null>(null);
  // ★접수된 글 번호★ 서버가 `id` 를 줬을 때만 찬다. [다시 시도하고 고객 게시판 열기]
  //   가 이 번호를 실어 보내 **그 글**을 편다(조각 ⓐ-3⁴). 모르면 `null` 그대로다 —
  //   번호를 지어내면 고객이 없는 글을 찾는다(§178).
  const [submittedPostId, setSubmittedPostId] = useState<number | null>(null);

  /**
   * ★게시판까지 «가지 않고» 이 자리에서 접수한다 (2026-09-16)★
   *
   * 폰이 여태 시킨 일은 길게 눌러 고르기 → 복사 → [다시 시도하고 고객 게시판 열기]
   * → 글쓰기 → 붙여 넣기였다. 방금 앱이 멈춘 사람에게다. 보낼 곳
   * (`POST /api/support/posts`)은 게시판 화면이 이미 쓰고 있었고, 없던 것은
   * **이 자리의 버튼 하나**였다(PC 는 `6904fd9a6` 에서 먼저 닫혔다).
   */
  const submitReport = () => {
    if (submitStage === 'sending' || submitStage === 'done') return;
    // ★게시판 글쓰기와 같은 값을 보낸다★ `app/support.tsx` 도 `Platform.OS` 를 보낸다 —
    //   한쪽만 `mobile` 이면 CS 가 같은 고객의 글 둘을 다른 기기로 읽는다.
    const post = crashReportPost(detail, Platform.OS);
    if (!post) {
      // 눌렀는데 아무 일도 안 나는 것이 제일 나쁘다 — 왜 못 보내는지 적는다.
      setSubmitStage('failed');
      setSubmitNote(crashPostBlockedReason());
      return;
    }
    setSubmitStage('sending');
    setSubmitNote(null);
    void Promise.resolve()
      .then(() =>
        api.createSupportPost({
          kind: post.kind,
          title: post.title,
          content: post.content,
          app_version: post.appVersion,
          platform: post.platform,
        }),
      )
      .then((resp) => {
        setSubmitStage('done');
        setSubmitNote(crashSubmittedText(resp?.data?.id));
        setSubmittedPostId(supportOpenPostId(resp?.data?.id));
      })
      .catch((e) => {
        setSubmitStage('failed');
        setSubmitNote(crashSubmitFailText(e));
      });
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{CRASH_TITLE}</Text>

        {/* 사유를 못 뽑았으면 이 줄은 없다 — 빈칸을 「알 수 없는 오류」로 채우지 않는다. */}
        {reason ? (
          <Text
            style={[
              styles.reason,
              { lineHeight: scaledLineHeight(CRASH_REASON_LINE_HEIGHTS.reason, fontScale) },
            ]}
          >
            {reason}
          </Text>
        ) : null}

        <Text
          style={[
            styles.note,
            { lineHeight: scaledLineHeight(CRASH_NOTICE_LINE_HEIGHTS.note, fontScale) },
          ]}
        >
          {CRASH_TRADING_NOTE}
        </Text>

        {/* ★처음이면 이 줄은 없다★ 한 번 난 것을 「반복됩니다」라고 하지 않는다(§178).
            [다시 시도] 위에 둔다 — 또 누르기 «전에» 읽어야 할 말이다. */}
        {repeatNote ? (
          <Text
            style={[
              styles.repeat,
              { lineHeight: scaledLineHeight(CRASH_NOTICE_LINE_HEIGHTS.repeat, fontScale) },
            ]}
            testID="crash_repeat_note"
          >
            {repeatNote}
          </Text>
        ) : null}

        {/* ★이미 앱을 껐다 켜고 온 회에만 선다★ 위 되풀이 줄은 그때 다음 손잡이를
            말하지 않으므로(말을 두 번 하지 않는다) 이 줄이 이어서 말한다. */}
        {restartFailedNote ? (
          <Text
            style={[
              styles.repeat,
              { lineHeight: scaledLineHeight(CRASH_NOTICE_LINE_HEIGHTS.repeat, fontScale) },
            ]}
            testID="crash_restart_failed_note"
          >
            {restartFailedNote}
          </Text>
        ) : null}

        <TouchableOpacity style={styles.retry} onPress={retry} accessibilityRole="button">
          <Text style={styles.retryText}>다시 시도</Text>
        </TouchableOpacity>

        {/* ★게시판까지 «데려다 준다»★ 지금까지는 길 이름만 읊었다. 그 게시판은 방금 난
            오류를 한 번 눌러 글에 붙이는 칸을 이미 들고 있다(`app/support.tsx`). */}
        <TouchableOpacity
          style={styles.board}
          onPress={openBoard}
          accessibilityRole="button"
          testID="crash_open_board"
        >
          <Text style={styles.boardText}>{CRASH_BOARD_BUTTON}</Text>
        </TouchableOpacity>

        {/* ★로그인한 고객에게만 보인다★ 위 `canSubmit` 참고 — 못 할 일은 안 내놓는다.
            끝난 뒤에는 다시 누르지 못하게 둔다(같은 사고가 여러 글로 쌓이면 CS 가
            한 건을 여러 건으로 읽는다). */}
        {canSubmit ? (
          <TouchableOpacity
            style={[styles.submit, submitStage === 'done' ? styles.submitDone : null]}
            onPress={submitReport}
            disabled={submitStage === 'sending' || submitStage === 'done'}
            accessibilityRole="button"
            testID="crash_submit_report"
          >
            <Text style={[styles.submitText, submitStage === 'done' ? styles.submitDoneText : null]}>
              {submitStage === 'sending' ? CRASH_SUBMIT_SENDING : CRASH_SUBMIT_BUTTON}
            </Text>
          </TouchableOpacity>
        ) : null}

        {/* ★서버가 답한 뒤에만 말한다(§178)★ 보내는 동안에는 이 줄이 없다 —
            「접수했습니다」를 먼저 적지 않는다. */}
        {submitNote ? (
          <Text
            style={[
              submitStage === 'done' ? styles.submitDoneNote : styles.submitFailNote,
              {
                lineHeight: scaledLineHeight(
                  submitStage === 'done'
                    ? CRASH_NOTICE_LINE_HEIGHTS.submitDoneNote
                    : CRASH_NOTICE_LINE_HEIGHTS.submitFailNote,
                  fontScale,
                ),
              },
            ]}
            testID={submitStage === 'done' ? 'crash_submit_done' : 'crash_submit_failed'}
          >
            {submitNote}
          </Text>
        ) : null}

        <Text
          style={[
            styles.reportNote,
            { lineHeight: scaledLineHeight(CRASH_NOTICE_LINE_HEIGHTS.reportNote, fontScale) },
          ]}
          testID="crash_report_note"
        >
          {crashReportNote(canSubmit, CRASH_REPORT_NOTE)}
        </Text>
        <Text
          style={[
            styles.copyHint,
            { lineHeight: scaledLineHeight(CRASH_NOTICE_LINE_HEIGHTS.copyHint, fontScale) },
          ]}
        >
          {CRASH_COPY_HINT}
        </Text>

        {/* 클립보드 패키지가 없으므로 «복사했다» 고 하지 않고, 고를 수 있는 칸에 펼쳐 둔다. */}
        <TextInput
          style={styles.report}
          value={report}
          editable={false}
          multiline
          scrollEnabled
          selectTextOnFocus
          testID="crash_report_text"
        />

        {/* ★없는 것을 약속하지 않는다(§178)★ 담기는 것은 한 줄이지 스택이 아니고,
            앱을 끄면 사라진다 — 그 사실을 그대로 적는다. */}
        <Text
          style={[
            styles.keptNote,
            { lineHeight: scaledLineHeight(CRASH_NOTICE_LINE_HEIGHTS.keptNote, fontScale) },
          ]}
        >
          {CRASH_KEPT_NOTE}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  body: { padding: 20, paddingTop: 64, gap: 12 },
  title: { color: Colors.textPrimary, fontSize: 18, fontWeight: '700' },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배율만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/crashReasonLineHeight`). 두 곳에 적으면 갈린다 — 시험이 못 박는다.
  reason: { color: Colors.warning, fontSize: 14 },
  note: { color: Colors.textSecondary, fontSize: 13 },
  repeat: { color: Colors.warning, fontSize: 13 },
  retry: {
    marginTop: 4,
    alignSelf: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    backgroundColor: Colors.primary,
  },
  retryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  board: {
    alignSelf: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  boardText: { color: Colors.textPrimary, fontSize: 14, fontWeight: '600' },
  submit: {
    alignSelf: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    backgroundColor: Colors.primary,
  },
  submitDone: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  // 끝난 뒤에는 바탕이 옅어지므로 흰 글씨를 그대로 두면 안 읽힌다.
  submitDoneText: { color: Colors.textMuted },
  submitDoneNote: { color: Colors.textSecondary, fontSize: 12.5 },
  submitFailNote: { color: Colors.warning, fontSize: 12.5 },
  reportNote: { marginTop: 8, color: Colors.textSecondary, fontSize: 13 },
  copyHint: { color: Colors.textMuted, fontSize: 12 },
  keptNote: { marginTop: 4, color: Colors.textMuted, fontSize: 12 },
  report: {
    marginTop: 4,
    maxHeight: 220,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.inputBg,
    color: Colors.textSecondary,
    fontSize: 11,
    textAlignVertical: 'top',
  },
});
