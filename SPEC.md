# You Are Not the Final: how it is built

**In two sentences.** Your Box folder has `final`, `final_v2` and `FINAL_REAL_USE_THIS`. A trashy talk show works out which copy is really the final, and reunites it with the paragraphs it never knew it had.

This file is the contract between the parts.

## Ground rules

- Node 22 or newer, ES modules, **no packages at all**. Browser code is plain JavaScript, HTML, CSS and SVG with no build step.
- Small and readable. Judges will read it. Short functions, plain names, comments only where the reason isn't obvious.
- Words people see are plain British English, no jargon.
- **Code decides, never the model.** Which copy is the final, who came from whom and what got lost are worked out by comparing text. For document casting, the model never writes a word of a guest's dialogue: it only points at a line that is already in a file, by its number. (On the live public demo, Gemini only writes Monty's custom one-line roast of a visitor's own sentence.)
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
| the final | The copy at the end of the newest line of work, unless an older line has three times as much in it |
| a sitting | One go at a file. Word gives each a random number, puts it on what is typed in it, and keeps a list in the file of all the ones it has been through |
| a ghost | A version the agent once read and that something else has been saved over. It's in no folder any more |
| a cut paragraph | The final's own line had it, and somebody took it out. **It stays cut** |
| a lost paragraph | Written in another copy, and never seen by the final or by anything it grew from |

The difference between cut and lost is the whole product. If the final's list has the number that is on a paragraph, the paragraph was there once and somebody cut it. If it hasn't, the paragraph never arrived. Without numbers it can only be told from the family tree.

## The engine: `web/engine/`

Runs unchanged in Node and in a browser: no `node:` imports, no `document`, no packages. The page runs it on a visitor's own files, which never leave the browser.

### `zip.js`
`unzip(bytes) → Promise<Map<name, Uint8Array>>` and `zip(map) → Promise<Uint8Array>`, with `DecompressionStream` and `CompressionStream`. Refuses archives that unpack to more than 200 MB, whatever size they claim to be. `unzip(bytes, wanted)` can skip parts nobody will read, such as pictures.

### `xml.js` and `compare.js`
Helpers. `xml.js` is a small XML reader that keeps the place of every element in the source. It goes through the source once, so a file made to be slow can't stop it. `compare.js` compares wordings: how much two have in common, whether one is inside another, and what changed between two texts.

### `word.js`
`readWord(bytes) → Promise<Word>`, or throws an `Error` whose message is a plain reason: "It has a password.", "It's an old .doc file.", "It isn't a Word file.", "It's damaged.", "It's far too big."

```
{ paragraphs: [{ text, heading: true|false,       // body only, in order, empty ones left out
                 sat: "00A1B2C3"|null }],         // the sitting most of it was typed in
  saved: ISO|null, born: ISO|null,               // the dates kept inside the file
  by: "Nadia"|null, saves: 14|null, minutes: 95|null,
  marks: ["00A1B2C3", ...], root: "00..."|null } // every sitting this file has been through
```

A number made of noughts is no number.

A file is far too big if one part of it has more than 20 MB of text and markup, or if it has more than 50,000 paragraphs.

Text already deleted with tracked changes is left out, and inserted text counts. Table cells count as paragraphs. Text boxes count once. Field codes, headers, footers, footnotes and the table of contents don't count. The date python-docx puts on every file it makes counts as no date.

### `family.js`
`familiesOf(copies, { final?: id }) → { families: [Family], strangers: [id] }`, biggest family first. `final` overrules the engine for the family that copy is in. A copy is `{ id, name, date?: ISO, gone?: ISO, ...Word }`, where `date` is the date on the file, used only when there is nothing better, and `gone` is when something else was saved over it. A ghost can be a parent and can have lost paragraphs, but it is never the final, the newest or the loudest.

```
Family = {
  copies: [{ id, name, saved, by, saves, minutes, words, paragraphs: n, loud: 0.., twinOf: id|null, gone: ISO|null }],  // oldest first
  tree:   [{ id, from: id|null, added: n, cut: n, changed: n, wrote: words, why: "marks"|"saved"|"date"|"guess",
             apart?: true }],                     // it didn't grow out of 'from': both grew out of something that isn't here
  final: id, sure: true|false, rival: id|null,    // rival: the other end of a line that came closest
  newest: id, loudest: id,
  carries: { id: n }, changes: n,                 // how many of the family's changes each copy has in it
  lost: [Lost], cut: [{ key, column, text, by: id, stillIn: [id] }],   // stillIn: every copy that has it, in any wording
  knit: Knit }

Lost = { key, column, kind: "paragraph"|"change"|"two takes", text, was?: text, from: id, gone?: true, alsoIn: [id], by, saved,
         after: n|-1,      // paragraph number in the final it belongs after
         at?: n }          // for a change or two takes: the paragraph number in the final
```

`column` is its column in the knitting. `gone` means that only a ghost has it. `was` is what the final says now. `lost` is in the order of the final.

`key` is a short hash of the text, so an answer you gave once is remembered.

How it is worked out:

1. **Who is related.** By shared runs of words: over half the shorter text (55%) is in the longer one in stretches of eight words or more, and that is at least a tenth of the longer one, so a letterhead isn't enough. Never by names, dates or marks. On real files, forms made from one template share hundreds of marks and hardly any text, so marks have no say here at all.
2. **Who is older.** If one copy's marks are all in the other and the other has more, it is older. Otherwise the date saved inside the file, then the date on the file. If those are the same, a copy with no marks has been through another program since. Then a guess, by length. `why` says which was used. What they're called has no say, not even as a last resort. python-docx's own marks don't count.
3. **Who came from whom.** If the marks of some older copies are all in this one, the one with the most is its parent, unless a copy with no marks at all fits better. Otherwise it is the older copy it differs from least. Words written count in full, words dropped count for a third, and each place touched or moved for three words. Twins hang off the older twin. If two copies share marks and neither has all of the other's, neither grew out of the other: what they both came from is missing. The tree still hangs one below the other, marked `apart`, and only what each did since they split counts as a change.
4. **Which is the final.** Where the tree forks, compare the work along each line since they split, counted as in step 3: writing, cutting and moving. A short version is the exception: when somebody drops over a third of a copy and hardly writes a word, that isn't work. The newer line wins, unless an older one has three times the work in it. `sure` is true only when there is little to argue about: every older line has less than half the work, every newer line is no more than a touch-up (about ten words' worth), the final isn't just somebody's short version, and no link on its line was put in order by a guess, or by dates on files less than an hour apart.
5. **What got lost.** Three-way, as in any merge. A paragraph is lost if it is in the last copy of another line, was never in the final or anything the final grew from, and really isn't in the final: not reworded, not moved, not swallowed by a longer paragraph. The number on it has the last word: if the final has been through that sitting, somebody cut it. If the final's wording is still the old one and another copy improved it, that is a `change`. If both changed it, `two takes`. Under six words is nothing, except in a `change`, where a typo put right counts. A paragraph that other copies have in different wordings is offered once, in the newest. When in doubt it is not offered.

The numbers are only asked when they can know. Two copies have to share some, and most of the text they share has to have a number they share too. Otherwise somebody pasted it across, and then the numbers know nothing about it.

Without numbers, a copy missing from the folder can hide a lost paragraph: two cousins look like parent and child, and what only the first one had looks cut.

Names decide nothing but `loud`, so renaming every file must give the same verdict on the same text.

`loud` counts how hard a name insists: final, real, actual, use this, last, latest, submit, version numbers, capitals, exclamation marks.

### `knit.js`
The evidence as knitting. `knit(family pieces) → { columns: n, rows: [{ id, stitches: [colour|null], at: [n|null] }], lost: [column], cut: [column] }`. One row per copy, oldest first. One column per paragraph, in reading order. `colour` is the row number of the copy where that wording first appeared, so the same colour in a column is the same wording. `null` is a hole. `at` is the number of the paragraph behind each stitch, in that copy. Lost paragraphs are dropped stitches.

### `rescue.js`
`rescue(finalBytes, picks) → Promise<Uint8Array>`. `picks` are `Lost` entries. Gives a new Word file in which each pick is a **tracked change** by the person who wrote it, dated when they saved it, so you accept or refuse it in Word. The file is packed again, but every other part goes back in as it was, and so does every other character of the text's own part. Refusing every change gives the final's text back exactly (a paragraph added at the very end can leave an empty line).

A paragraph goes in below the one it belongs after, but outside a table, box or frame that ends there. It looks like that paragraph, or like the nearest plain one if that is a heading or a list item, without bold, italic or underline. A `change` or `two takes` marks only the words that differ. If the final no longer says `was`, the new wording goes in underneath instead.

A file it can't add to safely is refused with "It's saved in an unusual way, so nothing can be added to it."

### `script.js`
The running order and every word the host says, written by us and filled with facts from the family.

- `questionsFor({ family }) → [{ q, kind, asks, id, skip }]`: what the host asks, and which copy has to answer. `skip` is that copy's paragraphs that were cut or lost. They have their own moment later on, so nobody says them before.
- `writeShow({ family, strangers, texts, lines, zone, place, woke }) → [cue]`. `strangers` are `{ id, name, by }`. `texts` is `{ ID: [paragraph text] }` and includes the strangers and ghosts. `lines` is `{ q: { id, n } }`: which of its own sentences each guest answers with. `zone` is the time zone for "1:47 in the morning". `place` is where the folder is ("Box"), if we can put a file back there. `woke` is how it was before this look: `{ quiet: n, since: ISO, changed: [{ id, isNew }] }`, where `quiet` counts the looks that found nothing.
- `castShow({ family })`: who gets which chair. The star is the copy everybody would have picked: the one saved last, or else the one with the loudest name.
- `tagsFor(copies, strangers)`: a short name for each copy, for its name tag.

The order never changes. What isn't there is left out:

1. Two seconds of what's coming: the copy with the lost paragraphs on its lap. "Tonight: two lost paragraphs!"
2. The star is already in the chair. "So. Are you the final?" "The sweater says..." It is NOT the final. If `sure` is false, it is PROBABLY not. All of this is over in under twenty seconds.
3. Titles, the announcer, and the folder with every name in it. If the agent had looked three times or more without finding anything new, a strip says how many, and the file that turned up after that is marked as new.
4. The sweater comes down. What the star wrote since the split, against what the final's side wrote. If it still has something the final's own line cut, it reads it out. It faints.
5. The copy with the lost paragraphs. A ghost comes before anybody else. If nothing is lost, another copy sits here instead, with its twin if it has one.
6. "The final is in the room tonight." If `sure` is false, the host says what else it could be. The spotlight finds it in the back row.
7. Why it's this one ("nearly everything they did is in you"), and then it meets its lost paragraphs. One of them is read out, by a voice that takes its time. The show waits while you mend the sweater. Nothing is chosen beforehand.
8. The folder again, with one more file in it. "Go home. Be one document." Credits. They only thank what really took part.

Nobody says the same sentence twice in a night, not even the host.

### `lines.js`
- `sentencesOf([paragraph text]) → [{ n, text, paragraph }]`
- `canBeSaid(sentence)`: two to twenty-two words, and nothing about death, illness or anything else that shouldn't get a laugh
- `answersOf(question, texts)`: the sentences a guest may answer that question with
- `guessLines(questions, texts) → lines`, for when there is no model

### `backchat.js`
`backchat(kind, answer, said) → text|null`: what the host answers back, picked by rules from what the guest has just said ("sorry" gets "Sorry isn't a version number."). `said` is what he has said already tonight.

## The agent: `lib/agent.mjs`

`look({ paths, box, think, voice, emit }) → { looked, news: [episode numbers] }`:

1. List the Box folder. If no `.docx` is new, changed or gone since last time, note it in the diary and stop.
2. Read the new ones (at most 60 files of at most 15 MB) into `copies/`.
3. If a file is new or different, compare its older versions with the one that's there now: the ones on this disk, and the ones Box itself still has (at most 60 downloads in one look). A free Box account keeps none, and being refused them counts as none. If an old one has been through a sitting that the new one hasn't, somebody saved another copy over it, and it joins the family as a ghost. That only happens when it has something no other copy has. At most 20 old versions of each file are remembered, until the file leaves the folder. A new version of the same work is no ghost, and with no numbers there is no telling. A version somebody put in Box's bin is left there.
4. Work out the families. For each one of two copies or more, make a show if the verdict changed, if another paragraph got lost, or if somebody saved a newer copy that isn't the final.
5. The model picks the lines (`lib/casting.mjs`), by number. It also says whether a lost paragraph is already in the final in other words, again by pointing at a paragraph. That adds a warning (`same: n` on that `Lost`, a paragraph number in the final), and never removes anything.
6. The voices are made and the episode is saved. Each guest gets a voice in the order they first speak (`lib/voices.mjs`), so the star, the ghost and the final never sound alike. A clip that is far too short for its line has broken off, and is asked for again. A line with no voice is counted in the diary, with the reason.

Its own file, `THE ACTUAL FINAL.docx`, is skipped while it is exactly as we left it. Once you have worked on it, it is a copy like any other, and it is never written over: the next go makes `(2)`. A copy that somebody makes of our file is theirs, whatever it's called: what is ours goes by Box's number for the file. Only if we stopped before Box told us that number does the name and the exact content count, and only if there is just one such file.

A lost paragraph you have said "out" to does not by itself make a new show. A copy you have overruled stays the final until that file changes or a new or changed copy grows out of it. Only one look, put-back or overrule runs at a time, and a look that stops half way changes nothing but the cache of copies.

Runs from `bin/look`: every 15 minutes by a Fly.io automation, which wakes the Sprite, runs it and lets it sleep again.

`putBack({ episode, picks, out }) → { name, left? }` makes the rescued file and puts it in the Box folder as `THE ACTUAL FINAL.docx`. If that name is taken by something we didn't write, it becomes `THE ACTUAL FINAL (2).docx`. A second go is a new version of our own file. With no `picks` nothing is written, and `left` names the file from last time, if there is one, because we can't delete it.

It is refused, in plain words, if there has been a newer show about these copies, or if the final says something else now than it did in the show. So an old answer never undoes a newer one, and nobody's new work gets left behind. `overrule` is refused for an old show too.

### On the disk

```
/opt/show/                     this program, owned by root
/home/show/                    mode 0700
  settings.json                { "folder": "BOX_ID", "name": "Speech", "zone": "Europe/London" }
  copies/ID-SHA1.docx          what it has read
  read.json                    what each file in the folder was when last read, its older versions (with Box's own number for the ones Box has), and which files are ours
  answers.json                 { KEY: "in"|"out" }: what you decided about each lost paragraph
  episodes/N/episode.json      and episodes/N/voices/NN.mp3
  spoken/HASH.mp3              every line said before, by voice and text, so it is never paid for twice
  diary.jsonl                  { "at", "did": "looked"|"made"|"put back"|"slept badly", ... }
```

The diary is shown on the public page, so it holds only counts, episode numbers and our own words: never a file name or anything from inside a file. An entry for a look has `took`, in milliseconds, and can have `over`: how many files something else had been saved over since the last one. On the pages, quiet looks in a row become one entry with `times`, and `took` for all of them together.

Every path hangs off `SHOW_ROOT` (default `/`) so tests can use a folder.

### An episode: `episode.json`

`{ "number", "kind": "real"|"rehearsal", "made": ISO, "folder": name, "zone": "Europe/London", "model", "asked": n, "family": Family, "strangers": [{id,name,by}], "refused": [{name, why}], "texts": { ID: [paragraph text] }, "files": { ID: sha1 }, "overruled"?: ID, "woke": {…}|null, "cues": [cue], "voices": { CUE: { "file": "voices/03.mp3", "seconds": 2.4 } } }`

A ghost's `ID` is the file's, then `@`, then the start of its `sha1`. `CUE` is the `n` of a `say` or a `thread`. `files` says which copy on disk each text came from. `model` is `null` when a simple rule picked the lines.

The one in `web/recorded/` also has `originals: { ID: "files/01.docx" }`, so that a visitor's browser can do the tracked changes and swap the names round itself. `speakHere: true` means there are no recorded voices, and the browser reads it out with one that lives on that computer. The diary that goes with it is `web/recorded/diary.json`, for a copy of the page with no agent behind it.

## Cues

The stage plays these in order.

| cue | fields |
|---|---|
| `tease` | `id`, `seat`, `holding: [Lost key]`: who is coming up, for two seconds, before the show opens |
| `enter` | `id`, `seat: 1\|2\|3`, `mood`, `holding?: [Lost key]`, `already?: true` for whoever is in the chair when the show opens |
| `caption` | `big`, `small`: a file name and a fact about it |
| `say` | `n`, `who: "host"\|"announcer"\|ID`, `text`, `aloud?` (what the voice reads when it differs, "final version 2" for `final_v2`), `mood?`, `from?: { id, paragraph }` when it is a real line of a file, `key?` for a lost paragraph read out in full, `aside?: true` when the host says it over his shoulder and the camera stays on the guest, `reads?: "NOT"\|"NOT?"`: the host's own sweater comes up, with this word knitted on it |
| `verdict` | `id`, `final: true\|false`: the stamp |
| `titles` | |
| `folder` | `place`, `ids`, `fresh?: ID` for the file that has just turned up, `note?`: the word beside it, "new" if there isn't one, `added?`: the name of the one we put there |
| `over` | `by`: somebody saves over the `fresh` file, and the word beside it becomes their name |
| `sweater` | the evidence comes down on a hanger |
| `faint` | `id`: goes over sideways, chair and all |
| `twin` | `id`, `of`: a twin pops up beside the other |
| `find` | `id`: the spotlight looks for the final in the back row |
| `reunion` | `id`, `from`, `keys: [Lost key]` |
| `ask` | `keys: [Lost key]`: the stage waits while you stitch them in, or don't |
| `credits` | `lines: [text]` |
| `thread` | `n`, `who`, `text`, `key`: a lost paragraph that nobody reads out in the show, six at most. It has a voice, and is heard when you stitch it in |

A `say` or `caption` may have `knit: { id?, columns? }`: the camera looks at the knitting while it happens, at that copy's row, or at those stitches of it. `when: "in"|"out"` leaves a cue out unless something, or nothing, went back in.

## The pages

| In `web/` | |
|---|---|
| `front.js` | `createFront(element, seen)` draws the sweater that is the public page's first screen, to fit the window, with a hole where its television is. `seen` gets the hole's place and size. `leave(ms)` flies into the television and takes the sweater away |
| `stage.js` | `createStage(element, { onAsk, onEnd })` gives `pose(episode, screen)`, `frame(screen)`, `open(ms)`, `play(episode, { from })`, `skip()`, `stop()` and `leave()`. `screen` is the part of the stage that shows through the television, and `open` grows it from there to the whole window. `from` starts part of the way in. "Skip" hurries everything but the question about your paragraphs |
| `cast.js`, `set.js`, `sweater.js` | the drawings: people and furniture, the studio, the knitted evidence |
| `wool.js` | the wool: colours, stitches and knitted letters. Everything knitted is made from these, and so are `knit.svg`, `band.svg`, `leopard.svg` and `hem.svg`, by `tools/knit-page.mjs` |
| `sound.js` | the band and the crowd, made on the spot, and the voices |
| `mend.js` | `mend(element, { lost, show, skipped })` hands you the needle: the final's row in an embroidery hoop with a hole for each lost paragraph, and beside it the same place in the Word page. Gives `{ in: [key], out: [key] }` when Monty has stapled it |
| `player.js`, `evidence.js`, `diary.js` | what both pages share: the stage with its buttons, the knitting laid flat to check, the diary in words |
| `main.js`, `own.js` | the public page, and a visitor's own files |
| `toast.js` | `loseLine(line, demo, copies)` puts a visitor's line into the version of the speech that was saved over, as real Word bytes, and has the engine sort out the folder with that instead of Nadia's. Gives an episode of `kind: "toast"`, written by `writeLoss` in `engine/script.js`, or throws an error whose message is for the visitor. What Monty says in it and doesn't say in the big show is in `web/toast/`, recorded by `tools/say-toast.mjs`. Run that again after a new recording of the big show |

The pages allow no inline scripts or styles, and load nothing from anywhere else.

**Public**, `server.mjs`, service `http`, port 8080. Serves `web/` and `GET /api/status` → `{ looked: ISO, next: ISO, diary: [last 20, oldest first] }`, with no names of files or folders in it. `web/recorded/` holds the demo episode and its diary as plain files, so the page also works with no server. Nothing a visitor drops on the page is sent anywhere.

**Private**, `desk.mjs`, service `desk`, port 8081. Fly.io keeps this address private to you. The same stage, showing your own folder.

| Call | Gives |
|---|---|
| `GET /api/desk` | `{ box: state, folder: name\|null, episodes: [{ number, made, family: n, final: name, lost: n, answered: n, newer: n\|null }], diary }`, newest episode first. `newer` is the show that has taken its place |
| `GET /api/folders?in=ID` | `{ folders: [{ id, name }] }`, Box folders to choose from. No `in` means the top |
| `POST /api/folder {id, name}` | `{ folder: name }`: which folder to watch |
| `POST /api/look` | looks now: `{ news: [n] }` |
| `GET /api/episodes/N/episode.json`, `/voices/NN.mp3` | an episode. The desk adds `answers: { key: "in"\|"out" }` for its lost paragraphs, and `newer` |
| `POST /api/episodes/N/put-back {in:[key], out:[key]}` | `{ name }` of the file now in Box, or `{ name: null, left? }` if `in` is empty |
| `POST /api/episodes/N/overrule {id}` | "No, it's this one": makes a new episode with that copy as the final, `{ number }` |

Every `POST` is sent as `Content-Type: application/json` (an empty body is fine). A refusal is `{ error: "words for a person" }` with status 400 to 502.

## Connectors

| Connector | Used for |
|---|---|
| Box | Reads the folder. Writes one file |
| Google Gemini | Points at lines and paragraphs, by number |
| Deepgram | The voices |

The helpers are `lib/connectors.mjs`, `lib/think.mjs` and `lib/voice.mjs`. A free Gemini key gets 500 calls a day for each model, and a show takes one. If the first model's are gone, a second one answers for the rest of the day.

`tools/numbers.mjs FOLDER` counts how Word's numbers behave in any Word files you have. It prints counts and nothing else.

## The demo folder: `demo/`

A best man's speech four people have "helped" with, plus an invoice that isn't related to anybody. `demo/speech.mjs` holds the text of every copy, and which day each turned up. `tools/make-demo.mjs` turns it into Word files with dates, authors and sitting numbers like Word's own:

- `demo/folder/`: the nine files in the folder on the morning of the wedding.
- `demo/saved-over/`: Nadia's version of `Best man speech_final.docx`, which Tom saved over. The story takes place in a free Box account, which keeps no older versions.

`tools/fill-box.mjs` puts them into a real Box folder, one day at a time (`monday`, `thursday`, `saturday`), so that the agent sees what somebody who was watching would have seen. It leaves the folder alone if there is anything else in it. `tools/rehearse.mjs` does the same with a pretend Box.
