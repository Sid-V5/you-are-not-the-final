# You Are Not the Final

![A talk show stage. The host is a stapler, the guests are Word documents, and FINAL_REAL_USE_THIS has just been stamped NOT THE FINAL.](web/share.png)

Your folder has `final`, `final_v2` and `FINAL_REAL_USE_THIS`. A trashy talk show works out which copy is really the final, and reunites it with the paragraphs it never knew it had.

**[Watch the show](https://DEMO-ADDRESS)** (under two minutes, with sound) · **[Put your own folder on it](https://DEMO-ADDRESS/#yours)** (your files stay in your browser) · **[The video](https://VIDEO-ADDRESS)**

## What happens

1. **It looks in one of your Box folders** every quarter of an hour. If nobody has touched anything, it goes back to sleep.
2. **It works out the family.** Which copy grew out of which, and who wrote what along the way.
3. **It makes a show about it.** The host is a stapler called Monty Clinch. The guests are your documents.
4. **The results come in, and they're a jumper.** One row for each copy, one stitch for each paragraph. The same colour means the same words. A hole means that copy hasn't got it.
5. **It finds the final.** The loudest file is sure it's the one. The real one is usually sitting quietly in the audience, and in the demo it's called `Document1 (3).docx`.
6. **It asks you about each lost paragraph.** Say which ones go back, and one new file appears in your folder: `THE ACTUAL FINAL.docx`. It's the final, with those paragraphs added as Word's own tracked changes, under the name of whoever wrote them.

It never changes, renames or deletes your files. If you put more back later, that becomes a new version of the same file, which is what Box wanted you to do in the first place.

## Cut, or lost?

This is the hard part, and the part that isn't a joke.

Compare two copies and you'll see that one has a paragraph the other hasn't. You won't see why. Maybe somebody took it out on purpose. Maybe Nadia wrote it in her own copy one night and nobody ever looked.

So it draws the family tree first.

- If the final grew out of a copy that had the paragraph, somebody **cut** it. It stays cut, and you're never asked.
- If neither the final nor anything it grew out of ever had it, it was **lost**. That's the one you're asked about.

In the demo, the groom's mother cut a story about Amsterdam from the best man's speech. The newest and loudest copy still has it, and it was nearly the one they used. Nadia wrote two paragraphs about the groom's dad, and the final has never seen them.

Word helps with this. It tags what you type with a random number for each sitting and hides those numbers in the file, so a copy carries the numbers of everything it grew out of. Researchers have drawn family trees from them for years. When they're missing, it goes by the words and the dates.

## Code decides, not the model

| | Who decides |
|---|---|
| Which copy is the final, who grew out of whom, what was cut and what was lost | Code, by comparing the text. Try *Swap all the names round* on the page: it finds the same document |
| What a guest says | **Every line is a real sentence from that document**, and the screen says which paragraph. The model is shown numbered sentences and answers with a number. It can't write a word |
| What the host says | We wrote it. Code fills in the names, dates and counts |
| What goes back in | You |

The parts worth reading: [`web/engine/family.js`](web/engine/family.js) (the tree, the final, cut or lost), [`web/engine/rescue.js`](web/engine/rescue.js) (tracked changes, with every other byte left alone) and [`lib/casting.mjs`](lib/casting.mjs) (all the model is allowed to do).

## How often is it right?

To find out, we made up 300 folders whose whole history we knew. People add, cut, reword and move paragraphs, borrow from each other's copies, and open an old one last just to fix a typo. None of these 300 were used while building it.

| | Files as Word leaves them | Hidden numbers gone, and some copies missing | Nothing but the text, not even dates |
|---|---|---|---|
| It found the final | 259 of 300 | 259 of 299 | 82 of 300 |
| It found the final when it said it was sure | 116 of 116 | 119 of 121 | 1 of 1 |
| Lost paragraphs it found, once it had the right final | 685 of 687 | 590 of 714 | 92 of 163 |
| Paragraphs it offered back that really were lost | 685 of 687 | 590 of 598 | 92 of 131 |

So it picks the wrong final about one time in seven, mostly when somebody's side copy has had far more written in it than the real one. It's only sure about four times in ten. The rest of the time the host says "I'll be honest. I'm not certain", and if it got it wrong you can tell it which copy it should have been. It then does the show again.

Run the same 300 yourself in a few seconds:

```bash
node test/engine-histories.mjs 7000000 300
```

## Why it lives on a Sprite

- **It's asleep nearly all the time.** An automation wakes it, it looks, and it goes straight back to sleep.
- **It remembers.** Every copy it has read, every show it has made and every answer you gave are on its own disk. Say no to a paragraph, and it won't make another show just to ask you again.
- **There are no keys on it.** Box, Gemini and Deepgram are all reached through connectors.
- **It has two addresses.** Anyone can open the public one, with a made-up wedding on it. Your own folder is on the other, which Fly.io only opens for you.

## What it can't tell you

- It only reads `.docx`. It leaves pictures, comments, headers and footnotes exactly as they are in the final, but it doesn't compare them.
- If somebody retyped a paragraph from scratch, it can look new.
- The sentences the model chooses from go to Google's Gemini, and what's said goes to Deepgram to be spoken. If you put your own folder on the public page, neither happens: it's all worked out in your browser.

## Try it without signing up for anything

Open [the page](https://DEMO-ADDRESS/#yours) and drop in your own Word files.

Or run the whole thing with Node 22 or newer. This puts the wedding folder in a pretend Box, lets the agent look at it, and leaves both pages up at `localhost:8080` and `localhost:8081`:

```bash
npm run rehearse -- --stay
```

```bash
npm test
```

There are no packages to install, here or anywhere else in the project.

## Set it up for your own folder

You need a Fly.io account, a Box folder with too many Word files in it, and keys for Google Gemini and Deepgram, which you can both start using for free. `ORG` is the name of your Fly.io organization.

1. **Make the Sprite.**

   ```bash
   fly sprites create -o ORG not-the-final --skip-console
   ```

2. **Connect Box, Google Gemini and Deepgram** in the Fly.io dashboard, for Sprites whose names start with `not-the-final`.

3. **Move in.** In a shell on the Sprite:

   ```bash
   sudo git clone https://CODE-ADDRESS /opt/show
   ```

   ```bash
   sudo /opt/show/bin/install
   ```

4. **Start it**, in the same shell: first the public page, then your desk.

   ```bash
   sprite-env service register http --port 8080 --protocol http -- sudo /opt/show/bin/start server.mjs
   ```

   ```bash
   sprite-env service register desk --port 8081 --protocol http -- sudo /opt/show/bin/start desk.mjs
   ```

5. **Let everybody see the public page.** A Sprite's addresses are private until you say otherwise. This opens only the main one: your desk stays yours.

   ```bash
   fly sprites config update -o ORG not-the-final --url-auth public
   ```

6. **Open your desk** and choose a folder.

7. **Have it look by itself**, from your own computer:

   ```bash
   fly sprites automations create -o ORG not-the-final look --cron '*/15 * * * *' \
     --exec --after sleep_if_woken --timeout 5m -- sudo /opt/show/bin/look
   ```

## What's where

| | |
|---|---|
| `web/engine/` | reading Word files, the family tree, cut or lost, the jumper, the tracked changes, the running order. The same code runs on the Sprite and in your browser |
| `web/` | the show and the public page |
| `lib/`, `bin/look` | the agent: Box, picking the lines, the voices, what it remembers |
| `server.mjs`, `desk.mjs`, `desk/` | the public page and your private desk |
| `demo/` | the made-up wedding speech and all nine copies of it |
| `tools/` | the rehearsal, and the pretend Box it runs on |
| `SPEC.md` | how the parts fit together |
| `test/` | the tests |

Made for Fly.io's Hack-mas, December 2026. [MIT licence](LICENSE).
