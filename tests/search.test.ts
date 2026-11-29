import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSearchMatcher, normalizeSearchText } from '../src/lib/search';

test('Arama noktalı ve noktasız I biçimlerini iki yönde eşleştirir', () => {
    const names = ['İSilent', 'ISilent', 'ıSilent', 'iSilent', 'I\u0307Silent', 'i\u0307Silent'];
    for (const query of names) {
        assert.deepEqual(names.filter(createSearchMatcher(query)), names);
    }
    assert.equal(normalizeSearchText('İSilent'), normalizeSearchText('isilent'));
    assert.notEqual(normalizeSearchText('İSilent Clips'), normalizeSearchText('isilent'));
});

test('Arama kısmi sorgulara, karma harf boyutuna ve çevre boşluklarına izin verir', () => {
    assert.ok(createSearchMatcher('  iSiL  ')('Kanal: İSilent'));
    assert.ok(createSearchMatcher('iRON')('IRON-TOOLS'));
    assert.ok(createSearchMatcher('milk')('Minecraft, But You Milk Any Mob'));
    assert.ok(createSearchMatcher('inek')('İnek Sağma Modu'));
    assert.ok(createSearchMatcher('  ')('Herhangi'));
    assert.ok(!createSearchMatcher('dragon')('Tsunami'));
});

test('Arama eşdeğer Unicode yazımlarını ve diğer Türkçe harflerin büyük biçimlerini tanır', () => {
    assert.ok(createSearchMatcher('çığ ŞÖLENİ')('C\u0327IĞ S\u0327ÖLENİ'));
    assert.ok(!createSearchMatcher('cag')('Çağ'));
});
