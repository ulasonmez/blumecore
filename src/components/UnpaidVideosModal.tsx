'use client';

import { useMemo, useState } from 'react';
import { X, User, ChevronDown, ChevronUp } from 'lucide-react';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import modalStyles from '@/components/CalendarModal.module.css';
import styles from '@/components/UnpaidVideosModal.module.css';
import { useAuth } from '@/lib/auth-context';
import { useUnpaidVideoGroups } from '@/lib/use-unpaid-video-groups';
import { collectBrokerNames, formatUsd, summarizeUnpaidVideoGroups } from '@/lib/unpaid-videos';

interface UnpaidVideosModalProps {
    isOpen: boolean;
    onClose: () => void;
    youtubers: { id: string; name: string }[];
}

/**
 * Beklenen ödemeler: "Ödenmedi" durumundaki video atamalarını YouTuber bazında, atama fiyatlarından
 * hesaplanan tutarlarla listeler. Follow Ups (ana sayfa) başlığındaki düğmeden açılır.
 * Salt okunurdur; bir video ödendi sayılsın diye ödeme kaydı YouTuber detayındaki Para sekmesinden bağlanır.
 */
export default function UnpaidVideosModal({ isOpen, onClose, youtubers }: UnpaidVideosModalProps) {
    const { user } = useAuth();
    // Gruplar varsayılan olarak kapalı gelir; yalnızca açılanlar tutulur.
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
    const { groups, isLoading, loadError } = useUnpaidVideoGroups(isOpen, user?.uid, youtubers);
    const totals = useMemo(() => summarizeUnpaidVideoGroups(groups), [groups]);

    if (!isOpen) return null;

    const toggleGroup = (key: string) => setExpandedGroups(prev => ({ ...prev, [key]: !prev[key] }));

    return (
        <div className={modalStyles.overlay} onClick={onClose} style={{ zIndex: 101 }}>
            <div className={`${modalStyles.modal} ${styles.modal}`} onClick={event => event.stopPropagation()}>
                <div className={modalStyles.header} style={{ flexShrink: 0, marginBottom: '12px' }}>
                    <div>
                        <h2 className={modalStyles.title}>Beklenen Ödemeler</h2>
                        {isLoading ? (
                            <span className={styles.subtitle}>Yükleniyor…</span>
                        ) : (
                            <div className={styles.subtitleRow}>
                                <span className={styles.subtitle}>Toplam: {formatUsd(totals.totalAmount)}</span>
                                <span className={styles.subtitleMuted}>
                                    · {totals.videoCount} ödenmemiş video · {totals.youtuberCount} YouTuber
                                </span>
                                {totals.unpricedCount > 0 && (
                                    <span className={styles.unpricedText}>· {totals.unpricedCount} video fiyatsız</span>
                                )}
                            </div>
                        )}
                    </div>
                    <button className={modalStyles.closeBtn} onClick={onClose} aria-label="Kapat">
                        <X size={24} />
                    </button>
                </div>

                <p className={styles.hint}>
                    Otomatik liste: Videolar sekmesinde “Ödenmedi” görünen atamalar ve atamaya girilen fiyatlar. Bir ödeme kaydına tam olarak bağlanan video listeden kalkar; kısmi ödenenler ve ücretsiz işaretlenenler gösterilmez.
                </p>

                {loadError && <div role="alert" className={styles.error}>{loadError}</div>}

                <div className={styles.list}>
                    {!isLoading && groups.length === 0 && !loadError && (
                        <div className={styles.empty}>Ödenmemiş video yok.</div>
                    )}

                    {groups.map(group => {
                        const isExpanded = !!expandedGroups[group.youtuberKey];
                        const groupBrokerNames = collectBrokerNames(group.items);
                        const toggleLabel = `${group.youtuberName} ödenmemiş videolarını ${isExpanded ? 'gizle' : 'göster'}`;
                        return (
                            <div key={group.youtuberKey} className={styles.groupCard}>
                                <div className={`${styles.groupHeader} ${isExpanded ? styles.groupHeaderExpanded : ''}`}>
                                    <button
                                        type="button"
                                        className={styles.groupNameButton}
                                        onClick={() => toggleGroup(group.youtuberKey)}
                                        aria-expanded={isExpanded}
                                        aria-label={toggleLabel}
                                    >
                                        <User size={15} className={styles.groupUserIcon} />
                                        <span className={styles.groupName}>{group.youtuberName}</span>
                                    </button>
                                    <div className={styles.groupActions}>
                                        <button
                                            type="button"
                                            className={styles.expandButton}
                                            onClick={() => toggleGroup(group.youtuberKey)}
                                            aria-expanded={isExpanded}
                                            aria-label={toggleLabel}
                                        >
                                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                        </button>
                                    </div>
                                    <div className={styles.groupSummary}>
                                        <span className={styles.unpaidBadge}>{group.items.length} video ödenmedi</span>
                                        <span className={styles.groupTotal}>{formatUsd(group.totalAmount)}</span>
                                        {group.unpricedCount > 0 && (
                                            <span className={styles.unpricedBadge} title="Fiyatı girilmemiş videolar toplama dahil değil">
                                                {group.unpricedCount} fiyatsız
                                            </span>
                                        )}
                                        {groupBrokerNames.length > 0 && (
                                            <span className={styles.brokerBadge} title="Bu YouTuber'ın videolarından en az birinin ödemesi aracıdan alınacak">
                                                Aracı: {groupBrokerNames.join(', ')}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {isExpanded && (
                                    <div>
                                        {group.items.map((item, index) => (
                                            <div
                                                key={item.assignmentId}
                                                className={styles.item}
                                                style={{
                                                    borderTop: index > 0 ? '1px solid var(--border-color)' : 'none',
                                                    backgroundColor: index % 2 === 1 ? 'var(--bg-subtle)' : 'transparent',
                                                }}
                                            >
                                                <div className={styles.itemRow}>
                                                    <div className={styles.itemTitle}>{item.videoTitle}</div>
                                                    {item.price !== null ? (
                                                        <span className={styles.itemPrice}>{formatUsd(item.price)}</span>
                                                    ) : (
                                                        <span className={styles.unpricedBadge}>Fiyat yok</span>
                                                    )}
                                                </div>
                                                <div className={styles.itemMeta}>
                                                    {item.createdAt !== null && (
                                                        <span>{format(new Date(item.createdAt), 'd MMM yyyy', { locale: tr })}</span>
                                                    )}
                                                    {item.brokerName && (
                                                        <span className={styles.brokerBadge} title="Ödeme YouTuber'dan değil bu aracıdan alınacak">
                                                            Aracı: {item.brokerName}
                                                        </span>
                                                    )}
                                                </div>
                                                {item.note && <div className={styles.itemNote}>{item.note}</div>}
                                            </div>
                                        ))}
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
