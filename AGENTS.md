# Studying with the book notebooks

When the reader refers to their Desk notes, use `node desk-notes.cjs books` from this project to identify the textbook. Use `find BOOK_DIGEST QUERY` to locate a concept and `read BOOK_DIGEST CONCEPT_ID` to retrieve its current explanation, ideas, learning goal and PDF excerpts. For English textbooks, search using the English concept name even if the conversation is in Chinese. If several passages match, use the reading, topic and page in the conversation to identify the intended one.

Discuss questions in the chat. Cite the PDF pages that support the answer and distinguish your own examples from the textbook's examples. Write a change when the reader asks to keep it. Take the returned `editTemplate`, set `type` to `explanation` for a replacement or `idea` for an addition, and set `text` to the wording the reader chose. Save the object as UTF-8 JSON in a temporary file and run `node desk-notes.cjs apply PATH`. Read the concept again to verify the result.

The book digest, concept ID and revision identify the version discussed. If the revision has changed, read the current entry and reconcile any overlapping edit before saving. The command uses the local Desk save path even when the browser is closed. `DESK_PORT` and `DESK_NOTEBOOK_DIR` follow the server settings.

## Maintaining the project glossary

When a discussion or code change establishes, renames, or changes the meaning of a study-assistant term, update [GLOSSARY.md](GLOSSARY.md) in the same task. Check the existing vocabulary first and revise the matching entry when possible. Use agreed meanings and keep definitions about the learner and the textbook.
