import { atom, Button, Heading, read, Row, Select, set, Stack, Text, update, type OrcaNode } from 'orca'
import { deck } from './deck.ts'

const lessons = [
  {
    id: 'greetings',
    title: 'Greet someone politely',
    cardId: 'greet-how-are-you-formal',
    goal: 'The learner can ask how someone is in a formal greeting.',
    practice: 'Play an older neighbor. Invite the learner to ask how you are, then reply “Bien, gracias.”',
    task: 'You meet a client in the afternoon. Say hello and ask how they are.',
    success: 'Listen for a greeting and a polite question using “está.” “Usted” is optional.',
    sample: {
      spanish: 'Buenas tardes. ¿Cómo está?',
      english: 'Good afternoon. How are you?',
      vietnamese: 'Chào buổi chiều. Anh/chị có khỏe không ạ?',
    },
  },
  {
    id: 'introductions',
    title: 'Introduce yourself',
    cardId: 'intro-my-name',
    goal: 'The learner can give their name in Spanish.',
    practice: 'Ask “¿Cómo te llamas?” Have the learner reply with their own name. Then ask them to introduce themselves as Elena.',
    task: 'You meet a classmate for the first time. Say hello and introduce yourself using your own name.',
    success: 'Listen for a greeting and the learner’s own name. “Me llamo,” “soy,” and “mi nombre es” all work.',
    sample: {
      spanish: 'Hola, me llamo Linh.',
      english: 'Hello, my name is Linh.',
      vietnamese: 'Xin chào, tôi tên là Linh.',
    },
  },
  {
    id: 'clarification',
    title: 'Ask someone to repeat',
    cardId: 'help-repeat-please',
    goal: 'The learner can politely ask to hear something again.',
    practice: 'Say “La cita es a las tres” once quickly. Wait for the learner to ask you to repeat it, then say it clearly.',
    task: 'At a station, you miss the platform number. Ask the person to repeat it politely.',
    success: 'Listen for a request to repeat and a polite form such as “¿Puede…?” or “por favor.”',
    sample: {
      spanish: '¿Puede repetir eso, por favor?',
      english: 'Could you repeat that, please?',
      vietnamese: 'Anh/chị nhắc lại giúp tôi được không?',
    },
  },
  {
    id: 'ordering',
    title: 'Order a drink',
    cardId: 'req-coffee-please',
    goal: 'The learner can order a drink politely in Spanish.',
    practice: 'Ask “¿Qué desea tomar?” Let the learner order coffee. Then show that “un té” means “a tea.”',
    task: 'You are having breakfast at a hotel. Order tea politely when the server asks what you would like.',
    success: 'Listen for “un té” and “por favor.” A full sentence is optional.',
    sample: {
      spanish: 'Un té, por favor.',
      english: 'A tea, please.',
      vietnamese: 'Cho tôi một tách trà, làm ơn.',
    },
  },
] as const

type LessonStage = 'model' | 'practice' | 'check'

type TeachingState = {
  lessonId: string
  stage: LessonStage
  sampleOpen: boolean
}

const teachingAtom = atom<TeachingState>({ lessonId: lessons[0].id, stage: 'model', sampleOpen: false })
const lessonOptions = lessons.map(({ id, title }) => ({ value: id, label: title }))

function chooseLesson(lessonId: string): void {
  if (lessons.some((lesson) => lesson.id === lessonId)) {
    set(teachingAtom, { lessonId, stage: 'model', sampleOpen: false })
  }
}

function moveTo(stage: LessonStage): void {
  update(teachingAtom, (state) => ({ ...state, stage, sampleOpen: false }))
}

function modelLine(
  line: { spanish: string; english: string; vietnamese: string },
  showVietnamese: boolean,
  key: string,
  speaker?: string,
): OrcaNode {
  return (
    <Stack key={key} gap="none">
      <Text weight="semibold" size="sm">
        {speaker ? <Text muted size="xs">{`${speaker} · `}</Text> : null}
        {line.spanish}
      </Text>
      <Text muted size="xs">{line.english}</Text>
      {showVietnamese ? <Text muted size="xs">{line.vietnamese}</Text> : null}
    </Stack>
  )
}

export function renderTeaching(showVietnamese: boolean): OrcaNode {
  const state = read(teachingAtom)
  const lesson = lessons.find((entry) => entry.id === state.lessonId) ?? lessons[0]
  const card = deck.find((entry) => entry.id === lesson.cardId)

  return (
    <Stack key="teaching-view" gap="sm">
      <Select label="Teaching lesson" labelHidden value={lesson.id} options={lessonOptions} onChange={chooseLesson} />
      <Text key="teaching-goal" size="sm">{lesson.goal}</Text>

      {state.stage === 'model' ? (
        <Stack key="teach-model" gap="xs">
          <Heading level={3}>Model</Heading>
          <Text muted size="xs">Read both lines aloud, then have the learner repeat their line.</Text>
          {card?.dialogue.position === 'before' ? modelLine(card.dialogue, showVietnamese, 'teacher-line', 'Teacher') : null}
          {card ? modelLine(card, showVietnamese, 'learner-line', 'Learner') : null}
          {card?.dialogue.position === 'after' ? modelLine(card.dialogue, showVietnamese, 'teacher-line', 'Teacher') : null}
          <Row gap="xs">
            <Button variant="solid" size="sm" tone="accent" onPress={() => moveTo('practice')}>Practice</Button>
          </Row>
        </Stack>
      ) : null}

      {state.stage === 'practice' ? (
        <Stack key="teach-practice" gap="xs">
          <Heading level={3}>Guided practice</Heading>
          <Text size="sm">{lesson.practice}</Text>
          <Row gap="xs" wrap>
            <Button variant="solid" size="sm" tone="accent" onPress={() => moveTo('check')}>Check</Button>
            <Button variant="ghost" size="sm" onPress={() => moveTo('model')}>Back</Button>
          </Row>
        </Stack>
      ) : null}

      {state.stage === 'check' ? (
        <Stack key="teach-check" gap="xs">
          <Heading level={3}>Try a new situation</Heading>
          <Text key="teaching-task" size="sm">{lesson.task}</Text>
          {state.sampleOpen ? (
            <Stack key="teaching-feedback" gap="xs">
              <Text key="teaching-success" muted size="xs">{lesson.success}</Text>
              {modelLine(lesson.sample, showVietnamese, 'teaching-sample')}
            </Stack>
          ) : null}
          <Row gap="xs" wrap>
            <Button
              variant="outline"
              size="sm"
              onPress={() => update(teachingAtom, (current) => ({ ...current, sampleOpen: !current.sampleOpen }))}
            >
              {state.sampleOpen ? 'Hide feedback' : 'Show feedback'}
            </Button>
            <Button variant="ghost" size="sm" onPress={() => moveTo('practice')}>Back</Button>
          </Row>
        </Stack>
      ) : null}
    </Stack>
  )
}
