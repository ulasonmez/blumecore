'use client';

import { useMemo, useState } from 'react';
import { X, User, ChevronDown, ChevronUp } from 'lucide-react';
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
 * hesaplanan tutarlarla listeler. Görünüm eski manuel listeyle aynıdır; veriler otomatik gelir.
 * Follow Ups (ana sayfa) başlığındaki düğmeden açılır. Salt okunurdur; bir video ödendi sayılsın diye
 * ödeme kaydı YouTuber detayındaki Para sekmesinden bağlanır.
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
                <div className={modalStyles.header} style={{ flexShrink: 0, marginBottom: '16px' }}>
                    <div>
                        <h2 className={modalStyles.title}>Beklenen Ödemeler</h2>
                        <span className={styles.subtitle}>
                            {isLoading ? 'Yükleniyor…' : `Toplam: ${formatUsd(totals.totalAmount)}`}
                        </span>
                        {!isLoading && totals.unpricedCount > 0 && (
                            <span className={styles.unpricedText} title="Fiyatı girilmemiş videolar toplama dahil değil">
                                {' '}· {totals.unpricedCount} fiyatsız
                            </span>
                        )}
                    </div>
                    <button className={modalStyles.closeBtn} onClick={onClose} aria-label="Kapat">
                        <X size={24} />
                    </button>
                </div>

                {loadError && <div role="alert" className={styles.error}>{loadError}</div>}

                <div className={styles.list}>
                    {!isLoading && groups.length === 0 && !loadError && (
                        <div className={styles.empty}>Henüz beklenen ödeme yok.</div>
                    )}

                    {groups.map(group => {
                        const isExpanded = !!expandedGroups[group.youtuberKey];
                        const groupBrokerNames = collectBrokerNames(group.items);
                        const toggleLabel = `${group.youtuberName} ödemelerini ${isExpanded ? 'gizle' : 'göster'}`;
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
                                        <span className={styles.paymentCount}>{group.items.length} ödeme</span>
                                        <span className={styles.groupTotal}>Toplam: {formatUsd(group.totalAmount)}</span>
                                        {groupBrokerNames.length > 0 && (
                                            <span className={styles.brokerBadge} title="Bu YouTuber'ın ödemelerinden en az biri aracıdan alınacak">
                                                Aracı: {groupBrokerNames.join(', ')}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {isExpanded && (
                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        {group.items.map((item, index) => (
                                            <div
                                                key={item.assignmentId}
                                                className={styles.item}
                                                style={{
                                                    borderTop: index > 0 ? '1px solid var(--border-color)' : 'none',
                                                    backgroundColor: index % 2 === 1 ? 'var(--bg-subtle)' : 'transparent',
                                                }}
                                            >
                                                <div className={styles.itemTitle}>{item.videoTitle}</div>
                                                {item.note && <div className={styles.itemNote}>{item.note}</div>}
                                                {item.price !== null ? (
                                                    <div className={styles.itemPrice}>{formatUsd(item.price)}</div>
                                                ) : (
                                                    <div className={styles.itemNoPrice}>Fiyat yok</div>
                                                )}
                                                {item.brokerName && (
                                                    <div className={styles.brokerLine}>
                                                        <span className={styles.brokerBadge}>Aracı: {item.brokerName}</span>
                                                        <span className={styles.brokerHint}>ödeme aracıdan alınacak</span>
                                                    </div>
                                                )}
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
