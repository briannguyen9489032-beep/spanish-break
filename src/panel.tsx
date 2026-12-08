import {
  atom,
  Button,
  Callout,
  Heading,
  Input,
  Link,
  read,
  RelativeTime,
  Row,
  set,
  Stack,
  Switch,
  Text,
  ui,
  update,
  type IconName,
  type JsonValue,
  type OrcaNode,
  type PanelContext,
  type Tone,
} from 'orca'
import { deck, type Card as DeckCard, type DialogueTurn } from './deck.ts'
import { renderPronunciation, stopPronunciation } from './pronunciation.tsx'
import { renderQuickRecall, type QuickStep } from './quick.tsx'
import { renderSavedPhrases, renderSavePhraseButton, resetSavedSelection } from './saved.tsx'
import { renderTeaching } from './teach.tsx'
import { lookupAttemptWord } from './word-feedback.ts'
import {
  assessAnswer,
  expandSpanishShortcuts,
  gradeAnswer,
  nextDueAt,
  pickCard,
  recallHint,
  recordAttempt,
  type AttemptResult,
  type Progress,
} from './practice.ts'

export const STATE_KEY = 'spanish-break:state'
export const STATE_VERSION = 4
export const MAX_ANSWER_LENGTH = 160
const spanishCharacters = ['á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', '¿', '¡']

export type PracticePhase = 'preview' | 'recall' | 'retry' | 'feedback'

export type FeedbackSnapshot = {
  result: AttemptResult
  answer: string
  retried: boolean
}

export type PracticeState = {
  progress: Progress
  showVietnamese: boolean
  activeCardId: string | null
  phase: PracticePhase
  hintShown: boolean
  feedback: FeedbackSnapshot | null
}

function createDefaultState(): PracticeState {
  return {
    progress: {},
    showVietnamese: false,
    activeCardId: null,
    phase: 'preview',
    hintShown: false,
    feedback: null,
  }
}

function clampAnswer(value: string): string {
  return value.length > MAX_ANSWER_LENGTH ? value.slice(0, MAX_ANSWER_LENGTH) : value
}

function isAnswering(phase: PracticePhase): boolean {
  return phase === 'recall' || phase === 'retry'
}

function canRetry(feedback: FeedbackSnapshot): boolean {
  return !feedback.retried && (feedback.result === 'accent' || feedback.result === 'incorrect' || feedback.result === 'reveal')
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sanitizeProgress(raw: unknown): Progress {
  if (!isPlainObject(raw)) {
    return {}
  }
  const clean: Progress = {}
  for (const [cardId, entry] of Object.entries(raw)) {
    if (
      isPlainObject(entry) &&
      typeof entry.step === 'number' &&
      Number.isFinite(entry.step) &&
      typeof entry.dueAt === 'number' &&
      Number.isFinite(entry.dueAt)
    ) {
      clean[cardId] = { step: entry.step, dueAt: entry.dueAt }
    }
  }
  return clean
}

function migratePracticeState(storedValue: JsonValue, _fromVersion: number): PracticeState {
  if (!isPlainObject(storedValue)) {
    return createDefaultState()
  }

  const progress = sanitizeProgress(storedValue.progress)
  const showVietnamese = storedValue.showVietnamese === true
  const activeCardId = typeof storedValue.activeCardId === 'string' ? storedValue.activeCardId : null
  const rawPhase = storedValue.phase
  const parsedPhase: PracticePhase =
    rawPhase === 'preview' || rawPhase === 'recall' || rawPhase === 'retry' || rawPhase === 'feedback'
      ? rawPhase
      : 'preview'

  let feedback: FeedbackSnapshot | null = null
  if (parsedPhase === 'feedback' && isPlainObject(storedValue.feedback)) {
    const result = storedValue.feedback.result
    if (result === 'correct' || result === 'hinted' || result === 'accent' || result === 'incorrect' || result === 'reveal') {
      feedback = {
        result,
        answer: typeof storedValue.feedback.answer === 'string' ? clampAnswer(storedValue.feedback.answer) : '',
        retried: storedValue.feedback.retried === true,
      }
    }
  }

  return {
    progress,
    showVietnamese,
    activeCardId,
    phase: parsedPhase === 'feedback' && !feedback ? 'recall' : parsedPhase,
    hintShown: parsedPhase === 'recall' && storedValue.hintShown === true,
    feedback,
  }
}

const stateAtom = atom<PracticeState>(STATE_KEY, createDefaultState(), {
  persist: 'plugin',
  version: STATE_VERSION,
  migrate: migratePracticeState,
})

// Keep raw input draft out of the persisted snapshot so typing with Telex/dead keys never churns disk writes.
const draftAtom = atom('spanish-break:draft', '')
const answerRequiredAtom = atom(false)
const characterKeysAtom = atom<'closed' | 'lowercase' | 'uppercase'>('closed')
const dialogueAtom = atom(false)
const panelViewAtom = atom<'cards' | 'teach' | 'saved'>('cards')

type QuickSession = { cardId: string; step: QuickStep } | { step: 'done' }
const quickSessionAtom = atom<QuickSession | null>(null)

function findCardById(cardId: string | null): DeckCard | null {
  if (!cardId) {
    return null
  }
  return deck.find((item) => item.id === cardId) ?? null
}

function pickNextState(current: PracticeState, now: number): PracticeState {
  const picked = pickCard(deck, current.progress, now)
  if (!picked) {
    return {
      ...current,
      activeCardId: null,
      phase: 'preview',
      hintShown: false,
      feedback: null,
    }
  }
  return {
    ...current,
    activeCardId: picked.card.id,
    phase: picked.kind === 'review' ? 'recall' : 'preview',
    hintShown: false,
    feedback: null,
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push({ dispose: stopPronunciation })
  const current = read(stateAtom)
  const existing = findCardById(current.activeCardId)

  if (existing) {
    if (current.phase === 'feedback' && !current.feedback) {
      const fallbackPhase: PracticePhase = Object.hasOwn(current.progress, existing.id)
        ? 'recall'
        : 'preview'
      set(stateAtom, { ...current, phase: fallbackPhase, hintShown: false, feedback: null })
      handleDraftChange('')
      return
    }
    if (!isAnswering(current.phase)) {
      handleDraftChange('')
    }
    return
  }

  const next = pickNextState(current, Date.now())
  if (
    next.activeCardId !== current.activeCardId ||
    next.phase !== current.phase ||
    next.feedback !== current.feedback ||
    next.hintShown !== current.hintShown
  ) {
    set(stateAtom, next)
  }
  handleDraftChange('')
}

function handleToggleVietnamese(checked: boolean): void {
  update(stateAtom, (prev) => ({ ...prev, showVietnamese: checked }))
}

function startQuickRecall(): void {
  const current = read(stateAtom)
  if (current.activeCardId && (current.phase === 'preview' || current.phase === 'recall')) {
    stopPronunciation()
    set(quickSessionAtom, { cardId: current.activeCardId, step: current.phase === 'preview' ? 'study' : 'recall' })
  }
}

function advanceQuickRecall(): void {
  const session = read(quickSessionAtom)
  if (session?.step === 'study' || session?.step === 'recall') {
    stopPronunciation()
    set(quickSessionAtom, { ...session, step: session.step === 'study' ? 'recall' : 'answer' })
  }
}

function rateQuickRecall(remembered: boolean): void {
  const session = read(quickSessionAtom)
  const current = read(stateAtom)
  if (session?.step !== 'answer' || current.activeCardId !== session.cardId) {
    return
  }

  stopPronunciation()
  const result = remembered ? (current.hintShown ? 'hinted' : 'correct') : 'incorrect'
  const now = Date.now()
  const progress = recordAttempt(current.progress, session.cardId, result, now)
  set(stateAtom, pickNextState({ ...current, progress }, now))
  handleDraftChange('')
  set(characterKeysAtom, 'closed')
  set(dialogueAtom, false)
  set(quickSessionAtom, { step: 'done' })
}

function handleStartRecall(): void {
  const current = read(stateAtom)
  if (current.phase !== 'preview' || !findCardById(current.activeCardId)) {
    return
  }
  stopPronunciation()
  set(stateAtom, { ...current, phase: 'recall', hintShown: false, feedback: null })
  handleDraftChange('')
  set(dialogueAtom, false)
}

function handleToggleDialogue(): void {
  update(dialogueAtom, (open) => !open)
}

function handleShowHint(): void {
  const current = read(stateAtom)
  if (current.phase === 'recall' && !current.hintShown) {
    set(stateAtom, { ...current, hintShown: true })
  }
}

function handleRetry(): void {
  const current = read(stateAtom)
  if (current.phase === 'feedback' && current.feedback && canRetry(current.feedback)) {
    stopPronunciation()
    set(stateAtom, { ...current, phase: 'retry', hintShown: false, feedback: null })
    handleDraftChange('')
    set(dialogueAtom, false)
  }
}

function handleDraftChange(value: string): void {
  set(draftAtom, clampAnswer(value))
  set(answerRequiredAtom, false)
}

function handleInsertCharacter(character: string): void {
  const current = read(stateAtom)
  if (!isAnswering(current.phase) || !findCardById(current.activeCardId)) {
    return
  }
  update(draftAtom, (previous) => clampAnswer(previous + character))
  set(answerRequiredAtom, false)
}

function saveFeedback(current: PracticeState, card: DeckCard, result: AttemptResult, answer: string): void {
  const retried = current.phase === 'retry'
  set(stateAtom, {
    ...current,
    progress: retried ? current.progress : recordAttempt(current.progress, card.id, result, Date.now()),
    phase: 'feedback',
    hintShown: false,
    feedback: { result, answer, retried },
  })
  handleDraftChange('')
  set(characterKeysAtom, 'closed')
}

function handleSubmitAnswer(submittedValue?: string): void {
  const current = read(stateAtom)
  if (!isAnswering(current.phase)) {
    return
  }
  const card = findCardById(current.activeCardId)
  if (!card) {
    return
  }
  const storedAnswer = expandSpanishShortcuts(clampAnswer(submittedValue ?? read(draftAtom)))
  if (storedAnswer.trim().length === 0) {
    set(answerRequiredAtom, true)
    return
  }

  const grade = gradeAnswer(card, storedAnswer)
  const result = grade === 'correct' && current.hintShown ? 'hinted' : grade
  saveFeedback(current, card, result, storedAnswer)
}

function handleReveal(): void {
  const current = read(stateAtom)
  if (!isAnswering(current.phase)) {
    return
  }
  const card = findCardById(current.activeCardId)
  if (!card) {
    return
  }

  saveFeedback(current, card, 'reveal', '')
}

function handleNextCard(): void {
  const current = read(stateAtom)
  if (current.phase !== 'feedback') {
    return
  }
  stopPronunciation()
  set(stateAtom, pickNextState(current, Date.now()))
  handleDraftChange('')
  set(dialogueAtom, false)
}

function handleCheckDue(): void {
  const current = read(stateAtom)
  if (findCardById(current.activeCardId)) {
    return
  }
  const next = pickNextState(current, Date.now())
  if (next.activeCardId) {
    set(stateAtom, next)
    handleDraftChange('')
  }
}

type FeedbackPresentation = {
  tone: Tone
  icon: IconName
  title: string
  message: string
}

function getFeedbackPresentation(result: AttemptResult): FeedbackPresentation {
  switch (result) {
    case 'correct':
      return {
        tone: 'success',
        icon: 'check',
        title: 'Correct',
        message: 'Review scheduled.',
      }
    case 'hinted':
      return {
        tone: 'success',
        icon: 'check',
        title: 'Correct with a hint',
        message: 'Try recalling it again tomorrow.',
      }
    case 'accent':
      return {
        tone: 'warning',
        icon: 'warning',
        title: 'Missing accent',
        message: 'Check the accents in the model answer. Try again tomorrow.',
      }
    case 'incorrect':
      return {
        tone: 'danger',
        icon: 'error',
        title: 'Not quite',
        message: 'Check the model answer. This card returns in 10 minutes.',
      }
    case 'reveal':
      return {
        tone: 'neutral',
        icon: 'info',
        title: 'Answer revealed',
        message: 'Try recalling it again in 10 minutes.',
      }
  }
}

function renderDialogueTurn(turn: DialogueTurn, showVietnamese: boolean): OrcaNode {
  return (
    <Stack key="dialogue-turn" gap="none">
      <Text key="dialogue-spanish" size="sm">
        {turn.spanish}
      </Text>
      <Text key="dialogue-english" muted size="xs">
        {turn.english}
      </Text>
      {showVietnamese ? (
        <Text key="dialogue-vietnamese" muted size="xs">
          {turn.vietnamese}
        </Text>
      ) : null}
    </Stack>
  )
}

function renderFeedback(
  card: DeckCard,
  feedback: FeedbackSnapshot,
  dialogue: { before: OrcaNode; after: OrcaNode },
  showVietnamese: boolean,
): OrcaNode {
  const info = getFeedbackPresentation(feedback.result)
  const model = feedback.result === 'accent' ? assessAnswer(card, feedback.answer).model : card.spanish
  const isMistake = feedback.result === 'accent' || feedback.result === 'incorrect'
  const word = isMistake ? lookupAttemptWord(feedback.answer, feedback.result === 'accent' ? model : undefined) : null
  const dictionary = word ? <Link key="attempt-dictionary" href={word.url}>Cambridge ↗</Link> : null
  const showLookupOnly = word && !word.meaning

  return (
    <Stack key="feedback-block" gap="xs">
      <Callout key="feedback-callout" tone={info.tone} icon={info.icon} title={info.title}>
        <Text key="feedback-message" size="sm">
          {feedback.retried ? 'Your next review is still scheduled.' : info.message}
        </Text>
      </Callout>
      <Stack key="model-answer" gap="xs">
        {dialogue.before}
        <Text key="model-answer-spanish" weight="semibold" size="md">
          {model}
        </Text>
        {renderPronunciation(card, model)}
        {dialogue.after}
        {isMistake && (!word?.meaning || feedback.result === 'accent') ? (
          <Text key="submitted-answer" muted size="xs">
            {`You typed “${feedback.answer}”`}
            {showLookupOnly ? ' · ' : null}{showLookupOnly ? dictionary : null}
          </Text>
        ) : null}
        {word?.meaning ? (
          <Stack key="attempt-word" gap="none">
            <Text key="attempt-word-meaning" size="xs">
              {`“${word.term}” means ${word.meaning.english}.`}
              {word.contrast ? ` “${word.contrast.term}” means ${word.contrast.meaning.english}.` : null}
              {' '}{dictionary}
            </Text>
            {showVietnamese ? (
              <Text key="attempt-word-vietnamese" muted size="xs">
                {`“${word.term}” nghĩa là ${word.meaning.vietnamese}.`}
                {word.contrast ? ` “${word.contrast.term}” nghĩa là ${word.contrast.meaning.vietnamese}.` : null}
              </Text>
            ) : null}
          </Stack>
        ) : null}
        <Text key="feedback-note" muted size="xs">
          {card.note}
        </Text>
      </Stack>
      <Row key="feedback-actions" gap="xs" wrap>
        <Button
          key="next-card-btn"
          variant="solid"
          tone="accent"
          size="sm"
          icon="next"
          onPress={handleNextCard}
        >
          Next card
        </Button>
        {canRetry(feedback) ? (
          <Button key="retry-btn" variant="outline" size="sm" onPress={handleRetry}>
            Retry
          </Button>
        ) : null}
      </Row>
    </Stack>
  )
}

function renderCardContent(
  card: DeckCard,
  state: PracticeState,
  draft: string,
): OrcaNode {
  const answerRequired = read(answerRequiredAtom)
  const dialogueOpen = read(dialogueAtom)
  const characterKeys = read(characterKeysAtom)
  const characterKeysOpen = characterKeys !== 'closed'
  const turn = dialogueOpen ? renderDialogueTurn(card.dialogue, state.showVietnamese) : null
  const dialogue = {
    before: card.dialogue.position === 'before' ? turn : null,
    after: card.dialogue.position === 'after' ? turn : null,
  }

  return (
    <Stack key="practice-card" gap="xs">
      <Row key="card-meta" justify="between" align="center" gap="xs" wrap>
        <Text key="situation" muted size="xs">
          {card.situation}
        </Text>
        {state.phase === 'recall' ? (
          <Button
            key="show-hint-btn"
            variant="ghost"
            size="xs"
            onPress={handleShowHint}
            disabled={state.hintShown}
          >
            Hint
          </Button>
        ) : state.phase === 'retry' ? (
          <Text key="kind" muted size="xs">
            Retry
          </Text>
        ) : (
          <Button
            key="dialogue-toggle"
            variant="ghost"
            size="xs"
            tooltip={dialogueOpen ? 'Hide dialogue' : 'Read the phrase in a dialogue'}
            onPress={handleToggleDialogue}
          >
            {dialogueOpen ? 'Hide' : 'Dialogue'}
          </Button>
        )}
      </Row>

      {state.phase === 'preview' ? dialogue.before : null}
      {state.phase === 'preview' ? (
        <Text key="preview-spanish" weight="semibold" size="md">
          {card.spanish}
        </Text>
      ) : null}

      <Stack key="prompt-block" gap="xs">
        <Text
          key="prompt-english"
          weight={state.phase === 'preview' ? 'regular' : 'semibold'}
          size="sm"
        >
          {card.english}
        </Text>
        {state.showVietnamese ? (
          <Text key="vietnamese-gloss" muted size="xs">
            {card.vietnamese}
          </Text>
        ) : null}
      </Stack>

      {state.phase === 'preview' ? dialogue.after : null}
      {state.phase === 'preview' ? (
        <Stack key="preview-block" gap="xs">
          {renderPronunciation(card)}
          <Text key="preview-note" muted size="xs">
            {card.note}
          </Text>
          <Row key="preview-actions" gap="xs" wrap>
            <Button
              key="start-recall-btn"
              variant="solid"
              tone="accent"
              size="sm"
              icon="play"
              onPress={handleStartRecall}
            >
              Hide and recall
            </Button>
          </Row>
        </Stack>
      ) : null}

      {isAnswering(state.phase) ? (
        <Stack key="recall-block" gap="xs">
          {state.hintShown ? (
            <Text key="recall-hint" muted size="sm">
              {recallHint(card.spanish)}
            </Text>
          ) : null}
          <Input
            key="answer-input"
            label="Type in Spanish"
            labelHidden
            placeholder="Type in Spanish…"
            maxLength={MAX_ANSWER_LENGTH}
            invalid={answerRequired}
            value={draft}
            onChange={handleDraftChange}
            onSubmit={handleSubmitAnswer}
          />
          {answerRequired ? (
            <Text key="answer-required" tone="danger" size="xs">Type an answer before checking.</Text>
          ) : (
            <Text key="spanish-shortcuts" muted size="xs">
              {characterKeysOpen
                ? `Add ' after a vowel for an accent, n~ for ñ, and u~ for ü. Start with ?? for ¿ or !! for ¡.`
                : `Type a' for á or n~ for ñ, then press Enter.`}
            </Text>
          )}
          <Row key="recall-actions" gap="xs" align="center" wrap>
            <Button
              key="submit-answer-btn"
              variant="solid"
              tone="accent"
              size="sm"
              icon="check"
              onPress={() => handleSubmitAnswer()}
            >
              Check
            </Button>
            <Button
              key="spanish-characters-toggle"
              variant={characterKeysOpen ? 'solid' : 'outline'}
              size="sm"
              tooltip={characterKeysOpen ? 'Hide Spanish characters' : 'Show Spanish characters'}
              onPress={() => set(characterKeysAtom, characterKeysOpen ? 'closed' : 'lowercase')}
            >
              áñ
            </Button>
            <Button
              key="reveal-btn"
              variant="ghost"
              size="sm"
              onPress={handleReveal}
            >
              Show answer
            </Button>
          </Row>
          {characterKeysOpen ? (
            <Row key="spanish-character-keys" gap="xs" wrap>
              {spanishCharacters.map((character) => {
                const keyText = characterKeys === 'uppercase' ? character.toUpperCase() : character
                return (
                  <Button
                    key={`spanish-character-${character.codePointAt(0)}`}
                    variant="outline"
                    size="xs"
                    disabled={draft.length >= MAX_ANSWER_LENGTH}
                    onPress={() => handleInsertCharacter(keyText)}
                  >
                    {keyText}
                  </Button>
                )
              })}
              <Button
                key="spanish-character-case"
                variant={characterKeys === 'uppercase' ? 'solid' : 'ghost'}
                size="xs"
                tooltip={characterKeys === 'uppercase' ? 'Switch to lowercase' : 'Switch to uppercase'}
                onPress={() => set(characterKeysAtom, characterKeys === 'uppercase' ? 'lowercase' : 'uppercase')}
              >
                ⇧
              </Button>
            </Row>
          ) : null}
        </Stack>
      ) : null}

      {state.phase === 'feedback' && state.feedback ? renderFeedback(card, state.feedback, dialogue, state.showVietnamese) : null}
    </Stack>
  )
}

function renderEmptyView(progress: Progress): OrcaNode {
  const dueAt = nextDueAt(deck, progress)
  const hasDueTime = dueAt !== null

  return (
    <Stack key="empty-state" gap="xs" align="start">
      <Text size="sm" weight="semibold">
        {hasDueTime ? 'No cards due' : 'No practice cards'}
      </Text>
      {hasDueTime ? (
        <>
          <Text key="next-due-text" muted size="sm">
            {'Next review '}
            {ui.has('RelativeTime') ? (
              <RelativeTime key="next-due-relative" at={dueAt} format="long" />
            ) : (
              new Date(dueAt).toLocaleString('en')
            )}
          </Text>
          <Button
            key="check-due-btn"
            variant="outline"
            size="sm"
            icon="refresh"
            onPress={handleCheckDue}
          >
            Check for reviews
          </Button>
        </>
      ) : null}
    </Stack>
  )
}

export default function SpanishBreakPanel(): OrcaNode {
  const state = read(stateAtom)
  const draft = read(draftAtom)
  const view = read(panelViewAtom)
  const quickSession = read(quickSessionAtom)
  const activeCard = findCardById(state.activeCardId)
  const learnedCount = deck.filter((card) => Object.hasOwn(state.progress, card.id)).length
  const canStartQuick = activeCard && (state.phase === 'preview' || state.phase === 'recall')
  const inCards = view === 'cards' && !quickSession
  const canSave = activeCard && (
    quickSession ? quickSession.step === 'study' || quickSession.step === 'answer' :
      inCards && (state.phase === 'preview' || state.phase === 'feedback')
  )

  let content: OrcaNode
  if (quickSession?.step === 'done') {
    content = <Text key="quick-done" size="sm">One card done. Your next review is scheduled.</Text>
  } else if (quickSession && activeCard) {
    content = renderQuickRecall(activeCard, quickSession.step, state.showVietnamese, advanceQuickRecall, rateQuickRecall)
  } else if (view === 'teach') {
    content = renderTeaching(state.showVietnamese)
  } else if (view === 'saved') {
    content = renderSavedPhrases(state.showVietnamese)
  } else {
    content = activeCard ? renderCardContent(activeCard, state, draft) : renderEmptyView(state.progress)
  }

  return (
    <Stack key="root-stack" gap="sm">
      <Row key="header-row" justify="between" align="center" gap="xs" wrap>
        <Heading level={3}>Spanish Break</Heading>
        <Row key="options-row" align="center" gap="sm" wrap>
          {view === 'cards' ? (
            <Text key="deck-progress" muted size="xs">
              {`${learnedCount}/${deck.length}`}
            </Text>
          ) : null}
          <Switch
            key="vietnamese-toggle"
            label="Vietnamese"
            checked={state.showVietnamese}
            onChange={handleToggleVietnamese}
          />
        </Row>
      </Row>

      {content}
      <Row key="panel-navigation" gap="xs" wrap>
        {inCards ? (
          <Button key="open-teaching" variant="ghost" size="xs" onPress={() => {
            stopPronunciation()
            set(panelViewAtom, 'teach')
          }}>
            Teach
          </Button>
        ) : (
          <Button key="back-to-cards" variant="ghost" size="xs" onPress={() => {
            stopPronunciation()
            set(quickSessionAtom, null)
            set(panelViewAtom, 'cards')
          }}>
            Back to cards
          </Button>
        )}
        {inCards && canStartQuick ? (
          <Button key="start-quick" variant="ghost" size="xs" onPress={startQuickRecall}>Quick recall</Button>
        ) : null}
        {inCards ? (
          <Button key="open-saved" variant="ghost" size="xs" onPress={() => {
            resetSavedSelection()
            set(panelViewAtom, 'saved')
          }}>
            Saved
          </Button>
        ) : null}
        {canSave ? renderSavePhraseButton(activeCard) : null}
      </Row>
    </Stack>
  )
}
