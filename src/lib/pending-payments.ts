import type { UnpaidVideoGroup, UnpaidVideoItem } from './unpaid-videos';

export interface PendingPayment {
    id: string;
    youtuberId: string;
    youtuberName: string;
    amount: number;
    description: string;
    /** Opsiyonel: ödeme YouTuber'dan değil bu aracıdan (`team`, `role: 'broker'`) alınacak. */
    brokerId?: string;
}

export interface GroupedPendingPayment {
    youtuberKey: string;
    youtuberId: string;
    youtuberName: string;
    totalAmount: number;
    items: PendingPayment[];
}

export interface PendingPaymentOverviewGroup extends GroupedPendingPayment {
    /** YouTubers sayfasındaki otomatik listeden gelen, bu YouTuber'ın ödenmemiş video atamaları. */
    unpaidVideos: UnpaidVideoItem[];
}

function compareGroups(youtuberNames: Map<string, string>) {
    return (a: GroupedPendingPayment, b: GroupedPendingPayment) => {
        // Removed YouTubers have no current name; their ID still gives them a stable position.
        const aSortKey = youtuberNames.get(a.youtuberId) || a.youtuberKey;
        const bSortKey = youtuberNames.get(b.youtuberId) || b.youtuberKey;
        return aSortKey.localeCompare(bSortKey, 'tr', { sensitivity: 'base' }) ||
            a.youtuberKey.localeCompare(b.youtuberKey);
    };
}

export function groupPendingPayments(
    payments: PendingPayment[],
    youtubers: { id: string; name: string }[]
): GroupedPendingPayment[] {
    const youtuberNames = new Map(youtubers.map(youtuber => [youtuber.id, youtuber.name]));
    const groups = new Map<string, GroupedPendingPayment>();

    for (const payment of payments) {
        const key = payment.youtuberId || payment.youtuberName || 'unknown';
        if (!groups.has(key)) {
            groups.set(key, {
                youtuberKey: key,
                youtuberId: payment.youtuberId,
                youtuberName: youtuberNames.get(payment.youtuberId) || payment.youtuberName || 'Bilinmeyen YouTuber',
                totalAmount: 0,
                items: []
            });
        }
        const group = groups.get(key)!;
        group.totalAmount += payment.amount;
        group.items.push(payment);
    }

    return Array.from(groups.values()).sort(compareGroups(youtuberNames));
}

/**
 * Manuel beklenen ödemeleri YouTuber bazında gruplar ve her gruba o YouTuber'ın otomatik
 * "Ödenmedi" listesindeki videolarını (`unpaidVideos`) ekler. Manuel kayıtlar değişmez;
 * manuel kaydı olmayan fakat ödenmemiş videosu olan YouTuber için de grup açılır.
 */
export function buildPendingPaymentOverview(
    payments: PendingPayment[],
    unpaidGroups: UnpaidVideoGroup[],
    youtubers: { id: string; name: string }[]
): PendingPaymentOverviewGroup[] {
    const youtuberNames = new Map(youtubers.map(youtuber => [youtuber.id, youtuber.name]));
    const groups = new Map<string, PendingPaymentOverviewGroup>(
        groupPendingPayments(payments, youtubers).map(group => [group.youtuberKey, { ...group, unpaidVideos: [] }])
    );

    for (const unpaid of unpaidGroups) {
        if (unpaid.items.length === 0) continue;
        const existing = groups.get(unpaid.youtuberId);
        if (existing) {
            existing.unpaidVideos = unpaid.items;
        } else {
            groups.set(unpaid.youtuberId, {
                youtuberKey: unpaid.youtuberId,
                youtuberId: unpaid.youtuberId,
                youtuberName: youtuberNames.get(unpaid.youtuberId) || unpaid.youtuberName,
                totalAmount: 0,
                items: [],
                unpaidVideos: unpaid.items,
            });
        }
    }

    return Array.from(groups.values()).sort(compareGroups(youtuberNames));
}

export interface PaymentBroker {
    brokerId: string;
    brokerName: string;
}

/**
 * Manuel kaydın aracısı (kayıtta seçilen `brokerId`). Aracı yoksa ödeme YouTuber'ın kendisinden alınır (`null`).
 */
export function resolvePaymentBroker(
    payment: Pick<PendingPayment, 'brokerId'>,
    brokerNames: Map<string, string>
): PaymentBroker | null {
    const brokerId = payment.brokerId || null;
    if (!brokerId) return null;
    return { brokerId, brokerName: brokerNames.get(brokerId) || 'Bilinmeyen aracı' };
}

/** Grup başlığında gösterilecek, tekilleştirilmiş ve Türkçe alfabetik aracı adları. */
export function collectBrokerNames(brokers: (PaymentBroker | { brokerName: string | null } | null)[]): string[] {
    const names = new Set<string>();
    for (const broker of brokers) {
        if (broker?.brokerName) names.add(broker.brokerName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'tr', { sensitivity: 'base' }));
}
