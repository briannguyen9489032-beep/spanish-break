export const TARGETS = { en: 'English', vi: 'Vietnamese' };
const REVIEW_DAYS = [1, 3, 7, 14, 30];
const DAY = 86_400_000;
const TEN_MINUTES = 600_000;
const encoder = new TextEncoder();

export function cleanText(value) {
  return typeof value === 'string' ? value.normalize('NFC').replace(/\s+/gu, ' ').trim() : '';
}

export function safeSource(url) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return '';
  }
}

export function translationUrl(text, target) {
  const selection = cleanText(text);
  if (!selection) throw new Error('Select or type a Spanish phrase first.');
  if (!Object.hasOwn(TARGETS, target)) throw new Error('Choose English or Vietnamese.');
  if (encoder.encode(selection).length > 500) {
    throw new Error('Online translation accepts 500 UTF-8 bytes per request. Try a shorter passage.');
  }
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', selection);
  url.searchParams.set('langpair', `es|${target}`);
  return url;
}

export function cambridgeLookupUrl(text) {
  const term = cleanText(text).replace(/^\p{P}+\s*|\s*\p{P}+$/gu, '');
  if (!/\p{L}/u.test(term) || term.length > 64 || term.split(' ').length > 4) {
    throw new Error('Highlight a word or short expression in the Spanish box to look it up.');
  }
  const url = new URL('https://dictionary.cambridge.org/search/spanish-english/direct/');
  url.searchParams.set('q', term);
  return url;
}

export function savePhrase(cards, details, now = Date.now()) {
  const spanish = cleanText(details.spanish).slice(0, 2_000);
  const meaning = cleanText(details.meaning).slice(0, 4_000);
  if (!spanish || !meaning) throw new Error('Add the Spanish and its meaning to save this phrase.');
  if (!Object.hasOwn(TARGETS, details.target)) throw new Error('Choose English or Vietnamese.');

  const duplicate = cards.find((card) => (
    card.spanish.toLocaleLowerCase('es') === spanish.toLocaleLowerCase('es') && card.target === details.target
  ));
  const card = {
    id: duplicate?.id ?? crypto.randomUUID(),
    spanish,
    meaning,
    target: details.target,
    context: cleanText(details.context).slice(0, 600),
    source: safeSource(details.source),
    sourceTitle: cleanText(details.sourceTitle).slice(0, 180),
    dueAt: duplicate?.dueAt ?? now,
    step: duplicate?.step ?? 0,
  };
  return [card, ...cards.filter((item) => item.id !== card.id)];
}

export function duePhrase(cards, now = Date.now()) {
  return cards.reduce((earliest, card) => (
    card.dueAt <= now && (!earliest || card.dueAt < earliest.dueAt) ? card : earliest
  ), null);
}

export function reviewPhrase(cards, id, remembered, now = Date.now()) {
  return cards.map((card) => {
    if (card.id !== id) return card;
    if (!remembered) return { ...card, dueAt: now + TEN_MINUTES, step: 0 };
    const step = Math.min(card.step, REVIEW_DAYS.length - 1);
    return { ...card, dueAt: now + REVIEW_DAYS[step] * DAY, step: Math.min(step + 1, REVIEW_DAYS.length - 1) };
  });
}
