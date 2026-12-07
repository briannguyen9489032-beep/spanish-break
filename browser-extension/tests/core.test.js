import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cambridgeLookupUrl, duePhrase, reviewPhrase, safeSource, savePhrase, translationUrl } from '../core.js';

test('translation sends only clean text and a supported language pair', () => {
  const url = translationUrl('  ¿Cómo  está?  ', 'vi');
  assert.equal(url.origin, 'https://api.mymemory.translated.net');
  assert.equal(url.searchParams.get('q'), '¿Cómo está?');
  assert.equal(url.searchParams.get('langpair'), 'es|vi');
  assert.throws(() => translationUrl('ñ'.repeat(251), 'en'), /500 UTF-8 bytes/);
  assert.throws(() => translationUrl('Hola', 'ru'), /Choose English or Vietnamese/);
  assert.throws(() => translationUrl(' ', 'en'), /Spanish phrase/);
});

test('Cambridge lookup preserves accents and searches only a short term in the Spanish–English dictionary', () => {
  const url = cambridgeLookupUrl('  ¡Hasta   mañana!  ');
  assert.equal(url.origin, 'https://dictionary.cambridge.org');
  assert.equal(url.pathname, '/search/spanish-english/direct/');
  assert.equal(url.searchParams.get('q'), 'Hasta mañana');
  assert.equal(cambridgeLookupUrl('por favor').searchParams.get('q'), 'por favor');
  assert.throws(() => cambridgeLookupUrl('¿  ?'), /Highlight a word/);
  assert.throws(() => cambridgeLookupUrl('Este es un texto demasiado largo.'), /Highlight a word/);
});

test('saving again updates the translation and preserves the review schedule', () => {
  const phrase = {
    spanish: 'Hola', meaning: 'Hello', target: 'en',
    context: 'Hola, ¿cómo estás?', source: 'https://example.org/spanish?session=example#start',
  };
  const [added] = savePhrase([], phrase, 1_000);
  assert.equal(added.source, 'https://example.org/spanish');
  assert.equal(safeSource('javascript:alert(1)'), '');
  const remembered = reviewPhrase([added], added.id, true, 2_000);
  const [updated] = savePhrase(remembered, { ...phrase, spanish: 'hola', meaning: 'Hi' }, 3_000);
  assert.equal(updated.id, added.id);
  assert.equal(updated.meaning, 'Hi');
  assert.equal(updated.dueAt, remembered[0].dueAt);
  assert.equal(updated.step, 1);
  assert.equal(savePhrase([updated], { ...phrase, target: 'vi', meaning: 'Xin chào' }).length, 2);
});

test('recall starts with the oldest due phrase and schedules a missed phrase sooner', () => {
  const now = 1_000_000;
  const cards = [
    { id: 'later', dueAt: now + 1, step: 1 },
    { id: 'oldest', dueAt: now - 2, step: 2 },
    { id: 'new', dueAt: now, step: 0 },
  ];
  assert.equal(duePhrase(cards, now).id, 'oldest');
  const result = reviewPhrase(cards, 'oldest', false, now);
  assert.deepEqual(result[1], { id: 'oldest', dueAt: now + 600_000, step: 0 });
  assert.equal(duePhrase(result, now).id, 'new');
  assert.equal(duePhrase([result[1]], now), null);
});
