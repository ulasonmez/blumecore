import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { adminAuth } from '@/lib/firebase-admin';
import { requireOwnerUser, SESSION_MAX_AGE_SECONDS, verifySessionCookieOwner } from '@/lib/server-auth';
import { hasTrustedSessionOrigin, privateJson, readJsonObject } from '@/lib/request-security';

import { revokeOwnerSessions } from '@/lib/session-revocation';

const RECENT_SIGN_IN_SECONDS = 5 * 60;

function cookieOptions() {
    return {
        name: '__session',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax' as const,
        path: '/'
    };
}

function invalidOrigin() {
    return privateJson({ success: false, error: 'CSRF koruma hatası: Geçersiz origin.' }, 403);
}

export async function GET(request: NextRequest) {
    const result = await verifySessionCookieOwner(request.cookies.get('__session')?.value);
    if (result.ok) return privateJson({ authenticated: true, uid: result.uid });

    const status = result.reason === 'unauthorized_uid' || result.reason === 'missing_admin_env' ? 403 : 401;
    return privateJson({ authenticated: false, reason: result.reason }, status);
}

export async function POST(request: NextRequest) {
    if (!hasTrustedSessionOrigin(request)) return invalidOrigin();

    const adminUid = process.env.ADMIN_FIREBASE_UID;
    if (!adminUid) {
        return privateJson({ success: false, error: 'Sunucu yapılandırma hatası: ADMIN_FIREBASE_UID tanımlanmamış.' }, 403);
    }

    let body: Record<string, unknown>;
    try {
        body = await readJsonObject(request);
    } catch {
        return privateJson({ success: false, error: 'Geçersiz JSON istek gövdesi.' }, 400);
    }
    const { idToken } = body;
    if (typeof idToken !== 'string' || !idToken.trim()) {
        return privateJson({ success: false, error: 'idToken parametresi zorunludur.' }, 400);
    }

    let decoded;
    try {
        decoded = await adminAuth.verifyIdToken(idToken, true);
    } catch {
        return privateJson({ success: false, error: 'Geçersiz Firebase ID token.' }, 401);
    }
    if (decoded.uid !== adminUid) {
        return privateJson({ success: false, error: 'Bu hesaba BlumeCore için erişim izni verilmemiştir.' }, 403);
    }

    const authAge = Math.floor(Date.now() / 1000) - decoded.auth_time;
    if (!Number.isFinite(authAge) || authAge < 0 || authAge >= RECENT_SIGN_IN_SECONDS) {
        return privateJson({
            success: false, code: 'RECENT_SIGN_IN_REQUIRED',
            error: 'Oturum oluşturmak için kullanıcı adınız ve şifrenizle tekrar giriş yapın.'
        }, 401);
    }

    try {
        const value = await adminAuth.createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 });
        const response = privateJson({ success: true, status: 'success', uid: decoded.uid });
        response.cookies.set({ ...cookieOptions(), value, maxAge: SESSION_MAX_AGE_SECONDS });
        return response;
    } catch {
        const requestId = randomUUID();
        const code = 'SESSION_CREATION_FAILED';
        console.error('[auth/session]', { requestId, code });
        return privateJson({
            success: false, code, requestId, error: 'Oturum oluşturulurken sunucu hatası oluştu.'
        }, 500);
    }
}

export async function DELETE(request: NextRequest) {
    if (!hasTrustedSessionOrigin(request)) return invalidOrigin();

    if (request.headers.has('authorization')) {
        const owner = await requireOwnerUser(request);
        if (!owner.ok) {
            owner.response.headers.set('Cache-Control', 'private, no-store');
            return owner.response;
        }
        try {
            await revokeOwnerSessions(owner.user.userId);
        } catch {
            const requestId = randomUUID();
            const code = 'SESSION_REVOCATION_FAILED';
            console.error('[auth/session]', { requestId, code });
            return privateJson({ success: false, code, requestId, error: 'Oturumlar sonlandırılamadı.' }, 500);
        }
    }

    const response = privateJson({ success: true, status: 'success', message: 'Oturum sonlandırıldı.' });
    response.cookies.set({ ...cookieOptions(), value: '', maxAge: 0, expires: new Date(0) });
    return response;
}
