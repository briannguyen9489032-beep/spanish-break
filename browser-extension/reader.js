import { cambridgeLookupUrl, cleanText, duePhrase, reviewPhrase, safeSource, savePhrase, translationUrl } from './core.js';
import { dialogues } from './dialogues.js';

const get = (id) => document.getElementById(id);
const spanish = get('spanish');
const meaning = get('meaning');
const target = get('target');
const status = get('status');
const storeKey = 'spanish-break-reader:phrases';
const draftKey = 'spanish-break-reader:translation-draft';
const provider = get('provider');
const claudeManual = get('claude-manual');
const practiceAudio = get('practice-audio');
let source = {};
let cards = [];
let view = 'read';
let dialogueIndex = 0;
let reviewing = null;
let revealed = false;
let busy = false;
let useDevice = typeof globalThis.Translator?.create === 'function';

function report(message = '') {
  status.textContent = message;
  status.hidden = !message;
}

function showProvider() {
  get('translate').textContent = useDevice ? 'Translate on device' : 'Translate online';
  provider.textContent = useDevice
    ? 'Uses your browser’s translator. The first use may download a language model.'
    : 'Translate online sends the Spanish text above to MyMemory.';
}

function updateActions() {
  const hasSpanish = Boolean(cleanText(spanish.value));
  get('translate').disabled = busy || !hasSpanish;
  get('dictionary').disabled = busy || !hasSpanish;
  get('speak').disabled = !hasSpanish;
  get('claude-voice').disabled = busy || !hasSpanish;
  get('claude-open').disabled = busy;
  get('save').disabled = busy || !hasSpanish || !cleanText(meaning.value);
  get('inline').disabled = get('save').disabled;
}

function setBusy(value) {
  busy = value;
  get('capture-selection').disabled = value;
  get('capture-paragraph').disabled = value;
  updateActions();
}

function readPage(paragraph) {
  const selection = window.getSelection();
  const node = selection?.anchorNode;
  const anchor = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  if (anchor?.closest('input, textarea, [contenteditable]:not([contenteditable="false"])')) return null;
  const block = anchor?.closest('p, li, blockquote, dd, h1, h2, h3');
  const firstParagraph = document.querySelector('article p, main p');
  const context = (block ?? (paragraph ? firstParagraph : null))?.innerText.trim() ?? '';
  const text = paragraph ? context : selection?.toString().trim();
  return text ? { text: text.slice(0, 2_000), context: context.slice(0, 600), sourceTitle: document.title, source: location.href } : null;
}

function showBilingualCard(original, translated, lang) {
  document.getElementById('spanish-break-reader-overlay')?.remove();
  const host = document.createElement('aside');
  host.id = 'spanish-break-reader-overlay';
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    :host { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; max-width: min(400px, calc(100vw - 32px)); }
    section { font: 15px/1.5 system-ui, sans-serif; padding: 12px 15px; max-height: 65vh; overflow: auto;
      border: 1px solid #44796c; border-radius: 8px; background: #142720; color: #eff8f4; overflow-wrap: anywhere; }
    button { float: right; margin: 0 0 5px 8px; color: inherit; border: 1px solid #82ae9e; border-radius: 4px;
      padding: 2px 6px; background: transparent; cursor: pointer; }
    p { margin: 0 0 6px; } p + p { color: #b9ddd0; margin-bottom: 0; }
  `;
  const section = document.createElement('section');
  section.setAttribute('aria-label', 'Spanish Break bilingual selection');
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', () => host.remove());
  section.addEventListener('keydown', (event) => { if (event.key === 'Escape') host.remove(); });
  const first = document.createElement('p');
  first.lang = 'es';
  first.textContent = original;
  const second = document.createElement('p');
  second.lang = lang;
  second.textContent = translated;
  section.append(close, first, second);
  root.append(style, section);
  document.body.append(host);
}

async function runInTab(func, args = []) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null) throw new Error('Open a regular page in your browser first.');
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
    return result?.result;
  } catch {
    throw new Error('This page cannot be read. You can paste Spanish into the reader.');
  }
}

async function capture(paragraph, reportMissing = true) {
  const passage = await runInTab(readPage, [paragraph]);
  if (!reportMissing && spanish.value) return;
  if (!passage?.text) {
    if (reportMissing) report(paragraph ? 'Select part of a paragraph first.' : 'Highlight a Spanish phrase on the page first.');
    return;
  }
  source = { context: passage.context, sourceTitle: passage.sourceTitle, source: safeSource(passage.source) };
  spanish.value = passage.text;
  meaning.value = '';
  claudeManual.hidden = true;
  report();
  updateActions();
}

function decodeTranslation(text) {
  const entities = { amp: '&', quot: '"', apos: "'", '#39': "'", lt: '<', gt: '>' };
  return text.replace(/&(amp|quot|apos|#39|lt|gt);/gu, (_, name) => entities[name]);
}

async function translate() {
  const input = cleanText(spanish.value);
  const language = target.value;
  if (!input || busy) return;
  setBusy(true);
  get('external-translation').hidden = true;
  report('Translating…');
  try {
    let text;
    if (useDevice) {
      const options = { sourceLanguage: 'es', targetLanguage: language };
      try {
        if (await Translator.availability(options) === 'unavailable') throw new Error('Unavailable');
        const translator = await Translator.create(options);
        try {
          text = await translator.translate(input);
        } finally {
          translator.destroy();
        }
      } catch {
        useDevice = false;
        showProvider();
        throw new Error('The on-device translator is unavailable. You can choose Translate online or type a meaning.');
      }
    } else {
      const response = await fetch(translationUrl(input, language), {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(12_000),
      });
      const data = await response.json();
      if (!response.ok || Number(data.responseStatus) !== 200 || typeof data.responseData?.translatedText !== 'string') {
        throw new Error('The translation service is unavailable or its daily quota was reached.');
      }
      text = decodeTranslation(data.responseData.translatedText);
    }
    if (input !== cleanText(spanish.value) || language !== target.value) {
      report('The source or language changed. Translate the current text when ready.');
      return;
    }
    meaning.value = cleanText(text).slice(0, 4_000);
    report(meaning.value ? 'Translation ready.' : 'The translator returned no text.');
  } catch (error) {
    report(error.name === 'TimeoutError' ? 'Translation timed out. Try again.' : error.message);
    get('external-translation').hidden = false;
  } finally {
    setBusy(false);
  }
}

async function openExternalTranslation() {
  const input = cleanText(spanish.value);
  if (!input) return;
  const url = new URL('https://translate.google.com/');
  url.search = new URLSearchParams({ sl: 'es', tl: target.value, text: input, op: 'translate' });
  await openWithDraft(url.href, 'translation');
}

async function openWithDraft(url, resume) {
  await chrome.storage.local.set({
    [draftKey]: { ...source, text: spanish.value.trim(), meaning: meaning.value, target: target.value, resume },
  });
  await chrome.tabs.create({ url });
}

async function openDictionary() {
  if (busy) return;
  const selected = spanish.value.slice(spanish.selectionStart, spanish.selectionEnd).trim();
  const url = cambridgeLookupUrl(selected || spanish.value);
  setBusy(true);
  try {
    report();
    await openWithDraft(url.href, 'dictionary');
  } finally {
    setBusy(false);
  }
}

async function openClaude(copyPrompt) {
  const text = spanish.value.trim();
  if (!text || busy) return;
  setBusy(true);
  try {
    if (copyPrompt) {
      const prompt = `Read the Spanish passage below aloud slowly and clearly. Say only the passage.\n\n${text}`;
      const copied = await navigator.clipboard?.writeText(prompt).then(() => true, () => false);
      if (text !== spanish.value.trim()) {
        report('The Spanish text changed. Choose Claude Voice again for the current text.');
        return;
      }
      if (!copied) {
        const manualPrompt = get('claude-prompt');
        manualPrompt.value = prompt;
        claudeManual.hidden = false;
        manualPrompt.focus();
        manualPrompt.select();
        report('Copy the selected prompt, then open Claude.');
        return;
      }
      claudeManual.hidden = true;
      report('Prompt copied. Paste it in Claude and use Voice Mode to listen.');
    }
    await openWithDraft('https://claude.ai/new', 'claude');
  } finally {
    setBusy(false);
  }
}

function speak(text, onUnavailable = () => {}) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    report('Speech playback is unavailable in this browser.');
    onUnavailable();
    return;
  }
  const voice = speechSynthesis.getVoices().find((item) => item.localService && /^es(?:-|$)/iu.test(item.lang));
  if (!voice) {
    report('Enable a Spanish speech voice in your system or browser to listen here.');
    onUnavailable();
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(cleanText(text));
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = 0.9;
  utterance.onerror = ({ error }) => {
    if (error === 'canceled' || error === 'interrupted') return;
    report('The Spanish voice could not play this phrase.');
    onUnavailable();
  };
  speechSynthesis.speak(utterance);
  report();
}

function showPracticeQuestion(show) {
  get('practice-question').hidden = !show;
  get('read-question').textContent = show ? 'Hide prompt' : 'Read prompt';
  get('read-question').setAttribute('aria-expanded', String(show));
}

function renderDialogue() {
  const dialogue = dialogues[dialogueIndex];
  get('practice-situation').textContent = dialogue.situation;
  get('practice-question').textContent = dialogue.question;
  get('practice-answer').textContent = dialogue.answer;
  get('practice-english').textContent = dialogue.english;
  get('practice-vietnamese').textContent = dialogue.vietnamese;
  get('practice-vietnamese').hidden = target.value !== 'vi';
  get('practice-feedback').hidden = true;
  get('show-reply').hidden = false;
  get('practice-instruction').hidden = false;
  showPracticeQuestion(false);
}

async function playDialogueLine(line) {
  const dialogue = dialogues[dialogueIndex];
  window.speechSynthesis?.cancel();
  report();
  practiceAudio.src = `audio/${dialogue.id}-${line}.ogg`;
  const src = practiceAudio.src;
  try {
    await practiceAudio.play();
  } catch (error) {
    if (error.name === 'AbortError' || view !== 'practice' || practiceAudio.src !== src || dialogue !== dialogues[dialogueIndex]) return;
    speak(dialogue[line], () => {
      if (line === 'question' && view === 'practice' && dialogue === dialogues[dialogueIndex]) showPracticeQuestion(true);
    });
  }
}

async function loadCards() {
  const stored = await chrome.storage.local.get(storeKey);
  return Array.isArray(stored[storeKey]) ? stored[storeKey] : [];
}

async function changeCards(change) {
  cards = change(await loadCards());
  await chrome.storage.local.set({ [storeKey]: cards });
}

function renderReview() {
  const now = Date.now();
  const due = cards.filter((card) => card.dueAt <= now).length;
  get('review-count').textContent = due ? `${due} due` : cards.length ? 'No phrases due right now.' : 'Save a translated phrase to start reviewing.';
  get('review-card').hidden = !reviewing;
  if (reviewing) {
    get('review-prompt').textContent = reviewing.meaning;
    get('review-answer').textContent = reviewing.spanish;
    get('review-answer').hidden = !revealed;
    get('review-context').textContent = reviewing.context;
    get('review-context').hidden = !revealed || !reviewing.context;
    get('reveal').hidden = revealed;
    get('remembered').hidden = !revealed;
    get('missed').hidden = !revealed;
  }

  get('phrasebook').hidden = !cards.length;
  const items = cards.map((card) => {
    const item = document.createElement('li');
    const text = document.createElement('div');
    const phrase = document.createElement('p');
    phrase.lang = 'es';
    phrase.textContent = card.spanish;
    const gloss = document.createElement('p');
    gloss.className = 'muted';
    gloss.textContent = card.meaning;
    text.append(phrase, gloss);
    if (card.source) {
      const sourceLink = document.createElement('a');
      sourceLink.href = card.source;
      sourceLink.target = '_blank';
      sourceLink.rel = 'noopener noreferrer';
      sourceLink.textContent = card.sourceTitle || 'Original page';
      text.append(sourceLink);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${card.spanish}`);
    remove.addEventListener('click', () => safe(async () => {
      await changeCards((list) => list.filter((entry) => entry.id !== card.id));
      if (reviewing?.id === card.id) {
        reviewing = duePhrase(cards);
        revealed = false;
      }
      renderReview();
    }));
    item.append(text, remove);
    return item;
  });
  get('saved-list').replaceChildren(...items);
}

async function changeView(nextView) {
  if (view === nextView) return;
  window.speechSynthesis?.cancel();
  practiceAudio.pause();
  view = nextView;
  for (const name of ['read', 'review', 'practice']) {
    const active = name === nextView;
    get(`${name}-view`).hidden = !active;
    get(`${name}-tab`).setAttribute('aria-pressed', String(active));
  }
  report();
  if (view === 'practice') renderDialogue();
  if (view === 'review') {
    cards = await loadCards();
    if (view !== 'review') return;
    reviewing = duePhrase(cards);
    revealed = false;
    renderReview();
  }
}

async function safe(action) {
  try {
    await action();
  } catch (error) {
    report(error.message);
  }
}

async function rate(remembered) {
  if (!reviewing || !revealed) return;
  const id = reviewing.id;
  revealed = false;
  await changeCards((list) => reviewPhrase(list, id, remembered));
  reviewing = duePhrase(cards);
  renderReview();
  report(remembered ? 'Next review scheduled.' : 'This phrase returns in ten minutes.');
}

get('capture-selection').onclick = () => safe(() => capture(false));
get('capture-paragraph').onclick = () => safe(() => capture(true));
get('translate').onclick = translate;
get('dictionary').onclick = () => safe(openDictionary);
get('external-translation').onclick = () => safe(openExternalTranslation);
get('speak').onclick = () => speak(spanish.value);
get('claude-voice').onclick = () => safe(() => openClaude(true));
get('claude-open').onclick = () => safe(() => openClaude(false));
get('inline').onclick = () => safe(async () => {
  await runInTab(showBilingualCard, [cleanText(spanish.value), cleanText(meaning.value), target.value]);
  window.close();
});
get('save').onclick = () => safe(async () => {
  setBusy(true);
  try {
    await changeCards((list) => savePhrase(list, { ...source, spanish: spanish.value, meaning: meaning.value, target: target.value }));
    report('Saved to Review.');
  } finally {
    setBusy(false);
  }
});
for (const name of ['read', 'review', 'practice']) {
  get(`${name}-tab`).onclick = () => safe(() => changeView(name));
}
get('play-question').onclick = () => safe(() => playDialogueLine('question'));
get('read-question').onclick = () => showPracticeQuestion(get('practice-question').hidden);
get('show-reply').onclick = () => {
  report();
  showPracticeQuestion(true);
  get('show-reply').hidden = true;
  get('practice-instruction').hidden = true;
  get('practice-feedback').hidden = false;
  get('practice-answer').focus();
};
get('play-reply').onclick = () => safe(() => playDialogueLine('answer'));
get('next-dialogue').onclick = () => {
  window.speechSynthesis?.cancel();
  practiceAudio.pause();
  dialogueIndex = (dialogueIndex + 1) % dialogues.length;
  report();
  renderDialogue();
  get('play-question').focus();
};
get('reveal').onclick = () => { revealed = true; renderReview(); };
get('remembered').onclick = () => safe(() => rate(true));
get('missed').onclick = () => safe(() => rate(false));
spanish.oninput = () => {
  source = {};
  meaning.value = '';
  if (!claudeManual.hidden) {
    claudeManual.hidden = true;
    report();
  }
  updateActions();
};
meaning.oninput = updateActions;
target.onchange = () => safe(async () => {
  meaning.value = '';
  meaning.lang = target.value;
  updateActions();
  await chrome.storage.local.set({ readerTarget: target.value });
});

showProvider();
updateActions();
window.speechSynthesis?.getVoices();
safe(async () => {
  const stored = await chrome.storage.local.get(['readerTarget', draftKey]);
  const draft = stored[draftKey];
  if ((draft?.target ?? stored.readerTarget) === 'vi') target.value = 'vi';
  meaning.lang = target.value;
  if (draft?.text) {
    spanish.value = draft.text;
    meaning.value = draft.meaning ?? '';
    source = { context: draft.context, source: draft.source, sourceTitle: draft.sourceTitle };
    await chrome.storage.local.remove(draftKey);
    report(draft.resume === 'claude' || draft.resume === 'dictionary'
      ? 'Your phrase is ready to continue.'
      : 'Paste the translation here to save it.');
    updateActions();
    return;
  }
  try { await capture(false, false); } catch { /* Paste remains available on restricted tabs. */ }
});
