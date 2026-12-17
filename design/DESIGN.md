# Design source

The owner fills in the first part. The coding agent reads this before building any screen.

- **Figma file link:** (paste here)
- **Design system:** (Microsoft Fluent, MUI or Untitled UI)
- **Link to the design system's Figma kit:** (paste here, if used)
- **Light mode, dark mode or both:** (write here)

If the coding agent cannot open Figma, export the screens as PNG into `screens` and the icons as SVG into `icons`. Name them like the list below, for example `03 Empty chat - desktop.png`.

## Screens to draw

The app is online and opens in a browser. Draw the main screens at desktop (1440) and phone (390). The builder fits 768 and 1024 from these.

**Getting in**
1. Sign in, authenticator code, recovery codes, recovery, accepting an invitation
2. Agreement: where data is stored and what goes to Claude or OpenAI

**Setting up**
3. Create a project and profiles
4. Import notes: upload, preview with problems and duplicates, result
5. First read: cost before starting, progress, report

**Chat**
6. Empty chat: profile name, date of the newest fact, three suggested questions
7. Chat: question, long answer with a table, sources opened at the side
8. Working: real progress steps and Stop
9. Saved fact with Undo, and a fact that needs a yes first
10. Attached files: uploading, checking, ready, failed
11. Research: cost before starting, progress, sources checked and not reached
12. Rich cards: result trend, single result, medicine, comparison, timeline, conflict, missing, doctor questions, evidence, urgent
13. Side navigation: project, profiles, New chat, earlier chats, Memory, Map, Timeline, Settings; open and closed

**Memory and reports**
14. Memory: list, search, one fact with source, history and linked items, correct, hide, delete
15. Check reports: one row per file, questions with the page image, final result
16. Map of linked nodes, like Obsidian, with a list view; and the timeline
17. Download everything

**Settings**
18. Provider, key and model, cost so far and notice amount, web search, projects, who can open which profile, signed-in devices, copy on the MacBook, delete account

**Problems**
19. Error with the question kept, offline, signed out, no permission, server waking up

## Parts to draw with all their states

Normal, hover, pressed, keyboard focus, disabled, and error where it applies.

- Profile switcher (Sharan, Shree, Baby) and project switcher
- Side navigation item and earlier-chat item, with delete
- Message box with attach, send and stop
- File chip: PDF, photo, uploading, failed, remove
- Saved card, source list, notice and error
- Button, text field, menu, switch, dialog, drawer

## Icons

Menu, close, new chat, search, settings, attach, send, stop, delete, undo, copy, PDF, image, note, web link, folder, check, warning, chevron. One icon family, one size and one line weight.
