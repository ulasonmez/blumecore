// Otomatik "Beklenen Ödemeler" listesi (YouTubers sayfası ve Follow Ups aynı hesabı kullanır).
// Her YouTuber'ın video atamalarını, ödeme durumu YouTuber detayındaki Videolar sekmesiyle aynı
// (`buildVideoPaymentMap`) kuralla hesaplanarak yalnızca "Ödenmedi" olanlarıyla gruplar.
// Kısmi ödenenler, ücretsiz atamalar ve katalogda olmayan videolar listeye girmez.
// Tutarlar atamanın `price` alanından gelir; fiyatsız atama toplamı eksik bırakır ve ayrıca sayılır.

import { isFreeAssignment, readAssignmentPrice } from './assignment-price';
import { buildPaymentMapsByYoutuber, getYoutuberVideoPaymentStatus, type PaymentRecordLike } from './payment-links';

export interface UnpaidAssignmentInput {
    id: string;
    youtuberId?: unknown;
    videoId?: unknown;
    name?: unknown;
    note?: unknown;
    source?: unknown;
    createdAt?: unknown;
    brokerId?: unknown;
    isFree?: unknown;
    price?: unknown;
}

export interface UnpaidRecordInput extends PaymentRecordLike {
    youtuberId?: unknown;
}

export interface UnpaidVideoItem {
    assignmentId: string;
    videoId: string;
    videoTitle: string;
    note: string;
    createdAt: number | null;
    /** Satış bir aracı üzerinden yapıldıysa ödeme ondan alınır. */
    brokerId: string | null;
    brokerName: string | null;
    /** Atamanın dolar fiyatı (`assignments.price`); girilmemişse `null`. */
    price: number | null;
}

export interface UnpaidVideoGroup {
    youtuberKey: string;
    youtuberId: string;
    youtuberName: string;
    items: UnpaidVideoItem[];
    /** Fiyatı girilmiş ödenmemiş videoların toplamı (dolar). */
    totalAmount: number;
    /** Fiyatı girilmemiş ödenmemiş video sayısı; toplam bunlar kadar eksiktir. */
    unpricedCount: number;
}

export interface UnpaidVideoTotals {
    videoCount: number;
    youtuberCount: number;
    totalAmount: number;
    unpricedCount: number;
}

function asText(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

export function buildUnpaidVideoGroups(
    assignments: UnpaidAssignmentInput[],
    records: UnpaidRecordInput[],
    videos: { id: string; title?: unknown }[],
    youtubers: { id: string; name: string }[],
    brokers: { id: string; name: string }[] = [],
): UnpaidVideoGroup[] {
    const brokerNames = new Map(brokers.map(broker => [broker.id, broker.name]));
    const videoTitles = new Map(videos.map(video => [video.id, asText(video.title) || 'İsimsiz Video']));
    const youtuberNames = new Map(youtubers.map(youtuber => [youtuber.id, youtuber.name]));

    // YouTuber detayındaki Videolar sekmesiyle aynı kapsam: mod kaynaklı ve videosuz atamalar sayılmaz.
    // Ücretsiz işaretlenen atamalardan ödeme beklenmez.
    const validAssignments = assignments.filter(assignment =>
        assignment.source !== 'mods' &&
        !isFreeAssignment(assignment) &&
        typeof assignment.videoId === 'string' && videoTitles.has(assignment.videoId) &&
        typeof assignment.youtuberId === 'string' && assignment.youtuberId !== ''
    );
    const assignmentToVideo = new Map(validAssignments.map(a => [a.id, a.videoId as string]));

    const paymentMaps = buildPaymentMapsByYoutuber(records, assignmentToVideo);
    const groups = new Map<string, UnpaidVideoGroup>();

    for (const assignment of validAssignments) {
        const youtuberId = assignment.youtuberId as string;
        const videoId = assignment.videoId as string;
        if (getYoutuberVideoPaymentStatus(paymentMaps, youtuberId, videoId) !== 'unpaid') continue;

        if (!groups.has(youtuberId)) {
            groups.set(youtuberId, {
                youtuberKey: youtuberId,
                youtuberId,
                youtuberName: youtuberNames.get(youtuberId) || asText(assignment.name) || 'Bilinmeyen YouTuber',
                items: [],
                totalAmount: 0,
                unpricedCount: 0,
            });
        }
        const brokerId = typeof assignment.brokerId === 'string' && assignment.brokerId ? assignment.brokerId : null;
        groups.get(youtuberId)!.items.push({
            assignmentId: assignment.id,
            videoId,
            videoTitle: videoTitles.get(videoId)!,
            note: asText(assignment.note).trim(),
            createdAt: typeof assignment.createdAt === 'number' && Number.isFinite(assignment.createdAt) ? assignment.createdAt : null,
            brokerId,
            brokerName: brokerId ? (brokerNames.get(brokerId) || 'Bilinmeyen aracı') : null,
            price: readAssignmentPrice(assignment.price),
        });
    }

    for (const group of groups.values()) {
        let total = 0;
        for (const item of group.items) {
            if (item.price === null) group.unpricedCount++;
            else total += item.price;
        }
        group.totalAmount = Math.round(total * 100) / 100;
        group.items.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0) || a.assignmentId.localeCompare(b.assignmentId));
    }

    // Türkçe alfabetik isim, eşitlikte kimlik.
    return Array.from(groups.values()).sort((a, b) =>
        a.youtuberName.localeCompare(b.youtuberName, 'tr', { sensitivity: 'base' }) ||
        a.youtuberKey.localeCompare(b.youtuberKey)
    );
}

export function summarizeUnpaidVideoGroups(groups: UnpaidVideoGroup[]): UnpaidVideoTotals {
    let videoCount = 0;
    let total = 0;
    let unpricedCount = 0;
    for (const group of groups) {
        videoCount += group.items.length;
        total += group.totalAmount;
        unpricedCount += group.unpricedCount;
    }
    return { videoCount, youtuberCount: groups.length, totalAmount: Math.round(total * 100) / 100, unpricedCount };
}

/** Dolar tutarı, eski manuel listedeki gibi iki ondalıkla (`$40.00`, `$42.50`). */
export function formatUsd(amount: number): string {
    return `$${amount.toFixed(2)}`;
}

/** Kısa dolar gösterimi: tam sayıda küsurat yazılmaz (`$40`), kuruş varsa korunur (`$42.50`). */
export function formatUsdCompact(amount: number): string {
    const rounded = Math.round(amount * 100) / 100;
    return Number.isInteger(rounded) ? `$${rounded}` : `$${rounded.toFixed(2)}`;
}

/** Grup başlığında gösterilecek, tekilleştirilmiş ve Türkçe alfabetik aracı adları. */
export function collectBrokerNames(items: { brokerName: string | null }[]): string[] {
    const names = new Set<string>();
    for (const item of items) {
        if (item.brokerName) names.add(item.brokerName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'tr', { sensitivity: 'base' }));
}
