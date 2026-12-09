import { deleteField, doc, runTransaction } from 'firebase/firestore';
import { db } from './firebase';
import {
    decideCustomerVideoRejection,
    decideSuggestionApproval,
    type CustomerVideoApproveOutcome,
    type CustomerVideoRejectOutcome
} from './customer-video-sync';

/**
 * Paneldeki öneri onay/ret işlemleri. İstemci Firestore SDK'sıyla transaction içinde
 * çalışır (assignments sahibe yazılabilir); karar `customer-video-sync.ts` içindeki
 * saf fonksiyonlarla verilir, böylece Apps Script ucu ile aynı kurallar uygulanır.
 */
function toUpdate(set: Record<string, unknown> | null, remove: string[]): Record<string, unknown> {
    const update: Record<string, unknown> = { ...(set ?? {}) };
    for (const field of remove) update[field] = deleteField();
    return update;
}

export async function approveCustomerVideoSuggestion(assignmentId: string, videoId: string): Promise<CustomerVideoApproveOutcome> {
    const ref = doc(db, 'assignments', assignmentId);
    return runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) return 'STALE';
        const decision = decideSuggestionApproval(snapshot.data(), videoId, Date.now());
        const update = toUpdate(decision.set, decision.remove);
        if (Object.keys(update).length > 0) transaction.update(ref, update);
        return decision.outcome;
    });
}

export async function rejectCustomerVideoSuggestion(assignmentId: string, videoId: string): Promise<CustomerVideoRejectOutcome | 'MISSING'> {
    const ref = doc(db, 'assignments', assignmentId);
    return runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) return 'MISSING';
        const data = snapshot.data();
        const decision = decideCustomerVideoRejection(data, videoId);
        // Panelden ret yalnızca öneriyi hedefler; kayıtlı bağlantıya dokunulmaz.
        const remove = decision.remove.filter(field => field === 'customerVideoSuggestion');
        const update = toUpdate(decision.set, remove);
        if (Object.keys(update).length > 0) transaction.update(ref, update);
        return decision.outcome === 'REMOVED' ? 'REJECTED' : decision.outcome;
    });
}
