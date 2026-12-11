/**
 * API client for couple ("Wir") endpoints
 *
 * Contract:
 * - POST   /api/couple         {name?} → 201 {couple, members, invite} | 409 if already in a couple
 * - GET    /api/couple         → {couple: null} | {couple, members, invite|null}
 * - POST   /api/couple/invite  → {code, expiresAt} | 409
 * - POST   /api/couple/accept  {code}  → {couple, members} | 400/409
 * - PATCH  /api/couple         {name}  → {couple}
 * - DELETE /api/couple/leave   → {success: true}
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

export interface Couple {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface CoupleMember {
  userId: string;
  name: string;
  image: string | null;
  role: string;
  joinedAt: string;
}

export interface CoupleInvite {
  code: string;
  expiresAt: string;
}

export interface CoupleState {
  couple: Couple;
  members: CoupleMember[];
  invite: CoupleInvite | null;
}

export interface AcceptCoupleInviteResponse {
  couple: Couple;
  members: CoupleMember[];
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

/**
 * Get the current couple state for the authenticated user.
 * Returns null when the user is not part of a couple yet.
 */
export async function getCouple(): Promise<CoupleState | null> {
  const response = await authenticatedFetch<CoupleState | { couple: null }>(
    `${API_BASE}/api/couple`,
    { method: 'GET' }
  );

  if (!response || response.couple === null || response.couple === undefined) {
    return null;
  }
  return response as CoupleState;
}

/**
 * Create a new couple. Fails with status 409 if the user is already in a couple.
 */
export async function createCouple(name?: string): Promise<CoupleState> {
  return authenticatedFetch<CoupleState>(
    `${API_BASE}/api/couple`,
    jsonInit('POST', name !== undefined ? { name } : {})
  );
}

/**
 * (Re)generate the invite code for the current couple. Fails with status 409 if there is no couple.
 */
export async function createInvite(): Promise<CoupleInvite> {
  return authenticatedFetch<CoupleInvite>(`${API_BASE}/api/couple/invite`, jsonInit('POST'));
}

/**
 * Accept an invite code and join the couple. Fails with 400 (invalid/expired code)
 * or 409 (already in a couple).
 */
export async function acceptInvite(code: string): Promise<AcceptCoupleInviteResponse> {
  return authenticatedFetch<AcceptCoupleInviteResponse>(
    `${API_BASE}/api/couple/accept`,
    jsonInit('POST', { code })
  );
}

/**
 * Rename the current couple.
 */
export async function renameCouple(name: string): Promise<Couple> {
  return authenticatedFetch<Couple>(`${API_BASE}/api/couple`, jsonInit('PATCH', { name }));
}

/**
 * Leave the current couple.
 */
export async function leaveCouple(): Promise<{ success: boolean }> {
  return authenticatedFetch<{ success: boolean }>(
    `${API_BASE}/api/couple/leave`,
    jsonInit('DELETE')
  );
}
