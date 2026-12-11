/**
 * API client for speech endpoints (voice transcription via Qwen ASR)
 */

import { API_BASE_URL } from '../config';
import { authClient } from '../auth';

const API_BASE = API_BASE_URL;

async function authenticatedFetch<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const result = await authClient.$fetch(url, options);
  if (result.error) {
    const err = result.error as any;
    const errorMessage = typeof err === 'string' ? err : err?.message || JSON.stringify(err);
    const error = new Error(errorMessage);
    if (err?.status) (error as Error & { status: number }).status = err.status;
    if (err?.statusCode) (error as Error & { statusCode: number }).statusCode = err.statusCode;
    if (err?.error) (error as Error & { code?: string }).code = err.error;
    throw error;
  }
  return result.data as T;
}

export interface TranscribeResponse {
  text: string;
}

/**
 * Transcribe a recorded audio file via the backend (Qwen ASR).
 *
 * @param fileUri Local file URI of the recording (e.g. from expo-audio recorder.uri)
 * @param language ISO language code hint for the ASR model (default 'de')
 * @returns The transcribed text
 */
export async function transcribeAudio(fileUri: string, language = 'de'): Promise<string> {
  // React Native style multipart: local file referenced by { uri, name, type }
  const formData = new FormData();
  formData.append('audio', {
    uri: fileUri,
    name: 'recording.m4a',
    type: 'audio/mp4',
  } as any);
  formData.append('language', language);

  const response = await authenticatedFetch<TranscribeResponse>(
    `${API_BASE}/api/ai/transcribe`,
    {
      method: 'POST',
      // No Content-Type header: fetch/must set the multipart boundary itself
      body: formData as unknown as RequestInit['body'],
    }
  );

  if (!response || typeof response.text !== 'string') {
    throw new Error('Invalid transcription response from server');
  }

  return response.text;
}
