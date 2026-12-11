/**
 * Push-to-talk voice input hook.
 *
 * Records audio with expo-audio and transcribes it via the backend (Qwen ASR).
 * Permission is requested lazily on the first recording attempt.
 */

import { transcribeAudio } from '@/lib/api/speech';
import * as m from '@/src/paraglide/messages';
import { getLocales } from 'expo-localization';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  useAudioRecorder,
} from 'expo-audio';
import { useCallback, useRef, useState } from 'react';

/** User's language for ASR (e.g. 'de' | 'en'), falls back to German. */
function getAsrLanguage(): string {
  try {
    return getLocales()[0]?.languageCode ?? 'de';
  } catch {
    return 'de';
  }
}

export interface VoiceInputState {
  /** True while the microphone is recording (press-and-hold active). */
  isRecording: boolean;
  /** True while the recording is being transcribed on the backend. */
  isTranscribing: boolean;
  /** Whether microphone permission has been granted (requested lazily). */
  hasPermission: boolean;
  /** Localized error message for the UI to display, or null. */
  error: string | null;
  /** Clear the current error message. */
  clearError: () => void;
  /**
   * Start recording. Requests mic permission lazily on first use.
   * Returns false (and sets an error message) if permission was denied.
   */
  startRecording: () => Promise<boolean>;
  /**
   * Stop recording and transcribe. Returns the transcribed text,
   * or null on permission denied / empty recording / transcription error
   * (an error message is set in that case).
   */
  stopAndTranscribe: () => Promise<string | null>;
}

export function useVoiceInput(): VoiceInputState {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Guards against concurrent record/stop cycles from rapid taps.
  const busyRef = useRef(false);

  const clearError = useCallback(() => setError(null), []);

  const ensurePermission = useCallback(async (): Promise<boolean> => {
    if (hasPermission) return true;
    try {
      const result = await requestRecordingPermissionsAsync();
      const granted = !!result?.granted;
      setHasPermission(granted);
      if (!granted) {
        setError(m.voice_permissionDenied());
      }
      return granted;
    } catch (err) {
      console.error('[useVoiceInput] Permission request failed:', err);
      setHasPermission(false);
      setError(m.voice_permissionDenied());
      return false;
    }
  }, [hasPermission]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (isRecording || isTranscribing || busyRef.current) return false;
    busyRef.current = true;
    try {
      const granted = await ensurePermission();
      if (!granted) return false;

      setError(null);
      await recorder.prepareToRecordAsync();
      recorder.record();
      setIsRecording(true);
      return true;
    } catch (err) {
      console.error('[useVoiceInput] Failed to start recording:', err);
      setError(m.voice_transcribeFailed());
      return false;
    } finally {
      busyRef.current = false;
    }
  }, [ensurePermission, isRecording, isTranscribing, recorder]);

  const stopAndTranscribe = useCallback(async (): Promise<string | null> => {
    // Check both React state and the recorder itself (guards against fast taps
    // where pressOut arrives before the isRecording state update).
    if ((!isRecording && !recorder.isRecording) || busyRef.current) return null;
    busyRef.current = true;
    setIsRecording(false);
    setIsTranscribing(true);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) {
        throw new Error('Recording produced no file');
      }
      const text = await transcribeAudio(uri, getAsrLanguage());
      const trimmed = text.trim();
      if (!trimmed) {
        setError(m.voice_transcribeFailed());
        return null;
      }
      return trimmed;
    } catch (err) {
      console.error('[useVoiceInput] Transcription failed:', err);
      setError(m.voice_transcribeFailed());
      return null;
    } finally {
      setIsTranscribing(false);
      busyRef.current = false;
    }
  }, [isRecording, recorder]);

  return {
    isRecording,
    isTranscribing,
    hasPermission,
    error,
    clearError,
    startRecording,
    stopAndTranscribe,
  };
}
