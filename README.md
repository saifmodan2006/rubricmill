# RubricMill

RubricMill is a validation site and AI assessment builder for AI-permitted take-homes.

## Run locally

Requires Node.js 24 or later.

- `npm ci`
- `npm run dev`
- Open http://127.0.0.1:4173
- For a production build, run `npm run build` and then `npm start`.

The server binds to localhost by default. For self-hosting, use HTTPS, a persistent writable volume, and a reverse proxy with rate limits for signups. Set `PORT`, `BIND_HOST`, and `LEAD_DB` for the deployment environment. The default database is `data/leads.sqlite`. The public API accepts submissions only.

On localhost, drafts are stored in the current browser. Copy or download the selected document as Markdown, or use the browser PDF print option. Pricing is an interest test. The site does not charge customers, send email, or create accounts.

## Verify

Run `npx playwright install chromium` once, then `npm test`. Tests run the production server on port 4174 with a separate temporary database.

## AI generation

The local builder uses the signed-in Codex CLI for structured text generation when neither DEEPSEEK_API_KEY nor OPENAI_API_KEY is configured. Use codex login before starting the server. On Windows the default is the npm installation in AppData. Set CODEX_BIN to an absolute executable path for other installations. The CLI runs in a fresh temporary directory in read-only mode with shell tools disabled. The service sends the description and time limit to OpenAI, allows one active generation and times out after 150 seconds.


## Vercel deployment

Use Node 24 and Vite with the rewrites in vercel.json. Set VITE_HOSTED=true at build time. All other configuration belongs in server-only variables. Redeploy after changing variables.

- DEEPSEEK_API_KEY enables DeepSeek generation. DEEPSEEK_MODEL overrides deepseek-flash. OPENAI_API_KEY takes priority over Deepgram when DeepSeek is absent. The production deployment currently generates through Deepgram's managed GPT-4.1 mini on the existing Deepgram account. Without a cloud provider, the hosted builder checks for an already available browser LanguageModel and offers manual sample editing.
- For a third-party DeepSeek provider, set DEEPSEEK_BASE_URL to its HTTPS OpenAI-compatible API base, including any version prefix and with the chat/completions path omitted. Set DEEPSEEK_MODEL to the provider's exact model ID, and store its key as the secret DEEPSEEK_API_KEY. The provider must support JSON object responses. The official DeepSeek endpoint remains the default when DEEPSEEK_BASE_URL is unset.
- Set ASSESSMENT_PROVIDER=deepgram with DEEPGRAM_API_KEY configured to use Deepgram's managed LLM while retaining the DeepSeek settings. Remove the override and redeploy to return to the default provider order.
- DEEPGRAM_API_KEY enables transcription. Audio goes to Deepgram on stop. RubricMill does not persist the recording. The transcript is editable and is included in the job description.
- EXA_API_KEY enables the hosted builder's role research panel. The server sends the title explicitly entered for search to Exa and returns public links and excerpts. Users can select up to three excerpts for use when generating an assessment. Selections stay in the builder session and are not saved as part of a draft.
- RUBRIC_PROJECT_DATABASE_URL is the restricted, TLS-verified transaction pooler connection for the separate RubricMill Supabase project. For a fresh deployment, provision the `rubricmill_app` role and apply db/schema.sql and db/teams.sql as the schema owner. The previous database variables are retained for rollback and are lower priority.
- VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY connect the browser to Supabase Auth and are public configuration. VITE_SUPABASE_GITHUB=true displays GitHub sign-in. Add the deployed builder URL to the Auth redirect allowlist and its Supabase origin to the Content Security Policy when changing projects. Keep Supabase admin keys out of Vercel and the frontend.
- When the database URL is unset, BLOB_READ_WRITE_TOKEN for a private Vercel Blob store enables pilot storage. Limits then apply per function instance only. Before switching, pause writes and import leads and drafts from the private store, retaining draft owner hashes and IDs. Setting the database URL switches reads and writes immediately. No automatic migration is performed.

Browser drafts depend on a secure HttpOnly cookie lasting up to a year. Clearing the cookie loses access to that browser's library. Signed-in users can also use personal and team libraries across devices. Team owners can create or revoke seven-day join codes. Members can view, edit, and delete team drafts and leave a team. Concurrent saves to the same account or team draft return a conflict so the user can reload or save a copy.

Run npm test for the local suite with mocked generation. Run npx playwright test --config playwright.live.mjs to create and remove a test draft on the public deployment. Verify inference separately with a fictional job description and inspect both documents.

The RubricMill production health workflow checks the public pages and the database every two hours. Its readiness endpoint checks that the application can reach its database and has provider credentials configured. It makes no billable provider requests. Run the live smoke suite to check actual inference.

## Open source

RubricMill is available under the MIT License. Pull requests run the local build and Playwright suite in GitHub Actions; those checks need no API credentials. The separate production health workflow checks the deployed site and database readiness without making paid AI requests.

AI generation, role research, transcription, sign-in, and hosted storage use optional provider credentials supplied at runtime. For your own deployment, configure secrets in your hosting provider (for example, Vercel), never in the repository or GitHub Actions. The browser Supabase URL and publishable key are public configuration, not server credentials. See the setup details below before enabling a provider.
