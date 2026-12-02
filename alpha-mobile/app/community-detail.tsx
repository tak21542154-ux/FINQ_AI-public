// 커뮤니티 상세 — 글 + 댓글 + AI 애널리스트 (2026-07)
// 2026-07-12: WS 실시간 — 열린 글의 new_comment/like 수신 시 재조회. 폴백=기존 focus 재조회.
import React, { useCallback, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Alert, ActivityIndicator,
  KeyboardAvoidingView, Platform, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useFocusEffect, router } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api, { type CommunityPostDetail } from '../src/api/client';
import { useCommunityRealtime } from '../src/hooks/useCommunityRealtime';
import {
  communityDetailLoadState,
  communityDetailRefreshBanner,
  settle,
} from '../src/lib/communityDetailLoadState';
import { communityLikeState } from '../src/lib/communityLikeState';
import { communityReportState } from '../src/lib/communityReportState';
import { communityBlockState, communityUnblockState } from '../src/lib/communityBlockState';
import { communityDeleteView } from '../src/lib/communityDeleteState';
import { forgetMyCommunityPostId, getMyCommunityPostIds } from '../src/lib/myCommunityPosts';
import { apiErrorText } from '../src/lib/apiErrorText';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { COMMUNITY_DETAIL_LINE_HEIGHTS } from '../src/lib/communityDetailLineHeights';

export default function CommunityDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const postId = Number(id);
  // ★RN 은 StyleSheet 의 `lineHeight` 를 글씨 배율로 안 곱한다★ 그래서 이 화면의 네 자리는
  // 줄 높이를 StyleSheet 에 안 적고 그리는 자리에서
  // `scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.…, fontScale)` 로 준다
  // (`src/lib/communityDetailLineHeights.ts` 머리주석).
  const { fontScale } = useWindowDimensions();
  const [post, setPost] = useState<CommunityPostDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ title: string; desc: string } | null>(null);
  const [blocked, setBlocked] = useState(false);
  // ★[다시 시도] 를 누른 동안 읽던 글을 뺏지 않는다 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈˡᵐ)★
  //   종전에는 `retry` 가 `setLoading(true)` 를 같이 해서 렌더 가드가 본문·댓글·
  //   쓰던 댓글 입력칸과 **사유 띠까지** 통째로 치우고 빈 스피너만 남겼다.
  //   `loading`(첫 조회)과 갈라 둔다 — 손에 든 글이 있으면 이쪽만 선다.
  const [refreshing, setRefreshing] = useState(false);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  // 좋아요는 예전에 `catch {}` 로 조용히 사라졌다 — 실패를 화면에 남긴다 (§178).
  // ★`retry` 를 함께 담는다★ 이 카드의 손잡이는 **반영됐는지 아는 회에만** [다시 시도] 다 —
  // 서버의 답을 못 받은 회에 그것을 누르면 좋아요가 두 번 올라간다(`communityLikeState`).
  const [likeError, setLikeError] = useState<
    { title: string; desc: string; retry: boolean } | null
  >(null);
  const [liking, setLiking] = useState(false);
  // 신고도 같은 병이었다 — `Alert` 는 닫으면 끝이라 흔적이 없고, 2xx 면 무조건 '접수' 라고 말했다 (§178).
  const [reportState, setReportState] = useState<
    { title: string; desc: string; failed: boolean } | null
  >(null);
  const [reporting, setReporting] = useState(false);
  // 차단도 같은 병이었다 — 성공하면 `Alert` 를 닫는 순간 목록으로 튕겨 확인할 자리가 없었고,
  // 실패하면 알림 하나 뜨고 끝이라 [다시 시도] 가 없었다 (§178).
  const [blockState, setBlockState] = useState<
    { title: string; desc: string; failed: boolean } | null
  >(null);
  const [blocking, setBlocking] = useState(false);
  // 잘못 눌렀을 때 되돌리는 자리 — `client.ts:600` 의 해제 어댑터를 화면에서 부르는 곳이
  // 0건이었다. ★단서는 이 화면뿐이다★ 차단하면 그 글은 상세가 404 로 은닉하므로
  // (`community.py:200`) 나갔다 오면 다시 못 연다 — 성공 카드 안에서 바로 낸다.
  const [unblockState, setUnblockState] = useState<
    { title: string; desc: string; failed: boolean } | null
  >(null);
  const [unblocking, setUnblocking] = useState(false);
  // 내 글 삭제 — 폰에는 아예 없었다(백엔드·PC 는 2026-07 부터 있다). 익명이라 '내 글' 판정은
  // 이 기기에 적어 둔 글 번호로만 한다(`src/lib/myCommunityPosts.ts`).
  const [isMine, setIsMine] = useState(false);
  const [deleteState, setDeleteState] = useState<
    { title: string; desc: string; failed: boolean; goBack: boolean } | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  // 손에 든 글을 판정에 넘긴다 — 재조회가 실패해도 읽던 글을 버리지 않으려고
  // `load` 를 `post` 에 묶지 않고 ref 로 읽는다(묶으면 `useFocusEffect` 가 매번 다시 돈다).
  const postRef = useRef<CommunityPostDetail | null>(null);
  postRef.current = post;

  const load = useCallback(async () => {
    // 실패를 값으로 받아 판정한다 — 던지고 `Alert` 만 띄우면 화면은 스피너로 되돌아간다 (§178).
    const r = await settle(api.getCommunityPost(postId).then((x) => x.data));
    const s = communityDetailLoadState<CommunityPostDetail>({ result: r, current: postRef.current });
    setPost(s.post);
    setBlocked(s.blocked);
    setLoadError(s.errorTitle ? { title: s.errorTitle, desc: s.errorDesc ?? '' } : null);
    setLoading(false);
  }, [postId]);

  // ★손에 든 글이 없을 때만 스피너다★ 있으면 본문을 그대로 두고 「갱신 중」 띠를
  //   세운다(PC `communityDetailLoadView` 의 `refreshing` 갈래와 같은 자리).
  const retry = useCallback(() => {
    if (postRef.current === null) setLoading(true);
    setRefreshing(true);
    void load().finally(() => setRefreshing(false));
  }, [load]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useFocusEffect(useCallback(() => {
    let alive = true;
    getMyCommunityPostIds().then((ids) => { if (alive) setIsMine(ids.includes(postId)); });
    return () => { alive = false; };
  }, [postId]));

  // WS 실시간: 이 글의 새 댓글/좋아요 수신 시 재조회 (new_post 는 목록 화면 관심사)
  useCommunityRealtime({
    onEvent: (e) => {
      if ((e.event === 'new_comment' || e.event === 'like') && e.post_id === postId) load();
    },
  });

  // ★빈 `catch` 가 아니다★ 실패하면 사유를 화면에 남긴다 — 예전에는 하트를 눌러도
  // 숫자도 안 오르고 아무 말도 없어서, 먹혔는지 모르는 고객이 계속 눌렀다.
  // 서버(`community.py:308`)는 토글이 아니라 **누를 때마다 +1** 이라 그 연타가 그대로
  // 중복 증가가 된다 — 그래서 요청이 나가 있는 동안은 다시 안 받는다.
  const onLike = useCallback(async () => {
    if (liking) return;
    setLiking(true);
    const r = await settle(api.likeCommunityPost(postId).then((x) => x.data));
    const s = communityLikeState({ result: r });
    setLiking(false);
    if (s.failed) {
      setLikeError({
        title: s.errorTitle ?? '좋아요를 반영하지 못했습니다',
        desc: s.errorDesc ?? '',
        retry: s.retry,
      });
      return;
    }
    setLikeError(null);
    // 서버가 확인해 준 숫자다(지어낸 값이 아니다) — 재조회를 기다리지 않고 바로 반영한다.
    const n = s.likeCount;
    if (n !== null) setPost((p) => (p ? { ...p, like_count: n } : p));
    load();
  }, [liking, postId, load]);
  // ★결과를 화면에 남긴다★ 예전에는 `Alert('접수')` 하나로 끝나서, 닫고 나면 신고했는지
  // 알 수 없었다. 게다가 `ok` 를 안 보고 **2xx 면 무조건 접수됐다고 말했다**(§178).
  // 백엔드(`community.py:319`)는 user_id 집합이라 다시 눌러도 수가 안 는데, 그 사실도
  // 말해 주지 않아 고객이 계속 눌렀다 — 서버가 준 `reports`·`hidden` 을 그대로 낸다.
  const sendReport = useCallback(async () => {
    if (reporting) return;
    setReporting(true);
    const r = await settle(api.reportCommunityPost(postId).then((x) => x.data));
    const s = communityReportState({ result: r });
    setReporting(false);
    setReportState({ title: s.title ?? '', desc: s.desc ?? '', failed: s.failed });
    // 숨김됐다고 서버가 못 박았으면 본문도 그에 맞게 다시 불러온다(지어내지 않는다).
    if (s.hidden) load();
  }, [reporting, postId, load]);

  const onReport = () => {
    Alert.alert('신고', '이 글을 신고할까요? (누적 시 자동 숨김)', [
      { text: '취소', style: 'cancel' },
      { text: '신고', style: 'destructive', onPress: () => { sendReport(); } },
    ]);
  };
  // 작성자 차단 (Apple 1.2 UGC) — 서버가 차단 작성자의 글·댓글을 목록/상세에서 걷어낸다.
  // ★결과를 화면에 남긴다★ 예전에는 성공하면 `Alert` 를 닫는 순간 `router.back()` 으로
  // 목록에 튕겨 **차단이 됐는지 확인할 자리가 없었고**, 실패하면 `Alert('차단 실패')` 뿐이라
  // 닫으면 사유도 [다시 시도] 도 사라졌다(백엔드 `community.py:352~354` 는 자기차단·AI 글을
  // 사유를 이름으로 붙여 400 으로 막는다). 요청이 나가 있는 동안은 다시 안 받는다.
  const sendBlock = useCallback(async () => {
    if (blocking) return;
    setBlocking(true);
    const r = await settle(api.blockCommunityAuthor(postId).then((x) => x.data));
    const s = communityBlockState({ result: r });
    setBlocking(false);
    setBlockState({ title: s.title ?? '', desc: s.desc ?? '', failed: s.failed });
  }, [blocking, postId]);

  // 되돌리기 — 멱등 DELETE(`community.py:367~383`)라 이미 해제된 작성자를 다시 해제해도
  // 문제되지 않는다. 해제 경로는 차단 필터를 타지 않고 글을 id 로 바로 찾으므로
  // 방금 차단한 이 글 번호로 풀린다.
  const sendUnblock = useCallback(async () => {
    if (unblocking) return;
    setUnblocking(true);
    const r = await settle(api.unblockCommunityAuthor(postId).then((x) => x.data));
    const s = communityUnblockState({ result: r });
    setUnblocking(false);
    setUnblockState({ title: s.title, desc: s.desc, failed: s.failed });
    // 해제됐다고 서버가 못 박은 뒤에만 차단 카드를 내린다 — 확인 못 했으면 그대로 둔다(§178).
    if (s.unblocked) {
      setBlockState(null);
      load();
    }
  }, [unblocking, postId, load]);

  const onBlockAuthor = () => {
    Alert.alert(
      '작성자 차단',
      `'${post?.nickname ?? '이 작성자'}'님을 차단할까요?\n차단하면 이 작성자의 글이 목록에 표시되지 않습니다.\n(차단 수는 설정 > 커뮤니티에서 확인)`,
      [
        { text: '취소', style: 'cancel' },
        { text: '차단', style: 'destructive', onPress: () => { sendBlock(); } },
      ],
    );
  };
  // ★2xx 를 받은 것과 서버가 삭제를 못 박은 것은 다른 사실이다★ (§178, PC 조각 ㉜⁵ `d68079436`)
  // `ok !== true` 인데 '내 글' 표식을 지우면 글은 남았는데 삭제 버튼이 다시는 안 뜬다.
  const sendDelete = useCallback(async () => {
    if (deleting) return;
    setDeleting(true);
    const r = await settle(api.deleteCommunityPost(postId).then((x) => x.data));
    const v = communityDeleteView(r.err, r.data);
    setDeleting(false);
    setDeleteState({ title: v.title, desc: v.desc, failed: v.failed, goBack: v.goBack });
    if (v.forgetMine) {
      await forgetMyCommunityPostId(postId);
      setIsMine(false);
    }
    // ★확인된 뒤에만 [목록으로] 를 낸다★ 차단(`blockState`)과 같은 어휘다 — 확인 못 한 채
    // 목록으로 튕기면 삭제됐는지 확인할 자리가 사라진다.
  }, [deleting, postId]);

  const onDelete = () => {
    Alert.alert('글 삭제', '이 글을 삭제할까요? 되돌릴 수 없습니다.', [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => { sendDelete(); } },
    ]);
  };

  const onSend = async () => {
    if (!comment.trim()) return;
    setSending(true);
    try {
      const r = await api.addCommunityComment(postId, comment.trim());
      setPost(r.data);
      // 방금 받아 온 최신 본문이다 — 남아 있던 '갱신 실패' 띠를 지운다.
      setLoadError(null);
      setBlocked(false);
      setComment('');
    } catch (e: any) {
      Alert.alert('댓글 등록 실패', apiErrorText(e, '댓글을 등록하지 못했습니다.'));
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>;
  }

  // 「갱신 중」 띠를 세울지는 화면이 정하지 않는다 — 사유 띠가 먼저라는 순서까지
  // 판정 한 벌이 들고 있다(`lib/communityDetailLoadState`).
  const refreshBanner = communityDetailRefreshBanner({
    pending: refreshing,
    hasPost: post !== null,
    failed: loadError !== null,
  });

  // ★스피너로 되돌아가지 않는다★ 못 불러온 것을 '불러오는 중' 이라고 말하지 않는다 (§178).
  // 사유와 [다시 시도] 를 내고, 목록으로 돌아갈 길도 남긴다.
  if (blocked || !post) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: '커뮤니티', headerBackTitle: '뒤로' }} />
        <View style={styles.errCard}>
          <View style={styles.errHead}>
            <Ionicons name="alert-circle-outline" size={16} color={Colors.loss} />
            <Text style={styles.errTitle}>{loadError?.title ?? '글을 불러오지 못했습니다'}</Text>
          </View>
          <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.errDesc, fontScale) }]}>{loadError?.desc ?? ''}</Text>
          <View style={styles.errBtnRow}>
            <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={retry}>
              <Text style={styles.errBtnText}>다시 시도</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.errBtnGhost} activeOpacity={0.8} onPress={() => router.back()}>
              <Text style={styles.errBtnGhostText}>목록으로</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: post.category, headerBackTitle: '뒤로' }} />
      <ScrollView style={styles.container} contentContainerStyle={{ padding: Spacing.md, paddingBottom: 24 }}>
        {/* 다시 받는 중이다 — 본문은 그대로 두고 그 사실만 띠 하나로 말한다 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈˡᵐ) */}
        {refreshBanner ? (
          <View style={styles.staleCard}>
            <View style={styles.errHead}>
              <ActivityIndicator color={Colors.primary} size="small" />
              <Text style={styles.errTitle}>{refreshBanner.badge}</Text>
            </View>
            <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.errDesc, fontScale) }]}>{refreshBanner.note}</Text>
          </View>
        ) : null}
        {/* 갱신만 실패했다 — 본문은 그대로 두고, 지금 보는 것이 마지막으로 받아 온 것임을 밝힌다 (§178) */}
        {loadError ? (
          <View style={styles.staleCard}>
            <View style={styles.errHead}>
              <Ionicons name="alert-circle-outline" size={16} color={Colors.loss} />
              <Text style={styles.errTitle}>{loadError.title}</Text>
            </View>
            <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.errDesc, fontScale) }]}>{loadError.desc}</Text>
            <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={retry}>
              <Text style={styles.errBtnText}>다시 시도</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <View style={styles.postTop}>
          <Text style={styles.nick}>{post.nickname}</Text>
          {post.symbol ? <Text style={styles.symbolTag}>{post.symbol}</Text> : null}
        </View>
        <Text style={styles.title}>{post.title}</Text>
        <Text style={[styles.body, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.body, fontScale) }]}>{post.content}</Text>

        <View style={styles.actions}>
          <TouchableOpacity style={styles.action} onPress={onLike} disabled={liking}>
            {liking
              ? <ActivityIndicator color={Colors.primary} size="small" />
              : <Ionicons name="heart-outline" size={18} color={Colors.primary} />}
            <Text style={styles.actionText}>{post.like_count}</Text>
          </TouchableOpacity>
          <View style={styles.action}>
            <Ionicons name="chatbubble-outline" size={18} color={Colors.textMuted} />
            <Text style={[styles.actionText, { color: Colors.textMuted }]}>{post.comment_count}</Text>
          </View>
          <View style={{ flex: 1 }} />
          <TouchableOpacity onPress={onReport} disabled={reporting}>
            <Text style={styles.report}>{reporting ? '신고 중…' : '신고'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onBlockAuthor} disabled={blocking}>
            <Text style={styles.report}>{blocking ? '차단 중…' : '이 작성자 차단'}</Text>
          </TouchableOpacity>
          {/* 이 기기에서 쓴 글에만 낸다 — 익명이라 서버 응답으로는 '내 글' 을 알 수 없다 */}
          {isMine ? (
            <TouchableOpacity onPress={onDelete} disabled={deleting}>
              <Text style={[styles.report, styles.deleteAction]}>{deleting ? '삭제 중…' : '삭제'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* 좋아요가 반영되지 않았다(또는 반영됐는지 모른다) — 손잡이가 갈린다 (§178).
            ★반영됐는지 모르는 회에 [다시 시도] 를 그리지 않는다★ 백엔드의 좋아요는
            토글이 아니라 누를 때마다 +1(`community.py:308`)이라, 이미 닿은 요청이었다면
            그 한 번이 그대로 중복 증가가 된다. 그 회에는 본문이 시키는 그대로
            **다시 불러오는** 손잡이를 준다 — 숫자를 먼저 확인할 수 있게. */}
        {likeError ? (
          <View style={styles.staleCard}>
            <View style={styles.errHead}>
              <Ionicons name="alert-circle-outline" size={16} color={Colors.loss} />
              <Text style={styles.errTitle}>{likeError.title}</Text>
            </View>
            <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.errDesc, fontScale) }]}>{likeError.desc}</Text>
            {likeError.retry ? (
              <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={onLike} disabled={liking}>
                <Text style={styles.errBtnText}>다시 시도</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.errBtn}
                activeOpacity={0.8}
                onPress={() => {
                  setLikeError(null);
                  load();
                }}
              >
                <Text style={styles.errBtnText}>글 다시 불러오기</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}

        {/* 신고 결과 — 접수됐으면 누적 수까지, 못 했으면 사유와 [다시 시도] 를 화면에 남긴다 (§178) */}
        {reportState ? (
          <View style={[styles.staleCard, !reportState.failed && styles.okCard]}>
            <View style={styles.errHead}>
              <Ionicons
                name={reportState.failed ? 'alert-circle-outline' : 'checkmark-circle-outline'}
                size={16}
                color={reportState.failed ? Colors.loss : Colors.primary}
              />
              <Text style={[styles.errTitle, !reportState.failed && styles.okTitle]}>{reportState.title}</Text>
            </View>
            <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.errDesc, fontScale) }]}>{reportState.desc}</Text>
            {reportState.failed ? (
              <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={sendReport} disabled={reporting}>
                <Text style={styles.errBtnText}>다시 시도</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* 차단 결과 — 됐으면 무엇이 달라지는지, 못 했으면 사유와 [다시 시도] 를 화면에 남긴다 (§178).
            확인된 뒤에만 [목록으로] 를 낸다 — 확인 못 한 채로 목록에 튕기지 않는다. */}
        {blockState ? (
          <View style={[styles.staleCard, !blockState.failed && styles.okCard]}>
            <View style={styles.errHead}>
              <Ionicons
                name={blockState.failed ? 'alert-circle-outline' : 'checkmark-circle-outline'}
                size={16}
                color={blockState.failed ? Colors.loss : Colors.primary}
              />
              <Text style={[styles.errTitle, !blockState.failed && styles.okTitle]}>{blockState.title}</Text>
            </View>
            <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.errDesc, fontScale) }]}>{blockState.desc}</Text>
            {blockState.failed ? (
              <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={sendBlock} disabled={blocking}>
                <Text style={styles.errBtnText}>다시 시도</Text>
              </TouchableOpacity>
            ) : (
              // ★되돌릴 자리를 여기서만 낼 수 있다★ 이 화면을 나가면 그 글은 404 로 은닉돼
              // 다시 열 수 없다 — 잘못 눌렀다면 지금 풀어야 한다.
              <View style={styles.errBtnRow}>
                <TouchableOpacity
                  style={styles.errBtnGhost}
                  activeOpacity={0.8}
                  onPress={sendUnblock}
                  disabled={unblocking}
                >
                  <Text style={styles.errBtnGhostText}>{unblocking ? '해제 중…' : '차단 해제'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={() => router.back()}>
                  <Text style={styles.errBtnText}>목록으로</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        ) : null}

        {/* 해제 결과 — 서버가 `blocked:false` 를 못 박았을 때만 해제라고 말한다 (§178).
            못 했으면 '아직 차단된 상태' 라고 밝히고 [다시 시도] 를 남긴다. */}
        {unblockState ? (
          <View style={[styles.staleCard, !unblockState.failed && styles.okCard]}>
            <View style={styles.errHead}>
              <Ionicons
                name={unblockState.failed ? 'alert-circle-outline' : 'checkmark-circle-outline'}
                size={16}
                color={unblockState.failed ? Colors.loss : Colors.primary}
              />
              <Text style={[styles.errTitle, !unblockState.failed && styles.okTitle]}>{unblockState.title}</Text>
            </View>
            <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.errDesc, fontScale) }]}>{unblockState.desc}</Text>
            {unblockState.failed ? (
              <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={sendUnblock} disabled={unblocking}>
                <Text style={styles.errBtnText}>다시 시도</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* 삭제 결과 — 서버가 못 박았으면 그렇게, 확인 못 했으면 확인 못 했다고 말한다 (§178).
            확인된 뒤에만 [목록으로] 를 낸다 — 남아 있을 수 있는 글을 지웠다고 말하지 않는다. */}
        {deleteState ? (
          <View style={[styles.staleCard, !deleteState.failed && styles.okCard]}>
            <View style={styles.errHead}>
              <Ionicons
                name={deleteState.failed ? 'alert-circle-outline' : 'checkmark-circle-outline'}
                size={16}
                color={deleteState.failed ? Colors.loss : Colors.primary}
              />
              <Text style={[styles.errTitle, !deleteState.failed && styles.okTitle]}>{deleteState.title}</Text>
            </View>
            <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.errDesc, fontScale) }]}>{deleteState.desc}</Text>
            {deleteState.failed ? (
              <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={sendDelete} disabled={deleting}>
                <Text style={styles.errBtnText}>다시 시도</Text>
              </TouchableOpacity>
            ) : deleteState.goBack ? (
              <TouchableOpacity style={styles.errBtn} activeOpacity={0.8} onPress={() => router.back()}>
                <Text style={styles.errBtnText}>목록으로</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        <View style={styles.divider} />
        <Text style={styles.commentHead}>댓글 {post.comments.length}</Text>

        {post.comments.map((c) => (
          <View key={c.id} style={[styles.commentItem, c.is_ai && styles.aiComment]}>
            <Text style={[styles.commentNick, c.is_ai && { color: Colors.info }]}>{c.nickname}</Text>
            <Text style={[styles.commentText, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.commentText, fontScale) }]}>{c.content}</Text>
          </View>
        ))}
        {post.comments.length === 0 ? (
          <Text style={[styles.noComment, { lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.noComment, fontScale) }]}>첫 댓글을 남겨보세요. 질문엔 🤖 AI가 답해요 (문장 끝에 ? 또는 @AI).</Text>
        ) : null}
      </ScrollView>

      <View style={styles.inputBar}>
        <TextInput style={styles.commentInput} placeholder="댓글 (질문은 끝에 ? 또는 @AI)" placeholderTextColor={Colors.textPlaceholder}
          value={comment} onChangeText={setComment} />
        <TouchableOpacity style={styles.sendBtn} onPress={onSend} disabled={sending}>
          {sending ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="arrow-up" size={20} color="#fff" />}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  // ★줄 높이는 여기 안 적는다★ 이 화면의 네 자리(`body`·`commentText`·`noComment`·
  // `errDesc`)는 `COMMUNITY_DETAIL_LINE_HEIGHTS` 한 벌이 들고, 그리는 자리에서 배율만큼
  // 키워 준다 — 두 곳에 적으면 값이 갈린다.
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  // 조회 실패 사유 (§178) — 목록 화면 `community.tsx` 의 `errCard` 와 같은 어휘·마크업.
  errCard: { alignSelf: 'stretch', margin: Spacing.md, padding: Spacing.md, backgroundColor: Colors.surface,
    borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.loss },
  staleCard: { padding: Spacing.md, marginBottom: Spacing.md, backgroundColor: Colors.surface,
    borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.loss },
  // 접수된 것은 실패가 아니다 — 같은 카드 한 벌에 색만 바꿔 쓴다(새 어휘를 만들지 않는다).
  okCard: { borderColor: Colors.primary },
  deleteAction: { color: Colors.loss },
  okTitle: { color: Colors.primary },
  errHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  errTitle: { color: Colors.loss, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, flex: 1 },
  errDesc: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: Spacing.xs },
  errBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  errBtn: { alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 14, paddingVertical: 7,
    borderRadius: Radius.pill, backgroundColor: Colors.primary },
  errBtnText: { color: '#fff', fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  errBtnGhost: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 7,
    borderRadius: Radius.pill, borderWidth: 1, borderColor: Colors.border },
  errBtnGhostText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  postTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  nick: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.semibold },
  symbolTag: { fontSize: FontSize.xxs, color: Colors.info, backgroundColor: Colors.info + '22',
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.sm, overflow: 'hidden' },
  title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary, marginBottom: 10 },
  body: { fontSize: FontSize.md, color: Colors.textPrimary },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 18 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionText: { fontSize: FontSize.sm, color: Colors.primary, fontWeight: FontWeight.semibold },
  report: { fontSize: FontSize.xs, color: Colors.textMuted },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 18 },
  commentHead: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary, marginBottom: 10 },
  commentItem: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.borderDark },
  aiComment: { backgroundColor: Colors.info + '14', borderRadius: Radius.md, paddingHorizontal: 12, marginBottom: 6, borderBottomWidth: 0 },
  commentNick: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.semibold, marginBottom: 3 },
  commentText: { fontSize: FontSize.md, color: Colors.textPrimary },
  noComment: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 8 },
  inputBar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, backgroundColor: Colors.card,
    borderTopWidth: 1, borderTopColor: Colors.border },
  commentInput: { flex: 1, backgroundColor: Colors.inputBg, borderRadius: Radius.pill, paddingHorizontal: 16, paddingVertical: 10,
    fontSize: FontSize.md, color: Colors.textPrimary },
  sendBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center' },
});
