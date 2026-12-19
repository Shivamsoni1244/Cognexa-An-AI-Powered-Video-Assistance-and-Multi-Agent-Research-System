# 🧠 Cognexa – AI-Powered Video Intelligence & Multi-Agent Research Platform

> Less noise. More intelligence. Turn long-form video into searchable knowledge and research questions into structured, cited reports.

Cognexa is an AI-powered web platform that combines two workspaces: an **AI Video Assistant** and a **Multi-Agent Research System**. It helps users process YouTube videos and local audio/video files, generate useful insights, ask questions grounded in video transcripts, and conduct structured web research through specialized AI agents.

---

## ✨ Key Features

### 🎥 AI Video Assistant
- Submit a YouTube URL or upload a local audio/video file.
- Transcribe content in English or Hinglish.
- Generate an AI-powered summary.
- Extract action items, key decisions, and open questions when present.
- Ask follow-up questions about analyzed content using transcript-based Retrieval-Augmented Generation (RAG).

### 🤖 Multi-Agent Research
- Enter a research topic or question.
- Run a four-stage workflow: Searching → Reading → Writing → Reviewing.
- Search the web for relevant references using Tavily.
- Extract and synthesize information into a structured report.
- Evaluate the report with a Critic Agent, including feedback and a score.

---

## 📸 Application Screenshots

### 🏠 Cognexa Overview
The landing page introduces Cognexa and its two main workspaces.

![Cognexa Overview](docs/screenshots/01-overview.png)

### 🎥 AI Video Assistant
Submit a YouTube URL or upload a local video/audio file, then select the transcription language.

![AI Video Assistant](docs/screenshots/02-video-assistant.png)

### ⚙️ Video Processing Pipeline
Follow the processing stages, from audio processing and speech transcription to summary extraction and RAG indexing.

![Video Processing Pipeline](docs/screenshots/03-video-processing-pipeline.png)

### 💬 Video Insights and RAG-Based Chat
Explore the generated summary, action items, key decisions, and open questions. Ask follow-up questions through the video Q&A interface.

![Video Results and Chat](docs/screenshots/04-video-results-and-chat.png)

### 🔎 Multi-Agent Research Workspace
Enter a research topic and initiate the four-stage research workflow.

![Multi-Agent Research Workspace](docs/screenshots/05-research-workspace.png)

### 📑 Research Report and Critic Evaluation
View the generated report alongside the Critic Agent's evaluation, score, strengths, and improvement suggestions.

![Research Report and Critic Evaluation](docs/screenshots/06-research-report-and-critic.png)

### 🔗 Research Sources and Reviewer Verdict
Review the references used in the report, inspect the reviewer verdict, and access report actions.

![Research Sources and Reviewer Verdict](docs/screenshots/07-research-sources-and-verdict.png)

---

## 🏗️ System Architecture

Cognexa has two main processing workflows within a Flask web application.

```mermaid
flowchart TD
    U[User] --> W[Flask Web Application]
    W --> V[AI Video Assistant]
    W --> R[Multi-Agent Research]

    subgraph Video Intelligence
        V --> A[Audio Extraction and Processing]
        A --> T[Whisper / Sarvam Transcription]
        T --> S[Summary and Insight Extraction]
        T --> C[Chunking and Embeddings]
        C --> DB[(ChromaDB)]
        DB --> Q[Retriever and RAG Chat]
        S --> L[Groq LLM]
        Q --> L
    end

    subgraph Research Intelligence
        R --> SA[Search Agent]
        SA --> RA[Reader Agent]
        RA --> WA[Writer Chain]
        WA --> CA[Critic Chain]
        SA --> TS[Tavily Search]
        RA --> WS[Web Page Extraction]
        WA --> GM[Google Gemini]
        CA --> GM
    end

    L --> VO[Video Insights and Answers]
    CA --> RO[Research Report and Evaluation]
```

### Video Assistant workflow

1. **Input:** Accept a YouTube URL or local audio/video file.
2. **Audio processing:** Extract and prepare audio for transcription.
3. **Speech transcription:** Generate a transcript in the selected language using the configured transcription provider.
4. **Summary and extraction:** Generate a summary and identify action items, decisions, and open questions when available.
5. **RAG indexing:** Split transcript text into chunks, generate embeddings, and store them in ChromaDB.
6. **Video Q&A:** Retrieve relevant transcript chunks and use them to answer user questions.

### Multi-Agent Research workflow

1. **Searching Agent:** Searches the web for relevant information and references.
2. **Reading Agent:** Reads and extracts useful context from selected pages.
3. **Writing Chain:** Synthesizes findings into a structured research report.
4. **Critic Chain:** Reviews the report and provides an evaluation with feedback.

---

## 🧰 Technology Stack

| Category | Technologies |
|---|---|
| Language | Python |
| Backend | Flask |
| Frontend | HTML, CSS, JavaScript, Jinja2 |
| LLM orchestration | LangChain |
| Language models | Groq, Google Gemini |
| Speech transcription | OpenAI Whisper, Sarvam AI |
| Vector database | ChromaDB |
| Embeddings | Hugging Face Sentence Transformers |
| Web search | Tavily Search API |
| Web extraction | BeautifulSoup |
| Audio/video utilities | yt-dlp, Pydub, FFmpeg |
| Configuration | python-dotenv |

### AI services

| Service | Role |
|---|---|
| Groq | Video summaries, insight extraction, and transcript-grounded Q&A |
| Google Gemini | Research generation and Critic evaluation |
| OpenAI Whisper | Speech transcription |
| Sarvam AI | Hinglish speech transcription |
| Tavily | Web search for research |

*The available providers and model names depend on the project's current configuration and API access.*

---

## 📂 Project Structure

```text
Cognexa/
├── agents/
│   ├── agents.py
│   └── pipeline.py
├── core/
│   ├── extractor.py
│   ├── rag_engine.py
│   ├── summarizer.py
│   ├── transcriber.py
│   └── vector_store.py
├── tools/
│   └── tools.py
├── utils/
│   └── audio_processor.py
├── templates/
│   ├── base.html
│   ├── index.html
│   ├── research.html
│   ├── video_assistant.html
│   └── components/
├── static/
│   ├── assets/
│   ├── css/
│   └── js/
├── docs/
│   └── screenshots/
├── downloads/
├── vector_db/
├── app.py
├── requirements.txt
├── .env.example
├── .gitignore
└── README.md
```

*Adjust this tree to match the exact files and folders in your checked-out repository.*

---

## ⚙️ Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/Shivamsoni1244/Cognexa-An-AI-Powered-Video-Assistance-and-Multi-Agent-Research-System.git
cd Cognexa-An-AI-Powered-Video-Assistance-and-Multi-Agent-Research-System
```

### 2. Create and activate a virtual environment

**Windows**

```bash
python -m venv .venv
.venv\Scripts\activate
```

**macOS / Linux**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Install FFmpeg

Install FFmpeg and ensure `ffmpeg` and `ffprobe` are available on your system PATH. Audio/video processing may fail if these executables cannot be found.

### 5. Configure environment variables

Create a `.env` file in the project root. Add the keys required by the providers enabled in your configuration.

```env
GROQ_API_KEY=your_groq_api_key
GEMINI_API_KEY=your_gemini_api_key
TAVILY_API_KEY=your_tavily_api_key
SARVAM_API_KEY=your_sarvam_api_key

# Optional: set these if your application configuration uses them
WHISPER_MODEL=small
FFMPEG_PATH=
FFPROBE_PATH=
```

Do not commit your real `.env` file or expose API keys in screenshots, source code, or public logs. Keep `.env` in `.gitignore`.

### 6. Run the application

Use the project's configured entry point:

```bash
python app.py
```

Then open the local URL printed by Flask in your terminal. If the app uses the default Flask port, it is typically:

```text
http://127.0.0.1:5000/
```

---

## 🧪 Example Use Cases

- **Learning:** Summarize lectures, tutorials, and educational videos.
- **Meetings:** Extract decisions and action items from recordings.
- **Research:** Explore a topic and generate a structured report with references.
- **Knowledge retrieval:** Ask questions about a processed video's transcript.
- **Technical exploration:** Investigate concepts and synthesize information from web sources.

---

## 🔮 Future Enhancements

Potential areas for further development:

- Export research reports and video insights to PDF or DOCX.
- Add persistent user accounts and saved workspaces.
- Support more transcription languages.
- Add stronger source validation and citation verification.
- Enable iterative report refinement based on Critic feedback.
- Add support for additional document formats.

---

## 👨‍💻 Developer

**Shivam Soni**

- GitHub: [@Shivamsoni1244](https://github.com/Shivamsoni1244)
- Repository: [Cognexa – AI-Powered Video Assistance and Multi-Agent Research System](https://github.com/Shivamsoni1244/Cognexa-An-AI-Powered-Video-Assistance-and-Multi-Agent-Research-System)

---

## 📜 License

Add a `LICENSE` file to the repository to specify the terms under which others may use, modify, and distribute this project.

---

⭐ If you find Cognexa interesting, consider starring the repository!

**Built with Python, Generative AI, RAG, and Multi-Agent Intelligence.**
