# Exlide

Exlide is a live presentation tool. It listens to the speaker, transcribes the speech, and has an AI "slide director" build and update a reveal.js deck while they talk. The speaker can type short steering notes ("skip the history, go to examples"), and the director treats those as high-priority instructions.

The app runs in a browser and, later, as a Windows `.exe` built with Tauri, from one codebase. It works with free providers by default.

## For teachers

You teach, Exlide makes the slides. Nothing to prepare.

**You need:** a Windows 10 or 11 laptop with an NVIDIA graphics card (an RTX 5050 or better is ideal), a microphone, **Google Chrome** (free, [google.com/chrome](https://www.google.com/chrome/)), and internet during the lesson (the browser turns your voice into text online). Exlide also works in Edge, but in real lessons Chrome understood speech clearly better.

**Install (only once)**
1. Download **Exlide-Setup-1.0.0-beta.exe** from the [release page](https://github.com/Cezar-22/Exlide/releases/tag/v1.0.0-beta).
2. Double-click it. If Windows says "Windows protected your PC", click **More info**, then **Run anyway** (the beta is not signed yet).
3. Wait until it says "Exlide is installed". The first time it downloads the free AI (about 5 GB), which can take a while.

**Start a lesson**
1. Double-click **Exlide** on the desktop. (Or type `exlide` in a Command Prompt or PowerShell window.)
2. Exlide opens in Chrome (wherever Chrome is installed; Edge only if there is no Chrome). Press **Start** and allow the microphone. *Version 1.0.0-beta still opens Edge: copy the address `http://localhost:5174` into Chrome instead.*
3. Teach normally. Your words appear at the bottom, and slides follow a few seconds later.

**The buttons at the bottom**

| Button | What it does |
|---|---|
| Microphone / pause | Pause listening, press again to continue. The slides stay. |
| Square (stop) | End the lesson. The slides stay on screen and Exlide offers to save them as a PDF. |
| Text box | Type a short instruction and press Enter, e.g. "add a slide with an exercise" or "skip the history". |
| `<` and `>` | Previous and next slide. The arrow keys and a presentation clicker work too. |

**Save the slides as a PDF:** press the square (stop), then **Save as PDF**. In the print window, choose **Save as PDF** as the printer and press Save.

**Pictures** (new, not in 1.0.0-beta): once a slide has 3 or more points, Exlide may add a free picture from Wikimedia Commons beside them, with its author and licence written underneath. Only when it clearly fits the topic, so slides with formulas or exercises usually get none. A picture also goes into the PDF.

**Teaching in Romanian:** on the start page, open **Settings**, set **Language / Limba** to Română and press Save.

**Groq assistant** (optional, free, new, not in 1.0.0-beta): a stronger online AI that helps the one on your laptop. When you move on from a slide, it tidies that slide using what you said (fixes misheard words and numbers, shortens long points). It also handles what you type in the text box and adds a summary slide when you press stop. The AI on your laptop still makes the slides, so the lesson goes on the same if Groq is slow, offline or out of free requests.
1. Go to [console.groq.com](https://console.groq.com) and sign in with Google, GitHub or an email address. No card is needed.
2. Open **API Keys**, press **Create API Key**, give it any name and copy the key (it starts with `gsk_`). Groq shows it only once.
3. In Exlide, on the start page, open **Settings**, paste the key into **Groq API key** and press Save. Exlide checks the key with Groq first.
4. Optional: **Groq assistant** chooses *On* (about 15-25 requests a lesson) or *Light* (typed notes and the summary only, about 5). **Groq requests per day** caps the use; Settings shows how much was used today. Exlide never uses more than 90% of Groq's daily free limit or half of its per-minute limit, so it never costs money.

The key stays on your laptop, in a file only Exlide's local server reads (`%LOCALAPPDATA%\Exlide\groq-key.txt`); it is never put in the page. **Remove key** in Settings, or uninstalling Exlide, deletes it. What Groq receives: one slide and what you said while it was shown, a typed note, or the slide titles and points for the summary. Groq says it does not keep this by default (see [Providers](#slide-director-llm-researched-2026-10-14-full-notes-in-logstxt)).

**If something goes wrong**
- *Your words don't appear at the bottom:* make sure your microphone is the default one in Windows (Settings, System, Sound, Input) and close Teams, Zoom or Discord. More help: [Mic troubleshooting](#mic-troubleshooting).
- *"The AI model is not running":* wait a minute after turning the laptop on, then open Exlide again.
- *Uninstall:* Windows Settings, Apps, Exlide, Uninstall.

### Pentru profesori (Română)

Tu predai, Exlide face slide-urile. Nu trebuie să pregătești nimic.

**Ai nevoie de:** un laptop cu Windows 10 sau 11 și placă video NVIDIA (ideal RTX 5050 sau mai bună), un microfon, **Google Chrome** (gratuit, [google.com/chrome](https://www.google.com/chrome/)) și internet în timpul lecției (browserul transformă vocea în text online). Exlide merge și în Edge, dar la lecțiile de test Chrome a înțeles vorbirea mult mai bine.

**Instalare (o singură dată)**
1. Descarcă **Exlide-Setup-1.0.0-beta.exe** de pe [pagina versiunii](https://github.com/Cezar-22/Exlide/releases/tag/v1.0.0-beta).
2. Dă dublu-clic pe el. Dacă Windows spune „Windows protected your PC”, apasă **More info**, apoi **Run anyway** (versiunea beta nu este încă semnată).
3. Așteaptă până scrie „Exlide is installed”. Prima dată se descarcă AI-ul gratuit (aproximativ 5 GB), ceea ce poate dura.

**Începe o lecție**
1. Dă dublu-clic pe **Exlide** de pe desktop. (Sau scrie `exlide` într-o fereastră Command Prompt sau PowerShell.)
2. Exlide se deschide în Chrome (oriunde ar fi instalat; în Edge doar dacă nu există Chrome). Apasă **Începe** și permite microfonul. *Versiunea 1.0.0-beta încă deschide Edge: copiază adresa `http://localhost:5174` în Chrome.*
3. Predă normal. Cuvintele tale apar jos, iar slide-urile apar după câteva secunde.

**Butoanele de jos:** microfon / pauză (oprește ascultarea pentru moment), pătrat / stop (încheie lecția, slide-urile rămân și le poți salva ca PDF), căsuța de text (scrii o instrucțiune scurtă și apeși Enter, de ex. „adaugă un slide cu un exercițiu”), `<` și `>` (slide-ul anterior și următor; merg și săgețile sau o telecomandă de prezentare).

**Salvare ca PDF:** apasă pătratul (stop), apoi **Salvează ca PDF**. În fereastra de imprimare alege „Salvare ca PDF” la imprimantă și apasă Salvare.

**Imagini** (nou, nu există în 1.0.0-beta): când un slide are cel puțin 3 idei, Exlide poate pune lângă ele o imagine gratuită de pe Wikimedia Commons, cu autorul și licența scrise dedesubt. Doar când se potrivește clar cu subiectul, așa că slide-urile cu formule sau exerciții de obicei nu primesc. Imaginea apare și în PDF.

**Limba română:** pe pagina de start deschide **Setări**, alege **Language / Limba**: Română și apasă Salvează.

**Asistentul Groq** (opțional, gratuit, nou, nu există în 1.0.0-beta): un AI online mai puternic care îl ajută pe cel de pe laptop. Când treci la alt slide, îl curăță pe cel terminat după ce ai spus (corectează cuvinte și numere auzite greșit, scurtează ideile lungi). Preia și ce scrii în căsuța de text și adaugă un slide de rezumat când apeși stop. Slide-urile le face tot AI-ul de pe laptop, deci lecția merge la fel dacă Groq e lent, fără internet sau fără cereri gratuite.
1. Intră pe [console.groq.com](https://console.groq.com) și conectează-te cu Google, GitHub sau o adresă de email. Nu trebuie card.
2. Deschide **API Keys**, apasă **Create API Key**, dă-i orice nume și copiază cheia (începe cu `gsk_`). Groq o arată o singură dată.
3. În Exlide, pe pagina de start, deschide **Setări**, lipește cheia la **Cheie API Groq** și apasă Salvează. Exlide verifică întâi cheia la Groq.
4. Opțional: **Asistent Groq** *Pornit* (cam 15-25 de cereri pe lecție) sau *Ușor* (doar notele scrise și rezumatul, cam 5). **Cereri Groq pe zi** limitează folosirea; Setările arată cât s-a folosit azi. Exlide nu folosește niciodată peste 90% din limita zilnică gratuită Groq sau peste jumătate din cea pe minut, deci nu costă nimic.

Cheia rămâne pe laptop, într-un fișier citit doar de serverul local Exlide; nu ajunge niciodată în pagină. **Șterge cheia** din Setări sau dezinstalarea Exlide o șterg.

**Dezinstalare:** Setări Windows, Aplicații, Exlide, Dezinstalare.

## Repository layout

```
Project/                 repo root
  claude.md              project instructions for the AI coding agent
  logs.txt               the agent's append-only work log
  README.md              this file
  Exlide/                the app (run every npm command in here)
    src/core/            platform-independent logic: deck, operations, director, transcript (no DOM / Tauri)
    src/adapters/        speech-to-text (stt/), LLM (llm/) and stock-image (images/) providers
    src/ui/              control bar, steering input, deck component, PDF export, styles
    server/              small proxy for hosted providers that need API keys
    fixtures/            recorded transcripts for replay mode
    scripts/             Node scripts (replay)
    tests/               Vitest tests
    installer/           Windows beta installer (npm run installer)
```

## What the initial commit contains

Step 0 (scaffold) only:
- Vite + TypeScript (strict) + Vitest tooling and the npm scripts listed below.
- The `SttProvider` and `LlmProvider` interfaces (`Exlide/src/core/providers.ts`), plus mock implementations for tests.
- A switchable debug logger for the app's own diagnostics (`Exlide/src/core/debug.ts`).
- Config read from whitelisted env vars (`Exlide/src/config.ts`, `Exlide/vite.config.ts`). API keys never reach the client.
- A UI shell with the mic button, steering input and slide area. None of it is wired up yet.

Step 1 (deck model):
- Deck state and limits (`Exlide/src/core/deck.ts`): at most 5 bullets per slide, bullet and title length caps, 40 slides.
- Operation types, defined once (`Exlide/src/core/operations.ts`): `add_slide`, `update_bullets`, `set_title`, `remove_slide`, `reorder`, `no_change`.
- Validator for untrusted model output (`Exlide/src/core/schema.ts`). It parses JSON (bare array, `{"operations": [...]}`, code fences, surrounding chatter), checks each op's shape and slide references in sequence, and drops invalid ops with a reason.
- Pure, immutable reducer (`Exlide/src/core/reducer.ts`). Edits that change nothing return the same object, so the renderer can skip them without flicker.

Step 2 (renderer):
- `Exlide/src/ui/deck-view.ts` wraps reveal.js. It diffs each new deck snapshot against the DOM, so unchanged slides and bullets stay put and new ones fade in. Text is set with `textContent` only, because model output is untrusted.
- A fixed demo operation list (`Exlide/src/ui/demo.ts`) drives the renderer through the real validator. It includes one deliberately bad op, which gets dropped and logged.
- `npm run build:single` builds the whole browser app into a single `index.html` that opens straight from disk.

Step 3 (director, no audio yet):
- `Exlide/src/core/director.ts` runs one tick at a time. It skips the call when there are no new words, when the current slide is younger than 8 s, or when a call is already running. Otherwise it sends the transcript window, the deck and any steering note to the LLM. Invalid replies get one retry with the error message, then a fallback to `no_change`.
- `Exlide/src/core/stability.ts` enforces the 8 s dwell, at most one new slide per reply, and at most one existing bullet reworded or removed per update. Typed steering notes override all three.
- `Exlide/src/core/transcript.ts` keeps the last 3 minutes of final text and a running summary (the titles already on the deck).
- `Exlide/src/core/prompts.ts` holds a short prompt with two examples. `Exlide/src/core/json-schema.ts` is the reply schema, passed to providers' structured-output modes.
- Providers: `Exlide/src/adapters/llm/ollama.ts` (browser and Node) and `Exlide/server/llm/openai-compatible.ts` (Groq, server/Node only because it needs a key).
- Replay mode (`npm run replay`) and two recorded fixtures. In the app, `?paste` opens a dev panel to play a pasted transcript in real time, and the steering input works there.

Not yet verified against a real model: Ollama is not installed on the dev machine and there is no Groq key yet. Everything is tested with a mock LLM.

Step 4 (speech input, browser):
- Mic button: open the app with no URL parameters and press **Start** (the mic turns on with it). `Exlide/src/adapters/stt/webspeech.ts` uses the Web Speech API in continuous mode with interim results, restarts it after pauses, backs off on network errors, and shows clear messages for a denied permission or a missing mic.
- An input-level ring on the button (`Exlide/src/ui/mic-level.ts`) and "Listening on: <device>" in the status line confirm which mic is live. Recognized words appear there as a live caption.
- Teaching subjects: the director prompt (`Exlide/src/core/prompts.ts`) knows how to write math, physics and CS formulas (a² + b² = c², F = m·a, O(log n)) and fixes common recognition slips ("pie r squared" → π·r²). There are three lesson fixtures: `math-pythagoras`, `physics-newton`, `cs-binary-search`.
- A live caption bar shows the words as they're recognized. A built-in mic check (`Exlide/src/core/mic-check.ts`) explains in plain words when the mic has sound but no words come back, when the speech engine never got the mic, or when there's no internet.
- Tuned against `llama3.1:8b` on the three lesson fixtures (2026-10-14). The model sees which slides are full and which words are new. It may only delete or reorder slides when a typed steering note literally asks for that, so slides the class has seen never vanish.
- Not done yet: running this inside Tauri (needs the Rust toolchain).

Landing page (user's design, "web interface v1"):
- The app opens on the landing page: logo, tagline, wave animation, Start / Info / Settings. **Start** opens the presentation and turns the mic on in the same click, so the permission prompt appears right away.
- **Info** is a short how-to. **Settings** sets the speech language, slide-update speed and AI model. They're saved in the browser (`localStorage`) and override the `.env` defaults (`Exlide/src/settings.ts`).
- The design came from a Lovable project (React, Tailwind, TanStack Start). It was ported 1:1 to plain TypeScript + CSS (`Exlide/src/ui/landing.ts`, `landing.css`) instead of adding React and ~60 packages. The original folder `web interface v1/` is left untouched and kept out of git (`.git/info/exclude`). Logo: `Exlide/src/assets/exlide-logo.png`. Fonts: Manrope + Sora from Google Fonts.
- `?demo` and `?paste` skip the landing page.

Languages (English and Romanian):
- **Settings → Language / Limba** (the first setting) chooses the lesson language. One choice sets three things: speech recognition (`en-US` / `ro-RO`), the language the slides are written in, and all app text (landing page, Info, Settings, buttons, mic hints, errors).
- Interface text: `Exlide/src/i18n.ts` (TypeScript rejects a language with missing text). Languages: `Exlide/src/core/language.ts`. Romanian slide rules (diacritics, short phrases, Romanian speech slips like "a la pătrat" → a²): `LANGUAGE_RULES` in `Exlide/src/core/prompts.ts`.
- Romanian lesson fixtures: `ro-matematica-pitagora.txt`, `ro-fizica-newton.txt`. A `# lang: ro-RO` line in a fixture makes replay run it as a Romanian lesson.
- Measured with `llama3.1:8b` (2026-10-14): 87-88% of the model's operations valid in Romanian, 84-88% in English, about 1 s per update. Romanian slides are correct and readable but not perfect: some bullets land on the wrong slide or stay long. A larger multilingual model might do better, not tested yet.

Presentation controls (bottom bar, left to right):
- **Logo** (the Exlide mark on a light tile, plus the wordmark).
- **Mic / pause.** While listening the button is green with a pause icon and a level ring. Press it to pause: speech recognition and the director stop, and the slides stay. Press again (mic icon) to resume.
- **Stop** ends the lesson. The mic turns off for good, the slides freeze as they are (a model reply still in flight is thrown away), and a dialog asks whether to save the slides as a PDF. Afterwards the Stop button turns into a **Save as PDF** button, so the PDF can be made later too.
- **Steering input**, then **previous / slide counter / next**. The arrow keys and PageUp / PageDown (what presentation clickers send) also navigate, unless you're typing in the steering box. Going back counts as a change on screen, so the director leaves the slide alone for the 8 s dwell. New content still jumps to the slide it belongs to.
- **PDF:** "Save as PDF" lays the deck out as one 16:9 page per slide (white page, green accents, logo and page number in the footer) and opens the browser's print window. Choose "Save as PDF" as the printer. The suggested file name is `Exlide - <first slide title> - <date>`. No PDF library is used.

Beta installer (1.0.0-beta): `npm run installer` builds `Exlide-Setup-1.0.0-beta.exe`. It installs Exlide per-user (no admin), installs Ollama if missing, downloads `llama3.1:8b`, and adds the `exlide` command, Start menu and desktop shortcuts, and an uninstall entry. `exlide` starts Ollama and a tiny local web server, then opens the browser (Edge in 1.0.0-beta; Chrome first since 2026-12-10, see below). Tested on the dev machine in a scratch folder (install, update over a running copy, uninstall). Not yet tested on a clean laptop. Since 2026-12-10 the installer default is `qwen3:8b` (thinking off): testers found `llama3.1:8b` too weak on an RTX 5050 laptop. The published 1.0.0-beta still installs `llama3.1:8b`.

Pictures on slides (2026-12-10):
- Once a slide has at least 3 bullets, `Exlide/src/core/illustrator.ts` asks the model (JSON mode, thinking off, about 40 tokens) for a 2-4 word English search, or none for formulas, exercises, code, definitions, homework and summaries. English works for Romanian lessons too.
- Exlide searches Wikimedia Commons and keeps a result only if its title and categories mention at least two of the search words, one of them in the title. Vague words don't count, school-unsafe titles and categories are filtered out, and a picture already on another slide is never reused. Then the model checks the best one or two titles with a yes/no; only a yes is placed.
- One picture per slide, never swapped, and it doesn't restart the 8 s stability dwell. It shows beside the bullets once loaded (no jump, no broken icon), with "title by author, licence, via Wikimedia Commons" underneath, and it's in the PDF too. A failed search is tried again after 30 s; Stop ends it.
- Checked in Chrome with `qwen3:8b` on 4 lessons: pictures on the solar roof, home battery, binary search and linear search slides. A wrong "gas mask, rocket" photo was rejected by the yes/no check; formula and homework slides got none.

Short bullets and no overflow (2026-12-10):
- `qwen3:8b` copied the speaker's sentences into bullets, which ran off the bottom of a slide with a picture. Three fixes: the prompt shows two spoken sentences next to the short bullet made from each; the validator rejects bullets over 12 words with a message asking for a note of at most 8 (one retry); and as the last guarantee a slide or PDF page that is still too full shrinks its text in steps until it fits.
- `npm run replay` now reports bullet length. On the 7 fixtures, bullets over 8 words went from 48% to 15%, the average from 9.3 to 5.9 words, and none is over 12. Cost: some more retries, and 6 replies over 7 lessons fell back to no change.

Chrome first (2026-12-10):
- Testers found speech recognition clearly worse in Edge than in Chrome, so every launcher now opens Chrome: the installed `exlide` command, and the developer `exlide` (cmd and Git Bash). They share `Exlide/installer/open-browser.ps1`, which looks for Chrome where Windows registers it (App Paths, per-user and per-machine), in Program Files, Program Files (x86) and AppData\Local (per-user installs), Chrome's uninstall entry and the PATH, then Beta/Dev/Canary. No Chrome: Edge, then the default browser. `EXLIDE_BROWSER=<path to .exe>` overrides it. `open-browser.ps1 -Find` prints what it would use.
- The installer says so when it finds no Chrome, with the download link. In the app, Start shows a tip in the caption bar when it runs in Edge (`Exlide/src/ui/browser.ts`); the first spoken words or any mic problem replace it.
- Tested: the finder on this PC and on fake layouts (Chrome only in AppData, Edge only, nothing, bad override); a scratch install where `exlide` opened `http://localhost:5174/` in the chosen browser; both developer launchers; the tip in a separate headless Edge profile (shown) and Chrome (not shown).

Still missing: speech input inside Tauri (step 4), live loop and proxy (step 5), Tauri packaging (step 6).

## Run

This section is for developers. Teachers: see [For teachers](#for-teachers).

Requires Node.js 22.18+ (developed on 24.20).

**Two `exlide` commands.** The installed app (from the setup .exe) has its own `exlide`, which serves the built app on http://localhost:5174. The developer `exlide` below runs the dev server from the source on port 5173. They can't clash on ports, but if both are on PATH, the one listed first wins.

**Quick start (developer):** type `exlide` in any new terminal (cmd, PowerShell or Git Bash). It installs dependencies on the first run, starts the dev server and opens http://localhost:5173 in Chrome (Edge if there is no Chrome). Stop it with Ctrl+C. The launchers are `Exlide/bin/exlide.cmd` and `Exlide/bin/exlide`, and `Exlide/bin` was added to the user PATH. On another machine, add that folder to PATH yourself. `EXLIDE_NO_BROWSER=1` skips opening the browser.

Manual way:

```
cd Exlide
npm install
cp .env.example .env     # optional, the defaults work without it
npm run dev              # http://localhost:5173
```

Renderer demo (no AI, no mic): open http://localhost:5173/?demo. Use `?demo=800` for a faster step (milliseconds).

Single HTML file (no server needed):

```
cd Exlide
npm run build:single     # writes Exlide/dist-single/index.html (~760 kB, fonts inlined)
```

Double-click that file to open it in Chrome or Edge, and add `?demo` to the URL to see the demo. Caveats: on `file://` the browser asks for mic permission more often. Browsers also send `Origin: null` from `file://`, which Ollama's default allow-list probably rejects, so set `OLLAMA_ORIGINS=*` (untested) or use `npm run dev` instead.

Director without a mic: start Ollama (see Providers), run `npm run dev`, open http://localhost:5173/?paste, paste a transcript (or a file from `Exlide/fixtures/`) and press Play. `?paste=4` plays it 4x faster. Type steering notes in the bottom input.

**Windows installer (beta):**

```
cd Exlide
npm run installer        # writes Exlide/release/Exlide-Setup-<version>.exe
```

The build uses IExpress, which ships with Windows, so nothing extra needs installing. The repo path must not contain spaces (an IExpress limit). The release settings (model `qwen3:8b`, 6 s updates, debug log off) are fixed in `Exlide/installer/build.ps1`, so a developer `.env` can't leak into a release. Test an install without touching PATH or shortcuts: unpack with `Exlide-Setup-<version>.exe /Q /C /T:<folder>`, then run `powershell -ExecutionPolicy Bypass -File <folder>\install.ps1 -InstallDir <scratch> -NoPath -NoShortcuts -NoLaunch`. `install.ps1` also takes `-Model <name>`, `-SkipOllama` and `-SkipModel`.

Tauri build: not set up yet (step 6).

## Test

```
cd Exlide
npm run typecheck   # tsc against three configs: core (no DOM), app (DOM), node (tests/scripts/server)
npm test            # Vitest, no network calls
```

Replay mode feeds the recorded transcripts in `Exlide/fixtures/` through the director on a simulated clock (no mic, no waiting between ticks) and prints a quality report: calls, retries, fallbacks, valid / dropped / `no_change` counts, ops held by stability, latency, screen changes, the shortest time any slide stayed up, and the final deck.

```
cd Exlide
npm run replay                                   # all fixtures, provider from .env (default ollama)
npm run replay -- --provider mock --no-latency   # offline pipeline check
npm run replay -- --provider ollama --model qwen3:4b --fixture fixtures/git-basics.txt
npm run replay -- --provider groq --interval 4000   # needs GROQ_API_KEY in .env
npm run replay -- --verbose                      # also print every prompt / reply / dropped op
npm run replay -- --json > report.json           # machine-readable, to compare providers
```

Fixture format (`Exlide/src/core/fixture.ts`): `[mm:ss] spoken text`, `[mm:ss] >> steering note`, `# comment`. Plain prose works too and is timed at a normal speaking rate.

## Modify

- Provider interfaces: `Exlide/src/core/providers.ts`.
- Add or change an operation: the type in `Exlide/src/core/operations.ts`, then its validation in `schema.ts` and its effect in `reducer.ts`. TypeScript's exhaustive switches point to every place that needs updating.
- Slide limits (bullets, lengths): `LIMITS` in `Exlide/src/core/deck.ts`. `shortBulletWords` (8) is what the prompt asks for, `maxBulletWords` (12) is where the validator rejects a bullet.
- Text that doesn't fit a slide shrinks (down to 60%): `Exlide/src/ui/fit.ts`, called from `deck-view.ts` (screen) and `print-deck.ts` (PDF).
- Which env vars the browser can see: `PUBLIC_ENV` in `Exlide/vite.config.ts`. Never add a key there.
- App config defaults: `Exlide/src/config.ts`.
- Add a language: add it to `LANGUAGE_OPTIONS` in `Exlide/src/core/language.ts`, a full `Strings` entry in `Exlide/src/i18n.ts`, a `LANGUAGE_RULES` entry in `Exlide/src/core/prompts.ts`, and a fixture with `# lang:` to test it.
- Landing page: `Exlide/src/ui/landing.ts` (markup, Info text, Settings form) and `Exlide/src/ui/landing.css` (design tokens at the top). Settings fields and their validation: `Exlide/src/settings.ts`.
- UI look: `Exlide/src/ui/styles.css`. reveal.js theme: the `reveal.js/theme/*.css` import in `Exlide/src/ui/deck-view.ts`.
- How decks render and animate: `Exlide/src/ui/deck-view.ts`. Demo script: `Exlide/src/ui/demo.ts`.
- Presentation buttons (logo, mic/pause, stop, previous/next, counter): `Exlide/src/ui/controls.ts`, wired in `Exlide/src/main.ts` (`mountMic`, `mountEnd`, `mountNavigation`, keyboard keys in `NAV_KEYS`). Navigation logic: `navigate` in `Exlide/src/core/reducer.ts`. End-of-lesson dialog: `Exlide/src/ui/end-dialog.ts`.
- PDF export: page layout in the `@media print` block of `Exlide/src/ui/styles.css`, page building in `Exlide/src/ui/print-deck.ts`, file name in `Exlide/src/core/export.ts`.
- Installer: `Exlide/installer/`. `install.ps1` (what setup does, its steps and default model), `exlide.ps1` (what the `exlide` command starts), `open-browser.ps1` (which browser opens: Chrome first, also used by `Exlide/bin/exlide*`), `server.ps1` (local web server, port 5174), `uninstall.ps1`, `build.ps1` (release settings and packaging).
- Single-file build: the `inlineIntoHtml` plugin in `Exlide/vite.config.ts`.
- Director behavior: `Exlide/src/core/director.ts`, the prompt in `Exlide/src/core/prompts.ts`, stability thresholds in `DEFAULT_STABILITY` (`Exlide/src/core/stability.ts`), transcript window and token budget in `DEFAULT_DIRECTOR_OPTIONS` (`director.ts`). Check every change with `npm run replay`.
- Add an LLM provider: implement `LlmProvider` in `Exlide/src/adapters/llm/` (no key needed) or `Exlide/server/llm/` (needs a key), then add it to `Exlide/src/adapters/llm/index.ts` and `makeProvider` in `Exlide/scripts/replay.ts`.
- Add a fixture: drop a `.txt` into `Exlide/fixtures/`. Replay and the tests pick it up automatically.
- Groq assistant (helps the local model; never the live director): what it does and its prompts in `Exlide/src/core/assistant.ts`; how a polished slide is applied (`editSlide`, `addClosingSlide`) and where typed notes go (`steeringLlm`) in `Exlide/src/core/director.ts`; the free-limit budget in `Exlide/src/core/groq-budget.ts` (`MINUTE_SHARE`, `DAY_SHARE`, `ASSUMED_LIMITS`); request format and limit headers in `Exlide/src/core/openai-chat.ts`; the browser provider in `Exlide/src/adapters/llm/groq.ts`; the key proxy in `Exlide/server/groq-proxy.ts` (dev, wired in `vite.config.ts`) and `Exlide/installer/server.ps1` (installed app), which must keep the same endpoints and rules; Settings fields in `Exlide/src/settings.ts` and `Exlide/src/ui/landing.ts`; wiring in `Exlide/src/ui/session.ts` and `createAssistant` in `Exlide/src/main.ts`.
- Pictures on slides: when and how a picture is chosen (3-bullet rule, prompts, relevance and school filters, the model's yes/no check) in `Exlide/src/core/illustrator.ts`. Image services in `Exlide/src/adapters/images/` (implement `ImageSearchProvider` from `providers.ts` and add it to `index.ts`). On-screen layout: `.has-image` rules in `Exlide/src/ui/styles.css` and `makeFigure` in `Exlide/src/ui/deck-view.ts`. Turn pictures off with `IMAGE_PROVIDER=none`.

`tsconfig.core.json` has no DOM or Node types, so any browser or Node API used in `src/core` fails typecheck. That is deliberate: it keeps the core portable.

## Providers

Switch with `LLM_PROVIDER` / `LLM_MODEL` (and later `STT_PROVIDER`) in `Exlide/.env`. Copy `.env.example` to start.

### Slide-director LLM (researched 2026-10-14; full notes in `logs.txt`)

| Order | Provider | Cost | Your text used for training? | Notes |
|---|---|---|---|---|
| 1 (default) | **Ollama**, local, model `qwen3:8b` with thinking off | free, unlimited | no, it never leaves the machine | JSON-schema `format` (constrained decoding). About 5.2 GB, fits an 8 GB GPU. Thinking is switched off in `Exlide/src/adapters/llm/ollama.ts` (`think: false`, only for models that report the thinking capability). `qwen3:4b` for weaker laptops. Use `DIRECTOR_INTERVAL_MS=6000`-`8000`. |
| 2 | **Groq** free plan, `openai/gpt-oss-120b`, as the **assistant** (see below), not the live director | free, no card | Groq's data page: inference requests are not retained by default (troubleshooting and abuse logs up to 30 days; Zero Data Retention can be switched on in Data Controls); it does not mention training | Strict `json_schema`, low reasoning effort. Checked 2026-12-10, see below. Needs a key, so it goes through the local key proxy. |
| 3 (paid, optional) | **Anthropic `claude-haiku-5-5`** | paid | no | Best quality. Wired up in step 5 with the proxy. Never Opus in the live loop. |

**Groq assistant (checked 2026-12-10).** Groq's rate-limit page lists, for `openai/gpt-oss-120b` (also `gpt-oss-20b` and `qwen/qwen3.8-27b`): 30 requests/min, 1,000 requests/day, 8,000 tokens/min, 200,000 tokens/day. A third-party page (citing an email from Groq) says the free plan drops to 10 requests/min and 100/day from 2026-12-14; Groq's own docs did not confirm it. So Exlide never hardcodes the limits: it reads them from Groq's reply headers (`x-ratelimit-*-requests` = per day, `x-ratelimit-*-tokens` = per minute, `retry-after` on a 429), and assumes 100/day until the first reply. It uses at most half of the per-minute tokens and 90% of the daily requests and tokens, or the teacher's own daily cap if lower. Every reply is validated like the director's; anything late, invalid or blocked is skipped and Qwen goes on alone. Without a key, or with the assistant off in Settings, nothing is sent to Groq. Sources: [rate limits](https://console.groq.com/docs/rate-limits), [your data](https://console.groq.com/docs/your-data), [structured outputs](https://console.groq.com/docs/structured-outputs), and the unconfirmed claim at [klymentiev.com/blog/groq-pricing](https://klymentiev.com/blog/groq-pricing).

Why an assistant and not the director: the live director needs a call every 4-8 s (about 500-900 an hour), which the free limits cannot carry. Polishing finished slides, typed notes and one summary need about 15-25 calls a lesson, where the stronger model makes the most difference.

Ruled out: Gemini free tier (Google no longer publishes the limits, reports say they were cut to about 20 req/day on some models, and outside the EEA/UK/CH free-tier data is used and human-reviewed), Cerebras (a 30-day $5 trial, not ongoing free), OpenRouter free models (about 50 req/day), Mistral free tier (requires opting in to training).

Setting up Ollama: `winget install Ollama.Ollama` (or https://ollama.com), then `ollama pull qwen3:8b` (about 5.2 GB; needs a GPU with 8 GB), or `ollama pull qwen3:4b` on a weaker laptop. Set `LLM_MODEL` in `Exlide/.env` to match. Ollama starts with Windows and runs in the tray. The browser dev server (localhost) is on Ollama's default CORS allow-list. The Tauri window on Windows (`http://tauri.localhost`) is not, so step 6 handles that.

### Mic troubleshooting

Press Start (the mic turns on by itself), then say a full sentence. The words should appear in the dark caption bar at the bottom of the slide area within about a second. If they don't:

1. **Use Chrome.** `exlide` opens Chrome wherever it is installed. Edge works but recognized speech worse in real lessons (the app shows a tip when it runs in Edge). Other browsers (Opera, Firefox) don't have working speech recognition.
2. **Allow the microphone** when the browser asks. If you clicked Block: click the icon at the left of the address bar, then Microphone → Allow, and reload.
3. **Pick the mic in Windows.** Settings → System → Sound → Input: choose the mic and use "Test your microphone". For the Sennheiser HD 450BT choose **"Headset (LE-HD 450BT Hands-Free)"**. The status line shows which device Exlide is listening on.
4. **Close other apps using the mic** (Teams, Discord, Zoom, OBS). They can hold on to a Bluetooth headset.
5. **Internet:** Chrome and Edge do speech recognition online. With no connection, the caption bar says so.
6. **Accent or language:** recognition copes well with accents in English. If you teach in Romanian, set `STT_LANG=ro-RO` in `Exlide/.env` and restart `exlide`.
7. Still nothing? Press F12 → Console and look for `[exlide] stt.state` lines. The event names (`audiostart`, `soundstart`, `speechstart`, `error:...`) show exactly how far the audio got.

### Stock pictures (checked 2026-12-10)

Switch with `IMAGE_PROVIDER` in `Exlide/.env`: `wikimedia` (default), `openverse` or `none`. Only the 2-4 search words leave the laptop, never the lesson text.

| Service | Cost / key | Limits | Notes |
|---|---|---|---|
| **Wikimedia Commons** (default) | free, no key | none published for reads; one search (sometimes two) per slide | Freely licensed files, answered in 0.4-1.2 s in tests. CORS allows browser calls (`origin=*`). No safe-search switch, so Exlide filters titles and categories itself. 960 px thumbnails. The credit (author, licence) is shown under each picture. |
| **Openverse** | free, no key | anonymous: 100 searches/min, 1000/day, 20000 thumbnails/day (from its response headers) | Searches Flickr, Commons and museums, has a `mature=false` filter. It was the first choice, but on 2026-12-10 it answered 504 after 8-19 s for most searches, so it's no longer the default. |

### Speech-to-text (researched 2026-10-14)

**Web Speech API** (`STT_PROVIDER=webspeech`, language `STT_LANG`, default `en-US`; `ro-RO`, `en-GB` etc. work). Free, no key, streaming with interim results, Chrome and Edge only. **Privacy:** Chrome sends the audio to Google's servers and Edge to Microsoft's, so it needs internet. I could not confirm whether either uses that audio for training. An on-device mode (`processLocally`) exists but is still experimental (Edge Canary/Dev). Local Whisper and Deepgram stay as later options.

**Microphones:** the Web Speech API always uses the **OS default input** and cannot pick a device. To use a headset, set it as the default recording device in Windows (Settings → System → Sound → Input) before pressing Start. Bluetooth headsets (e.g. Sennheiser Momentum/HD 450BT) switch to hands-free mode while the mic is in use: audio gets mono and lower quality, and recognition is usually a bit worse than with a wired or laptop mic.
