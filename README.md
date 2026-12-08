# Spanish Break

A native Orca plugin for practicing beginner Spanish while a build, test, or agent runs. It works offline and saves progress locally. [Research and design](docs/spanish-practice-design.md)

## Install

```sh
orca plugin install briannguyen9489032-beep/spanish-break
```

Review the sandboxed panel permission Orca shows during installation. Then open **Spanish Break** from the book icon in the right sidebar.

For **Spanish Break Reader**, download the Reader ZIP from the latest GitHub release, extract it, and choose the extracted folder with **Load unpacked** in your browser's extensions settings. [GitHub releases](https://github.com/briannguyen9489032-beep/spanish-break/releases/latest)

## Practice

- Open the book icon in the right sidebar to practice one phrase at a time.
- Study new phrases with English prompts, then hide the Spanish and recall it. Due phrases start directly in recall. Use the **Vietnamese** switch to show a Vietnamese translation alongside the English.
- Use **Listen** or **Slow** when a card shows its Spanish phrase, then repeat it aloud. The clips play offline and use Piper’s Spanish (Spain) voice. [Piper voice model](https://huggingface.co/rhasspy/piper-voices/blob/main/es/es_ES/davefx/medium/MODEL_CARD)
- Open **Dialogue** on a new phrase or after answering to see a short exchange. English appears below the extra Spanish line. The **Vietnamese** switch also adds a Vietnamese translation to that line.
- Each phrase has a short real-life situation. Tap **Hint** during recall for the first letters, or reveal the whole answer. Correct answers with a hint come back tomorrow without advancing the review interval.
- Missed or revealed answers offer one optional **Retry**. Your next scheduled review still uses the first attempt.
- A wrong word can teach you something new. Feedback explains familiar Spanish words, including pairs such as **si** and **sí**. Use **Cambridge** to look up a single-word answer in more detail.
- Press Enter to submit. Open **áñ** for Spanish characters **á é í ó ú ü ñ ¿ ¡** and use **⇧** for uppercase letters. Missed accents get their own feedback.
- For keyboard-only entry, type `'` after a vowel for an accent, `n~` for **ñ**, or `u~` for **ü**. Start a question with `??` or an exclamation with `!!`. Spanish Break converts the shortcuts when you submit. For example, type `??Co'mo esta' usted?` and press Enter for **¿Cómo está usted?**
- When you have a short gap, use **Quick recall** to answer one card aloud or in your head. Reveal the Spanish, mark **Remembered** or **Missed**, and stop there. The rating schedules the next review.
- Star a visible phrase and open **Saved** to practice it on demand. Saved phrases keep their situation and usage note. Opening them skips the review queue and leaves the scheduled review time in place.

## Teach

Open **Teach** below the card to run a short A1 activity with a learner. Choose a lesson, read the model exchange, and follow the guided prompt. In **Check**, ask the learner to respond to a new situation before revealing the feedback and a sample answer. Return to **Back to cards** to pick up the learner’s existing practice card.

## Browser reader

Spanish Break Reader adds bilingual selection and paragraph reading to the browser, along with a saved phrase list and spaced review. [Features and installation](docs/reader-extension.md)

## Load Locally

From the repository root, validate the manifest and register the development folder.

```sh
orca plugin validate . --json
orca plugin dev load . --json
```

If Orca reports `approval_required`, review the sandboxed panel grant and run the exact command Orca printed in `error.data.command`. Use the fingerprint from that output for your copy. Then open the panel.

```sh
orca plugin open local.spanish-break --panel spanish-break --json
```

Use `orca plugin dev unload . --json` to remove the development folder from Orca. While editing, `orca plugin dev watch . --check --json` streams reloads and check results until you press Ctrl+C.

## Verification

Generate Orca’s editor typings, type-check on Windows, and run Orca’s tests and render checks.

```sh
orca plugin types . --json
npx.cmd --yes --package typescript@5.9.3 tsc -p .
orca plugin test . --json
orca plugin check . --json
```
