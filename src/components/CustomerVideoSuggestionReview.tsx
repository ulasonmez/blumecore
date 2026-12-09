'use client';

import { useState } from 'react';
import type { CustomerVideoSuggestion } from '@/lib/customer-video-sync';
import { approveCustomerVideoSuggestion, rejectCustomerVideoSuggestion } from '@/lib/customer-video-review';
import styles from './CustomerVideoLink.module.css';

/** Apps Script'in eşik altında kalan önerisi: sahip onaylar veya reddeder. */
export default function CustomerVideoSuggestionReview({ assignmentId, suggestion }: { assignmentId: string; suggestion: CustomerVideoSuggestion }) {
    const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
    const [message, setMessage] = useState('');

    async function run(action: 'approve' | 'reject') {
        setBusy(action);
        setMessage('');
        try {
            if (action === 'approve') {
                const outcome = await approveCustomerVideoSuggestion(assignmentId, suggestion.videoId);
                if (outcome === 'ALREADY_SET') setMessage('Bu atamaya zaten bir bağlantı kaydedilmiş; öneri kaldırıldı.');
                else if (outcome === 'STALE') setMessage('Öneri değişmiş veya kaldırılmış. Liste güncellenecek.');
            } else {
                const outcome = await rejectCustomerVideoSuggestion(assignmentId, suggestion.videoId);
                if (outcome === 'MISSING') setMessage('Atama bulunamadı.');
            }
        } catch {
            setMessage('İşlem kaydedilemedi. Lütfen tekrar deneyin.');
        } finally {
            setBusy(null);
        }
    }

    return <div className={styles.suggestion}>
        <span className={styles.suggestionLabel}>Onay bekleyen öneri · %{Math.round(suggestion.confidence * 100)} güven</span>
        <span className={styles.suggestionTitle}>{suggestion.title || suggestion.url}</span>
        {suggestion.reason && <span className={styles.hint}>{suggestion.reason}</span>}
        <div className={styles.actions}>
            <a href={suggestion.url} target="_blank" rel="noopener noreferrer">Videoya git</a>
            <button className="btn-primary" type="button" disabled={busy !== null} onClick={() => run('approve')}>{busy === 'approve' ? 'Onaylanıyor…' : 'Onayla'}</button>
            <button type="button" disabled={busy !== null} onClick={() => run('reject')}>{busy === 'reject' ? 'Reddediliyor…' : 'Yanlış, reddet'}</button>
        </div>
        <p className={styles.feedback} role="status">{message}</p>
    </div>;
}
