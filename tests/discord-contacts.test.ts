import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDiscordExport, buildFollowUpDiscordCategories, buildSelectedDiscordExport, defaultDiscordSelection, hasDiscordId, isDiscordExportExcluded } from '../src/lib/discord-contacts';

test('Discord export excludes empty IDs, deduplicates YouTubers and preserves long IDs as text', () => {
    const contact = { id: '1', name: 'Alpha', discordId: ' 1234567890123456789 ' };
    assert.equal(buildDiscordExport([
        { id: '2', name: 'Beta', discordId: 'beta.user' }, contact, contact,
        { id: '3', name: 'Empty', discordId: ' ' }, { id: '4', name: 'Legacy' },
    ]), 'Alpha -> 1234567890123456789\nBeta -> beta.user');
});

test('Discord export keeps one person per line even with legacy multiline values', () => {
    assert.equal(buildDiscordExport([{ id: '1', name: 'A\nB', discordId: 'user\r\nname' }]), 'A B -> user name');
    assert.equal(buildDiscordExport([]), '');
});

test('Individual selection excludes unchecked people across categories and deduplicates shared contacts', () => {
    const shared = { id: '1', name: 'Shared', discordId: '1234567890123456789' };
    const contacts = [shared, { id: '2', name: 'Other', discordId: 'other' }, shared];
    assert.equal(buildSelectedDiscordExport(contacts, ['1']), 'Shared -> 1234567890123456789');
    assert.equal(buildSelectedDiscordExport(contacts, []), '');
    assert.equal(buildSelectedDiscordExport(contacts, ['1', '2']), 'Other -> other\nShared -> 1234567890123456789');
});

test('Country export uses current catalog countries across statuses and excludes an entire unchecked country', () => {
    const contacts = [
        { id: '1', name: 'Zeta', groupId: 'tr', discordId: 'zeta' },
        { id: '2', name: 'Beta', groupId: 'de', discordId: '1234567890123456789' },
        { id: '3', name: 'Alpha', groupId: 'tr', discordId: 'alpha' },
        { id: '4', name: 'No Discord', groupId: 'tr' },
        { id: '5', name: 'Outside current filter', groupId: 'de', discordId: 'outside' },
    ];
    const followUps = [
        { youtuberId: '1', country: 'Old country', status: 'Waiting' },
        { youtuberId: '2', country: 'Old country', status: 'Done' },
        { youtuberId: '3', status: 'Done' },
        { youtuberId: '1', status: 'Done' },
        { youtuberId: '4', status: 'Waiting' },
    ];
    const categories = buildFollowUpDiscordCategories(followUps, contacts, [{ id: 'tr', name: 'Türkiye' }, { id: 'de', name: 'Almanya' }]);

    assert.deepEqual(categories.map(category => [category.name, category.contacts.map(contact => contact.id)]), [
        ['Almanya', ['2']], ['Türkiye', ['3', '4', '1']],
    ]);
    const allContacts = categories.flatMap(category => category.contacts);
    const selectedIds = categories.filter(category => category.name !== 'Türkiye').flatMap(category => category.contacts.map(contact => contact.id));
    assert.equal(buildSelectedDiscordExport(allContacts, selectedIds), 'Beta -> 1234567890123456789');
});

test('Country export falls back to the latest visible follow-up country and lists missing countries last', () => {
    const categories = buildFollowUpDiscordCategories([
        { youtuberId: '1', country: ' Fransa ' },
        { youtuberId: '1', country: 'Older country' },
        { youtuberId: '2', country: '-' },
        { youtuberId: '3', country: ' ' },
        { youtuberId: '4' },
        { youtuberId: 'deleted', country: 'İtalya' },
        { country: 'İspanya' },
    ], [
        { id: '1', name: 'A', groupId: 'deleted-group', discordId: 'a' },
        { id: '2', name: 'B', discordId: 'b' },
        { id: '3', name: 'C', discordId: 'c' },
        { id: '4', name: 'D', discordId: 'd' },
    ], []);
    assert.deepEqual(categories.map(category => [category.name, category.contacts.map(contact => contact.id)]), [
        ['Fransa', ['1']], ['Ülke belirtilmedi', ['2', '3', '4']],
    ]);
    assert.deepEqual(buildFollowUpDiscordCategories([], [], []), []);
});

test('Follow-up export excludes old customers while retaining a separate active follow-up', () => {
    const contacts = [
        { id: '1', name: 'Former', discordId: 'former' },
        { id: '2', name: 'Active', discordId: 'active' },
    ];
    const categories = buildFollowUpDiscordCategories([
        { youtuberId: '1', country: 'Türkiye', status: 'Old Customer' },
        { youtuberId: '2', country: 'Old country', status: 'Old Customer' },
        { youtuberId: '2', country: 'Almanya', status: 'Waiting' },
    ], contacts, []);
    assert.deepEqual(categories.map(category => [category.name, category.contacts.map(contact => contact.id)]), [
        ['Almanya', ['2']],
    ]);
    assert.equal(buildDiscordExport(categories.flatMap(category => category.contacts)), 'Active -> active');
    assert.deepEqual(buildFollowUpDiscordCategories([{ youtuberId: '1', status: 'Old Customer' }], contacts, []), []);
});

test('Follow-up export hides people whose latest follow-up is an old customer, whatever the status spelling', () => {
    const contacts = [
        { id: 'perik', name: 'Perik', groupId: 'tr', discordId: 'perik' },
        { id: 'back', name: 'Returned', groupId: 'tr', discordId: 'back' },
        { id: 'tr-old', name: 'Eski', groupId: 'tr', discordId: 'eski' },
    ];
    const allFollowUps = [
        // Perik: önceki aktif takip filtrede görünse de en son takip eski müşteri
        { id: 'p1', youtuberId: 'perik', status: 'Completed', lastUpdated: 1 },
        { id: 'p2', youtuberId: 'perik', status: 'Old Customer', lastUpdated: 5 },
        // Eski müşteriyken tekrar aktif takip açılan kişi listelenir
        { id: 'b1', youtuberId: 'back', status: 'Old Customer', lastUpdated: 1 },
        { id: 'b2', youtuberId: 'back', status: 'Interested', lastUpdated: 9 },
        { id: 't1', youtuberId: 'tr-old', status: ' eski  müşteri ', lastUpdated: 3 },
    ];
    const visible = allFollowUps.filter(followUp => !followUp.status.includes('Old'));
    const categories = buildFollowUpDiscordCategories(visible, contacts, [{ id: 'tr', name: 'Türkiye' }], allFollowUps);
    assert.deepEqual(categories.map(category => [category.name, category.contacts.map(contact => contact.id)]), [
        ['Türkiye', ['back']],
    ]);
});

test('Follow-up export hides countries where nobody has a Discord ID', () => {
    const categories = buildFollowUpDiscordCategories([
        { youtuberId: 'cz1', status: 'Waiting' },
        { youtuberId: 'cz2', status: 'Waiting' },
        { youtuberId: 'de1', status: 'Waiting' },
        { youtuberId: 'de2', status: 'Waiting' },
    ], [
        { id: 'cz1', name: 'Çek 1', groupId: 'cz' },
        { id: 'cz2', name: 'Çek 2', groupId: 'cz', discordId: ' ' },
        { id: 'de1', name: 'Alman 1', groupId: 'de', discordId: 'de1' },
        { id: 'de2', name: 'Alman 2', groupId: 'de' },
    ], [{ id: 'cz', name: 'Çekya' }, { id: 'de', name: 'Almanya' }]);
    assert.deepEqual(categories.map(category => [category.name, category.contacts.map(contact => contact.id)]), [
        ['Almanya', ['de1', 'de2']],
    ]);
});

test('Permanently excluded people stay unselected by default but remain selectable', () => {
    const contacts = [
        { id: '1', name: 'Parkilos', discordId: 'parkilos', discordExportExcluded: true },
        { id: '2', name: 'Active', discordId: 'active' },
        { id: '3', name: 'No Discord', discordExportExcluded: true },
        { id: '4', name: 'Legacy flag', discordId: 'legacy', discordExportExcluded: 'true' },
    ];
    assert.deepEqual(defaultDiscordSelection([...contacts, contacts[1]]), ['2', '4']);
    assert.equal(buildSelectedDiscordExport(contacts, defaultDiscordSelection(contacts)), 'Active -> active\nLegacy flag -> legacy');
    assert.equal(buildSelectedDiscordExport(contacts, ['1']), 'Parkilos -> parkilos');
    assert.equal(isDiscordExportExcluded(contacts[0]), true);
    assert.equal(hasDiscordId(contacts[2]), false);
});
