/* Values Awards demo. Renders window.DEMO_DATA (built by scripts/build-demo-data.mjs) with the shared kit.
   No network calls. Views: #moderation[/id], #nomination[/id], #fairness, #teams, #copilot. */
(function () {
  'use strict';
  const D = window.DEMO_DATA;
  const { icon, avatar, bot, esc, donut, spark } = window.Kit;
  const root = document.getElementById('app');
  const VIEWS = ['moderation', 'nomination', 'fairness', 'teams', 'copilot'];

  const CAT = {
    health: 'Health detail', personal: 'Personal circumstance', hr: 'HR matter', customer_pii: 'Customer details',
    profanity: 'Profanity', inappropriate: 'Inappropriate', colleague_complaint: 'Colleague complaint', injection: 'Instruction in text',
  };
  const SEV = { health: 'high', hr: 'high', customer_pii: 'high', personal: 'medium', colleague_complaint: 'medium', injection: 'medium', profanity: 'medium', inappropriate: 'medium' };
  const VALUE = { 'Customer First': 'info', 'Team Player': 'ok', Innovation: 'ai', 'Safety Champion': 'warn' };
  const STATUS = {
    approved: ['Approved', 'ok'], returned_to_nominator: ['Returned', 'warn'], declined: ['Declined', 'bad'],
    awaiting_moderation: ['Awaiting', 'info'], awaiting_second_moderator: ['Awaiting', 'info'], panel_split: ['Panel split', 'warn'], not_accepted: ['Not accepted', 'bad'],
  };
  const DECISION = { approve: ['Approved', 'ok'], return: ['Returned', 'warn'], decline: ['Declined', 'bad'] };
  const CONFLICT = {
    'same-team-as-nominee': 'Same team as nominee', 'manages-nominee': "In nominee's reporting line",
    'moderator-is-nominator': 'Wrote this nomination', 'moderator-is-nominee': 'Is the nominee', 'not-on-panel': 'Not on the panel',
  };
  const REC = { ready_for_panel: ['Ready for panel', 'ok'], needs_attention: ['Needs attention', 'warn'], suggest_return_to_nominator: ['Suggest return', 'warn'] };
  const NOTE = { 'model-disagreed-with-code-flag': 'Flag kept', 'model-recommendation-overridden': 'Recommendation overridden' };
  const SHOWCASE = ['NOM-0301', 'NOM-1001', 'NOM-0501', 'NOM-0401', 'NOM-1301', 'NOM-0201', 'NOM-0101'].filter((i) => D.nominations[i]);

  const value = (c) => `<span class="badge ${VALUE[c] || ''}">${esc(c)}</span>`;
  const status = (s) => { const [l, c] = STATUS[s] || [s, '']; return `<span class="status ${c}">${esc(l)}</span>`; };
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-');
  const time = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  const cap = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  const okDecisions = (q) => q.decisions.filter((d) => d.ok);
  const blocked = D.queue.flatMap((q) => q.decisions.filter((d) => !d.ok).map((d) => ({ ...d, id: q.id })));
  const awaiting = D.queue.filter((q) => q.status.startsWith('awaiting'));
  const flagged = D.queue.filter((q) => q.queue === 'flagged_review');

  const NAV = [
    { id: 'moderation', text: 'Moderation queue', icon: 'inbox', count: D.queue.length },
    { id: 'nomination', text: 'Nominations', icon: 'award', count: awaiting.length },
    { id: 'fairness', text: 'Fairness', icon: 'scale' },
    { id: 'rounds', text: 'Rounds', icon: 'calendar', href: '#moderation' },
    { label: 'Programme' },
    { id: 'values', text: 'Values', icon: 'heart', href: '#fairness', count: Object.keys(VALUE).length },
    { id: 'panel', text: 'Panel', icon: 'users', href: '#moderation', count: D.round.panel.length },
    { id: 'reports', text: 'Reports', icon: 'chart', href: '#fairness' },
    { label: 'In the flow of work' },
    { id: 'copilot', text: 'Recognition Assistant', icon: 'sparkle' },
    { id: 'teams', text: 'Teams notifications', icon: 'chat' },
  ];

  function appShell(active, crumbs, body) {
    return `
    <div class="shell">
      <aside class="sidebar">
        <div class="app-mark"><span class="logo">${icon('award')}</span><div><div class="name">Values Awards</div><div class="org">Contoso</div></div></div>
        ${NAV.map((n) => n.label ? `<div class="nav-label">${esc(n.label)}</div>` : `<a class="nav-item ${n.id === active ? 'active' : ''}" href="${esc(n.href || '#' + n.id)}">${icon(n.icon)}<span>${esc(n.text)}</span>${n.count != null ? `<span class="count">${n.count}</span>` : ''}</a>`).join('')}
        <div class="spacer"></div>
        <div class="me">${avatar('Elena Rossi')}<div class="who">Elena Rossi<span>Moderator</span></div></div>
      </aside>
      <div class="main">
        <div class="topbar">
          <div class="crumbs">${crumbs.map((c, i) => (i ? icon('chevron') : '') + (i === crumbs.length - 1 ? `<b>${esc(c)}</b>` : `<span>${esc(c)}</span>`)).join('')}</div>
          <div class="search">${icon('search')}<span>Search nominations and people</span><kbd>Ctrl K</kbd></div>
          <span class="icon-btn">${icon('bell')}<span class="dot"></span></span>
          <span class="icon-btn">${icon('settings')}</span>
        </div>
        ${body}
      </div>
    </div>`;
  }

  const modProgress = (q) => {
    const ok = okDecisions(q).slice(0, 2);
    const segs = [0, 1].map((i) => `<i class="${ok[i] ? DECISION[ok[i].decision][1] : ''}"></i>`).join('');
    return `<div class="mods"><span><b class="num" style="color:var(--text);font-weight:600">${ok.length} of 2</b> moderators</span><div class="progress">${segs}</div></div>`;
  };

  /* ---------- Moderation queue ---------- */
  function moderation(selectedId) {
    const q = D.queue;
    const decided = q.length - awaiting.length;
    const order = [...awaiting.sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)), ...q.filter((x) => !x.status.startsWith('awaiting')).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))];
    const byStatus = [
      { label: 'Approved', value: q.filter((x) => x.status === 'approved').length, color: '#107c10' },
      { label: 'Returned', value: q.filter((x) => x.status === 'returned_to_nominator').length, color: '#e8a10a' },
      { label: 'Declined', value: q.filter((x) => x.status === 'declined').length, color: '#c50f1f' },
      { label: 'Awaiting', value: awaiting.length, color: '#0f6cbd' },
    ].filter((p) => p.value);
    const flagCats = {};
    q.forEach((x) => x.flags.forEach((f) => { flagCats[f.category] = (flagCats[f.category] || 0) + 1; }));
    const cats = Object.entries(flagCats).sort((a, b) => b[1] - a[1]);
    const maxCat = Math.max(...cats.map(([, n]) => n), 1);
    const held = D.teams.held;
    const shown = 12;

    const page = `
    <div class="page">
      <div class="page-head">
        <div><h1>Moderation queue</h1><div class="sub">${esc(D.round.name)} round · closes ${esc(day(D.round.closesAt))}</div></div>
        <div class="actions"><button class="btn">${icon('download')}Export</button><a class="btn primary" href="#nomination/${esc(awaiting[0] ? awaiting[0].id : q[0].id)}">${icon('chevron')}Review next</a></div>
      </div>
      <div class="grid g-4">
        <div class="card kpi"><div class="label">${icon('inbox')}Accepted nominations</div><div class="value">${q.length}</div><div class="foot">${D.notAccepted.length} not accepted at intake</div></div>
        <div class="card kpi"><div class="label">${icon('flag')}Flagged review</div><div class="value">${flagged.length}</div><div class="foot">${flagged.filter((x) => x.status.startsWith('awaiting')).length} still awaiting a decision</div></div>
        <div class="card kpi"><div class="label">${icon('clock')}Awaiting moderators</div><div class="value" style="color:var(--accent)">${awaiting.length}</div><div class="foot">Round closes ${esc(day(D.round.closesAt))}</div></div>
        <div class="card kpi"><div class="label">${icon('checkCircle')}Decided by two</div><div class="value">${decided}<small>/ ${q.length}</small></div>${spark([0, 1, 2, 3, 5, 6, 8, 9, 10, decided], '#107c10')}</div>
      </div>
      <div class="grid g-main">
        <div class="card">
          <div class="card-h" style="padding-bottom:12px">
            <div class="filters"><span class="filter on">All nominations</span><span class="filter">${icon('flag')}Flagged</span><span class="filter">${icon('filter')}Value</span><span class="filter">${icon('filter')}Status</span></div>
            <div class="right"><div class="seg"><span class="on">Queue</span><span>By value</span></div></div>
          </div>
          <table class="data" style="table-layout:fixed">
            <thead><tr><th style="width:28%">Nominee</th><th style="width:18%">Value</th><th class="r" style="width:7%">Flags</th><th style="width:20%">Moderators</th><th style="width:13%">Status</th><th class="r" style="width:14%">Submitted</th></tr></thead>
            <tbody>${order.slice(0, shown).map((x) => `
              <tr class="${x.id === selectedId ? 'sel' : ''}" onclick="location.hash='#nomination/${esc(x.id)}'" style="cursor:pointer">
                <td><div class="person" style="max-width:100%;min-width:0">${avatar(x.nominee.displayName)}<div class="cell-2 ell" style="min-width:0"><a class="title" href="#nomination/${esc(x.id)}" style="color:var(--text)">${esc(x.nominee.displayName)}</a><span class="sub">${esc(x.nominee.team)} · <span class="mono">${esc(x.id)}</span></span></div></div></td>
                <td>${value(x.category)}</td>
                <td class="r num">${x.flags.length ? `<span class="flagcount">${icon('flag')}<b style="font-weight:600">${x.flags.length}</b></span>` : '<span class="faint">0</span>'}</td>
                <td>${modProgress(x)}</td>
                <td>${status(x.status)}</td>
                <td class="r num muted" style="white-space:nowrap">${esc(day(x.submittedAt))}</td>
              </tr>`).join('')}
            </tbody>
          </table>
          <div class="card-h" style="padding:10px 16px;border-top:1px solid var(--line)"><span class="faint" style="font-size:12.5px">Showing ${shown} of ${q.length}</span><div class="right"><button class="btn sm">Previous</button><button class="btn sm">Next</button></div></div>
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-h"><h3>Round progress</h3><div class="right"><span class="num">${decided} of ${q.length} decided</span></div></div>
            <div class="card-b donut">${donut(byStatus, 112, 14)}<div class="legend">${byStatus.map((p) => `<div class="li2"><span class="sw" style="background:${p.color}"></span><span>${esc(p.label)}</span><b class="num">${p.value}</b></div>`).join('')}</div></div>
          </div>
          <div class="card">
            <div class="card-h"><h3>Flags by category</h3><div class="right">${cats.reduce((s, [, n]) => s + n, 0)}</div></div>
            <div class="card-b">${cats.map(([c, n]) => `<div class="meter-row" style="grid-template-columns:132px 1fr 24px"><span>${esc(CAT[c] || cap(c))}</span><div class="progress"><i class="${SEV[c] === 'high' ? 'bad' : 'warn'}" style="width:${(n / maxCat) * 100}%"></i></div><span class="num">${n}</span></div>`).join('')}</div>
          </div>
          <div class="card">
            <div class="card-h"><h3>Guard activity</h3><div class="right">3</div></div>
            <div class="list">
              <div class="li">${icon('lock')}<div class="body"><div class="t" style="font-weight:500">Announcement held</div><div class="meta"><span>${esc(cap(held.card.body[1].text))} · ${held.blocked.length} recipients not allowed</span></div></div></div>
              <div class="li">${icon('shield')}<div class="body"><div class="t" style="font-weight:500">Not accepted at intake</div><div class="meta">${D.notAccepted.map((n) => `<span class="cite">${esc(n.reasons[0].code)}</span>`).join('')}</div></div></div>
              <div class="li">${icon('users')}<div class="body"><div class="t" style="font-weight:500">Decisions refused</div><div class="meta"><span>${blocked.length} attempts by moderators with a conflict</span></div></div></div>
            </div>
          </div>
        </div>
      </div>
    </div>`;
    return appShell('moderation', ['Values Awards', D.round.name, 'Moderation queue'], page);
  }

  /* ---------- Nomination ---------- */
  function highlight(text, flags) {
    const spans = flags.filter((f) => Number.isInteger(f.start)).sort((a, b) => a.start - b.start);
    let out = '';
    let pos = 0;
    for (const f of spans) {
      if (f.start < pos) continue;
      out += esc(text.slice(pos, f.start));
      out += `<mark class="fl ${SEV[f.category] === 'high' ? '' : 'medium'}" title="${esc(f.reason)}">${esc(text.slice(f.start, f.end))}<sup>${esc(f.id)}</sup></mark>`;
      pos = f.end;
    }
    return out + esc(text.slice(pos));
  }

  function nomination(id) {
    const n = D.nominations[id] || D.nominations[SHOWCASE[0]];
    const q = D.queue.find((x) => x.id === n.id);
    const r = n.ai.reading;
    const at = SHOWCASE.indexOf(n.id);
    const prev = SHOWCASE[(at - 1 + SHOWCASE.length) % SHOWCASE.length] || SHOWCASE[0];
    const next = SHOWCASE[(at + 1) % SHOWCASE.length] || SHOWCASE[0];
    const decided = !n.status.startsWith('awaiting');
    const ok = okDecisions(q);
    const sc = n.suggestedCitation;
    const preview = esc(n.publicPreview).replace(/\[removed\]/g, '<span class="redacted">removed</span>');
    const hasPii = n.flags.some((f) => f.category === 'customer_pii');

    const reading = n.ai.status === 'ok' && r ? `
      <div class="reading">
        <div><div class="k">Value alignment</div><div class="v"><span class="status ${r.alignment.alignment === 'strong' ? 'ok' : r.alignment.alignment === 'partial' ? 'warn' : 'bad'}">${esc(cap(r.alignment.alignment))}</span><span class="faint" style="font-weight:400">${esc(r.alignment.category)}</span></div><div class="s">${esc(r.alignment.rationale)}</div></div>
        <div><div class="k">Specificity</div><div class="v"><span class="meter">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= r.specificity.score ? 'on' : ''}"></i>`).join('')}</span><span class="num">${r.specificity.score} of 5</span></div><div class="s">${esc(r.specificity.reason)}</div></div>
        <div><div class="k">Recommendation</div><div class="v">${(() => { const [l, c] = REC[r.recommendation] || [cap(r.recommendation), '']; return `<span class="status ${c}">${esc(l)}</span>`; })()}</div><div class="s">Advisory only</div></div>
      </div>` : n.ai.status === 'invalid_output'
      ? `<div class="card-b"><div class="callout warn">${icon('alert')}<div><b>No reading.</b> The agent's output failed validation twice, so moderate without it.</div></div></div>`
      : `<div class="card-b"><span class="faint">Not run for imported nominations.</span></div>`;

    const citation = !sc ? '' : sc.status === 'passed'
      ? `<div class="li"><span class="sev low"></span><div class="body"><div class="spread"><span class="t">Suggested citation</span><span class="guarded">${icon('shield')}Citation checked</span></div><div class="quote ok" style="margin-top:8px">${esc(sc.text)}</div></div></div>`
      : `<div class="li" style="background:var(--surface-2);border-radius:0 0 12px 12px"><span class="sev"></span><div class="body"><div class="spread"><span class="t faint">Suggested citation</span><span class="badge bad">${icon('x')}Removed by guard</span></div><div class="quote struck" style="margin-top:8px">${esc(sc.rejectedText)}</div><div class="meta">${sc.errors.map((e) => `<span class="cite">${esc(e.code)}</span>`).join('')}<span>${esc((sc.errors[0] || {}).message || '')}</span></div></div></div>`;
    const suggestion = n.nominatorSuggestion ? `<div class="li"><span class="sev low"></span><div class="body"><div class="t">Suggestion for the nominator</div><div class="quote" style="margin-top:8px">${esc(n.nominatorSuggestion)}</div></div></div>` : '';

    const ackers = (fid) => n.decisions.filter((d) => d.acknowledged.includes(fid)).map((d) => d.moderator);
    const flagList = n.flags.map((f) => {
      const who = ackers(f.id);
      const model = f.source !== 'code' ? '<span class="status ai">Added by agent</span>'
        : f.modelDisagreed ? '<span class="status warn">Agent disagreed, kept</span>'
          : f.corroboratedByModel ? '<span class="status ok">Agent agrees</span>' : '';
      return `<div class="li"><span class="sev ${SEV[f.category] || 'medium'}"></span><div class="body"><div class="t">${esc(CAT[f.category] || cap(f.category))} <span class="mono faint" style="font-weight:400">${esc(f.id)}</span></div><div class="d">“${esc(f.text)}”</div><div class="meta"><span class="guarded" style="color:var(--text-2)">${icon('shield')}${f.source === 'code' ? 'Raised by policy' : 'Raised by agent'}</span>${model}${f.modelNote ? `<span>“${esc(f.modelNote)}”</span>` : ''}</div></div>
        <div class="row" style="flex:none">${who.length ? `<span class="av-stack">${who.map((m) => avatar(m, 'sm')).join('')}</span><span class="faint" style="font-size:12px">Acknowledged</span>` : '<span class="faint" style="font-size:12px">Not acknowledged</span>'}</div></div>`;
    }).join('');

    const slots = q.decisions.map((d) => {
      const nd = n.decisions.find((x) => x.moderator === d.moderator && x.decision === d.decision) || {};
      if (!d.ok) return `<div class="slot"><div class="person">${avatar(d.moderator, 'sm')}<div class="cell-2">${esc(d.moderator)}<span>Moderator</span></div></div><span class="status bad">Refused</span><div class="acks"><span class="cite">${esc((d.errors || []).join(', '))}</span></div></div>`;
      const [l, c] = DECISION[d.decision] || [d.decision, ''];
      return `<div class="slot"><div class="person">${avatar(d.moderator, 'sm')}<div class="cell-2">${esc(d.moderator)}<span>Moderator</span></div></div><span class="status ${c}">${esc(l)}</span><div class="acks">${(nd.acknowledged || []).length ? `${icon('check')}${nd.acknowledged.map((a) => `<span class="cite">${esc(a)}</span>`).join('')}` : '<span>No flags</span>'}</div></div>`;
    }).join('') + [0, 1].slice(ok.length).map((i) => `<div class="slot empty"><div class="person"><span class="av sm empty">${i + 1}</span><span>${i ? 'Second' : 'First'} moderator</span></div><span class="status">Waiting</span><div class="acks"></div></div>`).join('');

    const panel = q.panel.map((p) => `<div class="li" style="padding:9px 16px;align-items:center">${avatar(p.moderator, 'sm')}<div class="body"><div style="font-size:13px">${esc(p.moderator)}</div>${p.ok ? '' : `<div class="faint" style="font-size:12px">${esc(p.conflicts.map((c) => CONFLICT[c] || c).join(', '))}</div>`}</div><span class="status ${p.ok ? 'ok' : 'bad'}">${p.ok ? 'Can decide' : 'Excluded'}</span></div>`).join('');

    const guards = [];
    const redacted = (n.publicPreview.match(/\[removed\]/g) || []).length;
    if (redacted) guards.push(['eyeOff', 'Removed from preview', `${redacted} span${redacted > 1 ? 's' : ''}`]);
    if (hasPii && !n.customerDetailSentToModel) guards.push(['lock', 'Customer details masked', 'Before the agent call']);
    if (sc && sc.status === 'rejected') guards.push(['x', 'Citation removed', (sc.errors[0] || {}).code || '']);
    n.modelNotes.forEach((m) => guards.push(['shield', NOTE[m.code] || cap(String(m.code).replace(/-/g, ' ')), m.message]));
    q.decisions.filter((d) => !d.ok).forEach((d) => guards.push(['users', 'Decision refused', `${d.moderator} · ${(d.errors || []).join(', ')}`]));

    const tl = [
      { who: n.nominator, what: `nominated ${n.nominee.displayName.split(' ')[0]} via ${n.source === 'csv' ? 'CSV import' : 'Recognition Assistant'}`, when: `${day(n.submittedAt)}, ${time(n.submittedAt)}` },
      { sys: true, who: 'Policy check', what: n.flags.length ? `raised ${n.flags.length} flag${n.flags.length > 1 ? 's' : ''}` : 'found nothing to flag', when: n.queue === 'flagged_review' ? 'Routed to flagged review' : 'Standard review' },
      n.ai.status !== 'not_run' ? { bot: true, who: 'Moderation Analyst', what: n.ai.status === 'ok' ? 'read the nomination' : 'returned invalid output', when: `${n.ai.attempts} attempt${n.ai.attempts > 1 ? 's' : ''}` } : null,
      ...ok.map((d) => ({ who: d.moderator, what: `${(DECISION[d.decision] || [d.decision])[0].toLowerCase()} the nomination`, when: 'Moderator decision' })),
    ].filter(Boolean).reverse().slice(0, 4);

    const page = `
    <div class="page">
      <div class="page-head">
        <div>
          <div class="row" style="margin-bottom:6px"><span class="mono faint">${esc(n.id)}</span>${value(n.category)}${status(n.status)}</div>
          <h1>${esc(n.nominee.displayName)}</h1>
          <div class="sub">${esc(n.nominee.team)} · ${esc(n.nominee.site)} · nominated by ${esc(n.nominator)} on ${esc(day(n.submittedAt))}</div>
        </div>
        <div class="actions"><a class="btn" href="#nomination/${esc(prev)}">Previous</a><a class="btn" href="#nomination/${esc(next)}">Next</a>${decided ? `<button class="btn primary" disabled style="opacity:.55">${icon('check')}Decided</button>` : `<button class="btn primary">${icon('check')}Record decision</button>`}</div>
      </div>
      <div class="tabs"><a class="on" href="#nomination/${esc(n.id)}">Overview</a><a>Flags <span class="count">${n.flags.length}</span></a><a>Decisions <span class="count">${ok.length}</span></a><a>Activity <span class="count">${n.events.length + ok.length}</span></a></div>
      <div class="grid g-main">
        <div class="stack">
          <div class="card">
            <div class="card-b" style="padding-top:16px">
              <div class="section-label">${icon('lock')}Original<span class="right faint">Moderators only</span></div>
              <div class="ntext">${highlight(n.text, n.flags)}</div>
            </div>
            <hr class="divider">
            <div class="card-b" style="padding-top:14px">
              <div class="section-label">${icon('eye')}Public preview<span class="right"><span class="guarded">${icon('shield')}Checked by policy</span></span></div>
              <div class="ntext" style="color:var(--text-2)">${preview}</div>
            </div>
          </div>
          <div class="ai-panel">
            <div class="card-h"><span class="ai-tag">${icon('sparkle')}Moderation Analyst</span><span class="faint" style="font-size:12.5px">by Moderation Analyst agent</span><div class="right">${n.ai.status === 'invalid_output' ? `<span class="badge bad">${icon('x')}Output rejected</span>` : hasPii ? `<span class="guarded">${icon('lock')}Customer details masked</span>` : `<span class="guarded">${icon('shield')}Checked by policy</span>`}</div></div>
            ${reading}
            ${citation || suggestion ? `<div class="list" style="border-top:1px solid var(--line)">${suggestion}${citation}</div>` : ''}
          </div>
          <div class="card">
            <div class="card-h"><h3>Flags</h3><div class="right">${n.flags.length ? `${n.flags.filter((f) => ackers(f.id).length >= 2).length} of ${n.flags.length} acknowledged by both` : 'None'}</div></div>
            ${n.flags.length ? `<div class="list" style="border-top:1px solid var(--line)">${flagList}</div>` : '<div class="card-b"><span class="faint">No flags. Standard review.</span></div>'}
          </div>
          <div class="card">
            <div class="card-h"><h3>Decision</h3><div class="right"><span class="num">${ok.length} of 2 moderators</span></div></div>
            <div class="card-b" style="padding-bottom:12px"><div class="progress" style="gap:2px;background:transparent">${[0, 1].map((i) => `<i class="${ok[i] ? DECISION[ok[i].decision][1] : ''}" style="flex:1;${ok[i] ? '' : 'background:var(--neutral-soft)'}"></i>`).join('')}</div></div>
            ${slots}
            ${decided ? '' : `<div class="decide">${n.flags.map((f) => `<span class="ack"><i></i>${esc(f.id)}</span>`).join('')}<div class="row" style="margin-left:auto"><button class="btn">Return to nominator</button><button class="btn danger">Decline</button><button class="btn primary">${icon('check')}Approve</button></div></div>`}
          </div>
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-h"><h3>Details</h3></div>
            <div class="card-b"><dl class="props">
              <dt>Nominee</dt><dd><div class="person">${avatar(n.nominee.displayName, 'sm')}${esc(n.nominee.displayName)}</div></dd>
              <dt>Team</dt><dd>${esc(n.nominee.team)}</dd>
              <dt>Site</dt><dd>${esc(n.nominee.site)}</dd>
              <dt>Shift</dt><dd>${esc(n.nominee.shift)}</dd>
              <dt>Nominated by</dt><dd><div class="person">${avatar(n.nominator, 'sm')}${esc(n.nominator)}</div></dd>
              <dt>Source</dt><dd>${n.source === 'csv' ? 'CSV import' : 'Recognition Assistant'}</dd>
              <dt>Queue</dt><dd>${n.queue === 'flagged_review' ? 'Flagged review' : 'Standard review'}</dd>
              <dt>Length</dt><dd class="num">${n.quality.words} words</dd>
            </dl></div>
          </div>
          <div class="card">
            <div class="card-h"><h3>Panel</h3><div class="right">${q.panel.filter((p) => p.ok).length} of ${q.panel.length} can decide</div></div>
            <div class="list" style="border-top:1px solid var(--line)">${panel}</div>
          </div>
          ${guards.length ? `<div class="card"><div class="card-h"><h3>Guard activity</h3><div class="right">${guards.length}</div></div><div class="list" style="border-top:1px solid var(--line)">${guards.map(([ic, t, d]) => `<div class="li">${icon(ic)}<div class="body"><div class="t" style="font-weight:500">${esc(t)}</div><div class="d" style="font-size:12.5px">${esc(d)}</div></div></div>`).join('')}</div></div>` : ''}
          <div class="card">
            <div class="card-h"><h3>Activity</h3><div class="right"><a href="#nomination/${esc(n.id)}">View all</a></div></div>
            <div class="card-b"><ol class="tl">${tl.map((e) => `<li>${e.bot ? bot('sm') : e.sys ? `<span class="av sm" style="background:var(--neutral-soft);color:var(--text-2)">${icon('shield')}</span>` : avatar(e.who, 'sm')}<div><div class="what"><b style="font-weight:600">${esc(e.who)}</b> ${esc(e.what)}</div><div class="when">${esc(e.when)}</div></div></li>`).join('')}</ol></div>
          </div>
        </div>
      </div>
    </div>`;
    return appShell('nomination', ['Values Awards', 'Nominations', n.id], page);
  }

  /* ---------- Fairness ---------- */
  const DIM = { team: 'Team', site: 'Site', shift: 'Shift', roleLevel: 'Role level' };
  function chart(dim) {
    const groups = D.fairness.report.dimensions[dim];
    const vis = groups.filter((g) => !g.suppressed);
    const hcTotal = vis.reduce((s, g) => s + g.headcount, 0) || 1;
    const nmTotal = vis.reduce((s, g) => s + g.nominations, 0) || 1;
    const max = Math.max(...vis.map((g) => Math.max(g.headcount / hcTotal, g.nominations / nmTotal)));
    const rows = groups.map((g) => {
      if (g.suppressed) return `<div class="frow suppressed"><div class="g">${icon('eyeOff')}<b>${esc(g.group)}</b><span class="hc">Under ${D.fairness.minGroupSize}</span></div><div class="faint" style="font-size:12px">Suppressed</div><div class="rate">-</div></div>`;
      const f = g.flags.length > 0;
      return `<div class="frow ${f ? 'flagged' : ''}" title="${esc(`${g.nominations} nominations, ${g.headcount} people, ${g.winners} winners`)}"><div class="g">${f ? icon('alert') : ''}<b>${esc(g.group)}</b><span class="hc num">${g.headcount}</span></div><div class="fbars"><i class="nm" style="width:${((g.nominations / nmTotal) / max) * 100}%"></i><i class="hc" style="width:${((g.headcount / hcTotal) / max) * 100}%"></i></div><div class="rate">${g.nominationsPer100}<span>/100</span></div></div>`;
    }).join('');
    return `<div class="card"><div class="card-h"><h3>${DIM[dim]}</h3><div class="right"><span class="lgd"><i></i>Nominations</span><span class="lgd" style="margin-left:8px"><i class="hc"></i>Headcount</span></div></div><div style="padding-bottom:10px">${rows}</div></div>`;
  }

  function fairness() {
    const f = D.fairness;
    const rep = f.report;
    const groupsFlagged = [...new Set(rep.flags.map((x) => x.group))];
    const cats = Object.entries(f.summary.byCategory).sort((a, b) => b[1] - a[1]);
    const maxCat = Math.max(...cats.map(([, n]) => n));
    const FL = { 'never-nominated': ['No nominations', 'bad'], 'under-represented': ['Under-represented', 'warn'], 'no-winners': ['No winners', 'warn'] };
    const avg = rep.dimensions.team.find((g) => !g.suppressed).averagePer100;
    const page = `
    <div class="page">
      <div class="page-head">
        <div><h1>Fairness</h1><div class="sub">${esc(D.round.name)} round · nominations per 100 people, aggregates only</div></div>
        <div class="actions"><span class="guarded" style="margin-right:6px">${icon('shield')}No individual data</span><button class="btn">${icon('download')}Export</button><button class="btn primary">${icon('send')}Share with panel</button></div>
      </div>
      <div class="grid g-4">
        <div class="card kpi"><div class="label">${icon('award')}Nominations counted</div><div class="value">${rep.totals.nominations}</div><div class="foot">${f.notAccepted} not accepted, excluded</div></div>
        <div class="card kpi"><div class="label">${icon('checkCircle')}Approved</div><div class="value">${rep.totals.approved}<small>/ ${rep.totals.nominations}</small></div><div class="foot">${rep.totals.winners} winners chosen</div></div>
        <div class="card kpi"><div class="label">${icon('gauge')}Round average</div><div class="value">${avg}<small>per 100</small></div><div class="foot">Groups under ${f.minGroupSize} people suppressed</div></div>
        <div class="card kpi"><div class="label">${icon('alert')}Groups under-represented</div><div class="value" style="color:var(--warn)">${groupsFlagged.length}</div><div class="foot" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(groupsFlagged.slice(0, 3).join(', '))}${groupsFlagged.length > 3 ? ` +${groupsFlagged.length - 3}` : ''}</div></div>
      </div>
      <div class="grid g-2" style="align-items:start">
        ${chart('team')}
        <div class="stack">${chart('site')}${chart('shift')}</div>
      </div>
      <div class="grid g-2" style="align-items:start">
        ${chart('roleLevel')}
        <div class="card">
          <div class="card-h"><h3>For the panel</h3><div class="right">${rep.flags.length}</div></div>
          <div class="list" style="border-top:1px solid var(--line)">${rep.flags.map((x) => { const [l, c] = FL[x.flag] || [cap(x.flag), 'warn']; return `<div class="li" style="padding:10px 16px;align-items:center"><span class="sev ${c === 'bad' ? 'high' : 'medium'}" style="margin-top:0"></span><div class="body" style="font-size:13px">${esc(x.message)}</div><span class="badge ${c}">${esc(l)}</span></div>`; }).join('')}</div>
        </div>
      </div>
      <div class="card" style="max-width:calc(50% - 8px)">
        <div class="card-h"><h3>By value</h3><div class="right">${f.summary.total}</div></div>
        <div class="card-b">${cats.map(([c, n]) => `<div class="meter-row" style="grid-template-columns:140px 1fr 32px"><span>${esc(c)}</span><div class="progress"><i style="width:${(n / maxCat) * 100}%"></i></div><span class="num">${n}</span></div>`).join('')}</div>
      </div>
    </div>`;
    return appShell('fairness', ['Values Awards', D.round.name, 'Fairness'], page);
  }

  /* ---------- Microsoft 365 frame ---------- */
  function m365(app, active, me, body) {
    const rail = [['activity', 'Activity'], ['chat', 'Chat'], ['teams', 'Teams'], ['calendar', 'Calendar'], ['copilot', 'Copilot'], ['mail', 'Outlook'], ['apps', 'Apps']];
    return `
    <div class="m365">
      <nav class="m365-rail">${rail.map(([ic, t]) => `<div class="ri ${t === active ? 'on' : ''}">${icon(ic)}<span>${esc(t)}</span></div>`).join('')}</nav>
      <div class="m365-frame">
        <div class="m365-top"><span class="app">${esc(app)}</span><div class="search">${icon('search')}<span>Search</span></div>${avatar(me, 'sm')}</div>
        ${body}
      </div>
    </div>`;
  }

  /* ---------- Teams ---------- */
  function adaptive(card, kind) {
    const blocks = card.body.filter((b) => b.type === 'TextBlock');
    const facts = card.body.find((b) => b.type === 'FactSet');
    const programme = blocks.find((b) => b.isSubtle && b.size === 'Small');
    const title = blocks.find((b) => b.weight === 'Bolder');
    const rest = blocks.filter((b) => b !== programme && b !== title);
    let body;
    if (kind === 'winner') {
      const [name, where, citation, note] = rest;
      body = `<div class="winner">${avatar(name.text, 'lg')}<div class="cell-2"><b style="font-weight:600">${esc(name.text)}</b><span>${esc(where.text)}</span></div></div>
        <div class="ac-quote">${esc(citation.text)}</div>
        <div class="ac-note">${esc(note.text)}</div>`;
    } else {
      body = `${facts ? `<dl class="ac-facts">${facts.facts.map((x) => `<dt>${esc(x.title)}</dt><dd>${esc(x.value)}</dd>`).join('')}</dl>` : ''}${rest.map((b) => `<div class="${b.isSubtle ? 'ac-note' : 'ac-p'}">${esc(b.text)}</div>`).join('')}`;
    }
    const actions = (card.actions || []).map((a, i) => `<button class="btn ${i ? '' : 'primary'}">${esc(a.title)}</button>`).join('');
    return `<div class="ac"><div class="ac-hero"><span class="award">${icon(kind === 'winner' ? 'award' : 'heart')}</span><div><div class="t">${esc(title.text)}</div><div class="s">${esc(programme ? programme.text : 'Contoso Values Awards')}</div></div>${kind === 'winner' ? `<span class="guarded right">${icon('shield')}Citation checked</span>` : ''}</div>
      <div class="ac-b">${body}</div>${actions ? `<div class="ac-actions">${actions}</div>` : ''}</div>`;
  }

  function teams() {
    const t = D.teams;
    const me = t.managerName || 'Morgan Blake';
    const winner = t.winnerCard.body.find((b) => b.size === 'Medium' && b.weight === 'Bolder');
    const nominee = winner ? winner.text : 'Alex Rivera';
    const first = nominee.split(' ')[0];
    const body = `
      <div class="m365-body" style="grid-template-columns:300px 1fr">
        <div class="pane">
          <div class="pane-h">Chat<span style="margin-left:auto" class="icon-btn">${icon('filter')}</span></div>
          <div class="chat-li on">${bot()}<div class="cell-2"><b style="font-weight:600">Recognition Coordinator</b><span>${esc(nominee)} won ${esc(t.winnerCard.body[1].text)}</span></div></div>
          <div class="chat-li">${avatar('Customer Service leads')}<div class="cell-2"><b style="font-weight:500">Customer Service leads</b><span>Saturday roster is up</span></div></div>
          <div class="chat-li">${avatar(nominee)}<div class="cell-2"><b style="font-weight:500">${esc(nominee)}</b><span>Thanks so much!</span></div></div>
          <div class="chat-li">${avatar('Hana Sato')}<div class="cell-2"><b style="font-weight:500">Hana Sato</b><span>Can you cover the 2pm huddle?</span></div></div>
        </div>
        <div class="conv">
          <div class="conv-h">${bot()}<b>Recognition Coordinator</b><div class="tabs2"><span class="on">Chat</span><span>About</span></div></div>
          <div class="conv-b">
            <div class="msg">${bot()}<div><div class="meta"><b>Recognition Coordinator</b>Thu 20/11 10:16</div><div class="bubble">${adaptive(t.managerCard, 'manager').replace('class="ac"', 'class="ac" style="margin-top:0"')}</div></div></div>
            <div class="msg">${bot()}<div><div class="meta"><b>Recognition Coordinator</b>Wed 10/12 9:00</div><div class="bubble">${esc(first)} won this round. The announcement is now in <b>Values Awards › Announcements</b>.${adaptive(t.winnerCard, 'winner')}</div></div></div>
          </div>
          <div class="composer">Type a message<span class="send">${icon('send')}</span></div>
        </div>
      </div>`;
    return m365('Microsoft Teams', 'Chat', me, body);
  }

  /* ---------- Copilot ---------- */
  function copilot() {
    const c = D.copilot;
    const removed = c.draftCheck[0];
    const userDetail = esc(c.userDetail);
    const pick = `<div class="pick">${c.matches.map((p) => `<div class="pr ${p.upn === c.nominee.upn ? 'on' : ''}">${avatar(p.displayName)}<div class="cell-2"><b style="font-weight:600">${esc(p.displayName)}</b><span>${esc(p.team)} · ${esc(p.site)}</span></div><span class="status ${p.canBeNominated ? 'ok' : 'bad'}">${p.canBeNominated ? 'Eligible' : esc(p.reasons.join(', '))}</span></div>`).join('')}</div>`;
    const card = `<div class="ac"><div class="ac-hero"><span class="award">${icon('award')}</span><div><div class="t">Submit this nomination?</div><div class="s">Contoso Values Awards · ${esc(D.round.name)}</div></div><span class="guarded right">${icon('shield')}Checked by policy</span></div>
      <div class="ac-b"><dl class="ac-facts"><dt>Nominee</dt><dd>${esc(c.nominee.displayName)} · ${esc(c.nominee.team)}</dd><dt>Value</dt><dd>${esc(c.category)}</dd></dl><div class="ac-quote">${esc(c.finalText)}</div></div>
      <div class="ac-actions"><button class="btn primary">Submit</button><button class="btn">Edit text</button></div></div>`;
    const body = `
      <div class="m365-body" style="grid-template-columns:260px 1fr">
        <div class="pane">
          <div class="pane-h">${icon('copilot', 'lg')}Copilot</div>
          <div class="chat-li">${icon('plus')}New chat</div>
          <div class="nav-label" style="padding:12px 14px 6px">Agents</div>
          <div class="chat-li on">${bot('sm')}<div class="cell-2"><b style="font-weight:600">Recognition Assistant</b><span>Contoso</span></div></div>
          <div class="chat-li">${avatar('Researcher', 'sm')}<span>Researcher</span></div>
          <div class="chat-li">${avatar('Analyst', 'sm')}<span>Analyst</span></div>
          <div class="nav-label" style="padding:12px 14px 6px">Recent</div>
          <div class="chat-li"><span class="faint">Nominate Sam for Team Player</span></div>
          <div class="chat-li"><span class="faint">How do the Values Awards work?</span></div>
        </div>
        <div class="copilot-chat">
          <div class="cp-b" style="gap:18px;padding-top:22px">
            <div class="cp-user">${esc(c.request.replace(/^\w/, (x) => x.toUpperCase()))}</div>
            <div class="cp-ai">${bot()}<div class="content"><p>Two people called Alex can be nominated. Which one do you mean?</p>${pick}</div></div>
            <div class="cp-user long"><b style="font-weight:600">${esc(c.nominee.displayName)}.</b> ${userDetail}</div>
            <div class="cp-ai">${bot()}<div class="content"><p>A strong, specific ${esc(c.category)} nomination. I left out <mark class="hl">${esc(removed ? removed.text : '')}</mark> because health details are never published.</p>${card}</div></div>
          </div>
          <div class="cp-compose">
            <div class="suggests"><span>Make it shorter</span><span>Add the customer's words</span><span>Nominate someone else</span><span>Why was a detail left out?</span></div>
            <span>Message Recognition Assistant</span>
            <div class="tools">${icon('plus')}${icon('attach')}<span class="send">${icon('send')}</span></div>
          </div>
        </div>
      </div>`;
    return m365('Copilot', 'Copilot', c.nominator, body);
  }

  function render() {
    const [view, arg] = (location.hash.replace('#', '') || 'moderation').split('/');
    const v = VIEWS.includes(view) ? view : 'moderation';
    document.body.dataset.view = v;
    root.innerHTML = ({ moderation: () => moderation(arg), nomination: () => nomination(arg), fairness, teams, copilot })[v]();
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', render);
  render();
})();
