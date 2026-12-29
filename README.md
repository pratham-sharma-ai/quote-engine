# Quote engine

A buyer adds an RFx and the vendors' replies in any format. The app reads them, checks them, asks the buyer about anything doubtful, and finds the lowest-cost award that follows the buyer's rules.

**AI reads and explains. Code checks and decides.** The same data and the same answers always give the same award.

| | |
| --- | --- |
| **Try it** | https://quote-engine-demo-phi.vercel.app (a finished run; you can change answers and limits and calculate again) |
| **Watch it** | [5-minute Loom walkthrough](https://www.loom.com/share/5b94cd0dcbe2496f83a7ca77dd0a2265) |
| **Read it** | [What I built](documents/what-i-built.pdf) (7 pages) and [what I decided and left out](documents/one-page-note.pdf) (1 page) |

[![The award screen: lowest total cost, split across three vendors](documents/images/award.jpg)](https://www.loom.com/share/5b94cd0dcbe2496f83a7ca77dd0a2265)

I built this in 48 hours as a product take-home exercise on procurement. All companies, files and prices are made up.

## The problem

Vendors reply on WhatsApp, in Excel, in a PDF or with a photo of a rate card, and the buyer retypes everything into one spreadsheet. One wrong cell can change who wins. Every extra vendor means more retyping, so buyers ask fewer vendors than they could.

Reading the files is the easier half. The harder half is a buyer trusting the numbers enough to sign, so I built for that.

| A reply as it arrives | What the buyer is asked |
| --- | --- |
| ![A photo of a rate list with smudged prices](documents/images/messy-quote.jpg) | ![One question at a time, with the vendor's own words](documents/images/question.jpg) |

## Test results

| Test | Result |
| --- | --- |
| Blind test, single-item prices | 51 of 51 right |
| Blind test, rule results | 80 of 89 matched the answer key |
| My own 30-item set, prices | 148 of 150 right; the other two were flagged, not hidden |
| Award optimiser against trying every split | Same answer in 150 of 150 small cases |

Another AI wrote the blind test and its answer key. These are first-run scores. The run showed two real faults, both since fixed, and I have not repeated it on new files.

## How it works

1. **RFx.** Two AIs read the file separately. Code compares them. Three AIs each write an SQL check for every rule, and code tests the checks against each other.
2. **Quotes.** Two AIs read each reply (PDF, Excel, Word, photo or text). Two other AIs judge only the disputed lines. What is still unclear becomes a question for the buyer.
3. **Award.** An exact optimiser finds the lowest total cost, counting charges, discounts, package prices, stock limits and payment days. No AI is involved.
4. **Questions.** AI turns a question into a read-only query. Code checks the numbers in the answer against the rows.

## Run it

Needs Node 20 or newer and Claude Code, signed in (`claude` must work in a terminal). No API key is used.

```
npm install
npm run dev
```

Open http://localhost:3000 and add an RFx, then the quotes.

The outside judges run through the Gemini and ChatGPT command-line programs with your own sign-in. The default paths are for Windows; set `AGY_BIN` and `CODEX_BIN` to use others. Without them, disputed lines go to the buyer. Rule checks need at least two of the three AIs to agree, so with only one, those rules are shown as not settled.

Runs are saved in `.data/`, which is not in this repository.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/flow` | The engine: `read.ts` (files to rows), `rules.ts` (rule checks), `award.ts` (questions and optimiser), `advise.ts` (suggestions and answers) |
| `src/app/page.tsx`, `src/app/flow` | The three screens |
| `src/checks/llm.ts`, `src/lib/claude-cli.ts` | How the AI programs are called |
| `scripts/online.mjs` | Builds the online copy, without any AI code, from a finished run in `.data/recording` |
| `scripts/video.mjs` | Clicks through the app for the video |

Other pages (`/v1`, `/table`, `/rules`, `/photo`, `/buy`, `/data`) and `mcp/` are earlier versions, kept for reference. They use older sample data.

## Known limits

- If both readers make the same mistake and the price looks normal, only the buyer can catch it.
- An expired quote is noted but not stopped.
- Drafting the RFx in chat, sending it, logins and approvals are not built.
