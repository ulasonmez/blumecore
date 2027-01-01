'use client';

import { normalizeCustomerVideoUrl } from '@/lib/customer-video-url';
import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Edit2 } from 'lucide-react';
import {
    format,
    addDays,
    addMonths,
    clamp,
    startOfDay,
    startOfMonth,
    endOfMonth,
    eachDayOfInterval,
    isSameMonth,
    isSameDay,
    getDay,
} from 'date-fns';
import { tr } from 'date-fns/locale';
import styles from './Calendar.module.css';
import RecordModal, { type RecordEditData } from '@/components/RecordModal';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, deleteDoc, doc } from 'firebase/firestore';
import { useAuth } from '@/lib/auth-context';
import { authenticatedFetch } from '@/lib/api-client';
import { useIncomeVisibility } from '@/lib/income-visibility';
import { resolveRecordPaidVideos, type PaymentRecordLike } from '@/lib/payment-links';
import { isFreeAssignment, readAssignmentPrice, sumAssignmentPrices } from '@/lib/assignment-price';
import { formatUsdCompact } from '@/lib/unpaid-videos';
import { FreeAssignmentBadge } from '@/components/PaymentVideoLinks';

interface NamedItem {
    id: string;
    name?: string;
}

interface CalendarRecord extends PaymentRecordLike {
    date: Date;
    type?: 'income' | 'expense';
    amount?: number | string;
    youtuberId?: string;
    teamMemberId?: string;
    description?: string;
}

interface CalendarAssignment {
    id: string;
    videoId: string;
    youtuberId?: string;
    name?: string;
    note?: string;
    price?: unknown;
    isFree?: unknown;
    createdAt?: number;
}

interface CalendarVideo {
    id: string;
    title?: string;
    url?: string;
}

export default function CalendarPage() {
    const { user } = useAuth();
    const { showIncome } = useIncomeVisibility();
    const [today, setToday] = useState(() => new Date());
    const [viewedMonth, setViewedMonth] = useState<Date | null>(null);
    const [pickedDate, setPickedDate] = useState<Date | null>(null);
    const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
    const [editRecordData, setEditRecordData] = useState<RecordEditData | null>(null);
    const [editRecordType, setEditRecordType] = useState<'record' | 'assignment' | null>(null);

    const [records, setRecords] = useState<CalendarRecord[]>([]);
    const [youtubers, setYoutubers] = useState<NamedItem[]>([]);
    const [teamMembers, setTeamMembers] = useState<NamedItem[]>([]);
    const [assignments, setAssignments] = useState<CalendarAssignment[]>([]);
    const [videos, setVideos] = useState<CalendarVideo[]>([]);

    useEffect(() => {
        const refreshToday = () => setToday(new Date());
        const tomorrow = startOfDay(addDays(today, 1));
        const timer = window.setTimeout(refreshToday, tomorrow.getTime() - Date.now());
        window.addEventListener('focus', refreshToday);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('focus', refreshToday);
        };
    }, [today]);

    useEffect(() => {
        if (!user) return;
        const q = query(collection(db, "records"), where("userId", "==", user.uid));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const data: CalendarRecord[] = [];
            snapshot.forEach(doc => {
                const rec = doc.data();
                if (rec.date && typeof rec.date.toDate === 'function') {
                    data.push({ ...rec, id: doc.id, date: rec.date.toDate() });
                }
            });
            setRecords(data);
        });
        return () => unsubscribe();
    }, [user]);

    useEffect(() => {
        if (!user) return;
        const q = query(collection(db, "youtubers"), where("userId", "==", user.uid));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const data: NamedItem[] = [];
            snapshot.forEach(doc => data.push({ id: doc.id, name: doc.data().name }));
            setYoutubers(data);
        });
        return () => unsubscribe();
    }, [user]);

    useEffect(() => {
        if (!user) return;
        const q = query(collection(db, "team"), where("userId", "==", user.uid));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const data: NamedItem[] = [];
            snapshot.forEach(doc => data.push({ id: doc.id, name: doc.data().name }));
            setTeamMembers(data);
        });
        return () => unsubscribe();
    }, [user]);

    useEffect(() => {
        if (!user) return;
        const q = query(collection(db, "assignments"), where("userId", "==", user.uid));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const data: CalendarAssignment[] = [];
            snapshot.forEach(doc => {
                const docData = doc.data();
                if (docData.source !== 'mods' && docData.videoId) {
                    data.push({ ...docData, id: doc.id, videoId: docData.videoId });
                }
            });
            setAssignments(data);
        });
        return () => unsubscribe();
    }, [user]);

    useEffect(() => {
        if (!user) return;
        const q = query(collection(db, "youtube_videos"), where("userId", "==", user.uid));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const data: CalendarVideo[] = [];
            snapshot.forEach(doc => data.push({ id: doc.id, ...doc.data() }));
            setVideos(data);
        });
        return () => unsubscribe();
    }, [user]);

    const latestMonth = startOfMonth(today);
    const accountCreatedAt = new Date(user?.metadata.creationTime ?? '');
    const firstMonth = accountCreatedAt <= today ? startOfMonth(accountCreatedAt) : latestMonth;
    const currentDate = clamp(viewedMonth ?? latestMonth, { start: firstMonth, end: latestMonth });
    const selectedDate = pickedDate ?? today;

    function moveMonth(direction: -1 | 1) {
        const nextMonth = addMonths(currentDate, direction);
        if (nextMonth < firstMonth || nextMonth > latestMonth) return;
        setViewedMonth(isSameMonth(nextMonth, latestMonth) ? null : nextMonth);
    }

    const startDate = startOfMonth(currentDate);
    const endDate = endOfMonth(currentDate);

    const startDayOfWeek = getDay(startDate);
    const offset = startDayOfWeek === 0 ? 6 : startDayOfWeek - 1;
    const paddingDays = Array.from({ length: offset }).map((_, i) => `pad-${i}`);

    const daysInMonth = eachDayOfInterval({ start: startDate, end: endDate });
    const weekDays = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cts', 'Paz'];

    const incomeRecords = records.filter(r => r.type !== 'expense');
    const expenseRecords = records.filter(r => r.type === 'expense');

    const currentMonthRecords = records.filter(r => isSameMonth(r.date, currentDate));
    const monthlyIncome = currentMonthRecords.filter(r => r.type === 'income').reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const monthlyExpense = currentMonthRecords.filter(r => r.type === 'expense').reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const allTimeIncome = records.filter(r => r.type === 'income').reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const allTimeExpense = records.filter(r => r.type === 'expense').reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

    // Calculate assigned (sold) videos by filtering assignments that have a valid connected YouTube video
    const validAssignments = assignments.filter(a => videos.some(v => v.id === a.videoId));
    const assignmentToVideo = new Map<string, string>(assignments.map(a => [a.id, a.videoId]));
    
    const monthlyAssignments = validAssignments.filter(a => a.createdAt && isSameMonth(new Date(a.createdAt), currentDate));
    const monthlyAssignedVideos = monthlyAssignments.length;
    const monthlyAssignmentPrices = sumAssignmentPrices(monthlyAssignments);

    const allTimeAssignedVideos = validAssignments.length;

    const selectedDateRecords = records.filter(r => isSameDay(r.date, selectedDate));
    const selectedDateAssignments = validAssignments.filter(a =>
        a.createdAt &&
        isSameDay(new Date(a.createdAt), selectedDate)
    );

    return (
        <div className={styles.container}>
            <div className={styles.headerRow}>
                <div>
                    <h1 className="page-title">Takvim</h1>
                    <p className="page-subtitle" style={{ marginBottom: 0 }}>Geçmiş kayıtlarınızı inceleyin</p>
                </div>
            </div>

            {/* Stats Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '20px' }}>
                <div className={styles.statsGrid2}>
                    <div className="card" style={{ padding: '12px', textAlign: 'center' }}>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-yellow)' }}>{monthlyAssignedVideos}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Bu Ay Satılan Video</div>
                        {monthlyAssignedVideos > 0 && (
                            <div
                                style={{ fontSize: '10px', color: 'var(--text-secondary)', opacity: 0.75, marginTop: '2px' }}
                                title="Bu ay atanan videoların fiyat toplamı (ödenenler dahil, ücretsizler hariç)"
                            >
                                Atama tutarı: {showIncome ? formatUsdCompact(monthlyAssignmentPrices.total) : '****'}
                                {monthlyAssignmentPrices.withoutPrice > 0 && ` · ${monthlyAssignmentPrices.withoutPrice} fiyatsız`}
                            </div>
                        )}
                    </div>
                    <div className="card" style={{ padding: '12px', textAlign: 'center' }}>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-yellow)' }}>{allTimeAssignedVideos}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Genel Satılan Video</div>
                    </div>
                </div>
                
                <div className={styles.statsGrid4}>
                    <div className="card" style={{ padding: '12px', textAlign: 'center' }}>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-green)' }}>{showIncome ? `$${monthlyIncome.toFixed(2)}` : '****'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Bu Ay Gelir</div>
                    </div>
                    <div className="card" style={{ padding: '12px', textAlign: 'center' }}>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-red)' }}>{showIncome ? `$${monthlyExpense.toFixed(2)}` : '****'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Bu Ay Gider</div>
                    </div>
                    <div className="card" style={{ padding: '12px', textAlign: 'center' }}>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-green)' }}>{showIncome ? `$${allTimeIncome.toFixed(2)}` : '****'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Genel Gelir</div>
                    </div>
                    <div className="card" style={{ padding: '12px', textAlign: 'center' }}>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-red)' }}>{showIncome ? `$${allTimeExpense.toFixed(2)}` : '****'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Genel Gider</div>
                    </div>
                </div>
            </div>

            <div className={styles.calendarCard}>
                <div className={styles.monthSelector}>
                    <button type="button" aria-label="Önceki ay" onClick={() => moveMonth(-1)} className={styles.navBtn} disabled={isSameMonth(currentDate, firstMonth)}>
                        <ChevronLeft size={24} />
                    </button>
                    <div className={styles.currentMonth}>
                        {format(currentDate, 'MMMM yyyy', { locale: tr })}
                    </div>
                    <button type="button" aria-label="Sonraki ay" onClick={() => moveMonth(1)} className={styles.navBtn} disabled={isSameMonth(currentDate, latestMonth)}>
                        <ChevronRight size={24} />
                    </button>
                </div>

                <div className={styles.weekDays}>
                    {weekDays.map((day) => (
                        <div key={day} className={styles.weekDay}>
                            {day}
                        </div>
                    ))}
                </div>

                <div className={styles.daysGrid}>
                    {paddingDays.map((pad) => (
                        <div key={pad} className={styles.dayCell}></div>
                    ))}

                    {daysInMonth.map((day) => {
                        const isCurrentMonth = isSameMonth(day, currentDate);
                        const isDayToday = isSameDay(day, today);
                        const isSelected = isSameDay(day, selectedDate);
                        const hasIncome = incomeRecords.some(r => isSameDay(r.date, day));
                        const hasExpense = expenseRecords.some(r => isSameDay(r.date, day));
                        const hasAssignment = assignments.some(a => a.createdAt && isSameDay(new Date(a.createdAt), day));

                        return (
                            <div
                                key={day.toString()}
                                className={`${styles.dayCell} ${!isCurrentMonth ? styles.disabledDay : ''}`}
                                onClick={() => setPickedDate(day)}
                            >
                                <span className={`${styles.dayNumber} ${isDayToday ? styles.today : ''} ${isSelected && !isDayToday ? styles.selected : ''}`}>
                                    {format(day, 'd')}
                                </span>
                                <div className={styles.dayIndicators}>
                                    {hasIncome && <span className={styles.incomeDot} role="img" aria-label="Gelir" title="Gelir" />}
                                    {hasExpense && <span className={styles.expenseDot} role="img" aria-label="Gider" title="Gider" />}
                                    {hasAssignment && <span className={styles.videoDot} role="img" aria-label="Video ataması" title="Video ataması" />}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            <div className={styles.dateDetailsHeader}>
                <h2 className={styles.selectedDateTitle}>
                    {format(selectedDate, 'd MMMM eee', { locale: tr })}
                </h2>
                <button
                    className="btn-secondary"
                    style={{ padding: '8px 16px', fontSize: '13px' }}
                    onClick={() => setIsRecordModalOpen(true)}
                >
                    <Plus size={16} style={{ marginRight: '4px' }} /> Kayıt Ekle
                </button>
            </div>

            {selectedDateRecords.length === 0 && selectedDateAssignments.length === 0 ? (
                <div className={styles.emptyStateCard}>
                    Bu tarihte kayıt bulunmuyor.
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {selectedDateRecords.map((record) => {
                        const isExpense = record.type === 'expense';
                        const personName = isExpense
                            ? teamMembers.find(t => t.id === record.teamMemberId)?.name || 'Bilinmiyor'
                            : youtubers.find(y => y.id === record.youtuberId)?.name || 'Bilinmiyor';

                        return (
                            <div key={record.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                                    <span style={{ fontWeight: 500 }}>{personName}</span>
                                    <span style={{ fontSize: '11px', color: record.type === 'expense' ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                                        {record.type === 'expense' ? 'Gider' : 'Gelir'}
                                    </span>
                                    {record.description ? (
                                        <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px', fontStyle: 'italic' }}>
                                            {record.description}
                                        </span>
                                    ) : null}
                                    {!isExpense && (() => {
                                        const linkedTitles = resolveRecordPaidVideos(record, assignmentToVideo)
                                            .map(link => {
                                                const title = videos.find(v => v.id === link.videoId)?.title || 'Bilinmeyen Video';
                                                return link.coverage === 'partial' ? `${title} (kısmi)` : title;
                                            });
                                        return linkedTitles.length > 0 ? (
                                            <span style={{ fontSize: '11px', color: 'var(--accent-blue)', marginTop: '2px', overflowWrap: 'anywhere' }}>
                                                Videolar: {linkedTitles.join(', ')}
                                            </span>
                                        ) : null;
                                    })()}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <span style={{ fontWeight: 700, color: record.type === 'expense' ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                                        {record.type === 'expense' ? '-' : '+'}${record.amount}
                                    </span>
                                    <button onClick={() => { setEditRecordData({ ...record }); setEditRecordType('record'); }} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}><Edit2 size={14} /></button>
                                    <button onClick={async () => { if (confirm('Bu kaydı silmek istediğinize emin misiniz?')) { await deleteDoc(doc(db, 'records', record.id)); } }} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}><Trash2 size={14} /></button>
                                </div>
                            </div>
                        );
                    })}

                    {selectedDateAssignments.map((assignment) => {
                        const videoInfo = videos.find(v => v.id === assignment.videoId);
                        const catalogVideoUrl = normalizeCustomerVideoUrl(videoInfo?.url);
                        const youtuberName = youtubers.find(y => y.id === assignment.youtuberId)?.name || assignment.name || 'Bilinmiyor';
                        const isFree = isFreeAssignment(assignment);
                        const price = isFree ? null : readAssignmentPrice(assignment.price);

                        return (
                            <div key={assignment.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        <span style={{ fontWeight: 500 }}>{youtuberName}</span>
                                        <span style={{ fontSize: '11px', color: 'var(--accent-blue)' }}>Video Ataması</span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        {isFree ? (
                                            <FreeAssignmentBadge />
                                        ) : price != null ? (
                                            <span style={{ fontWeight: 700, color: 'var(--accent-green)' }}>{formatUsdCompact(price)}</span>
                                        ) : (
                                            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--accent-yellow)' }}>Fiyat yok</span>
                                        )}
                                        <button onClick={() => { setEditRecordData({ ...assignment }); setEditRecordType('assignment'); }} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}><Edit2 size={14} /></button>
                                        <button onClick={async () => {
                                            if (confirm('Bu atamayı silmek istediğinize emin misiniz?')) {
                                                const aId = assignment.id;
                                                try {
                                                    await authenticatedFetch(`/api/assignments/${aId}`, {
                                                        method: 'DELETE'
                                                    });
                                                } catch (err) {
                                                    console.warn('Assignment delete failed:', err);
                                                }
                                            }
                                        }} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}><Trash2 size={14} /></button>
                                    </div>
                                </div>
                                <div style={{ color: 'var(--text-primary)', fontSize: '14px', lineHeight: '1.4' }}>
                                    {videoInfo ? videoInfo.title : 'Bilinmeyen Video'}
                                </div>
                                {catalogVideoUrl && (
                                    <a href={catalogVideoUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '12px', color: 'var(--accent-blue)', display: 'inline-block' }}>
                                        Kanalda İzle
                                    </a>
                                )}
                                {assignment.note && (
                                    <div style={{ fontSize: '13px', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                                        Not: {assignment.note}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {
                (isRecordModalOpen || editRecordData) && (
                    <RecordModal
                        isOpen={true}
                        onClose={() => { setIsRecordModalOpen(false); setEditRecordData(null); setEditRecordType(null); }}
                        initialDate={selectedDate}
                        editData={editRecordData}
                        editType={editRecordType}
                    />
                )
            }
        </div>
    );
}
