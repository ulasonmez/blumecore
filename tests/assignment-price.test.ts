import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    buildPriceImportOverview,
    guessPriceFromNote,
    isFreeAssignment,
    parsePriceInput,
    readAssignmentPrice,
    suggestedAmount,
} from '../src/lib/assignment-price';

test('nottaki tek dolar tutarı bulunur', () => {
    for (const [note, amount] of [
        ['40$', 40], ['$40', 40], ['40 $', 40], ['fiyat 50$', 50], ['50 USD', 50], ['75 dolar', 75],
        ['40,5$', 40.5], ['40.50$', 40.5], ['1.500$', 1500], ['1,500 $', 1500], ['40$ (2 video)', 40],
        ['40$ 2 video', 40], ['Ödeme: $ 60', 60], ['40$ ama 40$ değil mi', 40], ['USD 25', 25],
    ] as const) {
        assert.deepEqual(guessPriceFromNote(note), { kind: 'found', amount }, note);
    }
});

test('birden fazla, para birimsiz, başka para birimli ve boş notlar ayrılır', () => {
    assert.deepEqual(guessPriceFromNote('50$ + 30$'), { kind: 'multiple', candidates: [50, 30] });
    assert.deepEqual(guessPriceFromNote('40'), { kind: 'numberOnly', amount: 40 });
    assert.deepEqual(guessPriceFromNote(' 40,5 '), { kind: 'numberOnly', amount: 40.5 });
    assert.deepEqual(guessPriceFromNote('1500 TL'), { kind: 'otherCurrency' });
    assert.deepEqual(guessPriceFromNote('€30'), { kind: 'otherCurrency' });
    assert.deepEqual(guessPriceFromNote('2 video gönderildi'), { kind: 'none' });
    assert.deepEqual(guessPriceFromNote(''), { kind: 'none' });
    assert.deepEqual(guessPriceFromNote(undefined), { kind: 'none' });
    assert.deepEqual(guessPriceFromNote('0$'), { kind: 'none' });
    assert.equal(suggestedAmount({ kind: 'multiple', candidates: [1, 2] }), null);
    assert.equal(suggestedAmount({ kind: 'numberOnly', amount: 5 }), 5);
});

test('kayıtlı fiyat ve form girdisi doğrulanır', () => {
    assert.equal(readAssignmentPrice(40), 40);
    assert.equal(readAssignmentPrice(0), null);
    assert.equal(readAssignmentPrice('40'), null);
    assert.equal(readAssignmentPrice(Number.NaN), null);
    assert.equal(parsePriceInput(''), null);
    assert.equal(parsePriceInput(' 40 '), 40);
    assert.equal(parsePriceInput('40$'), 40);
    assert.equal(parsePriceInput('40,5'), 40.5);
    assert.equal(parsePriceInput('abc'), 'invalid');
    assert.equal(parsePriceInput('-5'), 'invalid');
});

test('aktarma listesi fiyatsız satış atamalarını sıralı verir', () => {
    const overview = buildPriceImportOverview(
        [
            { id: 'a1', youtuberId: 'y2', videoId: 'v1', note: '40$', createdAt: 1 },
            { id: 'a2', youtuberId: 'y1', videoId: 'v2', note: 'bilinmiyor', createdAt: 5 },
            { id: 'a3', youtuberId: 'y1', videoId: 'v1', note: '50$', createdAt: 9 },
            { id: 'a4', youtuberId: 'y1', videoId: 'v1', note: '50$', price: 50 },
            { id: 'a5', youtuberId: 'y1', videoId: 'v1', note: '10$', source: 'mods' },
            { id: 'a6', youtuberId: 'gone', name: 'Eski', videoId: 'x', note: '' },
        ],
        [{ id: 'v1', title: 'İnek' }, { id: 'v2', title: 'Zombi' }],
        [{ id: 'y1', name: 'Çağrı' }, { id: 'y2', name: 'Ali' }],
    );
    assert.equal(overview.alreadyPriced, 1);
    assert.deepEqual(overview.rows.map(row => row.assignmentId), ['a1', 'a3', 'a2', 'a6']);
    assert.deepEqual(overview.counts, { found: 2, multiple: 0, numberOnly: 0, otherCurrency: 0, none: 2 });
    assert.equal(overview.rows[3].youtuberName, 'Eski');
    assert.equal(overview.rows[3].videoTitle, 'Bilinmeyen video');
});

test('ücretsiz atamalar aktarma listesine girmez ve ayrıca sayılır', () => {
    const overview = buildPriceImportOverview(
        [
            { id: 'a1', youtuberId: 'y1', videoId: 'v1', note: '', isFree: true },
            { id: 'a2', youtuberId: 'y1', videoId: 'v1', note: '' },
            { id: 'a3', youtuberId: 'y1', videoId: 'v1', note: '', isFree: 'true' },
        ],
        [{ id: 'v1', title: 'İnek' }],
        [{ id: 'y1', name: 'Ali' }],
    );
    assert.equal(overview.free, 1);
    assert.deepEqual(overview.rows.map(row => row.assignmentId), ['a2', 'a3']);
    assert.equal(isFreeAssignment({ isFree: true }), true);
    assert.equal(isFreeAssignment({}), false);
});
