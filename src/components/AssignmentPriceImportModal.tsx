'use client';

import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { collection, deleteField, doc, onSnapshot, query, where, writeBatch } from 'firebase/firestore';
import modalStyles from '@/components/CalendarModal.module.css';
import styles from '@/components/AssignmentPriceImportModal.module.css';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import {
    buildPriceImportOverview,
    parsePriceInput,
    suggestedAmount,
    type NotePriceGuess,
    type PriceImportAssignmentInput,
} from '@/lib/assignment-price';

interface AssignmentPriceImportModalProps {
    isOpen: boolean;
    onClose: () => void;
}

type Filter = 'all' | 'found' | 'review' | 'none';

const GUESS_LABELS: Record<NotePriceGuess['kind'], string> = {
    found: 'Bulundu',
    multiple: 'Birden fazla tutar',
    numberOnly: 'Para birimi yok',
    otherCurrency: 'Başka para birimi',
    none: 'Bulunamadı',
};

function guessFilter(kind: NotePriceGuess['kind']): Exclude<Filter, 'all'> {
    if (kind === 'found') return 'found';
    if (kind === 'none') return 'none';
    return 'review';
}

/**
 * Eski video atamalarının notlarındaki fiyatları ("40$") önizler; sahip onayladığı satırlara
 * `assignments.price` yazar. Not alanına dokunmaz. Fiyatı zaten olan atamalar listelenmez.
 */
export default function AssignmentPriceImportModal({ isOpen, onClose }: AssignmentPriceImportModalProps) {
    const { user } = useAuth();
    const [assignments, setAssignments] = useState<PriceImportAssignmentInput[] | null>(null);
    const [videos, setVideos] = useState<{ id: string; title?: unknown }[] | null>(null);
    const [youtubers, setYoutubers] = useState<{ id: string; name: string }[] | null>(null);
    const [loadError, setLoadError] = useState('');
    const [filter, setFilter] = useState<Filter>('found');
    // Kullanıcının elle değiştirdiği tutar ve seçimler; dokunulmayan satırlar öneriyi kullanır.
    const [amountEdits, setAmountEdits] = useState<Record<string, string>>({});
    const [selectionEdits, setSelectionEdits] = useState<Record<string, boolean>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState('');
    const [saveError, setSaveError] = useState('');

    useEffect(() => {
        if (!isOpen || !user) return;
        const onError = (error: Error) => {
            console.error('Error loading price import data:', error);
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
        const unsubYoutubers = onSnapshot(
            query(collection(db, 'youtubers'), where('userId', '==', user.uid)),
            snapshot => setYoutubers(snapshot.docs.map(d => ({ id: d.id, name: typeof d.data().name === 'string' ? d.data().name : '' }))),
            onError,
        );
        return () => { unsubAssignments(); unsubVideos(); unsubYoutubers(); };
    }, [isOpen, user]);

    const overview = useMemo(
        () => (assignments && videos && youtubers ? buildPriceImportOverview(assignments, videos, youtubers) : null),
        [assignments, videos, youtubers],
    );

    if (!isOpen) return null;

    const rows = overview?.rows ?? [];
    const amountText = (assignmentId: string, guess: NotePriceGuess) => {
        if (assignmentId in amountEdits) return amountEdits[assignmentId];
        const suggestion = suggestedAmount(guess);
        return suggestion !== null ? String(suggestion) : '';
    };
    // Varsayılan seçim yalnızca dolar işaretiyle tek tutar bulunan satırlardır.
    const isSelected = (assignmentId: string, guess: NotePriceGuess) =>
        assignmentId in selectionEdits ? selectionEdits[assignmentId] : guess.kind === 'found';

    const selectedRows = rows.filter(row => isSelected(row.assignmentId, row.guess));
    const invalidSelected = selectedRows.filter(row => {
        const parsed = parsePriceInput(amountText(row.assignmentId, row.guess));
        return parsed === null || parsed === 'invalid';
    });
    const visibleRows = filter === 'all' ? rows : rows.filter(row => guessFilter(row.guess.kind) === filter);
    const filterCounts = {
        all: rows.length,
        found: overview?.counts.found ?? 0,
        review: (overview?.counts.multiple ?? 0) + (overview?.counts.numberOnly ?? 0) + (overview?.counts.otherCurrency ?? 0),
        none: overview?.counts.none ?? 0,
    };

    const setVisibleSelection = (value: boolean) => {
        setSelectionEdits(prev => {
            const next = { ...prev };
            for (const row of visibleRows) next[row.assignmentId] = value;
            return next;
        });
    };

    /** Seçili satırları bedava verildi olarak işaretler; tutar gerekmez, mod erişimi ve atama korunur. */
    const handleMarkFree = async () => {
        if (!user || isSaving || selectedRows.length === 0) return;
        if (!window.confirm(`${selectedRows.length} video ataması "Ücretsiz" işaretlenecek. Atamalar ve mod erişimleri silinmez; beklenen ödemelerde görünmezler. Devam edilsin mi?`)) return;
        setIsSaving(true);
        setSaveError('');
        setSaveMessage('');
        let written = 0;
        try {
            for (let start = 0; start < selectedRows.length; start += 450) {
                const chunk = selectedRows.slice(start, start + 450);
                const batch = writeBatch(db);
                for (const row of chunk) {
                    batch.update(doc(db, 'assignments', row.assignmentId), { isFree: true, price: deleteField() });
                }
                await batch.commit();
                written += chunk.length;
            }
            setSaveMessage(`${written} atama ücretsiz işaretlendi. Bu satırlar listeden kalktı.`);
            setSelectionEdits({});
            setAmountEdits({});
        } catch (error) {
            console.error('Error marking assignments free:', error);
            setSaveError(written > 0
                ? `${written} atama ücretsiz işaretlendi, kalanlar yazılamadı. Listeyi kontrol edip tekrar deneyin.`
                : 'Ücretsiz işareti yazılamadı. Tekrar deneyin.');
        } finally {
            setIsSaving(false);
        }
    };

    const handleSave = async () => {
        if (!user || isSaving || selectedRows.length === 0 || invalidSelected.length > 0) return;
        if (!window.confirm(`${selectedRows.length} video atamasına fiyat yazılacak. Notlar değişmez. Devam edilsin mi?`)) return;
        setIsSaving(true);
        setSaveError('');
        setSaveMessage('');
        let written = 0;
        try {
            // Firestore batch'i en fazla 500 yazma alır.
            for (let start = 0; start < selectedRows.length; start += 450) {
                const batch = writeBatch(db);
                for (const row of selectedRows.slice(start, start + 450)) {
                    const price = parsePriceInput(amountText(row.assignmentId, row.guess));
                    if (typeof price !== 'number') continue;
                    batch.update(doc(db, 'assignments', row.assignmentId), { price });
                }
                await batch.commit();
                written += Math.min(450, selectedRows.length - start);
            }
            setSaveMessage(`${written} atamaya fiyat yazıldı. Bu satırlar listeden kalktı.`);
            setSelectionEdits({});
            setAmountEdits({});
        } catch (error) {
            console.error('Error writing assignment prices:', error);
            setSaveError(written > 0
                ? `${written} atamaya fiyat yazıldı, kalanlar yazılamadı. Listeyi kontrol edip tekrar deneyin.`
                : 'Fiyatlar yazılamadı. Tekrar deneyin.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className={modalStyles.overlay} onClick={onClose} style={{ zIndex: 101 }}>
            <div className={`${modalStyles.modal} ${styles.modal}`} onClick={event => event.stopPropagation()}>
                <div className={modalStyles.header} style={{ flexShrink: 0, marginBottom: '12px' }}>
                    <div>
                        <h2 className={modalStyles.title}>Video fiyatlarını notlardan aktar</h2>
                        <span className={styles.subtitle}>
                            {overview
                                ? `${rows.length} fiyatsız atama · ${overview.alreadyPriced} atamada fiyat var · ${overview.free} ücretsiz`
                                : 'Yükleniyor…'}
                        </span>
                    </div>
                    <button className={modalStyles.closeBtn} onClick={onClose} aria-label="Kapat">
                        <X size={24} />
                    </button>
                </div>

                <p className={styles.hint}>
                    Notlarda “40$”, “$40”, “40 USD”, “40 dolar” gibi yazılan tutarlar önerilir. Yalnızca seçtiğiniz satırların fiyat alanı yazılır; not olduğu gibi kalır. Tutarı satırda düzeltebilirsiniz. Bedava verilen videoları seçip “ücretsiz işaretle” deyin; atama ve mod erişimi silinmez.
                </p>

                <div className={styles.filters} role="tablist">
                    {([
                        ['found', 'Bulunan'],
                        ['review', 'Kontrol et'],
                        ['none', 'Bulunamayan'],
                        ['all', 'Tümü'],
                    ] as const).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={filter === key}
                            className={`${styles.filterButton} ${filter === key ? styles.filterActive : ''}`}
                            onClick={() => setFilter(key)}
                        >
                            {label} ({filterCounts[key]})
                        </button>
                    ))}
                </div>

                {visibleRows.length > 0 && (
                    <div className={styles.bulkRow}>
                        <button type="button" className={styles.linkButton} onClick={() => setVisibleSelection(true)}>Görünenleri seç</button>
                        <button type="button" className={styles.linkButton} onClick={() => setVisibleSelection(false)}>Seçimi kaldır</button>
                    </div>
                )}

                {loadError && <div role="alert" className={styles.error}>{loadError}</div>}

                <div className={styles.list}>
                    {overview && visibleRows.length === 0 && (
                        <div className={styles.empty}>Bu filtrede atama yok.</div>
                    )}
                    {visibleRows.map(row => {
                        const selected = isSelected(row.assignmentId, row.guess);
                        const text = amountText(row.assignmentId, row.guess);
                        const parsed = parsePriceInput(text);
                        const invalid = selected && (parsed === null || parsed === 'invalid');
                        return (
                            <div key={row.assignmentId} className={`${styles.row} ${selected ? styles.rowSelected : ''}`}>
                                <input
                                    type="checkbox"
                                    checked={selected}
                                    onChange={event => setSelectionEdits(prev => ({ ...prev, [row.assignmentId]: event.target.checked }))}
                                    aria-label={`${row.youtuberName} – ${row.videoTitle} seç`}
                                />
                                <div className={styles.rowBody}>
                                    <div className={styles.rowTitle}>
                                        <strong>{row.youtuberName}</strong> · {row.videoTitle}
                                    </div>
                                    <div className={styles.rowMeta}>
                                        {row.createdAt !== null && <span>{format(new Date(row.createdAt), 'd MMM yyyy', { locale: tr })}</span>}
                                        <span className={`${styles.badge} ${styles[`badge_${row.guess.kind}`]}`}>
                                            {GUESS_LABELS[row.guess.kind]}
                                            {row.guess.kind === 'multiple' && `: ${row.guess.candidates.map(c => `$${c}`).join(', ')}`}
                                        </span>
                                    </div>
                                    <div className={styles.note}>{row.note ? `Not: ${row.note}` : 'Not yok'}</div>
                                </div>
                                <div className={styles.amountBox}>
                                    <span>$</span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={text}
                                        placeholder="—"
                                        onChange={event => {
                                            const value = event.target.value;
                                            setAmountEdits(prev => ({ ...prev, [row.assignmentId]: value }));
                                            if (value.trim()) setSelectionEdits(prev => ({ ...prev, [row.assignmentId]: true }));
                                        }}
                                        className={invalid ? styles.amountInvalid : ''}
                                        aria-label={`${row.videoTitle} fiyatı`}
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>

                <div className={styles.footer}>
                    {saveError && <div role="alert" className={styles.error}>{saveError}</div>}
                    {saveMessage && <div className={styles.success}>{saveMessage}</div>}
                    {invalidSelected.length > 0 && (
                        <div className={styles.error}>{invalidSelected.length} seçili satırda geçerli tutar yok.</div>
                    )}
                    <button
                        type="button"
                        className="btn-primary"
                        onClick={() => { void handleSave(); }}
                        disabled={isSaving || selectedRows.length === 0 || invalidSelected.length > 0}
                        style={{ width: '100%' }}
                    >
                        {isSaving ? 'Yazılıyor…' : `Seçili ${selectedRows.length} atamaya fiyat yaz`}
                    </button>
                    <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => { void handleMarkFree(); }}
                        disabled={isSaving || selectedRows.length === 0}
                        style={{ width: '100%' }}
                    >
                        Seçili {selectedRows.length} atamayı ücretsiz işaretle (bedava verildi)
                    </button>
                </div>
            </div>
        </div>
    );
}
