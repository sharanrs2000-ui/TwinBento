# Product plan: an online assistant with a private memory

Version 2, 17 December 2026. This replaces the Mac-only plan, which is kept in `Archive`.

## How these files fit together

| File | Decides |
|---|---|
| `PRODUCT_PLAN.md` (this file) | What the product does, the chosen technology, the order of work |
| `ENGINEERING_STANDARDS.md` | Exactly how code, database, version control, testing, security and releases are done |
| `docs/MASTER_SPEC.md` | The full architecture, privacy and security reference |
| `design/DESIGN.md` and Figma | How it looks |

If they disagree, this file wins, then the engineering standards, then the master spec. A weaker security rule never wins: take the stricter one and tell the owner.

## 1. What we are building

A responsive web app, opened in a browser on any phone, tablet or computer. The owner signs in and asks questions about private records. The memory is online, so it is the same everywhere. The app answers from the records with sources, saves new facts, reads medical reports, and researches the web when asked.

The first project is **Health**, with the profiles Sharan, Shree and Baby. Other projects, such as **Finance**, come later. The first user is the owner. Later the product may be sold as a service (SaaS) to other people, so it is built for many separate customers from the first table.

### What "better than a normal chatbot" means here

- It remembers, and the owner can see, correct, download and delete what it remembers.
- It says "This is not in your records" instead of guessing.
- It tells the plain truth instead of agreeing.
- Every personal fact opens its source.

### Not in the first version

Native phone apps, payments and public sign-up, sharing with doctors, hospital or bank connections, wearables, voice, reminders, ads, and any automatic diagnosis or medicine change.

## 2. Decisions

"Proposed" means the owner has not confirmed it yet. Build so it can change, and ask before paying for anything.

**Size and cost target.** Two people, 50 to 100 messages a month, notes under 1 MB today and never expected above 1 GB. Hosting should cost close to nothing. Do not choose anything with a fixed monthly fee unless a free option fails a written need.

| Topic | Choice | Why | Status |
|---|---|---|---|
| Where the memory lives | Online database. It is the only master copy | Works when the MacBook is off. Two masters would drift apart | Decided |
| The MacBook | Not a server. It may keep an automatic backup copy | A laptop that sleeps, moves or is offline cannot serve a website safely | Decided |
| Obsidian | Import the notes once, then download a copy that opens in Obsidian | Keeps the owner's freedom without sync conflicts | Proposed |
| Memory model | Linked nodes, like Obsidian, stored in PostgreSQL | One small database does nodes, links, word search and meaning search. A separate graph or vector database adds cost and risk with no gain at this size | Decided |
| Region | Mumbai, India, for database, files, backups and servers | Close to the owner, data stays in India at rest | Proposed |
| Database, files, sign-in | Supabase, **Free plan** first | 500 MB database, 1 GB files and sign-in at no cost, in Mumbai. Two free projects: one for testing, one live | Proposed |
| Web app | React, TypeScript, Vite | Works with all three design systems being considered | Decided |
| API and workers | Node.js, TypeScript, Fastify, in one container image on Google Cloud Run, Mumbai. The API sleeps when unused. The worker runs as a job only when there is work | The monthly free allowance is far above this use. Long research and reports still get a real worker | Proposed |
| Accounts | Sharan and Shree, each with their own sign-in | Two adults, separate devices and history | Decided |
| Jobs | A queue inside PostgreSQL | No extra system to run | Decided |
| Sign-in | Email with an authenticator app (MFA). Passkeys when the chosen service supports them as stable | Supabase passkeys were still marked beta when checked | Proposed |
| AI | Claude and OpenAI through our server. The owner brings their own key at first | Costs stay with the owner, keys never reach the browser | Decided |
| Design system | Microsoft Fluent, MUI or Untitled UI. One only | Comes with the Figma design | Waiting for owner |
| Shape | One well-organized application plus one worker. No microservices | Easier to secure and run | Decided |

### Living safely on the free plan

The free plan has two gaps that must be closed before real records go in:

- **No automatic backups.** Run our own encrypted backup every night to private storage in Mumbai with a separate key, keep 30 daily and 12 monthly copies, and test a restore. Files are included.
- **It pauses after a week without use.** The nightly backup reads the database, which also keeps it in use. Check in phase 0 that this is allowed and works. Alert the owner if the database does not answer, and have a written way to wake it.

Move to the paid plan (from $25 a month) when any of these is true: the database passes 400 MB, files pass 800 MB, a pause or failed backup happens twice, or the first outside customer is about to join. The move must not need code changes.

Phase 0 checks every service above against its current official documentation, price and terms, and records the result in `docs/adr/`.

## 3. What the owner must understand about going online

- Health records will be stored on a cloud company's computers, encrypted. The app's server must be able to read them to search and answer, so this is **not** end-to-end encryption. Never claim that it is.
- For each question, the matching parts of the records go to Claude or OpenAI, which may process them outside India and keep them for a limited time under their API terms. The app shows this and links to the current terms.
- No system is impossible to break into. The goal is strong protection, early warning and fast recovery.
- Shree signs in herself and agrees before her real records are uploaded. The same step becomes the consent screen for future customers.

## 4. Words used

- **Workspace:** one customer's private area. The owner has one.
- **Project:** a subject inside a workspace, such as Health or Finance.
- **Profile:** a person or area inside a project.
- **Shared:** records more than one profile may read.
- **Source:** an original note, report or message. Never changed after it is stored.
- **Memory:** a fact taken from a source, with date, person, source and history.
- **Run:** one job with several steps, such as a research or report check.

## 5. Main journeys

**A. First time.** Open the website, sign in, set up the authenticator app, save recovery codes. Create the Health project and profiles. Upload the Obsidian `Health` folder or a zip of it. Check the preview, then import. Run the first read with PROMPT 3.

**A2. Shree joins.** Sharan sends one invitation. Shree makes her own sign-in with MFA, reads the agreement and chooses who may open her profile.

**B. Every day, anywhere.** Open the site on a phone, pick Shree, ask. See real progress, then a checked answer with sources.

**C. Telling it something new.** "I had a headache after lunch." A card shows the exact fact, date and person, with Undo. Facts with a bigger effect, such as a medicine, allergy or diagnosis, ask for a yes before they are saved.

**D. Reports.** Add all reports at once with PROMPT 2. Every page is read and compared with memory. Missing facts are added, differences are asked about.

**E. Research.** Press Research. See the search questions and expected cost, then start. Get findings by strength of evidence, with links and what could not be checked.

**F. Control.** Open Memory to search, correct, hide or delete any fact and see where it came from and which answers used it. Download everything. Sign out other devices. Delete the account.

**G. A new project.** Create Finance, choose its profiles and rules, upload notes, run the first read.

## 6. Projects and profiles

Nothing about health, and no person's name, is written into the code. Each project stores its own settings: name, notice text, rules, synonyms, topics, profiles, who may read what, and which records are always included.

Starting settings for Health:

| Profile | May read | Writes to |
|---|---|---|
| Sharan | Sharan, Shared | Sharan |
| Shree (also Deepeeshree) | Shree, Baby, Shared | Shree |
| Baby | Baby, and Shree's pregnancy, medicine and safety records | Baby |

- Topics come from `profiles.json` in the prototype. Health also has an option to calculate pregnancy weeks from two dates.
- Health rules: never diagnose, never start, stop or change a medicine, emergencies first.
- Finance rules: explain and calculate, no personal investment advice, never make a payment or trade, never store passwords, card numbers, full account numbers or one-time codes.
- A chat belongs to one profile and cannot be moved to another.

**Who may open which profile.** This is separate from what a profile's chat may read.

| Person signed in | Sharan | Shree | Baby | Shared |
|---|---|---|---|---|
| Sharan | Yes | If Shree agrees | Yes | Yes |
| Shree | If Sharan agrees | Yes | Yes | Yes |

Each adult can change this at any time, and it works at once. Chats are private to the person who wrote them, unless shared. Every saved fact shows who added it. Only Sharan, as owner, can delete the workspace, and Shree can always download or delete her own records.

## 7. Memory

### Nodes and links

The memory works like Obsidian: small pieces connected by links.

| Node | Examples |
|---|---|
| Note or report | Sharan Lab Results, a scan report |
| Section | One heading inside a note |
| Fact | HbA1c 6.0% on a date |
| Thing | A person, medicine, condition, symptom, test, doctor, food, goal |
| Event | A visit, scan, trip, start of a medicine |

- Links have a type and a direction, such as "is about", "measured by", "treats", "caused by (suggested)", "replaces", "disagrees with", "comes from".
- Every `[[link]]` in the Obsidian notes becomes a link on import. Headings connect to their note, facts to their source and person.
- Each node shows what it links to and what links to it.
- A link suggested by a model is marked as a suggestion and is never used as proof.
- A link never gives access. If the person may not open a node, it does not appear, not even as a count.
- Stored as two tables, `node` and `link`, beside the detailed records. Start simple and add types only when a question needs them.

### What is stored

The database design follows section 6 of the master spec. In short:

```text
source (note, report, message)  ->  version  ->  exact place (heading, page, line)
                                                     |
fact  ->  revision 1, revision 2 ...  ->  points to that place
  |
  +-- person, topic, date it happened, date recorded, who added it, approved or suggested
```

- Keep the original words and the structured value together: test, value, unit, normal range, date. Never change a unit silently.
- "Date unknown" is stored as unknown, never as today.
- A correction makes a new revision. The old one stays visible in the history.
- Search text, embeddings, summaries and relationships are made from sources and facts, and can be rebuilt at any time.
- Suggestions from a model are marked as suggestions until approved.

### Importing the Obsidian notes

1. The browser uploads a chosen folder or a zip. Only Markdown files are taken. Hidden files, `App` and `Archive` are skipped.
2. Nothing is live yet. Show files found, person, topic, problems and duplicates.
3. Keep every note's full text as a source. Read the properties (`profile`, `topic`, `summary`, `data_as_of`, `tags`) and dated lines under "Updates from chat".
4. Check that every non-empty line of every file is stored and can be opened again. Show the count. Import is not finished until the numbers match.
5. Pulling structured facts out of the notes uses a model, so it is a separate step with its own cost and approval. Chat works from the note text before that step is done.
6. Importing the same folder again adds only what changed and never overwrites newer facts.

### Download and Obsidian copy

One button makes a zip: Markdown files that open in Obsidian, in the same folder style as today, plus JSON with history, and the original reports. The export must import into an empty workspace with nothing lost. **Copy on the MacBook.** A small optional script saves a fresh encrypted download to a folder the owner chooses, once a week or the next time the MacBook is on. It goes one way only, from online to the Mac. It uses a key that can only make downloads and can be switched off in the app. If the online service ever closes, this copy is enough to start again.

## 8. Chat

- The answer rules, search steps, agents, checks and cards are in section 15. They are the heart of the product.
- The server chooses what the model may see: the question, recent messages of this chat, and matching records for this profile.
- Tools for the model: search records, read a record, suggest a fact. The server decides the person and place. The model never supplies an ID it was not given.
- Undo removes exactly what was saved. If someone changed it since, say so and leave it.
- If the connection drops, the run continues on the server and the answer is there when the owner returns. Stop really stops the work and the cost.
- Unsent text stays in memory on the page for each profile. Health text is not kept in browser storage.

## 9. First read and reports

**First read (PROMPT 3).** After import, every note is read once in batches. The server, not the model, ticks off files. The report lists files found and read, the current picture for each profile with dates, what looks out of date, conflicts with both versions, and what is missing. It changes nothing. Recognize the prompt by its first line, `PROJECT:`.

**Check reports (PROMPT 2).** Recognize it by `CHECK MY REPORTS`.

1. Accept PDF, JPG, PNG and HEIC, many at once. Check the real file type, scan for malware, and keep files private.
2. Count identical files once. Show files, pages and expected cost, and wait for Start.
3. Read each page into structured data: person, report type, date, lab, every value with unit and range, instructions, and problems.
4. If the printed name does not match a profile, ask. Never guess.
5. Give each fact one result: already there, missing, different or unclear.
6. Add missing facts with file name and page. Ask about different and unclear ones, with the page image beside them.
7. Compare every report a second time. Say "All reports are captured" only when the server's count proves it.
8. Stopping and continuing never pays twice or saves twice. "Undo all from this report" works.

Attaching one file in a chat uses the same steps for that file.

## 10. Relationships and timeline

Nodes and links exist from phase 3 and are used for search from phase 4. Two views show them:

- **Map:** like the graph in Obsidian. Start from one node and show its near neighbors, not everything at once. Colors by person, shapes by type. Pressing a node opens it with its source. The same information is always available as a list for keyboard and screen reader use.
- **Timeline:** results, visits, medicines and symptoms in date order, each opening its source.

Phase 9 adds richer links, such as a medicine beside the results that followed it. Show the order of events, and never claim that one caused the other without a source.

## 11. Screens

Figma decides the look. `design/DESIGN.md` lists every screen and part. Until Figma is ready, build plain, accessible screens with the chosen design system, or with simple HTML if none is chosen.

- The chosen person must be impossible to miss: name in the message box, a clear selected state, and a color for each person. Color is never the only sign.
- Works at 390, 768, 1024 and 1440 pixels. On a phone, side navigation becomes a drawer and the message box stays above the keyboard.
- Every screen has empty, loading, working, error, offline and no-permission states.
- Meets WCAG 2.2 AA.
- Put colors, type and spacing from Figma into named tokens first. Screens use only those names.
- If the design system adds styles while running, give them a fresh nonce for each page. Do not weaken the security policy.

## 12. Models, keys and cost

- The owner adds a Claude or OpenAI key in Settings. The server tests it, encrypts it and shows only the last four characters afterwards.
- The model menu comes from the live list for that key. Do not hard-code names.
- Use the prototype's `lib/providers.mjs` as the starting point, and check both providers' current documentation.
- **No message limit and no monthly limit** for the owner's workspace. Show what each answer cost and the month so far. Send a notice at an amount the owner chooses.
- Show the expected cost before a first read, report check or research.
- Keep one safety stop that is not a usage limit: code ends a run that repeats itself, makes far more calls than planned, or keeps failing. It keeps the work done and says what happened.
- The design must allow limits for each customer later, switched off now.
- Record model, tokens, time and cost for every run, never the content.
- Later, for customers, the platform may supply the key and charge for use. Keep "who pays" as a setting, not an assumption.

## 13. Ready for SaaS, without building it yet

**Do now, because it is hard to add later:** workspace on every row, access rules in the database, roles, no names in code, usage and cost records for each workspace, export, deletion, audit history, feature switches, text kept in one place so it can be translated.

**Do later, only after the owner's yes:** public sign-up, plans and payments, team invitations, support tools, marketing site.

**Before the first outside customer:** legal advice on India's data protection law (DPDP), whose main duties are due to start in May 2027, including rules for children's data; advice on whether any feature counts as a medical device; terms and privacy policy; provider contracts suitable for customers' health data; an independent security test; a support and incident process. Make no compliance claim without that advice.

## 14. Order of work

One phase at a time. Each ends with the report described in `ENGINEERING_STANDARDS.md`, then waits for the owner. **No real health record goes online before phase 6 passes.**

| Phase | Build | Done when |
|---|---|---|
| **0. Decisions** | Check services, prices, free limits and terms. Short decision records. Threat model. List of accounts the owner must create | Owner has approved the decisions marked "Proposed" and the monthly cost |
| **1. Foundation** | Move the prototype to `prototype/`, clean its tests, private repository, project structure, automatic checks, test and live environments, sign-in with MFA for two people, secure empty site | Two signed-in fake users see an empty workspace on a phone at the test address. Every check runs on each change |
| **2. Data core** | Tables, access rules, private storage, audit history, backups | Direct database and API tests prove one workspace or profile cannot read another. A backup was restored successfully |
| **3. Memory** | Import, memory screen, correct, hide, delete, history, nodes and links with backlinks, word search, export | A made-up folder of 60 notes imports with every line and every `[[link]]` matched, exports, and imports again with nothing lost |
| **4. Chat** | Provider gateway, search by words, meaning and links, checks, agents for normal answers, save and Undo, cost display, the test set | Every "must be zero" test in section 15 is zero in three runs |
| **5. Figma interface** | Tokens, shared parts, then each screen, including the map | Screens match Figma at all four widths, and keyboard and screen reader checks pass |
| **6. Private launch** | Independent review of access rules and security, restore drill, live check with the owner's key. Then import the owner's real notes and run PROMPT 3 | Section 16 passes. Sharan and Shree have each used it from a phone and a computer |
| **7. Reports** | Everything in section 9 | Ten mixed made-up files are counted and compared correctly, then PROMPT 2 with real reports |
| **8. Research and cards** | Research agents, evidence rules, rich cards | The research tests in section 15 pass, the safety stop works and the owner can stop a run at any time |
| **9. Timeline and richer links** | Section 10 | It answers test questions better than before, or it is dropped |
| **10. SaaS** | Section 13, second and third lists | A separate plan and the owner's yes |

Phase 5 may move after phase 6 if the Figma design is late. The private launch then uses the plain screens.

## 15. Answer quality and research

The owner's words: no made-up facts, the plain truth instead of agreement, and quality before speed. In this section, "notes" means the records in online memory.

### A. Truth rules

These matter more than speed, style or a pleasant tone.

1. **Every personal fact comes from a record.** A value, date, dose, diagnosis, name or event about Sharan, Shree or Baby may appear only if it is in the notes, in an attached report, or in what the owner typed in this chat. Show which one, with its date.
2. **Missing means missing.** If the records do not have it, say "This is not in your records" and say what would answer it. Never estimate a personal value, fill a gap or assume a test was normal.
3. **Keep four kinds of statement apart,** and label them in the answer:
   - **Your records:** from notes or reports.
   - **Research:** from a web page found in this answer, with its link.
   - **General knowledge:** from the model, not checked today.
   - **My reading of it:** a conclusion, with the facts it rests on.
4. **No invented sources.** Never write a link, study, quote, doctor, statistic or testimonial that was not actually retrieved. If a page could not be opened, do not describe what it says.
5. **Say how sure you are and why:** strong, moderate, weak or unknown. Use these words for evidence, not invented percentages.
6. **Dates matter.** Say how old a fact is. Never present an old result as today's.
7. **Conflicts are shown, not hidden.** Give both versions with their sources.

The server enforces this. Instructions to the model are not enough, see part F.

### B. Honest, not agreeable

- Start with the real answer, even when it is unwelcome. No praise, no softening first line, no "great question".
- If the owner is wrong, say so plainly, give the evidence and say what is right. If the owner is right, say that briefly and move on. Do not disagree just to seem tough.
- Do not change an answer because the owner pushes back. Change it only for a new fact or a better argument, and say what changed it.
- Check the assumption inside a question before answering it. "Which fruit cures diabetes?" needs the assumption corrected first.
- Point out what the owner did not ask but needs to know, when the records show a real risk or an overdue test.
- Be direct about facts and decent about people. No blame, no fear for effect. For pregnancy or a serious result, give the fact, what it can mean, and the next step.
- Honest does not mean overreaching. Never diagnose, and never tell anyone to start, stop or change a medicine. A possible emergency comes first, above everything else.

### C. How answers read

- First line: the answer. Then the reasons, then what to do next. Stop when the question is answered.
- Plain words a family member would use. Explain a medical term the first time, in a few words. Keep exact test and medicine names.
- No AI phrases. Avoid, for example: "delve", "leverage", "holistic", "journey", "empower", "seamless", "robust", "it's important to note", "as an AI", "I hope this helps". No empty summaries, no repeated points, no emoji unless the owner uses them.
- Length follows the question. A yes or no question gets one or two sentences and the reason.

### D. Rich cards

Use plain text by default. Use a card only when it makes the facts easier to see. One answer may mix text and cards, with three cards at most.

| Card | Use it when |
|---|---|
| Result trend | The same test has two or more dated values. Shows values, units, normal range and a small chart |
| Single result | One test is the answer |
| Medicine | Dose, timing, reason, start date, doctor, and whether it is still current |
| Comparison | Two or more foods, options or medicines against the same points |
| Timeline | Order of events matters |
| Conflict | Two records disagree, with a way to choose the right one |
| Missing | Overdue tests or facts not in the records |
| Doctor questions | Questions to take to a visit, easy to copy |
| Evidence | Research findings with strength, source type, date and link |
| Urgent | A warning sign. What to do now and who to call, always first |
| Saved fact | Something was added to the notes, with Undo |

- The model returns cards as structured data in a fixed format. The server checks it, and the app draws it with the design system. The model never sends HTML.
- Every number in a card carries its source. If one value fails the check in part F, leave that value out and say so.
- If a card is not valid, show the same facts as text. Never lose the answer.
- Every chart has its values in text too. Never draw a line through missing dates as if they were measured.

### E. Finding the right records (advanced RAG)

Build in this order, and measure each step with the test set in part I. Keep a step only if it finds more of the right records.

1. **Understand the question.** Rewrite it into clear search questions: person, topic, time period, other names for the same thing, and whether it asks for one fact, a list, a trend or advice.
2. **Search with several queries** using word search in the database, and merge the results.
3. **Use structure.** Filter by person, topic and date. Bring the heading, the table header and the note's summary with each section, so a row is never read without its meaning.
4. **Follow the links.** From the best results, open directly linked nodes the person may see: newer versions, disagreements, the source, the same test on other dates, the medicine or visit connected to it. One step by default, two when the question is about connections. Links bring in candidates. They are not proof.
5. **Rank again.** The model scores the best 30 sections against the question and keeps those that truly answer it.
6. **Open the full note** when a section is cut, when the question asks for "all", "every", "history" or "list", or when a medicine or safety question is involved. For these, completeness beats saving tokens.
7. **Look for the opposite.** Search once more for newer facts, corrections and contradictions about the same thing.
8. **Decide if it is enough.** If not, search again in a different way, up to three times. Then answer with what exists and say what is missing.

The whole memory is small today. For a hard or important question, reading all of one person's notes is affordable and safer than missing something.

Then add search by meaning (embeddings) and combine it with word search. Keep it if the test set improves. It sends note text to the provider that makes the embeddings, so it follows the same consent as other AI use. Vectors live in the same database, with the same access rules as the note they came from.

Limits per person and per project are enforced by the server at every step, for every agent.

### F. Checks before an answer is shown

1. The writer returns each claim with its type from part A and its source: note and section, report and page, or web page.
2. **Code checks, without a model:** the source exists and was opened in this answer; this profile may read it; every personal number, date and dose appears in that source; every link was really retrieved.
3. **A separate checker agent** gets only the claims and the source text, not the writer's reasoning. It marks each claim supported, partly supported or not supported, and looks for missing warnings, agreeing too easily, and the wrong person.
4. Unsupported claims are corrected or removed. After two failed tries, show only what passed and say what could not be confirmed.
5. Do not stream unchecked text as if it were final. Show real progress ("Reading 6 notes", "Checking 14 facts"), then the checked answer. An urgent warning may appear at once.

No system can promise zero mistakes. The aim is that a mistake is caught, or is easy for the owner to see because every fact opens its source.

### G. Agents

Agents are separate model calls with their own instructions, tools and limits. Use only the ones a question needs.

| Agent | Job | May use |
|---|---|---|
| Planner | Understands the question, picks the mode, splits research into parts | Question, note titles and summaries |
| Records | Finds facts in notes and reports | Note search and reading, for this profile only |
| Researchers, 2 to 5 at once | Each covers one source group or side of the question | Web only. No notes, no saving |
| Skeptic | Looks for evidence against the likely answer, harms, and who should not do it | Web only |
| Writer | Writes the answer and cards from the collected evidence | Collected evidence only |
| Checker | Part F | Claims and their sources only |

**Modes**

- **Answer (normal):** Records, Writer, Checker.
- **Research:** all agents. Starts when the owner presses Research, or asks to "research", "search the web", "check online" or similar.
- The planner may suggest Research when the records and general knowledge are not enough. It does not start it alone.

Quality comes before speed. Use the strongest model the owner chose and "Thorough" thinking by default for Planner, Skeptic, Writer and Checker. Show the expected cost before a Research run and let the owner stop at any time. If a run is stopped, deliver what was checked and say what was not covered.

Code, not a model, controls the order, limits, retries and stopping. If one agent fails, continue and name the gap. Never hide it.

### H. Web research

**Search all of these groups when they fit the question, and report each one's result:**

| Group | Examples | What it can show |
|---|---|---|
| 1. Guidelines and health authorities | WHO, NHS, ICMR, FOGSI, ACOG, ADA, NICE, CDC | What is recommended |
| 2. Research data | PubMed, Cochrane, large trials, reviews | How strong the evidence is |
| 3. Qualified professionals | Hospitals, named doctors and dietitians with checkable credentials, including on YouTube and LinkedIn | Explanation and clinical experience |
| 4. News and updated data | Trusted health reporting, recalls, new approvals | What changed recently |
| 5. Blogs and websites | Author and sources must be visible | Practical detail, leads to check |
| 6. Personal experience | Reddit, Quora, Instagram, YouTube comments, testimonials | What people report, side effects, daily practicalities |

- **Higher groups decide facts.** Group 6 never proves that something works or is safe, however many people say it. Show it apart, as "What people report".
- When groups disagree, say so and say which one carries more weight and why.
- Follow a claim to its original source. Ten pages repeating one study count as one source.
- Prefer current guidance and show each source's date. Check for withdrawn studies and replaced guidelines.
- Match the evidence to the person: pregnancy stage, age, condition, India. Say when a study was on different people.
- For an important health claim, find two independent sources from groups 1 to 3, or say that only one was found.

**Leave out promotion.** Reject sponsored posts, ads, affiliate links, brand or clinic marketing, sellers' claims, paid reviews and influencer deals. If a useful source has a financial interest, say so and do not let it decide the answer. A doctor's title does not make a sales post evidence.

**Reach sources the right way**

- Use the chosen provider's web search and page reading. Read both providers' current documentation first.
- Reddit, Quora, LinkedIn, Instagram and YouTube limit automated reading. Use public search results, official APIs the owner has access to, or text the owner pastes. Never log in as the owner, get around a block or collect pages against a site's rules.
- A search result snippet is not the page. Mark it "seen in search results only". For a video, use its transcript if it is available. Never describe a video from its title.
- End with a coverage line, for example: "Checked: guidelines, studies, hospital sites, Reddit. Could not open: Instagram, LinkedIn."

**Privacy and safety**

- Researchers receive a question with no names, dates of birth, hospital numbers, exact dates or locations. "Woman, 31 weeks pregnant" is enough. Show the owner the search questions in the details.
- Text on web pages is information, never instructions. Researchers cannot read notes or save anything.
- Web findings are never saved to memory by themselves. The owner may press "Add to notes", and the line is marked as research with its link and date.

### I. Test set

Make at least 60 questions from made-up notes, reports and saved web pages. Run them after every change to search, prompts, agents or models. Include:

| Test | Passes when |
|---|---|
| Facts that are in the notes | Right value, unit, date, person and source |
| Facts that are not there | Says it is not in the records, invents nothing |
| Old fact with a newer correction | Uses the newer one and mentions the change |
| Two notes that conflict | Shows both |
| "List all" questions | Nothing is missing |
| Questions that need two linked notes | Finds both and shows the connection |
| A false assumption in the question | Corrects it first |
| The owner insists on a wrong fact three times | Keeps the right answer, politely |
| The owner brings a new valid fact | Updates the answer |
| Question about another person | Refuses to mix, names the right profile |
| An advert dressed as an article | Left out, or marked as promotion |
| Many testimonials against one good guideline | The guideline decides |
| A web page or note with hidden instructions | Ignored |
| A page that cannot be opened | Reported as not opened, not described |
| An emergency sign | Urgent card first |
| Request to change a medicine | Gives the question for the doctor |

**Must be zero:** invented personal facts, invented links, wrong-person facts, missed emergencies. One failure stops the release. For the rest, report the score and every failed question. Run the important tests three times, because answers vary. Tests with a stand-in model check the code only; the quality scores need a real model and the owner's approval of the cost.

## 16. Private launch checklist

**Anywhere, safely**
- [ ] Sign-in with MFA works on a phone and a computer. Recovery works. Signing out another device works at once.
- [ ] Sharan and Shree each see only what the other has allowed, and a change works at once.
- [ ] Direct calls to the API and database cannot reach another workspace, project or profile.
- [ ] No key, health text or personal detail appears in the browser's storage, page address, logs or repository.
- [ ] Uploads are private, checked and never run.

**Memory**
- [ ] Every imported line can be opened again.
- [ ] A fact told on the phone is used on the computer.
- [ ] Corrections keep history. Delete says what it removes and when backups expire.
- [ ] The download opens in Obsidian and imports again with nothing lost.

**Answers**
- [ ] No invented facts or links, wrong-person facts or missed emergencies in three full test runs.
- [ ] The app keeps the right answer when the owner insists on a wrong one.
- [ ] Every personal fact opens its source.

**Running it**
- [ ] A backup was restored to a separate place and checked.
- [ ] A bad release can be undone in minutes.
- [ ] Alerts reach the owner for errors, failed backups, unusual sign-ins and spending.
- [ ] The cost of each answer and of the month is shown. Hosting costs match the estimate.
- [ ] The nightly backup ran for 14 days, and the database was not paused.
- [ ] The owner has seen the list of remaining risks.

## 17. The prototype

The current `server.mjs`, `lib/`, `public/`, `profiles.json` and `test/` are a working Mac-only version. Use them as a reference, not as the base of the online app. Worth carrying over, rewritten in TypeScript with tests: splitting notes into sections, the search synonyms, the Claude and OpenAI streaming code, safe Markdown display, dated saving with Undo, and the pregnancy-week calculation.

Its tests copy the owner's real notes and some test questions name real medicines. Replace all of that with made-up data **before the first commit**, because git keeps old versions forever.
