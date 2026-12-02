// 고객 게시판(오류신고·건의) — 폰 (2026-09-06, 조각 ③)
//
// ★폼이 아니라 게시판이다★ 이미 있던 접수 경로(`/api/v1/consult/submit`)는 한 방향이라
// 고객이 자기가 무엇을 보냈는지도, 답이 왔는지도 앱 안에서 다시 볼 수 없었다. 여기는
// 왕복이다 — 내 글 목록 · 운영자 답변 · 내가 덧붙이는 설명이 한 자리에 남는다.
// 서버는 조각 ①(`app/api/routes/support.py`), PC 화면은 조각 ②(`SupportBoardPanel.tsx`).
// 화면 규칙(길이·유형·문구)은 PC 와 **같은 파일 규칙**을 쓴다(`src/lib/supportBoardView.ts`).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator,
  RefreshControl, KeyboardAvoidingView, Platform, Alert, useWindowDimensions,
} from 'react-native';
import Constants from 'expo-constants';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api, { type SupportPost, type SupportPostDetail } from '../src/api/client';
import { apiErrorText } from '../src/lib/apiErrorText';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { SUPPORT_COMPOSE_LINE_HEIGHTS } from '../src/lib/supportComposeLineHeights';
import { SUPPORT_BODY_LINE_HEIGHT } from '../src/lib/supportBodyLineHeight';
import { SUPPORT_EMPTY_LINE_HEIGHT } from '../src/lib/supportEmptyLineHeight';
import { SUPPORT_LIST_NOTE_LINE_HEIGHTS } from '../src/lib/supportListNoteLineHeights';
import {
  SUPPORT_KINDS,
  supportLabel,
  supportComposeCheck,
  supportReplyCheck,
  supportReplyCountText,
  supportAnswerBadge,
  supportListView,
  supportStaleNote,
  supportVersionNote,
  supportMoreView,
  supportMergePosts,
  SUPPORT_CONTENT_MAX,
} from '../src/lib/supportBoardView';
import {
  recentErrors,
  mergeRecentErrorsByText,
  recentErrorSummary,
  recentErrorBlock,
  appendRecentErrorBlock,
  recentErrorClearConfirm,
  recentErrorClearedNote,
  RECENT_ERRORS_WHERE,
  type RecentError,
} from '../src/lib/recentErrors';
import { markSupportPostSeen, staffReplySeenValue } from '../src/lib/supportUnread';
import { supportDeepLinkPostId, supportDeepLinkFailNote } from '../src/lib/supportDeepLink';
import { supportOpensWrite } from '../src/lib/supportOpenRequest';
import { kstStampLabel } from '../src/lib/kstLabel';

const PAGE_SIZE = 50;

function platformLabel(): string {
  if (Platform.OS === 'android') return '안드로이드';
  if (Platform.OS === 'ios') return 'iOS';
  return Platform.OS;
}

// 글·답변의 시각. ★KST 로 못 박는다(2026-09-24)★ 종전에는 `getHours()` 라 **폰
// 시간대**를 그대로 따르고 **어느 시간대인지 한 글자도 안 적혀 있었다**. 같은 글을
// 운영자는 KST 로 보므로, KST 가 아닌 폰의 고객은 답변이 몇 시에 달렸는지를 운영자와
// 다르게 읽으면서 어긋난 줄도 몰랐다. `created_at` 은 offset 이 빠져 올 수도 있어
// (`DateTime(timezone=True)` 지만 SQLite 에서는 안 붙는다) `parseServerTime` 갈래가
// 필요하다 — 그 한 벌이 `src/lib/kstLabel.ts` 에 있고 PC 와 같은 글자를 낸다.
function when(iso: string | null): string {
  return kstStampLabel(iso);
}

export default function SupportBoardScreen() {
  const loggedIn = api.hasToken();

  // ★큰글씨 고객★ RN 은 `fontSize` 만 글씨 배율로 곱하고 StyleSheet 의 `lineHeight` 는
  // 안 곱한다 — 글쓰기 갈래의 안내 세 벌은 130% 부터 줄과 줄이 붙는다
  // (`src/lib/supportComposeLineHeights.ts` 머리주석).
  const { fontScale } = useWindowDimensions();
  const composeLh = {
    recentConfirmText: scaledLineHeight(SUPPORT_COMPOSE_LINE_HEIGHTS.recentConfirmText, fontScale),
    recentWhere: scaledLineHeight(SUPPORT_COMPOSE_LINE_HEIGHTS.recentWhere, fontScale),
    hint: scaledLineHeight(SUPPORT_COMPOSE_LINE_HEIGHTS.hint, fontScale),
  };
  // ★답 그 자체★ 상세 갈래의 본문 두 자리(내 질문·운영자 답변)는 145% 에서 비가
  // 1.207 로 떨어져 줄이 붙는다 (`src/lib/supportBodyLineHeight.ts` 머리주석).
  const bodyLh = scaledLineHeight(SUPPORT_BODY_LINE_HEIGHT, fontScale);
  // ★비어 있는 까닭★ 「아직 운영자 답변이 없습니다…」와 목록의 빈 사유는 본문보다 한
  // 픽셀 낮은 20 이라 **130% 부터** 비가 1.282 로 떨어져 줄이 붙는다
  // (`src/lib/supportEmptyLineHeight.ts` 머리주석).
  const emptyLh = scaledLineHeight(SUPPORT_EMPTY_LINE_HEIGHT, fontScale);
  // ★지금 보는 것이 전부인가★ 목록 위 낡음 사유·딥링크 실패 사유(11/18)와 카드 안
  // 「되물어 기다리는 중」(11/17)은 **130% 부터** 비가 1.286·1.214 로 떨어져 줄이 붙는다
  // (`src/lib/supportListNoteLineHeights.ts` 머리주석 — 자리마다 폭을 따로 쟀다).
  const staleLh = scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale, fontScale);
  const reaskedLh = scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked, fontScale);
  // ★한 줄뿐인 자리도 깎인다★ 「62건 중 50건 보는 중」은 네 배율 다 1줄이라 **붙을 이웃
  // 줄이 없다** — 그래서 종전에는 「고칠 결함이 0개」로 적혀 있었다. 그러나 맨 18 은 fs 11
  // 의 자연 줄상자(16·19·21·24)보다 115% 부터 좁아 **보이는 그 한 줄이 위아래로 깎인다**
  // (145% −6px). 아래에 글이 더 있다는 것을 말하는 유일한 줄이다
  // (`src/lib/supportListNoteLineHeights.ts` 머리주석 — 실측 수가 거기 있다).
  const moreNoteLh = scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.moreNote, fontScale);

  // ★`null` 과 `[]` 는 다른 뜻이다★ null = 아직/못 읽었다 · [] = 읽었고 글이 없다.
  const [posts, setPosts] = useState<SupportPost[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 지금까지 읽어 둔 장수. 「더 보기」로만 늘고, 새로고침은 **읽던 만큼** 다시 읽는다 —
  // 목록으로 돌아올 때마다 50건으로 접히면 방금 읽던 오래된 글이 화면에서 사라진다.
  const [pagesLoaded, setPagesLoaded] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  const [mode, setMode] = useState<'list' | 'compose'>('list');
  const [detail, setDetail] = useState<SupportPostDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // 작성 칸
  const [kind, setKind] = useState('bug');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // 사라진 오류 배너를 여기서 다시 꺼내 쓴다(`src/lib/recentErrors`). 글쓰기로 들어갈 때
  // 한 번 읽는다 — 쓰는 동안 목록이 바뀌어 방금 본 건수와 달라지면 오히려 헷갈린다.
  const [recent, setRecent] = useState<RecentError[]>([]);
  const [attached, setAttached] = useState(false);
  // 「지우기」는 되돌릴 수 없다 — 한 번 더 묻고 나서만 지운다.
  const [confirmClear, setConfirmClear] = useState(false);
  // 지운 뒤에도 한 줄은 남긴다. 칸이 그냥 사라지면 고객은 지워진 것인지 모른다.
  const [clearedNote, setClearedNote] = useState<string | null>(null);
  // 덧붙이는 설명
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);

  // ★알림에서 들어온 글 번호★ (2026-09-06 조각 ⓛ) 답변 푸시는 `post_id` 를 싣는데
  //   이 화면이 그것을 받지 않아 목록까지만 갔다 — 글이 여러 개면 고객이 다시 찾아야 했다.
  // ★크래시 화면에서 왔는가★ (2026-09-12 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹) 오류 화면의 [다시 시도하고
  //   고객 게시판 열기] 는 이 칸을 실어 보낸다(`lib/supportOpenRequest.SUPPORT_BOARD_WRITE_HREF`).
  //   실린 값이 그 한 글자일 때만 참으로 본다 — 아니면 종전 그대로 목록이다.
  const { postId: postIdParam, write: writeParam } = useLocalSearchParams<{
    postId?: string | string[];
    write?: string | string[];
  }>();
  const wantsWrite = supportOpensWrite(writeParam);
  const linkedPostId = supportDeepLinkPostId(postIdParam);
  // 한 번 처리한 번호는 다시 열지 않는다 — 고객이 ‹ 내 글 목록 으로 나왔는데
  // 화면이 다시 그려질 때마다 도로 끌고 들어가면 목록을 볼 수가 없다.
  const handledPostId = useRef<number | null>(null);
  // 글쓰기도 **한 번만** 연다 — 고객이 ‹ 내 글 목록 으로 나왔는데 다시 그려질 때마다
  // 도로 글쓰기로 끌고 들어가면 제 글도, 운영자 답변도 볼 수가 없다.
  const handledWrite = useRef(false);
  const [linkNote, setLinkNote] = useState<string | null>(null);

  const appVersion = Constants.expoConfig?.version;

  /**
   * 내 글 목록.
   * ★새로고침 실패가 읽어 둔 목록을 지우지 않는다★ 목록이 사라지면 고객은 글이
   * 지워진 줄 안다 — 목록은 두고 사유만 위에 붙인다(`supportStaleNote`).
   */
  // 콜백이 장수 때문에 새로 만들어지면 `useFocusEffect` 가 다시 돌아 목록을 두 번 읽는다.
  const pagesLoadedRef = useRef(1);
  useEffect(() => { pagesLoadedRef.current = pagesLoaded; }, [pagesLoaded]);

  const load = useCallback(async () => {
    if (!api.hasToken()) { setLoading(false); return; }
    const want = Math.max(1, Math.trunc(pagesLoadedRef.current));
    try {
      // 서버 한 장의 최대가 50건이라(`PAGE_SIZE_MAX`) 읽던 장수만큼 이어 읽는다.
      // 대부분의 고객은 want === 1 이라 요청 수는 종전 그대로 한 번이다.
      let acc: SupportPost[] = [];
      let last: number = NaN;
      for (let page = 1; page <= want; page++) {
        const r = await api.listSupportPosts({ page, size: PAGE_SIZE });
        const got = r.data?.posts ?? [];
        acc = supportMergePosts(acc, got);
        last = typeof r.data?.total === 'number' ? r.data.total : NaN;
        // 서버가 더 줄 게 없으면 거기서 멈춘다 — 빈 장을 더 부르지 않는다.
        // 통째로 빈 장이었다면 그 장은 «읽은 장»으로 세지 않는다(운영자가 글을 지워
        // 건수가 줄어든 뒤에도 새로고침마다 없는 장을 한 번씩 더 부르게 된다).
        if (got.length < PAGE_SIZE) {
          setPagesLoaded(got.length > 0 ? page : Math.max(1, page - 1));
          break;
        }
        if (page === want) setPagesLoaded(page);
      }
      setPosts(acc);
      setTotal(Number.isFinite(last) ? last : null);
      setError(null);
    } catch (e) {
      setError(apiErrorText(e, '목록을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  /**
   * 「＋ 더 보기」 — 다음 한 장만 이어 붙인다. PC 조각 ⓧ 과 같은 한 벌이다.
   *
   * ★실패해도 읽어 둔 것을 지우지 않는다★ 장수도 올리지 않는다(다음 새로고침이
   * 없는 장을 부르지 않게). 사유는 목록 위 같은 자리(`stale`)에 붙는다.
   */
  const loadMore = useCallback(async () => {
    if (!api.hasToken() || loadingMore) return;
    const next = pagesLoadedRef.current + 1;
    setLoadingMore(true);
    try {
      const r = await api.listSupportPosts({ page: next, size: PAGE_SIZE });
      setPosts((prev) => supportMergePosts(prev ?? [], r.data?.posts ?? []));
      if (typeof r.data?.total === 'number') setTotal(r.data.total);
      setPagesLoaded(next);
      setError(null);
    } catch (e) {
      setError(apiErrorText(e, '다음 목록을 불러오지 못했습니다.'));
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openDetail = useCallback(async (id: number, fromPush = false) => {
    setDetailLoading(true);
    try {
      const r = await api.getSupportPost(id);
      setDetail(r.data);
      setReply('');
      if (fromPush) setLinkNote(null);
      // ★화면에 실제로 그려진 운영자 답변만 '본 것' 으로 적는다★ 목록을 스쳐 본 것은
      //   답변을 본 것이 아니다. 값이 없으면 아무것도 적지 않는다(§178) —
      //   못 읽은 것을 읽었다고 표시하면 배지가 꺼지고 답을 놓친다.
      void markSupportPostSeen(id, staffReplySeenValue(r.data));
    } catch (e) {
      const why = apiErrorText(e, '잠시 후 다시 시도해 주세요.');
      // ★알림에서 들어온 갈래는 팝업으로 말하지 않는다★ 앱이 막 떴을 때 뜨는
      //   경고창은 눌러서 닫고 나면 사유가 사라진다 — 목록 위에 남겨 둔다.
      if (fromPush) setLinkNote(supportDeepLinkFailNote(id, why));
      else Alert.alert('글을 열지 못했습니다', why);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  /**
   * 알림에서 들어왔으면 그 글을 편다. **한 번만** 한다.
   *
   * ★로그인하지 않았으면 아무것도 하지 않는다★ 목록 자리에 이미 로그인 안내가
   * 뜬다 — 거기에 「글을 열지 못했습니다」를 겹쳐 봐야 사유만 흐려진다.
   */
  useEffect(() => {
    if (linkedPostId === null) return;
    if (handledPostId.current === linkedPostId) return;
    handledPostId.current = linkedPostId;
    if (!api.hasToken()) return;
    setMode('list');
    void openDetail(linkedPostId, true);
  }, [linkedPostId, openDetail]);

  /**
   * 글쓰기로 들어간다. 이때 「최근 오류」를 한 번 읽는다.
   * ★쓰는 도중에 목록을 갈아 끼우지 않는다★ 방금 「2건」이라고 본 것이 붙일 때 3건이면
   *   고객은 제가 안 본 것을 함께 접수하게 된다.
   */
  const openWrite = () => {
    setAttached(false);
    setConfirmClear(false);
    setClearedNote(null);
    setMode('compose');
    // ★담아 둔 것을 먼저 읽는다★ 폰의 저장소는 비동기라, 앱을 켠 직후 곧장 여기로
    //   들어오면 지난 실행의 오류가 아직 안 올라와 있을 수 있다. 읽어 온 뒤에 한 번
    //   더 세우면 「어제 그 오류」가 목록에 뜬다(두 번 불러도 한 번만 읽는다).
    // ★그 뒤로는 갈아 끼우지 않는다★ 방금 「2건」이라고 본 것이 붙일 때 3건이면
    //   고객은 제가 안 본 것을 함께 접수하게 된다.
    // ★같은 문장은 한 줄로 모아 읽는다 (조각 ⓐ-1ᵃ¹′)★ 그러지 않으면 「최근 오류
    //   2건」이라고 적힌 것을 붙였는데 본문에 같은 문장이 두 줄 들어가고, 되풀이인
    //   것이 각각 한 번씩으로 보인다 — 운영자도 되풀이를 못 알아본다.
    setRecent(mergeRecentErrorsByText(recentErrors.list()));
    void recentErrors.hydrate().then(() => {
      setRecent((prev) =>
        prev.length === 0 ? mergeRecentErrorsByText(recentErrors.list()) : prev,
      );
    });
  };

  /**
   * 크래시 화면에서 온 고객에게는 글쓰기 칸을 **바로** 연다. (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹)
   *
   * ★왜★ 여기까지 온 고객은 방금 앱이 멈추는 것을 보고 [다시 시도하고 고객 게시판
   *   열기] 를 누른 사람이다. 그런데 도착하는 자리는 **내 글 목록**이라, 방금 난 오류를
   *   붙일 칸(`attachRecent`)에 닿으려면 [＋ 오류신고·건의 남기기] 를 한 번 더 눌러야 했다.
   * ★한 번만 한다★ `handledWrite` — 나왔는데 도로 끌고 들어가지 않는다.
   * ★알림으로 연 글이 있으면 그쪽이 먼저다★ 답변을 읽으러 들어온 고객을 빈 글쓰기
   *   칸에 떨어뜨리지 않는다(그 갈래는 `write` 를 싣지 않으므로 지금은 겹치지 않는다).
   * ★로그인하지 않았으면 아무것도 안 한다★ 목록 자리에 로그인 안내가 뜬다 —
   *   그 위에 빈 글쓰기 칸을 겹쳐 봐야 접수되지 않는다. **대신 그 자리의
   *   [로그인하고 돌아오기] 가 이 칸을 함께 실어 보내므로**(`supportListView` 의
   *   `wantsWrite` → `lib/loginRedirect`), 로그인을 마치고 돌아오면 그때 여기가 연다
   *   (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ).
   */
  useEffect(() => {
    if (!wantsWrite) return;
    if (handledWrite.current) return;
    if (linkedPostId !== null) return;
    if (!api.hasToken()) return;
    handledWrite.current = true;
    openWrite();
    // `openWrite` 는 매 렌더 새로 만들어지는 함수라 의존성에 넣지 않는다 — 넣으면 매
    // 렌더마다 다시 돈다. 안에서 쓰는 것은 전부 setter 와 모듈 하나뿐이라 낡지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsWrite, linkedPostId]);

  /**
   * 최근 오류를 본문 뒤에 붙인다. 고객이 적어 둔 글은 한 글자도 안 지운다.
   * ★서버가 받는 길이 안에서만 붙인다★ 넘치게 붙여 놓고 접수 단추에서 막으면,
   *   고객은 제가 쓴 글을 어디서 지워야 하는지 모른다.
   */
  const attachRecent = () => {
    const base = content.replace(/\s+$/, '');
    const room = SUPPORT_CONTENT_MAX - base.length - (base ? 2 : 0) - 1;
    const block = recentErrorBlock(recent, room);
    if (!block.text) {
      Alert.alert('붙이지 못했습니다', '본문이 너무 길어 오류 내용을 붙일 자리가 없습니다.');
      return;
    }
    setContent(appendRecentErrorBlock(content, block.text));
    setAttached(true);
  };

  /**
   * 담아 둔 오류를 이 폰에서 지운다.
   * ★되묻고 나서만 지운다★ 서버에 없는 기록이라 되돌릴 수 없다.
   * ★본문에 붙인 글자는 건드리지 않는다★ 고객이 쓴 글을 말없이 고치지 않는다 —
   *   대신 「그대로 남아 있다」고 적어 준다.
   */
  const onClearRecent = () => {
    const cleared = recent.length;
    recentErrors.clear();
    setRecent([]);
    setConfirmClear(false);
    setClearedNote(recentErrorClearedNote(cleared, attached));
  };

  /** 담긴 것이 없으면 `null` — 화면은 그 줄을 그리지 않는다. */
  const recentSummary = recentErrorSummary(recent);
  /** 되묻는 문장. 지울 것이 없으면 `null` — 손잡이도 그리지 않는다. */
  const clearConfirm = recentErrorClearConfirm(recent);

  const submit = async () => {
    const check = supportComposeCheck({ kind, title, content });
    if (!check.ok) { Alert.alert('입력 확인', check.reason ?? ''); return; }
    setSubmitting(true);
    try {
      const r = await api.createSupportPost({
        kind,
        title: title.trim(),
        content: content.trim(),
        // ★못 읽은 버전을 지어내지 않는다★ 빈 값으로 보낸다(§178).
        app_version: appVersion ?? '',
        platform: Platform.OS,
      });
      setTitle(''); setContent(''); setKind('bug');
      setRecent([]); setAttached(false);
      setMode('list');
      setDetail(r.data);
      load();
    } catch (e) {
      Alert.alert('등록 실패', apiErrorText(e, '글을 등록하지 못했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  const sendReply = async () => {
    if (!detail) return;
    const check = supportReplyCheck(reply);
    if (!check.ok) { Alert.alert('입력 확인', check.reason ?? ''); return; }
    setReplying(true);
    try {
      await api.addSupportReply(detail.id, reply.trim());
      setReply('');
      // 서버가 센 답글이 실제로 어떻게 쌓였는지는 다시 읽어야 안다(짐작해 그리지 않는다).
      const r = await api.getSupportPost(detail.id);
      setDetail(r.data);
      void markSupportPostSeen(detail.id, staffReplySeenValue(r.data));
      load();
    } catch (e) {
      Alert.alert('등록 실패', apiErrorText(e, '설명을 덧붙이지 못했습니다.'));
    } finally {
      setReplying(false);
    }
  };

  // ── 상세 ─────────────────────────────────────────────────────────────────
  if (detail) {
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Stack.Screen options={{ title: '오류신고·건의' }} />
        <ScrollView style={styles.container} contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}>
          <TouchableOpacity onPress={() => setDetail(null)}><Text style={styles.back}>‹ 내 글 목록</Text></TouchableOpacity>

          <View style={styles.badgeRow}>
            <Text style={styles.badge}>{supportLabel(detail.kind_label, detail.kind)}</Text>
            <Text style={styles.badgeMuted}>{supportLabel(detail.status_label, detail.status)}</Text>
          </View>
          <Text style={styles.detailTitle}>{detail.title}</Text>
          <Text style={styles.metaLine}>
            {when(detail.created_at)}
            {detail.app_version ? ` · v${detail.app_version}` : ''}
            {detail.platform ? ` · ${detail.platform}` : ''}
          </Text>
          <Text style={[styles.body, { lineHeight: bodyLh }]}>{detail.content}</Text>

          <Text style={styles.sectionLabel}>주고받은 내용</Text>
          {(detail.replies ?? []).length === 0 ? (
            // ★없는 답을 있는 척하지 않는다(§178)★ 접수됐다는 사실까지만 말한다.
            <Text style={[styles.empty, { lineHeight: emptyLh }]}>아직 운영자 답변이 없습니다. 접수된 글은 운영자가 확인합니다.</Text>
          ) : (
            (detail.replies ?? []).map((r) => (
              <View key={r.id} style={[styles.replyCard, r.is_staff && styles.replyStaff]}>
                <Text style={[styles.replyWho, r.is_staff && styles.replyWhoStaff]}>
                  {supportLabel(r.author_label, r.is_staff ? '운영자' : '작성자')} · {when(r.created_at)}
                </Text>
                <Text style={[styles.body, { lineHeight: bodyLh }]}>{r.content}</Text>
              </View>
            ))
          )}

          <Text style={styles.sectionLabel}>설명 덧붙이기</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            placeholder="재현 방법·화면 상황 등 더 알려 주실 내용을 적어 주세요"
            placeholderTextColor={Colors.textPlaceholder}
            value={reply} onChangeText={setReply} multiline textAlignVertical="top"
          />
          <TouchableOpacity style={[styles.submit, replying && { opacity: 0.6 }]} onPress={sendReply} disabled={replying}>
            {replying ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>덧붙이기</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // ── 작성 ─────────────────────────────────────────────────────────────────
  if (mode === 'compose') {
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Stack.Screen options={{ title: '오류신고·건의' }} />
        <ScrollView style={styles.container} contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}>
          <TouchableOpacity onPress={() => setMode('list')}><Text style={styles.back}>‹ 내 글 목록</Text></TouchableOpacity>

          <View style={styles.chipRow}>
            {SUPPORT_KINDS.map((k) => (
              <TouchableOpacity key={k.value} onPress={() => setKind(k.value)}
                style={[styles.chip, kind === k.value && styles.chipActive]}>
                <Text style={[styles.chipText, kind === k.value && styles.chipTextActive]}>{k.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TextInput style={styles.input} placeholder="제목" placeholderTextColor={Colors.textPlaceholder}
            value={title} onChangeText={setTitle} maxLength={200} />
          <TextInput style={[styles.input, styles.textarea]}
            placeholder="어떤 화면에서 무엇을 하셨을 때 무슨 일이 있었는지 적어 주세요"
            placeholderTextColor={Colors.textPlaceholder}
            value={content} onChangeText={setContent} multiline textAlignVertical="top" />

          {/*
            ★사라진 오류 알림을 여기서 되찾는다★ 전역 오류 배너는 9초 뒤 없어지는데,
            그 배너가 하는 말이 「「오류신고·건의」에 남겨 주세요」다. 담긴 것이 없으면
            이 줄 자체를 **안 그린다**(§178 — 없는 것을 말하지 않는다).
          */}
          {(recentSummary || clearedNote) && (
            <View style={styles.recentBox}>
              {recentSummary && (
                <View style={styles.recentRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.recentSummary}>{recentSummary}</Text>
                    {/* 서버에 있는 기록이 아니다 — 어디에 있는 것인지 그대로 적는다 */}
                    <Text style={[styles.recentWhere, { lineHeight: composeLh.recentWhere }]}>{RECENT_ERRORS_WHERE}</Text>
                  </View>
                  <View style={styles.recentBtns}>
                    <TouchableOpacity
                      onPress={attachRecent}
                      disabled={attached}
                      style={[styles.recentBtn, attached && { opacity: 0.5 }]}
                    >
                      <Text style={styles.recentBtnText}>{attached ? '본문에 붙였습니다' : '본문에 붙이기'}</Text>
                    </TouchableOpacity>
                    {/*
                      ★남는 것이 있으면 지울 손잡이도 있어야 한다★ 이제 이 기록은
                      앱을 껐다 켜도 7일간 이 폰에 남는다(`recentErrorsStore`).
                      그런데 고객이 스스로 지울 자리가 여태 0곳이었다(`clear()` 호출부 0건).
                    */}
                    <TouchableOpacity
                      onPress={() => setConfirmClear(true)}
                      disabled={confirmClear}
                      style={[styles.recentClearBtn, confirmClear && { opacity: 0.5 }]}
                    >
                      <Text style={styles.recentClearBtnText}>지우기</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* ★되돌릴 수 없다★ 한 번 더 묻고, 무엇이 사라지는지 그대로 적는다 */}
              {recentSummary && confirmClear && clearConfirm && (
                <View style={styles.recentConfirm}>
                  <Text style={[styles.recentConfirmText, { lineHeight: composeLh.recentConfirmText }]}>{clearConfirm}</Text>
                  <View style={styles.recentBtns}>
                    <TouchableOpacity onPress={onClearRecent} style={styles.recentDangerBtn}>
                      <Text style={styles.recentDangerBtnText}>지웁니다</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setConfirmClear(false)} style={styles.recentClearBtn}>
                      <Text style={styles.recentClearBtnText}>그만두기</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* 지운 뒤 — 칸이 그냥 사라지면 지워진 것인지 알 수 없다 */}
              {clearedNote && <Text style={[styles.recentWhere, { lineHeight: composeLh.recentWhere }]}>{clearedNote}</Text>}
            </View>
          )}

          {/* 무엇이 같이 전송되는지 숨기지 않는다. 버전을 못 읽었으면 그대로 적는다. */}
          <Text style={[styles.hint, { lineHeight: composeLh.hint }]}>{supportVersionNote(appVersion, platformLabel())}</Text>
          <Text style={[styles.hint, { lineHeight: composeLh.hint }]}>이 글은 운영자와 나만 봅니다(공개 커뮤니티가 아닙니다).</Text>

          <TouchableOpacity style={[styles.submit, submitting && { opacity: 0.6 }]} onPress={submit} disabled={submitting}>
            {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>접수하기</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // ── 목록 ─────────────────────────────────────────────────────────────────
  const view = supportListView({
    loggedIn,
    loadedOnce: posts !== null,
    loading,
    error,
    count: posts?.length ?? 0,
    // 크래시 화면에서 왔는데 로그아웃이면, [로그인하고 돌아오기] 가 이 칸을 함께
    // 실어 보내 **돌아온 자리에서** 글쓰기가 열리게 한다(조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ).
    wantsWrite,
    // 운영자 답변 알림에서 왔는데 로그인 유지 기간이 끝났으면, 그 번호도 함께 실어
    // 보내 **돌아온 자리에서 그 글이 펴지게** 한다(조각 ⓐ-3⁴ᵇ). 종전에는 `next` 만
    // 실려 로그인을 마친 자리가 목록이었다.
    postId: linkedPostId,
  });
  const stale = supportStaleNote({ loadedOnce: posts !== null, error });
  const more = supportMoreView({ shown: posts?.length ?? 0, total, loading: loadingMore });

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: '오류신고·건의' }} />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
      >
        {loggedIn && (
          <TouchableOpacity style={styles.writeBtn} onPress={openWrite}>
            <Text style={styles.writeBtnText}>＋ 오류신고·건의 남기기</Text>
          </TouchableOpacity>
        )}

        {stale && <Text style={[styles.stale, { lineHeight: staleLh }]}>{stale}</Text>}

        {linkNote && <Text style={[styles.stale, { lineHeight: staleLh }]}>{linkNote}</Text>}

        {view.kind === 'loading' && (
          <View style={styles.center}><ActivityIndicator color={Colors.primary} /><Text style={[styles.empty, { lineHeight: emptyLh }]}>{view.note}</Text></View>
        )}
        {(view.kind === 'need-login' || view.kind === 'error' || view.kind === 'empty') && (
          <Text style={[styles.empty, { lineHeight: emptyLh }]}>{view.note}</Text>
        )}

        {/* ★이름만 말하고 끝내지 않는다★ 비로그인 자리는 지금까지 「로그인하면 …」
            한 문장뿐이었고, 이 화면 안에 로그인으로 가는 길이 0개였다. 크래시 화면의
            [고객 게시판 열기]로 막 들어온 고객에게는 막다른 길이다. 어디로 가는지는
            `supportListView` 가 정하고(테스트가 못박는다), 여기는 그대로 따라간다.
            ★`push` 다(`replace` 가 아니다)★ 뒤로 나오면 이 게시판으로 돌아온다 —
            로그인을 안 하기로 한 고객을 첫 화면으로 내쫓지 않는다.
            ★`params` 는 «돌아올 곳»이다★ 로그인에 성공하면 로그인 화면이 그 값을 제
            목록과 대조해 이 게시판으로 돌려보낸다(`lib/loginRedirect`). */}
        {view.action && (
          <TouchableOpacity
            style={styles.viewActionBtn}
            onPress={() =>
              router.push(
                (view.action!.params
                  ? { pathname: view.action!.route, params: view.action!.params }
                  : view.action!.route) as never,
              )
            }
          >
            <Text style={styles.viewActionBtnText}>{view.action.label}</Text>
          </TouchableOpacity>
        )}

        {view.kind === 'list' && (posts ?? []).map((p) => {
          const replies = supportReplyCountText(p.reply_count);
          // ★「답변 n」과 「지금 누구 차례인가」는 다른 질문이다★ 운영자가 답한 뒤
          //   내가 다시 물은 글은 답변 수가 1 이상이면서도 답을 기다리는 중이다.
          const answered = supportAnswerBadge({
            staffReplyCount: p.staff_reply_count,
            awaitingReply: p.awaiting_reply,
          });
          return (
            <TouchableOpacity key={p.id} style={styles.card} onPress={() => openDetail(p.id)} disabled={detailLoading}>
              <View style={styles.badgeRow}>
                <Text style={styles.badge}>{supportLabel(p.kind_label, p.kind)}</Text>
                <Text style={styles.badgeMuted}>{supportLabel(p.status_label, p.status)}</Text>
                {/* ★「답변 n」이라고 쓰지 않는다(§178)★ 서버 reply_count 는 운영자 답변과
                    내가 덧붙인 설명의 합이다 — 답이 온 줄 알고 열었다가 제 글만 보게 된다. */}
                {replies && <Text style={styles.badgeMuted}>{replies}</Text>}
                {/* ★답이 «왔다»고 말할 수 있는 유일한 자리★ 서버가 운영자 답변만 따로
                    세어 준 값이다. 안 주는 서버(옛 빌드)면 아무 말도 하지 않는다(§178).
                    내가 다시 물어 답을 기다리는 줄은 초록이 아니라 노랑이다. */}
                {answered && (
                  <Text style={answered.tone === 'reasked' ? styles.badgeReasked : styles.badgeAnswered}>
                    {answered.tone === 'reasked' ? '⏳' : '↩'} {answered.text}
                  </Text>
                )}
              </View>
              <Text style={styles.cardTitle} numberOfLines={2}>{p.title}</Text>
              {/* ★PC 는 마우스를 올리면 뜨지만 폰에는 그럴 자리가 없다★ 배지만으로는
                  왜 노랑인지 알 수 없어, 그 설명을 카드 안에 한 줄로 적는다. */}
              {answered?.tone === 'reasked' && !!answered.title && (
                <Text style={[styles.reaskedNote, { lineHeight: reaskedLh }]}>{answered.title}</Text>
              )}
              <Text style={styles.metaLine}>{when(p.created_at)}{p.app_version ? ` · v${p.app_version}` : ''}</Text>
            </TouchableOpacity>
          );
        })}

        {/* 목록 맨 아래 — 「몇 건 중 몇 건 보는 중」 + [＋ 더 보기].
            ★모르면 권하지 않는다(§178)★ 서버가 `total` 을 안 주면 `supportMoreView` 가
            둘 다 null 을 내어 이 자리에 아무것도 서지 않는다 — 눌러도 안 느는 단추를
            그리면 고객은 앱이 고장 난 줄 안다.
            ★자동으로 더 읽지 않는다★ 고객이 누를 때만 다음 한 장을 이어 붙인다. */}
        {view.kind === 'list' && more.note && (
          <>
            <Text style={[styles.moreNote, { lineHeight: moreNoteLh }]}>{more.note}</Text>
            <TouchableOpacity
              style={[styles.moreBtn, !more.canLoadMore && { opacity: 0.6 }]}
              onPress={loadMore}
              disabled={!more.canLoadMore}
            >
              {loadingMore
                ? <ActivityIndicator color={Colors.primary} />
                : <Text style={styles.moreBtnText}>＋ 더 보기</Text>}
            </TouchableOpacity>
          </>
        )}
        {detailLoading && <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  back: { color: Colors.primary, fontSize: FontSize.sm, marginBottom: 12 },
  viewActionBtn: {
    alignSelf: 'center', marginTop: 12, paddingVertical: 12, paddingHorizontal: 22,
    borderRadius: Radius.md, backgroundColor: Colors.primary,
  },
  viewActionBtnText: { color: '#fff', fontSize: FontSize.md, fontWeight: FontWeight.bold },
  writeBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center', marginBottom: 14 },
  writeBtnText: { color: '#fff', fontSize: FontSize.md, fontWeight: FontWeight.bold },
  card: { backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  cardTitle: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: FontWeight.medium, marginTop: 6 },
  detailTitle: { fontSize: FontSize.lg, color: Colors.textPrimary, fontWeight: FontWeight.bold, marginTop: 6 },
  badgeRow: { flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
  badge: { fontSize: FontSize.xs, color: '#fff', backgroundColor: Colors.primary, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, overflow: 'hidden' },
  badgeMuted: { fontSize: FontSize.xs, color: Colors.textSecondary, backgroundColor: Colors.inputBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, overflow: 'hidden' },
  // 답이 «온» 글만 눈에 띄게 — 답을 기다리는 글이 기본이라 그쪽을 물들이지 않는다.
  badgeAnswered: { fontSize: FontSize.xs, color: '#34d399', backgroundColor: 'rgba(16,185,129,0.15)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, overflow: 'hidden' },
  // 답을 받고 «다시 물어» 지금 기다리는 중인 줄 — 답이 온 줄(초록)과 갈라 보여야 한다.
  badgeReasked: { fontSize: FontSize.xs, color: '#fbbf24', backgroundColor: 'rgba(251,191,36,0.15)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, overflow: 'hidden' },
  // ★줄 높이를 여기 다시 적지 않는다★ 배율만큼 키운 값 한 벌이 정한다 —
  // `scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked, fontScale)`.
  reaskedNote: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 4 },
  metaLine: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 6 },
  // ★줄 높이는 여기 안 적는다★ 배율을 먹인 값을 화면이 준다 —
  // `scaledLineHeight(SUPPORT_BODY_LINE_HEIGHT, fontScale)`.
  body: { fontSize: FontSize.sm, color: Colors.textPrimary, marginTop: 10 },
  sectionLabel: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.bold, marginTop: 22, marginBottom: 8 },
  replyCard: { backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: Colors.border },
  replyStaff: { borderColor: Colors.primary },
  replyWho: { fontSize: FontSize.xs, color: Colors.textMuted },
  replyWhoStaff: { color: Colors.primary, fontWeight: FontWeight.bold },
  // ★줄 높이를 여기 다시 적지 않는다★ 배율만큼 키운 값 한 벌이 정한다 —
  // `scaledLineHeight(SUPPORT_EMPTY_LINE_HEIGHT, fontScale)`.
  empty: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 10, textAlign: 'center' },
  // ★줄 높이를 여기 다시 적지 않는다★ 배율만큼 키운 값 한 벌이 정한다 —
  // `scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale, fontScale)`.
  stale: { fontSize: FontSize.xs, color: Colors.warning, marginBottom: 10 },
  // 「62건 중 50건 보는 중」 — 사유가 아니라 셈이라 경고색을 쓰지 않는다.
  // ★줄 높이를 여기 다시 적지 않는다★ 배율만큼 키운 값 한 벌이 정한다 —
  // `scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.moreNote, fontScale)`.
  moreNote: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 4, marginBottom: 8, textAlign: 'center' },
  moreBtn: {
    backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1,
    borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center', marginBottom: 10,
  },
  moreBtnText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.medium },
  // ★줄 높이는 여기 안 적는다★ 배율을 먹인 값을 화면이 준다 —
  // `scaledLineHeight(SUPPORT_COMPOSE_LINE_HEIGHTS.hint, fontScale)`.
  hint: { fontSize: FontSize.xs, color: Colors.textMuted, marginBottom: 6 },
  recentBox: {
    // 지우기·되묻기·지운 뒤 한 줄이 아래로 쌓이므로 세로다(예전엔 한 행뿐이라 가로였다).
    gap: 8,
    backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1,
    borderRadius: Radius.md, padding: 12, marginBottom: 10,
  },
  recentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  // 폰은 가로가 좁다 — 손잡이 둘을 옆으로 세우면 글자가 잘린다.
  recentBtns: { gap: 6 },
  recentConfirm: { gap: 8, borderTopColor: Colors.border, borderTopWidth: 1, paddingTop: 8 },
  // 줄 높이는 `SUPPORT_COMPOSE_LINE_HEIGHTS.recentConfirmText` 한 벌이 정한다.
  recentConfirmText: { fontSize: FontSize.xs, color: Colors.textSecondary },
  recentClearBtn: {
    borderColor: Colors.border, borderWidth: 1, borderRadius: Radius.sm,
    paddingHorizontal: 10, paddingVertical: 7, alignItems: 'center',
  },
  recentClearBtnText: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  recentDangerBtn: {
    borderColor: Colors.errorBorder, borderWidth: 1, borderRadius: Radius.sm,
    paddingHorizontal: 10, paddingVertical: 7, alignItems: 'center',
  },
  recentDangerBtnText: { fontSize: FontSize.xs, color: Colors.error, fontWeight: FontWeight.bold },
  recentSummary: { fontSize: FontSize.xs, color: Colors.warning, fontWeight: FontWeight.bold },
  // 줄 높이는 `SUPPORT_COMPOSE_LINE_HEIGHTS.recentWhere` 한 벌이 정한다.
  recentWhere: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 3 },
  recentBtn: {
    borderColor: Colors.primary, borderWidth: 1, borderRadius: Radius.sm,
    paddingHorizontal: 10, paddingVertical: 7, alignItems: 'center',
  },
  recentBtnText: { fontSize: FontSize.xs, color: Colors.primary, fontWeight: FontWeight.bold },
  center: { alignItems: 'center', paddingVertical: 24 },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.pill, backgroundColor: Colors.surface },
  chipActive: { backgroundColor: Colors.primary },
  chipText: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.medium },
  chipTextActive: { color: '#fff', fontWeight: FontWeight.bold },
  input: { backgroundColor: Colors.inputBg, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 13, fontSize: FontSize.md, color: Colors.textPrimary, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  textarea: { minHeight: 150 },
  submit: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 16, alignItems: 'center', marginTop: 8 },
  submitText: { color: '#fff', fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
