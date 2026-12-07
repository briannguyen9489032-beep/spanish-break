import { normalizeAnswer } from './practice.ts'

type WordMeaning = { english: string; vietnamese: string; contrast?: string }

const meanings = new Map<string, WordMeaning>([
  ['si', { english: 'if or whether', vietnamese: 'nếu hoặc liệu', contrast: 'sí' }],
  ['sí', { english: 'yes', vietnamese: 'vâng hoặc có', contrast: 'si' }],
  ['hola', { english: 'hello', vietnamese: 'xin chào', contrast: 'ola' }],
  ['ola', { english: 'wave', vietnamese: 'sóng', contrast: 'hola' }],
  ['adiós', { english: 'goodbye', vietnamese: 'tạm biệt' }],
  ['gracias', { english: 'thank you', vietnamese: 'cảm ơn' }],
  ['perdón', { english: 'sorry or excuse me', vietnamese: 'xin lỗi' }],
  ['mañana', { english: 'tomorrow or morning', vietnamese: 'ngày mai hoặc buổi sáng' }],
  ['bien', { english: 'well or fine', vietnamese: 'tốt hoặc khỏe' }],
  ['agua', { english: 'water', vietnamese: 'nước' }],
  ['café', { english: 'coffee or café', vietnamese: 'cà phê hoặc quán cà phê' }],
  ['baño', { english: 'bathroom or bath', vietnamese: 'nhà vệ sinh hoặc việc tắm' }],
  ['como', { english: 'as or like, or I eat', vietnamese: 'như hoặc tôi ăn', contrast: 'cómo' }],
  ['cómo', { english: 'how in a question', vietnamese: 'thế nào trong câu hỏi', contrast: 'como' }],
  ['esta', { english: 'this, for a feminine noun', vietnamese: 'này, với danh từ giống cái', contrast: 'está' }],
  ['está', { english: 'is, for a state or location', vietnamese: 'chỉ trạng thái hoặc vị trí', contrast: 'esta' }],
  ['te', { english: 'you, as the object of a verb', vietnamese: 'bạn, làm tân ngữ', contrast: 'té' }],
  ['té', { english: 'tea', vietnamese: 'trà', contrast: 'te' }],
  ['tu', { english: 'your', vietnamese: 'của bạn', contrast: 'tú' }],
  ['tú', { english: 'you, as the subject', vietnamese: 'bạn, làm chủ ngữ', contrast: 'tu' }],
  ['el', { english: 'the, for a masculine noun', vietnamese: 'mạo từ cho danh từ giống đực', contrast: 'él' }],
  ['él', { english: 'he', vietnamese: 'anh ấy', contrast: 'el' }],
  ['donde', { english: 'where, as in the place where', vietnamese: 'nơi mà', contrast: 'dónde' }],
  ['dónde', { english: 'where in a question', vietnamese: 'ở đâu trong câu hỏi', contrast: 'donde' }],
])

export function lookupAttemptWord(answer: string, accentModel?: string) {
  const words = normalizeAnswer(answer).split(' ')
  const modelWords = accentModel === undefined ? null : normalizeAnswer(accentModel).split(' ')
  const term = modelWords
    ? words.find((word, index) => {
        const expected = modelWords[index]
        return expected && word !== expected && meanings.get(word)?.contrast === expected
      })
    : words.length === 1 ? words[0] : undefined
  if (!term || !/^[a-záéíóúüñ]{1,32}$/u.test(term)) return null

  const meaning = meanings.get(term)
  const contrast = meaning?.contrast ? meanings.get(meaning.contrast) : undefined
  return {
    term,
    meaning,
    contrast: contrast && meaning?.contrast ? { term: meaning.contrast, meaning: contrast } : undefined,
    url: `https://dictionary.cambridge.org/search/spanish-english/direct/?q=${encodeURIComponent(term)}`,
  }
}
