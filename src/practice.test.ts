import { assert, test } from 'orca/testing';
import { deck, type Card } from './deck.ts';
import { gradeAnswer, nextDueAt, pickCard, recallHint, recordAttempt, type Progress } from './practice.ts';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

test('deck contract: 24 starter phrases in 4 groups of 6 with valid fields', () => {
  assert.equal(deck.length, 24);

  const ids = new Set<string>();
  const topicCounts = new Map<string, number>();

  for (const card of deck) {
    assert.ok(card.id.trim().length > 0, 'card id must be non-empty');
    assert.ok(!ids.has(card.id), `duplicate card id: ${card.id}`);
    ids.add(card.id);

    assert.ok(card.topic.trim().length > 0, `topic missing for ${card.id}`);
    assert.ok(card.situation.trim().length > 0, `situation missing for ${card.id}`);
    assert.ok(card.spanish.trim().length > 0, `spanish missing for ${card.id}`);
    assert.ok(card.vietnamese.trim().length > 0, `vietnamese missing for ${card.id}`);
    assert.ok(card.english.trim().length > 0, `english missing for ${card.id}`);
    assert.ok(card.note.trim().length > 0, `note missing for ${card.id}`);
    const { spanish, english, vietnamese } = card.dialogue;
    assert.ok(spanish.trim() && english.trim() && vietnamese.trim(), `dialogue missing for ${card.id}`);
    assert.notEqual(spanish, card.spanish, `dialogue repeats prompt for ${card.id}`);

    if (card.alternatives !== undefined) {
      assert.ok(Array.isArray(card.alternatives), `alternatives must be array for ${card.id}`);
      assert.ok(card.alternatives.length > 0, `alternatives should not be empty array for ${card.id}`);
      for (const alt of card.alternatives) {
        assert.ok(alt.trim().length > 0, `alternative must be non-empty for ${card.id}`);
        assert.notEqual(alt, card.spanish, `alternative duplicates canonical form in ${card.id}`);
      }
    }

    topicCounts.set(card.topic, (topicCounts.get(card.topic) ?? 0) + 1);
  }

  assert.equal(topicCounts.size, 4);
  for (const [topic, count] of topicCounts) {
    assert.equal(count, 6, `expected 6 cards in topic "${topic}", got ${count}`);
  }

  assert.equal(deck[0]?.id, 'greet-good-morning');
  assert.equal(deck[0]?.spanish, 'Buenos días');
  assert.match(deck[0]?.note ?? '', /accent.*stress/);
  assert.equal(deck[1]?.spanish, 'Hola');
  assert.equal(deck[2]?.spanish, 'Gracias');
});

test('gradeAnswer: accepts canonical and alternative forms across case, punctuation, whitespace, and NFC/NFD', () => {
  const formalHowAreYou = deck.find((c) => c.id === 'greet-how-are-you-formal');
  assert.ok(formalHowAreYou);

  assert.equal(gradeAnswer(formalHowAreYou, '¿Cómo está usted?'), 'correct');
  assert.equal(gradeAnswer(formalHowAreYou, '  cómo   está   usted '), 'correct');
  assert.equal(gradeAnswer(formalHowAreYou, 'CÓMO ESTÁ USTED?!'), 'correct');
  assert.equal(gradeAnswer(formalHowAreYou, '¿Co\u0301mo esta\u0301 usted?'), 'correct');
  assert.equal(gradeAnswer(formalHowAreYou, 'como esta'), 'accent');
  assert.equal(gradeAnswer(formalHowAreYou, '¿Cómo está?'), 'correct');

  const nfdTildeCard: Card = {
    id: 'test-nfd',
    topic: 'Test',
    situation: 'Test',
    spanish: 'Hasta mañana',
    vietnamese: 'Hẹn gặp lại ngày mai',
    english: 'See you tomorrow',
    note: 'Ghi chú',
    dialogue: deck[0].dialogue,
  };
  assert.equal(gradeAnswer(nfdTildeCard, 'hasta man\u0303ana'), 'correct');
});

test('gradeAnswer: treats empty, whitespace/punctuation-only, and wrong answers as incorrect', () => {
  const coffee = deck.find((c) => c.id === 'req-coffee-please');
  assert.ok(coffee);

  assert.equal(gradeAnswer(coffee, ''), 'incorrect');
  assert.equal(gradeAnswer(coffee, '   \t\n  '), 'incorrect');
  assert.equal(gradeAnswer(coffee, '¿¡...,?!'), 'incorrect');
  assert.equal(gradeAnswer(coffee, 'Un té, por favor'), 'incorrect');
  assert.equal(gradeAnswer(coffee, 'Un café'), 'incorrect');
  assert.equal(gradeAnswer(coffee, 'Un cáfe, por favor'), 'incorrect');
});

test('gradeAnswer: distinguishes missing acute accents from meaningful ñ and ü', () => {
  const bathroom = deck.find((c) => c.id === 'req-where-bathroom');
  assert.ok(bathroom);

  assert.equal(gradeAnswer(bathroom, 'Donde esta el baño'), 'accent');
  assert.equal(gradeAnswer(bathroom, '¿Dónde está el bano?'), 'incorrect');
  assert.equal(gradeAnswer(bathroom, 'Donde esta el bano'), 'incorrect');

  const diaeresisCard: Card = {
    id: 'test-diaeresis',
    topic: 'Test',
    situation: 'Test',
    spanish: 'Soy bilingüe',
    vietnamese: 'Tôi nói hai thứ tiếng',
    english: 'I am bilingual',
    note: 'Giữ dấu hai chấm trên chữ ü.',
    dialogue: deck[0].dialogue,
  };
  assert.equal(gradeAnswer(diaeresisCard, 'soy bilingüe'), 'correct');
  assert.equal(gradeAnswer(diaeresisCard, 'soy bilingu\u0308e'), 'correct');
  assert.equal(gradeAnswer(diaeresisCard, 'soy bilingue'), 'incorrect');
});

test('recallHint: keeps first letters and punctuation without revealing a single-word phrase', () => {
  assert.equal(recallHint('Hola'), 'H…');
  assert.equal(recallHint('¿Puede repetir, por favor?'), '¿P… r…, p… f…?');
  assert.equal(recallHint('A\u0301nimo'), 'Á…');
});

test('recordAttempt: advances 1, 3, 7, 14, 30 days on correct and caps at 30 days', () => {
  const t0 = 1_700_000_000_000;
  let progress: Progress = {};
  const snapshot = structuredClone(progress);

  const expectedDays = [1, 3, 7, 14, 30, 30];
  let now = t0;

  for (const days of expectedDays) {
    const next = recordAttempt(progress, 'greet-good-morning', 'correct', now);
    assert.deepEqual(progress, snapshot, 'input progress must not be mutated');
    assert.notEqual(next, progress);

    const entry = next['greet-good-morning'];
    assert.ok(entry);
    assert.equal(entry.dueAt, now + days * DAY_MS);

    progress = next;
    Object.assign(snapshot, structuredClone({ 'greet-good-morning': entry }));
    now = entry.dueAt;
  }

  assert.equal(progress['greet-good-morning']?.step, 4);
});

test('recordAttempt: accent holds step (defaulting to 0) for 1 day; incorrect and reveal reset to step 0 in 10 minutes', () => {
  const t0 = 1_700_000_000_000;

  // Accent on unseen card defaults step to 0 and schedules +1 day.
  const afterNewAccent = recordAttempt({}, 'card-a', 'accent', t0);
  assert.deepEqual(afterNewAccent['card-a'], { step: 0, dueAt: t0 + DAY_MS });

  // Advance card-a to step 2 (1d -> step 1, 3d -> step 2), then accent holds step 2.
  let progress = recordAttempt({}, 'card-a', 'correct', t0);
  progress = recordAttempt(progress, 'card-a', 'correct', t0 + DAY_MS);
  assert.equal(progress['card-a']?.step, 2);

  const t2 = t0 + 4 * DAY_MS;
  const afterStep2Accent = recordAttempt(progress, 'card-a', 'accent', t2);
  assert.deepEqual(afterStep2Accent['card-a'], { step: 2, dueAt: t2 + DAY_MS });

  // Following correct from held step 2 uses the 7-day interval.
  const t3 = t2 + DAY_MS;
  const afterRecoveryCorrect = recordAttempt(afterStep2Accent, 'card-a', 'correct', t3);
  assert.deepEqual(afterRecoveryCorrect['card-a'], { step: 3, dueAt: t3 + 7 * DAY_MS });

  // Incorrect and reveal both reset step to 0 and schedule +10 minutes.
  const afterIncorrect = recordAttempt(afterRecoveryCorrect, 'card-a', 'incorrect', t3);
  assert.deepEqual(afterIncorrect['card-a'], { step: 0, dueAt: t3 + 10 * MINUTE_MS });

  const afterReveal = recordAttempt(afterRecoveryCorrect, 'card-a', 'reveal', t3);
  assert.deepEqual(afterReveal['card-a'], { step: 0, dueAt: t3 + 10 * MINUTE_MS });
});

test('pickCard and nextDueAt: sort due cards by earliest dueAt then deck order, pick new cards after due, and ignore obsolete cards', () => {
  const sampleCards: readonly Card[] = deck.slice(0, 4);
  const [c0, c1, c2, c3] = sampleCards;
  const now = 1_000_000;

  // Empty progress introduces first card in deck order.
  assert.deepEqual(pickCard(sampleCards, {}, now), { card: c0, kind: 'new' });
  assert.equal(nextDueAt(sampleCards, {}), null);

  // Obsolete card entries are ignored in both pickCard and nextDueAt.
  const obsoleteOnly: Progress = {
    'removed-card-1': { step: 1, dueAt: now - 5000 },
  };
  assert.deepEqual(pickCard(sampleCards, obsoleteOnly, now), { card: c0, kind: 'new' });
  assert.equal(nextDueAt(sampleCards, obsoleteOnly), null);

  // Due cards beat unseen cards; earliest dueAt wins.
  const progressWithDue: Progress = {
    'removed-card-1': { step: 2, dueAt: now - 99_999 },
    [c2.id]: { step: 1, dueAt: now - 1000 },
    [c1.id]: { step: 0, dueAt: now - 5000 },
  };
  assert.deepEqual(pickCard(sampleCards, progressWithDue, now), { card: c1, kind: 'review' });
  assert.equal(nextDueAt(sampleCards, progressWithDue), now - 5000);

  // Ties on dueAt break by deck order.
  const tiedDue: Progress = {
    [c3.id]: { step: 0, dueAt: now },
    [c1.id]: { step: 1, dueAt: now },
  };
  assert.deepEqual(pickCard(sampleCards, tiedDue, now), { card: c1, kind: 'review' });

  // When nothing is due and some cards are unseen, introduce next unseen card in deck order.
  const futureOnlyWithUnseen: Progress = {
    [c0.id]: { step: 1, dueAt: now + 10_000 },
    [c2.id]: { step: 1, dueAt: now + 5_000 },
  };
  assert.deepEqual(pickCard(sampleCards, futureOnlyWithUnseen, now), { card: c1, kind: 'new' });
  assert.equal(nextDueAt(sampleCards, futureOnlyWithUnseen), now + 5_000);

  // When all active cards are scheduled in the future, pickCard returns null and nextDueAt returns earliest active dueAt.
  const allFuture: Progress = {
    'removed-card-1': { step: 0, dueAt: now - 1000 },
    [c0.id]: { step: 1, dueAt: now + 30_000 },
    [c1.id]: { step: 2, dueAt: now + 10_000 },
    [c2.id]: { step: 1, dueAt: now + 20_000 },
    [c3.id]: { step: 1, dueAt: now + 40_000 },
  };
  assert.equal(pickCard(sampleCards, allFuture, now), null);
  assert.equal(nextDueAt(sampleCards, allFuture), now + 10_000);
  assert.equal(pickCard([], allFuture, now), null);
});
