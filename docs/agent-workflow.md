# Multi-Agent Workflow Documentation

This document details the actual implementation of the multi-agent research system in Cognexa. Every claim below is verified against the source code.

---

## A. Agent Responsibilities

### 1. Search Agent

| Property | Value |
|----------|-------|
| **Name** | Search Agent |
| **File** | `agents/agents.py` — `build_search_agent()` |
| **Type** | LangChain tool-using agent (`create_agent`) |
| **LLM** | `ChatGoogleGenerativeAI(model="gemini-3.5-flash-lite")` |
| **Tool** | `web_search` (Tavily Search API) |
| **Input** | User research topic string |
| **Processing** | Invokes Tavily web search (max 5 results), returns formatted `Title / URL / Snippet` blocks |
| **Output** | Search results text (extracted from `tool_messages` with name `"web_search"`) |
| **Next component** | Reader Agent |

### 2. Reader Agent

| Property | Value |
|----------|-------|
| **Name** | Reader Agent |
| **File** | `agents/agents.py` — `build_reader_agent()` |
| **Type** | LangChain tool-using agent (`create_agent`) |
| **LLM** | `ChatGoogleGenerativeAI(model="gemini-3.5-flash-lite")` |
| **Tool** | `scrape_url` (requests + BeautifulSoup) |
| **Input** | Search results from Search Agent (first 800 chars) + topic |
| **Processing** | Picks most relevant URL from search results, fetches page, strips script/style/nav/footer, returns first 3000 chars of clean text |
| **Output** | Scraped page content (extracted from `tool_messages` with name `"scrape_url"`) |
| **Next component** | Writer Chain |

### 3. Writer Chain

| Property | Value |
|----------|-------|
| **Name** | Writer Chain |
| **File** | `agents/agents.py` — `writer_chain` |
| **Type** | LCEL chain (`prompt | llm | StrOutputParser`) — **not a tool-using agent** |
| **LLM** | `ChatGoogleGenerativeAI(model="gemini-3.5-flash-lite")` |
| **Tool** | None |
| **Input** | Topic + combined research (search results + scraped content) |
| **Processing** | Generates structured report with: Introduction, Key Findings (minimum 3 points), Conclusion, Sources |
| **Output** | Research report text |
| **Next component** | Critic Chain |

### 4. Critic Chain

| Property | Value |
|----------|-------|
| **Name** | Critic Chain |
| **File** | `agents/agents.py` — `critic_chain` |
| **Type** | LCEL chain (`prompt | llm | StrOutputParser`) — **not a tool-using agent** |
| **LLM** | `ChatGoogleGenerativeAI(model="gemini-3.5-flash-lite")` |
| **Tool** | None |
| **Input** | Writer's report |
| **Processing** | Evaluates report and outputs: Score X/10, Strengths, Areas to Improve, One line verdict |
| **Output** | Critic feedback text |
| **Next component** | Returned to Flask route → JSON response to frontend |

**Note:** The Search Agent and Reader Agent are LangChain `create_agent()` instances capable of tool use. The Writer and Critic are LCEL chains that call the LLM directly without tools. All four components share the same Gemini LLM instance.

---

## B. Agent Execution Sequence

The multi-agent research pipeline executes **strictly sequentially**, one step at a time. There is no parallel or concurrent agent execution.

### Step-by-Step Execution

```
┌─────────────────────────────────────────────────────────────────┐
│  Step 1: Search Agent                                           │
│  File: agents/pipeline.py lines 12-27                           │
│  - Builds search agent via build_search_agent()                 │
│  - Invokes agent with: "Find recent, reliable ... about {topic}"│
│  - Extracts Tavily tool messages from result                    │
│  - Stores in state["search_results"]                            │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  Step 2: Reader Agent                                           │
│  File: agents/pipeline.py lines 34-56                           │
│  - Builds reader agent via build_reader_agent()                 │
│  - Invokes agent with search results + topic                    │
│  - Agent picks most relevant URL, calls scrape_url tool         │
│  - Extracts scrape_url tool messages from result                │
│  - Stores in state["scraped_content"]                           │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  Step 3: Writer Chain                                           │
│  File: agents/pipeline.py lines 64-74                           │
│  - Combines search_results + scraped_content into research text │
│  - Invokes writer_chain with topic and research                 │
│  - Stores structured report in state["report"]                  │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  Step 4: Critic Chain                                           │
│  File: agents/pipeline.py lines 82-84                           │
│  - Invokes critic_chain with the report                         │
│  - Stores feedback (score, strengths, weaknesses, verdict)      │
│  - in state["feedback"]                                         │
└─────────────────────────────────────────────────────────────────┘
                              ↓
                    Return state dict to Flask route
```

### Detailed Flow Description

1. **User query enters the system:** The frontend sends a POST request to `/api/research` with JSON body `{"topic": "<research topic>"}`. The topic must be at least 5 characters.

2. **Component receiving the query:** The Flask route `api_research()` in `app.py` receives the request, validates the topic, and calls `run_research_module(topic)` which delegates to `run_research_pipeline(topic)` in `agents/pipeline.py`.

3. **Pipeline initialization:** `run_research_pipeline()` initializes an empty `state = {}` dictionary and executes the four steps sequentially.

4. **Agent execution order:** Search Agent → Reader Agent → Writer Chain → Critic Chain (strictly sequential).

5. **Information collection:** The Search Agent queries Tavily (max 5 results). The Reader Agent scrapes the most relevant URL from those results. Both results are combined and fed to the Writer Chain.

6. **Agent information exchange:** Agents exchange information through the `state` dictionary:
   - Search Agent writes to `state["search_results"]`
   - Reader Agent reads `state["search_results"]` and writes to `state["scraped_content"]`
   - Writer Chain reads both and writes to `state["report"]`
   - Critic Chain reads `state["report"]` and writes to `state["feedback"]`

7. **Critic/reviewer functionality:** The Critic Chain receives the final report and produces a structured evaluation with Score X/10, Strengths, Areas to Improve, and One line verdict. This is a post-generation review, not an iterative improvement loop — the report is not revised based on critic feedback.

8. **Final report generation:** The Writer Chain produces the report before the Critic runs. The critic evaluates but does not modify the report.

9. **Results returned to frontend:** `api_research()` extracts `report`, `feedback`, `search_results`, `scraped_content` from the state, parses sources from search results, and returns JSON:
   ```json
   {
     "ok": true,
     "topic": "...",
     "report": "...",
     "feedback": "...",
     "sources": [{ "title": "...", "url": "..." }],
     "search_results": "...",
     "scraped_content": "..."
   }
   ```

---

## C. Agent Workflow Mermaid Diagram

```mermaid
flowchart TD
    Start([User submits research topic]) --> POST[POST /api/research<br/>JSON: { topic }]
    
    POST --> Validate{Topic >= 5 chars?}
    Validate -->|No| Error400[Return 400: Topic is required / too short]
    Validate -->|Yes| Pipeline[run_research_pipeline(topic)<br/>agents/pipeline.py]
    
    Pipeline --> Step1[Step 1: Search Agent<br/>build_search_agent()<br/>LLM: Gemini gemini-3.5-flash-lite<br/>Tool: web_search (Tavily)]
    
    Step1 --> Tavily[Call Tavily Search API<br/>max_results=5]
    Tavily --> Extract1[Extract tool_messages<br/>name="web_search"]
    Extract1 --> State1[state["search_results"]]
    
    State1 --> Step2[Step 2: Reader Agent<br/>build_reader_agent()<br/>LLM: Gemini gemini-3.5-flash-lite<br/>Tool: scrape_url]
    
    Step2 --> Scrape[scrape_url: fetch URL + BeautifulSoup<br/>strip script/style/nav/footer<br/>first 3000 chars]
    Scrape --> Extract2[Extract tool_messages<br/>name="scrape_url"]
    Extract2 --> State2[state["scraped_content"]]
    
    State2 --> Step3[Step 3: Writer Chain<br/>writer_chain: prompt | llm | StrOutputParser<br/>LLM: Gemini]
    
    Step3 --> Combine[Combine search_results + scraped_content]
    Combine --> Report[Generate structured report<br/>Introduction / Key Findings / Conclusion / Sources]
    Report --> State3[state["report"]]
    
    State3 --> Step4[Step 4: Critic Chain<br/>critic_chain: prompt | llm | StrOutputParser<br/>LLM: Gemini]
    
    Step4 --> Evaluate[Evaluate report:<br/>Score X/10, Strengths,<br/>Areas to Improve, Verdict]
    Evaluate --> State4[state["feedback"]]
    
    State4 --> Return[Return state dict<br/>{ report, feedback, sources,<br/>search_results, scraped_content }]
    
    Return --> JSON[JSON response to frontend<br/>{ ok, topic, report, feedback,<br/>sources, search_results, scraped_content }]
    
    Error400 --> End([End])
    JSON --> End([End])
    
    classDef default fill:#f9f9f9,stroke:#333,stroke-width:2px
    classDef step fill:#e1f5fe,stroke:#0277bd,stroke-width:2px
    classDef tool fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    classDef llm fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    
    class Step1,Step2,Step3,Step4 step
    class Tavily,Scrape tool
    class Pipeline,Combine,Report,Evaluate,Return,JSON llm
```

---

## D. Video Assistant Workflow

The Video Assistant is a separate, independent subsystem from the Multi-Agent Research System. It has its own pipeline with no agent orchestration.

### Pipeline Steps (Sequential)

| Step | Component | File | Operation | Mandatory? |
|------|-----------|------|-----------|------------|
| 1 | Audio Processing | `utils/audio_processor.py` | Download (YouTube via yt-dlp) or convert (local via pydub) to WAV, chunk into 10-minute segments | Yes |
| 2 | Transcription | `core/transcriber.py` | Speech-to-text: Whisper (english) or Sarvam (hinglish) | Yes |
| 3 | Title Generation | `core/summarizer.py` | Groq LLM generates title (max 8 words) from first 2000 chars | Yes |
| 4 | Summarization | `core/summarizer.py` | Map-reduce summarization with Groq LLM | Yes |
| 5 | Action Items | `core/extractor.py` | Groq LLM extracts tasks with owner/deadline | Yes |
| 6 | Key Decisions | `core/extractor.py` | Groq LLM extracts key decisions | Yes |
| 7 | Open Questions | `core/extractor.py` | Groq LLM extracts unresolved questions | Yes |
| 8 | RAG Indexing | `core/rag_engine.py` + `core/vector_store.py` | Chroma vector store + retriever (k=4) for Q&A | Yes (for chat) |

### Transcription Language Options

| Language | Engine | Model | Source |
|----------|--------|-------|--------|
| `english` | Whisper (local) | `small` (configurable via `WHISPER_MODEL`) | Local model file |
| `hinglish` | Sarvam AI (cloud) | `saaras:v2.5` | `https://api.sarvam.ai/speech-to-text-translate` |

**Note:** Sarvam requires `SARVAM_API_KEY` to be set. Whisper requires the model to be downloadable (first run downloads it).

### Video Chat Workflow

```
User asks question
    → POST /api/video/chat
    → Body: { session_id, question }
    → Retrieve rag_chain from video_sessions[session_id] (in-memory)
    → ask_question(rag_chain, question)
    → RAG chain: retriever (k=4) → format_docs → prompt → Groq LLM
    → Answer grounded in transcript context only
    → JSON: { ok, answer }
```

If the answer is not in the transcript, the RAG chain returns: `"I could not find this information in the content."`

---

## E. Actual vs Planned Features

| Feature | Implementation Status | Source File |
|---------|----------------------|-------------|
| YouTube URL video/audio processing | Implemented | `utils/audio_processor.py`, `app.py` |
| Local file video/audio upload | Implemented | `utils/audio_processor.py`, `app.py` |
| English speech-to-text (Whisper) | Implemented | `core/transcriber.py` |
| Hinglish speech-to-text (Sarvam) | Implemented | `core/transcriber.py` |
| Video summarization (map-reduce) | Implemented | `core/summarizer.py` |
| Video title generation | Implemented | `core/summarizer.py` |
| Action item extraction | Implemented | `core/extractor.py` |
| Key decision extraction | Implemented | `core/extractor.py` |
| Open question extraction | Implemented | `core/extractor.py` |
| RAG-based video Q&A | Implemented | `core/rag_engine.py`, `core/vector_store.py`, `app.py` |
| Multi-agent research (Search → Read → Write → Critic) | Implemented | `agents/pipeline.py`, `agents/agents.py` |
| Web search via Tavily | Implemented | `tools/tools.py` |
| URL scraping via BeautifulSoup | Implemented | `tools/tools.py` |
| Critic report scoring (X/10) | Implemented | `agents/agents.py` |
| Cited sources in research report | Implemented | `agents/agents.py`, `app.py` |
| PDF/Document upload and processing | Planned | Not implemented in codebase |
| Multi-language transcription beyond English/Hinglish | Planned | Only English and Hinglish supported |
| Persistent session storage (across server restarts) | Planned | `video_sessions` is in-memory only |
| Iterative report revision based on critic feedback | Planned | Critic evaluates but does not trigger revision |
| Concurrent/parallel agent execution | Planned | Pipeline is strictly sequential |
| Streamlit UI | Listed in requirements | Not used by Flask app (`streamlit` in requirements.txt but not imported) |
| PDF export (reportlab, fpdf2) | Listed in requirements | Not imported or used in source code |

---

## Summary

The multi-agent research system is a **strictly sequential, four-stage pipeline**:

1. **Search Agent** (tool-using, Tavily) → finds web results
2. **Reader Agent** (tool-using, scrape_url) → scrapes top URL
3. **Writer Chain** (direct LLM, Gemini) → writes structured report
4. **Critic Chain** (direct LLM, Gemini) → scores and reviews the report

The Writer and Critic are LCEL chains, not autonomous agents. The critic provides evaluation but does not trigger report revision. All four stages share the same Gemini `gemini-3.5-flash-lite` model.

The Video Assistant is a separate linear pipeline (audio → transcript → title/summary/insights → RAG index) using Groq for LLM tasks and Whisper/Sarvam for transcription.
