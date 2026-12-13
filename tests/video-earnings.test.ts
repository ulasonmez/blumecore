import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeVideoEarnings } from '../src/lib/video-earnings';

test('kazanılan tutar yalnızca tam ödenen atamaların fiyatlarından toplanır', () => {
    const earnings = summarizeVideoEarnings(
        'v1',
        [
            { id: 'a1', youtuberId: 'kakkuh', price: 55 },
            { id: 'a2', youtuberId: 'gustaf', price: 65 },
            { id: 'a3', youtuberId: 'rishi', price: 33 },
            { id: 'a4', youtuberId: 'zud', price: 30, isFree: true },
            { id: 'a5', youtuberId: 'nopriced' },
        ],
        [
            { id: 'r1', youtuberId: 'gustaf', type: 'income', paidVideos: [{ videoId: 'v1', coverage: 'full' }] },
            { id: 'r2', youtuberId: 'rishi', type: 'income', paidVideos: [{ videoId: 'v1', coverage: 'partial' }] },
            { id: 'r3', youtuberId: 'nopriced', type: 'income', paidVideos: [{ videoId: 'v1', coverage: 'full' }] },
            // Gider kaydı ödeme sayılmaz; başka videonun ödemesi bu videoyu ödemez
            { id: 'r4', youtuberId: 'kakkuh', type: 'expense', paidVideos: [{ videoId: 'v1', coverage: 'full' }] },
            { id: 'r5', youtuberId: 'kakkuh', type: 'income', paidVideos: [{ videoId: 'v2', coverage: 'full' }] },
        ],
    );

    assert.equal(earnings.earned, 65);
    assert.equal(earnings.total, 153);
    assert.equal(earnings.paidCount, 2);
    assert.equal(earnings.paidWithoutPrice, 1);
    assert.equal(earnings.partialCount, 1);
    assert.deepEqual(Object.fromEntries(earnings.byAssignment), {
        a1: { price: 55, status: 'unpaid' },
        a2: { price: 65, status: 'paid' },
        a3: { price: 33, status: 'partial' },
        a4: { price: null, status: 'free' },
        a5: { price: null, status: 'paid' },
    });
});

test('eski atama kimliğiyle bağlanan ödeme de sayılır', () => {
    const earnings = summarizeVideoEarnings(
        'v1',
        [{ id: 'a1', youtuberId: 'y1', price: 40.5 }],
        [{ id: 'r1', youtuberId: 'y1', type: 'income', paidAssignments: [{ assignmentId: 'a1', coverage: 'full' }] }],
    );
    assert.equal(earnings.earned, 40.5);
    assert.equal(earnings.total, 40.5);
    assert.equal(summarizeVideoEarnings('v1', [], []).earned, 0);
});
