/**
 * Cognexa — Shared UI Utilities
 * Handles navigation highlighting, mobile drawer, toasts, clipboard, and step indicators.
 */
(function () {
  'use strict';

  function initNavigation() {
    const currentPage = document.body.dataset.page || 'home';
    document.querySelectorAll('[data-nav]').forEach((link) => {
      link.classList.toggle('active', link.dataset.nav === currentPage);
    });

    const toggleBtn = document.getElementById('navToggle');
    const drawer = document.getElementById('mobileDrawer');
    if (!toggleBtn || !drawer) return;

    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = drawer.classList.toggle('open');
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
    });

    document.addEventListener('click', (e) => {
      if (drawer.classList.contains('open') && !drawer.contains(e.target) && !toggleBtn.contains(e.target)) {
        drawer.classList.remove('open');
        toggleBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  function showToast(message, type = 'info', duration = 2800) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const item = document.createElement('div');
    item.className = `toast toast-${type}`;
    item.textContent = message;
    container.appendChild(item);

    window.setTimeout(() => {
      item.style.opacity = '0';
      item.style.transform = 'translateX(14px)';
      item.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      window.setTimeout(() => item.remove(), 220);
    }, duration);
  }

  async function copyText(text, successMessage = 'Copied to clipboard.') {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMessage, 'success');
    } catch {
      showToast('Copy unavailable in this browser context.', 'error');
    }
  }

  function updatePipelineSteps(container, attrName, activeIndex) {
    if (!container) return;
    const rows = container.querySelectorAll(`[${attrName}]`);
    rows.forEach((row) => {
      const idx = Number(row.getAttribute(attrName));
      const stateEl = row.querySelector('.step-state');
      row.classList.remove('pending', 'active', 'done');

      if (idx < activeIndex) {
        row.classList.add('done');
        if (stateEl) stateEl.textContent = 'Done';
      } else if (idx === activeIndex) {
        row.classList.add('active');
        if (stateEl) stateEl.textContent = 'Running';
      } else {
        row.classList.add('pending');
        if (stateEl) stateEl.textContent = 'Pending';
      }
    });
  }

  window.Cognexa = {
    showToast,
    copyText,
    updatePipelineSteps
  };

  document.addEventListener('DOMContentLoaded', initNavigation);
})();
