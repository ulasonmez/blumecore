import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    guessPriceFromNote,
    isFreeAssignment,
    parsePriceInput,
    readAssignmentPrice,
    suggestedAmount,
    sumAssignmentPrices,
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

test('ücretsiz işareti yalnızca true değerinde geçerlidir', () => {
    assert.equal(isFreeAssignment({ isFree: true }), true);
    assert.equal(isFreeAssignment({ isFree: 'true' }), false);
    assert.equal(isFreeAssignment({}), false);
});

test('atama fiyat toplamı ücretsizleri katmaz, fiyatsızları ayrıca sayar', () => {
    assert.deepEqual(sumAssignmentPrices([
        { price: 40 },
        { price: 42.5 },
        { price: 30, isFree: true },
        { isFree: true },
        {},
        { price: 'abc' },
    ]), { total: 82.5, withoutPrice: 2 });
    assert.deepEqual(sumAssignmentPrices([{ price: 0.1 }, { price: 0.2 }]), { total: 0.3, withoutPrice: 0 });
    assert.deepEqual(sumAssignmentPrices([]), { total: 0, withoutPrice: 0 });
});
