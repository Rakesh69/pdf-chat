# PDF Chat

> Upload PDFs and chat with them. Answers stream in with clickable page references that open the original PDF on the cited page.

![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white) ![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white) ![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs) ![Tailwind](https://img.shields.io/badge/Tailwind-v4-06B6D4?logo=tailwindcss&logoColor=white) ![ChromaDB](https://img.shields.io/badge/ChromaDB-vector%20store-FF6B6B)

![Chat with page citations and the PDF viewer](docs/screenshots/03-chat-citations.png)

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Tech stack](#tech-stack)
- [How it works](#how-it-works)
- [Prerequisites](#prerequisites)
- [Setup and run (local development)](#setup-and-run-local-development)
- [Run with Docker](#run-with-docker)
- [Environment variables](#environment-variables)
- [Choosing AI providers](#choosing-ai-providers)
- [Using the app](#using-the-app)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Deploy to AWS EC2](#deploy-to-aws-ec2)
- [Troubleshooting](#troubleshooting)
- [Limitations](#limitations)

## Screenshots

> Screenshots use sample documents and a demo account.

| Sign in | Documents |
| --- | --- |
| ![Sign in](docs/screenshots/01-login.png) | ![Documents dashboard](docs/screenshots/02-documents.png) |

**Chat with citations and the source PDF** (dark theme shown; light and dark are both supported)

![Dark theme chat](docs/screenshots/04-chat-dark.png)

**Fully responsive** — documents, chat, and the navigation drawer on a phone

| Documents | Chat | Menu |
| --- | --- | --- |
| <img src="docs/screenshots/05-mobile-documents.png" width="260" alt="Mobile documents"> | <img src="docs/screenshots/06-mobile-chat.png" width="260" alt="Mobile chat"> | <img src="docs/screenshots/07-mobile-menu.png" width="260" alt="Mobile menu"> |

## Features

- **PDF upload and processing** — drag and drop, multiple files, upload progress, background processing with live status (Processing → Ready / Failed)
- **Text extraction and chunking** — page-aware extraction (PyMuPDF) and LangChain `RecursiveCharacterTextSplitter` chunking that keeps page numbers
- **Vector embeddings** — OpenAI, Gemini, or a fully local Sentence-Transformers model (no API key)
- **ChromaDB storage** — persistent cosine-similarity index, filtered per user and per document
- **Ask questions** about a single PDF or across all of your PDFs
- **Answers with page references** — clickable `[1]` citations and "Page N" chips open the original PDF on that page, with the cited passage shown above it
- **Streaming responses** (Server-Sent Events) with a Stop button
- **Chat history** — saved per user, rename and delete chats, follow-up questions understand earlier turns
- **Authentication** — Auth.js (NextAuth v5) credentials; each user only sees their own data
- **Responsive UI** — phone to desktop, light and dark theme, Tailwind CSS + shadcn/ui

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, TanStack Query |
| Authentication | Auth.js (NextAuth v5) credentials; JWT issued by the API |
| Backend | Python, FastAPI, SQLAlchemy 2, Pydantic v2 |
| RAG | PyMuPDF, LangChain text splitters, ChromaDB |
| LLM | OpenAI (`gpt-4o-mini`) or Google Gemini (`gemini-2.0-flash`) |
| Embeddings | OpenAI `text-embedding-3-small`, Gemini, or local `all-MiniLM-L6-v2` |
| Database | PostgreSQL (SQLite is used automatically for quick local development) |
| Deployment | Docker, Docker Compose, AWS EC2 |

## How it works

```
 Browser ──► Next.js  /api/backend/*  (route handler / proxy)
              │  reads the backend JWT from the encrypted Auth.js cookie,
              │  adds "Authorization: Bearer …", streams uploads and SSE through
              ▼
          FastAPI backend
              │
   Ingest:    PDF ─► PyMuPDF (per page) ─► chunks (1000 chars / 200 overlap, page kept)
              │         ─► embeddings ─► ChromaDB   (+ document metadata in SQL)
              │
   Ask:       question ─► rewritten as a standalone query using recent chat history
                        ─► embed ─► Chroma top-k (filtered by user / document)
                        ─► prompt with numbered passages ─► LLM (streamed)
                        ─► answer with [n] citations; cited passages saved as sources
```

- **The browser never sees the backend token.** It stays in the encrypted session cookie and is attached server-side by the proxy.
- **Per-user isolation:** every vector query is filtered by `user_id`.
- **Grounded answers:** the prompt allows only the supplied passages and requires `[n]` citations; the UI shows only the passages the model actually cited.
- **One Chroma collection per embedding model**, because vector sizes differ between providers.

## Prerequisites

| Tool | Version | Check |
| --- | --- | --- |
| Python | 3.12 or newer (tested on 3.13) | `python3 --version` |
| Node.js | 20 or newer | `node -v` |
| npm | 10 or newer | `npm -v` |
| Docker + Compose | optional — only for the Docker route | `docker compose version` |
| An LLM API key | optional — see [Choosing AI providers](#choosing-ai-providers) | — |

## Setup and run (local development)

You will run two processes: the **backend** on port `8000` and the **frontend** on port `3000`. Open two terminals.

### 0. Get the code

```bash
git clone https://github.com/Rakesh69/pdf-chat.git
cd pdf-chat
```

### 1. Backend (FastAPI)

```bash
cd backend

# create and activate a virtual environment
python3 -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate

# install dependencies
pip install -r requirements.txt
```

Create the backend environment file. The backend reads `.env` from the **repository root** (or from `backend/`):

```bash
cp ../.env.example ../.env           # run from inside backend/
```

Open `.env` and set at minimum:

```ini
AUTH_SECRET=<any long random string>      # generate: openssl rand -base64 32
OPENAI_API_KEY=sk-...                     # or use Gemini / offline mode, see below
```

Start the API:

```bash
uvicorn app.main:app --reload --port 8000
```

Verify it is running:

- Health check: http://localhost:8000/api/health → `{"status":"ok",...}`
- Interactive API docs: http://localhost:8000/docs

On first start the backend creates its tables automatically and stores data in `backend/data/` (SQLite database, uploaded PDFs, and the Chroma index). No database setup is needed for local development.

### 2. Frontend (Next.js)

In a second terminal:

```bash
cd frontend
npm install
cp .env.example .env.local
```

Open `frontend/.env.local` and set:

```ini
AUTH_SECRET=<any long random string>      # generate: openssl rand -base64 32
AUTH_TRUST_HOST=true
BACKEND_URL=http://localhost:8000         # where the FastAPI server is running
```

Start the dev server:

```bash
npm run dev
```

Open **http://localhost:3000**.

> `AUTH_SECRET` in `frontend/.env.local` and the one in the backend `.env` are independent — they do not have to match. Use a different random value for each in production.

### 3. First run

1. Go to http://localhost:3000/register and create an account.
2. On **Documents**, drop in a text-based PDF and wait for the **Ready** badge.
3. Click **Chat**, ask a question, then click a `[1]` citation or a **Page N** chip to open the source page.

### Optional: use PostgreSQL locally

SQLite is used by default. To use PostgreSQL instead:

```bash
docker run -d --name pdfchat-db -p 5432:5432 \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=pdfchat \
  postgres:16-alpine
```

then add this to `.env` and restart the backend:

```ini
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/pdfchat
```

### Reset all local data

Stop the backend, then delete the data folder:

```bash
rm -rf backend/data
```

## Run with Docker

Runs PostgreSQL, the FastAPI backend and the Next.js frontend together.

```bash
cp .env.example .env
# edit .env: set AUTH_SECRET and OPENAI_API_KEY (or GEMINI_API_KEY)

docker compose up --build
```

- App: http://localhost:3000
- API docs: http://localhost:8000/docs

Uploaded PDFs, the Chroma index and the database persist in the `appdata` and `pgdata` Docker volumes. To wipe everything: `docker compose down -v`.

## Environment variables

### Backend (`.env` in the repository root, or `backend/.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `AUTH_SECRET` | *(insecure placeholder)* | **Set this.** Secret used to sign login tokens (JWT) |
| `LLM_PROVIDER` | `openai` | `openai`, `gemini`, or `mock` |
| `EMBEDDING_PROVIDER` | `openai` | `openai`, `gemini`, `local`, or `mock` |
| `OPENAI_API_KEY` | – | Required when either provider is `openai` |
| `OPENAI_CHAT_MODEL` | `gpt-4o-mini` | Chat model |
| `OPENAI_EMBEDDING_MODEL` | `text-embedding-3-small` | Embedding model |
| `GEMINI_API_KEY` | – | Required when either provider is `gemini` |
| `GEMINI_CHAT_MODEL` | `gemini-2.0-flash` | Chat model |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Embedding model |
| `DATABASE_URL` | SQLite file in `backend/data/` | e.g. `postgresql://user:pass@host:5432/db` |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated origins allowed to call the API directly |
| `UPLOAD_DIR` | `backend/data/uploads` | Where uploaded PDFs are stored |
| `CHROMA_DIR` | `backend/data/chroma_db` | Where the vector index is stored |
| `MAX_UPLOAD_MB` | `25` | Maximum PDF size |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | `1000` / `200` | Chunking in characters |
| `TOP_K` | `5` | Passages retrieved per question |
| `MIN_RELEVANCE_SCORE` | `0.0` | Drop passages below this cosine similarity (0 = always send the top-k) |
| `HISTORY_MESSAGES` | `6` | Recent messages used for follow-up questions |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `10080` | Login token lifetime (7 days) |

### Frontend (`frontend/.env.local`)

| Variable | Required | Description |
| --- | --- | --- |
| `AUTH_SECRET` | yes | Encrypts the Auth.js session cookie. Generate with `openssl rand -base64 32` |
| `BACKEND_URL` | yes | Server-side URL of the FastAPI API (`http://localhost:8000` locally, `http://backend:8000` in Docker) |
| `AUTH_TRUST_HOST` | recommended | Set to `true` when running behind a proxy / in Docker |
| `AUTH_URL` | production | Public URL of the app, e.g. `https://pdfchat.example.com` |

The browser only talks to the Next.js server (`/api/backend/*`), so the backend does not need to be publicly reachable and no `NEXT_PUBLIC_*` variables are needed.

## Choosing AI providers

| Goal | Settings |
| --- | --- |
| **OpenAI** (default) | `LLM_PROVIDER=openai` `EMBEDDING_PROVIDER=openai` `OPENAI_API_KEY=sk-…` |
| **Google Gemini** | `LLM_PROVIDER=gemini` `EMBEDDING_PROVIDER=gemini` `GEMINI_API_KEY=…` |
| **Free embeddings, hosted LLM** | `EMBEDDING_PROVIDER=local` plus an LLM provider and its key |
| **No API key at all** (demo) | `LLM_PROVIDER=mock` `EMBEDDING_PROVIDER=local` — real semantic search, but answers just quote the best passage |
| **Fully offline smoke test** | `LLM_PROVIDER=mock` `EMBEDDING_PROVIDER=mock` — no downloads, keyword-style search |

Notes:

- `local` embeddings use the `all-MiniLM-L6-v2` Sentence-Transformers model via ONNX. It downloads about 80 MB the first time it is used, then works offline.
- **If you change `EMBEDDING_PROVIDER` (or the embedding model), delete and re-upload your PDFs** — vectors from different models are not compatible.

## Using the app

| Task | How |
| --- | --- |
| Upload PDFs | Drag onto the dashboard or click the drop zone. Up to 25 MB each, text-based PDFs |
| Chat about one PDF | Click **Chat** on its card |
| Chat across all PDFs | **Chat with all documents** (needs 2+ ready PDFs), or **New chat → All documents** |
| See where an answer came from | Click a `[n]` chip or a **Page N** chip — the PDF opens on that page (side panel on desktop, bottom sheet on mobile) |
| Stop a long answer | Press the square **Stop** button |
| Rename / delete a chat | `⋯` menu next to the chat in the sidebar |
| Delete a PDF | Trash icon on its card — also removes its vectors and its chats |
| Send / new line | `Enter` / `Shift+Enter` |

## API reference

All endpoints except register and login require `Authorization: Bearer <token>`. Interactive docs are at http://localhost:8000/docs.

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `/api/auth/register`, `/api/auth/login` | Create an account / sign in → JWT |
| GET | `/api/auth/me` | Current user |
| POST | `/api/documents/upload` | Upload a PDF (multipart field `file`), processed in the background |
| GET | `/api/documents`, `/api/documents/{id}` | List / get a document (`status`: `processing`, `ready`, `failed`) |
| GET | `/api/documents/{id}/file` | Stream the original PDF |
| DELETE | `/api/documents/{id}` | Delete the PDF, its vectors and its chats |
| POST | `/api/chats` | Create a chat (`{"document_id": "<id>"}`, or `null` for all documents) |
| GET | `/api/chats`, `/api/chats/{id}` | List chats / get a chat with its messages |
| PATCH, DELETE | `/api/chats/{id}` | Rename / delete |
| POST | `/api/chats/{id}/messages` | Ask `{"question": "…"}` → SSE stream: `user_message`, `sources`, `token`…, `done` or `error` |
| GET | `/api/health` | Health check and active providers |

## Project structure

```
pdf-chat/
├── backend/
│   ├── app/
│   │   ├── api/              auth.py · documents.py · chats.py (SSE streaming)
│   │   ├── core/             config.py (settings) · security.py (JWT, bcrypt)
│   │   ├── services/         pdf.py · chunking.py · embeddings.py · llm.py
│   │   │                     vectorstore.py (ChromaDB) · ingestion.py · rag.py
│   │   └── models.py · schemas.py · db.py · deps.py · main.py
│   ├── tests/                pytest suite (offline, uses mock providers)
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── app/
│   │   ├── (auth)/           login · register
│   │   ├── (app)/            documents · chat/new · chat/[chatId]
│   │   └── api/              auth/[...nextauth] · backend/[...path] (proxy)
│   ├── components/           ui/ (shadcn) · chat/ · documents/ · sidebar · app-shell
│   ├── lib/                  API client · SSE parser · hooks
│   ├── auth.ts · middleware.ts
│   └── Dockerfile
├── docs/screenshots/
├── docker-compose.yml
└── .env.example
```

## Testing

```bash
# Backend — 11 tests, no API keys or network needed
cd backend
source .venv/bin/activate
pytest

# Frontend — lint, type-check, production build
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```

The backend tests cover registration/login, PDF validation, ingestion, answers with correct page citations, follow-up questions, per-user data isolation, deletion, and scanned-PDF failure handling.

## Deploy to AWS EC2

1. Launch an Ubuntu instance (t3.small or larger) and allow ports 22, 80 and 443 in its security group.
2. Install Docker and the Compose plugin, then clone the repository.
3. Create `.env` with a strong `AUTH_SECRET`, your API key, and `NEXTAUTH_URL=https://your-domain`.
4. Start the stack: `docker compose up -d --build`.
5. Put Caddy or Nginx in front for HTTPS and proxy to `localhost:3000`. Publish only the frontend; the backend is reached over the internal Docker network.
6. For streaming answers behind Nginx, disable buffering: `proxy_buffering off;` (and raise `client_max_body_size` above `MAX_UPLOAD_MB`).

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Port 3000 is in use` | Another app is using it. Stop it, or run `npm run dev -- -p 3001` |
| Page shows *"The backend is unreachable"* or API calls return 502 | The FastAPI server is not running, or `BACKEND_URL` in `frontend/.env.local` is wrong |
| Redirected to the login page repeatedly | Missing `AUTH_SECRET` in `frontend/.env.local`; restart `npm run dev` after editing env files |
| Document status is **Failed** with a provider error | Check the API key in `.env`, restart the backend, and re-upload the file |
| **Failed**: "No extractable text found" | The PDF is scanned or image-only; use a text-based PDF |
| Answers say they could not find anything | The PDF may still be processing, or the question is unrelated; try rephrasing. If you changed `EMBEDDING_PROVIDER`, re-upload your PDFs |
| `pip install` fails on `chromadb` / build errors | Use Python 3.12 or 3.13 and upgrade pip: `pip install -U pip` |
| First `local` embedding run is slow | It is downloading the ~80 MB model once |
| Streaming looks all-at-once behind a reverse proxy | Disable proxy buffering (see [Deploy](#deploy-to-aws-ec2)) |

## Limitations

- **Scanned / image-only PDFs** contain no text and are rejected with a clear message (OCR is not included).
- Tables are extracted as plain text.
- Tables are created automatically on startup; there are no database migrations yet.
- Switching embedding providers requires re-uploading documents.
