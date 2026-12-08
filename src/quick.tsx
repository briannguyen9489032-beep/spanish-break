import { Button, Row, Stack, Text, type OrcaNode } from 'orca'
import type { Card } from './deck.ts'
import { renderPronunciation } from './pronunciation.tsx'

export type QuickStep = 'study' | 'recall' | 'answer'

export function renderQuickRecall(
  card: Card,
  step: QuickStep,
  showVietnamese: boolean,
  advance: () => void,
  rate: (remembered: boolean) => void,
): OrcaNode {
  return (
    <Stack key="quick-recall" gap="xs">
      <Text key="quick-situation" muted size="xs">{card.situation}</Text>
      <Text key="quick-prompt" weight="semibold" size="sm">{card.english}</Text>
      {showVietnamese ? <Text key="quick-vietnamese" muted size="xs">{card.vietnamese}</Text> : null}
      {step === 'recall' ? (
        <Text key="quick-instruction" muted size="xs">Say it in Spanish, aloud or in your head.</Text>
      ) : (
        <Stack gap="xs">
          <Text key="quick-model" weight="semibold" size="md">{card.spanish}</Text>
          {renderPronunciation(card)}
        </Stack>
      )}

      {step === 'answer' ? (
        <Stack key="quick-rating" gap="xs">
          <Text muted size="xs">Did you recall the phrase before looking?</Text>
          <Row gap="xs" wrap>
            <Button variant="outline" size="sm" onPress={() => rate(true)}>Remembered</Button>
            <Button variant="ghost" size="sm" onPress={() => rate(false)}>Missed</Button>
          </Row>
        </Stack>
      ) : (
        <Row key="quick-advance" gap="xs">
          <Button variant="solid" tone="accent" size="sm" onPress={advance}>
            {step === 'study' ? 'Hide and recall' : 'Show answer'}
          </Button>
        </Row>
      )}
    </Stack>
  )
}
