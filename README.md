# Documents QSE: platform foundation (v1)

Web app that recreates a client's Word/Excel management-system documents as editable
in-app documents. Scope is the v1 specification of the EBA and MTS analyses
(`/mnt/project-files/EBA-analysis/`, `/mnt/project-files/MTS-analysis/`):
choose a client → browse folders or search → open → edit → save → reopen → New / Duplicate → print.

Out of scope, on purpose: mission manager, dashboards, approval workflows, CRM,
notifications, billing, a form builder for end users.

## Stack

| Piece | Choice | Why |
|---|---|---|
| App | Next.js 16 (App Router) + React 19 + TypeScript | One mainstream codebase for UI and server; easy to host anywhere later |
| Data | SQLite through Drizzle ORM (`better-sqlite3`) | Runs locally with zero setup; Drizzle also targets Postgres, so moving to a hosted database later is a driver change, not a rewrite |
| Template schema | Zod | Template definitions are JSON, validated on load and on every new version |
| Tests | Vitest | Fast unit and data-layer tests |
| Print | Browser print / "Save as PDF" with CSS paged media | Cartouche repeated on every page, "Page X sur Y", landscape per tab; no PDF service needed |

No external service is used. Nothing is deployed.

## Run it

```bash
npm install
npm run db:seed        # creates data/app.db with the EBA and MTS templates
npm run user -- add --email you@firm.com --name "Your Name" --role consultant   # asks for a password
npm run dev            # http://localhost:3000, sign in with that account
npm test               # unit, data and access-rule tests
npm run build          # production build check
```

`DATABASE_FILE=/path/to/file.db` picks another database file. `FILES_DIR=/path` picks where uploaded reference files are kept (default `data/files`).

## Accounts and access

- **Consultant**: sees every client, opens the user list (`/admin/users`) and creates accounts. Template authoring is reserved to this role.
- **Client**: sees only their own client's space; can create, fill, save, duplicate and print documents.
- Another client's pages and documents answer "not found", so their existence is not revealed.
- Passwords are hashed with scrypt (10 characters minimum). Sessions last 14 days; only a hash of the session token is stored. Changing a password or disabling an account signs it out everywhere.
- Every save records the name of the person who saved.
- Accounts from the command line: `npm run user -- add ...` and `npm run user -- password --email ...` (the password is asked, or read from `IMS_PASSWORD`, never passed as an argument).
- Cookies are `Secure` in production. To try a production build over plain HTTP on a local network, set `INSECURE_COOKIES=1`.

## Reference files

Each client space has a "Fichiers de référence" list (legal texts, certificates, audit reports, photos), filed in the current folder and found by the same search box.

- Accepted: PDF, PNG, JPG, GIF, WebP, Word, Excel, PowerPoint, ZIP; 25 MB max. The content must match the extension, so a renamed program is refused.
- PDFs and images open in the browser; other types download. Every view and download checks that the person may see that client.
- Files are stored outside the web folder, under `FILES_DIR/<client id>/<file id>`, with a SHA-256 of the content. Back this folder up with the database.
- Consultants can delete a file; client accounts can add and view.

## Editing templates (consultants)

- On a template's page, **Modifier le modèle** opens the editor: the template definition as JSON on the left, a live preview on the right ("Essai de saisie" to try filling it, "Aperçu imprimé" for the printed page).
- The definition is checked as you type: JSON syntax (with line and column), block types, field keys, duplicate ids, and every formula (syntax, known functions, names that exist). Publishing stays disabled until it is valid.
- **Publier la nouvelle version** keeps the old version as history. Documents already created keep the version they were made with; new documents use the new one. If someone else published first, the second publish is refused.
- **Nouveau modèle** (library page) starts from a small example. **Copier comme nouveau modèle pour : EBA · MTS** copies an existing template into any client; the copy is independent.
- Client accounts cannot open the editor.

## How it is built

```
src/core/schema.ts     Template definition format (blocks, fields, columns, formulas)
src/core/formula.ts    Safe formula language (no eval): + - * / comparisons, IF AND OR NOT SUM AVERAGE MIN MAX ROUND COUNT ISBLANK
src/core/instance.ts   Instance data: New, Duplicate (optionally clearing rows), calculated cells, checklist rates, display formats, search key
src/db/                Tables, data access (save history, optimistic locking, template versions), seed loader
src/components/        Block renderers (editor and print share them), editor, print view
src/app/               Pages: clients, library, template, document editor, print; PUT /api/documents/:id
seed/clients/<client>/ Each client's own templates and example documents (JSON)
scripts/source-extract Generator that builds the seed JSON from the specs and, for large documents, from the source files
```

### Templates are data, per client

A template is a JSON definition owned by one client. Nothing in the code knows a document
code, a column set, a scale or a threshold. EBA and MTS each have their own copy of
ID-QSE-008, with their own date, editable independently.

Building blocks (each found in the sources):

| Block | Used for | Example |
|---|---|---|
| `fields` | Labelled values: text, long text, number, number-or-text, date, **date-or-text** ("Fin 2025"), single / multiple choice, checkbox, signature, calculated | ID-GSM-002, ID-QSE-008 |
| `table` | Editable table / register: add, insert, move, delete rows; grouped headers; merged cells kept in print; calculated columns; read-only reference tables (criteria scales) | ID-QSE-012, ID-ACH-007, MMQ-QSE-002 |
| `checklist` | Fixed criteria grouped by domain, Conforme / Non conforme, observations, computed rate | ID-QSE-007 |
| `matrix` | Rows × columns grid (template columns, or columns added per document) | PCS validation box |
| `richtext` | Narrative text written in the document | PCS sections 1–4 and 8, MMQ procedure |
| `static`, `heading` | Legends, instructions, formula texts | Criteria legends |
| `section` | Bordered group of blocks (nested Word boxes) | ID-QSE-008 |
| Tabs | Workbook sheets / multi-page documents, each with its own orientation and direction | MMQ-QSE-002 (9 tabs), ID-QSE-012 (5 tabs) |

Languages and direction: labels can be one string or `{ "fr": "...", "ar": "..." }`; pages,
tabs and blocks can be `rtl`. ID-GSM-002 is a right-to-left Arabic form with a French cartouche.

Formulas reproduce what the source files contain, never more. Each calculated column keeps
the original Excel text (`sourceFormula`) shown as a tooltip. A value typed in the source
where a formula exists is kept as typed (shown in italics), never overwritten.

### Templates vs documents, versions, saves

- **New** creates an empty document from the current template version (with the source's
  number of empty rows).
- **Duplicate** copies a document with its values; for registers you can clear the rows.
- **Template versions** (the source's v00 → v01): a new version supersedes the old one;
  existing documents stay on the version they were made with.
- **Saves**: every save keeps a snapshot (revision, time, who). A save based on an outdated
  revision is refused, so two people cannot silently overwrite each other.
- A document's own date is separate from created/updated timestamps.

## Proof documents

| Client | Code | Type | What it proves |
|---|---|---|---|
| EBA | ID-GSM-002 Demande d'intervention | Form | Arabic right-to-left form, checkbox group, signatures |
| EBA | ID-QSE-008 Fiche de traitement de NC | Form | Nested sections, repeating action tables, date-or-text deadlines (rebuilt from the 16 completed EBA sheets) |
| EBA | ID-QSE-012 Registre des NC | Register | 5 tabs with their own column sets, duplicated labels kept |
| EBA | ID-QSE-007 Rapport HSE mensuel | Report | 24 + 46 criteria (v02), section rates and global rate |
| EBA | MMQ-QSE-002 Manuel d'analyse des dangers SST | Matrix workbook | 9 tabs, criteria scales, formulas translated cell by cell; the 2025 document is imported and **every computed C1 / Priorité equals the value Excel cached** (test `mmq-fidelity`) |
| EBA | PCS-GSM Processus gestion des ressources matérielles | Procedure | Diffusion, revisions, validation box, narrative sections, objectives table, landscape 8-column flow; v01 content imported |
| MTS | ID-QSE-008 | Form | Same layout as EBA, separate copy (MTS-159 blank) |
| MTS | ID-ACH-007 Registre commandes / évaluation fournisseurs | Register | Grouped headers, scored choices, Moyenne = SUM/125 as %, criteria and both acceptance texts as found |

Second batch (generated by `scripts/source-extract/build_batch2.py <MTS root> <EBA root>`, labels read from the sources):

| Client | Code | Type | Notes |
|---|---|---|---|
| EBA, MTS | ID-QSE-002 Veille légale, réglementaire et normative | Register | Columns of the register in use; conformity C / NC / Non applicable; rate typed as in the source |
| MTS | ID-QSE-016 Registre des déchets | Register | Non dangereux / Dangereux tabs, grouped headers, the template's example rows kept and editable |
| EBA | ID-QSE-017 Registre des déchets | Register | EBA layout (no "Exemple" column), empty: answers the BV waste-sorting NC |
| MTS | ID-QSE-009 Rapport accident de travail | Form | Body diagram replaced by a list of body parts to tick |
| MTS | ID-MRH-008 Liste de présence en formation | Form | 12 signature rows like the paper sheet |
| MTS | ID-MRH-019 / ID-MRH-020 Planning et rapport des réunions des travailleurs | Planner, report | Worker consultation (ISO 45001 §5.4); months ticked |

Seed data contains document content and roles only: no names, phone numbers, ID numbers or
PINs (a test checks for 8-digit numbers). The company's legal name in two texts was replaced
by its short code.

## Defaults taken on open questions (change in the template JSON)

- Calculated cells stay empty while their inputs are empty (Excel would show 0 and priority 3).
- Failure types (ID-GSM-002) and NC sources (ID-QSE-008): several choices allowed.
- Inspection global rate: average of the two section rates (as practised in June and July).
- ID-ACH-007: both acceptance texts shown; new rows compute SUM/125; decision not automatic.
- Fiche d'entretien (one per engin or per period) is not built yet: still waiting on that answer.

## Not done yet (next steps, in order)

1. More templates from the mapping (`mapping.md`), then import of existing records.
2. A form-based template editor (today the consultant edits JSON, with live checks and preview).
3. Move to hosted Postgres when the app goes online (needs your go-ahead before creating anything).

Known limit: very wide matrices (MMQ zone tabs, 35 columns) print legibly but small on A4 landscape.
