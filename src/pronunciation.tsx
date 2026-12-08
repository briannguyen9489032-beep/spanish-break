import { atom, Button, read, Row, set, Stack, Text, type OrcaNode } from 'orca'
import type { Card } from './deck.ts'

const failedClipAtom = atom<string | null>(null)
let currentAudio: HTMLAudioElement | undefined

export function stopPronunciation(): void {
  currentAudio?.pause()
  currentAudio = undefined
}

async function playPronunciation(clip: string, rate: number): Promise<void> {
  stopPronunciation()
  set(failedClipAtom, null)
  if (typeof Audio !== 'function') {
    set(failedClipAtom, clip)
    return
  }

  const audio = new Audio(new URL(`./audio/${clip}.ogg`, import.meta.url).href)
  currentAudio = audio
  audio.playbackRate = rate
  try {
    await audio.play()
  } catch {
    if (currentAudio === audio) {
      currentAudio = undefined
      set(failedClipAtom, clip)
    }
  }
}

export function renderPronunciation(card: Card, phrase = card.spanish): OrcaNode {
  const alternative = card.alternatives?.indexOf(phrase) ?? -1
  const clip = alternative < 0 || phrase === card.spanish ? card.id : `${card.id}-alt-${alternative + 1}`

  return (
    <Stack key="pronunciation" gap="xs">
      <Row gap="xs" wrap>
        <Button key="listen" variant="outline" size="xs" icon="play" onPress={() => playPronunciation(clip, 1)}>
          Listen
        </Button>
        <Button key="listen-slow" variant="ghost" size="xs" tooltip="Play at 75% speed" onPress={() => playPronunciation(clip, 0.75)}>
          Slow
        </Button>
      </Row>
      {read(failedClipAtom) === clip ? (
        <Text key="pronunciation-error" tone="warning" size="xs">Couldn’t play the audio. Try Listen again.</Text>
      ) : null}
    </Stack>
  )
}
