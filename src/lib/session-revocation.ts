import { adminAuth, adminDb } from './firebase-admin';

export async function revokeOwnerSessions(uid: string) {
    const revokeTime = Math.floor(Date.now() / 1000);
    const ref = adminDb.collection('auth_revocations').doc(uid);
    // Write the Firestore cutoff first so a failed write can be retried with the current ID token.
    await adminDb.runTransaction(async (transaction) => {
        const current = (await transaction.get(ref)).data()?.revokeTime;
        if (typeof current !== 'number' || current < revokeTime) {
            transaction.set(ref, { revokeTime });
        }
    });
    await adminAuth.revokeRefreshTokens(uid);
}
