/* Specialization Advisor frontend. All data comes from api.php; user text is inserted with
   textContent only, never as HTML. */
(function () {
  'use strict';

  // ------------------------------------------------------------ helpers
  const view = document.getElementById('view');
  const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--c7)', 'var(--c8)'];

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(c => { if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return n;
  }
  const svg = (tag, attrs, ...kids) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    kids.forEach(c => c && n.append(c.nodeType ? c : document.createTextNode(String(c))));
    return n;
  };
  const f4 = x => Number(x).toFixed(4);
  const f3 = x => Number(x).toFixed(3);

  class ApiFail extends Error {
    constructor(msg, fields, status) { super(msg); this.fields = fields || {}; this.status = status; }
  }
  async function api(method, resource, o = {}) {
    const q = new URLSearchParams({ resource });
    if (o.id) q.set('id', o.id);
    if (o.action) q.set('action', o.action);
    Object.entries(o.params || {}).forEach(([k, v]) => q.set(k, v));
    let res;
    try {
      res = await fetch('api.php?' + q, {
        method,
        headers: o.body ? { 'Content-Type': 'application/json' } : (method === 'GET' ? {} : { 'Content-Type': 'application/json' }),
        body: o.body ? JSON.stringify(o.body) : undefined,
      });
    } catch (e) {
      throw new ApiFail('Cannot reach the server. Check your connection and try again.', {}, 0);
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON */ }
    if (!res.ok) throw new ApiFail((data && data.error) || 'Request failed (' + res.status + ').', data && data.fields, res.status);
    return data;
  }

  function toast(msg, isError) {
    const t = el('div', { class: 'toast' + (isError ? ' error' : '') }, msg);
    document.getElementById('toasts').append(t);
    setTimeout(() => t.remove(), isError ? 6000 : 3200);
  }

  function loading(label) {
    view.replaceChildren(el('div', { class: 'loading' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), label || 'Loading…'));
  }
  function failure(err, retry) {
    view.replaceChildren(el('div', { class: 'wrap' },
      el('div', { class: 'panel bad' },
        el('h2', {}, 'Something went wrong'),
        el('p', { style: 'margin:.5rem 0 1rem' }, err.message),
        el('button', { class: 'btn', onclick: retry }, 'Try again'))));
  }

  // selected student is remembered for the browser session
  function getSid() { try { return Number(sessionStorage.getItem('dss.student')) || 0; } catch (e) { return 0; } }
  function setSid(id) { try { sessionStorage.setItem('dss.student', String(id || '')); } catch (e) { /* ignore */ } }

  // ------------------------------------------------------------ dialogs
  function confirmDialog(title, message, okLabel) {
    return new Promise(resolve => {
      const dlg = el('dialog', { 'aria-labelledby': 'cd-title' });
      const done = v => { dlg.close(); dlg.remove(); resolve(v); };
      dlg.append(el('div', { class: 'dlg' },
        el('h2', { id: 'cd-title' }, title),
        el('p', { style: 'margin-bottom:1.2rem' }, message),
        el('div', { class: 'dlg-actions' },
          el('button', { class: 'btn ghost', type: 'button', onclick: () => done(false) }, 'Cancel'),
          el('button', { class: 'btn danger', type: 'button', onclick: () => done(true) }, okLabel || 'Delete'))));
      dlg.addEventListener('cancel', e => { e.preventDefault(); done(false); });
      document.body.append(dlg);
      dlg.showModal();
    });
  }

  /** fields: [{name,label,type,required,hint,options,attrs,value}] ; onSubmit(values) must throw ApiFail on errors */
  function formDialog({ title, fields, values, submitLabel, onSubmit }) {
    const dlg = el('dialog', { 'aria-labelledby': 'fd-title' });
    const errBox = el('div', { class: 'form-error', hidden: true, role: 'alert' });
    const inputs = {};
    const errEls = {};
    const form = el('form', { novalidate: true });
    form.append(el('h2', { id: 'fd-title' }, title), errBox);
    fields.forEach(f => {
      const id = 'f-' + f.name;
      let input;
      const val = values && values[f.name] != null ? values[f.name] : (f.value != null ? f.value : '');
      if (f.type === 'select') {
        input = el('select', { id, name: f.name }, f.options.map(o => el('option', { value: o[0] }, o[1])));
        input.value = String(val);
      } else if (f.type === 'textarea') {
        input = el('textarea', { id, name: f.name, maxlength: f.max }, val);
      } else {
        input = el('input', Object.assign({ id, name: f.name, type: f.type || 'text', value: val, maxlength: f.max }, f.attrs || {}));
      }
      if (f.required) input.setAttribute('aria-required', 'true');
      const err = el('div', { class: 'err', id: id + '-err', hidden: true });
      errEls[f.name] = err; inputs[f.name] = input;
      input.setAttribute('aria-describedby', id + '-err');
      form.append(el('div', { class: 'field' },
        el('label', { for: id }, f.label + (f.required ? ' *' : '')), input, f.hint && el('div', { class: 'hint' }, f.hint), err));
    });
    const submit = el('button', { class: 'btn', type: 'submit' }, submitLabel || 'Save');
    form.append(el('div', { class: 'dlg-actions' },
      el('button', { class: 'btn ghost', type: 'button', onclick: () => { dlg.close(); dlg.remove(); } }, 'Cancel'), submit));

    function showErrors(fieldsErr, general) {
      Object.keys(inputs).forEach(k => { errEls[k].hidden = true; inputs[k].removeAttribute('aria-invalid'); });
      Object.entries(fieldsErr || {}).forEach(([k, m]) => {
        if (errEls[k]) { errEls[k].textContent = m; errEls[k].hidden = false; inputs[k].setAttribute('aria-invalid', 'true'); }
      });
      errBox.hidden = !general; errBox.textContent = general || '';
      const first = form.querySelector('[aria-invalid="true"]');
      if (first) first.focus();
    }

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const out = {}; const local = {};
      fields.forEach(f => {
        const v = inputs[f.name].value.trim();
        out[f.name] = v;
        if (f.required && v === '') local[f.name] = f.label + ' is required.';
      });
      if (Object.keys(local).length) return showErrors(local, 'Please correct the highlighted fields.');
      submit.disabled = true; submit.textContent = 'Saving…';
      try {
        await onSubmit(out);
        dlg.close(); dlg.remove();
      } catch (err) {
        showErrors(err.fields, err.message);
      } finally { submit.disabled = false; submit.textContent = submitLabel || 'Save'; }
    });

    dlg.append(form);
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    const first = form.querySelector('input,select,textarea'); if (first) first.focus();
  }

  function dataTable(cols, rows) {
    const t = el('table', {},
      el('thead', {}, el('tr', {}, cols.map(c => el('th', { class: c.cls || '', scope: 'col' }, c.label)))),
      el('tbody', {}, rows.map(r => el('tr', {}, cols.map(c => el('td', { class: c.cls || '' }, c.render(r)))))));
    return el('div', { class: 'table-wrap' }, t);
  }

  function emptyState(title, text, btnLabel, onClick) {
    return el('div', { class: 'empty' }, el('h3', {}, title), el('p', {}, text),
      btnLabel && el('button', { class: 'btn', onclick: onClick }, btnLabel));
  }

  function pageHead(title, sub, actions) {
    return el('div', { class: 'page-head' }, el('div', {}, el('h1', { style: 'font-size:clamp(1.6rem,3vw,2.2rem)' }, title), sub && el('p', {}, sub)), actions);
  }

  // ------------------------------------------------------------ Recommendation page
  async function pageHome() {
    loading('Loading students…');
    let students, specs;
    try { [students, specs] = await Promise.all([api('GET', 'students'), api('GET', 'specializations')]); }
    catch (e) { return failure(e, pageHome); }

    const sceneHost = el('div', { id: 'scene' });
    const select = el('select', { id: 'student-pick', 'aria-label': 'Student' },
      el('option', { value: '' }, students.length ? 'Choose a student…' : 'No students yet'),
      students.map(s => el('option', { value: s.id }, s.full_name)));
    const result = el('div', { class: 'stack', 'aria-live': 'polite' });
    const calcBtn = el('button', { class: 'btn', disabled: true }, 'Calculate');

    const hero = el('section', { class: 'hero' }, el('div', { class: 'hero-in' },
      el('div', {},
        el('h1', {}, 'Find the specialization that fits your profile'),
        el('p', { class: 'lead' }, 'Each option is scored against your own ratings and the criteria weights, using a weighted sum model. You see the ranking and how every criterion contributed.'),
        el('div', { class: 'row', style: 'margin-top:1.5rem;max-width:30rem' },
          el('div', { style: 'flex:1;min-width:12rem' }, select), calcBtn)),
      el('div', {}, sceneHost, el('p', { class: 'scene-note' }, 'Pillar height follows the weighted score from the latest calculation.'))));

    view.replaceChildren(hero, el('div', { class: 'wrap' }, result));
    DSSScene.init(sceneHost);
    DSSScene.set(specs.map(s => ({ name: s.name, value: null, top: false })));

    if (!students.length) {
      result.append(emptyState('Add a student to begin', 'Recommendations are calculated from a student’s saved scores.', 'Add a student', () => { location.hash = '#/students'; }));
      return;
    }

    async function run() {
      const id = Number(select.value);
      setSid(id);
      calcBtn.disabled = !id;
      if (!id) { result.replaceChildren(); DSSScene.set(specs.map(s => ({ name: s.name, value: null, top: false }))); return; }
      result.replaceChildren(el('div', { class: 'loading' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Calculating…'));
      try {
        const data = await api('GET', 'calculate', { params: { student_id: id } });
        renderResult(result, data, specs);
      } catch (e) {
        result.replaceChildren(el('div', { class: 'panel bad' }, el('strong', {}, e.message)));
        DSSScene.set(specs.map(s => ({ name: s.name, value: null, top: false })));
      }
    }
    select.addEventListener('change', run);
    calcBtn.addEventListener('click', run);
    const saved = getSid();
    if (saved && students.some(s => s.id === saved)) { select.value = String(saved); run(); }
  }

  function renderResult(box, d, specs) {
    const kids = [];
    const resetScene = () => DSSScene.set(specs.map(s => ({ name: s.name, value: null, top: false })));
    const who = el('p', { class: 'muted' }, 'Student: ', el('strong', {}, d.student.full_name),
      d.student.career_goal ? ' · Career goal: ' + d.student.career_goal : '');

    if (d.status === 'invalid') {
      resetScene();
      kids.push(who, el('div', { class: 'panel bad' }, el('h2', {}, 'The criteria are not ready'),
        el('ul', {}, d.problems.map(p => el('li', {}, p))),
        el('p', { style: 'margin-top:1rem' }, el('a', { class: 'btn', href: '#/criteria' }, 'Fix criteria'))));
      box.replaceChildren(...kids); return;
    }
    if (d.status === 'incomplete') {
      resetScene();
      const bySpec = {};
      d.missing.forEach(m => { (bySpec[m.specialization] = bySpec[m.specialization] || []).push(m.criterion); });
      kids.push(who, el('div', { class: 'panel warn' },
        el('h2', {}, 'No ranking yet: scores are missing'),
        el('p', { style: 'margin:.5rem 0' }, d.problems[0]),
        el('ul', {}, Object.entries(bySpec).map(([s, cs]) => el('li', {}, el('strong', {}, s), ': ', cs.join(', ')))),
        el('p', { style: 'margin-top:1rem' }, el('a', { class: 'btn', href: '#/scores' }, 'Enter scores'))));
      box.replaceChildren(...kids); return;
    }

    const rows = d.ranking, p = d.tie_precision;
    DSSScene.set(specs.map(s => {
      const r = rows.find(x => x.specialization_id === s.id);
      return { name: s.name, value: r ? r.score : null, top: !!r && r.rank === 1 };
    }));

    const reco = d.recommendation;
    kids.push(who, el('section', { class: 'panel flat reco' },
      el('h2', {}, reco.type === 'tie' ? 'Tie for first: ' + reco.specializations.map(s => s.name).join(' and ') : 'Recommended: ' + reco.specializations[0].name),
      el('ul', {}, reco.explanation.lines.map(l => el('li', {}, l)))));

    kids.push(el('section', {},
      el('h2', { style: 'margin-bottom:.75rem' }, 'Ranking'),
      dataTable([
        { label: 'Rank', render: r => String(r.rank) },
        { label: 'Specialization', render: r => r.name },
        { label: 'Weighted score', render: r => el('div', { class: 'score-cell' },
            el('div', { class: 'bar' + (r.rank === 1 ? ' top' : '') }, el('i', { style: 'width:' + (r.score * 100).toFixed(1) + '%' })),
            el('span', { style: 'font-variant-numeric:tabular-nums' }, f4(r.score))) },
        { label: 'Note', render: r => r.tied ? el('span', { class: 'chip tie' }, 'Tied at ' + f4(r.score_rounded)) : (r.rank === 1 ? el('span', { class: 'chip ok' }, 'Recommended') : '') },
      ], rows),
      el('p', { class: 'small muted', style: 'margin-top:.5rem' }, 'Scores are compared at ' + p + ' decimal places. Equal scores share a rank.')));

    kids.push(el('section', { class: 'panel chart' },
      el('h2', { style: 'margin-bottom:.25rem' }, 'Where each score comes from'),
      el('p', { class: 'muted small', style: 'margin-bottom:.75rem' }, 'Each segment is a criterion’s weighted contribution. A full bar would be 1.0.'),
      el('div', { class: 'chart-scroll' }, stackedChart(rows)), legend(d.criteria)));

    const detail = el('section', {}, el('h2', { style: 'margin-bottom:.75rem' }, 'Score breakdown'));
    rows.forEach(r => {
      detail.append(el('details', { class: 'breakdown' },
        el('summary', {}, el('span', {}, r.rank + '. ' + r.name), el('span', { style: 'font-variant-numeric:tabular-nums' }, f4(r.score))),
        dataTable([
          { label: 'Criterion', render: b => b.criterion },
          { label: 'Direction', render: b => b.direction === 'max' ? 'Higher is better' : 'Lower is better' },
          { label: 'Score (1–10)', cls: 'num', render: b => String(b.raw) },
          { label: 'Normalized', cls: 'num', render: b => f3(b.normalized) },
          { label: 'Weight', cls: 'num', render: b => f3(b.weight) },
          { label: 'Contribution', cls: 'num', render: b => f4(b.contribution) },
        ], r.breakdown)));
    });
    kids.push(detail);
    kids.push(el('p', { class: 'small muted' },
      'Normalization: higher-is-better criteria use value ÷ highest value; lower-is-better criteria use lowest value ÷ value. ' +
      'Contribution = weight × normalized value. Weighted score = sum of contributions.'));
    box.replaceChildren(...kids);
  }

  function legend(criteria) {
    return el('div', { class: 'legend' }, criteria.map((c, i) =>
      el('span', {}, el('i', { style: 'background:' + COLORS[i % COLORS.length] }), c.name + ' (' + f3(c.weight) + ')')));
  }

  function stackedChart(rows) {
    const W = 760, left = 30, right = 70, rowH = 52, top = 22, plotW = W - left - right;
    const H = top + rows.length * rowH + 28;
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Stacked bar chart of weighted contributions per specialization' });
    [0, 0.25, 0.5, 0.75, 1].forEach(t => {
      const x = left + t * plotW;
      s.append(svg('line', { x1: x, x2: x, y1: top - 6, y2: H - 24, stroke: '#d5dce6', 'stroke-width': 1 }),
               svg('text', { x, y: H - 8, 'text-anchor': 'middle', 'font-size': 12, fill: '#3b4a66' }, t.toFixed(2)));
    });
    rows.forEach((r, i) => {
      const y = top + i * rowH;
      s.append(svg('text', { x: 4, y: y + 12, 'font-size': 13, 'font-weight': 600 }, (r.rank) + '. ' + r.name));
      let x = left;
      r.breakdown.forEach((b, j) => {
        const w = b.contribution * plotW;
        const seg = svg('rect', { x, y: y + 20, width: Math.max(w, 0), height: 22, fill: COLORS[j % COLORS.length], stroke: '#fff', 'stroke-width': 1 },
          svg('title', {}, `${b.criterion}: ${f4(b.contribution)}`));
        s.append(seg);
        x += w;
      });
      s.append(svg('text', { x: x + 8, y: y + 36, 'font-size': 13, 'font-weight': 600 }, f4(r.score)));
    });
    return s;
  }

  // ------------------------------------------------------------ Students
  const studentFields = [
    { name: 'full_name', label: 'Full name', required: true, max: 120 },
    { name: 'email', label: 'Email', type: 'email', max: 160, hint: 'Optional. Must be unique.' },
    { name: 'gpa', label: 'GPA (0–20)', type: 'number', attrs: { min: 0, max: 20, step: '0.01' } },
    { name: 'strengths', label: 'Strengths', max: 255, hint: 'For example: algorithms, statistics.' },
    { name: 'interests', label: 'Interests', max: 255 },
    { name: 'career_goal', label: 'Career goal', max: 255 },
  ];

  async function pageStudents() {
    loading('Loading students…');
    let rows;
    try { rows = await api('GET', 'students'); } catch (e) { return failure(e, pageStudents); }
    const add = () => formDialog({ title: 'Add student', fields: studentFields, submitLabel: 'Add student',
      onSubmit: async v => { await api('POST', 'students', { body: v }); toast('Student added.'); pageStudents(); } });
    const edit = r => formDialog({ title: 'Edit student', fields: studentFields, values: r, submitLabel: 'Save changes',
      onSubmit: async v => { await api('PUT', 'students', { id: r.id, body: v }); toast('Student updated.'); pageStudents(); } });
    const del = async r => {
      if (!await confirmDialog('Delete ' + r.full_name + '?', 'This also deletes their ' + r.scores_count + ' saved score(s). This cannot be undone.')) return;
      try { await api('DELETE', 'students', { id: r.id }); if (getSid() === r.id) setSid(0); toast('Student deleted.'); pageStudents(); }
      catch (e) { toast(e.message, true); }
    };
    const body = rows.length ? dataTable([
      { label: 'Name', render: r => el('strong', {}, r.full_name) },
      { label: 'Email', render: r => r.email || '—' },
      { label: 'GPA', cls: 'num', render: r => r.gpa == null ? '—' : r.gpa.toFixed(2) },
      { label: 'Strengths', render: r => r.strengths || '—' },
      { label: 'Interests', render: r => r.interests || '—' },
      { label: 'Career goal', render: r => r.career_goal || '—' },
      { label: 'Saved scores', cls: 'num', render: r => String(r.scores_count) },
      { label: '', cls: 'actions', render: r => [
        el('button', { class: 'btn ghost small', onclick: () => { setSid(r.id); location.hash = '#/'; } }, 'Recommend'),
        el('button', { class: 'btn ghost small', onclick: () => edit(r) }, 'Edit'),
        el('button', { class: 'btn ghost small', onclick: () => del(r) }, 'Delete')] },
    ], rows) : emptyState('No students yet', 'Add a student to record their profile and scores.', 'Add student', add);
    view.replaceChildren(el('div', { class: 'wrap' },
      pageHead('Students', 'Profiles used to personalise each recommendation.', el('button', { class: 'btn', onclick: add }, 'Add student')), body));
  }

  // ------------------------------------------------------------ Specializations
  const specFields = [
    { name: 'name', label: 'Name', required: true, max: 120 },
    { name: 'description', label: 'Description', type: 'textarea', max: 500 },
  ];
  async function pageSpecs() {
    loading('Loading specializations…');
    let rows;
    try { rows = await api('GET', 'specializations'); } catch (e) { return failure(e, pageSpecs); }
    const add = () => formDialog({ title: 'Add specialization', fields: specFields, submitLabel: 'Add specialization',
      onSubmit: async v => { await api('POST', 'specializations', { body: v }); toast('Specialization added.'); pageSpecs(); } });
    const edit = r => formDialog({ title: 'Edit specialization', fields: specFields, values: r, submitLabel: 'Save changes',
      onSubmit: async v => { await api('PUT', 'specializations', { id: r.id, body: v }); toast('Specialization updated.'); pageSpecs(); } });
    const del = async r => {
      if (!await confirmDialog('Delete ' + r.name + '?', 'All scores saved for this specialization are deleted too. This cannot be undone.')) return;
      try { await api('DELETE', 'specializations', { id: r.id }); toast('Specialization deleted.'); pageSpecs(); }
      catch (e) { toast(e.message, true); }
    };
    const body = rows.length ? dataTable([
      { label: 'Name', render: r => el('strong', {}, r.name) },
      { label: 'Description', render: r => r.description || '—' },
      { label: '', cls: 'actions', render: r => [
        el('button', { class: 'btn ghost small', onclick: () => edit(r) }, 'Edit'),
        el('button', { class: 'btn ghost small', onclick: () => del(r) }, 'Delete')] },
    ], rows) : emptyState('No specializations yet', 'Add at least two options to compare.', 'Add specialization', add);
    view.replaceChildren(el('div', { class: 'wrap' },
      pageHead('Specializations', 'The options being compared. At least two are needed for a ranking.', el('button', { class: 'btn', onclick: add }, 'Add specialization')), body));
  }

  // ------------------------------------------------------------ Criteria
  const dirLabel = d => d === 'max' ? 'Maximize (higher is better)' : 'Minimize (lower is better)';
  const critFields = [
    { name: 'name', label: 'Name', required: true, max: 120 },
    { name: 'direction', label: 'Direction', type: 'select', options: [['max', 'Maximize (higher is better)'], ['min', 'Minimize (lower is better)']] },
    { name: 'weight', label: 'Weight (0–1)', type: 'number', required: true, attrs: { min: 0, max: 1, step: '0.01' }, hint: 'All weights must add up to 1 before a result is calculated.' },
    { name: 'sort_order', label: 'Display order', type: 'number', attrs: { min: 0, max: 1000, step: '1' } },
  ];
  async function pageCriteria() {
    loading('Loading criteria…');
    let data;
    try { data = await api('GET', 'criteria'); } catch (e) { return failure(e, pageCriteria); }
    const rows = data.items;
    const add = () => formDialog({ title: 'Add criterion', fields: critFields, values: { direction: 'max', weight: '0', sort_order: String(rows.length + 1) }, submitLabel: 'Add criterion',
      onSubmit: async v => { await api('POST', 'criteria', { body: v }); toast('Criterion added.'); pageCriteria(); } });
    const edit = r => formDialog({ title: 'Edit criterion', fields: critFields, values: r, submitLabel: 'Save changes',
      onSubmit: async v => { await api('PUT', 'criteria', { id: r.id, body: v }); toast('Criterion updated.'); pageCriteria(); } });
    const del = async r => {
      if (!await confirmDialog('Delete ' + r.name + '?', 'All scores saved for this criterion are deleted too, and the remaining weights may no longer add up to 1.')) return;
      try { await api('DELETE', 'criteria', { id: r.id }); toast('Criterion deleted.'); pageCriteria(); }
      catch (e) { toast(e.message, true); }
    };

    const table = rows.length ? dataTable([
      { label: 'Criterion', render: r => el('strong', {}, r.name) },
      { label: 'Direction', render: r => dirLabel(r.direction) },
      { label: 'Weight', cls: 'num', render: r => f4(r.weight) },
      { label: 'Order', cls: 'num', render: r => String(r.sort_order) },
      { label: '', cls: 'actions', render: r => [
        el('button', { class: 'btn ghost small', onclick: () => edit(r) }, 'Edit'),
        el('button', { class: 'btn ghost small', onclick: () => del(r) }, 'Delete')] },
    ], rows) : emptyState('No criteria yet', 'Add the factors you want to weigh, such as programming or career opportunities.', 'Add criterion', add);

    view.replaceChildren(el('div', { class: 'wrap stack' },
      pageHead('Criteria and weights', 'Each criterion is rated from 1 to 10. Weights decide how much each one counts.', el('button', { class: 'btn', onclick: add }, 'Add criterion')),
      rows.length ? weightsPanel(rows) : null, table));
  }

  function weightsPanel(rows) {
    const inputs = {};
    const sumChip = el('span', { class: 'chip' });
    const save = el('button', { class: 'btn' }, 'Save weights');
    const bars = {};
    const grid = el('div', { class: 'weights-grid' });
    rows.forEach((r, i) => {
      const inp = el('input', { type: 'number', min: 0, max: 1, step: '0.01', value: r.weight.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') || '0', 'aria-label': 'Weight for ' + r.name });
      const bar = el('div', { class: 'bar' }, el('i', { style: 'background:' + COLORS[i % COLORS.length] }));
      inputs[r.id] = inp; bars[r.id] = bar;
      inp.addEventListener('input', refresh);
      grid.append(el('div', { class: 'weight-row' }, el('span', {}, r.name), inp, bar));
    });
    const sum = () => rows.reduce((a, r) => a + (parseFloat(inputs[r.id].value) || 0), 0);
    function refresh() {
      const s = sum();
      const ok = Math.abs(s - 1) <= 0.0001 && rows.every(r => { const v = parseFloat(inputs[r.id].value); return v >= 0 && v <= 1; });
      sumChip.className = 'chip ' + (ok ? 'ok' : 'bad');
      sumChip.textContent = 'Total ' + s.toFixed(4) + (ok ? ' · ready' : ' · must equal 1');
      save.disabled = !ok;
      rows.forEach(r => { const v = Math.min(Math.max(parseFloat(inputs[r.id].value) || 0, 0), 1); bars[r.id].firstChild.style.width = (v * 100) + '%'; });
    }
    save.addEventListener('click', async () => {
      const weights = {}; rows.forEach(r => { weights[r.id] = parseFloat(inputs[r.id].value); });
      save.disabled = true;
      try { await api('PUT', 'criteria', { action: 'weights', body: { weights } }); toast('Weights saved.'); pageCriteria(); }
      catch (e) { toast(e.message, true); refresh(); }
    });
    const rescale = el('button', { class: 'btn ghost', onclick: () => {
      const s = sum(); if (s <= 0) return toast('Enter at least one weight above 0.', true);
      rows.forEach(r => { inputs[r.id].value = String(Math.round((parseFloat(inputs[r.id].value) || 0) / s * 10000) / 10000); });
      refresh();
    } }, 'Rescale to 1');
    refresh();
    return el('section', { class: 'panel' },
      el('div', { class: 'row between', style: 'margin-bottom:1rem' }, el('h2', {}, 'Weights'), sumChip),
      grid,
      el('div', { class: 'row', style: 'margin-top:1rem' }, save, rescale,
        el('span', { class: 'small muted' }, 'Rescale keeps the proportions and makes the total 1.')));
  }

  // ------------------------------------------------------------ Scores
  async function pageScores() {
    loading('Loading…');
    let students, specs, crit;
    try { [students, specs, crit] = await Promise.all([api('GET', 'students'), api('GET', 'specializations'), api('GET', 'criteria')]); }
    catch (e) { return failure(e, pageScores); }
    const criteria = crit.items;
    const head = pageHead('Scores', 'Rate every specialization on every criterion, from 1 (low) to 10 (high). For lower-is-better criteria such as difficulty, a higher number still means harder.');

    if (!students.length) return view.replaceChildren(el('div', { class: 'wrap stack' }, head, emptyState('Add a student first', 'Scores belong to a student.', 'Add student', () => { location.hash = '#/students'; })));
    if (specs.length < 1 || criteria.length < 1) return view.replaceChildren(el('div', { class: 'wrap stack' }, head, emptyState('Nothing to score yet', 'Add specializations and criteria first.', 'Go to criteria', () => { location.hash = '#/criteria'; })));

    let sid = getSid();
    if (!students.some(s => s.id === sid)) sid = students[0].id;
    const pick = el('select', { id: 'score-student', 'aria-label': 'Student' }, students.map(s => el('option', { value: s.id }, s.full_name)));
    pick.value = String(sid);
    const area = el('div', { class: 'stack' });
    pick.addEventListener('change', () => { sid = Number(pick.value); setSid(sid); load(); });
    view.replaceChildren(el('div', { class: 'wrap stack' }, head, el('div', { style: 'max-width:22rem' }, el('label', { for: 'score-student' }, 'Student'), pick), area));

    async function load() {
      area.replaceChildren(el('div', { class: 'loading' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Loading scores…'));
      let saved;
      try { saved = await api('GET', 'evaluations', { params: { student_id: sid } }); }
      catch (e) { area.replaceChildren(el('div', { class: 'panel bad' }, e.message)); return; }
      renderMatrix(saved);
    }

    function renderMatrix(saved) {
      const orig = {}; saved.forEach(s => { orig[s.specialization_id + '-' + s.criterion_id] = s.score; });
      const cells = {};
      const total = specs.length * criteria.length;
      const msg = el('div', { class: 'form-error', hidden: true, role: 'alert' });
      const meterBar = el('i');
      const meterTxt = el('span', { class: 'small muted' });
      const saveBtn = el('button', { class: 'btn' }, 'Save changes');
      const body = el('tbody');
      specs.forEach(sp => {
        const tr = el('tr', {}, el('th', { scope: 'row' }, sp.name));
        criteria.forEach(c => {
          const key = sp.id + '-' + c.id;
          const inp = el('input', { type: 'number', min: 1, max: 10, step: 1, inputmode: 'numeric', value: orig[key] != null ? orig[key] : '', 'aria-label': sp.name + ', ' + c.name });
          const td = el('td', {}, inp);
          cells[key] = { inp, td, sp, c };
          inp.addEventListener('input', refresh);
          tr.append(td);
        });
        body.append(tr);
      });

      function parse(key) {
        const raw = cells[key].inp.value.trim();
        if (raw === '') return { empty: true };
        const n = Number(raw);
        return Number.isInteger(n) && n >= 1 && n <= 10 ? { value: n } : { invalid: true };
      }
      function refresh() {
        let filled = 0, changes = 0, invalid = 0;
        Object.keys(cells).forEach(k => {
          const p = parse(k), td = cells[k].td, o = orig[k];
          const changed = p.invalid || (p.empty ? o != null : p.value !== o);
          cells[k].inp.toggleAttribute('aria-invalid', !!p.invalid);
          if (p.invalid) cells[k].inp.setAttribute('aria-invalid', 'true');
          td.className = (p.empty ? 'missing' : '') + (changed && !p.empty ? ' changed' : '');
          if (!p.empty && !p.invalid) filled++;
          if (changed) changes++;
          if (p.invalid) invalid++;
        });
        meterBar.style.width = (filled / total * 100) + '%';
        meterTxt.textContent = filled + ' of ' + total + ' scores filled';
        saveBtn.disabled = changes === 0 || invalid > 0;
        saveBtn.textContent = changes ? 'Save changes (' + changes + ')' : 'Save changes';
        msg.hidden = invalid === 0;
        msg.textContent = invalid ? 'Scores must be whole numbers from 1 to 10.' : '';
      }

      saveBtn.addEventListener('click', async () => {
        const out = []; let removals = 0;
        Object.entries(cells).forEach(([k, cell]) => {
          const p = parse(k), o = orig[k];
          if (p.empty && o != null) { out.push({ specialization_id: cell.sp.id, criterion_id: cell.c.id, score: null }); removals++; }
          else if (!p.empty && !p.invalid && p.value !== o) out.push({ specialization_id: cell.sp.id, criterion_id: cell.c.id, score: p.value });
        });
        if (removals && !await confirmDialog('Remove ' + removals + ' saved score(s)?', 'Cells you emptied will be deleted, and the ranking will be incomplete until they are filled again.', 'Remove and save')) return;
        saveBtn.disabled = true;
        try { const r = await api('POST', 'evaluations', { action: 'bulk', body: { student_id: sid, cells: out } }); toast('Saved ' + r.saved + ', removed ' + r.deleted + '.'); load(); }
        catch (e) { toast(e.message, true); refresh(); }
      });

      const clearAll = el('button', { class: 'btn ghost', onclick: async () => {
        if (!saved.length) return toast('This student has no saved scores.');
        if (!await confirmDialog('Delete all scores for this student?', saved.length + ' saved score(s) will be deleted. This cannot be undone.', 'Delete all')) return;
        try { await api('DELETE', 'evaluations', { action: 'student', params: { student_id: sid } }); toast('Scores deleted.'); load(); }
        catch (e) { toast(e.message, true); }
      } }, 'Delete all scores');

      const table = el('div', { class: 'table-wrap matrix' }, el('table', {},
        el('thead', {}, el('tr', {}, el('th', {}, 'Specialization'),
          criteria.map(c => el('th', { class: 'num', scope: 'col' }, c.name, el('small', {}, c.direction === 'max' ? 'higher is better' : 'lower is better'))))),
        body));

      area.replaceChildren(
        el('div', { class: 'row between' }, el('div', { class: 'row' }, el('div', { class: 'meter', 'aria-hidden': 'true' }, meterBar), meterTxt),
          el('div', { class: 'row' }, clearAll, el('a', { class: 'btn ghost', href: '#/', onclick: () => setSid(sid) }, 'See recommendation'), saveBtn)),
        msg, table);
      refresh();
    }
    load();
  }

  // ------------------------------------------------------------ router
  const routes = { '': pageHome, students: pageStudents, specializations: pageSpecs, criteria: pageCriteria, scores: pageScores };
  function route() {
    const name = (location.hash.replace(/^#\/?/, '') || '').split('?')[0];
    const page = routes[name] || pageHome;
    document.querySelectorAll('#nav a').forEach(a => {
      if (a.dataset.route === (routes[name] ? name : '')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    page();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
})();
