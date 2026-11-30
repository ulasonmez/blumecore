import assert from 'node:assert/strict';
import { mock } from 'node:test';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../../src/lib/firebase-admin';
export const AUTHORIZED_FIREBASE_UID = 'Vkp7vtLHSuPZyXU8ohOZqvRoeE22';

export const OWNER_TOKEN = 'test-firebase-id-token';
export const OWNER_COOKIE = 'test-firebase-session-cookie';

function decoded(uid: string, ageSeconds = 0): DecodedIdToken {
    const time = Math.floor(Date.now() / 1000) - ageSeconds;
    return {
        uid,
        sub: uid,
        aud: 'blumecore-test',
        iss: 'firebase-test',
        exp: time + 3600,
        auth_time: time,
        iat: time,
        firebase: { identities: {}, sign_in_provider: 'password' }
    };
}

export function mockFirebaseAuth() {
    mock.method(adminAuth, 'verifyIdToken', async (token: string, checkRevoked?: boolean) => {
        assert.equal(checkRevoked, true);
        if (token === OWNER_TOKEN) return decoded(AUTHORIZED_FIREBASE_UID);
        if (token === 'old-sign-in') return decoded(AUTHORIZED_FIREBASE_UID, 301);
        if (token === 'test-other-token') return decoded('other-user-uid');
        throw new Error('Invalid or revoked ID token');
    });
    mock.method(adminAuth, 'verifySessionCookie', async (cookie: string, checkRevoked?: boolean) => {
        assert.equal(checkRevoked, true);
        if (cookie === OWNER_COOKIE) return decoded(AUTHORIZED_FIREBASE_UID);
        if (cookie === 'old-session-cookie') return decoded(AUTHORIZED_FIREBASE_UID, 13 * 3600);
        if (cookie === 'test-other-token') return decoded('other-user-uid');
        throw new Error('Invalid or revoked session');
    });
    mock.method(adminAuth, 'createSessionCookie', async (token: string, options: { expiresIn: number }) => {
        assert.equal(token, OWNER_TOKEN);
        assert.equal(options.expiresIn, 12 * 3600 * 1000);
        return OWNER_COOKIE;
    });
}
