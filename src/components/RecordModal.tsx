'use client';

import { useState, useEffect } from 'react';
import { X, Calendar as CalendarIcon, DollarSign, ArrowDownCircle, ArrowUpCircle, Youtube } from 'lucide-react';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import styles from './CalendarModal.module.css';
import { db } from '@/lib/firebase';
import { collection, query, where, addDoc, onSnapshot, doc, updateDoc, getDocs, getDoc, deleteField } from 'firebase/firestore';
import { useAuth } from '@/lib/auth-context';
import { authenticatedFetch } from '@/lib/api-client';
import { createSearchMatcher } from '@/lib/search';
import { syncFollowUpPaymentPending } from '@/lib/sync-follow-up-payment-status';
import PaymentVideoPicker, { type PayableVideo } from './PaymentVideoLinks';
import { guessPriceFromNote, isFreeAssignment, parsePriceInput, readAssignmentPrice, suggestedAmount } from '@/lib/assignment-price';
import {
    buildVideoPaymentMap,
    convertLegacyLinks,
    mergePaidVideos,
    readLegacyPaidAssignments,
    readPaidVideos,
    type LegacyPaidAssignmentLink,
    type PaidVideoLink,
    type PaymentRecordLike,
} from '@/lib/payment-links';

export interface RecordEditData {
    id?: string;
    youtuberId?: string;
    videoId?: string;
    brokerId?: string;
    note?: string;
    teamMemberId?: string;
    amount?: number | string;
    description?: string;
    type?: 'income' | 'expense' | 'video';
    paidVideos?: unknown;
    paidAssignments?: unknown;
    [key: string]: unknown;
}

interface RecordModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialDate?: Date;
    editData?: RecordEditData | null;
    editType?: 'record' | 'assignment' | null;
}

interface SelectOption {
    id: string;
    name: string;
}

interface VideoOption {
    id: string;
    title: string;
    url: string;
    createdAt?: number;
}

export default function RecordModal({ isOpen, onClose, initialDate = new Date(), editData = null, editType = null }: RecordModalProps) {
    const { user } = useAuth();
    const [amount, setAmount] = useState('');
    // Video atamasının satış fiyatı (dolar); `assignments.price` alanına yazılır.
    const [videoPrice, setVideoPrice] = useState('');
    const [priceError, setPriceError] = useState('');
    // Bedava verilen atama: fiyat yazılmaz, ödeme beklenmez (`assignments.isFree`).
    const [isFreeVideo, setIsFreeVideo] = useState(false);
    const [description, setDescription] = useState('');
    const [recordType, setRecordType] = useState<'income' | 'expense' | 'video'>('income');
    const [selectedId, setSelectedId] = useState('');
    const [selectedVideoId, setSelectedVideoId] = useState('');
    const [youtubers, setYoutubers] = useState<SelectOption[]>([]);
    const [teamMembers, setTeamMembers] = useState<SelectOption[]>([]);
    const [brokers, setBrokers] = useState<SelectOption[]>([]);
    const [videos, setVideos] = useState<VideoOption[]>([]);
    const [selectedBrokerId, setSelectedBrokerId] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    // New states for searchable video dropdown
    const [isVideoDropdownOpen, setIsVideoDropdownOpen] = useState(false);
    const [videoSearchTerm, setVideoSearchTerm] = useState('');

    // New states for searchable person dropdown
    const [isPersonDropdownOpen, setIsPersonDropdownOpen] = useState(false);
    const [personSearchTerm, setPersonSearchTerm] = useState('');

    // Connected mods state
    const [connectedMods, setConnectedMods] = useState<{ id: string; modKey: string; displayName: string }[]>([]);
    const [autoGrantModAccess, setAutoGrantModAccess] = useState(true);

    // Ödemeye bağlı videolar (yalnızca gelir kayıtları)
    const [paidLinks, setPaidLinks] = useState<PaidVideoLink[]>([]);
    // Eski atama bazlı bağlantılar; atamalar yüklenince videoya çevrilip seçime katılır, kayıtta paidVideos'a taşınır.
    const [legacyLinks, setLegacyLinks] = useState<LegacyPaidAssignmentLink[]>([]);
    const [youtuberAssignments, setYoutuberAssignments] = useState<{ id: string; videoId: string; createdAt?: number }[]>([]);
    const [youtuberRecords, setYoutuberRecords] = useState<PaymentRecordLike[]>([]);

    useEffect(() => {
        if (!isOpen || !user || recordType !== 'income' || !selectedId) return;
        const unsubAssignments = onSnapshot(
            query(collection(db, "assignments"), where("userId", "==", user.uid), where("youtuberId", "==", selectedId)),
            (snapshot) => {
                const data: { id: string; videoId: string; createdAt?: number }[] = [];
                snapshot.forEach(d => {
                    const a = d.data();
                    if (a.source !== 'mods' && a.videoId) data.push({ id: d.id, videoId: a.videoId, createdAt: a.createdAt });
                });
                data.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                setYoutuberAssignments(data);
            }
        );
        const unsubRecords = onSnapshot(
            query(collection(db, "records"), where("userId", "==", user.uid), where("youtuberId", "==", selectedId)),
            (snapshot) => {
                const data: PaymentRecordLike[] = [];
                snapshot.forEach(d => data.push({ id: d.id, type: d.data().type, paidVideos: d.data().paidVideos, paidAssignments: d.data().paidAssignments }));
                setYoutuberRecords(data);
            }
        );
        return () => {
            unsubAssignments();
            unsubRecords();
            setYoutuberAssignments([]);
            setYoutuberRecords([]);
        };
    }, [isOpen, user, recordType, selectedId]);

    useEffect(() => {
        if (!selectedVideoId || !user) return;
        let active = true;
        const qLinks = query(
            collection(db, "video_mod_projects"),
            where("videoId", "==", selectedVideoId),
            where("userId", "==", user.uid)
        );
        getDocs(qLinks).then(async (snap) => {
            const list: { id: string; modKey: string; displayName: string }[] = [];
            for (const lDoc of snap.docs) {
                const mSnap = await getDoc(doc(db, "mod_projects", lDoc.data().modProjectId));
                if (mSnap.exists()) {
                    const mData = mSnap.data();
                    list.push({ id: mSnap.id, modKey: mData.modKey, displayName: mData.displayName });
                }
            }
            if (active) setConnectedMods(list);
        }).catch(() => {
            if (active) setConnectedMods([]);
        });
        return () => {
            active = false;
            setConnectedMods([]);
        };
    }, [selectedVideoId, user]);

    useEffect(() => {
        if (!isOpen || !user) return;

        const qYt = query(collection(db, "youtubers"), where("userId", "==", user.uid));
        const unsubYt = onSnapshot(qYt, (snapshot) => {
            const data: SelectOption[] = [];
            snapshot.forEach(doc => data.push({ id: doc.id, name: doc.data().name }));
            setYoutubers(data);
        });

        const qTeam = query(collection(db, "team"), where("userId", "==", user.uid));
        const unsubTeam = onSnapshot(qTeam, (snapshot) => {
            const membersData: SelectOption[] = [];
            const brokersData: SelectOption[] = [];

            snapshot.forEach(doc => {
                const docData = doc.data();
                const item = { id: doc.id, name: docData.name };
                if (docData.role === 'broker') {
                    brokersData.push(item);
                } else {
                    membersData.push(item);
                }
            });

            setTeamMembers(membersData);
            setBrokers(brokersData);
        });

        const qVideos = query(collection(db, "youtube_videos"), where("userId", "==", user.uid));
        const unsubVideos = onSnapshot(qVideos, (snapshot) => {
            const data: VideoOption[] = [];
            snapshot.forEach(doc => data.push({ id: doc.id, ...doc.data() } as VideoOption));
            data.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            setVideos(data as VideoOption[]);
        });

        return () => { unsubYt(); unsubTeam(); unsubVideos(); };
    }, [isOpen, user]);

    useEffect(() => {
        if (editData) {
            if (editType === 'assignment') {
                setRecordType('video');
                setSelectedId(editData.youtuberId || '');
                setSelectedVideoId(editData.videoId || '');
                setSelectedBrokerId(editData.brokerId || '');
                setDescription(editData.note || '');
                const storedPrice = readAssignmentPrice(editData.price);
                setVideoPrice(storedPrice !== null ? String(storedPrice) : '');
                setIsFreeVideo(isFreeAssignment({ isFree: editData.isFree }));
            } else {
                setRecordType(editData.type || 'income');
                setSelectedId(editData.youtuberId || editData.teamMemberId || '');
                setSelectedBrokerId(editData.brokerId || '');
                setAmount(editData.amount?.toString() || '');
                setDescription(editData.description || '');
                setPaidLinks(readPaidVideos(editData.paidVideos));
                setLegacyLinks(readLegacyPaidAssignments(editData.paidAssignments));
            }
        } else {
            setAmount('');
            setVideoPrice('');
            setIsFreeVideo(false);
            setDescription('');
            setRecordType('income');
            setSelectedId('');
            setSelectedVideoId('');
            setSelectedBrokerId('');
            setVideoSearchTerm('');
            setIsVideoDropdownOpen(false);
            setPaidLinks([]);
            setLegacyLinks([]);
        }
    }, [editData, editType, isOpen]);

    // Reset selectedId, selectedVideoId, and UI states when switching record type
    useEffect(() => {
        if (!editData) {
            setSelectedId('');
            setSelectedVideoId('');
            setSelectedBrokerId('');
            setVideoSearchTerm('');
            setIsVideoDropdownOpen(false);
            setPersonSearchTerm('');
            setIsPersonDropdownOpen(false);
            setPaidLinks([]);
            setLegacyLinks([]);
        }
    }, [recordType, editData]);

    if (!isOpen) return null;

    const currentOptions = (recordType === 'income' || recordType === 'video') ? youtubers : teamMembers;
    const categoryLabel = (recordType === 'income' || recordType === 'video') ? 'YouTuber' : 'Ekip Üyesi';
    const matchesPersonSearch = createSearchMatcher(personSearchTerm);
    const matchesVideoSearch = createSearchMatcher(videoSearchTerm);
    const filteredPeople = isPersonDropdownOpen ? currentOptions.filter(opt => matchesPersonSearch(opt.name)) : [];
    const filteredVideos = isVideoDropdownOpen ? videos.filter(video => matchesVideoSearch(video.title)) : [];
    const assignmentToVideo = new Map(youtuberAssignments.map(a => [a.id, a.videoId]));
    const effectivePaidLinks = mergePaidVideos(paidLinks, convertLegacyLinks(legacyLinks, assignmentToVideo));
    const latestAssignedAt = new Map<string, number | null>();
    for (const a of youtuberAssignments) {
        const previous = latestAssignedAt.get(a.videoId);
        const at = a.createdAt ?? null;
        if (previous === undefined || (at !== null && (previous === null || at > previous))) latestAssignedAt.set(a.videoId, at);
    }
    const payableVideos: PayableVideo[] = [
        ...videos.filter(v => latestAssignedAt.has(v.id))
            .sort((a, b) => (latestAssignedAt.get(b.id) || 0) - (latestAssignedAt.get(a.id) || 0)),
        ...videos.filter(v => !latestAssignedAt.has(v.id)),
    ].map(v => ({ id: v.id, title: v.title || 'İsimsiz video', assignedAt: latestAssignedAt.get(v.id) }));
    const otherPayments = buildVideoPaymentMap(youtuberRecords, assignmentToVideo, editType === 'record' ? editData?.id : undefined);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        // For video, amount is not needed. For others, amount is required.
        if (!selectedId || !user) return;
        if (recordType !== 'video' && !amount) return;
        if (recordType === 'video' && !selectedVideoId) return;

        setIsSaving(true);
        try {
            if (recordType === 'video') {
                const selectedYoutuber = youtubers.find(y => y.id === selectedId);
                if (selectedYoutuber) {
                    const parsedPrice = isFreeVideo ? null : parsePriceInput(videoPrice);
                    if (parsedPrice === 'invalid') {
                        setPriceError('Fiyat 0\'dan büyük bir sayı olmalı (ör. 40 veya 40.5).');
                        return;
                    }
                    setPriceError('');
                    const data = {
                        videoId: selectedVideoId,
                        youtuberId: selectedId,
                        name: selectedYoutuber.name,
                        note: description.trim(),
                        brokerId: selectedBrokerId || null
                    };
                    let assignmentId = editData?.id;
                    if (editData?.id && editType === 'assignment') {
                        await updateDoc(doc(db, "assignments", editData.id), {
                            ...data,
                            price: parsedPrice ?? deleteField(),
                            isFree: isFreeVideo ? true : deleteField()
                        });
                    } else {
                        const newDoc = await addDoc(collection(db, "assignments"), {
                            ...data,
                            ...(parsedPrice !== null ? { price: parsedPrice } : {}),
                            ...(isFreeVideo ? { isFree: true } : {}),
                            delivered: false,
                            userId: user.uid,
                            createdAt: initialDate.getTime(),
                            source: 'calendar'
                        });
                        assignmentId = newDoc.id;
                    }

                    // Automatic mod access grant and sync
                    if (autoGrantModAccess && connectedMods.length > 0) {
                        try {
                            await authenticatedFetch(`/api/videos/${selectedVideoId}/assign-access`, {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json'
                                },
                                body: JSON.stringify({
                                    youtuberId: selectedId,
                                    sourceVideoAssignmentId: assignmentId
                                })
                            });
                        } catch (err) {
                            console.warn('Failed to auto-grant mod access:', err);
                        }
                    }
                }
            } else {
                const recordData: Record<string, unknown> = {
                    type: recordType,
                    amount: parseFloat(amount),
                    description: description.trim(),
                };

                const isUpdate = Boolean(editData?.id && editType === 'record');
                if (recordType === 'income') {
                    recordData.youtuberId = selectedId;
                    recordData.brokerId = selectedBrokerId || null;
                    recordData.teamMemberId = null; // Clear if switching
                    const catalogIds = new Set(videos.map(v => v.id));
                    recordData.paidVideos = effectivePaidLinks.filter(link => catalogIds.has(link.videoId));
                    if (isUpdate) recordData.paidAssignments = deleteField();
                } else {
                    recordData.teamMemberId = selectedId;
                    recordData.youtuberId = null; // Clear if switching
                    recordData.brokerId = null; // Clear if switching
                    if (isUpdate) {
                        recordData.paidVideos = deleteField();
                        recordData.paidAssignments = deleteField();
                    }
                }

                if (isUpdate && editData?.id) {
                    await updateDoc(doc(db, "records", editData.id), recordData);
                } else {
                    recordData.userId = user.uid;
                    recordData.date = initialDate;
                    recordData.createdAt = new Date();
                    await addDoc(collection(db, "records"), recordData);
                }
            }

            // Mod gönderimi (video ataması) veya ödeme sonrası bekleyen ödeme kalıyorsa takibi
            // "Ödeme bekleniyor" aşamasına al. Kayıt zaten yazıldığı için hata kaydı engellemez.
            if (recordType === 'video' || recordType === 'income') {
                try {
                    await syncFollowUpPaymentPending(user.uid, selectedId);
                } catch (syncError) {
                    console.warn('Follow-up payment status sync failed:', syncError);
                }
            }

            onClose();
        } catch (error) {
            console.error("Error adding/updating record:", error);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className={styles.overlay} onClick={onClose}>
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div className={styles.header}>
                    <h2 className={styles.title}>{editData ? 'Kaydı Düzenle' : 'Kayıt Ekle'}</h2>
                    <button className={styles.closeBtn} onClick={onClose}>
                        <X size={24} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--text-secondary)' }}>
                        <CalendarIcon size={20} />
                        <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--text-primary)' }}>
                            {format(initialDate, 'd MMMM yyyy, eeee', { locale: tr })}
                        </span>
                    </div>

                    {/* Income/Expense/Video Toggle */}
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                            type="button"
                            onClick={() => setRecordType('income')}
                            style={{
                                flex: 1,
                                padding: '10px 4px',
                                borderRadius: '8px',
                                border: `1px solid ${recordType === 'income' ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                                backgroundColor: recordType === 'income' ? 'rgba(181, 228, 208, 0.15)' : 'var(--bg-color)',
                                color: recordType === 'income' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                fontWeight: 500,
                                fontSize: '13px',
                                cursor: 'pointer',
                            }}
                            disabled={editType === 'assignment'} // Don't allow changing type to income if editing an assignment
                        >
                            <ArrowDownCircle size={16} /> Gelir
                        </button>
                        <button
                            type="button"
                            onClick={() => setRecordType('expense')}
                            style={{
                                flex: 1,
                                padding: '10px 4px',
                                borderRadius: '8px',
                                border: `1px solid ${recordType === 'expense' ? 'var(--accent-red)' : 'var(--border-color)'}`,
                                backgroundColor: recordType === 'expense' ? 'rgba(239, 68, 68, 0.15)' : 'var(--bg-color)',
                                color: recordType === 'expense' ? 'var(--accent-red)' : 'var(--text-secondary)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                fontWeight: 500,
                                fontSize: '13px',
                                cursor: 'pointer',
                            }}
                            disabled={editType === 'assignment'} // Don't allow changing type to expense if editing an assignment
                        >
                            <ArrowUpCircle size={16} /> Gider
                        </button>
                        <button
                            type="button"
                            onClick={() => setRecordType('video')}
                            style={{
                                flex: 1,
                                padding: '10px 4px',
                                borderRadius: '8px',
                                border: `1px solid ${recordType === 'video' ? 'var(--accent-blue)' : 'var(--border-color)'}`,
                                backgroundColor: recordType === 'video' ? 'rgba(59, 130, 246, 0.15)' : 'var(--bg-color)',
                                color: recordType === 'video' ? 'var(--accent-blue)' : 'var(--text-secondary)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                fontWeight: 500,
                                fontSize: '13px',
                                cursor: 'pointer',
                            }}
                            disabled={editType === 'record'} // Don't allow changing type to video if editing a record
                        >
                            <Youtube size={16} /> Video
                        </button>
                    </div>

                    <div>
                        <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                            {categoryLabel} <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic', fontSize: '11px' }}>(gerekli)</span>
                        </label>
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
                                    placeholder={`${categoryLabel} ara veya seç...`}
                                    value={isPersonDropdownOpen ? personSearchTerm : (currentOptions.find(opt => opt.id === selectedId)?.name || '')}
                                    onChange={(e) => {
                                        setPersonSearchTerm(e.target.value);
                                        setIsPersonDropdownOpen(true);
                                        if (!e.target.value) {
                                            setSelectedId('');
                                            setPaidLinks([]);
                                            setLegacyLinks([]);
                                        }
                                    }}
                                    onFocus={() => setIsPersonDropdownOpen(true)}
                                    style={{
                                        width: '100%',
                                        padding: '12px',
                                        backgroundColor: 'transparent',
                                        border: 'none',
                                        color: 'var(--text-primary)',
                                        fontSize: '14px',
                                        outline: 'none',
                                        cursor: 'text'
                                    }}
                                />

                                {isPersonDropdownOpen && (
                                    <>
                                        <div
                                            style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9 }}
                                            onClick={() => {
                                                setIsPersonDropdownOpen(false);
                                                setPersonSearchTerm('');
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
                                            {filteredPeople.length === 0 ? (
                                                <div style={{ padding: '12px', color: 'var(--text-secondary)', fontSize: '13px', textAlign: 'center' }}>
                                                    Aramanıza uygun sonuç bulunamadı.
                                                </div>
                                            ) : (
                                                filteredPeople.map(opt => (
                                                    <div
                                                        key={opt.id}
                                                        onClick={() => {
                                                            if (opt.id !== selectedId) { setPaidLinks([]); setLegacyLinks([]); }
                                                            setSelectedId(opt.id);
                                                            setIsPersonDropdownOpen(false);
                                                            setPersonSearchTerm('');
                                                        }}
                                                        style={{
                                                            padding: '10px 12px',
                                                            cursor: 'pointer',
                                                            fontSize: '13px',
                                                            color: selectedId === opt.id ? 'var(--accent-primary)' : 'var(--text-primary)',
                                                            backgroundColor: selectedId === opt.id ? 'rgba(181, 228, 208, 0.1)' : 'transparent',
                                                            borderBottom: '1px solid var(--border-color)',
                                                            whiteSpace: 'nowrap',
                                                            overflow: 'hidden',
                                                            textOverflow: 'ellipsis'
                                                        }}
                                                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-color)'}
                                                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = selectedId === opt.id ? 'rgba(181, 228, 208, 0.1)' : 'transparent'}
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
                        {currentOptions.length === 0 && (
                            <div style={{ fontSize: '12px', color: 'var(--accent-red)', marginTop: '4px' }}>
                                {recordType === 'income'
                                    ? 'Önce YouTubers sayfasından YouTuber eklemelisiniz.'
                                    : 'Önce Team sayfasından ekip üyesi eklemelisiniz.'
                                }
                            </div>
                        )}
                    </div>

                    {recordType === 'video' && (
                        <div>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                                Video Seç <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic', fontSize: '11px' }}>(gerekli)</span>
                            </label>
                            <div style={{ position: 'relative' }}>
                                <div style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-secondary)', zIndex: 1 }}>
                                    <Youtube size={18} />
                                </div>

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
                                        placeholder="Video ara veya seç..."
                                        value={isVideoDropdownOpen ? videoSearchTerm : (videos.find(v => v.id === selectedVideoId)?.title || '')}
                                        onChange={(e) => {
                                            setVideoSearchTerm(e.target.value);
                                            setIsVideoDropdownOpen(true);
                                            if (!e.target.value) {
                                                setSelectedVideoId('');
                                            }
                                        }}
                                        onFocus={() => setIsVideoDropdownOpen(true)}
                                        style={{
                                            width: '100%',
                                            padding: '12px 12px 12px 38px',
                                            backgroundColor: 'transparent',
                                            border: 'none',
                                            color: 'var(--text-primary)',
                                            fontSize: '14px',
                                            outline: 'none',
                                            cursor: 'text'
                                        }}
                                    />

                                    {isVideoDropdownOpen && (
                                        <>
                                            <div
                                                style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9 }}
                                                onClick={() => {
                                                    setIsVideoDropdownOpen(false);
                                                    setVideoSearchTerm('');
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
                                                {filteredVideos.length === 0 ? (
                                                    <div style={{ padding: '12px', color: 'var(--text-secondary)', fontSize: '13px', textAlign: 'center' }}>
                                                        Aramanıza uygun video bulunamadı.
                                                    </div>
                                                ) : (
                                                    filteredVideos.map(v => (
                                                        <div
                                                            key={v.id}
                                                            onClick={() => {
                                                                setSelectedVideoId(v.id);
                                                                setIsVideoDropdownOpen(false);
                                                                setVideoSearchTerm('');
                                                            }}
                                                            style={{
                                                                padding: '10px 12px',
                                                                cursor: 'pointer',
                                                                fontSize: '13px',
                                                                color: selectedVideoId === v.id ? 'var(--accent-primary)' : 'var(--text-primary)',
                                                                backgroundColor: selectedVideoId === v.id ? 'rgba(181, 228, 208, 0.1)' : 'transparent',
                                                                borderBottom: '1px solid var(--border-color)',
                                                                whiteSpace: 'nowrap',
                                                                overflow: 'hidden',
                                                                textOverflow: 'ellipsis'
                                                            }}
                                                            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-color)'}
                                                            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = selectedVideoId === v.id ? 'rgba(181, 228, 208, 0.1)' : 'transparent'}
                                                        >
                                                            {v.title}
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>

                            {connectedMods.length > 0 && (
                                <div style={{
                                    backgroundColor: 'rgba(181, 228, 208, 0.08)',
                                    border: '1px solid rgba(181, 228, 208, 0.25)',
                                    borderRadius: '8px',
                                    padding: '12px',
                                    marginTop: '12px'
                                }}>
                                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                                        Bu video şu modlara bağlı:
                                    </div>
                                    <ul style={{ paddingLeft: '18px', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                                        {connectedMods.map(m => (
                                            <li key={m.id}><strong>{m.displayName}</strong> ({m.modKey})</li>
                                        ))}
                                    </ul>
                                    <p style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '8px', lineHeight: 1.4 }}>
                                        Atama tamamlandığında YouTuber’ın aktif Minecraft oyuncularına otomatik olarak mod erişimi verilecek.
                                    </p>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={autoGrantModAccess}
                                            onChange={(e) => setAutoGrantModAccess(e.target.checked)}
                                        />
                                        <span>Minecraft mod erişimini otomatik tanımla</span>
                                    </label>
                                </div>
                            )}
                        </div>
                    )}

                    {recordType === 'video' && (() => {
                        const noteSuggestion = isFreeVideo || videoPrice.trim() ? null : suggestedAmount(guessPriceFromNote(description));
                        return (
                            <div>
                                <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                                    Fiyat ($) <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic', fontSize: '11px' }}>(beklenen ödemede kullanılır)</span>
                                </label>
                                <div style={{ position: 'relative' }}>
                                    <div style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }}>
                                        <DollarSign size={18} />
                                    </div>
                                    <input
                                        type="number"
                                        placeholder="Örn: 40"
                                        value={videoPrice}
                                        onChange={(e) => { setVideoPrice(e.target.value); setPriceError(''); }}
                                        disabled={isFreeVideo}
                                        style={{ width: '100%', backgroundColor: 'var(--bg-card)', border: `1px solid ${priceError ? 'var(--accent-red)' : 'var(--border-color)'}`, color: 'var(--text-primary)', padding: '12px 12px 12px 38px', borderRadius: '8px', outline: 'none' }}
                                        min="0"
                                        step="0.01"
                                        aria-label="Video fiyatı (dolar)"
                                    />
                                </div>
                                {noteSuggestion !== null && (
                                    <button
                                        type="button"
                                        onClick={() => setVideoPrice(String(noteSuggestion))}
                                        style={{ marginTop: '6px', background: 'none', border: 'none', padding: 0, color: 'var(--accent-primary)', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}
                                    >
                                        Açıklamadaki ${noteSuggestion} fiyatını kullan
                                    </button>
                                )}
                                {priceError && <div role="alert" style={{ marginTop: '6px', color: 'var(--accent-red)', fontSize: '12px' }}>{priceError}</div>}
                                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                    <input
                                        type="checkbox"
                                        checked={isFreeVideo}
                                        onChange={(e) => { setIsFreeVideo(e.target.checked); if (e.target.checked) { setVideoPrice(''); setPriceError(''); } }}
                                        style={{ width: '16px', height: '16px', padding: 0 }}
                                    />
                                    Ücretsiz (bedava verildi, ödeme beklenmiyor)
                                </label>
                            </div>
                        );
                    })()}

                    {recordType !== 'video' && (
                        <div>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                                Miktar ($)
                            </label>
                            <div style={{ position: 'relative' }}>
                                <div style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }}>
                                    <DollarSign size={18} />
                                </div>
                                <input
                                    type="number"
                                    placeholder="Örn: 150"
                                    value={amount}
                                    onChange={(e) => setAmount(e.target.value)}
                                    style={{ width: '100%', paddingLeft: '38px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', padding: '12px 12px 12px 38px', borderRadius: '8px', outline: 'none' }}
                                    required={recordType as string !== 'video'}
                                    min="0"
                                    step="0.01"
                                />
                            </div>
                        </div>
                    )}

                    {recordType === 'income' && selectedId && (
                        <div>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                                Bu ödemenin kapsadığı videolar <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic', fontSize: '11px' }}>(isteğe bağlı, birden fazla seçilebilir)</span>
                            </label>
                            <PaymentVideoPicker
                                videos={payableVideos}
                                otherPayments={otherPayments}
                                value={effectivePaidLinks}
                                onChange={(links) => { setPaidLinks(links); setLegacyLinks([]); }}
                                disabled={isSaving}
                            />
                        </div>
                    )}

                    {(recordType === 'income' || recordType === 'video') && (
                        <div>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                                Aracı <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic', fontSize: '11px' }}>(isteğe bağlı)</span>
                            </label>
                            <select
                                value={selectedBrokerId}
                                onChange={(e) => setSelectedBrokerId(e.target.value)}
                                style={{
                                    width: '100%',
                                    padding: '12px',
                                    borderRadius: '8px',
                                    backgroundColor: 'var(--bg-color)',
                                    border: '1px solid var(--border-color)',
                                    color: 'var(--text-primary)',
                                    fontSize: '14px',
                                    outline: 'none'
                                }}
                            >
                                <option value="">Aracı seçilmedi</option>
                                {brokers.map(opt => (
                                    <option key={opt.id} value={opt.id}>{opt.name}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div>
                        <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                            Açıklama <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic', fontSize: '11px' }}>(isteğe bağlı)</span>
                        </label>
                        <textarea
                            placeholder="Örn: Sponsorluk ödemesi, AdSense geliri..."
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            rows={2}
                            style={{
                                width: '100%',
                                padding: '12px',
                                backgroundColor: 'var(--bg-card)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                                borderRadius: '8px',
                                outline: 'none',
                                resize: 'none',
                                fontSize: '14px',
                                fontFamily: 'inherit',
                                lineHeight: '1.5',
                                boxSizing: 'border-box',
                            }}
                        />
                    </div>

                    <button
                        type="submit"
                        className="btn-primary"
                        style={{ width: '100%', marginTop: '8px' }}
                        disabled={isSaving || currentOptions.length === 0 || (recordType as string === 'video' && !selectedVideoId)}
                    >
                        {isSaving ? 'Kaydediliyor...' : 'Kaydet'}
                    </button>
                </form>
            </div>
        </div>
    );
}
