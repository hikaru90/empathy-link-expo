import baseColors from '@/baseColors.config';
import LoadingIndicator from '@/components/LoadingIndicator';
import { useAuth } from '@/hooks/use-auth';
import { useVoiceInput } from '@/hooks/use-voice-input';
import { getCouple, type CoupleMember } from '@/lib/api/couple';
import {
  addAgreement,
  cancelFight,
  completeFight,
  confirmAgreement,
  confirmMirror,
  finishMediation,
  getFight,
  pauseMediation,
  parkTopic,
  resolveRole,
  sendCoachMessage,
  sendTurn,
  setReady,
  startMediation,
  submitDraft,
  submitMirror,
  type FightRole,
  type FightSession,
  type FightTurn,
} from '@/lib/api/fight';
import * as m from '@/src/paraglide/messages';
import { Check, Mic, PauseCircle, Send, SkipForward } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const MONO_FONT = Platform.select({ ios: 'Menlo', default: 'monospace' });
const POLL_INTERVAL_MS = 5000;

interface CoachState {
  messages: { role: 'user' | 'assistant'; content: string }[];
  draft: string | null;
  draftShared: boolean;
  skipped: boolean;
}

function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const min = Math.floor(s / 60);
  const rest = s % 60;
  return `${min}:${rest.toString().padStart(2, '0')}`;
}

export default function FightScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const myId = user?.id ?? '';

  const [session, setSession] = useState<FightSession | null>(null);
  const [members, setMembers] = useState<CoupleMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [crisis, setCrisis] = useState(false);

  // cool-down local ticking
  const [remaining, setRemaining] = useState<number | null>(null);

  // coaching
  const [coachDraft, setCoachDraft] = useState('');
  const [shareWithMediator, setShareWithMediator] = useState(false);
  const [coachInput, setCoachInput] = useState('');
  const [sendingCoach, setSendingCoach] = useState(false);
  const [submittingDraft, setSubmittingDraft] = useState(false);

  // mediation
  const [floorInput, setFloorInput] = useState('');
  const [sendingTurn, setSendingTurn] = useState(false);
  const [mirrorText, setMirrorText] = useState('');
  const [sendingMirror, setSendingMirror] = useState(false);
  const [fixMode, setFixMode] = useState(false);
  const [fixText, setFixText] = useState('');
  const [pausing, setPausing] = useState(false);

  // repair
  const [agreementInput, setAgreementInput] = useState('');
  const [addingAgreement, setAddingAgreement] = useState(false);
  const [completing, setCompleting] = useState(false);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voice = useVoiceInput();

  const partnerName = useMemo(
    () => members.find((mem) => mem.userId !== myId)?.name ?? m.fight_partnerFallback(),
    [members, myId]
  );

  const role: FightRole | null = useMemo(() => {
    if (!session || !myId || members.length === 0) return null;
    return resolveRole(session, myId, members);
  }, [session, myId, members]);

  const load = useCallback(async () => {
    try {
      const res = await getFight(id);
      setSession(res.session);
      setError(null);
    } catch (err: any) {
      console.error('[Fight] load failed:', err);
      setError(m.fight_errorGeneric());
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const couple = await getCouple();
        if (couple) setMembers(couple.members);
      } catch (err) {
        console.error('[Fight] loading couple failed:', err);
      }
      await load();
    })();
  }, [user, load]);

  // Poll every 5s while phase is not terminal
  const phase = session?.phase;
  useEffect(() => {
    if (!id || !phase || phase === 'completed' || phase === 'cancelled') return;
    pollRef.current = setInterval(load, POLL_INTERVAL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [id, phase, load]);

  // Seed local countdown when server value changes
  useEffect(() => {
    if (phase === 'cool_down' && typeof session?.coolDownRemainingSeconds === 'number') {
      setRemaining(session.coolDownRemainingSeconds);
    }
  }, [phase, session?.coolDownRemainingSeconds]);

  useEffect(() => {
    if (phase !== 'cool_down' || remaining === null) return;
    if (remaining <= 0) return;
    const t = setInterval(() => setRemaining((r) => (r === null ? r : Math.max(0, r - 1))), 1000);
    return () => clearInterval(t);
  }, [phase, remaining === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const guard = async (fn: () => Promise<any>) => {
    try {
      const res = await fn();
      if (res?.session) setSession(res.session);
      return res;
    } catch (err: any) {
      console.error('[Fight] action failed:', err);
      setError(m.fight_errorGeneric());
      return null;
    }
  };

  const handleCancel = () => {
    Alert.alert(m.fight_cancel(), m.fight_cancelConfirm(), [
      { text: m.fight_stay(), style: 'cancel' },
      {
        text: m.fight_cancel(),
        style: 'destructive',
        onPress: async () => {
          await guard(() => cancelFight(id));
          router.replace('/(protected)/(tabs)/wir' as any);
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={[styles.root, styles.center]}>
        <LoadingIndicator />
      </View>
    );
  }

  if (!session) {
    return (
      <View style={[styles.root, styles.center, { gap: 12 }]}>
        <Text style={styles.errorText}>{error ?? m.fight_errorGeneric()}</Text>
        <TouchableOpacity style={styles.secondaryButton} onPress={() => router.back()}>
          <Text style={styles.secondaryButtonText}>{m.fight_back()}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const myCoaching: CoachState | undefined = session.coaching?.[myId] as CoachState | undefined;
  const partnerDraft = session.coaching?.partnerDraft;
  const coaching = session.coaching as (Record<string, CoachState> & { partnerDraft?: typeof partnerDraft }) | undefined;
  const partnerId = Object.keys(coaching ?? {}).find((k) => k !== myId && k !== 'partnerDraft');
  const myDraftDone = !!myCoaching && (myCoaching.draft != null || myCoaching.skipped);
  const partnerDraftDone = !!partnerDraft?.finalized;
  const bothDraftsDone = myDraftDone && partnerDraftDone;

  const mediation = session.mediation;
  const iHaveFloor = !!role && mediation?.floor === role;
  const lastMirror = [...(mediation?.turns ?? [])].reverse().find((t) => t.kind === 'mirror');

  const handleSendTurn = async () => {
    const text = floorInput.trim();
    if (!text || sendingTurn) return;
    setFloorInput('');
    setSendingTurn(true);
    try {
      const res = await sendTurn(id, text);
      if (res.session) setSession(res.session);
      if (res.crisis) setCrisis(true);
    } catch (err) {
      console.error('[Fight] turn failed:', err);
      setError(m.fight_errorGeneric());
    } finally {
      setSendingTurn(false);
    }
  };

  const handleVoice = async () => {
    if (voice.isRecording) {
      const transcript = await voice.stopAndTranscribe();
      if (transcript) setFloorInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    } else {
      await voice.startRecording();
    }
  };

  const handleComplete = async () => {
    setCompleting(true);
    try {
      await completeFight(id);
      router.replace('/(protected)/(tabs)/wir' as any);
    } catch (err: any) {
      if (err?.status === 409 || err?.statusCode === 409) {
        Alert.alert(m.fight_completeBlocked());
      } else {
        console.error('[Fight] complete failed:', err);
        setError(m.fight_errorGeneric());
      }
    } finally {
      setCompleting(false);
    }
  };

  const renderTurn = (turn: FightTurn, index: number) => {
    if (turn.kind === 'system' || turn.kind === 'topic') {
      return (
        <Text key={index} style={styles.systemText}>
          {turn.text}
        </Text>
      );
    }
    if (turn.kind === 'translation') {
      return (
        <View key={index} style={styles.mediatorCard}>
          <Text style={styles.mediatorLabel}>{m.fight_mediatorLabel()}</Text>
          <Text style={styles.mediatorText}>{turn.text}</Text>
          {turn.meta && (
            <View style={styles.chipWrap}>
              {turn.meta.observation ? <View style={styles.chip}><Text style={styles.chipText}>{turn.meta.observation}</Text></View> : null}
              {turn.meta.feeling ? <View style={[styles.chip, styles.chipFeeling]}><Text style={styles.chipText}>{turn.meta.feeling}</Text></View> : null}
              {turn.meta.need ? <View style={[styles.chip, styles.chipNeed]}><Text style={styles.chipText}>{turn.meta.need}</Text></View> : null}
              {turn.meta.request ? <View style={[styles.chip, styles.chipRequest]}><Text style={styles.chipText}>{turn.meta.request}</Text></View> : null}
              {turn.meta.escalation ? <View style={[styles.chip, styles.chipEscalation]}><Text style={styles.chipText}>{turn.meta.escalation}</Text></View> : null}
            </View>
          )}
        </View>
      );
    }
    if (turn.kind === 'mirror') {
      return (
        <View key={index} style={styles.mirrorCard}>
          <Text style={styles.mirrorLabel}>{m.fight_mirrorLabel()}</Text>
          <Text style={styles.turnText}>{turn.text}</Text>
        </View>
      );
    }
    const mine = turn.by === role;
    return (
      <View key={index} style={[styles.statementCard, mine ? styles.statementMine : styles.statementTheirs]}>
        <Text style={[styles.turnText, mine && styles.turnTextMine]}>{turn.text}</Text>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <Text style={styles.title}>{m.fight_title()}</Text>
        {session.phase !== 'completed' && session.phase !== 'cancelled' ? (
          <TouchableOpacity onPress={handleCancel}>
            <Text style={styles.cancelText}>{m.fight_cancel()}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {crisis ? (
        <View style={styles.crisisBanner}>
          <Text style={styles.crisisBannerText}>{m.fight_crisis()}</Text>
        </View>
      ) : null}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {/* ---------------- cool_down ---------------- */}
      {session.phase === 'cool_down' ? (
        <ScrollView contentContainerStyle={styles.centerScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.countdown}>{fmtTime(remaining ?? session.coolDownRemainingSeconds ?? 0)}</Text>
            <Text style={styles.groundingTitle}>{m.fight_coolDownGroundingTitle()}</Text>
            <Text style={styles.groundingBody}>{m.fight_coolDownGroundingBody()}</Text>
            <Text style={styles.breathingHint}>{m.fight_coolDownBreathing()}</Text>

            <View style={styles.readyRow}>
              {members.map((mem) => {
                const isReady = !!session.readiness?.[mem.userId];
                return (
                  <View key={mem.userId} style={styles.readyItem}>
                    <Check size={14} color={isReady ? baseColors.forest : '#BBBBBB'} />
                    <Text style={styles.readyName}>
                      {mem.userId === myId ? m.fight_you() : mem.name}
                    </Text>
                  </View>
                );
              })}
            </View>

            {remaining !== null && remaining > 0 ? (
              <Text style={styles.waitingText}>{m.fight_readyWaiting()}</Text>
            ) : null}

            <TouchableOpacity
              style={[styles.primaryButton, (remaining === null ? (session.coolDownRemainingSeconds ?? 0) > 0 : remaining > 0) && styles.buttonDisabled]}
              disabled={remaining === null ? (session.coolDownRemainingSeconds ?? 0) > 0 : remaining > 0}
              onPress={() => guard(() => setReady(id))}
            >
              <Text style={styles.primaryButtonText}>{m.fight_ready()}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : null}

      {/* ---------------- einzelcoaching ---------------- */}
      {session.phase === 'einzelcoaching' ? (
        <View style={styles.flex}>
          <View style={styles.privateBanner}>
            <Text style={styles.privateBannerText}>
              {m.fight_coachingPrivate({ partner: partnerName })}
            </Text>
          </View>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {(myCoaching?.messages ?? []).map((msg, i) => (
              <View key={i} style={[styles.statementCard, msg.role === 'user' ? styles.statementMine : styles.coachCard]}>
                <Text style={[styles.turnText, msg.role === 'user' && styles.turnTextMine]}>{msg.content}</Text>
              </View>
            ))}

            <View style={styles.draftSection}>
              <Text style={styles.sectionLabel}>{m.fight_draftLabel()}</Text>
              {myDraftDone ? (
                <Text style={styles.waitingText}>
                  {bothDraftsDone ? m.fight_startMediationReady() : m.fight_waitingPartner({ partner: partnerName })}
                </Text>
              ) : (
                <>
                  <TextInput
                    style={styles.multilineInput}
                    value={coachDraft}
                    onChangeText={setCoachDraft}
                    placeholder={m.fight_draftPlaceholder()}
                    placeholderTextColor="#999999"
                    multiline
                    numberOfLines={4}
                    textAlignVertical="top"
                  />
                  <TouchableOpacity style={styles.checkRow} onPress={() => setShareWithMediator((v) => !v)}>
                    <View style={[styles.checkbox, shareWithMediator && styles.checkboxOn]}>
                      {shareWithMediator ? <Check size={12} color="#fff" /> : null}
                    </View>
                    <Text style={styles.checkLabel}>{m.fight_shareWithMediator()}</Text>
                  </TouchableOpacity>
                  <Text style={styles.hintText}>{m.fight_shareHint()}</Text>
                  <View style={styles.rowWrap}>
                    <TouchableOpacity
                      style={[styles.primaryButton, styles.flex1, (!coachDraft.trim() || submittingDraft) && styles.buttonDisabled]}
                      disabled={!coachDraft.trim() || submittingDraft}
                      onPress={async () => {
                        setSubmittingDraft(true);
                        await guard(() => submitDraft(id, { statement: coachDraft.trim(), shareWithMediator }));
                        setSubmittingDraft(false);
                      }}
                    >
                      {submittingDraft ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryButtonText}>{m.fight_draftDone()}</Text>}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondaryButton, styles.flex1, submittingDraft && styles.buttonDisabled]}
                      disabled={submittingDraft}
                      onPress={async () => {
                        setSubmittingDraft(true);
                        await guard(() => submitDraft(id, { skipped: true }));
                        setSubmittingDraft(false);
                      }}
                    >
                      <SkipForward size={14} color={baseColors.forest} />
                      <Text style={styles.secondaryButtonText}>{m.fight_skipDraft()}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {bothDraftsDone ? (
                <TouchableOpacity style={[styles.primaryButton, { marginTop: 12 }]} onPress={() => guard(() => startMediation(id))}>
                  <Text style={styles.primaryButtonText}>{m.fight_startMediation()}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </ScrollView>

          <View style={styles.inputBar}>
            <TextInput
              style={styles.input}
              value={coachInput}
              onChangeText={setCoachInput}
              placeholder={m.fight_coachInputPlaceholder()}
              placeholderTextColor="#999999"
              multiline
              onSubmitEditing={async () => {
                const text = coachInput.trim();
                if (!text || sendingCoach) return;
                setCoachInput('');
                setSendingCoach(true);
                await guard(async () => {
                  const res = await sendCoachMessage(id, text);
                  if (res?.messages && myCoaching) {
                    setSession((s) =>
                      s ? { ...s, coaching: { ...(s.coaching ?? {}), [myId]: { ...myCoaching, messages: res.messages } } } : s
                    );
                  }
                  return res;
                });
                setSendingCoach(false);
              }}
            />
            <TouchableOpacity
              style={[styles.sendButton, (!coachInput.trim() || sendingCoach) && styles.buttonDisabled]}
              disabled={!coachInput.trim() || sendingCoach}
              onPress={async () => {
                const text = coachInput.trim();
                if (!text || sendingCoach) return;
                setCoachInput('');
                setSendingCoach(true);
                await guard(async () => {
                  const res = await sendCoachMessage(id, text);
                  if (res?.messages && myCoaching) {
                    setSession((s) =>
                      s ? { ...s, coaching: { ...(s.coaching ?? {}), [myId]: { ...myCoaching, messages: res.messages } } } : s
                    );
                  }
                  return res;
                });
                setSendingCoach(false);
              }}
            >
              {sendingCoach ? <ActivityIndicator size="small" color="#fff" /> : <Send size={16} color="#fff" />}
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* ---------------- mediation ---------------- */}
      {session.phase === 'mediation' && mediation ? (
        <View style={styles.flex}>
          {session.topic ? (
            <View style={styles.topicBar}>
              <Text style={styles.topicText}>{session.topic}</Text>
            </View>
          ) : null}
          {mediation.parked.length > 0 ? (
            <ScrollView horizontal style={styles.parkedRow} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {mediation.parked.map((p, i) => (
                <View key={i} style={styles.parkedChip}>
                  <Text style={styles.parkedText}>{m.fight_parked()}: {p.topic}</Text>
                </View>
              ))}
            </ScrollView>
          ) : null}

          <View style={styles.floorBanner}>
            <Text style={styles.floorText}>
              {iHaveFloor ? m.fight_floorYou() : m.fight_floorPartner({ name: partnerName })}
            </Text>
            {!iHaveFloor ? <Text style={styles.listenRule}>{m.fight_listenRule()}</Text> : null}
          </View>

          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {mediation.turns.map(renderTurn)}
          </ScrollView>

          {/* mirror flow */}
          {mediation.mirrorPending && !iHaveFloor ? (
            <View style={styles.inputBar}>
              <TextInput
                style={styles.input}
                value={mirrorText}
                onChangeText={setMirrorText}
                placeholder={m.fight_mirrorPrompt()}
                placeholderTextColor="#999999"
                multiline
              />
              <TouchableOpacity
                style={[styles.sendButton, (!mirrorText.trim() || sendingMirror) && styles.buttonDisabled]}
                disabled={!mirrorText.trim() || sendingMirror}
                onPress={async () => {
                  setSendingMirror(true);
                  await guard(() => submitMirror(id, mirrorText.trim()));
                  setMirrorText('');
                  setSendingMirror(false);
                }}
              >
                {sendingMirror ? <ActivityIndicator size="small" color="#fff" /> : <Send size={16} color="#fff" />}
              </TouchableOpacity>
            </View>
          ) : null}

          {mediation.mirrorPending && iHaveFloor && lastMirror ? (
            <View style={styles.confirmBar}>
              {!fixMode ? (
                <>
                  <Text style={styles.mirrorShowText} numberOfLines={3}>{lastMirror.text}</Text>
                  <View style={styles.rowWrap}>
                    <TouchableOpacity
                      style={[styles.primaryButton, styles.flex1]}
                      onPress={() => guard(() => confirmMirror(id))}
                    >
                      <Text style={styles.primaryButtonText}>{m.fight_mirrorConfirm()}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.secondaryButton, styles.flex1]} onPress={() => { setFixMode(true); setFixText(lastMirror.text); }}>
                      <Text style={styles.secondaryButtonText}>{m.fight_mirrorFix()}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <TextInput
                    style={styles.multilineInput}
                    value={fixText}
                    onChangeText={setFixText}
                    multiline
                    textAlignVertical="top"
                  />
                  <TouchableOpacity
                    style={[styles.primaryButton, { marginTop: 8 }, (!fixText.trim() || sendingMirror) && styles.buttonDisabled]}
                    disabled={!fixText.trim() || sendingMirror}
                    onPress={async () => {
                      setSendingMirror(true);
                      await guard(() => confirmMirror(id, fixText.trim()));
                      setFixMode(false);
                      setSendingMirror(false);
                    }}
                  >
                    <Text style={styles.primaryButtonText}>{m.fight_mirrorConfirm()}</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          ) : null}

          {/* floor input */}
          {iHaveFloor && !mediation.mirrorPending ? (
            <View style={styles.inputBar}>
              <TextInput
                style={styles.input}
                value={floorInput}
                onChangeText={setFloorInput}
                placeholder={m.fight_turnInputPlaceholder()}
                placeholderTextColor="#999999"
                multiline
              />
              <TouchableOpacity
                style={[styles.micButton, voice.isRecording && styles.micRecording]}
                onPressIn={() => { if (!voice.isTranscribing) voice.startRecording(); }}
                onPressOut={async () => {
                  if (!voice.isRecording) return;
                  const transcript = await voice.stopAndTranscribe();
                  if (transcript) setFloorInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
                }}
                disabled={voice.isTranscribing}
              >
                {voice.isTranscribing ? (
                  <ActivityIndicator size="small" color={baseColors.forest} />
                ) : (
                  <Mic size={16} color={voice.isRecording ? '#fff' : baseColors.forest} />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sendButton, (!floorInput.trim() || sendingTurn) && styles.buttonDisabled]}
                disabled={!floorInput.trim() || sendingTurn}
                onPress={handleSendTurn}
              >
                {sendingTurn ? <ActivityIndicator size="small" color="#fff" /> : <Send size={16} color="#fff" />}
              </TouchableOpacity>
            </View>
          ) : null}

          {/* pause — always visible, brand moment */}
          <View style={styles.bottomRow}>
            <TouchableOpacity
              style={[styles.pauseButton, pausing && styles.buttonDisabled]}
              disabled={pausing}
              onPress={async () => {
                setPausing(true);
                await guard(() => pauseMediation(id));
                setPausing(false);
              }}
            >
              <PauseCircle size={18} color={baseColors.white} />
              <Text style={styles.pauseButtonText}>{m.fight_pause()}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.linkButton} onPress={() => guard(() => finishMediation(id))}>
              <Text style={styles.linkButtonText}>{m.fight_finishMediation()}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* ---------------- repair ---------------- */}
      {session.phase === 'repair' ? (
        <View style={styles.flex}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionLabel}>{m.fight_agreementsTitle()}</Text>
            {(session.agreements ?? []).map((agr) => {
              const confirmedByMe = agr.confirmedBy.includes(myId);
              const both = members.every((mem) => agr.confirmedBy.includes(mem.userId));
              return (
                <View key={agr.id} style={styles.card}>
                  <Text style={styles.agreementText}>{agr.text}</Text>
                  <View style={styles.rowWrap}>
                    {members.map((mem) => {
                      const ok = agr.confirmedBy.includes(mem.userId);
                      return (
                        <View key={mem.userId} style={styles.readyItem}>
                          <Check size={12} color={ok ? baseColors.forest : '#BBBBBB'} />
                          <Text style={styles.readyName}>{mem.userId === myId ? m.fight_you() : mem.name}</Text>
                        </View>
                      );
                    })}
                    {both ? <Text style={styles.bothText}>{m.fight_confirmedBoth()}</Text> : null}
                  </View>
                  {!confirmedByMe ? (
                    <TouchableOpacity style={[styles.secondaryButton, { marginTop: 8 }]} onPress={() => guard(() => confirmAgreement(id, agr.id))}>
                      <Text style={styles.secondaryButtonText}>{m.fight_agreementConfirm()}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })}
            <View style={styles.rowWrap}>
              <TextInput
                style={[styles.input, styles.flex1]}
                value={agreementInput}
                onChangeText={setAgreementInput}
                placeholder={m.fight_agreementAdd()}
                placeholderTextColor="#999999"
                onSubmitEditing={async () => {
                  const text = agreementInput.trim();
                  if (!text || addingAgreement) return;
                  setAgreementInput('');
                  setAddingAgreement(true);
                  await guard(() => addAgreement(id, text));
                  setAddingAgreement(false);
                }}
              />
              <TouchableOpacity
                style={[styles.sendButton, (!agreementInput.trim() || addingAgreement) && styles.buttonDisabled]}
                disabled={!agreementInput.trim() || addingAgreement}
                onPress={async () => {
                  const text = agreementInput.trim();
                  if (!text || addingAgreement) return;
                  setAgreementInput('');
                  setAddingAgreement(true);
                  await guard(() => addAgreement(id, text));
                  setAddingAgreement(false);
                }}
              >
                {addingAgreement ? <ActivityIndicator size="small" color="#fff" /> : <Send size={16} color="#fff" />}
              </TouchableOpacity>
            </View>
          </ScrollView>
          <View style={styles.bottomRow}>
            <TouchableOpacity style={[styles.primaryButton, styles.flex1, completing && styles.buttonDisabled]} disabled={completing} onPress={handleComplete}>
              {completing ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryButtonText}>{m.fight_complete()}</Text>}
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* ---------------- completed ---------------- */}
      {session.phase === 'completed' && session.analysis ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>{m.fight_analysisTitle()}</Text>
            <Text style={styles.bodyText}>{session.analysis.summary}</Text>
            <Text style={styles.bodyText}>{session.analysis.heard}</Text>
            <Text style={styles.sectionLabel}>{m.fight_needsA({ name: partnerName })}</Text>
            <View style={styles.chipWrap}>
              {session.analysis.needsA.map((n, i) => (
                <View key={i} style={styles.chip}><Text style={styles.chipText}>{n}</Text></View>
              ))}
            </View>
            <Text style={styles.sectionLabel}>{m.fight_needsB()}</Text>
            <View style={styles.chipWrap}>
              {session.analysis.needsB.map((n, i) => (
                <View key={i} style={styles.chip}><Text style={styles.chipText}>{n}</Text></View>
              ))}
            </View>
            {session.analysis.escalationNote ? (
              <Text style={[styles.hintText, { color: baseColors.brick }]}>{session.analysis.escalationNote}</Text>
            ) : null}
          </View>
          {(session.agreements ?? []).length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionLabel}>{m.fight_agreementsTitle()}</Text>
              {session.agreements!.map((agr) => (
                <Text key={agr.id} style={styles.bodyText}>• {agr.text}</Text>
              ))}
            </View>
          ) : null}
          <TouchableOpacity style={styles.primaryButton} onPress={() => router.replace('/(protected)/(tabs)/wir' as any)}>
            <Text style={styles.primaryButtonText}>{m.fight_done()}</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : null}

      {session.phase === 'completed' && !session.analysis ? (
        <View style={[styles.center, styles.flex, { gap: 16 }]}>
          <Text style={styles.bodyText}>{m.fight_done()}</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={() => router.replace('/(protected)/(tabs)/wir' as any)}>
            <Text style={styles.primaryButtonText}>{m.fight_done()}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: baseColors.background,
    paddingTop: Platform.OS === 'web' ? 70 : 100,
  },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  centerScroll: { padding: 20, flexGrow: 1, justifyContent: 'center' },
  scroll: { padding: 16, paddingBottom: 32, gap: 10 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  title: { fontSize: 18, fontWeight: '700', color: baseColors.brick },
  cancelText: { fontSize: 13, color: '#666666' },
  card: {
    backgroundColor: baseColors.white,
    borderRadius: 16,
    padding: 20,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  countdown: {
    fontSize: 56,
    fontWeight: '700',
    color: baseColors.forest,
    textAlign: 'center',
    fontFamily: MONO_FONT,
  },
  groundingTitle: { fontSize: 17, fontWeight: '600', color: '#000', textAlign: 'center' },
  groundingBody: { fontSize: 14, color: '#666666', lineHeight: 20, textAlign: 'center' },
  breathingHint: { fontSize: 13, color: baseColors.forest, textAlign: 'center', fontStyle: 'italic' },
  readyRow: { flexDirection: 'row', justifyContent: 'center', gap: 20, marginTop: 4 },
  readyItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  readyName: { fontSize: 13, color: '#666666' },
  waitingText: { fontSize: 13, color: '#999999', textAlign: 'center' },
  bothText: { fontSize: 12, color: baseColors.forest, fontWeight: '600' },
  privateBanner: {
    backgroundColor: baseColors.lilac + '55',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  privateBannerText: { fontSize: 12, color: '#000', textAlign: 'center' },
  crisisBanner: { backgroundColor: baseColors.brick, padding: 12 },
  crisisBannerText: { color: '#fff', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  draftSection: { backgroundColor: baseColors.white, borderRadius: 16, padding: 16, gap: 8 },
  sectionLabel: { fontSize: 12, fontWeight: '600', color: '#999999', textTransform: 'uppercase', letterSpacing: 0.5 },
  multilineInput: {
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: '#000',
    minHeight: 90,
    backgroundColor: baseColors.offwhite,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#CCCCCC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: baseColors.forest, borderColor: baseColors.forest },
  checkLabel: { fontSize: 14, color: '#000', flexShrink: 1 },
  hintText: { fontSize: 12, color: '#999999', lineHeight: 16 },
  rowWrap: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  flex1: { flex: 1 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: baseColors.offwhite,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: '#000',
    maxHeight: 100,
    backgroundColor: '#fff',
  },
  sendButton: {
    backgroundColor: baseColors.forest,
    borderRadius: 22,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 22,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micRecording: { backgroundColor: baseColors.brick, borderColor: baseColors.brick },
  topicBar: { paddingHorizontal: 16, paddingVertical: 6 },
  topicText: { fontSize: 14, fontWeight: '600', color: baseColors.forest, textAlign: 'center' },
  parkedRow: { maxHeight: 36 },
  parkedChip: {
    backgroundColor: baseColors.offwhite,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#DDDDDD',
  },
  parkedText: { fontSize: 12, color: '#666666' },
  floorBanner: { paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center' },
  floorText: { fontSize: 15, fontWeight: '600', color: '#000' },
  listenRule: { fontSize: 12, color: '#999999' },
  statementCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    maxWidth: '85%',
    alignSelf: 'flex-start',
  },
  statementMine: { alignSelf: 'flex-end', backgroundColor: baseColors.lilac },
  statementTheirs: { alignSelf: 'flex-start', backgroundColor: baseColors.white },
  coachCard: { alignSelf: 'flex-start', backgroundColor: baseColors.offwhite },
  turnText: { fontSize: 15, color: '#000', lineHeight: 20 },
  turnTextMine: { color: '#000' },
  mediatorCard: {
    alignSelf: 'center',
    backgroundColor: baseColors.forest + '14',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: baseColors.forest + '33',
    maxWidth: '90%',
    gap: 6,
  },
  mediatorLabel: { fontSize: 11, fontWeight: '700', color: baseColors.forest, textTransform: 'uppercase' },
  mediatorText: { fontSize: 14, color: '#000', lineHeight: 19 },
  mirrorCard: {
    alignSelf: 'center',
    backgroundColor: baseColors.zest + '44',
    borderRadius: 14,
    padding: 12,
    maxWidth: '90%',
    gap: 4,
  },
  mirrorLabel: { fontSize: 11, fontWeight: '700', color: '#000', textTransform: 'uppercase' },
  mirrorShowText: { fontSize: 14, color: '#000', flexShrink: 1 },
  confirmBar: {
    padding: 12,
    gap: 8,
    backgroundColor: baseColors.white,
    borderTopWidth: 1,
    borderColor: '#EEEEEE',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    backgroundColor: baseColors.offwhite,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#DDDDDD',
  },
  chipFeeling: { backgroundColor: baseColors.rose + '55' },
  chipNeed: { backgroundColor: baseColors.lilac + '66' },
  chipRequest: { backgroundColor: baseColors.zest + '66' },
  chipEscalation: { backgroundColor: baseColors.brick + '22', borderColor: baseColors.brick + '55' },
  chipText: { fontSize: 12, color: '#000' },
  bottomRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
  },
  pauseButton: {
    backgroundColor: baseColors.purple,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pauseButtonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  linkButton: { paddingVertical: 12, paddingHorizontal: 12 },
  linkButtonText: { color: '#666666', fontSize: 13, textDecorationLine: 'underline' },
  primaryButton: {
    backgroundColor: baseColors.forest,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  secondaryButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: baseColors.forest,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryButtonText: { color: baseColors.forest, fontSize: 14, fontWeight: '600' },
  buttonDisabled: { opacity: 0.5 },
  agreementText: { fontSize: 15, color: '#000', lineHeight: 20 },
  analysisTitle: { fontSize: 17, fontWeight: '600', color: '#000' },
  bodyText: { fontSize: 14, color: '#333333', lineHeight: 20 },
  systemText: { fontSize: 12, color: '#999999', textAlign: 'center', alignSelf: 'center' },
  errorText: { fontSize: 13, color: baseColors.brick, textAlign: 'center', paddingHorizontal: 16 },
});
