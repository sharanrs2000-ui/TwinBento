# Instructions for the coding agent

Read in this order before any change: `PRODUCT_PLAN.md`, `ENGINEERING_STANDARDS.md`, `design/DESIGN.md`, `docs/MASTER_SPEC.md`.

The product is an **online, responsive web app** with its memory in a cloud database. Older Mac-only instructions no longer apply.

1. Say which phase you are on and what you will change. Build only that phase. Stop when its "Done when" is true, report, and wait for the owner.
2. If the documents disagree, the plan wins, then the standards, then the master spec. For security, take the stricter rule. Tell the owner about the conflict.
3. Ask before creating an account, paying for a service, sending anything outside, or using a real key. Never ask for a key or password in chat. Never put one in a file.
4. Work only inside this `App` folder. Never open `../Obsidian`, `../Prompt` or `../Archive`.
5. Use made-up data only. **Do not run the old tests in `test/`:** they copy the owner's real notes. Clean them in phase 1 before the first commit.
6. No real health record goes online before phase 6 passes.
7. Every customer table has a workspace and forced row-level security, with a test. Memory is linked nodes in PostgreSQL, not a separate graph database.
   Keep hosting near zero cost: free plans first, nothing running all day, and our own nightly encrypted backup.
8. Section 15 of the plan sets the rules for answers: no invented facts or links, honest over agreeable, a source for every fact. They win over speed.
9. Figma decides how it looks. The plan decides how it behaves.
10. Check current official documentation before using a service, package or model. Do not guess.
11. Report failures and untested parts as they are. Never weaken a test to make it pass.
