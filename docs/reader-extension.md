# Spanish Break Reader

Read Frog offers bilingual pages and subtitles, translation of selected text, pronunciation and dictionary tools, and a Notebase with flashcard review. For short breaks, the most relevant sequence is to read one passage, check its meaning, and save it if you want to remember it. [Read Frog features](https://www.readfrog.app/en/features), [Read Frog selection tools](https://www.readfrog.app/en/docs/selection-translation)

Spanish Break Reader is a browser companion in `browser-extension/`. English is the default translation and Vietnamese is available from the language menu. The reader captures a selection or paragraph on request, displays both versions, and can show them together on the page. Its saved phrases keep the source and surrounding text. The review tab asks for Spanish from the translation and schedules the next attempt.

## Install

- In Chrome or Edge, open the extensions manager, enable **Developer mode**, choose **Load unpacked**, and select the `browser-extension` folder.
- In Orca, go to **Settings → Browser → Extensions → Load unpacked** and select the same folder. The section appears when Orca’s experimental browser extensions setting is enabled. [Orca browser documentation](https://orca.dev/docs/browser/overview#chrome-extensions)

## Use

1. Highlight text on a Spanish page and open **Spanish Break Reader** from the browser toolbar. **Get paragraph** takes the surrounding paragraph. You can also paste Spanish into the reader.
2. Select **English** or **Vietnamese**, then translate. Where the browser exposes its on-device Translator API, the reader offers that first. **Translate online** sends only the Spanish text in the editor to MyMemory. The online service accepts short passages and has a daily quota. You can also type or edit the translation. [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api), [MyMemory usage limits](https://mymemory.translated.net/doc/usagelimits.php)
3. **Show on page** displays the original and translation together. **Listen** uses an installed Spanish speech voice. **Save phrase** and **Review** keep your collection in the browser profile.
4. **Claude Voice** copies a read-aloud prompt with the Spanish text and opens a new Claude chat. Paste the prompt, turn on Voice Mode, and submit it there. Playback happens in Claude, and reopening the reader restores your draft. [Claude Voice Mode](https://support.claude.com/en/articles/11101966-use-voice-mode)
5. Select a word or short expression on the page, or highlight it in the reader’s Spanish box, and choose **Cambridge**. The reader opens the official Spanish–English dictionary for that selection and restores your draft when you return. [Cambridge Spanish–English Dictionary](https://dictionary.cambridge.org/dictionary/spanish-english/)
6. Open **Practice** for one short situation. Listen to the Spanish prompt, say your reply, then show and listen to the model. **Read prompt** shows the text when you need it. The four situations include offline audio. The English meaning is shown with the model, and selecting Vietnamese in **Read** adds a Vietnamese gloss here.

The Practice clips are synthesized from original dialogue using Piper’s Spanish (Spain) `es_ES-davefx-medium` voice, fine-tuned from its CC0 `rdh` base. The extension ships the audio clips. [Piper voice files](https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_ES/davefx/medium), [Piper dataset licenses](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md)

If a translation is unavailable, **Open Google Translate** sends the Spanish text to Google Translate in a new tab. Reopen the reader to paste the result alongside the saved draft.

This first release covers selected text and one paragraph at a time. Browser phrases and their review progress are stored in the browser profile. The native Orca practice panel has its own collection.

Run the data and scheduling tests with `node --test browser-extension/tests/core.test.js`.
