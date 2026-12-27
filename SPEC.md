# You Are Not the Final: how it is built

**In two sentences.** Your folder has `final`, `final_v2` and `FINAL_REAL_USE_THIS`. A trashy talk show works out which copy is really the final, and reunites it with the paragraphs it never knew it had.

This file is the contract between the parts.

## Ground rules

- Node 22 or newer, ES modules, **no packages at all**. Browser code is plain JavaScript, HTML, CSS and SVG with no build step.
- Small and readable. Judges will read it. Short functions, plain names, comments only where the reason isn't obvious.
- Words people see are plain British English, no jargon.
- **Code decides, never the model.** Which copy is the final, who came from whom and what got lost are worked out by comparing text. The model never writes a word of the show: it only points at a line that is already in a file, by its number.
- **The guests can only answer in their own sentences.** Every line a document says is really in that document.
- **Your files are never changed, renamed or deleted.** The agent adds one file of its own.
- **Never pretend.** Anything recorded says when. Anything that ran against stand-ins for Fly.io, Box, Gemini or Deepgram is marked `"kind": "rehearsal"`, and the page says so. The demo folder is made up, and the page says that too.
- Don't claim the method is new. Researchers have drawn family trees of Word files for years.
- No keys in files, logs, episodes or errors. Never.

## Words

| Word | What it means |
|---|---|
| a copy | One `.docx` in the folder |
| the family | Copies that are versions of one document. A folder can hold several families, and each gets its own show |
| a stranger | A file whose text is nobody's |
| twins | Copies with exactly the same text |
| the final | The copy at the end of the longest line of writing |
| a cut paragraph | The final's own line had it, and somebody took it out. **It stays cut** |
| a lost paragraph | Written in another copy, and never seen by the final or by anything it grew from |

The difference between cut and lost is the whole product. It can only be told from the family tree.

## The engine: `web/engine/`

Runs unchanged in Node and in a browser: no `node:` imports, no `document`, no packages. The page runs it on a visitor's own files, which never leave the browser.

### `zip.js`
`unzip(bytes) → Promise<Map<name, Uint8Array>>` and `zip(map) → Promise<Uint8Array>`, with `DecompressionStream` and `CompressionStream`. Refuses archives that unpack to more than 200 MB, whatever size they claim to be. `unzip(bytes, wanted)` can skip parts nobody will read, such as pictures.

### `xml.js` and `compare.js`
Helpers. `xml.js` is a small XML reader that keeps the place of every element in the source. It goes through the source once, so a file made to be slow can't stop it. `compare.js` compares wordings: how much two have in common, whether one is inside another, and what changed between two texts.

### `word.js`
`readWord(bytes) → Promise<Word>`, or throws an `Error` whose message is a plain reason: "It has a password.", "It's an old .doc file.", "It isn't a Word file.", "It's damaged.", "It's far too big."

```
{ paragraphs: [{ text, heading: true|false }],   // body only, in order, empty ones left out
  saved: ISO|null, born: ISO|null,               // the dates kept inside the file
  by: "Nadia"|null, saves: 14|null, minutes: 95|null,
  marks: ["00A1B2C3", ...], root: "00..."|null } // Word's hidden session numbers
```

A file is far too big if one part of it has more than 20 MB of text and markup, or if it has more than 50,000 paragraphs.

Text already deleted with tracked changes is left out, and inserted text counts. Table cells count as paragraphs. Text boxes count once. Field codes, headers, footers, footnotes and the table of contents don't count. The date python-docx puts on every file it makes counts as no date.

### `family.js`
`familiesOf(copies, { final?: id }) → { families: [Family], strangers: [id] }`, biggest family first. `final` overrules the engine for the family that copy is in. A copy is `{ id, name, date?: ISO, ...Word }`, where `date` is the date on the file, used only when there is nothing better.

```
Family = {
  copies: [{ id, name, saved, by, saves, minutes, words, paragraphs: n, loud: 0.., twinOf: id|null }],  // oldest first
  tree:   [{ id, from: id|null, added: n, cut: n, changed: n, wrote: words, why: "marks"|"saved"|"date"|"name"|"guess" }],
  final: id, sure: true|false, rival: id|null,    // rival: the other end of a line that came closest
  newest: id, loudest: id,
  carries: { id: n }, changes: n,                 // how many of the family's changes each copy has in it
  lost: [Lost], cut: [{ key, column, text, by: id, stillIn: [id] }],   // stillIn: every copy that has it, in any wording
  knit: Knit }

Lost = { key, column, kind: "paragraph"|"change"|"two takes", text, was?: text, from: id, alsoIn: [id], by, saved,
         after: n|-1,      // paragraph number in the final it belongs after
         at?: n }          // for a change or two takes: the paragraph number in the final
```

`column` is its column in the jumper. `was` is what the final says now. `lost` is in the order of the final.

`key` is a short hash of the text, so an answer you gave once is remembered.

How it is worked out:

1. **Who is related.** By shared runs of words: over half the shorter text (55%) is in the longer one in stretches of eight words or more, and that is at least a tenth of the longer one, so a letterhead isn't enough. Never by names, dates or marks. On real files, forms made from one template share hundreds of marks and hardly any text, so marks have no say here at all.
2. **Who is older.** If one copy's marks are all in the other and the other has more, it is older. Otherwise the date saved inside the file, then the date on the file. If those are the same, a copy with no marks has been through another program since. Then a number in the name, then a guess. `why` says which was used. python-docx's own marks don't count.
3. **Who came from whom.** If the marks of some older copies are all in this one, the one with the most is its parent, unless a copy with no marks at all fits better. Otherwise it is the older copy it differs from least. Words written count in full, words dropped count for a third, and each place touched or moved for three words. Twins hang off the older twin.
4. **Which is the final.** Of the copies nothing grew out of, compare any two by the words written along each line since they split. The newer one wins, unless an older one has written three times as many. `sure` is true only when there is little to argue about: every older line wrote less than half as much, every newer line is no more than a touch-up (about ten words' worth of work), the final isn't just somebody's short version, and no link on its line was put in order by a name, a guess, or dates on files less than an hour apart.
5. **What got lost.** Three-way, as in any merge. A paragraph is lost if it is in the last copy of its own line, was never in the final or anything the final grew from, and really isn't in the final: not reworded, not moved, not swallowed by a longer paragraph. If the final's wording is still the old one and another copy improved it, that is a `change`. If both changed it, `two takes`. Under six words is nothing, except in a `change`, where a typo put right counts. A paragraph that other copies have in different wordings is offered once, in the newest. When in doubt it is not offered.

Without marks, a copy missing from the folder can hide a lost paragraph: two cousins look like parent and child, and what only the first one had looks cut.

Names decide nothing but `loud`, so renaming every file must give the same verdict on the same text.

`loud` counts how hard a name insists: final, real, actual, use this, last, latest, submit, version numbers, capitals, exclamation marks.

### `knit.js`
The evidence as a jumper. `knit(family pieces) → { columns: n, rows: [{ id, stitches: [colour|null], at: [n|null] }], lost: [column], cut: [column] }`. One row per copy, oldest first. One column per paragraph, in reading order. `colour` is the row number of the copy where that wording first appeared, so the same colour in a column is the same wording. `null` is a hole. `at` is the number of the paragraph behind each stitch, in that copy. Lost paragraphs are dropped stitches.

### `rescue.js`
`rescue(finalBytes, picks) → Promise<Uint8Array>`. `picks` are `Lost` entries. Gives a new Word file in which each pick is a **tracked change** by the person who wrote it, dated when they saved it, so you accept or refuse it in Word. Everything else in the file stays byte for byte. Refusing every change gives the final's text back exactly (a paragraph added at the very end can leave an empty line).

A paragraph goes in below the one it belongs after, but outside a table, box or frame that ends there. It looks like that paragraph, or like the nearest plain one if that is a heading or a list item, without bold, italic or underline. A `change` or `two takes` marks only the words that differ. If the final no longer says `was`, the new wording goes in underneath instead.

A file it can't add to safely is refused with "It's saved in an unusual way, so nothing can be added to it."

### `script.js`
The running order and every word the host says, written by us and filled with facts from the family.

- `questionsFor({ family, strangers }) → [{ q, kind, asks, id }]`: what the host asks, and which copy has to answer.
- `writeShow({ family, strangers, texts, lines, zone }) → [cue]`. `strangers` are `{ id, name, by }`. `texts` is `{ ID: [paragraph text] }` and includes the strangers. `lines` is `{ q: { id, n } }`: which of its own sentences each guest answers with. `zone` is the time zone for "1:47 in the morning".
- `castShow({ family, strangers })`: who gets which chair. The star is the copy everybody would have picked: the one saved last, or else the one with the loudest name.
- `tagsFor(copies, strangers)`: a short name for each copy, for its name tag.

The order never changes. What isn't there is left out:

1. Titles, the announcer, the host.
2. The star. "Are you the final?"
3. Another copy, and its twin if it has one.
4. A stranger, who leaves by the hook.
5. The copy with the lost paragraphs on its lap.
6. The results, knitted. The star is NOT the final. If it still has something the final's own line cut, it reads it out. It faints.
7. The spotlight finds the final in the back row. If `sure` is false, the host says so first.
8. The final meets its lost paragraphs, and the stage waits while you decide.
9. "Go home. Be one document." Credits.

### `lines.js`
- `sentencesOf([paragraph text]) → [{ n, text, paragraph }]`
- `canBeSaid(sentence)`: two to twenty-two words
- `guessLines(questions, texts) → lines`, for when there is no model

## The agent: `lib/agent.mjs`

`look({ paths, box, think, voice, emit }) → { looked, news: [episode numbers] }`:

1. List the Box folder. If no `.docx` is new, changed or gone since last time, note it in the diary and stop.
2. Read the new ones (at most 60 files of at most 15 MB) into `copies/`.
3. Work out the families. For each one of two copies or more whose final or lost paragraphs changed, make a show.
4. The model picks the lines (`lib/casting.mjs`), by number. It also says whether a lost paragraph is already in the final in other words, again by pointing at a paragraph. That adds a warning (`same: n` on that `Lost`, a paragraph number in the final), and never removes anything.
5. The voices are made and the episode is saved.

Its own file, `THE ACTUAL FINAL.docx`, is skipped while it is exactly as we left it. Once you have worked on it, it is a copy like any other, and it is never written over: the next go makes `(2)`.

A lost paragraph you have said "out" to does not by itself make a new show. A copy you have overruled stays the final until that file changes or a new or changed copy grows out of it. Only one look, put-back or overrule runs at a time, and a look that stops half way changes nothing but the cache of copies.

Runs from `bin/look`: every 15 minutes by a Fly.io automation, which wakes the Sprite, runs it and lets it sleep again.

`putBack({ episode, picks }) → { name }` makes the rescued file and puts it in the Box folder as `THE ACTUAL FINAL.docx`. If that name is taken by something we didn't write, it becomes `THE ACTUAL FINAL (2).docx`. A second go is a new version of our own file.

### On the disk

```
/opt/show/                     this program, owned by root
/home/show/                    mode 0700
  settings.json                { "folder": "BOX_ID", "name": "Speech", "zone": "Europe/London" }
  copies/ID-SHA1.docx          what it has read
  read.json                    what each file in the folder was when last read, and which files are ours
  answers.json                 { KEY: "in"|"out" }: what you decided about each lost paragraph
  episodes/N/episode.json      and episodes/N/voices/NN.mp3
  spoken/HASH.mp3              every line said before, by voice and text, so it is never paid for twice
  diary.jsonl                  { "at", "did": "looked"|"made"|"put back"|"slept badly", ... }
```

The diary is shown on the public page, so it holds only counts, episode numbers and our own words: never a file name or anything from inside a file.

Every path hangs off `SHOW_ROOT` (default `/`) so tests can use a folder.

### An episode: `episode.json`

`{ "number", "kind": "real"|"rehearsal", "made": ISO, "folder": name, "zone": "Europe/London", "model", "asked": n, "family": Family, "strangers": [{id,name,by}], "refused": [{name, why}], "texts": { ID: [paragraph text] }, "files": { ID: sha1 }, "overruled"?: ID, "cues": [cue], "voices": { CUE: { "file": "voices/03.mp3", "seconds": 2.4 } } }`

`CUE` is a `say` cue's `n`. `files` says which copy on disk each text came from. `model` is `null` when a simple rule picked the lines.

The one in `web/recorded/` also has `originals: { ID: "files/01.docx" }`, so that a visitor's browser can do the tracked changes and swap the names round itself. `speakHere: true` means there are no recorded voices, and the browser reads it out with one that lives on that computer.

## Cues

The stage plays these in order. `say` cues have a `voice`.

| cue | fields |
|---|---|
| `titles` | |
| `say` | `n`, `who: "host"\|"announcer"\|ID`, `text`, `aloud?` (what the voice reads when it differs, "final v2" for `final_v2`), `mood?`, `from?: { id, paragraph }` when it is a real line of a file. `knit?`: see below |
| `enter` | `id`, `seat: 0\|1\|2\|3`, `mood`, `holding?: [Lost key]`. Seat 0 is standing at the front |
| `caption` | `big`, `small`: a file name and a fact about it |
| `twin` | `id`, `of`: a twin pops up beside the other |
| `jumper` | the evidence comes down on a hanger |
| `off` | `id`: the hook takes a stranger away |
| `roll` | drum roll |
| `verdict` | `id`, `final: true\|false` |
| `faint` | `id`: goes over sideways, chair and all |
| `find` | `id`: the spotlight looks for the final in the back row |
| `reunion` | `id`, `from`, `keys: [Lost key]` |
| `ask` | `keys: [Lost key]`: the stage waits for you to say put it back or leave it out |
| `credits` | `lines: [text]` |

A `say`, `caption` or `roll` may have `knit: { id?, columns? }`: the camera looks at the knitting while it happens, at that copy's row, or at those stitches of it.

## The pages

| In `web/` | |
|---|---|
| `stage.js` | `createStage(element, { onAsk, onEnd })` gives `pose(episode)`, `play(episode, { from })`, `skip()`, `stop()` and `leave()`. `from` starts part of the way in. "Skip" hurries everything but the question about your paragraphs |
| `cast.js`, `set.js`, `jumper.js` | the drawings: people and furniture, the studio, the knitting |
| `sound.js` | the band and the crowd, made on the spot, and the voices |
| `player.js`, `ask.js`, `evidence.js` | what both pages share: the stage with its buttons, the card where you decide, the knitting laid flat to check |
| `main.js`, `own.js` | the public page, and a visitor's own files |

The pages allow no inline scripts or styles, and load nothing from anywhere else.

**Public**, `server.mjs`, service `http`, port 8080. Serves `web/` and `GET /api/status` → `{ looked: ISO, next: ISO, diary: [last 20] }`, with no names of files or folders in it. `web/recorded/` holds the demo episode as plain files, so the page also works with no server. Nothing a visitor drops on the page is sent anywhere.

**Private**, `desk.mjs`, service `desk`, port 8081. Fly.io keeps this address private to you. The same stage, showing your own folder.

| Call | Gives |
|---|---|
| `GET /api/desk` | `{ box: state, folder: name\|null, episodes: [{ number, made, family: n, final: name, lost: n, answered: n }], diary }`, newest episode first |
| `GET /api/folders?in=ID` | `{ folders: [{ id, name }] }`, Box folders to choose from. No `in` means the top |
| `POST /api/folder {id, name}` | `{ folder: name }`: which folder to watch |
| `POST /api/look` | looks now: `{ news: [n] }` |
| `GET /api/episodes/N/episode.json`, `/voices/NN.mp3` | an episode. The desk adds `answers: { key: "in"\|"out" }` for its lost paragraphs |
| `POST /api/episodes/N/put-back {in:[key], out:[key]}` | `{ name }` of the file now in Box, or `{ name: null }` if `in` is empty |
| `POST /api/episodes/N/overrule {id}` | "No, it's this one": makes a new episode with that copy as the final, `{ number }` |

Every `POST` is sent as `Content-Type: application/json` (an empty body is fine). A refusal is `{ error: "words for a person" }` with status 400 to 502.

## Connectors

| Connector | Used for |
|---|---|
| Box | Reads the folder. Writes one file |
| Google Gemini | Points at lines, by number |
| Deepgram | The voices |

The helpers are `lib/connectors.mjs`, `lib/think.mjs` and `lib/voice.mjs`.

## The demo folder: `demo/`

A best man's speech four people have "helped" with, plus an invoice that isn't related to anybody. `demo/speech.mjs` holds the text of every copy, and `tools/make-demo.mjs` turns it into Word files with dates, authors and session numbers like Word's own.
