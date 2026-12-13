// Video detayındaki atama fiyatları ve videodan kazanılan tutar.
// Ödeme durumu YouTuber detayındaki Videolar sekmesiyle aynı kuraldır (`buildPaymentMapsByYoutuber`).
// Kazanılan tutar, durumu "Ödendi" olan (tam ödemeye bağlanmış) atamaların fiyat toplamıdır; ödeme kaydının
// tutarı birden fazla videoyu kapsayabildiği için kayıt tutarı videoya bölünmez. Firebase'e bağımlı değildir.

import { isFreeAssignment, readAssignmentPrice } from './assignment-price';
import { buildPaymentMapsByYoutuber, getYoutuberVideoPaymentStatus, type PaymentRecordLike, type VideoPaymentStatus } from './payment-links';

export interface VideoEarningsAssignmentInput {
    id: string;
    youtuberId?: unknown;
    price?: unknown;
    isFree?: unknown;
}

export interface AssignmentPaymentInfo {
    price: number | null;
    status: VideoPaymentStatus | 'free';
}

export interface VideoEarnings {
    /** Ödendi durumundaki atamaların fiyat toplamı (dolar). */
    earned: number;
    /** Ücretsiz olmayan, fiyatı girilmiş tüm atamaların fiyat toplamı (alınacak toplam para). */
    total: number;
    paidCount: number;
    /** Ödendi durumunda olup fiyatı girilmemiş atama sayısı; kazanılan tutar bunlar kadar eksiktir. */
    paidWithoutPrice: number;
    partialCount: number;
    byAssignment: Map<string, AssignmentPaymentInfo>;
}

export function summarizeVideoEarnings(
    videoId: string,
    assignments: VideoEarningsAssignmentInput[],
    records: Array<PaymentRecordLike & { youtuberId?: unknown }>,
): VideoEarnings {
    const assignmentToVideo = new Map(assignments.map(assignment => [assignment.id, videoId]));
    const paymentMaps = buildPaymentMapsByYoutuber(records, assignmentToVideo);
    const byAssignment = new Map<string, AssignmentPaymentInfo>();
    let earned = 0;
    let total = 0;
    let paidCount = 0;
    let paidWithoutPrice = 0;
    let partialCount = 0;

    for (const assignment of assignments) {
        const price = readAssignmentPrice(assignment.price);
        if (isFreeAssignment(assignment)) {
            byAssignment.set(assignment.id, { price: null, status: 'free' });
            continue;
        }
        const status = getYoutuberVideoPaymentStatus(paymentMaps, assignment.youtuberId, videoId);
        byAssignment.set(assignment.id, { price, status });
        if (price !== null) total += price;
        if (status === 'paid') {
            paidCount++;
            if (price === null) paidWithoutPrice++;
            else earned += price;
        } else if (status === 'partial') {
            partialCount++;
        }
    }

    return { earned: Math.round(earned * 100) / 100, total: Math.round(total * 100) / 100, paidCount, paidWithoutPrice, partialCount, byAssignment };
}
