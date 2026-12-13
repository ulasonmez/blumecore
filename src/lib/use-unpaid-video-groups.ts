'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
    buildUnpaidVideoGroups,
    type UnpaidAssignmentInput,
    type UnpaidRecordInput,
    type UnpaidVideoGroup,
} from '@/lib/unpaid-videos';

/**
 * Sahibin atama, gelir kaydı, video kataloğu ve aracı (`team`, `role: 'broker'`) kayıtlarını yalnızca `enabled` iken dinler ve
 * otomatik "Ödenmedi" listesini (`buildUnpaidVideoGroups`) üretir. Salt okunurdur.
 */
export function useUnpaidVideoGroups(
    enabled: boolean,
    userId: string | null | undefined,
    youtubers: { id: string; name: string }[],
): { groups: UnpaidVideoGroup[]; brokers: { id: string; name: string }[]; isLoading: boolean; loadError: string } {
    const [assignments, setAssignments] = useState<UnpaidAssignmentInput[] | null>(null);
    const [records, setRecords] = useState<UnpaidRecordInput[] | null>(null);
    const [videos, setVideos] = useState<{ id: string; title?: unknown }[] | null>(null);
    const [brokers, setBrokers] = useState<{ id: string; name: string }[]>([]);
    const [loadError, setLoadError] = useState('');

    useEffect(() => {
        if (!enabled || !userId) return;
        const onError = (error: Error) => {
            console.error('Error loading unpaid videos:', error);
            setLoadError('Ödenmemiş videolar yüklenemedi. Sayfayı yenileyip tekrar deneyin.');
        };

        const unsubAssignments = onSnapshot(
            query(collection(db, 'assignments'), where('userId', '==', userId)),
            snapshot => setAssignments(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))),
            onError,
        );
        const unsubRecords = onSnapshot(
            query(collection(db, 'records'), where('userId', '==', userId)),
            snapshot => setRecords(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))),
            onError,
        );
        const unsubVideos = onSnapshot(
            query(collection(db, 'youtube_videos'), where('userId', '==', userId)),
            snapshot => setVideos(snapshot.docs.map(d => ({ id: d.id, title: d.data().title }))),
            onError,
        );
        const unsubBrokers = onSnapshot(
            query(collection(db, 'team'), where('userId', '==', userId), where('role', '==', 'broker')),
            snapshot => setBrokers(snapshot.docs
                .map(d => ({ id: d.id, name: typeof d.data().name === 'string' ? d.data().name : 'İsimsiz aracı' }))
                .sort((a, b) => a.name.localeCompare(b.name, 'tr', { sensitivity: 'base' }))),
            onError,
        );
        return () => { unsubAssignments(); unsubRecords(); unsubVideos(); unsubBrokers(); };
    }, [enabled, userId]);

    const groups = useMemo(
        () => (assignments && records && videos ? buildUnpaidVideoGroups(assignments, records, videos, youtubers, brokers) : []),
        [assignments, records, videos, youtubers, brokers],
    );

    return { groups, brokers, isLoading: !assignments || !records || !videos, loadError };
}
