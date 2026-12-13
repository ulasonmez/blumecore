'use client';

import { useState, useEffect, useMemo } from 'react';
import { X, Plus, Trash2, Edit2, Check, DollarSign, User, ChevronDown, ChevronUp, Video } from 'lucide-react';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import modalStyles from '@/components/CalendarModal.module.css';
import styles from '@/components/PendingPaymentsModal.module.css';
import { db } from '@/lib/firebase';
import { collection, query, where, addDoc, deleteDoc, deleteField, doc, updateDoc, onSnapshot, writeBatch } from 'firebase/firestore';
import { useAuth } from '@/lib/auth-context';
import {
    buildPendingPaymentOverview,
    collectBrokerNames,
    resolvePaymentBroker,
    type GroupedPendingPayment,
    type PendingPayment,
} from '@/lib/pending-payments';
import { useUnpaidVideoGroups } from '@/lib/use-unpaid-video-groups';
import { createSearchMatcher } from '@/lib/search';

interface PendingPaymentsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export default function PendingPaymentsModal({ isOpen, onClose }: PendingPaymentsModalProps) {
    const { user } = useAuth();
    const [payments, setPayments] = useState<PendingPayment[]>([]);
    const [youtubers, setYoutubers] = useState<{ id: string; name: string }[]>([]);

    // Add form state
    const [selectedYt, setSelectedYt] = useState('');
    const [isYtDropdownOpen, setIsYtDropdownOpen] = useState(false);
    const [ytSearchTerm, setYtSearchTerm] = useState('');
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [selectedBroker, setSelectedBroker] = useState('');

    // Accordion state: gruplar varsayılan olarak kapalı gelir, yalnızca açılanlar tutulur.
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
    // YouTuber grubunun altındaki "ödenmemiş videolar" bölümü de ayrıca açılıp kapanır (varsayılan kapalı).
    const [expandedUnpaid, setExpandedUnpaid] = useState<Record<string, boolean>>({});

    // Edit state
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editAmount, setEditAmount] = useState('');
    const [editDescription, setEditDescription] = useState('');
    const [editBroker, setEditBroker] = useState('');
    const [deletingGroup, setDeletingGroup] = useState<string | null>(null);
    const [deleteError, setDeleteError] = useState('');

    useEffect(() => {
        if (!isOpen || !user) return;

        const qPayments = query(collection(db, "pendingPayments"), where("userId", "==", user.uid));
        const unsubPayments = onSnapshot(qPayments, (snapshot) => {
            const data: PendingPayment[] = [];
            snapshot.forEach(doc => data.push({ id: doc.id, ...doc.data() } as PendingPayment));
            setPayments(data);
        });

        const qYt = query(collection(db, "youtubers"), where("userId", "==", user.uid));
        const unsubYt = onSnapshot(qYt, (snapshot) => {
            const data: { id: string; name: string }[] = [];
            snapshot.forEach(doc => data.push({ id: doc.id, name: doc.data().name }));
            setYoutubers(data);
        });

        return () => { unsubPayments(); unsubYt(); };
    }, [isOpen, user]);

    // Reset fields when modal closes
    useEffect(() => {
        if (!isOpen) {
            setSelectedYt('');
            setIsYtDropdownOpen(false);
            setYtSearchTerm('');
            setAmount('');
            setDescription('');
            setSelectedBroker('');
            setEditingId(null);
            setExpandedGroups({});
            setExpandedUnpaid({});
            setDeleteError('');
        }
    }, [isOpen]);

    // Otomatik "Ödenmedi" listesi (YouTubers sayfasındaki Beklenen Ödemeler ile aynı hesap).
    const { groups: unpaidGroups, brokers, isLoading: unpaidLoading, loadError: unpaidError } = useUnpaidVideoGroups(isOpen, user?.uid, youtubers);
    const brokerNames = useMemo(() => new Map(brokers.map(broker => [broker.id, broker.name])), [brokers]);

    const totalPending = payments.reduce((sum, p) => sum + p.amount, 0);

    const groupedPayments = useMemo(
        () => buildPendingPaymentOverview(payments, unpaidGroups, youtubers),
        [payments, unpaidGroups, youtubers]
    );
    const unpaidTotal = groupedPayments.reduce((sum, group) => sum + group.unpaidVideos.length, 0);

    const toggleGroup = (key: string) => {
        setExpandedGroups(prev => ({
            ...prev,
            [key]: !prev[key]
        }));
    };

    if (!isOpen) return null;

    const handleAdd = async () => {
        if (!selectedYt || !amount || !user) return;
        const yt = youtubers.find(y => y.id === selectedYt);
        if (!yt) return;

        try {
            await addDoc(collection(db, "pendingPayments"), {
                youtuberId: selectedYt,
                youtuberName: yt.name,
                amount: parseFloat(amount),
                description: description.trim(),
                ...(selectedBroker ? { brokerId: selectedBroker } : {}),
                userId: user.uid,
                createdAt: new Date()
            });
            setSelectedYt('');
            setYtSearchTerm('');
            setIsYtDropdownOpen(false);
            setAmount('');
            setDescription('');
            setSelectedBroker('');
        } catch (e) {
            console.error("Error adding pending payment:", e);
        }
    };

    const handleDelete = async (id: string) => {
        try {
            await deleteDoc(doc(db, "pendingPayments", id));
        } catch (e) {
            console.error("Error deleting pending payment:", e);
        }
    };

    const handleDeleteGroup = async (group: GroupedPendingPayment) => {
        if (deletingGroup || !user) return;
        const count = group.items.length;
        if (!window.confirm(`${group.youtuberName} için ${count} beklenen ödemeyi silmek istiyor musunuz?`)) return;
        if (!window.confirm(`Son onay: ${group.youtuberName} için tüm ${count} ödeme kalıcı olarak silinecek. Devam edilsin mi?`)) return;

        setDeletingGroup(group.youtuberKey);
        setDeleteError('');
        try {
            // Firestore batches allow at most 500 writes; leave room for future changes.
            for (let start = 0; start < count; start += 450) {
                const batch = writeBatch(db);
                group.items.slice(start, start + 450).forEach(payment => {
                    batch.delete(doc(db, 'pendingPayments', payment.id));
                });
                await batch.commit();
            }
            setEditingId(null);
        } catch (error) {
            console.error('Error deleting grouped pending payments:', error);
            setDeleteError('Toplu silme tamamlanamadı. Kalan ödemeleri kontrol edip tekrar deneyin.');
        } finally {
            setDeletingGroup(null);
        }
    };

    const handleStartEdit = (p: PendingPayment) => {
        setEditingId(p.id);
        setEditAmount(p.amount.toString());
        setEditDescription(p.description);
        setEditBroker(p.brokerId || '');
    };

    const handleSaveEdit = async () => {
        if (!editingId || !editAmount) return;
        try {
            await updateDoc(doc(db, "pendingPayments", editingId), {
                amount: parseFloat(editAmount),
                description: editDescription.trim(),
                brokerId: editBroker ? editBroker : deleteField()
            });
            setEditingId(null);
        } catch (e) {
            console.error("Error updating pending payment:", e);
        }
    };

    const matchesYoutuberSearch = createSearchMatcher(ytSearchTerm);
    const filteredYoutubers = youtubers.filter(yt => matchesYoutuberSearch(yt.name));
    const toggleUnpaid = (key: string) => setExpandedUnpaid(prev => ({ ...prev, [key]: !prev[key] }));

    return (
        <div className={modalStyles.overlay} onClick={onClose} style={{ zIndex: 101 }}>
            <div className={modalStyles.modal} style={{ maxWidth: '500px', display: 'flex', flexDirection: 'column', maxHeight: '88vh' }} onClick={(e) => e.stopPropagation()}>
                {/* Header */}
                <div className={modalStyles.header} style={{ flexShrink: 0, marginBottom: '16px' }}>
                    <div>
                        <h2 className={modalStyles.title}>Beklenen Ödemeler</h2>
                        <span style={{ fontSize: '13px', color: 'var(--accent-primary)', fontWeight: 600 }}>
                            Toplam: ${totalPending.toFixed(2)}
                        </span>
                        {unpaidTotal > 0 && (
                            <span className={styles.headerUnpaid}>
                                · {unpaidTotal} ödenmemiş video
                            </span>
                        )}
                    </div>
                    <button className={modalStyles.closeBtn} onClick={onClose}>
                        <X size={24} />
                    </button>
                </div>

                {/* Add Form */}
                <div style={{ marginBottom: '20px', display: 'flex', flexDirection: 'column', gap: '8px', flexShrink: 0 }}>
                    {/* Searchable YouTuber selector */}
                    <div style={{ position: 'relative' }}>
                        <div
                            style={{
                                width: '100%',
                                backgroundColor: 'var(--bg-color)',
                                border: '1px solid var(--border-color)',
                                borderRadius: '8px',
                                position: 'relative'
                            }}
                        >
                            <input
                                type="text"
                                placeholder="YouTuber ara veya seç..."
                                value={isYtDropdownOpen ? ytSearchTerm : (youtubers.find(opt => opt.id === selectedYt)?.name || '')}
                                onChange={(e) => {
                                    setYtSearchTerm(e.target.value);
                                    setIsYtDropdownOpen(true);
                                    if (!e.target.value) {
                                        setSelectedYt('');
                                    }
                                }}
                                onFocus={() => setIsYtDropdownOpen(true)}
                                style={{
                                    width: '100%',
                                    padding: '10px 12px',
                                    backgroundColor: 'transparent',
                                    border: 'none',
                                    color: 'var(--text-primary)',
                                    fontSize: '14px',
                                    outline: 'none',
                                    cursor: 'text'
                                }}
                            />

                            {isYtDropdownOpen && (
                                <>
                                    <div
                                        style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9 }}
                                        onClick={() => {
                                            setIsYtDropdownOpen(false);
                                            setYtSearchTerm('');
                                        }}
                                    />
                                    <div style={{
                                        position: 'absolute',
                                        top: '100%',
                                        left: 0,
                                        right: 0,
                                        marginTop: '4px',
                                        backgroundColor: 'var(--bg-card)',
                                        border: '1px solid var(--border-color)',
                                        borderRadius: '8px',
                                        maxHeight: '200px',
                                        overflowY: 'auto',
                                        zIndex: 10,
                                        boxShadow: '0 4px 12px var(--shadow-color)'
                                    }}>
                                        {filteredYoutubers.length === 0 ? (
                                            <div style={{ padding: '12px', color: 'var(--text-secondary)', fontSize: '13px', textAlign: 'center' }}>
                                                Aramanıza uygun YouTuber bulunamadı.
                                            </div>
                                        ) : (
                                            filteredYoutubers.map(opt => (
                                                <div
                                                    key={opt.id}
                                                    onClick={() => {
                                                        setSelectedYt(opt.id);
                                                        setIsYtDropdownOpen(false);
                                                        setYtSearchTerm('');
                                                    }}
                                                    style={{
                                                        padding: '10px 12px',
                                                        cursor: 'pointer',
                                                        fontSize: '13px',
                                                        color: selectedYt === opt.id ? 'var(--accent-primary)' : 'var(--text-primary)',
                                                        backgroundColor: selectedYt === opt.id ? 'rgba(181, 228, 208, 0.1)' : 'transparent',
                                                        borderBottom: '1px solid var(--border-color)',
                                                        whiteSpace: 'nowrap',
                                                        overflow: 'hidden',
                                                        textOverflow: 'ellipsis'
                                                    }}
                                                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-color)'}
                                                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = selectedYt === opt.id ? 'rgba(181, 228, 208, 0.1)' : 'transparent'}
                                                >
                                                    {opt.name}
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {selectedYt && brokers.length > 0 && (
                        <select
                            className={`${styles.formSelect} ${selectedBroker ? styles.brokerSelectActive : ''}`}
                            value={selectedBroker}
                            onChange={(e) => setSelectedBroker(e.target.value)}
                            aria-label="Ödeme kimden alınacak"
                        >
                            <option value="">Ödeme: YouTuber&apos;ın kendisinden</option>
                            {selectedBroker && !brokerNames.has(selectedBroker) && (
                                <option value={selectedBroker}>Aracı: Bilinmeyen aracı</option>
                            )}
                            {brokers.map(broker => (
                                <option key={broker.id} value={broker.id}>Aracı: {broker.name} (ödeme aracıdan)</option>
                            ))}
                        </select>
                    )}

                    <div style={{ display: 'flex', gap: '8px' }}>
                        <div style={{ position: 'relative', flex: 1 }}>
                            <DollarSign size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                            <input
                                type="number"
                                placeholder="Miktar"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                style={{
                                    width: '100%', padding: '10px 10px 10px 30px', borderRadius: '8px',
                                    backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)',
                                    color: 'var(--text-primary)', fontSize: '14px', outline: 'none'
                                }}
                                min="0"
                                step="0.01"
                            />
                        </div>
                        <button
                            onClick={handleAdd}
                            disabled={!selectedYt || !amount}
                            style={{
                                padding: '0 16px', backgroundColor: 'var(--action-green)', color: 'white',
                                borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 500,
                                opacity: (!selectedYt || !amount) ? 0.5 : 1,
                                display: 'flex', alignItems: 'center', gap: '4px'
                            }}
                        >
                            <Plus size={16} />
                        </button>
                    </div>

                    <input
                        type="text"
                        placeholder="Açıklama (opsiyonel)"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                        style={{
                            width: '100%', padding: '10px', borderRadius: '8px',
                            backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)',
                            color: 'var(--text-primary)', fontSize: '14px', outline: 'none'
                        }}
                    />
                </div>

                {/* Grouped Payment List */}
                {deleteError && <div role="alert" style={{ color: 'var(--accent-red)', fontSize: '13px', marginBottom: '8px' }}>{deleteError}</div>}
                {unpaidError && <div role="alert" style={{ color: 'var(--accent-red)', fontSize: '13px', marginBottom: '8px' }}>{unpaidError}</div>}
                <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    overflowY: 'auto',
                    paddingRight: '4px',
                    flex: 1
                }}>
                    {groupedPayments.length === 0 && (
                        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '24px 0', fontSize: '14px' }}>
                            {unpaidLoading ? 'Yükleniyor…' : 'Henüz beklenen ödeme yok.'}
                        </div>
                    )}

                    {groupedPayments.map(group => {
                        const isCollapsed = !expandedGroups[group.youtuberKey];
                        const groupBrokerNames = collectBrokerNames([
                            ...group.items.map(p => resolvePaymentBroker(p, brokerNames)),
                            ...group.unpaidVideos,
                        ]);
                        const isUnpaidOpen = !!expandedUnpaid[group.youtuberKey];
                        return (
                            <div
                                key={group.youtuberKey}
                                style={{
                                    backgroundColor: 'var(--bg-card)',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: '10px',
                                    overflow: 'hidden',
                                    flexShrink: 0
                                }}
                            >
                                {/* YouTuber Group Header */}
                                <div className={`${styles.groupHeader} ${isCollapsed ? '' : styles.groupHeaderExpanded}`}>
                                    <button
                                        type="button"
                                        className={styles.groupNameButton}
                                        onClick={() => toggleGroup(group.youtuberKey)}
                                        aria-expanded={!isCollapsed}
                                        aria-label={`${group.youtuberName} ödemelerini ${isCollapsed ? 'göster' : 'gizle'}`}
                                    >
                                        <User size={15} className={styles.groupUserIcon} />
                                        <span className={styles.groupName}>{group.youtuberName}</span>
                                    </button>
                                    <div className={styles.groupActions}>
                                        {group.items.length > 0 && <button
                                            type="button"
                                            className={styles.deleteGroupButton}
                                            onClick={() => { void handleDeleteGroup(group); }}
                                            disabled={deletingGroup !== null}
                                            title={`${group.youtuberName} için tüm beklenen ödemeleri sil`}
                                            aria-label={`${group.youtuberName} için tüm beklenen ödemeleri sil`}
                                        >
                                            <Trash2 size={16} />
                                        </button>}
                                        <button
                                            type="button"
                                            className={styles.expandButton}
                                            onClick={() => toggleGroup(group.youtuberKey)}
                                            aria-expanded={!isCollapsed}
                                            aria-label={`${group.youtuberName} ödemelerini ${isCollapsed ? 'göster' : 'gizle'}`}
                                        >
                                            {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                                        </button>
                                    </div>
                                    <div className={styles.groupSummary}>
                                        <span className={styles.paymentCount}>{group.items.length > 0 ? `${group.items.length} ödeme` : 'Manuel kayıt yok'}</span>
                                        {group.items.length > 0 && (
                                            <span className={styles.groupTotal}>Toplam: ${group.totalAmount.toFixed(2)}</span>
                                        )}
                                        {group.unpaidVideos.length > 0 && (
                                            <button
                                                type="button"
                                                className={styles.unpaidCountButton}
                                                onClick={() => {
                                                    // Sayıya basınca grup ve ödenmemiş videolar birlikte açılır/kapanır.
                                                    const open = !(expandedGroups[group.youtuberKey] && isUnpaidOpen);
                                                    setExpandedGroups(prev => ({ ...prev, [group.youtuberKey]: open }));
                                                    setExpandedUnpaid(prev => ({ ...prev, [group.youtuberKey]: open }));
                                                }}
                                                aria-expanded={!isCollapsed && isUnpaidOpen}
                                                title="YouTubers sayfasındaki otomatik listeden gelen ödenmemiş videoları göster"
                                            >
                                                <Video size={11} /> {group.unpaidVideos.length} video ödenmedi
                                            </button>
                                        )}
                                        {groupBrokerNames.length > 0 && (
                                            <span className={styles.brokerBadge} title="Bu YouTuber'ın ödemelerinden en az biri aracıdan alınacak">
                                                Aracı: {groupBrokerNames.join(', ')}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Sub-items for this YouTuber */}
                                {!isCollapsed && (
                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        {group.items.map((p, index) => (
                                            <div
                                                key={p.id}
                                                style={{
                                                    padding: '10px 14px',
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    borderTop: index > 0 ? '1px solid var(--border-color)' : 'none',
                                                    backgroundColor: index % 2 === 1 ? 'var(--bg-subtle)' : 'transparent'
                                                }}
                                            >
                                                {editingId === p.id ? (
                                                    <div
                                                        onClick={(e) => e.stopPropagation()}
                                                        style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px', marginRight: '10px' }}
                                                    >
                                                        <input
                                                            type="number"
                                                            value={editAmount}
                                                            onChange={(e) => setEditAmount(e.target.value)}
                                                            style={{
                                                                padding: '6px 8px',
                                                                borderRadius: '6px',
                                                                border: '1px solid var(--accent-primary)',
                                                                backgroundColor: 'var(--bg-card)',
                                                                color: 'var(--text-primary)',
                                                                fontSize: '14px',
                                                                outline: 'none'
                                                            }}
                                                            autoFocus
                                                        />
                                                        <input
                                                            type="text"
                                                            value={editDescription}
                                                            onChange={(e) => setEditDescription(e.target.value)}
                                                            placeholder="Açıklama"
                                                            style={{
                                                                padding: '6px 8px',
                                                                borderRadius: '6px',
                                                                border: '1px solid var(--border-color)',
                                                                backgroundColor: 'var(--bg-card)',
                                                                color: 'var(--text-primary)',
                                                                fontSize: '13px',
                                                                outline: 'none'
                                                            }}
                                                        />
                                                        {(brokers.length > 0 || editBroker) && (
                                                            <select
                                                                className={`${styles.formSelect} ${editBroker ? styles.brokerSelectActive : ''}`}
                                                                value={editBroker}
                                                                onChange={(e) => setEditBroker(e.target.value)}
                                                                aria-label="Ödeme kimden alınacak"
                                                            >
                                                                <option value="">Ödeme: YouTuber&apos;ın kendisinden</option>
                                                                {editBroker && !brokerNames.has(editBroker) && (
                                                                    <option value={editBroker}>Aracı: Bilinmeyen aracı</option>
                                                                )}
                                                                {brokers.map(broker => (
                                                                    <option key={broker.id} value={broker.id}>Aracı: {broker.name} (ödeme aracıdan)</option>
                                                                ))}
                                                            </select>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div style={{ flex: 1, marginRight: '10px' }}>
                                                        {p.description ? (
                                                            <div style={{ fontSize: '13px', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                                                                {p.description}
                                                            </div>
                                                        ) : (
                                                            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                                                                Ödeme
                                                            </div>
                                                        )}
                                                        <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--accent-green)', marginTop: '2px' }}>
                                                            ${p.amount.toFixed(2)}
                                                        </div>
                                                        {(() => {
                                                            const broker = resolvePaymentBroker(p, brokerNames);
                                                            return broker ? (
                                                                <div className={styles.brokerLine}>
                                                                    <span className={styles.brokerBadge}>Aracı: {broker.brokerName}</span>
                                                                    <span className={styles.brokerHint}>ödeme aracıdan alınacak</span>
                                                                </div>
                                                            ) : null;
                                                        })()}
                                                    </div>
                                                )}

                                                <div
                                                    onClick={(e) => e.stopPropagation()}
                                                    style={{ display: 'flex', gap: '6px', alignItems: 'center' }}
                                                >
                                                    {editingId === p.id ? (
                                                        <>
                                                            <button
                                                                onClick={handleSaveEdit}
                                                                title="Kaydet"
                                                                style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', padding: '4px' }}
                                                            >
                                                                <Check size={16} />
                                                            </button>
                                                            <button
                                                                onClick={() => setEditingId(null)}
                                                                title="İptal"
                                                                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
                                                            >
                                                                <X size={16} />
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <button
                                                                onClick={() => handleStartEdit(p)}
                                                                title="Düzenle"
                                                                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
                                                            >
                                                                <Edit2 size={14} />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDelete(p.id)}
                                                                title="Sil"
                                                                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                        {group.unpaidVideos.length > 0 && (
                                            <div className={styles.unpaidSection} style={{ borderTop: group.items.length > 0 ? undefined : 'none' }}>
                                                <button
                                                    type="button"
                                                    className={styles.unpaidToggle}
                                                    onClick={() => toggleUnpaid(group.youtuberKey)}
                                                    aria-expanded={isUnpaidOpen}
                                                >
                                                    <Video size={13} />
                                                    <span>Ödenmemiş videolar ({group.unpaidVideos.length})</span>
                                                    {isUnpaidOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                                </button>
                                                {isUnpaidOpen && group.unpaidVideos.map(item => (
                                                    <div key={item.assignmentId} className={styles.unpaidItem}>
                                                        <div className={styles.unpaidVideoTitle}>{item.videoTitle}</div>
                                                        <div className={styles.unpaidMeta}>
                                                            {item.createdAt !== null && (
                                                                <span>{format(new Date(item.createdAt), 'd MMM yyyy', { locale: tr })}</span>
                                                            )}
                                                            {item.brokerName && (
                                                                <span className={styles.brokerBadge}>Aracı: {item.brokerName}</span>
                                                            )}
                                                        </div>
                                                        {item.note && <div className={styles.unpaidNote}>{item.note}</div>}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
