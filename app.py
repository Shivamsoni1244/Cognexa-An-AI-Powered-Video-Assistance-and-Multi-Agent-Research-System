import os
import re
import sys
import threading
from dotenv import load_dotenv
load_dotenv()

# Ensure UTF-8 stdout so the research pipeline's print() calls (which may emit
# non-cp1252 characters such as µ on Windows consoles) do not crash the server.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from flask import Flask, render_template, request, jsonify

# ── Multi-Agent Research modules ──────────────────────────────────────────────
from agents.pipeline import run_research_pipeline


def run_research_module(topic: str) -> dict:
    """Multi-Agent Research System: search -> scrape -> write -> critic."""
    return run_research_pipeline(topic)


def _extract_sources(search_results: str) -> list:
    """Pull {title, url} pairs from the Tavily search-result text."""
    sources = []
    if not search_results:
        return sources
    for block in search_results.split("\n----\n"):
        title = None
        url = None
        for line in block.splitlines():
            line = line.strip()
            if line.lower().startswith("title:"):
                title = line[len("title:"):].strip()
            elif line.lower().startswith("url:"):
                url = line[len("url:"):].strip()
        if title or url:
            sources.append({"title": title or "Untitled source", "url": url or ""})
    return sources


# ── Flask application ─────────────────────────────────────────────────────────
app = Flask(
    __name__,
    template_folder=os.path.join(os.path.dirname(os.path.abspath(__file__)), "templates"),
    static_folder=os.path.join(os.path.dirname(os.path.abspath(__file__)), "static"),
)

app.config["JSONIFY_PRETTYPRINT_REGULAR"] = False


@app.route("/")
def index():
    """Serve the Cognexa landing page."""
    return render_template("index.html")


@app.route("/research")
def research():
    """Serve the Multi-Agent Research workspace."""
    return render_template("research.html")


@app.route("/video")
def video():
    """Serve the AI Video Assistant workspace.

    Frontend UI is served here. Backend video pipeline is powered by
    POST /api/video/analyze and POST /api/video/chat (Phase 2).
    """
    return render_template("video_assistant.html")


@app.route("/api/research", methods=["POST"])
def api_research():
    """Run the multi-agent research pipeline for a given topic.

    Request body (JSON): { "topic": "<research topic>" }
    Returns immediately: { ok: true, session_id, progress: 0 }
    Poll GET /api/research/progress/<session_id> for progress updates and final result.
    """
    import uuid

    data = request.get_json(silent=True) or {}
    topic = (data.get("topic") or "").strip()

    if not topic:
        return jsonify({"ok": False, "error": "Topic is required."}), 400
    if len(topic) < 5:
        return jsonify(
            {"ok": False, "error": "Enter a specific research topic (at least 5 characters)."}
        ), 400

    session_id = str(uuid.uuid4())
    video_sessions[session_id] = {
        "progress": 0,
        "status": "processing",
        "result": None,
        "error": None,
        "topic": topic,
    }

    thread = threading.Thread(
        target=_run_research_pipeline_async,
        args=(session_id, topic),
        daemon=True,
    )
    thread.start()

    return jsonify({
        "ok": True,
        "session_id": session_id,
        "progress": 0,
    })


def _run_research_pipeline_async(session_id: str, topic: str) -> None:
    """Run the research pipeline in a background thread with progress tracking.

    Updates video_sessions[session_id]["progress"] after each agent stage completes.
    On failure, sets status to "error" with the exception message.
    """
    def on_progress(progress: int) -> None:
        video_sessions[session_id]["progress"] = progress

    try:
        state = run_research_pipeline(topic, progress_callback=on_progress)

        report = state.get("report", "") or ""
        feedback = state.get("feedback", "") or ""
        search_results = state.get("search_results", "") or ""
        scraped_content = state.get("scraped_content", "") or ""

        result = {
            "ok": True,
            "topic": topic,
            "report": report,
            "feedback": feedback,
            "sources": _extract_sources(search_results),
            "search_results": search_results,
            "scraped_content": scraped_content,
        }

        video_sessions[session_id]["result"] = result
        video_sessions[session_id]["status"] = "complete"
        video_sessions[session_id]["progress"] = 100

    except Exception as exc:  # noqa: BLE001
        video_sessions[session_id]["status"] = "error"
        video_sessions[session_id]["error"] = str(exc)


@app.route("/api/research/progress/<session_id>", methods=["GET"])
def api_research_progress(session_id):
    """Return the current processing progress for a research session.

    Response: { ok: true, progress: 0-100, status: "processing"|"complete"|"error",
                error: null|str, result: null|object }
    """
    session = video_sessions.get(session_id)
    if not session:
        return jsonify({"ok": False, "error": "Session not found."}), 404

    return jsonify({
        "ok": True,
        "progress": session.get("progress", 0),
        "status": session.get("status", "processing"),
        "error": session.get("error"),
        "result": session.get("result"),
    })


# ── AI Video Assistant routes (Phase 2) ─────────────────────────────────────────
#
# Video assistant imports are LAZY (inside route handlers) because:
#   1. utils.audio_processor has a module-level side-effect (line 27) that
#      downloads a YouTube video on import — must not run at Flask startup.
#   2. Heavy optional deps (whisper, torch, chromadb, sentence-transformers, …)
#      should only be loaded when a user actually triggers video analysis.
#
# No Phase 1 research code is touched below. Video routes use distinct URL
# paths (/api/video/*) so they cannot collide with /api/research.

# In-memory store for RAG chains keyed by session id.
# Each entry: { "rag_chain": <LangChain runnable>, "transcript": str, "title": str }
video_sessions: dict = {}


def _import_video_modules():
    """Lazy-import video assistant modules (called only inside route handlers)."""
    from utils.audio_processor import process_input
    from core.transcriber import transcribe_all
    from core.summarizer import summarize, generate_title
    from core.extractor import (
        extract_action_items,
        extract_key_decisions,
        extract_questions,
    )
    from core.rag_engine import build_rag_chain
    return {
        "process_input": process_input,
        "transcribe_all": transcribe_all,
        "summarize": summarize,
        "generate_title": generate_title,
        "extract_action_items": extract_action_items,
        "extract_key_decisions": extract_key_decisions,
        "extract_questions": extract_questions,
        "build_rag_chain": build_rag_chain,
    }


@app.route("/api/video/analyze", methods=["POST"])
def api_video_analyze():
    """Run the AI Video Assistant pipeline for a YouTube URL or local media file.

    Accepts either:
      - JSON body: { "source": "<youtube url>", "language": "english" | "hinglish" }
      - Multipart form-data: file=<uploaded file>, language=<lang>
    Returns immediately: { ok: true, session_id, progress: 0 }
    Poll GET /api/video/progress/<session_id> for progress updates and final result.
    """
    import uuid
    import os
    from werkzeug.utils import secure_filename

    session_id = str(uuid.uuid4())
    source = None
    language = "english"

    # Determine request type: multipart (file upload) vs JSON (YouTube URL).
    if request.content_type and request.content_type.startswith("multipart/form-data"):
        if "file" not in request.files:
            return jsonify({"ok": False, "error": "No file part in request."}), 400
        file = request.files["file"]
        if file.filename == "":
            return jsonify({"ok": False, "error": "No file selected."}), 400
        language = (request.form.get("language") or "english").strip().lower()
        if language not in ("english", "hinglish"):
            language = "english"

        # Validate file extension.
        allowed_extensions = {".mp4", ".mov", ".mkv", ".avi", ".webm", ".wav", ".mp3", ".m4a"}
        _, ext = os.path.splitext(file.filename.lower())
        if ext not in allowed_extensions:
            return jsonify(
                {"ok": False, "error": f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(allowed_extensions))}."}
            ), 400

        # Generate a unique filename to prevent collisions.
        import uuid as _uuid
        base = secure_filename(os.path.splitext(file.filename)[0]) or "upload"
        unique_name = f"{base}_{_uuid.uuid4().hex[:8]}{ext}"
        source = os.path.join("downloads", unique_name)
        file.save(source)

        # Verify the saved file exists and has non-zero size.
        if not os.path.exists(source) or os.path.getsize(source) == 0:
            return jsonify({"ok": False, "error": "Failed to save uploaded file."}), 500

        # Use absolute path so the audio processor can locate the file.
        source = os.path.abspath(source)
    else:
        data = request.get_json(silent=True) or {}
        source = (data.get("source") or "").strip()
        language = (data.get("language") or "english").strip().lower()

        if not source:
            return jsonify({"ok": False, "error": "Source (YouTube URL or file path) is required."}), 400
        if language not in ("english", "hinglish"):
            language = "english"

    # Initialize session with progress tracking before starting background work.
    video_sessions[session_id] = {
        "progress": 0,
        "status": "processing",
        "result": None,
        "error": None,
        "rag_chain": None,
        "transcript": None,
        "title": None,
    }

    # Start background processing thread.
    thread = threading.Thread(
        target=_process_video_pipeline,
        args=(session_id, source, language),
        daemon=True,
    )
    thread.start()

    return jsonify({
        "ok": True,
        "session_id": session_id,
        "progress": 0,
    })


def _process_video_pipeline(session_id: str, source: str, language: str) -> None:
    """Run the four-stage video processing pipeline in a background thread.

    Updates video_sessions[session_id]["progress"] after each stage completes.
    On failure, sets status to "error" with the exception message.
    """
    try:
        mods = _import_video_modules()
        process_input = mods["process_input"]
        transcribe_all = mods["transcribe_all"]
        summarize = mods["summarize"]
        generate_title = mods["generate_title"]
        extract_action_items = mods["extract_action_items"]
        extract_key_decisions = mods["extract_key_decisions"]
        extract_questions = mods["extract_questions"]
        build_rag_chain = mods["build_rag_chain"]

        # Stage 1: audio -> chunks
        chunks = process_input(source)
        video_sessions[session_id]["progress"] = 25

        # Stage 2: chunks -> transcript
        transcript = transcribe_all(chunks, language=language)
        video_sessions[session_id]["progress"] = 50

        # Stage 3: title + summary + insights
        title = generate_title(transcript)
        summary = summarize(transcript)
        action_items = extract_action_items(transcript)
        key_decisions = extract_key_decisions(transcript)
        open_questions = extract_questions(transcript)
        video_sessions[session_id]["progress"] = 75

        # Stage 4: build RAG chain for chat
        rag_chain = build_rag_chain(transcript, collection_name=session_id)
        video_sessions[session_id]["progress"] = 100

        # Derive a rough duration from transcript length (chars ~ words, / ~130 wpm)
        duration_secs = max(1, int(len(transcript.split()) / 130 * 60))
        minutes = duration_secs // 60
        seconds = duration_secs % 60
        duration = f"{minutes}:{seconds:02d}"

        result = {
            "ok": True,
            "session_id": session_id,
            "title": title or "Untitled Video",
            "transcript": transcript,
            "summary": summary,
            "duration": duration,
            "language": language,
            "action_items": action_items,
            "key_decisions": key_decisions,
            "open_questions": open_questions,
        }

        # Store for subsequent chat requests and final result retrieval.
        video_sessions[session_id]["rag_chain"] = rag_chain
        video_sessions[session_id]["transcript"] = transcript
        video_sessions[session_id]["title"] = title
        video_sessions[session_id]["result"] = result
        video_sessions[session_id]["status"] = "complete"

    except Exception as exc:  # noqa: BLE001
        video_sessions[session_id]["status"] = "error"
        video_sessions[session_id]["error"] = str(exc)


@app.route("/api/video/progress/<session_id>", methods=["GET"])
def api_video_progress(session_id):
    """Return the current processing progress for a video analysis session.

    Response: { ok: true, progress: 0-100, status: "processing"|"complete"|"error",
                error: null|str, result: null|object }
    """
    session = video_sessions.get(session_id)
    if not session:
        return jsonify({"ok": False, "error": "Session not found."}), 404

    return jsonify({
        "ok": True,
        "progress": session.get("progress", 0),
        "status": session.get("status", "processing"),
        "error": session.get("error"),
        "result": session.get("result"),
    })


@app.route("/api/video/chat", methods=["POST"])
def api_video_chat():
    """Answer a question using the stored RAG chain for a video session.

    Request body (JSON): { "session_id": "<from /api/video/analyze>",
                           "question": "<user question>" }
    Returns: { ok: true, answer }
    """
    data = request.get_json(silent=True) or {}
    session_id = (data.get("session_id") or "").strip()
    question = (data.get("question") or "").strip()

    if not session_id:
        return jsonify({"ok": False, "error": "session_id is required."}), 400
    if not question:
        return jsonify({"ok": False, "error": "question is required."}), 400

    session = video_sessions.get(session_id)
    if not session:
        return jsonify({"ok": False, "error": "Session not found. Analyze a video first."}), 404

    try:
        from core.rag_engine import ask_question

        answer = ask_question(session["rag_chain"], question)
        return jsonify({"ok": True, "answer": answer})

    except Exception as exc:  # noqa: BLE001
        return jsonify({"ok": False, "error": str(exc)}), 500


# ── CLI entrypoints (preserved from original app.py) ──────────────────────────

def _research_cli():
    topic = input("\n Enter a research topic : ").strip()
    run_research_module(topic)


def main():
    print("Cognexa - Combined Application (Flask server)")
    print(" Run: flask run  or  python app.py")
    print(" UI:   http://localhost:5000/  -> Landing page")
    print("       http://localhost:5000/research  -> Multi-Agent Research")
    print("       http://localhost:5000/video     -> AI Video Assistant")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
