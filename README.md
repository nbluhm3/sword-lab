# Sword Lab

A copy of Sword for trying new ideas. Its icon says LAB, and it can't reach the real app or its data. You add every verse yourself, and everything stays on the device you add it on.

## Two folders, two apps

| | Sword | Sword Lab |
|---|---|---|
| Folder | `Sword App` | `Sword Lab` |
| Git branch | `main` | `playground` |
| On this computer | http://localhost:8791 | http://localhost:8793 |
| Look | Blue | Forge, with a knight. Three more color themes are in Settings |

To switch, open the other folder. Each folder always holds its own version, so there is nothing to change back.

**Never merge `playground` into `main`.** This branch removes things the real app needs. When you like an experiment, copy only that feature into the `Sword App` folder.

## Open it on this computer

Double-click **Start Sword Lab** in the `Sword Lab` folder. A black window opens, then your browser. Close the black window to stop.

## Put it on your phones

Once:

1. At https://github.com/new, make a repository called exactly `sword-lab`. Choose **Public**, leave everything else empty, and press **Create repository**. Your verses are not in it.
2. In the `Sword Lab` folder, double-click **Upload Sword Lab**. Sign in to GitHub if it asks.
3. In the `sword-lab` repository, open **Settings**, then **Pages**. Under **Branch** choose `main`, then **Save**.
4. After a few minutes, open https://nbluhm3.github.io/sword-lab/ in Chrome on your phone. In the three-dot menu, choose **Add to Home screen** or **Install app**.

After any change, double-click **Upload Sword Lab** again. A minute or two later, close Lab on your phone and open it again.

## Bring in your verses

1. In Sword, open **Settings** and press **Download a backup**.
2. In Sword Lab, open **Settings** and press **Load a backup**, then choose that file. On a new Lab, the first screen has a button for this too.

Verses you typed in Sword arrive with their words, notes, themes and progress. For verses Sword found online, only the reference comes over. They wait at the top of the **Verses** tab until you type or paste the words, and they start as new. If one was in a playlist, add it to that playlist again. Shared playlists aren't in backups.

A backup file holds your verses and notes. Don't upload it to GitHub.

## Finding your way around

- **Home** starts the day's quiz. Then you choose Squire, or a quiet quiz with no talking.
- **Verses** has every verse, with search, themes and playlists. The plus adds a verse. Tap a verse to see its words, your progress and which kinds of quizzes you've done.
- **Quiz** is for choosing: 5 or 10 minutes, your whole list, a playlist, one verse, or the ones you missed.
- **Progress** shows how you're doing overall and what you're still learning.
- **Settings** is the gear on Home. Colors, quiz length and the kinds of quiet quizzes are there.

When a quiz's time is up, you finish the verse you're on.

## Good to know


- **Translations.** Type any label you like, such as NKJV or The Message.
- **Not in Lab.** Syncing, the Us tab and the daily reminder need a Supabase project, so they are hidden. Their code is still here. To try something with them, use a separate Supabase project for Lab and fill in `config.js`. Never use the real Sword project.
- **Talking with Squire.** Open the **Quiz** tab and tap **Squire**. Squire speaks first. Everything works by voice, and you can tap the suggestions too:
  - To start: "yes", "today's verses", "ten minutes", "my whole list", "the one about peace", "Romans 8:28", a playlist's name, "quiz me", "how am I doing?"
  - While you recite: "hint", "skip", "wait", "stop", "I'm done". Say the reference after the verse if you like. Squire tells you if it's the wrong one, but only the verse counts.
  - After a verse: "try again", "go back", "you misheard me", "something else".
  - With several verses, Squire tells you how you did, says any part you missed, and moves on by itself. With one verse, it asks what you'd like.
  - Tap Squire to interrupt, pause or carry on. To have Squire wait for a tap first, turn off **Start talking when I open Squire** in **Settings**.
  - The lines Squire says are in `LINES` and `HELLO` in `squire.js`. Change them freely.
- **Squire's AI.** It's off until you set it up. The steps are in `SETUP.md`, in the `supabase` folder. It words the reactions and hints, and works out what you'd like when you talk to Squire in your own words, such as "give me an easier one". The app still picks the actual verses from your list, and still grades. When it's on, the verse and what you said go to OpenAI, and each request uses a tiny bit of paid credit. A request also sends the references, themes and progress of up to 150 verses. Squire can also speak with an OpenAI voice, chosen in **Settings**. Then the lines Squire says go to OpenAI, including corrections, which can be a whole verse, and each new one uses a little paid credit. OpenAI can also listen instead of Chrome, which sends it your voice and costs about 2 cents a minute.
- **Talking live.** Turn on **Talk live, like a phone call** in **Settings** to have a real conversation. Squire finds its own words, you can chat between verses, ask something partway through one, or talk over each other. The app still picks what "today" is, checks every word and saves the result. Squire only passes it on, so if what it says and the screen ever disagree, the screen is right. The call itself is in `live.js`, and what the app tells Squire is in `briefs` in `squire.js`. If it can't connect, Squire talks the usual way. Costs are in `SETUP.md`.
- **Nothing is backed up for you.** Lab's verses exist on one device only. Now and then, press **Download a backup** in Settings.
- **Voice.** With Squire, Chrome usually sends your voice to Google to turn it into text.
- **Themes.** You can add themes of your own to a verse. They stay on your device and never go to OpenAI. To change which themes are suggested, edit the word lists in `themes.js`.
- **Colors.** The four color themes are at the top of `style.css`. The knight and the icons are in `look.js`.
- **Kinds of quizzes.** Each verse keeps count of how you practiced it, starting with this version. Older practice shows as "Earlier".
- **Tests.** `python test/server.py pretend` runs Lab at http://localhost:8794 with a pretend Supabase, for testing only.
