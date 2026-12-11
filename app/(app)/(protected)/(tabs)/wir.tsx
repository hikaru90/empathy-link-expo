import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import {
  CalendarHeart,
  Check,
  Copy,
  Flower2,
  Flame,
  HeartHandshake,
  LogOut,
  Pencil,
  Share2,
  UserPlus,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import baseColors from '@/baseColors.config';
import LoadingIndicator from '@/components/LoadingIndicator';
import { useAuthGuard } from '@/hooks/use-auth';
import {
  acceptInvite,
  createCouple,
  createInvite,
  getCouple,
  leaveCouple,
  renameCouple,
  type CoupleState,
} from '@/lib/api/couple';
import { getActiveFight, startFight, type FightSession } from '@/lib/api/fight';
import * as m from '@/src/paraglide/messages';
import { useRouter } from 'expo-router';

const MONO_FONT = Platform.select({ ios: 'Menlo', default: 'monospace' });

interface ComingSoonFeature {
  key: 'fight' | 'checkin' | 'garden';
  icon: React.ComponentType<{ size: number; color: string }>;
}

const COMING_SOON: ComingSoonFeature[] = [
  { key: 'checkin', icon: CalendarHeart },
  { key: 'garden', icon: Flower2 },
];

export default function WirScreen() {
  const { isAuthenticated, isLoading, user } = useAuthGuard();
  const [coupleState, setCoupleState] = useState<CoupleState | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Onboarding: create + join
  const [isCreating, setIsCreating] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [isJoining, setIsJoining] = useState(false);

  // Dashboard: invite + rename
  const [copied, setCopied] = useState(false);
  const [isGeneratingInvite, setIsGeneratingInvite] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  // Fight mode
  const [activeFight, setActiveFight] = useState<FightSession | null>(null);
  const [fightTopic, setFightTopic] = useState('');
  const [showFightTopicInput, setShowFightTopicInput] = useState(false);
  const [isStartingFight, setIsStartingFight] = useState(false);
  const router = useRouter();

  const load = useCallback(async () => {
    try {
      setError(null);
      const state = await getCouple();
      setCoupleState(state);
      if (state) {
        const active = await getActiveFight();
        setActiveFight(active?.session ?? null);
      }
    } catch (err: any) {
      console.error('[Wir] Error loading couple:', err);
      setError(m.wir_errorGeneric());
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      load();
    }
  }, [user, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const handleCreate = async () => {
    try {
      setIsCreating(true);
      setError(null);
      const state = await createCouple();
      setCoupleState(state);
    } catch (err: any) {
      console.error('[Wir] Error creating couple:', err);
      setError(err?.status === 409 ? m.wir_errorAlreadyInCouple() : m.wir_errorGeneric());
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoin = async () => {
    const code = joinCode.trim();
    if (!code) return;
    try {
      setIsJoining(true);
      setError(null);
      await acceptInvite(code);
      setJoinCode('');
      await load();
    } catch (err: any) {
      console.error('[Wir] Error accepting invite:', err);
      setError(
        err?.status === 400
          ? m.wir_errorInvalidCode()
          : err?.status === 409
            ? m.wir_errorAlreadyInCouple()
            : m.wir_errorGeneric()
      );
    } finally {
      setIsJoining(false);
    }
  };

  const inviteCode = coupleState?.invite?.code ?? null;

  const handleCopy = async () => {
    if (!inviteCode) return;
    try {
      await Clipboard.setStringAsync(inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('[Wir] Error copying invite code:', err);
    }
  };

  const handleShare = async () => {
    if (!inviteCode) return;
    const deepLink = Linking.createURL(`invite/${inviteCode}`);
    try {
      await Share.share({
        message: `${m.wir_shareMessage()} ${inviteCode}\n${deepLink}`,
        url: Platform.OS === 'ios' ? deepLink : undefined,
      });
    } catch (err) {
      console.error('[Wir] Share cancelled or failed:', err);
    }
  };

  const handleGenerateInvite = async () => {
    try {
      setIsGeneratingInvite(true);
      setError(null);
      await createInvite();
      await load();
    } catch (err: any) {
      console.error('[Wir] Error creating invite:', err);
      setError(m.wir_errorGeneric());
    } finally {
      setIsGeneratingInvite(false);
    }
  };

  const startRename = () => {
    if (!coupleState) return;
    setRenameValue(coupleState.couple.name);
    setIsRenaming(true);
  };

  const handleSaveRename = async () => {
    const name = renameValue.trim();
    if (!name) return;
    try {
      setIsSavingRename(true);
      setError(null);
      await renameCouple(name);
      setIsRenaming(false);
      await load();
    } catch (err: any) {
      console.error('[Wir] Error renaming couple:', err);
      setError(m.wir_errorGeneric());
    } finally {
      setIsSavingRename(false);
    }
  };

  const confirmLeave = () => {
    Alert.alert(m.wir_leaveConfirmTitle(), m.wir_leaveConfirmMessage(), [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: m.wir_leave(),
        style: 'destructive',
        onPress: async () => {
          try {
            setIsLeaving(true);
            setError(null);
            await leaveCouple();
            setCoupleState(null);
            setIsRenaming(false);
          } catch (err: any) {
            console.error('[Wir] Error leaving couple:', err);
            setError(m.wir_errorGeneric());
          } finally {
            setIsLeaving(false);
          }
        },
      },
    ]);
  };

  if (isLoading || loadingData) {
    return (
      <View className="flex-1" style={{ backgroundColor: baseColors.background }}>
        <View className="flex-1 justify-center items-center -mt-6">
          <LoadingIndicator />
        </View>
      </View>
    );
  }

  if (!isAuthenticated) {
    return null; // Will redirect to auth
  }

  const couple = coupleState?.couple ?? null;
  const members = coupleState?.members ?? [];

  return (
    <View className="flex-1" style={{ backgroundColor: baseColors.background }}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={baseColors.primary} />
        }
      >
        <View style={styles.contentContainer}>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {!couple ? (
            // ---------- State A: No couple yet — warm onboarding ----------
            <View style={styles.onboardingCard}>
              <View style={styles.onboardingIconWrap}>
                <HeartHandshake size={32} color={baseColors.primary} />
              </View>
              <Text style={styles.onboardingTitle}>{m.wir_onboardingTitle()}</Text>
              <Text style={styles.onboardingBody}>{m.wir_onboardingBody()}</Text>

              <TouchableOpacity
                style={[styles.primaryButton, isCreating && styles.buttonDisabled]}
                onPress={handleCreate}
                disabled={isCreating}
              >
                {isCreating ? (
                  <LoadingIndicator inline />
                ) : (
                  <Text style={styles.primaryButtonText}>{m.wir_startRoom()}</Text>
                )}
              </TouchableOpacity>

              <View style={styles.divider} />

              <Text style={styles.joinLabel}>{m.wir_joinLabel()}</Text>
              <View style={styles.joinRow}>
                <TextInput
                  style={styles.joinInput}
                  value={joinCode}
                  onChangeText={(text) => setJoinCode(text.toUpperCase())}
                  placeholder={m.wir_joinPlaceholder()}
                  placeholderTextColor="#999999"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  autoComplete="off"
                  returnKeyType="go"
                  onSubmitEditing={handleJoin}
                />
                <TouchableOpacity
                  style={[styles.joinButton, (!joinCode.trim() || isJoining) && styles.buttonDisabled]}
                  onPress={handleJoin}
                  disabled={!joinCode.trim() || isJoining}
                >
                  {isJoining ? (
                    <LoadingIndicator inline />
                  ) : (
                    <UserPlus size={16} color={baseColors.white} />
                  )}
                  <Text style={styles.joinButtonText}>{m.wir_joinButton()}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            // ---------- State B: Couple dashboard ----------
            <>
              {/* Couple name + inline rename */}
              <View style={styles.headerCard}>
                {isRenaming ? (
                  <View style={styles.renameRow}>
                    <TextInput
                      style={styles.renameInput}
                      value={renameValue}
                      onChangeText={setRenameValue}
                      placeholder={m.wir_rename()}
                      placeholderTextColor="#999999"
                      autoFocus
                      onSubmitEditing={handleSaveRename}
                    />
                    <TouchableOpacity
                      style={[styles.renameSaveButton, (!renameValue.trim() || isSavingRename) && styles.buttonDisabled]}
                      onPress={handleSaveRename}
                      disabled={!renameValue.trim() || isSavingRename}
                    >
                      {isSavingRename ? (
                        <LoadingIndicator inline />
                      ) : (
                        <Check size={16} color={baseColors.white} />
                      )}
                      <Text style={styles.joinButtonText}>{m.wir_renameSave()}</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity style={styles.nameRow} onPress={startRename}>
                    <Text style={styles.coupleName}>{couple.name}</Text>
                    <Pencil size={16} color="#999999" />
                  </TouchableOpacity>
                )}

                {/* Members list */}
                <Text style={styles.membersLabel}>{m.wir_membersLabel()}</Text>
                {members.map((member) => (
                  <View key={member.userId} style={styles.memberRow}>
                    {member.image ? (
                      <Image source={{ uri: member.image }} style={styles.memberAvatar} contentFit="cover" />
                    ) : (
                      <View style={[styles.memberAvatar, styles.memberAvatarFallback]}>
                        <Text style={styles.memberInitial}>
                          {(member.name || '?').trim().charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={styles.memberMeta}>
                      <Text style={styles.memberName}>{member.name}</Text>
                      <Text style={styles.memberRole}>{member.role}</Text>
                    </View>
                    {member.userId === user?.id ? (
                      <View style={styles.youPill}>
                        <Text style={styles.youPillText}>{m.wir_you()}</Text>
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>

              {/* Invite code (BIG) + share — shown while the partner hasn't joined */}
              {members.length < 2 ? (
                inviteCode ? (
                  <View style={styles.inviteCard}>
                    <Text style={styles.inviteTitle}>{m.wir_inviteTitle()}</Text>
                    <Text style={[styles.inviteCode, { fontFamily: MONO_FONT }]}>{inviteCode}</Text>
                    <Text style={styles.inviteHint}>{m.wir_inviteHint()}</Text>
                    <View style={styles.inviteActions}>
                      <TouchableOpacity style={styles.inviteActionButton} onPress={handleCopy}>
                        {copied ? (
                          <Check size={16} color={baseColors.primary} />
                        ) : (
                          <Copy size={16} color={baseColors.primary} />
                        )}
                        <Text style={styles.inviteActionText}>
                          {copied ? m.wir_copied() : m.wir_copy()}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.inviteActionButton, styles.inviteShareButton]} onPress={handleShare}>
                        <Share2 size={16} color={baseColors.white} />
                        <Text style={styles.inviteShareText}>{m.wir_share()}</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.waitingHint}>{m.wir_waitingHint()}</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[styles.primaryButton, isGeneratingInvite && styles.buttonDisabled]}
                    onPress={handleGenerateInvite}
                    disabled={isGeneratingInvite}
                  >
                    {isGeneratingInvite ? (
                      <LoadingIndicator inline />
                    ) : (
                      <Text style={styles.primaryButtonText}>{m.wir_share()}</Text>
                    )}
                  </TouchableOpacity>
                )
              ) : null}

              {/* Fight mode: resume active crisis or start a new session */}
              {members.length >= 2 ? (
                activeFight ? (
                  <TouchableOpacity
                    style={[styles.fightCard, styles.fightCardActive]}
                    onPress={() => router.push(`/fight/${activeFight.id}` as any)}
                  >
                    <View style={styles.comingSoonIconWrap}>
                      <Flame size={22} color={baseColors.brick} />
                    </View>
                    <View style={styles.comingSoonMeta}>
                      <Text style={[styles.comingSoonTitle, { color: baseColors.brick }]}>
                        {m.fight_resume()}
                      </Text>
                      {activeFight.topic ? (
                        <Text style={styles.comingSoonDesc} numberOfLines={1}>
                          {activeFight.topic}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.fightResumeCta}>{m.fight_activeCrisis()}</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={[styles.fightCard, styles.fightCardIdle]}>
                    <View style={styles.comingSoonIconWrap}>
                      <Flame size={22} color={baseColors.brick} />
                    </View>
                    <View style={styles.comingSoonMeta}>
                      <Text style={styles.comingSoonTitle}>{m.wir_comingSoonFight()}</Text>
                      <Text style={styles.comingSoonDesc}>{m.wir_comingSoonFightDesc()}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.fightStartButton}
                      onPress={() => setShowFightTopicInput((v) => !v)}
                      disabled={isStartingFight}
                    >
                      <Text style={styles.fightStartButtonText}>{m.fight_start()}</Text>
                    </TouchableOpacity>
                  </View>
                )
              ) : null}

              {showFightTopicInput && !activeFight ? (
                <View style={styles.fightTopicCard}>
                  <TextInput
                    style={styles.fightTopicInput}
                    value={fightTopic}
                    onChangeText={setFightTopic}
                    placeholder={m.fight_topicOptional()}
                    placeholderTextColor="#999999"
                    onSubmitEditing={async () => {
                      try {
                        setIsStartingFight(true);
                        setError(null);
                        const res = await startFight(fightTopic.trim() || undefined);
                        setShowFightTopicInput(false);
                        setFightTopic('');
                        router.push(`/fight/${res.session.id}` as any);
                      } catch (err: any) {
                        console.error('[Wir] Error starting fight:', err);
                        setError(m.fight_errorGeneric());
                      } finally {
                        setIsStartingFight(false);
                      }
                    }}
                  />
                  <TouchableOpacity
                    style={[styles.fightStartButton, isStartingFight && styles.buttonDisabled]}
                    disabled={isStartingFight}
                    onPress={async () => {
                      try {
                        setIsStartingFight(true);
                        setError(null);
                        const res = await startFight(fightTopic.trim() || undefined);
                        setShowFightTopicInput(false);
                        setFightTopic('');
                        router.push(`/fight/${res.session.id}` as any);
                      } catch (err: any) {
                        console.error('[Wir] Error starting fight:', err);
                        setError(m.fight_errorGeneric());
                      } finally {
                        setIsStartingFight(false);
                      }
                    }}
                  >
                    {isStartingFight ? (
                      <LoadingIndicator inline />
                    ) : (
                      <Text style={styles.fightStartButtonText}>{m.fight_start()}</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Coming soon placeholders */}
              {COMING_SOON.map(({ key, icon: Icon }) => (
                <View key={key} style={styles.comingSoonCard}>
                  <View style={styles.comingSoonIconWrap}>
                    <Icon size={22} color="#999999" />
                  </View>
                  <View style={styles.comingSoonMeta}>
                    <Text style={styles.comingSoonTitle}>
                      {key === 'fight'
                        ? m.wir_comingSoonFight()
                        : key === 'checkin'
                          ? m.wir_comingSoonCheckin()
                          : m.wir_comingSoonGarden()}
                    </Text>
                    <Text style={styles.comingSoonDesc}>
                      {key === 'fight'
                        ? m.wir_comingSoonFightDesc()
                        : key === 'checkin'
                          ? m.wir_comingSoonCheckinDesc()
                          : m.wir_comingSoonGardenDesc()}
                    </Text>
                  </View>
                  <View style={styles.comingSoonPill}>
                    <Text style={styles.comingSoonPillText}>{m.wir_comingSoon()}</Text>
                  </View>
                </View>
              ))}

              {/* Danger zone */}
              <TouchableOpacity
                style={[styles.leaveButton, isLeaving && styles.buttonDisabled]}
                onPress={confirmLeave}
                disabled={isLeaving}
              >
                <LogOut size={16} color={baseColors.brick} />
                <Text style={styles.leaveButtonText}>{m.wir_leave()}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: Platform.OS === 'web' ? 80 : 120, // Account for floating header
    paddingBottom: 99,
  },
  contentContainer: {
    paddingHorizontal: 20,
    gap: 16,
  },
  errorText: {
    fontSize: 14,
    color: '#ef4444',
    textAlign: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },

  // Onboarding
  onboardingCard: {
    backgroundColor: baseColors.white,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  onboardingIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: baseColors.offwhite,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  onboardingTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#000',
    textAlign: 'center',
    marginBottom: 8,
  },
  onboardingBody: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  primaryButton: {
    backgroundColor: baseColors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    alignSelf: 'stretch',
  },
  primaryButtonText: {
    color: baseColors.white,
    fontSize: 16,
    fontWeight: '600',
  },
  divider: {
    alignSelf: 'stretch',
    height: 1,
    backgroundColor: '#EEEEEE',
    marginVertical: 20,
  },
  joinLabel: {
    fontSize: 14,
    color: '#666',
    marginBottom: 10,
    textAlign: 'center',
  },
  joinRow: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    gap: 8,
  },
  joinInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#000',
    fontFamily: MONO_FONT,
  },
  joinButton: {
    backgroundColor: baseColors.primary,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  joinButtonText: {
    color: baseColors.white,
    fontSize: 14,
    fontWeight: '600',
  },

  // Dashboard header
  headerCard: {
    backgroundColor: baseColors.white,
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  coupleName: {
    fontSize: 22,
    fontWeight: '600',
    color: '#000',
    flexShrink: 1,
  },
  renameRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  renameInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    color: '#000',
  },
  renameSaveButton: {
    backgroundColor: baseColors.primary,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  membersLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#999999',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  memberAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  memberAvatarFallback: {
    backgroundColor: baseColors.lilac,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberInitial: {
    fontSize: 18,
    fontWeight: '600',
    color: baseColors.black,
  },
  memberMeta: {
    flex: 1,
  },
  memberName: {
    fontSize: 16,
    fontWeight: '500',
    color: '#000',
  },
  memberRole: {
    fontSize: 12,
    color: '#999999',
  },
  youPill: {
    backgroundColor: baseColors.offwhite,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  youPillText: {
    fontSize: 11,
    color: '#666666',
  },

  // Invite card
  inviteCard: {
    backgroundColor: baseColors.white,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  inviteTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
    marginBottom: 12,
  },
  inviteCode: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: 6,
    color: baseColors.primary,
    marginBottom: 12,
  },
  inviteHint: {
    fontSize: 13,
    color: '#666',
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 16,
  },
  inviteActions: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  inviteActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: baseColors.primary,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  inviteActionText: {
    color: baseColors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  inviteShareButton: {
    backgroundColor: baseColors.primary,
    borderWidth: 0,
  },
  inviteShareText: {
    color: baseColors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  waitingHint: {
    fontSize: 13,
    color: '#999999',
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 16,
  },

  // Fight mode cards
  fightCard: {
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fightCardActive: {
    backgroundColor: baseColors.brick + '14',
    borderWidth: 1,
    borderColor: baseColors.brick + '55',
  },
  fightCardIdle: {
    backgroundColor: baseColors.white,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  fightResumeCta: {
    fontSize: 12,
    fontWeight: '600',
    color: baseColors.brick,
  },
  fightStartButton: {
    backgroundColor: baseColors.brick,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  fightStartButtonText: {
    color: baseColors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  fightTopicCard: {
    backgroundColor: baseColors.white,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  fightTopicInput: {
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: '#000',
  },

  // Coming soon
  comingSoonCard: {
    backgroundColor: baseColors.white,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    opacity: 0.75,
  },
  comingSoonIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: baseColors.offwhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  comingSoonMeta: {
    flex: 1,
  },
  comingSoonTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#666666',
  },
  comingSoonDesc: {
    fontSize: 13,
    color: '#999999',
    lineHeight: 18,
    marginTop: 2,
  },
  comingSoonPill: {
    borderWidth: 1,
    borderColor: '#DDDDDD',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  comingSoonPillText: {
    fontSize: 11,
    color: '#999999',
  },

  // Danger zone
  leaveButton: {
    backgroundColor: baseColors.white,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: baseColors.brick,
    marginTop: 8,
  },
  leaveButtonText: {
    color: baseColors.brick,
    fontSize: 14,
    fontWeight: '600',
  },
});
