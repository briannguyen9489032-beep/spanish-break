import type { Card } from './deck.ts';

export type Progress = Record<string, { step: number; dueAt: number }>;
export type Grade = 'correct' | 'accent' | 'incorrect';
export type AttemptResult = Grade | 'hinted' | 'reveal';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const RETRY_DELAY_MS = 10 * MINUTE_MS;
const CORRECT_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;

const ACUTE_TO_PLAIN: Record<string, string> = {
  á: 'a',
  é: 'e',
  í: 'i',
  ó: 'o',
  ú: 'u',
};

const SPANISH_SHORTCUTS: Record<string, string> = {
  "a'": 'á',
  "e'": 'é',
  "i'": 'í',
  "o'": 'ó',
  "u'": 'ú',
  'u~': 'ü',
  'n~': 'ñ',
};

export function expandSpanishShortcuts(text: string): string {
  return text
    .replace(/[aeiou]'|[un]~/gi, (shortcut) => {
      const lower = shortcut.toLowerCase();
      const letter = SPANISH_SHORTCUTS[lower];
      return shortcut === lower ? letter : letter.toUpperCase();
    })
    .replace(/(^|\s)\?\?/g, '$1¿')
    .replace(/(^|\s)!!/g, '$1¡');
}

export function normalizeAnswer(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\p{P}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function recallHint(phrase: string): string {
  return phrase.normalize('NFC').replace(/(\p{L})\p{L}+/gu, '$1…');
}

function matchesWithMissingAcuteOnly(target: string, answer: string): boolean {
  if (target.length !== answer.length) {
    return false;
  }
  for (let i = 0; i < target.length; i += 1) {
    const tChar = target[i];
    const aChar = answer[i];
    if (aChar === tChar) {
      continue;
    }
    if (ACUTE_TO_PLAIN[tChar] === aChar) {
      continue;
    }
    return false;
  }
  return true;
}

function getProgressEntry(progress: Progress, cardId: string): { step: number; dueAt: number } | undefined {
  if (!Object.hasOwn(progress, cardId)) {
    return undefined;
  }
  return progress[cardId];
}

/**
 * Picks the next card to practice: earliest due review first (tie-breaking by deck order),
 * otherwise the first unseen card in deck order, or null when no card is available.
 */
export function pickCard(
  cards: readonly Card[],
  progress: Progress,
  now: number,
): { card: Card; kind: 'new' | 'review' } | null {
  let bestReview: { card: Card; dueAt: number; index: number } | null = null;
  let firstNew: Card | null = null;

  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i];
    const entry = getProgressEntry(progress, card.id);
    if (!entry) {
      if (!firstNew) {
        firstNew = card;
      }
      continue;
    }
    if (entry.dueAt <= now) {
      if (
        !bestReview ||
        entry.dueAt < bestReview.dueAt ||
        (entry.dueAt === bestReview.dueAt && i < bestReview.index)
      ) {
        bestReview = { card, dueAt: entry.dueAt, index: i };
      }
    }
  }

  if (bestReview) {
    return { card: bestReview.card, kind: 'review' };
  }
  if (firstNew) {
    return { card: firstNew, kind: 'new' };
  }
  return null;
}

/**
 * Checks a learner's answer and keeps the accepted spelling for feedback.
 * Case, Unicode NFC, standard punctuation, and extra whitespace are normalized;
 * missing acute accents grade as 'accent' while ñ and ü remain meaningful.
 */
export function assessAnswer(card: Card, answer: string): { grade: Grade; model: string } {
  const normalizedInput = normalizeAnswer(answer);
  const candidates = [card.spanish, ...(card.alternatives ?? [])];
  let accentMatch: string | undefined;

  for (const candidate of candidates) {
    const normalizedTarget = normalizeAnswer(candidate);
    if (!normalizedTarget) {
      continue;
    }
    if (normalizedInput === normalizedTarget) {
      return { grade: 'correct', model: candidate };
    }
    if (matchesWithMissingAcuteOnly(normalizedTarget, normalizedInput)) {
      accentMatch ??= candidate;
    }
  }

  return accentMatch
    ? { grade: 'accent', model: accentMatch }
    : { grade: 'incorrect', model: card.spanish };
}

export function gradeAnswer(card: Card, answer: string): Grade {
  return assessAnswer(card, answer).grade;
}

/**
 * Computes a new Progress map after recording a practice attempt or reveal without mutating input.
 */
export function recordAttempt(
  progress: Progress,
  cardId: string,
  result: AttemptResult,
  now: number,
): Progress {
  const existing = getProgressEntry(progress, cardId);
  const currentStep =
    existing && Number.isFinite(existing.step)
      ? Math.max(0, Math.min(Math.floor(existing.step), CORRECT_INTERVAL_DAYS.length - 1))
      : 0;

  let nextEntry: { step: number; dueAt: number };
  if (result === 'incorrect' || result === 'reveal') {
    nextEntry = { step: 0, dueAt: now + RETRY_DELAY_MS };
  } else if (result === 'accent' || result === 'hinted') {
    nextEntry = { step: currentStep, dueAt: now + DAY_MS };
  } else {
    const intervalDays = CORRECT_INTERVAL_DAYS[currentStep];
    const nextStep = Math.min(currentStep + 1, CORRECT_INTERVAL_DAYS.length - 1);
    nextEntry = { step: nextStep, dueAt: now + intervalDays * DAY_MS };
  }

  return {
    ...progress,
    [cardId]: nextEntry,
  };
}

/**
 * Returns the earliest dueAt timestamp among active cards in the deck, ignoring obsolete progress entries.
 */
export function nextDueAt(cards: readonly Card[], progress: Progress): number | null {
  let earliest: number | null = null;
  for (const card of cards) {
    const entry = getProgressEntry(progress, card.id);
    if (!entry || !Number.isFinite(entry.dueAt)) {
      continue;
    }
    if (earliest === null || entry.dueAt < earliest) {
      earliest = entry.dueAt;
    }
  }
  return earliest;
}
