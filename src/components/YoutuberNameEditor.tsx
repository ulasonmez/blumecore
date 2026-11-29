'use client';

import { useState, type FormEvent } from 'react';
import { Pencil } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import styles from './CalendarModal.module.css';

export default function YoutuberNameEditor({ youtuberId, name }: { youtuberId: string; name: string }) {
    const [draft, setDraft] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const nextName = draft?.trim();
    const canSave = !!nextName && nextName !== name && !saving;

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!canSave) return;

        setSaving(true);
        setError('');
        try {
            await updateDoc(doc(db, 'youtubers', youtuberId), { name: nextName });
            setDraft(null);
        } catch {
            setError('Ad kaydedilemedi. Lütfen tekrar deneyin.');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div>
            <div className={styles.nameHeading}>
                <h2 className={styles.title}>{name}</h2>
                {draft === null && (
                    <button type="button" className={styles.nameAction} onClick={() => setDraft(name)}>
                        <Pencil size={14} aria-hidden="true" /> Adı düzenle
                    </button>
                )}
            </div>
            {draft !== null && (
                <form className={styles.nameForm} onSubmit={save}>
                    <label htmlFor={`youtuber-name-${youtuberId}`}>YouTuber adı</label>
                    <input id={`youtuber-name-${youtuberId}`} type="text" autoComplete="off" autoFocus required
                        value={draft} disabled={saving} onChange={event => {
                            setDraft(event.target.value);
                            setError('');
                        }} />
                    <div className={styles.nameActions}>
                        <button type="submit" className="btn-primary" disabled={!canSave}>
                            {saving ? 'Kaydediliyor…' : 'Kaydet'}
                        </button>
                        <button type="button" className={styles.nameAction} disabled={saving} onClick={() => {
                            setDraft(null);
                            setError('');
                        }}>Vazgeç</button>
                    </div>
                    {error && <p className={styles.nameError} role="alert">{error}</p>}
                </form>
            )}
        </div>
    );
}
