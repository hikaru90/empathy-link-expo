import { useRouter, useLocalSearchParams } from 'expo-router';
import { CircleAlert, HeartHandshake, LogIn, RotateCcw } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import baseColors from '@/baseColors.config';
import LoadingIndicator from '@/components/LoadingIndicator';
import { acceptInvite, getCouple } from '@/lib/api/couple';
import { authClient } from '@/lib/auth';
import * as m from '@/src/paraglide/messages';

type InviteStatus = 'joining' | 'success' | 'error';
type InviteErrorKind = 'invalid' | 'needLogin' | 'generic';

const MONO_FONT = Platform.select({ ios: 'Menlo', default: 'monospace' });

export default function InviteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code: string | string[] }>();
  const code = (Array.isArray(params.code) ? params.code[0] : params.code ?? '').trim();

  const [status, setStatus] = useState<InviteStatus>('joining');
  const [errorKind, setErrorKind] = useState<InviteErrorKind>('generic');
  const [retryCount, setRetryCount] = useState(0);

  const join = useCallback(async () => {
    if (!code) {
      setErrorKind('invalid');
      setStatus('error');
      return;
    }
    setStatus('joining');
    try {
      // The invite screen lives on the root stack (outside the auth provider),
      // so the session is checked via authClient directly.
      const session = await authClient.getSession();
      if (!session?.data?.user) {
        setErrorKind('needLogin');
        setStatus('error');
        return;
      }

      await acceptInvite(code);
      setStatus('success');
    } catch (err: any) {
      console.error('[Invite] Error accepting invite:', err);
      if (err?.status === 409) {
        // 409 can mean: own code, couple full, or already in a couple.
        // If the user is already in a couple, just send them to their space.
        try {
          const state = await getCouple();
          if (state?.couple) {
            setStatus('success');
            return;
          }
        } catch (checkError) {
          console.error('[Invite] Error checking couple after 409:', checkError);
        }
        setErrorKind('generic');
      } else if (err?.status === 400) {
        setErrorKind('invalid');
      } else {
        setErrorKind('generic');
      }
      setStatus('error');
    }
  }, [code]);

  useEffect(() => {
    join();
  }, [join, retryCount]);

  // Briefly show success, then head to the Wir tab
  useEffect(() => {
    if (status !== 'success') return;
    const timeout = setTimeout(() => {
      router.replace('/(protected)/(tabs)/wir' as any);
    }, 1500);
    return () => clearTimeout(timeout);
  }, [status, router]);

  const handleRetry = () => {
    setRetryCount((count) => count + 1);
  };

  const errorMessage =
    errorKind === 'invalid'
      ? m.wir_errorInvalidCode()
      : errorKind === 'needLogin'
        ? m.wir_errorNeedLogin()
        : m.wir_errorGeneric();

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: baseColors.background }}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <View style={styles.container}>
        {status === 'joining' ? (
          <View style={styles.card}>
            <View style={styles.iconWrap}>
              <HeartHandshake size={32} color={baseColors.primary} />
            </View>
            <Text style={styles.title}>{m.wir_inviteLoading()}</Text>
            <LoadingIndicator />
          </View>
        ) : status === 'success' ? (
          <View style={styles.card}>
            <View style={styles.iconWrap}>
              <HeartHandshake size={32} color={baseColors.primary} />
            </View>
            <Text style={styles.title}>{m.wir_inviteSuccess()}</Text>
            <Text style={styles.body}>{m.wir_inviteSuccessBody()}</Text>
          </View>
        ) : (
          <View style={styles.card}>
            <View style={[styles.iconWrap, styles.iconWrapError]}>
              <CircleAlert size={32} color={baseColors.brick} />
            </View>
            <Text style={styles.title}>{m.wir_inviteErrorTitle()}</Text>
            <Text style={styles.body}>{errorMessage}</Text>

            {errorKind === 'needLogin' ? (
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => router.replace('/(auth)/login' as any)}
              >
                <LogIn size={16} color={baseColors.white} />
                <Text style={styles.primaryButtonText}>{m.page_login_cta()}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.primaryButton} onPress={handleRetry}>
                <RotateCcw size={16} color={baseColors.white} />
                <Text style={styles.primaryButtonText}>{m.wir_joinButton()}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: baseColors.white,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    alignSelf: 'stretch',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: baseColors.offwhite,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  iconWrapError: {
    backgroundColor: '#FDECEA',
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: '#000',
    textAlign: 'center',
    marginBottom: 8,
  },
  body: {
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
});
