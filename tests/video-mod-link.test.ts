import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideVideoModLink } from '../src/lib/mods/video-mod-link';

test('bağlantısız videoya mod bağlanır', () => {
    assert.deepEqual(decideVideoModLink([], 'm1'), { kind: 'CREATE' });
});

test('aynı mod tekrar bağlanmaz', () => {
    assert.deepEqual(
        decideVideoModLink([{ id: 'l1', modProjectId: 'm1' }], 'm1'),
        { kind: 'ALREADY_LINKED', linkId: 'l1' }
    );
});

test('başka moda bağlı videoya ikinci mod bağlanamaz', () => {
    assert.deepEqual(
        decideVideoModLink([{ id: 'l1', modProjectId: 'm1' }], 'm2'),
        { kind: 'VIDEO_ALREADY_HAS_MOD', existingModProjectId: 'm1' }
    );
});

test('eski kayıtlarda birden fazla bağlantı varsa ve biri aynı modsa yeni kayıt açılmaz', () => {
    assert.deepEqual(
        decideVideoModLink([{ id: 'l1', modProjectId: 'm1' }, { id: 'l2', modProjectId: 'm2' }], 'm2'),
        { kind: 'ALREADY_LINKED', linkId: 'l2' }
    );
});
