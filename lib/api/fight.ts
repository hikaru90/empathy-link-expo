/**
 * API client for fight ("Fight Mode") endpoints
 *
 * Contract (all responses {session} unless noted):
 * - POST   /api/couple/fight                    {topic?} → {session}
 * - GET    /api/couple/fight/active             → {session|null}
 * - GET    /api/couple/fight/:id                → {session}
 * - POST   /api/couple/fight/:id/ready          → {session}
 * - POST   /api/couple/fight/:id/coach          {message} → {reply, messages}
 * - POST   /api/couple/fight/:id/draft          {statement, shareWithMediator} | {skipped:true} → {session}
 * - POST   /api/couple/fight/:id/start-mediation → {session}
 * - POST   /api/couple/fight/:id/turn           {message} → {session, mediator, crisis?}
 * - POST   /api/couple/fight/:id/mirror         {text} → {session}
 * - POST   /api/couple/fight/:id/confirm        {correctedMirror?} → {session}
 * - POST   /api/couple/fight/:id/park           {topic} → {session}
 * - POST   /api/couple/fight/:id/pause          → {session}
 * - POST   /api/couple/fight/:id/finish         → {session}
 * - POST   /api/couple/fight/:id/agreement      {text} → {session}
 * - POST   /api/couple/fight/:id/agreement/:agreementId/confirm → {session}
 * - POST   /api/couple/fight/:id/complete       → {session} | 409
 * - DELETE /api/couple/fight/:id                → {success}
 */

import { API_BASE_URL } from '../config';
import { authClient } from '../auth';
import type { CoupleMember } from './couple';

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

export type FightPhase =
  | 'cool_down'
  | 'einzelcoaching'
  | 'mediation'
  | 'repair'
  | 'completed'
  | 'cancelled';

export type FightRole = 'a' | 'b';

export interface FightCoachMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface FightCoachState {
  messages: FightCoachMessage[];
  draft: string | null;
  draftShared: boolean;
  skipped: boolean;
}

export interface FightPartnerDraft {
  finalized: boolean;
  shared: boolean;
  skipped: boolean;
}

export interface FightTurn {
  by: 'a' | 'b' | 'mediator';
  kind: 'statement' | 'translation' | 'mirror' | 'system' | 'topic';
  text: string;
  meta?: {
    observation?: string;
    feeling?: string;
    need?: string;
    request?: string;
    escalation?: string;
    suggestPause?: boolean;
  };
  at: string;
}

export interface FightAgreement {
  id: string;
  text: string;
  confirmedBy: string[];
}

export interface FightAnalysis {
  summary: string;
  needsA: string[];
  needsB: string[];
  heard: string;
  escalationNote: string | null;
}

export interface FightSession {
  id: string;
  type: 'fight';
  phase: FightPhase;
  createdBy: string;
  createdAt: string;
  topic: string | null;
  coolDownRemainingSeconds?: number;
  readiness?: Record<string, boolean>;
  coaching?: Record<string, FightCoachState> & { partnerDraft?: FightPartnerDraft };
  mediation?: {
    floor: FightRole | null;
    round: number;
    mirrorPending: boolean;
    currentTopic: string | null;
    parked: { topic: string; at: string }[];
    turns: FightTurn[];
  };
  agreements?: FightAgreement[];
  analysis?: FightAnalysis;
}

export interface FightTurnResponse {
  session: FightSession;
  mediator: unknown;
  crisis?: boolean;
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: {
      'Content-Type': 'application/json',
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
}

const BASE = `${API_BASE}/api/couple/fight`;

export async function startFight(topic?: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(BASE, jsonInit('POST', { topic }));
}

export async function getActiveFight(): Promise<{ session: FightSession | null }> {
  return authenticatedFetch<{ session: FightSession | null }>(`${BASE}/active`, { method: 'GET' });
}

export async function getFight(id: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}`, { method: 'GET' });
}

export async function setReady(id: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/ready`, jsonInit('POST'));
}

export async function sendCoachMessage(
  id: string,
  message: string
): Promise<{ reply: string; messages: FightCoachMessage[] }> {
  return authenticatedFetch(`${BASE}/${id}/coach`, jsonInit('POST', { message }));
}

export async function submitDraft(
  id: string,
  body: { statement: string; shareWithMediator: boolean } | { skipped: true }
): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/draft`, jsonInit('POST', body));
}

export async function startMediation(id: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/start-mediation`, jsonInit('POST'));
}

export async function sendTurn(id: string, message: string): Promise<FightTurnResponse> {
  return authenticatedFetch(`${BASE}/${id}/turn`, jsonInit('POST', { message }));
}

export async function submitMirror(id: string, text: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/mirror`, jsonInit('POST', { text }));
}

export async function confirmMirror(
  id: string,
  correctedMirror?: string
): Promise<{ session: FightSession }> {
  return authenticatedFetch(
    `${BASE}/${id}/confirm`,
    jsonInit('POST', correctedMirror !== undefined ? { correctedMirror } : {})
  );
}

export async function parkTopic(id: string, topic: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/park`, jsonInit('POST', { topic }));
}

export async function pauseMediation(id: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/pause`, jsonInit('POST'));
}

export async function finishMediation(id: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/finish`, jsonInit('POST'));
}

export async function addAgreement(id: string, text: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/agreement`, jsonInit('POST', { text }));
}

export async function confirmAgreement(
  id: string,
  agreementId: string
): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/agreement/${agreementId}/confirm`, jsonInit('POST'));
}

export async function completeFight(id: string): Promise<{ session: FightSession }> {
  return authenticatedFetch(`${BASE}/${id}/complete`, jsonInit('POST'));
}

export async function cancelFight(id: string): Promise<{ success: boolean }> {
  return authenticatedFetch(`${BASE}/${id}`, { method: 'DELETE' });
}

/**
 * Derive my fight role ('a' | 'b') from a session + couple member ids.
 * The single source of truth for a/b mapping throughout the Fight UI.
 */
export function resolveRole(
  session: FightSession,
  myUserId: string,
  members: Pick<CoupleMember, 'userId'>[]
): FightRole {
  const ids = members.map((m) => m.userId);
  const other = ids.find((id) => id !== myUserId);
  if (session.createdBy === myUserId) return 'a';
  if (session.createdBy === other) return 'b';
  // Fallback: ordering by member list
  return ids[0] === myUserId ? 'a' : 'b';
}
