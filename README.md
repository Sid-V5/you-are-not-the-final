# You Are Not the Final

![An ugly Christmas sweater with YOU ARE NOT THE FINAL knitted across the chest. In its belly is a television with antlers. On it is a talk show: the host is a stapler, and his guest is a Word document that has just been stamped NOT THE FINAL.](web/share.png)

Your Box folder has `final`, `final_v2` and `FINAL_REAL_USE_THIS`. A trashy talk show works out which copy is really the final, and reunites it with the paragraphs it never knew it had.

**[Watch the show](https://DEMO-ADDRESS)** (under two minutes, with sound) · **[Put your own folder on it](https://DEMO-ADDRESS/#yours)** (your files stay in your browser) · **[The video](https://VIDEO-ADDRESS)**

## Tonight's guests

It's the morning of the wedding, and there are nine Word files in the folder. All of it is made up.

- **`FINAL_REAL_USE_THIS`** was saved last and has the loudest name. Tom, the best man, opened an old copy on his phone and fixed one typo. It still has the story about Amsterdam in it, which the groom's mother had cut on purpose. *It is NOT the final.*
- **A ghost.** On Monday evening Nadia opened `_final`, wrote two paragraphs about the groom's dad, and saved. Tom still had the file open, and saved his over hers. There's no trace of her paragraphs in the folder, and a free Box account doesn't keep older versions. The agent had looked on Monday, so it still has them.
- **`Document1 (3)`** is sitting in the back row and hasn't said a word. *It's the final.*

The other seven don't get a chair. One of them, `final_invoice_marquee`, isn't even related.

The host is a stapler called Monty Clinch. He reads the results off a sweater his mother knitted: one row for each copy, one stitch for each paragraph, a hole where a copy hasn't got it. Then the show stops and waits, because what goes back in is up to you.

If you say yes, one new file appears in your Box folder: `THE ACTUAL FINAL.docx`. It's the final, with Nadia's paragraphs added as Word's own tracked changes, under her name. Your files are never changed, renamed or deleted.

## Cut, or lost?

This is the part that isn't a joke. Compare two copies, and you'll see that one has a paragraph the other hasn't. You won't see why.

- Somebody **cut** it. Then it should stay cut, and nobody should ask you about it.
- Or it got **lost**: written in some other copy, and the final never had it. That's the one you want to hear about.

Word happens to know. It gives every sitting a random number, stamps what you type with it, and keeps a list in the file of all the sittings that file has been through. So:

> If the final's list has the number on the paragraph, the paragraph was there once and somebody took it out.<br>
> If it hasn't, the paragraph never arrived.

How far can you trust that? We counted, in all 149 modern Word files from a public archive of the City of Zurich's website (Digital Corpora, `2023-04-03-www.stadt-zuerich.ch.zip`). 143 of them have a list. Every one of their 20,732 paragraphs has a number, and it's in its own file's list.

**So the first half is as good as proof. The second half is only a strong hint.** Some of those files are copies of one thing. Where two copies had their numbers in common, they shared 717 paragraphs, and both knew the number on 604 of them. The other 113 had been pasted or typed again along the way, so going by the number alone, we'd have called them lost.

That's why a number on its own never makes a paragraph lost. The paragraph also has to be missing from the final, in any wording, and from everything the final grew from. And then Monty asks you.

Count your own files, without sending them anywhere:

```bash
node tools/numbers.mjs FOLDER
```

When there are no numbers, because the file has been through a program like LibreOffice, it goes by the words and the dates, and says so when it isn't sure. Researchers have drawn family trees from Word's numbers for years, so that part isn't our idea. The stapler is.

## Who gets a say

| | |
|---|---|
| **Which copy is the final, who grew out of whom, what was cut, what was lost** | Code, by comparing the text. Names count for nothing: press *Swap all the names round* at the end of the show, and the same document wins |
| **What a guest says** | The guest. **Every line is a real sentence from that document.** Gemini sees the sentences with numbers in front and answers with a number, so it can't write a word. The worst a cheeky file can do is talk it into a different one of its own lines |
| **What Monty says** | We wrote it. Code fills in the names, dates and counts, and picks his comebacks |
| **What goes back in** | You |

The parts worth reading: [`web/engine/family.js`](web/engine/family.js) (the tree, the final, cut or lost), [`web/engine/rescue.js`](web/engine/rescue.js) (tracked changes, with every other byte left alone) and [`lib/casting.mjs`](lib/casting.mjs) (all the model is allowed to do).

## How often is it wrong?

We made up 1,000 folders whose whole history we knew. People add, cut, reword and move paragraphs, borrow from each other's copies, make short versions, and open an old copy last just to fix a typo. The engine had never seen these 1,000 before we ran this.

| | Every copy still there | Some copies missing | Some missing, and no hidden numbers | Nothing but the text, not even dates |
|---|---|---|---|---|
| Found the final | 927 of 998 | 882 of 993 | 891 of 993 | 226 of 998 |
| Was right when it said it was sure | 400 of 401 | 351 of 356 | 413 of 433 | it was never sure |
| Found the lost paragraphs, once it had the right final | 2,469 of 2,484 | 2,211 of 2,367 | 1,940 of 2,427 | 244 of 469 |
| What it offered to put back really was lost | 2,469 of 2,472 | 2,211 of 2,222 | 1,940 of 1,959 | 244 of 346 |

So with some copies missing it picks the wrong final about one time in nine. Mostly it falls for an old copy that somebody opened again and changed a little, or for a side copy that has had far more work than the real one. It's only sure about four times in ten. The rest of the time Monty says "PROBABLY not", and you can tell him which copy it should have been. Then he does the show again.

Run the same 1,000 yourself, in about a minute:

```bash
node test/engine-histories.mjs 20000000 1000
```

## Why it needs its own computer

The page can do the sums on files you drop on it. It can't do what the agent does, because it wasn't there on Monday.

- **It remembers.** Every version it has read is on the Sprite's disk, so saving over somebody doesn't lose them. [A test](test/engine-demo.test.mjs) checks that the folder alone shows no sign of Nadia's paragraphs. If your Box plan keeps older versions, it reads those too, and can find what was saved over before it ever looked.
- **It sleeps.** An automation wakes it every fifteen minutes. It looks in the folder, and if nobody has saved anything it goes straight back to sleep.
- **It doesn't nag.** It only makes a show when the verdict changes, when somebody saves a newer copy that isn't the final, or when another paragraph gets lost. Say no to a paragraph once, and it won't make another show just to ask you again.
- **There are no keys on it.** Box, Gemini and Deepgram are all reached through Fly.io's connectors.
- **It has two addresses.** Anybody can open the public page, with the made-up wedding on it. Your own folder is on the other one, which Fly.io only opens for you.

## What it can't do

- It only reads `.docx`. It leaves pictures, comments, headers and footnotes in the final exactly as they are, but it doesn't compare them.
- It can't give back something it has never seen. If a paragraph was written and saved over between two looks, it's gone, unless your Box plan keeps older versions.
- If somebody retyped a paragraph from scratch, it can look new.
- The sentences Gemini chooses from go to Google, and what's said goes to Deepgram to be spoken. If you put your own folder on the public page, neither happens: it's all worked out in your browser.
- With a free Gemini key, [Google's terms](https://ai.google.dev/gemini-api/terms) let it use what you send to improve its products. For a folder that matters, use a paid key, or leave Gemini out: a simple rule then picks the lines, and it makes no difference to which copy is the final.

## Try it now, with no accounts

Open [the page](https://DEMO-ADDRESS/#yours) and drop in your own Word files.

Or run the whole thing with Node 22 or newer. This plays the week before the wedding in a pretend Box, has the agent look in every evening, and leaves both pages up at `localhost:8080` and `localhost:8081`:

```bash
npm run rehearse -- --stay
```

```bash
npm test
```

There are no packages to install, here or anywhere else in the project.

## Give it your own folder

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

To see it do the wedding, choose a new, empty Box folder on your desk and put the files in it a day at a time: `monday`, then `thursday`, then `saturday`. Let it look after each one.

```bash
sudo -u show /opt/show/bin/node /opt/show/tools/fill-box.mjs monday
```

## Backstage

| | |
|---|---|
| `web/engine/` | reading Word files, the family tree, cut or lost, the knitting, the tracked changes, the running order. The same code runs on the Sprite and in your browser |
| `web/` | the show, the sweater and the public page |
| `lib/`, `bin/look` | the agent: Box, picking the lines, the voices, what it remembers |
| `server.mjs`, `desk.mjs`, `desk/` | the public page and your private desk |
| `demo/` | the made-up wedding: what every copy says, the nine files in the folder, and the one somebody saved over |
| `tools/` | the rehearsal and the pretend Box it runs on, what puts the wedding into a real one, and what counts Word's numbers |
| `SPEC.md` | how the parts fit together |
| `test/` | the tests |

Made for Fly.io's Hack-mas, December 2026. [MIT licence](LICENSE).
