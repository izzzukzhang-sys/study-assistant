---
status: accepted
---

# Open a study package with its matching source

Desk will open a study package against the original source without requiring a whole-book index. The existing PDF, Markdown reading plan and notebook imports remain available.

During preparation, the learner’s AI checks the whole package structure and compares the extracted material with an independent review of the requested source. It reports one extraction score for the request. A structurally valid package can still misrepresent the source.

On opening a package, Desk checks the source fingerprint and outline. It loads and checks each reading and its source locators only when the learner selects it. This keeps unrelated readings unloaded. A damaged reading may go undetected until then, so Desk isolates that failure and preserves the working material, notes and progress.

The AI and the learner use the same outline. The book lists chapters, each chapter lists its readings, and each reading has its own content. A short overview guides the next extraction step and appears in Desk, marked provisional when it rests on headings alone. A single slide can lead straight to one reading.

Requiring an indexed book first would reuse the current Reading Route importer, but every new source would have to go through full PDF extraction. With direct opening, Desk needs to check cited locations independently and keep the learner’s notes and progress separate from replaceable package content.

The learner reopens a revised package explicitly. Desk carries a note or progress record forward only when the source, stable reading or item identity and original evidence agree. An uncertain match leaves the old record with its original citation for review. Titles and position alone cannot establish identity.
