/**
 * Cognexa — Multi-Agent Research Workspace (Frontend UI Simulation)
 * Independent from Video Assistant. Manages topic input, 4-stage pipeline progress,
 * structured final report, sources, and critic evaluation.
 */
(function () {
  'use strict';

  const DEFAULT_SUBTITLE =
    'Four specialized agents search, read, draft, and review to deliver a verified report on any topic.';

  const RESEARCH_STAGES = [
    {
      headline: 'Searching web sources',
      pct: 25,
      agent: 'Searcher Agent',
      log: 'Querying search indices for recent primary documentation and technical benchmarks.'
    },
    {
      headline: 'Reading primary documents',
      pct: 50,
      agent: 'Reader Agent',
      log: 'Extracting factual claims, metrics, and structural context from top-ranked URLs.'
    },
    {
      headline: 'Writing structured report',
      pct: 75,
      agent: 'Writer Agent',
      log: 'Synthesizing retrieved evidence into Executive Summary, Key Findings, Analysis, and Outlook.'
    },
    {
      headline: 'Reviewing report quality',
      pct: 100,
      agent: 'Critic Agent',
      log: 'Evaluating source grounding, factual balance, clarity, and citation coverage.'
    }
  ];

  const state = {
    topic: '',
    timerId: null,
    pollTimerId: null,
    sessionId: null
  };

  const els = {
    pageTitle: document.getElementById('researchPageTitle'),
    pageSubtitle: document.getElementById('researchPageSubtitle'),
    newResearchBtn: document.getElementById('newResearchBtn'),
    inputState: document.getElementById('researchInputState'),
    progressState: document.getElementById('researchProgressState'),
    resultsState: document.getElementById('researchResultsState'),
    topicInput: document.getElementById('researchTopicInput'),
    errorBanner: document.getElementById('researchErrorBanner'),
    errorMessage: document.getElementById('researchErrorMessage'),
    dismissErrorBtn: document.getElementById('dismissResearchErrorBtn'),
    startBtn: document.getElementById('startResearchBtn'),
    procTitle: document.getElementById('researchProcTitle'),
    procTopic: document.getElementById('researchProcTopic'),
    progressBar: document.getElementById('researchProgressBar'),
    progressLabel: document.getElementById('researchProgressLabel'),
    progressPct: document.getElementById('researchProgressPct'),
    cancelBtn: document.getElementById('cancelResearchBtn'),
    pipelineSteps: document.getElementById('researchPipelineSteps'),
    agentLog: document.getElementById('researchAgentLog'),
    sourcesCountBadge: document.getElementById('sourcesCountBadge'),
    sourcesHeaderCount: document.getElementById('sourcesHeaderCount'),
    criticScoreBadge: document.getElementById('criticScoreBadge'),
    execSummary: document.getElementById('reportExecSummary'),
    keyFindings: document.getElementById('reportKeyFindings'),
    analysis: document.getElementById('reportAnalysis'),
    conclusion: document.getElementById('reportConclusion'),
    sourcesList: document.getElementById('researchSourcesList'),
    criticScoreValue: document.getElementById('criticScoreValue'),
    criticVerdictBadge: document.getElementById('criticVerdictBadge'),
    criticBars: document.getElementById('criticBars'),
    criticStrengths: document.getElementById('criticStrengths'),
    criticWeaknesses: document.getElementById('criticWeaknesses'),
    criticVerdictNote: document.getElementById('criticVerdictNote'),
    resetFromResultBtn: document.getElementById('resetResearchFromResultBtn'),
    copyReportBtn: document.getElementById('copyReportBtn'),
    printReportBtn: document.getElementById('printReportBtn')
  };

  if (!els.inputState) return;

  function showError(message) {
    els.errorMessage.textContent = message;
    els.errorBanner.classList.remove('hidden');
  }

  function hideError() {
    els.errorBanner.classList.add('hidden');
  }

  function switchView(view) {
    els.inputState.classList.toggle('hidden', view !== 'input');
    els.progressState.classList.toggle('hidden', view !== 'progress');
    els.resultsState.classList.toggle('hidden', view !== 'results');
    els.newResearchBtn.classList.toggle('hidden', view !== 'results');
  }

  // ── Real pipeline helpers ───────────────────────────────────────────────

  async function fetchResearch(topic) {
    const res = await fetch('/api/research', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic }),
    });
    const json = await res.json();
    if (!json.ok) {
      throw new Error(json.error || 'Research request failed.');
    }
    return json;
  }

  function splitReportSections(text) {
    const sections = { introduction: '', findings: '', analysis: '', conclusion: '', sources: '' };
    if (!text) return sections;

    const lines = text.split('\n');
    let current = 'introduction';
    let buf = [];

    const flush = () => {
      const joined = buf.join('\n').trim();
      if (joined) {
        sections[current] = sections[current]
          ? sections[current] + '\n\n' + joined
          : joined;
      }
      buf = [];
    };

    const headingRe = /^(#{1,6}\s*)?(\d+\.\s*)?(introduction|key findings|conclusion|sources|executive summary|detailed analysis|outlook)\b[:\s]*/i;

    for (const raw of lines) {
      const m = raw.match(headingRe);
      if (m) {
        flush();
        const key = m[3].toLowerCase();
        if (key === 'key findings') current = 'findings';
        else if (key === 'conclusion') current = 'conclusion';
        else if (key === 'sources') current = 'sources';
        else if (key === 'detailed analysis' || key === 'outlook') current = 'analysis';
        else current = 'introduction';
        continue;
      }
      buf.push(raw);
    }
    flush();

    // Fallback: if no recognised headings, treat whole text as the analysis/intro.
    if (!sections.introduction && !sections.findings && !sections.conclusion) {
      sections.introduction = text.trim();
    }
    return sections;
  }

  function parseCriticFeedback(text) {
    const out = {
      score: null,
      verdict: '',
      strengths: [],
      weaknesses: [],
      note: '',
    };
    if (!text) return out;

    const scoreM = text.match(/Score:\s*([\d.]+)\s*\/\s*10/i);
    if (scoreM) out.score = scoreM[1];

    const verdictM = text.match(/One line verdict:\s*([\s\S]*?)(?:\n|$)/i);
    if (verdictM) out.verdict = verdictM[1].trim();

    const strengthsBlock = text.match(/Strengths:\s*([\s\S]*?)(?=Areas to Improve:|One line verdict:|$)/i);
    if (strengthsBlock && strengthsBlock[1]) {
      out.strengths = strengthsBlock[1]
        .split(/\n- /)
        .map((s) => s.replace(/^-/, '').trim())
        .filter(Boolean);
    }

    const weaknessesBlock = text.match(/Areas to Improve:\s*([\s\S]*?)(?=One line verdict:|$)/i);
    if (weaknessesBlock && weaknessesBlock[1]) {
      out.weaknesses = weaknessesBlock[1]
        .split(/\n- /)
        .map((s) => s.replace(/^-/, '').trim())
        .filter(Boolean);
    }

    if (!out.note && out.verdict) out.note = out.verdict;
    return out;
  }

  function appendAgentLog(agent, text) {
    const item = document.createElement('div');
    item.className = 'agent-log-item';
    item.innerHTML = `<strong>${agent}</strong><span>${text}</span>`;
    els.agentLog.appendChild(item);
  }

  async function startResearch() {
    hideError();
    const topic = els.topicInput.value.trim();

    if (topic.length < 5) {
      showError('Enter a specific research topic (at least 5 characters) to start the pipeline.');
      return;
    }

    state.topic = topic;
    els.procTopic.textContent = topic;
    els.pageTitle.textContent = 'Running multi-agent research';
    els.pageSubtitle.textContent = `Investigating: ${topic}`;

    switchView('progress');
    window.clearInterval(state.timerId);
    window.clearInterval(state.pollTimerId);

    // Reset progress to 0% and mark all stages pending.
    els.progressBar.style.width = '0%';
    els.progressLabel.textContent = `Step 1 of ${RESEARCH_STAGES.length}`;
    els.progressPct.textContent = '0%';
    els.procTitle.textContent = RESEARCH_STAGES[0].headline;
    window.Cognexa.updatePipelineSteps(els.pipelineSteps, 'data-rstep', 0);

    try {
      const json = await fetchResearch(topic);
      if (!json.ok) {
        throw new Error(json.error || 'Research request failed.');
      }
      state.sessionId = json.session_id;
      startProgressPolling(json.session_id);
    } catch (err) {
      showError(err.message || 'Research failed. Please try again.');
      switchView('input');
      window.Cognexa.showToast('Research failed.', 'error');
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

      const stage = RESEARCH_STAGES[Math.min(stageIndex, RESEARCH_STAGES.length - 1)];
      els.progressBar.style.width = `${progress}%`;
      els.progressPct.textContent = `${progress}%`;
      els.progressLabel.textContent = `Step ${Math.min(stageIndex + 1, RESEARCH_STAGES.length)} of ${RESEARCH_STAGES.length}`;
      els.procTitle.textContent = stage.headline;
      window.Cognexa.updatePipelineSteps(els.pipelineSteps, 'data-rstep', stageIndex);

      if (status === 'complete') {
        window.clearInterval(state.pollTimerId);
        state.pollTimerId = null;
        renderReport(data.result);
      } else if (status === 'error') {
        window.clearInterval(state.pollTimerId);
        state.pollTimerId = null;
        showError(data.error || 'Research failed.');
        switchView('input');
        window.Cognexa.showToast('Research failed.', 'error');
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
    const res = await fetch(`/api/research/progress/${encodeURIComponent(sessionId)}`);
    const json = await res.json();
    if (!json.ok) {
      throw new Error(json.error || 'Progress check failed.');
    }
    return json;
  }

  function renderReport(result) {
    const reportText = result.report || '';
    const feedback = result.feedback || '';
    const sources = result.sources || [];
    const sections = splitReportSections(reportText);
    const critic = parseCriticFeedback(feedback);

    els.pageTitle.textContent = state.topic;
    els.pageSubtitle.textContent = 'Synthesized by Searcher, Reader, Writer, and Critic agents.';

    els.sourcesCountBadge.textContent = `${sources.length} Sources`;
    els.sourcesHeaderCount.textContent = `${sources.length} References`;
    els.criticScoreBadge.textContent = critic.score ? `Score ${critic.score} / 10` : 'Score - / 10';

    els.execSummary.textContent = sections.introduction || '(No introduction section returned.)';
    els.keyFindings.innerHTML = sections.findings
      ? sections.findings.split(/\n(?=-|\•|\d\.)/).filter(Boolean).map((f) => `<li>${f.replace(/^[-\•\d\.\s]*/, '').trim()}</li>`).join('')
      : '<li>Key findings were not returned in a structured list.</li>';
    els.analysis.textContent = sections.analysis || sections.introduction || '(No analysis returned.)';
    els.conclusion.textContent = sections.conclusion || '(No conclusion returned.)';

    els.sourcesList.innerHTML = sources
      .map(
        (src, i) => `
        <div class="source-row">
          <span class="source-index">${i + 1}</span>
          <div>
            <div class="source-title">${escapeHtml(src.title)}</div>
            ${src.url ? `<div class="source-domain">${escapeHtml(src.url)}</div>` : ''}
          </div>
        </div>`
      )
      .join('');

    const verdictLabel = critic.verdict || (critic.score ? (Number(critic.score) >= 7 ? 'Approved' : 'Review') : 'Pending');
    els.criticVerdictBadge.textContent = verdictLabel;
    els.criticScoreValue.innerHTML = `${critic.score || '-'}<span> / 10</span>`;

    const metrics = [
      { label: 'Accuracy', value: critic.score || '-', pct: critic.score ? Math.min(100, Number(critic.score) * 10) : 0 },
      { label: 'Depth', value: '-', pct: 0 },
      { label: 'Citations', value: '-', pct: 0 },
      { label: 'Clarity', value: '-', pct: 0 }
    ];
    els.criticBars.innerHTML = metrics
      .map(
        (m) => `
        <div class="critic-bar-item">
          <span class="critic-bar-label">${m.label}</span>
          <div class="progress-track"><div class="progress-fill" style="width:${m.pct}%"></div></div>
          <span class="critic-bar-num">${m.value}</span>
        </div>`
      )
      .join('');

    els.criticStrengths.innerHTML = (critic.strengths && critic.strengths.length)
      ? critic.strengths.map((s) => `<li>${escapeHtml(s)}</li>`).join('')
      : '<li>No strengths returned.</li>';
    els.criticWeaknesses.innerHTML = (critic.weaknesses && critic.weaknesses.length)
      ? critic.weaknesses.map((w) => `<li>${escapeHtml(w)}</li>`).join('')
      : '<li>No improvement areas returned.</li>';
    els.criticVerdictNote.textContent = critic.note || critic.verdict || 'Critic evaluation complete.';

    switchView('results');
    window.Cognexa.showToast('Research report ready.', 'success');
  }

  function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function resetResearch() {
    window.clearInterval(state.timerId);
    window.clearInterval(state.pollTimerId);
    state.pollTimerId = null;
    state.sessionId = null;
    state.topic = '';
    els.topicInput.value = '';
    hideError();
    els.pageTitle.textContent = 'One question. A deep, cited synthesis.';
    els.pageSubtitle.textContent = DEFAULT_SUBTITLE;
    switchView('input');
  }

  // ── Event Bindings ──
  els.startBtn.addEventListener('click', startResearch);
  els.dismissErrorBtn.addEventListener('click', hideError);
  els.cancelBtn.addEventListener('click', resetResearch);
  els.newResearchBtn.addEventListener('click', resetResearch);
  els.resetFromResultBtn.addEventListener('click', resetResearch);

  document.querySelectorAll('[data-topic]').forEach((btn) => {
    btn.addEventListener('click', () => {
      els.topicInput.value = btn.dataset.topic;
      hideError();
      els.topicInput.focus();
    });
  });

  els.copyReportBtn.addEventListener('click', () => {
    const findings = Array.from(els.keyFindings.querySelectorAll('li'))
      .map((li) => `- ${li.textContent}`)
      .join('\n');
    const text = [
      `# ${state.topic}`,
      '',
      '## Executive Summary',
      els.execSummary.textContent,
      '',
      '## Key Findings',
      findings,
      '',
      '## Detailed Analysis',
      els.analysis.textContent,
      '',
      '## Conclusions & Outlook',
      els.conclusion.textContent
    ].join('\n');

    window.Cognexa.copyText(text, 'Report copied.');
  });

  els.printReportBtn.addEventListener('click', () => window.print());
})();
