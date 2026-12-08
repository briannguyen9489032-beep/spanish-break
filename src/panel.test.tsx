import { afterEach, assert, mount, stored, test, type TestPanel } from 'orca/testing'
import { deck } from './deck.ts'
import * as panelModule from './panel.tsx'
import { MAX_ANSWER_LENGTH, STATE_KEY, type PracticeState } from './panel.tsx'

let panel: TestPanel | undefined

afterEach(async () => {
  if (panel) {
    await panel.unmount()
    panel = undefined
  }
})

function assertCleanPanel(view: TestPanel): void {
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
}

function getPersistedState(view: TestPanel): PracticeState {
  return view.persisted.plugin[STATE_KEY] as PracticeState
}

test('shows English-first new card, hides Spanish for recall, and submits with Enter', async () => {
  const firstCard = deck[0]
  panel = await mount(panelModule)

  assert.equal(panel.find({ testId: 'prompt-english' })?.text, firstCard.english)
  assert.equal(panel.find({ testId: 'preview-spanish' })?.text, firstCard.spanish)
  assert.equal(panel.find({ testId: 'vietnamese-gloss' }), null)
  assert.equal(panel.find({ testId: 'dialogue-turn' }), null)

  await panel.toggle({ label: 'Vietnamese' })
  assert.equal(panel.find({ testId: 'vietnamese-gloss' })?.text, firstCard.vietnamese)
  assert.equal(panel.find({ testId: 'prompt-english' })?.text, firstCard.english)

  await panel.press({ text: 'Dialogue' })
  const visible = panel.findAll({ type: 'Text' }).map((node) => node.text)
  assert.ok(visible.indexOf(firstCard.dialogue.spanish) > visible.indexOf(firstCard.spanish))
  assert.equal(panel.find({ testId: 'dialogue-vietnamese' })?.text, firstCard.dialogue.vietnamese)

  await panel.press({ text: 'Hide and recall' })
  assert.equal(panel.find({ testId: 'preview-spanish' }), null)
  assert.equal(panel.find({ testId: 'dialogue-turn' }), null)
  assert.equal(panel.find({ testId: 'dialogue-toggle' }), null)
  assert.ok(panel.find({ testId: 'answer-input' }))

  await panel.type({ testId: 'answer-input' }, firstCard.spanish, { submit: true })
  assert.equal(panel.find({ testId: 'feedback-callout' })?.props.tone, 'success')
  assert.equal(panel.find({ testId: 'model-answer-spanish' })?.text, firstCard.spanish)

  const saved = getPersistedState(panel)
  assert.equal(saved.showVietnamese, true)
  assert.equal(saved.phase, 'feedback')
  assert.equal(saved.progress[firstCard.id]?.step, 1)
  assert.ok((saved.progress[firstCard.id]?.dueAt ?? 0) > Date.now())
  assertCleanPanel(panel)
})

test('plays the displayed Spanish phrase at either speed and stops when recall hides it', async () => {
  const originalAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio')
  const played: Array<{ path: string; rate: number }> = []
  let pauses = 0
  class TestAudio {
    playbackRate = 1

    constructor(readonly url: string) {}

    async play() {
      played.push({ path: new URL(this.url).pathname, rate: this.playbackRate })
    }

    pause() {
      pauses += 1
    }
  }

  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: TestAudio })
  try {
    panel = await mount(panelModule)
    await panel.press({ text: 'Listen' })
    await panel.press({ text: 'Slow' })
    assert.deepEqual(played.map((clip) => clip.rate), [1, 0.75])
    assert.ok(played.every((clip) => clip.path.endsWith('/audio/greet-good-morning.ogg')))
    assert.equal(pauses, 1)

    await panel.press({ text: 'Hide and recall' })
    assert.equal(pauses, 2)
    assert.equal(panel.find({ testId: 'listen' }), null)
    await panel.press({ text: 'Show answer' })
    await panel.press({ text: 'Listen' })
    assert.equal(played.length, 3)
    assertCleanPanel(panel)
  } finally {
    if (originalAudio) {
      Object.defineProperty(globalThis, 'Audio', originalAudio)
    } else {
      Reflect.deleteProperty(globalThis, 'Audio')
    }
  }
})

test('shows the preceding dialogue turn in feedback and collapses it on the next card', async () => {
  const card = deck.find((item) => item.id === 'req-coffee-please')
  assert.ok(card)
  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: {},
          showVietnamese: false,
          activeCardId: card.id,
          phase: 'recall',
          hintShown: false,
          feedback: null,
        } satisfies PracticeState,
      },
    },
  })

  await panel.press({ text: 'Show answer' })
  assert.equal(panel.find({ testId: 'dialogue-turn' }), null)
  await panel.press({ text: 'Dialogue' })
  const visible = panel.findAll({ type: 'Text' }).map((node) => node.text)
  const line = visible.indexOf(card.dialogue.spanish)
  assert.ok(line >= 0 && line < visible.indexOf(card.spanish))
  assert.equal(panel.find({ testId: 'dialogue-english' })?.text, card.dialogue.english)
  assert.equal(panel.find({ testId: 'dialogue-vietnamese' }), null)
  await panel.press({ text: 'Hide' })
  assert.equal(panel.find({ testId: 'dialogue-turn' }), null)
  await panel.press({ text: 'Dialogue' })
  await panel.press({ text: 'Next card' })
  assert.equal(panel.find({ testId: 'dialogue-turn' }), null)
  assertCleanPanel(panel)
})

test('runs a teacher-led lesson with hidden answers and returns to the same practice card', async () => {
  panel = await mount(panelModule)
  await panel.press({ text: 'Hide and recall' })
  await panel.type({ testId: 'answer-input' }, 'Bu')
  const saved = structuredClone(getPersistedState(panel))

  await panel.press({ text: 'Teach' })
  assert.ok(panel.find({ testId: 'teaching-view' }))
  assert.equal(panel.find({ testId: 'answer-input' }), null)
  for (const id of ['greetings', 'introductions', 'clarification', 'ordering']) {
    await panel.select({ label: 'Teaching lesson' }, id)
    assert.ok(panel.find({ testId: 'teacher-line' })?.text)
    assert.ok(panel.find({ testId: 'learner-line' })?.text)
  }
  assert.match(panel.find({ testId: 'learner-line' })?.text ?? '', /Un café, por favor/)
  await panel.press({ text: 'Practice' })
  assert.ok(panel.find({ testId: 'teach-practice' }))
  assert.equal(panel.find({ testId: 'learner-line' }), null)
  await panel.press({ text: 'Check' })
  assert.match(panel.find({ testId: 'teaching-task' })?.text ?? '', /hotel/)
  assert.equal(panel.find({ testId: 'teaching-sample' }), null)
  assert.equal(panel.find({ testId: 'teaching-success' }), null)
  await panel.press({ text: 'Show feedback' })
  assert.match(panel.find({ testId: 'teaching-sample' })?.text ?? '', /Un té, por favor/)
  assert.match(panel.find({ testId: 'teaching-success' })?.text ?? '', /por favor/)
  await panel.select({ label: 'Teaching lesson' }, 'introductions')
  assert.ok(panel.find({ testId: 'teach-model' }))
  assert.equal(panel.find({ testId: 'teaching-sample' }), null)

  await panel.press({ text: 'Back to cards' })
  assert.equal(panel.valueOf({ testId: 'answer-input' }), 'Bu')
  assert.deepEqual(getPersistedState(panel), saved)
  assertCleanPanel(panel)
})

test('quick recall shows a new phrase once, rates one attempt, and stops', async () => {
  const card = deck[0]
  panel = await mount(panelModule)
  await panel.press({ text: 'Quick recall' })
  assert.equal(panel.find({ testId: 'quick-model' })?.text, card.spanish)
  await panel.press({ text: 'Hide and recall' })
  assert.equal(panel.find({ testId: 'quick-model' }), null)
  assert.equal(panel.find({ testId: 'answer-input' }), null)
  await panel.press({ text: 'Show answer' })
  assert.equal(panel.find({ testId: 'quick-model' })?.text, card.spanish)
  assert.deepEqual(getPersistedState(panel).progress, {})

  const before = Date.now()
  await panel.press({ text: 'Remembered' })
  const saved = getPersistedState(panel)
  const { step, dueAt } = saved.progress[card.id]
  assert.equal(step, 1)
  assert.ok(dueAt >= before + 86_400_000 && dueAt <= Date.now() + 86_400_000)
  assert.ok(panel.find({ testId: 'quick-done' }))
  assert.equal(panel.find({ testId: 'quick-model' }), null)
  assert.equal(panel.find({ testId: 'prompt-english' }), null)
  await panel.press({ text: 'Back to cards' })
  assert.equal(panel.find({ testId: 'preview-spanish' })?.text, deck[1].spanish)
  assertCleanPanel(panel)
})

test('a cancelled quick recall preserves the draft and a miss uses the relearning interval', async () => {
  const card = deck[0]
  panel = await mount(panelModule)
  await panel.press({ text: 'Hide and recall' })
  await panel.type({ testId: 'answer-input' }, 'Buenos')
  await panel.press({ text: 'Quick recall' })
  assert.equal(panel.find({ testId: 'quick-model' }), null)
  await panel.press({ text: 'Show answer' })
  await panel.press({ text: 'Back to cards' })
  assert.equal(panel.valueOf({ testId: 'answer-input' }), 'Buenos')
  assert.deepEqual(getPersistedState(panel).progress, {})

  await panel.press({ text: 'Quick recall' })
  await panel.press({ text: 'Show answer' })
  const before = Date.now()
  await panel.press({ text: 'Missed' })
  const { step, dueAt } = getPersistedState(panel).progress[card.id]
  assert.equal(step, 0)
  assert.ok(dueAt >= before + 600_000 && dueAt <= Date.now() + 600_000)
  assert.ok(panel.find({ testId: 'quick-done' }))
  assertCleanPanel(panel)
})

test('saved phrases persist and support recall without altering the active card or its schedule', async () => {
  const card = deck[0]
  panel = await mount(panelModule)
  await panel.press({ label: 'Save phrase' })
  assert.ok(panel.find({ label: 'Remove from saved phrases' }))
  const snapshot = structuredClone(panel.persisted.plugin)
  await panel.unmount()
  panel = await mount(panelModule, { persisted: { plugin: snapshot } })

  await panel.press({ text: 'Hide and recall' })
  await panel.type({ testId: 'answer-input' }, 'Buenos')
  const progressBefore = structuredClone(getPersistedState(panel))
  await panel.press({ text: 'Saved' })
  assert.ok(panel.find({ testId: 'saved-phrases' }))
  await panel.press({ testId: card.id })
  assert.equal(panel.find({ testId: 'saved-situation' })?.text, card.situation)
  assert.equal(panel.find({ testId: 'saved-prompt' })?.text, card.english)
  assert.equal(panel.find({ testId: 'saved-spanish' }), null)
  await panel.press({ text: 'Show Spanish' })
  assert.equal(panel.find({ testId: 'saved-spanish' })?.text, card.spanish)
  await panel.press({ label: 'Remove from saved phrases' })
  assert.ok(panel.find({ testId: 'saved-empty' }))
  await panel.press({ text: 'Back to cards' })
  assert.equal(panel.valueOf({ testId: 'answer-input' }), 'Buenos')
  assert.deepEqual(getPersistedState(panel), progressBefore)
  assertCleanPanel(panel)
})

test('Check and Enter prompt for an answer before grading', async () => {
  panel = await mount(panelModule)
  await panel.press({ text: 'Hide and recall' })

  await panel.press({ text: 'Check' })
  assert.equal(panel.find({ testId: 'answer-required' })?.text, 'Type an answer before checking.')
  assert.equal(panel.find({ testId: 'answer-input' })?.props.invalid, true)
  assert.equal(panel.find({ testId: 'feedback-callout' }), null)
  assert.equal(getPersistedState(panel).phase, 'recall')

  await panel.type({ testId: 'answer-input' }, '   ')
  await panel.submit({ testId: 'answer-input' })
  assert.ok(panel.find({ testId: 'answer-required' }))
  assert.equal(panel.find({ testId: 'feedback-callout' }), null)
  assert.deepEqual(getPersistedState(panel).progress, {})

  await panel.type({ testId: 'answer-input' }, deck[0].spanish, { replace: true })
  assert.equal(panel.find({ testId: 'answer-required' }), null)
  await panel.press({ text: 'Check' })
  assert.equal(panel.find({ testId: 'feedback-callout' })?.props.tone, 'success')
  assertCleanPanel(panel)
})

test('a different Spanish word gets a gloss while the original card remains due for review', async () => {
  const card = deck.find((item) => item.id === 'greet-hello')
  assert.ok(card)
  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: {}, showVietnamese: false, activeCardId: card.id,
          phase: 'recall', hintShown: false, feedback: null,
        } satisfies PracticeState,
      },
    },
  })

  await panel.type({ testId: 'answer-input' }, '¡Si!', { submit: true })
  assert.equal(panel.find({ testId: 'feedback-callout' })?.props.title, 'Not quite')
  assert.equal(panel.find({ testId: 'model-answer-spanish' })?.text, 'Hola')
  assert.match(panel.find({ testId: 'attempt-word-meaning' })?.text ?? '', /“si” means if or whether\. “sí” means yes\./u)
  assert.equal(panel.find({ testId: 'attempt-word-vietnamese' }), null)
  assert.equal(panel.find({ testId: 'attempt-dictionary' })?.props.href,
    'https://dictionary.cambridge.org/search/spanish-english/direct/?q=si')
  const progress = structuredClone(getPersistedState(panel).progress)

  await panel.toggle({ label: 'Vietnamese' })
  assert.match(panel.find({ testId: 'attempt-word-vietnamese' })?.text ?? '', /nếu hoặc liệu/u)
  await panel.press({ text: 'Retry' })
  assert.equal(panel.find({ testId: 'attempt-word' }), null)
  await panel.type({ testId: 'answer-input' }, 'ola', { submit: true })
  assert.match(panel.find({ testId: 'attempt-word-meaning' })?.text ?? '', /“ola” means wave\. “hola” means hello\./u)
  assert.deepEqual(getPersistedState(panel).progress, progress)

  await panel.press({ text: 'Next card' })
  await panel.press({ text: 'Hide and recall' })
  await panel.type({ testId: 'answer-input' }, 'camisa', { submit: true })
  assert.equal(panel.find({ testId: 'attempt-word' }), null)
  assert.equal(panel.find({ testId: 'attempt-dictionary' })?.props.href,
    'https://dictionary.cambridge.org/search/spanish-english/direct/?q=camisa')
  assertCleanPanel(panel)
})

test('expands keyboard shortcuts when submitting a recall answer or retry', async () => {
  const card = deck.find((item) => item.id === 'greet-how-are-you-formal')
  assert.ok(card)
  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: {}, showVietnamese: false, activeCardId: card.id,
          phase: 'recall', hintShown: false, feedback: null,
        } satisfies PracticeState,
      },
    },
  })

  await panel.type({ testId: 'answer-input' }, `!!N~andu' y pingu~ino. Di'as con cafe'!`, { submit: true })
  assert.equal(getPersistedState(panel).feedback?.answer, '¡Ñandú y pingüino. Días con café!')
  assert.equal(getPersistedState(panel).feedback?.result, 'incorrect')
  const progress = getPersistedState(panel).progress

  await panel.press({ text: 'Retry' })
  const draft = "??CO'mo esta' usted??"
  await panel.type({ testId: 'answer-input' }, draft)
  assert.equal(panel.valueOf({ testId: 'answer-input' }), draft)
  await panel.press({ text: 'Check' })
  assert.equal(getPersistedState(panel).feedback?.answer, '¿CÓmo está usted??')
  assert.equal(getPersistedState(panel).feedback?.result, 'correct')
  assert.deepEqual(getPersistedState(panel).progress, progress)
  assertCleanPanel(panel)
})

test('offers Spanish character keys during recall and grades missing acute accents separately', async () => {
  const now = Date.now()
  const mañanaCard = deck.find((card) => card.id === 'greet-see-you-tomorrow')
  assert.ok(mañanaCard)

  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: {
            [mañanaCard.id]: { step: 1, dueAt: now - 30_000 },
          },
          showVietnamese: false,
          activeCardId: null,
          phase: 'preview',
          hintShown: false,
          feedback: null,
        } satisfies PracticeState,
      },
    },
  })

  // Reviews jump directly to recall without preview.
  assert.equal(panel.find({ testId: 'preview-spanish' }), null)
  assert.equal(panel.find({ testId: 'prompt-english' })?.text, mañanaCard.english)

  await panel.type({ testId: 'answer-input' }, 'Hasta ma')
  assert.equal(panel.find({ testId: 'spanish-character-keys' }), null)
  await panel.press({ text: 'áñ' })
  for (const character of ['á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', '¿', '¡']) {
    assert.ok(panel.find({ role: 'button', text: character }))
  }
  await panel.press({ text: '⇧' })
  assert.ok(panel.find({ role: 'button', text: 'Ñ' }))
  await panel.press({ text: 'áñ' })
  assert.equal(panel.find({ testId: 'spanish-character-keys' }), null)
  await panel.press({ text: 'áñ' })
  await panel.press({ text: 'ñ' })
  assert.equal(panel.valueOf({ testId: 'answer-input' }), 'Hasta mañ')

  await panel.type({ testId: 'answer-input' }, 'ana')
  assert.equal(panel.valueOf({ testId: 'answer-input' }), 'Hasta mañana')
  await panel.press({ text: 'Check' })

  assert.equal(panel.find({ testId: 'feedback-callout' })?.props.tone, 'success')
  assert.equal(getPersistedState(panel).progress[mañanaCard.id]?.step, 2)

  // Now check missing acute accent feedback on the first card.
  const firstCard = deck[0]
  await panel.press({ text: 'Next card' })
  assert.equal(panel.find({ testId: 'prompt-english' })?.text, firstCard.english)
  await panel.press({ text: 'Hide and recall' })
  assert.equal(panel.find({ testId: 'spanish-character-keys' }), null)
  await panel.type({ testId: 'answer-input' }, 'Buenos dias', { submit: true })

  assert.equal(panel.find({ testId: 'feedback-callout' })?.props.tone, 'warning')
  assert.equal(panel.find({ testId: 'feedback-callout' })?.props.title, 'Missing accent')
  assert.match(panel.find({ testId: 'feedback-callout' })?.text ?? '', /check the accents/i)
  assert.equal(panel.find({ testId: 'attempt-word' }), null)
  assert.equal(getPersistedState(panel).progress[firstCard.id]?.step, 0)
  assertCleanPanel(panel)
})

test('revealing shows model answer, resets step, and preserves card across sidebar revisits', async () => {
  const now = Date.now()
  const firstCard = deck[0]
  const secondCard = deck[1]

  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: {
            [firstCard.id]: { step: 2, dueAt: now - 5_000 },
            [secondCard.id]: { step: 1, dueAt: now - 60_000 },
          },
          showVietnamese: false,
          activeCardId: null,
          phase: 'preview',
          hintShown: false,
          feedback: null,
        } satisfies PracticeState,
      },
    },
  })

  // Earliest dueAt (secondCard) is selected first in recall phase.
  assert.equal(panel.find({ testId: 'prompt-english' })?.text, secondCard.english)

  // Revisit sidebar before finishing secondCard: must resume the same active card.
  const snapshotBeforeClose = structuredClone(panel.persisted.plugin)
  await panel.unmount()
  panel = await mount(panelModule, {
    persisted: { plugin: snapshotBeforeClose },
  })
  assert.equal(panel.find({ testId: 'prompt-english' })?.text, secondCard.english)
  assert.equal(panel.find({ testId: 'preview-spanish' }), null)

  // Reveal answer as a media-free opt-out and verify feedback persists across revisit without re-grading.
  await panel.press({ text: 'Show answer' })
  assert.equal(panel.find({ testId: 'feedback-callout' })?.props.tone, 'neutral')
  assert.equal(panel.find({ testId: 'model-answer-spanish' })?.text, secondCard.spanish)

  const revealedDueAt = getPersistedState(panel).progress[secondCard.id]?.dueAt
  assert.equal(getPersistedState(panel).progress[secondCard.id]?.step, 0)
  assert.ok(typeof revealedDueAt === 'number' && revealedDueAt > now)

  const snapshotDuringFeedback = structuredClone(panel.persisted.plugin)
  await panel.unmount()
  panel = await mount(panelModule, {
    persisted: { plugin: snapshotDuringFeedback },
  })
  assert.equal(panel.find({ testId: 'model-answer-spanish' })?.text, secondCard.spanish)
  assert.equal(getPersistedState(panel).progress[secondCard.id]?.dueAt, revealedDueAt)

  await panel.press({ text: 'Retry' })
  await panel.press({ text: 'Show answer' })
  assert.equal(getPersistedState(panel).progress[secondCard.id]?.dueAt, revealedDueAt)
  assert.equal(panel.find({ testId: 'retry-btn' }), null)

  await panel.press({ text: 'Next card' })
  assert.equal(panel.find({ testId: 'prompt-english' })?.text, firstCard.english)
  assertCleanPanel(panel)
})

test('renders empty view with next due time when no cards are due and ignores obsolete card progress', async () => {
  const now = Date.now()
  const futureProgress: PracticeState['progress'] = {
    'obsolete-removed-card': { step: 0, dueAt: now - 120_000 },
  }
  for (let i = 0; i < deck.length; i += 1) {
    futureProgress[deck[i].id] = { step: 1, dueAt: now + (i + 1) * 3_600_000 }
  }

  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: futureProgress,
          showVietnamese: false,
          activeCardId: 'obsolete-removed-card',
          phase: 'recall',
          hintShown: false,
          feedback: null,
        } satisfies PracticeState,
      },
    },
  })

  assert.ok(panel.find({ testId: 'empty-state' }))
  const rel = panel.find({ testId: 'next-due-relative' })
  assert.ok(rel)
  assert.equal(rel.props.at, futureProgress[deck[0].id].dueAt)
  assertCleanPanel(panel)
})

test('accepts curated alternatives regardless of case, punctuation, and spacing', async () => {
  const now = Date.now()
  const formalCard = deck.find((card) => card.id === 'greet-how-are-you-formal')
  assert.ok(formalCard && formalCard.alternatives?.length)

  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: {
            [formalCard.id]: { step: 0, dueAt: now - 10_000 },
          },
          showVietnamese: false,
          activeCardId: null,
          phase: 'preview',
          hintShown: false,
          feedback: null,
        } satisfies PracticeState,
      },
    },
  })

  await panel.type({ testId: 'answer-input' }, '  cómo   está  ', { submit: true })
  assert.equal(panel.find({ testId: 'feedback-callout' })?.props.tone, 'success')
  assert.equal(getPersistedState(panel).progress[formalCard.id]?.step, 1)
  assertCleanPanel(panel)
})

test('caps input maxLength and clamps oversized draft submissions before storing', async () => {
  panel = await mount(panelModule)
  await panel.press({ text: 'Hide and recall' })

  const input = panel.find({ testId: 'answer-input' })
  assert.ok(input)
  assert.equal(input.props.maxLength, MAX_ANSWER_LENGTH)

  const oversized = 'a'.repeat(MAX_ANSWER_LENGTH + 80)
  await panel.type({ testId: 'answer-input' }, oversized, { submit: true })

  const saved = getPersistedState(panel)
  assert.equal(saved.phase, 'feedback')
  assert.equal(saved.feedback?.result, 'incorrect')
  assert.equal(saved.feedback?.answer.length, MAX_ANSWER_LENGTH)
  assertCleanPanel(panel)
})

test('resumes a hint across sidebar revisits and schedules an assisted answer for tomorrow', async () => {
  const card = deck[0]
  const now = Date.now()
  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: stored({
          progress: { [card.id]: { step: 2, dueAt: now - 1000 } },
          showEnglish: false,
          activeCardId: card.id,
          phase: 'recall',
          feedback: null,
        }, 1),
      },
    },
  })

  assert.equal(panel.find({ testId: 'situation' })?.text, card.situation)
  assert.equal(panel.find({ testId: 'recall-hint' }), null)
  await panel.press({ text: 'Hint' })
  assert.equal(panel.find({ testId: 'recall-hint' })?.text, 'B… d…')
  assert.equal(getPersistedState(panel).hintShown, true)

  const saved = structuredClone(panel.persisted.plugin)
  await panel.unmount()
  panel = await mount(panelModule, { persisted: { plugin: saved } })
  assert.equal(panel.find({ testId: 'recall-hint' })?.text, 'B… d…')

  const before = Date.now()
  await panel.type({ testId: 'answer-input' }, card.spanish, { submit: true })
  const result = getPersistedState(panel)
  const { step, dueAt } = result.progress[card.id]
  assert.equal(result.feedback?.result, 'hinted')
  assert.equal(result.hintShown, false)
  assert.equal(step, 2)
  assert.ok(dueAt >= before + 86_400_000 && dueAt <= Date.now() + 86_400_000)
  await panel.press({ text: 'Next card' })
  assert.equal(panel.find({ testId: 'recall-hint' }), null)
  assertCleanPanel(panel)
})

test('migrates previous English preference to English-first without losing progress', async () => {
  const now = Date.now()
  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: stored(
          {
            progress: {
              [deck[0].id]: { step: 1, dueAt: now + 3_600_000 },
              badEntry: 'invalid',
            },
            showEnglish: true,
            activeCardId: deck[1].id,
            phase: 'recall',
          },
          2,
        ),
      },
    },
  })

  assert.equal(panel.find({ testId: 'prompt-english' })?.text, deck[1].english)
  assert.equal(panel.find({ testId: 'vietnamese-gloss' }), null)

  // Submitting writes back the migrated compact snapshot without invalid entries.
  await panel.type({ testId: 'answer-input' }, deck[1].spanish, { submit: true })
  const migrated = getPersistedState(panel)
  assert.equal(migrated.showVietnamese, false)
  assert.equal(migrated.progress.badEntry, undefined)
  assert.equal(migrated.progress[deck[0].id]?.step, 1)
  assert.equal(migrated.progress[deck[1].id]?.step, 1)
  assertCleanPanel(panel)
})

test('corrects the attempted variant and allows one retry at the original review time', async () => {
  const card = deck.find((item) => item.id === 'greet-how-are-you-formal')
  assert.ok(card)
  const dueAt = Date.now() + 86_400_000
  panel = await mount(panelModule, {
    persisted: {
      plugin: {
        [STATE_KEY]: stored({
          progress: { [card.id]: { step: 2, dueAt } },
          showVietnamese: true,
          activeCardId: card.id,
          phase: 'feedback',
          hintShown: false,
          feedback: { result: 'accent', answer: 'como esta' },
        }, 3),
      },
    },
  })

  assert.equal(panel.find({ testId: 'model-answer-spanish' })?.text, '¿Cómo está?')
  assert.match(panel.find({ testId: 'attempt-word-meaning' })?.text ?? '', /“como” means as or like/u)
  await panel.press({ text: 'Retry' })
  assert.equal(panel.find({ testId: 'model-answer-spanish' }), null)
  assert.equal(panel.find({ testId: 'show-hint-btn' }), null)

  const saved = structuredClone(panel.persisted.plugin)
  await panel.unmount()
  panel = await mount(panelModule, { persisted: { plugin: saved } })
  assert.equal(getPersistedState(panel).phase, 'retry')
  assert.equal(panel.find({ testId: 'vietnamese-gloss' })?.text, card.vietnamese)
  await panel.press({ text: 'áñ' })
  await panel.press({ text: '¿' })
  await panel.type({ testId: 'answer-input' }, 'C')
  await panel.press({ text: 'ó' })
  await panel.type({ testId: 'answer-input' }, 'mo est')
  await panel.press({ text: 'á' })
  await panel.type({ testId: 'answer-input' }, '?', { submit: true })

  const retried = getPersistedState(panel)
  assert.deepEqual(retried.progress[card.id], { step: 2, dueAt })
  assert.equal(retried.feedback?.result, 'correct')
  assert.equal(retried.feedback?.answer, '¿Cómo está?')
  assert.equal(retried.feedback?.retried, true)
  assert.equal(panel.find({ testId: 'retry-btn' }), null)
  assertCleanPanel(panel)
})
