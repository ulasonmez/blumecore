'use client';

import { collection, doc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { findPaymentPendingStatusName, pickFollowUpForPaymentPending } from '@/lib/follow-up-statuses';
import { buildUnpaidVideoGroups } from '@/lib/unpaid-videos';

export type FollowUpPaymentSyncResult =
    | { kind: 'moved'; followUpId: string; from: string; to: string }
    | { kind: 'noUnpaid' | 'noFollowUp' | 'alreadyPending' | 'noPaymentPendingStatus' };

/**
 * Video ataması (mod gönderimi) veya gelir kaydı kaydedildikten sonra çağrılır. Kişinin Beklenen
 * Ödemeler listesindeki hesapla ödenmemiş videosu varsa, Follow Ups'taki en son güncellenen takibini
 * "Payment Pending" / "Ödeme Bekleniyor" aşamasına alır ve takibe sistem notu ekler.
 * Ödenmemiş video yoksa aşamaya dokunmaz; takibi olmayan kişi için takip oluşturmaz.
 */
export async function syncFollowUpPaymentPending(userId: string, youtuberId: string): Promise<FollowUpPaymentSyncResult> {
    const byOwner = (name: string) => query(collection(db, name), where('userId', '==', userId));
    const byYoutuber = (name: string) => query(collection(db, name), where('userId', '==', userId), where('youtuberId', '==', youtuberId));

    const [assignments, records, videos] = await Promise.all([
        getDocs(byYoutuber('assignments')),
        getDocs(byYoutuber('records')),
        getDocs(byOwner('youtube_videos')),
    ]);
    const groups = buildUnpaidVideoGroups(
        assignments.docs.map(d => ({ id: d.id, ...d.data() })),
        records.docs.map(d => ({ id: d.id, ...d.data() })),
        videos.docs.map(d => ({ id: d.id, title: d.data().title })),
        [],
    );
    if (!groups.some(group => group.youtuberId === youtuberId && group.items.length > 0)) return { kind: 'noUnpaid' };

    const [followUps, statuses] = await Promise.all([getDocs(byYoutuber('followups')), getDocs(byOwner('statuses'))]);
    if (followUps.empty) return { kind: 'noFollowUp' };
    const targetStatus = findPaymentPendingStatusName(statuses.docs.map(d => d.data()));
    if (!targetStatus) return { kind: 'noPaymentPendingStatus' };

    const target = pickFollowUpForPaymentPending(followUps.docs.map(d => {
        const data = d.data();
        return { id: d.id, status: data.status, lastUpdated: data.lastUpdated, createdAt: data.createdAt, notes: data.notes as unknown };
    }));
    if (!target) return { kind: 'alreadyPending' };

    const from = typeof target.status === 'string' ? target.status : '';
    const now = Date.now();
    const noteText = `Durum "${from}" aşamasından "${targetStatus}" aşamasına otomatik güncellendi (bekleyen ödeme var).`;
    const notes: unknown[] = Array.isArray(target.notes) ? target.notes : [];
    await updateDoc(doc(db, 'followups', target.id), {
        status: targetStatus,
        notes: [...notes, { text: noteText, createdAt: now, isSystem: true }],
        lastNote: noteText,
        lastUpdated: now,
    });
    return { kind: 'moved', followUpId: target.id, from, to: targetStatus };
}
