import { defineCheck } from 'orca/testing'
import { deck } from './deck.ts'
import { STATE_KEY } from './panel.tsx'

const now = Date.now()
const futureProgress = Object.fromEntries(
  deck.map((card, index) => [
    card.id,
    { step: 1, dueAt: now + (index + 1) * 3_600_000 },
  ]),
)

export default defineCheck({
  newCard: {},
  reviewRecall: {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: {
            'greet-see-you-tomorrow': { step: 1, dueAt: now - 60_000 },
          },
          showVietnamese: true,
          activeCardId: 'greet-see-you-tomorrow',
          phase: 'recall',
          hintShown: false,
          feedback: null,
        },
      },
    },
  },
  feedbackAccent: {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: {
            'greet-good-morning': { step: 0, dueAt: now + 86_400_000 },
          },
          showVietnamese: false,
          activeCardId: 'greet-good-morning',
          phase: 'feedback',
          hintShown: false,
          feedback: {
            result: 'accent',
            answer: 'Buenos dias',
            retried: false,
          },
        },
      },
    },
  },
  allDone: {
    persisted: {
      plugin: {
        [STATE_KEY]: {
          progress: futureProgress,
          showVietnamese: false,
          activeCardId: null,
          phase: 'preview',
          hintShown: false,
          feedback: null,
        },
      },
    },
  },
})
