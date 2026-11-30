import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from './firebase-admin';

export const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

export interface AuthenticatedUser {
    userId: string;
    isSystemAdmin: boolean;
    email?: string;
}

export interface AuthenticatedOwner {
    userId: string;
    email?: string;
}

export type OwnerAuthResult =
    | { ok: true; user: AuthenticatedOwner }
    | { ok: false; response: NextResponse };

export type OwnerOrCronResult =
    | { ok: true; callerType: 'owner' | 'cron'; userId: string; email?: string }
    | { ok: false; response: NextResponse };

/** Verifies the Firebase owner. Session cookies are accepted on read-only requests. */
export async function requireOwnerUser(request: NextRequest): Promise<OwnerAuthResult> {
    const adminUid = process.env.ADMIN_FIREBASE_UID;
    if (!adminUid) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Sunucu güvenlik yapılandırması eksik: ADMIN_FIREBASE_UID tanımlanmamış (Fail-Closed).' },
                { status: 403 }
            )
        };
    }

    const authorization = request.headers.get('authorization');
    const allowsSessionCookie = request.method === 'GET' || request.method === 'HEAD';
    let user: AuthenticatedOwner | null = null;
    try {
        if (authorization !== null) {
            const idToken = /^Bearer (\S+)$/i.exec(authorization)?.[1];
            if (idToken) {
                const decoded = await adminAuth.verifyIdToken(idToken, true);
                user = { userId: decoded.uid, email: decoded.email };
            }
        } else if (allowsSessionCookie) {
            const cookie = request.cookies.get('__session')?.value;
            if (cookie) {
                const decoded = await verifyRecentSessionCookie(cookie);
                if (decoded) user = { userId: decoded.uid, email: decoded.email };
            }
        }
    } catch {
        // Invalid, expired and revoked credentials are rejected alike.
    }

    if (!user) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Yetkilendirme hatası: Geçerli bir oturum veya Firebase ID tokenı gereklidir.' },
                { status: 401 }
            )
        };
    }
    if (user.userId !== adminUid) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Bu işlem için erişim yetkiniz bulunmamaktadır (Yetkisiz Firebase UID).' },
                { status: 403 }
            )
        };
    }
    return { ok: true, user };
}

/**
 * Validates Cron authorization header strictly matching:
 * Authorization: Bearer ${CRON_SECRET}
 */
export function requireCronSecret(request: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Sunucu yapılandırma hatası: CRON_SECRET tanımlanmamış.' },
                { status: 500 }
            )
        };
    }

    const authHeader = request.headers.get('authorization');
    if (!authHeader || authHeader !== `Bearer ${cronSecret}`) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Yetkilendirme başarısız (Geçersiz veya eksik CRON_SECRET).' },
                { status: 401 }
            )
        };
    }

    return { ok: true };
}

function secretsMatch(received: string, expected: string): boolean {
    const a = Buffer.from(received);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Apps Script müşteri videosu entegrasyonu için ayrı, dar kapsamlı anahtar:
 * Authorization: Bearer ${CUSTOMER_VIDEO_SYNC_SECRET}
 * CRON_SECRET veya sahip oturumu bu uçlara erişim vermez; anahtar da başka uçlara erişim vermez.
 * Anahtar tanımlı değilse veya 32 karakterden kısaysa erişim reddedilir (fail-closed).
 */
export function requireCustomerVideoSyncSecret(request: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
    const secret = process.env.CUSTOMER_VIDEO_SYNC_SECRET?.trim();
    if (!secret || secret.length < 32) {
        return {
            ok: false,
            response: NextResponse.json(
                { error: 'Entegrasyon devre dışı: CUSTOMER_VIDEO_SYNC_SECRET tanımlanmamış veya çok kısa.' },
                { status: 503 }
            )
        };
    }

    const authHeader = request.headers.get('authorization') || '';
    const received = authHeader.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';
    if (!received || !secretsMatch(received, secret)) {
        return {
            ok: false,
            response: NextResponse.json({ error: 'Yetkilendirme başarısız.' }, { status: 401 })
        };
    }

    return { ok: true };
}

/**
 * Validates either the single BlumeCore owner OR an authorized Cron/Worker caller.
 * Used exclusively for background job execution endpoints.
 */
export async function requireOwnerOrCron(request: NextRequest): Promise<OwnerOrCronResult> {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get('authorization');

    // 1. Cron Bearer check
    if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
        return {
            ok: true,
            callerType: 'cron',
            userId: 'cron-worker'
        };
    }

    // 2. Owner User check
    const ownerRes = await requireOwnerUser(request);
    if (!ownerRes.ok) {
        return ownerRes;
    }

    return {
        ok: true,
        callerType: 'owner',
        userId: ownerRes.user.userId,
        email: ownerRes.user.email
    };
}

/**
 * Legacy compatibility helper: validates single owner and returns user object or null.
 */
export async function getAuthenticatedUser(request: NextRequest): Promise<AuthenticatedUser | null> {
    const result = await requireOwnerUser(request);
    if (!result.ok) {
        return null;
    }
    return {
        userId: result.user.userId,
        isSystemAdmin: true,
        email: result.user.email
    };
}

export type ServerSessionVerificationResult =
    | { ok: true; uid: string }
    | { ok: false; reason: 'missing' | 'revoked_or_invalid' | 'unauthorized_uid' | 'missing_admin_env' };

async function verifyRecentSessionCookie(cookie: string) {
    const decoded = await adminAuth.verifySessionCookie(cookie, true);
    const age = Math.floor(Date.now() / 1000) - decoded.iat;
    return Number.isFinite(age) && age >= 0 && age < SESSION_MAX_AGE_SECONDS ? decoded : null;
}

/** Verifies the owner session in the protected page layout and session status route. */
export async function verifySessionCookieOwner(
    sessionCookie: string | undefined
): Promise<ServerSessionVerificationResult> {
    const adminUid = process.env.ADMIN_FIREBASE_UID;
    if (!adminUid) return { ok: false, reason: 'missing_admin_env' };
    if (!sessionCookie?.trim()) return { ok: false, reason: 'missing' };

    try {
        const decoded = await verifyRecentSessionCookie(sessionCookie);
        if (!decoded) return { ok: false, reason: 'revoked_or_invalid' };
        if (decoded.uid !== adminUid) return { ok: false, reason: 'unauthorized_uid' };
        return { ok: true, uid: decoded.uid };
    } catch {
        return { ok: false, reason: 'revoked_or_invalid' };
    }
}
