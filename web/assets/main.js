// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/* CoMemor Waitlist Modal & Direct Page Controller — main.js (v2.1.0)
   Handles both #wlDialog (home) and inline #wlCard (/waitlist) while keeping Cloudflare Worker payload parity. */
(function () {
  'use strict';

  const WAITLIST_CONFIG = {
    endpoint: '/api/waitlist',
    userGroup: 'team-cloud-waitlist',
    source: 'comemor-waitlist'
  };

  const HOST_SNIPPETS = {
    'Cursor': '{\n  "mcpServers": {\n    "comemor": {\n      "command": "npx",\n      "args": ["-y", "comemor@1.1.5"],\n      "cwd": "${workspaceFolder}"\n    }\n  }\n}',
    'Claude Code': 'claude mcp add --transport stdio comemor -- npx -y comemor@1.1.5',
    'Claude Desktop': '{\n  "mcpServers": {\n    "comemor": {\n      "command": "npx",\n      "args": ["-y", "comemor@1.1.5"],\n      "cwd": "/absolute/path/to/your/repo"\n    }\n  }\n}',
    'VS Code / Copilot': 'npx -y comemor@1.1.5  # Add under .vscode/mcp.json -> servers.comemor',
    'Windsurf': 'npx -y comemor@1.1.5  # Add under ~/.codeium/windsurf/mcp_config.json',
    'Google Antigravity': 'npx -y comemor@1.1.5  # Add under ~/.gemini/antigravity/mcp_config.json',
    'Other MCP Client': 'npx -y comemor@1.1.5'
  };

  const $ = id => document.getElementById(id);
  const dlg = $('wlDialog');
  const form = $('wlForm');
  const card = $('wlCard');
  const submit = $('wlSubmit');
  const status = $('wlStatus');
  if (!form || !card || !submit || !status) return;

  const fields = {
    firstName: { el: $('wlFirstName'), err: $('wlFirstNameErr') },
    lastName: { el: $('wlLastName'), err: $('wlLastNameErr') },
    email: { el: $('wlEmail'), err: $('wlEmailErr') },
    teamSize: { el: $('wlTeam'), err: $('wlTeamErr') },
    primaryHost: { el: $('wlHost'), err: $('wlHostErr') }
  };

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasNative = dlg && typeof dlg.showModal === 'function';
  let lastTrigger = null;
  let busy = false;

  function applyQueryPrefill() {
    const params = new URLSearchParams(window.location.search);
    const ts = params.get('teamSize');
    const host = params.get('host');
    if (ts && fields.teamSize.el) {
      const opt = Array.from(fields.teamSize.el.options).find(o => o.value === ts);
      if (opt) fields.teamSize.el.value = ts;
    }
    if (host && fields.primaryHost.el) {
      const opt = Array.from(fields.primaryHost.el.options).find(o => o.value === host);
      if (opt) fields.primaryHost.el.value = host;
    }
  }
  applyQueryPrefill();

  function focusFirstField() {
    const first = fields.firstName.el || fields.email.el;
    if (first && first.focus) first.focus();
  }

  function open(trigger) {
    lastTrigger = trigger || null;
    if (trigger && trigger.dataset && trigger.dataset.teamSize && fields.teamSize.el) {
      const opt = Array.from(fields.teamSize.el.options).find(o => o.value === trigger.dataset.teamSize);
      if (opt) fields.teamSize.el.value = trigger.dataset.teamSize;
    }
    if (dlg) {
      if (hasNative) {
        if (!dlg.open) dlg.showModal();
      } else {
        dlg.setAttribute('open', '');
        dlg.classList.add('wl-fallback');
      }
      document.body.classList.add('wl-open');
    }
    setTimeout(focusFirstField, 35);
  }

  function close() {
    if (dlg) {
      if (hasNative) {
        if (dlg.open) dlg.close();
      } else {
        dlg.removeAttribute('open');
        dlg.classList.remove('wl-fallback');
      }
      document.body.classList.remove('wl-open');
      if (lastTrigger && lastTrigger.focus) lastTrigger.focus();
    } else {
      card.classList.remove('done');
      setStatus('');
      focusFirstField();
    }
  }

  if (dlg) {
    document.querySelectorAll('[data-wl-open]').forEach(el => {
      el.addEventListener('click', e => {
        e.preventDefault();
        open(el);
      });
    });
    const closeBtn = $('wlClose');
    if (closeBtn) closeBtn.addEventListener('click', close);
    dlg.addEventListener('close', () => document.body.classList.remove('wl-open'));
    dlg.addEventListener('click', e => {
      if (e.target === dlg || e.target === $('wlShell')) close();
    });
    if (!hasNative) {
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && dlg.hasAttribute('open')) close();
      });
    }
  } else {
    setTimeout(focusFirstField, 60);
  }

  const doneBtn = $('wlDone');
  if (doneBtn) doneBtn.addEventListener('click', close);

  function handleWaitlistAnchor() {
    const h = window.location.hash;
    if (h !== '#team-cloud-waitlist' && h !== '#waitlist') return;
    const target = $('team-cloud-waitlist') || $('pricing');
    if (target) {
      target.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'center' });
      target.classList.add('wl-highlight');
      setTimeout(() => target.classList.remove('wl-highlight'), 2400);
    }
    if (dlg) open();
  }

  if (window.location.hash === '#team-cloud-waitlist' || window.location.hash === '#waitlist') {
    setTimeout(handleWaitlistAnchor, 80);
  }
  window.addEventListener('hashchange', handleWaitlistAnchor);

  function check(name) {
    const f = fields[name];
    if (!f || !f.el) return true;
    const v = f.el.value.trim();
    let msg = '';
    if (name === 'firstName') {
      if (!v) msg = 'Please enter your first name.';
      else if (v.length > 100) msg = 'First name must be 100 characters or fewer.';
    } else if (name === 'lastName') {
      if (!v) msg = 'Please enter your last name.';
      else if (v.length > 100) msg = 'Last name must be 100 characters or fewer.';
    } else if (name === 'email') {
      if (!v) msg = 'Please enter your work email address.';
      else if (v.length > 254 || !EMAIL_RE.test(v)) msg = 'Please enter a valid email address.';
    } else if (!v) {
      msg = name === 'teamSize' ? 'Please select your engineering team size.' : 'Please select your primary MCP client.';
    }
    if (f.err) f.err.textContent = msg;
    const wrap = f.el.closest('.wl-field');
    if (wrap) wrap.classList.toggle('bad', !!msg);
    f.el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (msg && f.err) f.el.setAttribute('aria-describedby', f.err.id);
    else f.el.removeAttribute('aria-describedby');
    return !msg;
  }

  Object.keys(fields).forEach(n => {
    const f = fields[n];
    if (!f || !f.el) return;
    f.el.addEventListener('blur', () => {
      const wrap = f.el.closest('.wl-field');
      if (f.el.value || (wrap && wrap.classList.contains('bad'))) check(n);
    });
    f.el.addEventListener('input', () => {
      const wrap = f.el.closest('.wl-field');
      if (wrap && wrap.classList.contains('bad')) check(n);
    });
    f.el.addEventListener('change', () => check(n));
  });

  function setStatus(msg) {
    status.textContent = msg || '';
    status.classList.toggle('show', !!msg);
  }

  function setBusy(b) {
    busy = b;
    submit.disabled = b;
    submit.textContent = b ? 'Joining waitlist\u2026' : 'Join Team Cloud Waitlist';
  }

  function renderConfirmation(firstName, host, teamSize) {
    const okTitle = $('wlOkTitle');
    const okDesc = $('wlOkDesc');
    const okHostLabel = $('wlOkHostLabel');
    const okCmd = $('wlOkCmd');
    const copyCmdBtn = $('wlOkCopyCmd');
    const copySlackBtn = $('wlOkCopySlack');

    if (okTitle) {
      okTitle.textContent = firstName ? 'You\u2019re on the list, ' + firstName + '.' : 'You\u2019re on the list.';
    }
    if (okDesc) {
      okDesc.textContent =
        'We\u2019ve queued your ' +
        (teamSize || 'engineering') +
        ' team for CoMemor Team Cloud early access. While shared cloud syncing rolls out, start running the free local OSS prototype today with zero telemetry:';
    }
    if (okHostLabel) {
      okHostLabel.textContent = 'Recommended local setup for ' + (host || 'your MCP client') + ':';
    }
    const snippet = HOST_SNIPPETS[host] || HOST_SNIPPETS['Other MCP Client'];
    if (okCmd) okCmd.textContent = snippet;

    if (copyCmdBtn && window.CoMemorShell) {
      copyCmdBtn.onclick = () => {
        window.CoMemorShell.copyText(snippet).then(() => window.CoMemorShell.flashButton(copyCmdBtn, 'Copied'));
      };
    }
    if (copySlackBtn && window.CoMemorShell) {
      const slackNote =
        'Quick heads-up: I enrolled our team in CoMemor Team Cloud early access for shared agent debugging memory. Meanwhile you can test the free local MCP prototype right now: npx -y comemor@1.1.5 (https://comemor.tech/guides/ide-setup.html)';
      copySlackBtn.onclick = () => {
        window.CoMemorShell.copyText(slackNote).then(() => window.CoMemorShell.flashButton(copySlackBtn, 'Slack note copied'));
      };
    }
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    setStatus('');

    const results = Object.keys(fields).map(check);
    if (results.includes(false)) {
      const first = Object.keys(fields).find(
        n => fields[n].el && fields[n].el.getAttribute('aria-invalid') === 'true'
      );
      if (first) fields[first].el.focus();
      return;
    }

    const hpVal = ($('wlHp') && $('wlHp').value) || '';
    const data = new FormData(form);
    const firstName = String(data.get('firstName') || '').trim();
    const lastName = String(data.get('lastName') || '').trim();
    const email = String(data.get('email') || '').trim().toLowerCase();
    const teamSize = String(data.get('teamSize') || '');
    const primaryHost = String(data.get('primaryHost') || '');

    if (hpVal) {
      renderConfirmation(firstName, primaryHost, teamSize);
      card.classList.add('done');
      return;
    }

    const body = new URLSearchParams({
      firstName,
      lastName,
      email,
      teamSize,
      primaryHost,
      website: hpVal,
      userGroup: WAITLIST_CONFIG.userGroup,
      source: WAITLIST_CONFIG.source
    }).toString();

    setBusy(true);
    try {
      const res = await fetch(WAITLIST_CONFIG.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      let json = null;
      try {
        json = await res.json();
      } catch (_) {}

      if (res.ok && (!json || json.success !== false)) {
        renderConfirmation(firstName, primaryHost, teamSize);
        card.classList.add('done');
        form.reset();
      } else if (res.status === 429) {
        setStatus('Too many attempts right now. Please wait a moment and try again.');
      } else {
        setStatus((json && json.message) || 'Something went wrong. Please try again.');
      }
    } catch (_) {
      setStatus('Network error. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  });
})();
