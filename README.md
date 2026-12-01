# Cognexa

**AI-Powered Video Assistant and Multi-Agent Research System**

Cognexa is a Flask-based web application that combines two independent AI workspaces: an **AI Video Assistant** for distilling long-form video and audio into transcripts, summaries, and structured insights, and a **Multi-Agent Research System** for producing structured, cited research reports with automated critic evaluation.

---

## Table of Contents

- [Project Introduction](#project-introduction)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Directory Structure](#project-directory-structure)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [Application Workflow](#application-workflow)
- [API Documentation](#api-documentation)
- [Future Enhancements](#future-enhancements)
- [Documentation](#documentation)

---

## Project Introduction

### What is Cognexa?

Cognexa is an AI-powered platform with two core capabilities:

1. **AI Video Assistant** — Submit a YouTube URL or upload a local video/audio file to extract a clean transcript, generate a professional summary, identify action items and key decisions, surface open questions, and ask follow-up questions grounded in the content via a RAG-based chatbot.

2. **Multi-Agent Research System** — Enter a research topic and orchestrate a four-stage agent pipeline (Search → Read → Write → Critic) that searches the web, scrapes relevant sources, drafts a structured report, and produces an independent critic evaluation with a score out of 10.

### Problem It Solves

- Long videos and recordings are time-consuming to consume in full. Cognexa distills them into actionable insights in minutes.
- Manual research requires searching multiple sources, reading pages, and synthesizing findings. Cognexa automates this pipeline with specialized agents and provides a critic review for quality assurance.

### Main Objectives

- Convert unstructured video/audio content into structured, queryable knowledge.
- Automate end-to-end research topic investigation with source citations and quality review.
- Provide a developer-friendly, extensible Flask application with clean separation between the two workspaces.

### Target Use Cases

- Meeting and lecture recording summarization
- YouTube content analysis and Q&A
- Academic and market research report generation
- Competitive intelligence and technology trend analysis
- Extracting action items and decisions from recorded discussions

---

## Key Features

### 1. AI Video Assistant

| Feature | Description |
|---------|-------------|
| Video input | Accepts YouTube URLs or local video/audio file uploads (MP4, MOV, MKV, AVI, WebM, WAV, MP3, M4A) |
| Audio extraction | Downloads YouTube audio via `yt-dlp` or converts local media to WAV using `pydub`; chunks audio into 10-minute segments |
| Speech transcription | English: local Whisper model. Hinglish: Sarvam AI cloud API (`saaras:v2.5`) |
| Video summarization | Map-reduce summarization using Groq LLM (`openai/gpt-oss-120b`) |
| Title generation | Short professional title (max 8 words) generated from transcript |
| Action item extraction | Extracts tasks with owner and deadline from transcript |
| Key decision extraction | Extracts key decisions made in the content |
| Open question extraction | Extracts unresolved questions and follow-up topics |
| Video Q&A (RAG) | Transcript indexed in Chroma vector store; ask questions grounded in transcript context only |

**PDF/document support:** Not implemented. The codebase does not include PDF or document processing.

### 2. Multi-Agent Research System

| Feature | Description |
|---------|-------------|
| Research query processing | Accepts a research topic (minimum 5 characters) via POST `/api/research` |
| Agent orchestration | Four-stage sequential pipeline: Search → Read → Write → Critic |
| Information gathering | Search Agent queries Tavily (max 5 results); Reader Agent scrapes the most relevant URL |
| Research analysis | Writer Chain synthesizes findings into a structured report (Introduction, Key Findings, Conclusion, Sources) |
| Critic/review process | Critic Chain evaluates the report: Score X/10, Strengths, Areas to Improve, One line verdict |
| Final report generation | Structured research report with cited sources |
| Source references | Sources extracted from Tavily search results, returned as `{title, url}` pairs |

---

## Technology Stack

Only technologies actually used in the source code are listed.

| Category | Technology | Purpose |
|----------|-----------|---------|
| Programming Language | Python 3.11 | Application language |
| Backend Framework | Flask 3.0 | Web server and API routes |
| Frontend Technologies | HTML5 (Jinja2 templates), CSS3, Vanilla JavaScript | UI rendering and interactivity |
| LLM Providers | Google Gemini, Groq | Research agents and video processing |
| AI/ML Libraries | LangChain, LangChain Core, LangChain Community, LangChain Groq, LangChain HuggingFace, LangChain Chroma, openai-whisper, sentence-transformers | LLM orchestration, embeddings, transcription |
| Agent Framework | LangChain (`create_agent`, LCEL chains) | Multi-agent research pipeline |
| Vector Database | Chroma | Transcript embeddings and similarity search |
| Video/Audio Processing | yt-dlp, pydub, ffmpeg-python | YouTube download, audio conversion, chunking |
| Speech-to-Text | Whisper (local), Sarvam AI API | English and Hinglish transcription |
| External APIs | Tavily Search, Sarvam AI, YouTube | Web search, STT-translate, audio download |
| Database/Storage | Chroma (local persistence), in-memory dict | Vector store, session storage |
| Utilities | python-dotenv, requests, beautifulsoup4, tiktoken | Environment loading, HTTP, HTML scraping, token counting |

**Listed in `requirements.txt` but not imported/used in source code:** Streamlit, Streamlit Extras, Watchdog, ReportLab, FPDF2, Deep-Translator, OpenAI SDK, LangChain OpenAI, AIOHTTP, Pandas, Rich, Tenacity, Orjson, Pydantic, HTML5lib. These are dependencies but are not invoked by the Flask application.

---

## System Architecture

Cognexa follows a modular, two-workspace architecture built on Flask. The AI Video Assistant and Multi-Agent Research System are independent subsystems sharing no runtime state.

### Architecture Diagram

```mermaid
graph TD
    User((User)) --> Frontend[Frontend<br/>Jinja2 Templates + Vanilla JS]
    Frontend --> Flask[Flask Application<br/>app.py | 0.0.0.0:5000]

    subgraph "AI Video Assistant"
        Flask --> VA_Analyze[POST /api/video/analyze]
        VA_Analyze --> AP[Audio Processor<br/>utils/audio_processor.py<br/>yt-dlp + pydub]
        AP --> Chunks[WAV Chunks<br/>downloads/]
        Chunks --> TC[Transcriber<br/>core/transcriber.py<br/>Whisper or Sarvam]
        TC --> Transcript[Transcript]
        Transcript --> Title[Title Generator<br/>core/summarizer.py]
        Transcript --> Summary[Summarizer<br/>core/summarizer.py]
        Transcript --> Extractor[Extractor<br/>core/extractor.py<br/>Action Items / Decisions / Questions]
        Transcript --> VS[Vector Store<br/>core/vector_store.py<br/>Chroma + HuggingFace]
        VS --> RAG[RAG Chain<br/>core/rag_engine.py<br/>Groq LLM]
        RAG --> VA_Chat[POST /api/video/chat]
        VA_Chat -.-> RAG
    end

    subgraph "Multi-Agent Research System"
        Flask --> Research[POST /api/research]
        Research --> Pipeline[Research Pipeline<br/>agents/pipeline.py]
        Pipeline --> SearchAgent[Search Agent<br/>agents/agents.py<br/>Tool: web_search (Tavily)]
        SearchAgent --> Tavily[(Tavily Search API)]
        Pipeline --> ReaderAgent[Reader Agent<br/>agents/agents.py<br/>Tool: scrape_url]
        ReaderAgent --> Web[Web Pages<br/>HTTP GET]
        Pipeline --> WriterChain[Writer Chain<br/>agents/agents.py<br/>LLM: Gemini]
        Pipeline --> CriticChain[Critic Chain<br/>agents/agents.py<br/>LLM: Gemini]
    end

    subgraph "LLM Providers"
        Title -.-> Groq[(Groq API<br/>openai/gpt-oss-120b)]
        Summary -.-> Groq
        Extractor -.-> Groq
        RAG -.-> Groq
        WriterChain -.-> Gemini[(Google Gemini<br/>gemini-3.5-flash-lite)]
        CriticChain -.-> Gemini
    end

    subgraph "Storage"
        VS --> VectorDB[(Chroma Vector DB<br/>vector_db/)]
        Chunks --> Downloads[(Downloads<br/>downloads/])
    end

    Flask --> Pages[Rendered Pages<br/>GET / /research /video]
    Pages --> Frontend
```

### Layer Descriptions

**Frontend Layer** — Jinja2 HTML templates (`templates/`), CSS (`static/css/`), and vanilla JavaScript (`static/js/`). Three pages: landing (`/`), research workspace (`/research`), video assistant (`/video`).

**Flask Backend** — `app.py` serves HTML pages and exposes three API endpoints. Video module imports are lazy-loaded inside route handlers to avoid heavy dependencies at startup.

**Video Processing Layer** — Audio acquisition (`yt-dlp`, `pydub`), transcription (Whisper local or Sarvam cloud), summarization and extraction (Groq LLM), and RAG indexing (Chroma + HuggingFace embeddings).

**Multi-Agent Research Layer** — Four-stage sequential pipeline orchestrated in `agents/pipeline.py`, using LangChain agents and LCEL chains powered by Google Gemini.

**AI/LLM Integration** — Groq for video tasks (`openai/gpt-oss-120b`), Google Gemini for research tasks (`gemini-3.5-flash-lite`), Sarvam AI for Hinglish STT.

**Tools and Utilities** — Tavily web search, BeautifulSoup URL scraping, Chroma vector store, HuggingFace sentence-transformers embeddings.

**Data Storage** — Chroma vector database persisted to `vector_db/`; downloaded media in `downloads/`; video sessions (RAG chains) stored in an in-memory dictionary keyed by UUID.

---

## Project Directory Structure

```
Cognexa/
├── app.py                              # Flask application entry point and API routes
├── requirements.txt                    # Python dependencies
├── .env                                # Environment variables (gitignored, contains API keys)
├── .gitignore                          # Git ignore rules
├── README.md                           # Project documentation
│
├── agents/                             # Multi-Agent Research System
│   ├── __init__.py                     # Exports agents and chains
│   ├── agents.py                       # Agent definitions: Search, Reader, Writer, Critic
│   └── pipeline.py                     # Research pipeline orchestrator (4 sequential steps)
│
├── core/                               # AI Video Assistant core modules
│   ├── extractor.py                    # Action items, decisions, questions extraction (Groq)
│   ├── rag_engine.py                   # RAG chain building and Q&A (Groq + Chroma)
│   ├── summarizer.py                   # Map-reduce summarization and title generation (Groq)
│   ├── transcriber.py                  # Speech-to-text: Whisper (local) or Sarvam (cloud)
│   └── vector_store.py                 # Chroma vector store for transcript embeddings
│
├── tools/                              # Research tools
│   ├── __init__.py                     # Exports web_search and scrape_url
│   └── tools.py                        # Tavily web_search + BeautifulSoup scrape_url LangChain tools
│
├── utils/                              # Video utilities
│   └── audio_processor.py              # YouTube download, WAV conversion, audio chunking
│
├── templates/                          # Jinja2 HTML templates
│   ├── base.html                       # Base layout with navbar, toast, footer
│   ├── index.html                      # Landing page
│   ├── research.html                   # Multi-Agent Research workspace
│   ├── video_assistant.html            # AI Video Assistant workspace
│   └── components/                     # Partial templates (navbar, footer, toast, video_chat)
│
├── static/                             # Static assets
│   ├── assets/logo.svg                 # Application logo
│   ├── css/                            # Stylesheets (style.css, video.css, research.css)
│   └── js/                             # JavaScript (main.js, video.js, research.js)
│
├── downloads/                          # Downloaded/converted media files (gitignored, runtime)
├── vector_db/                          # Chroma vector database (gitignored, runtime)
└── docs/                               # Technical documentation
    ├── architecture.md                 # System architecture diagram and description
    └── agent-workflow.md               # Multi-agent workflow details
```

---

## Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/Shivamsoni1244/Cognexa-An-AI-Powered-Video-Assistance-and-Multi-Agent-Research-System.git
cd Cognexa-An-AI-Powered-Video-Assistance-and-Multi-Agent-Research-System
```

### 2. Create a Python virtual environment

```bash
python -m venv .venv
```

### 3. Activate the environment (Windows)

```powershell
.venv\Scripts\activate
```

### 4. Activate the environment (Linux/macOS)

```bash
source .venv/bin/activate
```

### 5. Install requirements

```bash
pip install -r requirements.txt
```

> **Note:** `yt-dlp` and `pydub` require FFmpeg to be installed on your system. On Windows, the code defaults to `C:\ffmpeg\bin\ffmpeg.exe`. Set `FFMPEG_PATH` and `FFPROBE_PATH` environment variables if FFmpeg is installed elsewhere.

### 6. Configure environment variables

Copy the example environment file and fill in your API keys:

```bash
cp .env.example .env
```

Then edit `.env` with your actual API keys. Never commit `.env` to version control.

### 7. Run the Flask application

```bash
python app.py
```

The server starts on `http://0.0.0.0:5000`. Access:

- Landing page: `http://localhost:5000/`
- Multi-Agent Research: `http://localhost:5000/research`
- AI Video Assistant: `http://localhost:5000/video`

---

## Environment Variables

Create a `.env` file based on the structure below. Variable names are verified against the source code. Replace placeholder values with your actual keys.

### `.env.example`

```env
# ── AI Video Assistant ──
GROQ_API_KEY=your_groq_api_key_here
WHISPER_MODEL=small
SARVAM_API_KEY=your_sarvam_api_key_here
SARVAM_STT_MODEL=saaras:v2.5

# ── Multi-Agent Research System ──
TAVILY_API_KEY=your_tavily_api_key_here
GEMINI_API_KEY=your_gemini_api_key_here

# ── Optional: FFmpeg paths (Windows) ──
# FFMPEG_PATH=C:\ffmpeg\bin\ffmpeg.exe
# FFPROBE_PATH=C:\ffmpeg\bin\ffprobe.exe
```

| Variable | Purpose | Default | Required For |
|----------|---------|---------|--------------|
| `GROQ_API_KEY` | Groq API key | — | Video summarization, title, extraction, RAG Q&A |
| `WHISPER_MODEL` | Whisper model size | `small` | English transcription |
| `SARVAM_API_KEY` | Sarvam AI API key | — | Hinglish transcription |
| `SARVAM_STT_MODEL` | Sarvam STT model | `saaras:v2.5` | Hinglish transcription |
| `TAVILY_API_KEY` | Tavily Search API key | — | Research Search Agent |
| `GEMINI_API_KEY` | Google Gemini API key | — | All research agents (Search, Reader, Writer, Critic) |
| `FFMPEG_PATH` | FFmpeg binary path | `C:\ffmpeg\bin\ffmpeg.exe` | Audio conversion (Windows) |
| `FFPROBE_PATH` | FFprobe binary path | `C:\ffmpeg\bin\ffprobe.exe` | Audio probing (Windows) |

**Security:** The `.env` file is listed in `.gitignore` and must never be committed to the repository. API keys shown above are placeholders only.

---

## Application Workflow

### AI Video Assistant Workflow

```
User provides YouTube URL or uploads media file
    │
    ▼
POST /api/video/analyze
    │
    ▼
1. Audio Processing (utils/audio_processor.py)
   - YouTube URL → yt-dlp download → WAV (192 kbps)
   - Local file → pydub convert → WAV (mono, 16 kHz)
   - Chunk into 10-minute segments
   │
   ▼
2. Transcription (core/transcriber.py)
   - English → local Whisper model
   - Hinglish → Sarvam AI cloud API (25-second pieces)
   │
   ▼
3. Title Generation (core/summarizer.py)
   - Groq LLM generates title (max 8 words)
   │
   ▼
4. Summarization (core/summarizer.py)
   - Map-reduce over 3000-char chunks → bullet-point summary
   │
   ▼
5. Insight Extraction (core/extractor.py)
   - Action items (task, owner, deadline)
   - Key decisions
   - Open questions / follow-up topics
   │
   ▼
6. RAG Indexing (core/rag_engine.py + core/vector_store.py)
   - Chroma vector store with HuggingFace embeddings (all-MiniLM-L6-v2)
   - Retriever (k=4) for transcript Q&A
   │
   ▼
JSON response: session_id, title, transcript, summary, duration, insights
    │
    ▼
User asks follow-up questions
    │
    ▼
POST /api/video/chat  →  RAG chain answers from transcript context
```

**Optional vs Mandatory:** All eight steps execute as part of the analysis pipeline. Step 8 (RAG indexing) is required for the video chat feature but does not block the initial analysis response.

### Multi-Agent Research Workflow

```
User provides research topic
    │
    ▼
POST /api/research  →  Body: { "topic": "..." }
    │
    ▼
Step 1: Search Agent (LangChain + Gemini + Tavily)
   - Queries Tavily (max 5 results)
   → state["search_results"]
   │
   ▼
Step 2: Reader Agent (LangChain + Gemini + scrape_url)
   - Scrapes most relevant URL from search results
   → state["scraped_content"]
   │
   ▼
Step 3: Writer Chain (LCEL + Gemini)
   - Combines search + scraped content
   - Generates structured report (Introduction, Key Findings, Conclusion, Sources)
   → state["report"]
   │
   ▼
Step 4: Critic Chain (LCEL + Gemini)
   - Evaluates report: Score X/10, Strengths, Areas to Improve, Verdict
   → state["feedback"]
   │
   ▼
JSON response: topic, report, feedback, sources, search_results, scraped_content
```

The four stages execute **strictly sequentially**, not in parallel. There is no iterative revision loop — the critic evaluates but does not modify the report.

---

## API Documentation

All API endpoints are implemented in `app.py`. Request and response bodies are JSON unless noted.

### `GET /`

| Property | Value |
|----------|-------|
| Purpose | Serve the landing page |
| Request | None |
| Response | HTML (`index.html`) |

### `GET /research`

| Property | Value |
|----------|-------|
| Purpose | Serve the Multi-Agent Research workspace |
| Request | None |
| Response | HTML (`research.html`) |

### `GET /video`

| Property | Value |
|----------|-------|
| Purpose | Serve the AI Video Assistant workspace |
| Request | None |
| Response | HTML (`video_assistant.html`) |

### `POST /api/research`

| Property | Value |
|----------|-------|
| Purpose | Run the multi-agent research pipeline |
| Request Body | `{ "topic": "<research topic>" }` (topic must be ≥ 5 characters) |
| Success Response | `200 OK` — `{ ok: true, topic, report, feedback, sources, search_results, scraped_content }` |
| Error Response | `400` — missing or short topic; `500` — pipeline error |

### `POST /api/video/analyze`

| Property | Value |
|----------|-------|
| Purpose | Run the video processing pipeline |
| Request Body (JSON) | `{ "source": "<youtube_url>", "language": "english" \| "hinglish" }` |
| Request Body (Multipart) | `file=<uploaded file>`, `language=<lang>` |
| Supported file types | `.mp4`, `.mov`, `.mkv`, `.avi`, `.webm`, `.wav`, `.mp3`, `.m4a` |
| Success Response | `200 OK` — `{ ok: true, session_id, title, transcript, summary, duration, language, timings, action_items, key_decisions, open_questions }` |
| Error Response | `400` — missing source, invalid file type; `500` — processing error |

### `POST /api/video/chat`

| Property | Value |
|----------|-------|
| Purpose | Ask a question about an analyzed video via RAG |
| Request Body | `{ "session_id": "<from /api/video/analyze>", "question": "<user question>" }` |
| Success Response | `200 OK` — `{ ok: true, answer }` |
| Error Response | `400` — missing session_id or question; `404` — session not found; `500` — chat error |

---

## Future Enhancements

The following features are **not implemented** in the current codebase. They are listed as genuine improvement opportunities, distinguished from completed features.

| Feature | Status | Notes |
|---------|--------|-------|
| PDF/Document upload and processing | Planned | No document processing exists in source code; `reportlab`/`fpdf2` are in requirements but unused |
| Multi-language transcription beyond English/Hinglish | Planned | Only `english` and `hinglish` are supported in `core/transcriber.py` |
| Persistent session storage across server restarts | Planned | `video_sessions` is an in-memory dict in `app.py` |
| Iterative report revision based on critic feedback | Planned | Critic evaluates but does not trigger report revision |
| Concurrent/parallel agent execution | Planned | Pipeline in `agents/pipeline.py` is strictly sequential |
| User authentication and authorization | Planned | No auth system implemented |
| Video/audio streaming playback in UI | Planned | Frontend displays results but does not embed media player |
| Export research report to PDF/DOCX | Planned | `reportlab`/`fpdf2` are in requirements but not imported |

---

## Documentation

- [`docs/architecture.md`](docs/architecture.md) — System architecture diagram and layer descriptions
- [`docs/agent-workflow.md`](docs/agent-workflow.md) — Detailed multi-agent workflow, agent responsibilities, execution sequence, and feature status table

---
