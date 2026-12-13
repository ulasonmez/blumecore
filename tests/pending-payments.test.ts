import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    buildPendingPaymentOverview,
    collectBrokerNames,
    resolvePaymentBroker,
    groupPendingPayments,
    type PendingPayment
} from '../src/lib/pending-payments';

test('Tekil ödeme silme ve Firestore kayıt sırası değişince YouTuber grupları yer değiştirmez', () => {
    const youtubers = [
        { id: 'a', name: 'Alfa' },
        { id: 'b', name: 'Beta' },
        { id: 'z', name: 'Zeta' }
    ];
    const payments: PendingPayment[] = [
        { id: 'b-first', youtuberId: 'b', youtuberName: 'Eski Beta', amount: 10, description: '' },
        { id: 'z-only', youtuberId: 'z', youtuberName: 'Zeta', amount: 20, description: '' },
        { id: 'a-only', youtuberId: 'a', youtuberName: 'Alfa', amount: 30, description: '' },
        { id: 'b-second', youtuberId: 'b', youtuberName: 'Eski Beta', amount: 40, description: '' }
    ];

    const before = groupPendingPayments(payments, youtubers);
    const after = groupPendingPayments(
        payments.filter(payment => payment.id !== 'b-first').reverse(),
        youtubers
    );

    assert.deepEqual(before.map(group => group.youtuberKey), ['a', 'b', 'z']);
    assert.deepEqual(after.map(group => group.youtuberKey), ['a', 'b', 'z']);
    assert.equal(after[1].youtuberName, 'Beta');
    assert.equal(after[1].totalAmount, 40);
    assert.deepEqual(after[1].items.map(payment => payment.id), ['b-second']);
});

test('Silinmiş YouTuber için eski kayıt adları farklı olsa da grup sırası sabit kalır', () => {
    const youtubers = [{ id: 'a', name: 'Alfa' }, { id: 'z', name: 'Zeta' }];
    const payments: PendingPayment[] = [
        { id: 'o-first', youtuberId: 'orphan', youtuberName: 'Aaron', amount: 10, description: '' },
        { id: 'a-only', youtuberId: 'a', youtuberName: 'Alfa', amount: 20, description: '' },
        { id: 'z-only', youtuberId: 'z', youtuberName: 'Zeta', amount: 30, description: '' },
        { id: 'o-second', youtuberId: 'orphan', youtuberName: 'Yankee', amount: 40, description: '' }
    ];

    const before = groupPendingPayments(payments, youtubers);
    const after = groupPendingPayments(payments.filter(payment => payment.id !== 'o-first'), youtubers);

    assert.deepEqual(before.map(group => group.youtuberKey), ['a', 'orphan', 'z']);
    assert.deepEqual(after.map(group => group.youtuberKey), ['a', 'orphan', 'z']);
});

test('Her YouTuber grubuna otomatik listedeki ödenmemiş videolar eklenir, manuel kayıtlar değişmez', () => {
    const youtubers = [
        { id: 'a', name: 'Alfa' },
        { id: 'b', name: 'Beta' },
        { id: 'c', name: 'Çetin' }
    ];
    const payments: PendingPayment[] = [
        { id: 'p1', youtuberId: 'a', youtuberName: 'Alfa', amount: 50, description: 'Ejderha' },
        { id: 'p2', youtuberId: 'b', youtuberName: 'Beta', amount: 20, description: 'ekstra' }
    ];
    const unpaidGroups = [
        { youtuberKey: 'a', youtuberId: 'a', youtuberName: 'Alfa', items: [
            { assignmentId: 'as1', videoId: 'v1', videoTitle: 'Ejderha', note: 'açıklama', createdAt: 2, brokerId: null, brokerName: null },
            { assignmentId: 'as2', videoId: 'v2', videoTitle: 'Zombi', note: '', createdAt: 1, brokerId: 'b1', brokerName: 'Mehmet' }
        ] },
        { youtuberKey: 'c', youtuberId: 'c', youtuberName: 'Çetin', items: [
            { assignmentId: 'as3', videoId: 'v1', videoTitle: 'Ejderha', note: 'not', createdAt: 3, brokerId: null, brokerName: null }
        ] }
    ];

    const overview = buildPendingPaymentOverview(payments, unpaidGroups, youtubers);

    assert.deepEqual(overview.map(group => group.youtuberKey), ['a', 'b', 'c']);
    assert.deepEqual(overview[0].items.map(p => p.id), ['p1']);
    assert.deepEqual(overview[0].unpaidVideos.map(item => [item.assignmentId, item.note]), [['as1', 'açıklama'], ['as2', '']]);
    assert.equal(overview[1].totalAmount, 20);
    assert.deepEqual(overview[1].unpaidVideos, []);
    // Manuel kaydı olmayan YouTuber yalnızca ödenmemiş videolarıyla listelenir
    assert.deepEqual(overview[2].items, []);
    assert.equal(overview[2].totalAmount, 0);
    assert.deepEqual(overview[2].unpaidVideos.map(item => item.assignmentId), ['as3']);
});

test('Manuel kaydın aracısı kayıtta seçilen aracıdır; aracı adları tekilleştirilir', () => {
    const brokerNames = new Map([['b1', 'Mehmet'], ['b2', 'Ayşe']]);
    assert.deepEqual(resolvePaymentBroker({ brokerId: 'b1' }, brokerNames), { brokerId: 'b1', brokerName: 'Mehmet' });
    assert.equal(resolvePaymentBroker({}, brokerNames), null);
    assert.deepEqual(resolvePaymentBroker({ brokerId: 'gone' }, brokerNames), { brokerId: 'gone', brokerName: 'Bilinmeyen aracı' });
    assert.deepEqual(
        collectBrokerNames([{ brokerName: 'Zeki' }, null, { brokerName: null }, { brokerId: 'b1', brokerName: 'Çağla' }, { brokerName: 'Zeki' }]),
        ['Çağla', 'Zeki']
    );
});
