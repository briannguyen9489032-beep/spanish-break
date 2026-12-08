import { atom, Button, IconButton, List, ListItem, read, Row, set, Stack, Text, update, type OrcaNode } from 'orca'
import { deck, type Card } from './deck.ts'
import { renderPronunciation, stopPronunciation } from './pronunciation.tsx'

const savedAtom = atom<string[]>('spanish-break:saved-phrases', [], { persist: 'plugin', version: 1 })
const selectedAtom = atom<{ id: string; revealed: boolean } | null>(null)

export function resetSavedSelection(): void {
  stopPronunciation()
  set(selectedAtom, null)
}

export function renderSavePhraseButton(card: Card): OrcaNode {
  const saved = read(savedAtom).includes(card.id)
  const label = saved ? 'Remove from saved phrases' : 'Save phrase'

  return (
    <IconButton
      key="save-phrase"
      icon="star"
      label={label}
      tooltip={label}
      tone={saved ? 'accent' : 'neutral'}
      size="xs"
      onPress={() => update(savedAtom, (ids) => (
        ids.includes(card.id) ? ids.filter((id) => id !== card.id) : [card.id, ...ids]
      ))}
    />
  )
}

export function renderSavedPhrases(showVietnamese: boolean): OrcaNode {
  const cards = read(savedAtom).flatMap((id) => deck.find((card) => card.id === id) ?? [])
  const selection = read(selectedAtom)
  const card = cards.find((item) => item.id === selection?.id)

  if (card && selection) {
    return (
      <Stack key="saved-recall" gap="xs">
        <Text key="saved-situation" muted size="xs">{card.situation}</Text>
        <Text key="saved-prompt" weight="semibold" size="sm">{card.english}</Text>
        {showVietnamese ? <Text key="saved-vietnamese" muted size="xs">{card.vietnamese}</Text> : null}
        {selection.revealed ? (
          <Stack key="saved-answer" gap="xs">
            <Text key="saved-spanish" weight="semibold" size="md">{card.spanish}</Text>
            {renderPronunciation(card)}
            <Text muted size="xs">{card.note}</Text>
          </Stack>
        ) : (
          <Text muted size="xs">Say it in Spanish, aloud or in your head.</Text>
        )}
        <Row gap="xs" wrap>
          {selection.revealed ? null : (
            <Button variant="solid" tone="accent" size="sm" onPress={() => set(selectedAtom, { id: card.id, revealed: true })}>
              Show Spanish
            </Button>
          )}
          <Button variant="ghost" size="sm" onPress={resetSavedSelection}>Saved list</Button>
          {renderSavePhraseButton(card)}
        </Row>
      </Stack>
    )
  }

  return cards.length ? (
    <List key="saved-phrases" label="Saved phrases">
      {cards.map((item) => (
        <ListItem
          key={item.id}
          title={item.english}
          description={item.situation}
          onPress={() => set(selectedAtom, { id: item.id, revealed: false })}
        />
      ))}
    </List>
  ) : (
    <Text key="saved-empty" muted size="sm">Use the star when a Spanish phrase is visible to save it here.</Text>
  )
}
