# System Architecture

This document describes the actual architecture of Cognexa as implemented in the source code. It covers both the AI Video Assistant and the Multi-Agent Research System.

## Overview

Cognexa is a Flask-based web application with two independent workspaces:

1. **AI Video Assistant** — ingests YouTube URLs or uploaded media, transcribes speech, summarizes content, extracts structured insights (action items, decisions, questions), and indexes the transcript for RAG-based Q&A.
2. **Multi-Agent Research System** — takes a research topic and runs a four-stage agent pipeline (Search → Read → Write → Critic) to produce a structured, cited report with a critic evaluation.

The two subsystems share no runtime state and are served through distinct URL paths.

---

## High-Level Architecture Diagram

```mermaid
graph TD
    User((User)) --> Frontend[Frontend<br/>HTML/CSS/JS Templates]
    Frontend --> Flask[Flask Application<br/>app.py<br/>Port 5000]

    subgraph "AI Video Assistant"
        Flask --> VA_Analyze[POST /api/video/analyze]
        VA_Analyze --> AP[Audio Processor<br/>utils/audio_processor.py<br/>yt-dlp + pydub]
        AP --> Chunks[WAV Audio Chunks<br/>downloads/]
        Chunks --> TC[Transcriber<br/>core/transcriber.py<br/>Whisper or Sarvam]
        TC --> Transcript[Transcript]
        Transcript --> Title[Title Generator<br/>core/summarizer.py]
        Transcript --> Summary[Summarizer<br/>core/summarizer.py]
        Transcript --> Extractor[Extractor<br/>core/extractor.py<br/>Action items / Decisions / Questions]
        Transcript --> VS[Vector Store<br/>core/vector_store.py<br/>Chroma + HuggingFace]
        VS --> RAG[RAG Chain<br/>core/rag_engine.py<br/>Groq LLM]
        RAG --> VA_Chat[POST /api/video/chat]
        VA_Chat --> RAG
    end

    subgraph "Multi-Agent Research System"
        Flask --> Research[POST /api/research]
        Research --> Pipeline[Research Pipeline<br/>agents/pipeline.py]
        Pipeline --> SearchAgent[Search Agent<br/>agents/agents.py<br/>Tool: web_search]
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

---

## Layer Descriptions

### 1. Frontend Layer
- **Technology:** Jinja2 HTML templates, vanilla CSS, vanilla JavaScript
- **Location:** `templates/`, `static/`
- **Pages:**
  - `GET /` — Landing page
  - `GET /research` — Multi-Agent Research workspace
  - `GET /video` — AI Video Assistant workspace
- **Assets:** CSS (`style.css`, `video.css`, `research.css`), JS (`main.js`, `video.js`, `research.js`), logo SVG

### 2. Flask Backend
- **Entry point:** `app.py`
- **Server:** Flask development server on `0.0.0.0:5000`
- **Routes:**
  | Route | Method | Purpose |
  |-------|--------|---------|
  | `/` | GET | Landing page |
  | `/research` | GET | Research workspace UI |
  | `/video` | GET | Video Assistant workspace UI |
  | `/api/research` | POST | Run multi-agent research pipeline |
  | `/api/video/analyze` | POST | Run video processing pipeline |
  | `/api/video/chat` | POST | RAG-based video Q&A |

### 3. Video Processing Layer
- **Audio acquisition:** `utils/audio_processor.py`
  - YouTube URLs via `yt-dlp` → WAV (192 kbps)
  - Local files via `pydub` → WAV (mono, 16 kHz)
  - Chunking into 10-minute segments
- **Transcription:** `core/transcriber.py`
  - `english` → local Whisper model (`small` by default)
  - `hinglish` → Sarvam AI cloud API (`saaras:v2.5`), 25-second pieces due to 30s API limit
- **Summarization:** `core/summarizer.py`
  - Map-reduce over 3000-char chunks with Groq LLM
  - Title generation (max 8 words)
- **Insight extraction:** `core/extractor.py`
  - Action items (task, owner, deadline)
  - Key decisions
  - Open questions / follow-up topics
- **RAG indexing:** `core/vector_store.py` + `core/rag_engine.py`
  - Chroma vector store, `all-MiniLM-L6-v2` embeddings (CPU)
  - 500-char chunks, 50-char overlap, similarity search k=4
  - Groq LLM answers grounded in transcript context only

### 4. Multi-Agent Research Layer
- **Orchestrator:** `agents/pipeline.py`
- **Agents:** `agents/agents.py`
- **Execution sequence** (strictly sequential):
  1. **Search Agent** — LangChain agent with `web_search` tool (Tavily API), powered by Gemini
  2. **Reader Agent** — LangChain agent with `scrape_url` tool (requests + BeautifulSoup), powered by Gemini
  3. **Writer Chain** — LCEL chain (prompt → Gemini → output parser), produces structured report
  4. **Critic Chain** — LCEL chain (prompt → Gemini → output parser), scores report X/10 with feedback

### 5. LLM / AI Integration
| Provider | Purpose | Model | Env Var |
|----------|---------|-------|---------|
| Google Gemini | Research agents (search, reader, writer, critic) | `gemini-3.5-flash-lite` | `GEMINI_API_KEY` |
| Groq | Video summarization, title, extraction, RAG Q&A | `openai/gpt-oss-120b` | `GROQ_API_KEY` |
| Sarvam AI | Hinglish speech-to-text | `saaras:v2.5` | `SARVAM_API_KEY` |
| Whisper (local) | English speech-to-text | `small` | `WHISPER_MODEL` |

### 6. External APIs
| Service | Purpose | Endpoint |
|---------|---------|----------|
| Tavily | Web search for research agent | Tavily Search API |
| Sarvam AI | Hinglish speech-to-text-translate | `https://api.sarvam.ai/speech-to-text-translate` |
| YouTube | Audio download | via `yt-dlp` |

### 7. Storage
- **`vector_db/`** — Chroma vector database (gitignored, created at runtime)
- **`downloads/`** — Downloaded/converted media files (gitignored, created at runtime)
- **In-memory:** `video_sessions` dict in `app.py` stores RAG chains keyed by UUID session ID (not persisted across restarts)

---

## Data Flow Summary

### Video Assistant Flow
```
YouTube URL or File Upload
    → Audio download / conversion (yt-dlp, pydub)
    → 10-minute WAV chunks
    → Transcription (Whisper or Sarvam)
    → Transcript
    → Title + Summary + Action Items + Decisions + Questions (Groq)
    → Chroma vector store + RAG chain (Groq)
    → Session stored in memory → Q&A via /api/video/chat
```

### Multi-Agent Research Flow
```
Research Topic
    → Search Agent (Tavily) → search results
    → Reader Agent (scrape_url) → scraped content
    → Writer Chain (Gemini) → structured report
    → Critic Chain (Gemini) → score + feedback
    → JSON response to frontend
```

---

## Environment Variables

| Variable | Purpose | Required For |
|----------|---------|--------------|
| `GROQ_API_KEY` | Groq API key | Video summarization, extraction, RAG |
| `WHISPER_MODEL` | Whisper model name (default: `small`) | English transcription |
| `SARVAM_API_KEY` | Sarvam AI API key | Hinglish transcription |
| `SARVAM_STT_MODEL` | Sarvam model (default: `saaras:v2.5`) | Hinglish transcription |
| `TAVILY_API_KEY` | Tavily Search API key | Research search agent |
| `GEMINI_API_KEY` | Google Gemini API key | All research agents |
| `FFMPEG_PATH` | FFmpeg binary path (default: `C:\ffmpeg\bin\ffmpeg.exe`) | Audio conversion |
| `FFPROBE_PATH` | FFprobe binary path (default: `C:\ffmpeg\bin\ffprobe.exe`) | Audio probing |

See `.env.example` for a template. The `.env` file is gitignored and must not be committed.
