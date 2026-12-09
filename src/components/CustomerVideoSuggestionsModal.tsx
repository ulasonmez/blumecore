'use client';

import { useEffect, useMemo, useState } from 'react';
import { X, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import modalStyles from '@/components/CalendarModal.module.css';
import styles from '@/components/UnpaidVideosModal.module.css';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { listPendingSuggestions } from '@/lib/customer-video-sync';
import CustomerVideoSuggestionReview from './CustomerVideoSuggestionReview';

interface CustomerVideoSuggestionsModalProps {
    onClose: () => void;
    youtubers: { id: string; name: string }[];
    onOpenYoutuber: (youtuberId: string) => void;
}

type AssignmentRow = Parameters<typeof listPendingSuggestions>[0][number];

/**
 * Apps Script'in güveni eşik altında kalan müşteri videosu önerileri (Telegram'daki
 * "onay bekleyen öneri"). Onaylanan öneri atamanın müşteri videosu olur; reddedilen
 * video bu atamaya bir daha önerilmez.
 */
export default function CustomerVideoSuggestionsModal({ onClose, youtubers, onOpenYoutuber }: CustomerVideoSuggestionsModalProps) {
    const { user } = useAuth();
    const [assignments, setAssignments] = useState<AssignmentRow[] | null>(null);
    const [videos, setVideos] = useState<{ id: string; title?: unknown }[] | null>(null);
    const [loadError, setLoadError] = useState('');

    useEffect(() => {
        if (!user) return;
        const onError = (error: Error) => {
            console.error('Error loading customer video suggestions:', error);
            setLoadError('Veriler yüklenemedi. Sayfayı yenileyip tekrar deneyin.');
        };
        const unsubAssignments = onSnapshot(
            query(collection(db, 'assignments'), where('userId', '==', user.uid)),
            snapshot => setAssignments(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))),
            onError,
        );
        const unsubVideos = onSnapshot(
            query(collection(db, 'youtube_videos'), where('userId', '==', user.uid)),
            snapshot => setVideos(snapshot.docs.map(d => ({ id: d.id, title: d.data().title }))),
            onError,
        );
        return () => { unsubAssignments(); unsubVideos(); };
    }, [user]);

    const items = useMemo(
        () => (assignments && videos ? listPendingSuggestions(assignments, youtubers, videos) : []),
        [assignments, videos, youtubers],
    );
    const isLoading = !assignments || !videos;

    return (
        <div className={modalStyles.overlay} onClick={onClose} style={{ zIndex: 101 }}>
            <div className={`${modalStyles.modal} ${styles.modal}`} onClick={event => event.stopPropagation()}>
                <div className={modalStyles.header} style={{ flexShrink: 0, marginBottom: '12px' }}>
                    <div>
                        <h2 className={modalStyles.title}>Onay Bekleyen Videolar</h2>
                        <span className={styles.subtitle}>{isLoading ? 'Yükleniyor…' : `${items.length} öneri`}</span>
                    </div>
                    <button className={modalStyles.closeBtn} onClick={onClose} aria-label="Kapat">
                        <X size={24} />
                    </button>
                </div>

                <p className={styles.hint}>
                    Otomatik kontrolün emin olamadığı müşteri videosu eşleşmeleri. Onayladığın video satışın müşteri videosu olarak kaydedilir; reddettiğin video bu satışa bir daha önerilmez.
                </p>

                {loadError && <div role="alert" className={styles.error}>{loadError}</div>}

                <div className={styles.list}>
                    {!isLoading && items.length === 0 && !loadError && (
                        <div className={styles.empty}>Onay bekleyen öneri yok.</div>
                    )}
                    {items.map(item => {
                        const canOpen = youtubers.some(y => y.id === item.youtuberId);
                        return (
                            <div key={item.assignmentId} className={styles.groupCard} style={{ padding: '10px 12px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                    <strong style={{ fontSize: 14 }}>{item.youtuberName}</strong>
                                    {canOpen && (
                                        <button
                                            type="button"
                                            className={styles.openButton}
                                            onClick={() => onOpenYoutuber(item.youtuberId)}
                                            title={`${item.youtuberName} detayını aç`}
                                            aria-label={`${item.youtuberName} detayını aç`}
                                        >
                                            <ExternalLink size={16} />
                                        </button>
                                    )}
                                </div>
                                <div className={styles.itemTitle}>Satılan video: {item.originalVideoTitle}</div>
                                {item.assignedAt !== null && (
                                    <div className={styles.itemMeta}>
                                        <span>{format(new Date(item.assignedAt), 'd MMM yyyy', { locale: tr })}</span>
                                    </div>
                                )}
                                <CustomerVideoSuggestionReview assignmentId={item.assignmentId} suggestion={item.suggestion} />
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
