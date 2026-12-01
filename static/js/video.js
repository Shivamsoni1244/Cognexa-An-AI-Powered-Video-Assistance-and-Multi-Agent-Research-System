/**
 * Cognexa — Video Assistant Workspace
 * Manages YouTube URL / file input, English & Hinglish language selection,
 * pipeline progress, structured outputs, and the integrated video-only chatbot.
 * Backend: POST /api/video/analyze  and  POST /api/video/chat
 */
(function () {
  'use strict';

  const DEFAULT_SUBTITLE =
    'Provide a YouTube URL or upload a local video or audio file to generate structured insights and ask follow-up questions.';

  const VIDEO_STAGES = [
    {
      title: 'Audio processing',
      detail: 'Downloading media stream and segmenting audio into clean transcription chunks.',
      pct: 25
    },
    {
      title: 'Speech transcription',
      detail: 'Running speech-to-text across audio segments in the selected language.',
      pct: 50
    },
    {
      title: 'Summary & extraction',
      detail: 'Extracting executive summary, action items, key decisions, and open questions.',
      pct: 75
    },
    {
      title: 'RAG indexing ready',
      detail: 'Preparing transcript embeddings for Video Q&A.',
      pct: 100
    }
  ];

  const state = {
    language: 'English',
    selectedFile: null,
    analyzed: false,
    currentResult: null,
    sessionId: null,
    timerId: null,
    pollTimerId: null
  };

  // ── Real API helpers ─────────────────────────────────────────────────

  async function fetchVideoAnalyze(source, language) {
    const res = await fetch('/api/video/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, language }),
    });
    const json = await res.json();
    if (!json.ok) {
      throw new Error(json.error || 'Video analysis failed.');
    }
    return json;
  }

  async function fetchVideoChat(sessionId, question) {
    const res = await fetch('/api/video/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, question }),
    });
    const json = await res.json();
    if (!json.ok) {
      throw new Error(json.error || 'Chat request failed.');
    }
    return json;
  }

  function formatListItems(text) {
    if (!text) return ['No items found.'];
    return text
      .split(/\n(?=\d+\.|[-•])/)
      .map((line) => line.trim())
      .filter(Boolean)
    .map((line) => line.replace(/^\d+\.\s*/, '').replace(/^[-•]\s*/, ''));
  }

  function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // DOM references
  const els = {
    pageTitle: document.getElementById('videoPageTitle'),
    pageSubtitle: document.getElementById('videoPageSubtitle'),
    newAnalysisBtn: document.getElementById('newAnalysisBtn'),
    inputState: document.getElementById('videoInputState'),
    processingState: document.getElementById('videoProcessingState'),
    resultsState: document.getElementById('videoResultsState'),
    urlInput: document.getElementById('youtubeUrlInput'),
    dropzone: document.getElementById('videoDropzone'),
    fileInput: document.getElementById('videoFileInput'),
    browseFileBtn: document.getElementById('browseFileBtn'),
    selectedFilePill: document.getElementById('selectedFilePill'),
    selectedFileName: document.getElementById('selectedFileName'),
    clearFileBtn: document.getElementById('clearFileBtn'),
    errorBanner: document.getElementById('videoErrorBanner'),
    errorMessage: document.getElementById('videoErrorMessage'),
    dismissErrorBtn: document.getElementById('dismissVideoErrorBtn'),
    languageToggle: document.getElementById('languageToggle'),
    analyzeBtn: document.getElementById('analyzeVideoBtn'),
    procHeadline: document.getElementById('videoProcHeadline'),
    procSource: document.getElementById('videoProcSource'),
    progressBar: document.getElementById('videoProgressBar'),
    progressLabel: document.getElementById('videoProgressLabel'),
    progressPct: document.getElementById('videoProgressPct'),
    cancelProcBtn: document.getElementById('cancelVideoProcBtn'),
    pipelineSteps: document.getElementById('videoPipelineSteps'),
    chatContainer: document.getElementById('videoChatContainer'),
    introColumn: document.getElementById('introColumn'),
    uploadColumn: document.getElementById('uploadColumn'),
    resultLangBadge: document.getElementById('resultLangBadge'),
    resultDurationBadge: document.getElementById('resultDurationBadge'),
    summaryText: document.getElementById('videoSummaryText'),
    actionItemsCount: document.getElementById('actionItemsCount'),
    actionItems: document.getElementById('videoActionItems'),
    decisionsList: document.getElementById('videoDecisionsList'),
    questionsList: document.getElementById('videoQuestionsList'),
    transcriptList: document.getElementById('videoTranscriptList'),
    copySummaryBtn: document.getElementById('copySummaryBtn'),
    copyTranscriptBtn: document.getElementById('copyTranscriptBtn'),
    chatSubtitle: document.getElementById('chatSubtitle'),
    chatMessages: document.getElementById('chatMessages'),
    chatForm: document.getElementById('chatForm'),
    chatInput: document.getElementById('chatInput'),
    chatPrompts: document.getElementById('chatPrompts'),
    clearChatBtn: document.getElementById('clearChatBtn')
  };

  if (!els.inputState) return;

  function showError(message) {
    els.errorMessage.textContent = message;
    els.errorBanner.classList.remove('hidden');
  }

  function hideError() {
    els.errorBanner.classList.add('hidden');
  }

  function setSelectedFile(file) {
    if (!file) {
      state.selectedFile = null;
      els.selectedFilePill.classList.add('hidden');
      els.selectedFileName.textContent = '';
      els.fileInput.value = '';
      return;
    }

    const isMedia =
      file.type.startsWith('video/') ||
      file.type.startsWith('audio/') ||
      /\.(mp4|mov|mkv|avi|webm|wav|mp3|m4a)$/i.test(file.name);

    if (!isMedia) {
      showError('Unsupported file format. Please choose an MP4, MOV, MKV, WAV, or MP3 file.');
      return;
    }

    hideError();
    state.selectedFile = file;
    els.selectedFileName.textContent = file.name;
    els.selectedFilePill.classList.remove('hidden');
  }

  function isValidYouTubeUrl(value) {
    return /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/|live\/)|youtu\.be\/)[\w-]+/i.test(value);
  }

  function switchView(view) {
    els.introColumn.classList.toggle('hidden', view !== 'input');
    els.uploadColumn.classList.toggle('hidden', view !== 'input');
    els.processingState.classList.toggle('hidden', view !== 'processing');
    els.resultsState.classList.toggle('hidden', view !== 'results');

    els.newAnalysisBtn.classList.toggle('hidden', view !== 'results');
  }

  async function startAnalysis() {
    hideError();
    const urlValue = els.urlInput.value.trim();

    if (!state.selectedFile && !urlValue) {
      showError('Enter a YouTube URL or upload a local video or audio file.');
      return;
    }

    if (!state.selectedFile && !isValidYouTubeUrl(urlValue)) {
      showError('Please enter a valid YouTube URL (youtube.com or youtu.be) or upload a media file.');
      return;
    }

    const sourceLabel = state.selectedFile ? `File: ${state.selectedFile.name}` : `Source: ${urlValue}`;
    els.procSource.textContent = `${sourceLabel} · ${state.language}`;
    els.pageTitle.textContent = 'Processing media pipeline';
    els.pageSubtitle.textContent = 'Running audio extraction, transcription, insight generation, and transcript indexing.';
    els.chatSubtitle.textContent = 'Indexing transcript...';

    switchView('processing');
    state.analyzed = false;

    // Clear previous chat context for a fresh analysis.
    resetChatMessages();
    els.chatSubtitle.textContent = 'Waiting for analyzed video';

    // Reset progress to 0% and mark all stages pending.
    els.progressBar.style.width = '0%';
    els.progressLabel.textContent = `Stage 1 of ${VIDEO_STAGES.length}`;
    els.progressPct.textContent = '0%';
    els.procHeadline.textContent = VIDEO_STAGES[0].title;
    window.Cognexa.updatePipelineSteps(els.pipelineSteps, 'data-vstep', 0);

    window.clearInterval(state.timerId);
    window.clearInterval(state.pollTimerId);

    try {
      let sessionId;
      if (state.selectedFile) {
        // Send the actual uploaded file via FormData (not just the filename string).
        const formData = new FormData();
        formData.append('file', state.selectedFile);
        formData.append('language', state.language);
        const res = await fetch('/api/video/analyze', {
          method: 'POST',
          body: formData,
        });
        const json = await res.json();
        if (!json.ok) {
          throw new Error(json.error || 'Video analysis failed.');
        }
        sessionId = json.session_id;
      } else {
        const json = await fetchVideoAnalyze(urlValue, state.language);
        if (!json.ok) {
          throw new Error(json.error || 'Video analysis failed.');
        }
        sessionId = json.session_id;
      }

      state.sessionId = sessionId;
      startProgressPolling(sessionId);
    } catch (err) {
      showError(err.message || 'Video analysis failed. Please try again.');
      switchView('input');
      window.Cognexa.showToast('Video analysis failed.', 'error');
    }
  }

  function startProgressPolling(sessionId) {
    const pollInterval = 1000;

    function updateFromProgress(data) {
      const progress = data.progress || 0;
      const status = data.status || 'processing';

      // Determine which stage corresponds to the current progress.
      let stageIndex = 0;
      if (progress >= 100) stageIndex = 4;
      else if (progress >= 75) stageIndex = 3;
      else if (progress >= 50) stageIndex = 2;
      else if (progress >= 25) stageIndex = 1;

      const stage = VIDEO_STAGES[Math.min(stageIndex, VIDEO_STAGES.length - 1)];
      els.progressBar.style.width = `${progress}%`;
      els.progressPct.textContent = `${progress}%`;
      els.progressLabel.textContent = `Stage ${Math.min(stageIndex + 1, VIDEO_STAGES.length)} of ${VIDEO_STAGES.length}`;
      els.procHeadline.textContent = stage.title;
      window.Cognexa.updatePipelineSteps(els.pipelineSteps, 'data-vstep', stageIndex);

      if (status === 'complete') {
        window.clearInterval(state.pollTimerId);
        state.pollTimerId = null;
        renderResults(data.result);
      } else if (status === 'error') {
        window.clearInterval(state.pollTimerId);
        state.pollTimerId = null;
        showError(data.error || 'Video analysis failed.');
        switchView('input');
        window.Cognexa.showToast('Video analysis failed.', 'error');
      }
    }

    // Fetch initial progress immediately.
    fetchProgress(sessionId).then(updateFromProgress).catch(() => {});

    state.pollTimerId = window.setInterval(() => {
      fetchProgress(sessionId)
        .then(updateFromProgress)
        .catch(() => {});
    }, pollInterval);
  }

  async function fetchProgress(sessionId) {
    const res = await fetch(`/api/video/progress/${encodeURIComponent(sessionId)}`);
    const json = await res.json();
    if (!json.ok) {
      throw new Error(json.error || 'Progress check failed.');
    }
    return json;
  }

  function renderResults(result) {
    const displayTitle = state.selectedFile
      ? state.selectedFile.name.replace(/\.[^.]+$/, '')
      : result.title;

    state.analyzed = true;
    state.sessionId = result.session_id;
    state.currentResult = {
      ...result,
      title: displayTitle,
    };

    els.pageTitle.textContent = displayTitle;
    els.pageSubtitle.textContent = 'Structured summary, extracted insights, timestamped transcript, and interactive video Q&A.';
    els.resultLangBadge.textContent = result.language || state.language;
    els.resultDurationBadge.textContent = result.duration || '--:--';
    els.summaryText.textContent = result.summary || '(No summary returned.)';

    // Action Items
    const actionItems = formatListItems(result.action_items);
    els.actionItemsCount.textContent = `${actionItems.length} items`;
    els.actionItems.innerHTML = actionItems
      .map(
        (item, idx) => `
        <div class="action-row" data-action-idx="${idx}" role="checkbox" aria-checked="false" tabindex="0">
          <div class="action-check"></div>
          <span class="action-text">${escapeHtml(item)}</span>
        </div>`
      )
      .join('');

    // Decisions & Questions
    const decisions = formatListItems(result.key_decisions);
    const questions = formatListItems(result.open_questions);
    els.decisionsList.innerHTML = decisions
      .map((item) => `<li><span class="bullet-dot"></span><span>${escapeHtml(item)}</span></li>`)
      .join('');

    els.questionsList.innerHTML = questions
      .map((item) => `<li><span class="bullet-dot"></span><span>${escapeHtml(item)}</span></li>`)
      .join('');

    // Transcript (render as plain text since backend returns a string, not timestamped array)
    const transcriptText = result.transcript || '';
    els.transcriptList.innerHTML = transcriptText
      ? `<div class="transcript-line"><span class="transcript-ts">Full transcript</span><span class="transcript-copy">${escapeHtml(transcriptText)}</span></div>`
      : '<div class="transcript-line"><span class="transcript-ts">—</span><span class="transcript-copy">No transcript available.</span></div>';

    switchView('results');
    resetChatMessages();
    els.chatContainer.classList.remove('hidden');
    els.chatSubtitle.textContent = `Ready · ${state.language}`;
    appendChatMessage(
      'bot',
      `Analysis complete for "${displayTitle}" (${state.language}). Ask anything about the transcript, action items, or decisions.`
    );
    window.Cognexa.showToast('Video analysis complete.', 'success');
  }

  function resetWorkspace() {
    window.clearInterval(state.timerId);
    window.clearInterval(state.pollTimerId);
    state.pollTimerId = null;
    state.analyzed = false;
    state.currentResult = null;
    state.sessionId = null;
    els.urlInput.value = '';
    setSelectedFile(null);
    hideError();
    els.pageTitle.textContent = 'Every conversation, distilled to clarity.';
    els.pageSubtitle.textContent = DEFAULT_SUBTITLE;
    els.chatSubtitle.textContent = 'Waiting for analyzed video';
    resetChatMessages();
    els.chatContainer.classList.add('hidden');
    switchView('input');
  }

  // ── Integrated Video Chatbot ──
  function appendChatMessage(role, text) {
    const msg = document.createElement('div');
    msg.className = `chat-msg ${role}`;
    if (role === 'bot') {
      msg.innerHTML = `<div class="chat-msg-role">Cognexa Assistant</div>${text}`;
    } else {
      msg.textContent = text;
    }
    els.chatMessages.appendChild(msg);
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  }

  function resetChatMessages() {
    els.chatMessages.innerHTML = `
      <div class="chat-msg bot">
        <div class="chat-msg-role">Cognexa Assistant</div>
        Analyze a YouTube URL or upload an audio/video file to ask questions grounded in the transcript.
      </div>`;
  }

  async function submitChatQuestion(question) {
    const trimmed = question.trim();
    if (!trimmed) return;

    if (!state.sessionId || !state.analyzed) {
      appendChatMessage('bot', 'No video is currently analyzed. Submit a YouTube URL or upload a media file first so I can answer from its transcript.');
      return;
    }

    appendChatMessage('user', trimmed);
    els.chatInput.value = '';

    const typing = document.createElement('div');
    typing.className = 'chat-msg bot';
    typing.innerHTML = '<div class="typing-dots"><span></span><span></span><span></span></div>';
    els.chatMessages.appendChild(typing);
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;

    try {
      const json = await fetchVideoChat(state.sessionId, trimmed);
      typing.remove();
      appendChatMessage('bot', json.answer || 'No answer returned.');
    } catch (err) {
      typing.remove();
      appendChatMessage('bot', err.message || 'Chat request failed. Please try again.');
    }
  }

  // ── Event Bindings ──
  els.languageToggle.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-lang]');
    if (!chip) return;
    els.languageToggle.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    state.language = chip.dataset.lang;
  });

  // ── Feature Card Interactions ──
  document.querySelectorAll('.feature-item').forEach((item) => {
    item.addEventListener('click', () => {
      const isActive = item.classList.contains('active');

      // Close all feature items
      document.querySelectorAll('.feature-item').forEach((i) => {
        i.classList.remove('active');
        const detail = i.querySelector('.feature-detail');
        if (detail) detail.classList.add('hidden');
      });

      // Open clicked item if it wasn't already active
      if (!isActive) {
        item.classList.add('active');
        const detail = item.querySelector('.feature-detail');
        if (detail) detail.classList.remove('hidden');
      }
    });
  });

  els.browseFileBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    els.fileInput.click();
  });

  els.dropzone.addEventListener('click', () => els.fileInput.click());
  els.dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.fileInput.click();
    }
  });

  els.dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.dropzone.classList.add('drag-over');
  });

  els.dropzone.addEventListener('dragleave', () => {
    els.dropzone.classList.remove('drag-over');
  });

  els.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.dropzone.classList.remove('drag-over');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setSelectedFile(e.dataTransfer.files[0]);
    }
  });

  els.fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  });

  els.clearFileBtn.addEventListener('click', () => setSelectedFile(null));
  els.dismissErrorBtn.addEventListener('click', hideError);
  els.analyzeBtn.addEventListener('click', startAnalysis);
  els.cancelProcBtn.addEventListener('click', resetWorkspace);
  els.newAnalysisBtn.addEventListener('click', resetWorkspace);

  els.actionItems.addEventListener('click', (e) => {
    const row = e.target.closest('.action-row');
    if (!row) return;
    const isDone = row.classList.toggle('done');
    row.setAttribute('aria-checked', String(isDone));
    const check = row.querySelector('.action-check');
    check.innerHTML = isDone
      ? '<svg class="svg-ico" viewBox="0 0 12 12" style="width:10px;height:10px;stroke:#fff;stroke-width:2.2"><path d="M2 6.2L4.8 9 10 3"/></svg>'
      : '';
  });

  els.copySummaryBtn.addEventListener('click', () => {
    window.Cognexa.copyText(els.summaryText.textContent, 'Summary copied.');
  });

  els.copyTranscriptBtn.addEventListener('click', () => {
    if (!state.currentResult) return;
    const full = state.currentResult.transcript.map((l) => `[${l.time}] ${l.text}`).join('\n');
    window.Cognexa.copyText(full, 'Transcript copied.');
  });

  els.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitChatQuestion(els.chatInput.value);
  });

  els.chatPrompts.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-prompt]');
    if (!chip) return;
    submitChatQuestion(chip.dataset.prompt);
  });

  els.clearChatBtn.addEventListener('click', () => {
    resetChatMessages();
    window.Cognexa.showToast('Chat cleared.', 'info');
  });
})();
