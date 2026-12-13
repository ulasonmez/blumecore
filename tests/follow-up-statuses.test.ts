import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    findPaymentPendingStatusName,
    isOldCustomerStatus,
    isPaymentPendingStatus,
    pickFollowUpForPaymentPending,
} from '../src/lib/follow-up-statuses';

test('özel aşamalar İngilizce veya Türkçe adlarından tanınır', () => {
    for (const name of ['Old Customer', 'old customer', ' OLD  CUSTOMER ', 'Eski Müşteri', 'ESKİ MÜŞTERİ']) {
        assert.equal(isOldCustomerStatus(name), true, name);
    }
    assert.equal(isOldCustomerStatus('Customer'), false);
    assert.equal(isOldCustomerStatus(undefined), false);
    for (const name of ['Payment Pending', 'payment-pending', 'Ödeme Bekleniyor', 'ÖDEME BEKLENİYOR']) {
        assert.equal(isPaymentPendingStatus(name), true, name);
    }
    assert.equal(isPaymentPendingStatus('Paid / Waiting Start'), false);
});

test('ödeme bekleniyor aşamasının sahibin listesindeki tam adı bulunur', () => {
    assert.equal(findPaymentPendingStatusName([{ name: 'Price Sent' }, { name: 'Ödeme Bekleniyor' }]), 'Ödeme Bekleniyor');
    assert.equal(findPaymentPendingStatusName([{ name: 'Price Sent' }]), null);
});

test('bekleyen ödemede en son güncellenen takip taşınır, zaten bekleyen varsa dokunulmaz', () => {
    assert.equal(pickFollowUpForPaymentPending([
        { id: 'a', status: 'Old Customer', lastUpdated: 10 },
        { id: 'b', status: 'Completed', lastUpdated: 5 },
    ])?.id, 'a');
    assert.equal(pickFollowUpForPaymentPending([
        { id: 'a', status: 'Interested', lastUpdated: 10 },
        { id: 'b', status: 'Payment Pending', lastUpdated: 5 },
    ]), null);
    assert.equal(pickFollowUpForPaymentPending([{ id: 'x', status: 'Trial Mod Sent', createdAt: 3 }, { id: 'y', status: 'Interested' }])?.id, 'x');
    assert.equal(pickFollowUpForPaymentPending([]), null);
});
