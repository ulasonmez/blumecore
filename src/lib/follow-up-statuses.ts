// Follow Ups aşama adları sahip tarafından düzenlenebilir (`statuses`); İngilizce varsayılanlar veya
// Türkçe adlar kullanılabilir. Bu dosya özel anlamı olan aşamaları adlarından tanır ve
// "Ödeme bekleniyor" aşamasına otomatik geçişte hangi takibin taşınacağını seçer. Firebase'e bağımlı değildir.

function normalizeStatusName(name: unknown): string {
    return typeof name === 'string' ? name.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '') : '';
}

const OLD_CUSTOMER_NAMES = new Set(['oldcustomer', 'oldcustomers', 'eskimüşteri', 'eskimüşteriler']);
const PAYMENT_PENDING_NAMES = new Set(['paymentpending', 'ödemebekleniyor', 'ödemebekliyor', 'ödemebeklemede']);

/** "Old Customer" / "Eski Müşteri" aşaması (büyük/küçük harf ve boşluk farkı önemsizdir). */
export function isOldCustomerStatus(name: unknown): boolean {
    return OLD_CUSTOMER_NAMES.has(normalizeStatusName(name));
}

export function isPaymentPendingStatus(name: unknown): boolean {
    return PAYMENT_PENDING_NAMES.has(normalizeStatusName(name));
}

/** Sahibin aşama listesindeki "Payment Pending" / "Ödeme Bekleniyor" aşamasının tam adı; yoksa `null`. */
export function findPaymentPendingStatusName(statuses: { name?: unknown }[]): string | null {
    const match = statuses.find(status => isPaymentPendingStatus(status.name));
    return match && typeof match.name === 'string' ? match.name : null;
}

export interface FollowUpStatusInput {
    id: string;
    status?: unknown;
    lastUpdated?: unknown;
    createdAt?: unknown;
}

function timeOf(followUp: FollowUpStatusInput): number {
    for (const value of [followUp.lastUpdated, followUp.createdAt]) {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
    }
    return 0;
}

/** Kişinin en son güncellenen takibi (eşitlikte kimliğe göre sabit). */
export function latestFollowUp<T extends FollowUpStatusInput>(followUps: T[]): T | null {
    let latest: T | null = null;
    for (const followUp of followUps) {
        if (!latest || timeOf(followUp) > timeOf(latest) ||
            (timeOf(followUp) === timeOf(latest) && followUp.id > latest.id)) {
            latest = followUp;
        }
    }
    return latest;
}

/**
 * Bekleyen ödemesi olan kişinin hangi takibi "Ödeme bekleniyor" aşamasına alınacak:
 * takiplerinden biri zaten o aşamadaysa hiçbiri (`null`), değilse en son güncellenen takip.
 */
export function pickFollowUpForPaymentPending<T extends FollowUpStatusInput>(followUps: T[]): T | null {
    if (followUps.some(followUp => isPaymentPendingStatus(followUp.status))) return null;
    return latestFollowUp(followUps);
}
