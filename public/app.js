(() => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const elements = {
    chatArea: $('#chatArea'),
    emptyState: $('#emptyState'),
    input: $('#input'),
    sendBtn: $('#sendBtn'),
    newChatBtn: $('#newChatBtn'),
    clearHistoryBtn: $('#clearHistoryBtn'),
    historyList: $('#historyList'),
    chatTitle: $('#chatTitle'),
    menuBtn: $('#menuBtn'),
    sidebar: $('.sidebar'),
    themeBtn: $('#themeBtn'),
    soundBtn: $('#soundBtn'),
    toast: $('#toast'),
    attachBtn: $('#attachBtn'),
    fileInput: $('#fileInput'),
    fileList: $('#fileList'),
  };

  const uid = () => {
    try {
      if (crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch {}
    return 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  };

  let toastTimer = null;
  function showToast(text) {
    elements.toast.textContent = text;
    elements.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elements.toast.classList.remove('show'), 2400);
  }

  window.onerror = (msg, src, line) => {
    showToast('Xatolik: ' + msg + ' (qator ' + line + ')');
  };

  const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- Xavfsiz localStorage ---------- */
  const store = {
    get sessions() {
      try { return JSON.parse(localStorage.getItem('nebula_sessions') || '{}'); }
      catch { return {}; }
    },
    set sessions(v) {
      try { localStorage.setItem('nebula_sessions', JSON.stringify(v)); } catch {}
    },
    get sessionId() {
      try { return localStorage.getItem('nebula_session_id'); } catch { return null; }
    },
    set sessionId(v) {
      try { localStorage.setItem('nebula_session_id', v); } catch {}
    },
  };

  const state = {
    messages: [],
    busy: false,
    currentId: null,
  };

  let audioCtx = null;
  let soundOn = localStorage.getItem('nebula_sound') !== 'off';

  function tick() {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1900, now);
      osc.frequency.exponentialRampToValueAtTime(1100, now + 0.025);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } catch {}
  }

  /* ---------- Fayllar ---------- */
  const pendingFiles = [];

  function fmtSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function renderFileChips() {
    elements.fileList.innerHTML = '';
    pendingFiles.forEach((f, i) => {
      const chip = document.createElement('div');
      chip.className = 'file-chip';
      const icon = f.type.startsWith('image/') ? '🖼' : '📄';
      chip.innerHTML = `<span class="fc-icon">${icon}</span><span class="fc-name">${escapeHtml(f.name)}</span><span class="fc-size">${fmtSize(f.size)}</span><button class="fc-remove" title="O\'chirish">✕</button>`;
      chip.querySelector('.fc-remove').onclick = () => {
        pendingFiles.splice(i, 1);
        renderFileChips();
      };
      elements.fileList.appendChild(chip);
    });
  }

  function clearFiles() {
    pendingFiles.length = 0;
    renderFileChips();
  }

  /* ---------- Markdown (marked bo'lmasa oddiy matn) ---------- */
  const hasMarked = typeof marked !== 'undefined';
  const hasHljs = typeof hljs !== 'undefined';

  if (hasMarked) {
    marked.setOptions({ breaks: true, gfm: true });
  }

  function escapeMd(text) {
    return escapeHtml(text).replace(/\n/g, '<br>');
  }

  function renderMarkdown(text) {
    const el = document.createElement('div');
    el.className = 'md';
    if (!hasMarked) {
      el.innerHTML = escapeMd(text);
      return el;
    }
    try {
      el.innerHTML = marked.parse(text);
    } catch {
      el.innerHTML = escapeMd(text);
    }
    el.querySelectorAll('pre').forEach((pre) => {
      const code = pre.querySelector('code');
      const lang = (code && code.className.match(/language-(\w+)/) || [])[1] || 'code';
      const bar = document.createElement('div');
      bar.className = 'code-bar';
      bar.innerHTML = `<span>${escapeHtml(lang)}</span><button class="code-copy">Kopyalash</button>`;
      bar.querySelector('.code-copy').onclick = () => {
        navigator.clipboard?.writeText(pre.innerText.replace(/\n$/, '')).then(() => showToast('Kod nusxalandi'));
      };
      pre.prepend(bar);
    });
    return el;
  }

  /* ---------- Messages ---------- */
  function addMessage(role, text) {
    elements.emptyState.classList.add('hidden');
    const msg = document.createElement('div');
    msg.className = `msg ${role}`;
    msg.dataset.id = uid();
    msg._text = text;

    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    avatar.textContent = role === 'user' ? '👤' : '✦';

    const body = document.createElement('div');
    body.className = 'msg-body';

    const bubble = document.createElement('div');
    bubble.className = 'bubble';

    if (role === 'user') {
      bubble.textContent = text;
    } else {
      bubble.appendChild(renderMarkdown(text));
    }

    body.appendChild(bubble);

    if (role === 'bot') {
      const copy = document.createElement('button');
      copy.className = 'bot-copy';
      copy.textContent = '📋 Nusxa olish';
      copy.onclick = () => navigator.clipboard?.writeText(msg._text).then(() => showToast('Javob nusxalandi'));
      body.appendChild(copy);
    }

    msg.appendChild(avatar);
    msg.appendChild(body);
    elements.chatArea.appendChild(msg);
    scrollBottom();
    return msg;
  }

  function updateBotText(msgEl, fullText) {
    msgEl._text = fullText;
    const md = msgEl.querySelector('.md');
    if (md) {
      let html;
      if (hasMarked) {
        try { html = marked.parse(fullText); }
        catch { html = escapeMd(fullText); }
      } else {
        html = escapeMd(fullText);
      }
      md.innerHTML = html;
      md.querySelectorAll('pre').forEach((pre) => {
        const code = pre.querySelector('code');
        const lang = (code && code.className.match(/language-(\w+)/) || [])[1] || 'code';
        const bar = document.createElement('div');
        bar.className = 'code-bar';
        bar.innerHTML = `<span>${escapeHtml(lang)}</span><button class="code-copy">Kopyalash</button>`;
        bar.querySelector('.code-copy').onclick = () => {
          navigator.clipboard?.writeText(pre.innerText.replace(/\n$/, '')).then(() => showToast('Kod nusxalandi'));
        };
        pre.prepend(bar);
      });
    }
  }

  function showThinking() {
    const marker = document.createElement('div');
    marker.className = 'msg bot';
    marker.id = 'thinkingMsg';
    marker.innerHTML = `<div class="msg-avatar">✦</div><div class="msg-body"><div class="bubble"><div class="thinking"><span></span><span></span><span></span></div></div></div>`;
    elements.chatArea.appendChild(marker);
    scrollBottom();
  }

  function hideThinking() {
    $('#thinkingMsg')?.remove();
  }

  function scrollBottom() {
    elements.chatArea.scrollTop = elements.chatArea.scrollHeight;
  }

  /* ---------- API ---------- */
  async function send(message) {
    if (state.busy || !message.trim()) return;

    state.busy = true;
    elements.sendBtn.disabled = true;
    elements.input.disabled = true;

    let botEl = null;
    let fullText = '';
    let hasError = false;

    try {
      let userText = message.trim();
      if (pendingFiles.length) {
        userText += '\n\n📎 Fayllar: ' + pendingFiles.map((f) => f.name).join(', ');
      }
      addMessage('user', userText);
      state.messages.push({ role: 'user', content: userText });
      saveCurrent();
      showThinking();

      const fd = new FormData();
      fd.append('message', message.trim());
      fd.append('sessionId', store.sessionId || '');
      pendingFiles.forEach((f) => fd.append('files', f, f.name));

      const res = await fetch('/api/chat', {
        method: 'POST',
        body: fd,
      });

      hideThinking();

      if (!res.ok || !res.headers.get('content-type')?.includes('text/event-stream')) {
        let data = {};
        try { data = await res.json(); } catch {}
        hasError = true;
        botEl = addMessage('bot', data.error || 'Serverda xatolik yuz berdi (kod: ' + res.status + ')');
      } else {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let replied = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split('\n\n');
          buffer = parts.pop();

          for (const part of parts) {
            if (!part.startsWith('data: ')) continue;
            let data;
            try { data = JSON.parse(part.slice(6)); } catch { continue; }

            if (data.type === 'delta') {
              replied = true;
              fullText += data.content;
              if (!botEl) botEl = addMessage('bot', fullText);
              else updateBotText(botEl, fullText);
              scrollBottom();
            } else if (data.type === 'done') {
              if (botEl && fullText) {
                state.messages.push({ role: 'assistant', content: fullText });
                store.sessionId = data.sessionId;
                state.currentId = data.sessionId;
                addHistory(data.sessionId, state.messages);
              }
              replied = true;
            } else if (data.type === 'error') {
              hasError = true;
              botEl = addMessage('bot', data.message);
              replied = true;
            }
          }
        }

        if (!hasError && !replied) {
          hasError = true;
          addMessage('bot', 'Javob kelmadi. Qaytadan urinib ko\'ring.');
        }
      }
    } catch (err) {
      hideThinking();
      hasError = true;
      addMessage('bot', 'Server bilan bog\'lanishda xatolik: ' + err.message);
    }

    if (!hasError && botEl && !state.messages.some((m) => m.role === 'assistant' && m.content === botEl._text)) {
      state.messages.push({ role: 'assistant', content: botEl._text });
    }

    try {
      elements.input.value = '';
      elements.input.style.height = 'auto';
    } catch {}
    state.busy = false;
    elements.sendBtn.disabled = false;
    elements.input.disabled = false;
    elements.input.focus();
    clearFiles();
  }

  /* ---------- History ---------- */
  function saveCurrent() {
    if (!state.currentId) return;
    const s = store.sessions;
    s[state.currentId] = {
      title: state.messages.find((m) => m.role === 'user')?.content?.slice(0, 46) || 'Yangi chat',
      messages: state.messages,
    };
    store.sessions = s;
    renderHistory(state.currentId);
  }

  function addHistory(id, messages) {
    const s = store.sessions;
    s[id] = {
      title: messages.find((m) => m.role === 'user')?.content?.slice(0, 46) || 'Yangi chat',
      messages,
    };
    store.sessions = s;
    renderHistory(id);
  }

  function renderHistory(activeId) {
    try {
      const s = store.sessions;
      elements.historyList.innerHTML = '';
      Object.entries(s).reverse().forEach(([id, ses]) => {
        const item = document.createElement('div');
        item.className = 'history-item' + (id === activeId ? ' active' : '');
        item.textContent = ses.title;
        item.onclick = () => loadSession(id);
        elements.historyList.appendChild(item);
      });
    } catch {}
  }

  function loadSession(id) {
    const s = store.sessions[id];
    if (!s) return;
    store.sessionId = id;
    state.currentId = id;
    state.messages = JSON.parse(JSON.stringify(s.messages || []));
    elements.chatArea.innerHTML = '';
    elements.emptyState.classList.add('hidden');
    state.messages.forEach((m) => addMessage(m.role || 'user', m.content || ''));
    elements.chatTitle.textContent = s.title;
    renderHistory(id);
    if (window.innerWidth <= 820) elements.sidebar.classList.add('hidden-sm');
  }

  function newChat() {
    store.sessionId = null;
    state.currentId = null;
    state.messages = [];
    elements.chatArea.innerHTML = '';
    elements.emptyState.classList.remove('hidden');
    elements.chatTitle.textContent = 'Yangi chat';
    elements.input.value = '';
    clearFiles();
    elements.input.focus();
  }

  /* ---------- Events ---------- */
  elements.sendBtn.onclick = () => {
    tick();
    send(elements.input.value);
  };
  elements.input.addEventListener('keydown', (e) => {
    tick();
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(elements.input.value);
    }
  });
  elements.input.addEventListener('input', () => {
    elements.input.style.height = 'auto';
    elements.input.style.height = Math.min(elements.input.scrollHeight, 160) + 'px';
  });

  elements.newChatBtn.onclick = newChat;
  elements.clearHistoryBtn.onclick = () => {
    if (!confirm('Barcha chatlar o\'chirilsinmi?')) return;
    store.sessions = {};
    renderHistory();
    newChat();
    showToast('Barcha tarix o\'chirildi');
  };

  elements.attachBtn.onclick = () => elements.fileInput.click();
  elements.fileInput.onchange = () => {
    for (const f of elements.fileInput.files) {
      if (f.size > 15 * 1024 * 1024) {
        showToast('⚠️ ' + f.name + ' — 15MB dan katta, o\'tkazib yuborildi');
        continue;
      }
      pendingFiles.push(f);
    }
    elements.fileInput.value = '';
    renderFileChips();
  };

  elements.menuBtn.onclick = () => elements.sidebar.classList.toggle('hidden-sm');

  elements.themeBtn.onclick = () => {
    document.documentElement.classList.toggle('light');
    elements.themeBtn.textContent = document.documentElement.classList.contains('light') ? '◉' : '◐';
  };

  elements.soundBtn.onclick = () => {
    soundOn = !soundOn;
    localStorage.setItem('nebula_sound', soundOn ? 'on' : 'off');
    elements.soundBtn.textContent = soundOn ? '🔊' : '🔇';
    elements.soundBtn.title = soundOn ? 'Ovozni o\'chirish' : 'Ovozni yoqish';
    if (soundOn) tick();
  };

  $$('.suggestion').forEach((b) => {
    b.onclick = () => {
      const text = b.textContent;
      elements.input.value = text;
      send(text);
    };
  });

  /* ---------- Init ---------- */
  async function init() {
    elements.soundBtn.textContent = soundOn ? '🔊' : '🔇';
    elements.soundBtn.title = soundOn ? 'Ovozni o\'chirish' : 'Ovozni yoqish';

    const params = new URLSearchParams(window.location.search);
    const autoTest = params.get('test');

    const s = store.sessions;
    const lastId = Object.keys(s).pop();
    if (lastId) {
      loadSession(lastId);
    } else {
      renderHistory();
    }

    if (autoTest) {
      setTimeout(() => send(autoTest), 1500);
    }
  }

  init();
})();