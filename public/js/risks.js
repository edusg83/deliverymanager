const RisksModule = (() => {
  let risks = [];
  let services = [];

  const PROB_ORDER  = { Alta: 3, Media: 2, Baja: 1 };
  const IMPACT_ORDER = { Critico: 4, Alto: 3, Medio: 2, Bajo: 1 };
  const STATUS_COLORS = { Abierto: 'danger', Mitigado: 'warning', Cerrado: 'success', 'En seguimiento': 'info' };

  async function render() {
    try {
      [risks, services] = await Promise.all([App.api('/api/risks'), App.api('/api/services')]);
      draw();
    } catch (e) {
      document.getElementById('page-content').innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  function draw() {
    const activeRisks = risks.filter(r => r.status !== 'Cerrado');
    document.getElementById('page-content').innerHTML = `
    <div class="section-header">
      <h2><i class="bi bi-exclamation-triangle-fill me-2 text-warning"></i>Registro de Riesgos</h2>
      <button class="btn btn-primary btn-sm" onclick="RisksModule.openAdd()">
        <i class="bi bi-plus-lg me-1"></i>Nuevo Riesgo
      </button>
    </div>

    <!-- KPIs riesgos -->
    <div class="row g-2 mb-4">
      ${[
        { label: 'Criticos', val: risks.filter(r => r.impact === 'Critico' && r.status !== 'Cerrado').length, cls: 'red' },
        { label: 'Altos',    val: risks.filter(r => r.impact === 'Alto'    && r.status !== 'Cerrado').length, cls: 'amber' },
        { label: 'Medios',   val: risks.filter(r => r.impact === 'Medio'   && r.status !== 'Cerrado').length, cls: 'cyan' },
        { label: 'Cerrados', val: risks.filter(r => r.status === 'Cerrado').length,                           cls: 'teal' },
      ].map(k => `
      <div class="col-6 col-md-3">
        <div class="kpi-card py-3">
          <div class="kpi-icon ${k.cls}"><i class="bi bi-shield-fill-exclamation"></i></div>
          <div><div class="kpi-label">${k.label}</div><div class="kpi-value">${k.val}</div></div>
        </div>
      </div>`).join('')}
    </div>

    <div class="row g-3">
      <!-- Matrix -->
      <div class="col-12 col-lg-4">
        <div class="card h-100">
          <div class="card-body">
            <div class="card-title mb-3">Matriz Probabilidad / Impacto</div>
            ${buildMatrix(activeRisks)}
          </div>
        </div>
      </div>

      <!-- Table -->
      <div class="col-12 col-lg-8">
        <div class="card">
          <div class="card-body p-0">
            <div class="d-flex align-items-center justify-content-between p-3 border-bottom">
              <strong>${risks.length} riesgos totales</strong>
              <select class="form-select form-select-sm w-auto" id="risk-filter" onchange="RisksModule.filterByService(this.value)">
                <option value="">Todos los servicios</option>
                ${services.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}
              </select>
            </div>
            <div id="risks-table">
              ${buildTable(risks)}
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  function buildMatrix(activeRisks) {
    const probs  = ['Alta', 'Media', 'Baja'];
    const impacts = ['Bajo', 'Medio', 'Alto', 'Critico'];

    // Color mapping
    const matrixColor = (prob, impact) => {
      const score = PROB_ORDER[prob] * IMPACT_ORDER[impact];
      if (score >= 9) return 'rm-critical';
      if (score >= 6) return 'rm-high';
      if (score >= 3) return 'rm-medium';
      return 'rm-low';
    };

    let rows = '';
    probs.forEach(prob => {
      rows += `<div class="rm-label">${prob}</div>`;
      impacts.forEach(impact => {
        const count = activeRisks.filter(r => r.probability === prob && r.impact === impact).length;
        const cls = matrixColor(prob, impact);
        rows += `<div class="risk-matrix-cell ${cls}" title="${prob} / ${impact}" onclick="RisksModule.filterMatrix('${prob}','${impact}')">
          ${count > 0 ? `<strong>${count}</strong>` : ''}
        </div>`;
      });
    });

    return `
    <div class="risk-matrix">
      ${rows}
      <div></div>
      ${impacts.map(i => `<div class="rm-label-h" style="font-size:9px">${i}</div>`).join('')}
    </div>
    <div class="text-center mt-2 text-muted-sm">Haz click en una celda para filtrar</div>`;
  }

  function buildTable(riskList) {
    if (!riskList.length) return '<div class="empty-state"><i class="bi bi-shield-check"></i><p>No hay riesgos</p></div>';

    const sorted = [...riskList].sort((a, b) => {
      const scoreA = (PROB_ORDER[a.probability] || 0) * (IMPACT_ORDER[a.impact] || 0);
      const scoreB = (PROB_ORDER[b.probability] || 0) * (IMPACT_ORDER[b.impact] || 0);
      return scoreB - scoreA;
    });

    return `
    <table class="table table-hover mb-0">
      <thead><tr>
        <th>Riesgo</th><th>Servicio</th><th>Prob.</th><th>Impacto</th><th>Estado</th><th>Vencimiento</th><th>Acciones</th>
      </tr></thead>
      <tbody>
        ${sorted.map(r => {
          const svc = services.find(s => s.id === r.serviceId);
          const impactBadge = { Critico: 'danger', Alto: 'warning', Medio: 'info', Bajo: 'secondary' }[r.impact] || 'secondary';
          const probBadge   = { Alta: 'danger', Media: 'warning', Baja: 'success' }[r.probability] || 'secondary';
          const due = r.dueDate ? daysUntil(r.dueDate) : null;
          const dueLabel = due === null ? '—' : due < 0 ? `<span class="text-danger">Vencido ${Math.abs(due)}d</span>` : due === 0 ? '<span class="text-danger">Hoy</span>' : `${due}d`;
          return `
          <tr>
            <td>
              <div class="fw-600" style="font-size:13px">${r.title}</div>
              <div class="text-muted-sm">${r.owner ? `<i class="bi bi-person me-1"></i>${r.owner}` : ''}</div>
            </td>
            <td>${svc ? `<span class="badge rounded-pill text-white" style="background:${svc.color};font-size:10px">${svc.name}</span>` : '—'}</td>
            <td><span class="badge bg-${probBadge}-subtle text-${probBadge}-emphasis">${r.probability || '—'}</span></td>
            <td><span class="badge bg-${impactBadge}">${r.impact || '—'}</span></td>
            <td><span class="badge bg-${STATUS_COLORS[r.status] || 'secondary'}">${r.status || '—'}</span></td>
            <td>${dueLabel}</td>
            <td>
              <div class="table-actions">
                <button class="btn btn-sm btn-outline-primary" onclick="RisksModule.openEdit('${r.id}')" title="Editar"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-sm btn-outline-info" onclick="RisksModule.showDetail('${r.id}')" title="Ver detalle"><i class="bi bi-eye"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="RisksModule.remove('${r.id}')" title="Eliminar"><i class="bi bi-trash"></i></button>
              </div>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
  }

  function filterByService(svcId) {
    const filtered = svcId ? risks.filter(r => r.serviceId === svcId) : risks;
    document.getElementById('risks-table').innerHTML = buildTable(filtered);
  }

  function filterMatrix(prob, impact) {
    const filtered = risks.filter(r => r.probability === prob && r.impact === impact);
    document.getElementById('risks-table').innerHTML = buildTable(filtered);
    const sel = document.getElementById('risk-filter');
    if (sel) sel.value = '';
  }

  function showDetail(id) {
    const r = risks.find(x => x.id === id);
    if (!r) return;
    const svc = services.find(s => s.id === r.serviceId);
    App.showModal({
      title: r.title,
      body: `
      <div class="row g-3">
        <div class="col-md-8">
          <label class="form-label">Descripcion</label>
          <p class="border rounded p-2 bg-light">${r.description || 'Sin descripcion'}</p>
          <label class="form-label">Plan de mitigacion</label>
          <p class="border rounded p-2 bg-light">${r.mitigation || 'Sin plan definido'}</p>
        </div>
        <div class="col-md-4">
          <div class="mb-2"><label class="form-label">Servicio</label><br>${svc?.name || '—'}</div>
          <div class="mb-2"><label class="form-label">Probabilidad</label><br>${r.probability || '—'}</div>
          <div class="mb-2"><label class="form-label">Impacto</label><br>${r.impact || '—'}</div>
          <div class="mb-2"><label class="form-label">Estado</label><br>${r.status || '—'}</div>
          <div class="mb-2"><label class="form-label">Responsable</label><br>${r.owner || '—'}</div>
          <div class="mb-2"><label class="form-label">Vencimiento</label><br>${fmtDate(r.dueDate)}</div>
        </div>
      </div>`,
      hideFooter: true,
    });
  }

  function buildForm(r = {}) {
    const svcOptions = services.map(s =>
      `<option value="${s.id}" ${r.serviceId === s.id ? 'selected' : ''}>${s.name}</option>`
    ).join('');
    const opt = (val, cur) => `<option value="${val}" ${cur === val ? 'selected' : ''}>${val}</option>`;
    return `
    <div class="row g-3">
      <div class="col-12">
        <label class="form-label">Titulo del riesgo *</label>
        <input type="text" class="form-control" id="r-title" value="${r.title || ''}" />
      </div>
      <div class="col-12">
        <label class="form-label">Descripcion</label>
        <textarea class="form-control" id="r-desc" rows="3">${r.description || ''}</textarea>
      </div>
      <div class="col-md-6">
        <label class="form-label">Servicio</label>
        <select class="form-select" id="r-service">
          <option value="">Sin asignar</option>
          ${svcOptions}
        </select>
      </div>
      <div class="col-md-6">
        <label class="form-label">Responsable</label>
        <input type="text" class="form-control" id="r-owner" value="${r.owner || ''}" />
      </div>
      <div class="col-md-4">
        <label class="form-label">Probabilidad</label>
        <select class="form-select" id="r-prob">
          ${opt('Baja', r.probability)} ${opt('Media', r.probability)} ${opt('Alta', r.probability)}
        </select>
      </div>
      <div class="col-md-4">
        <label class="form-label">Impacto</label>
        <select class="form-select" id="r-impact">
          ${opt('Bajo', r.impact)} ${opt('Medio', r.impact)} ${opt('Alto', r.impact)} ${opt('Critico', r.impact)}
        </select>
      </div>
      <div class="col-md-4">
        <label class="form-label">Estado</label>
        <select class="form-select" id="r-status">
          ${opt('Abierto', r.status)} ${opt('En seguimiento', r.status)} ${opt('Mitigado', r.status)} ${opt('Cerrado', r.status)}
        </select>
      </div>
      <div class="col-md-6">
        <label class="form-label">Fecha limite</label>
        <input type="date" class="form-control" id="r-due" value="${r.dueDate || ''}" />
      </div>
      <div class="col-12">
        <label class="form-label">Plan de mitigacion</label>
        <textarea class="form-control" id="r-mitigation" rows="3">${r.mitigation || ''}</textarea>
      </div>
    </div>`;
  }

  function getFormData() {
    return {
      title:       document.getElementById('r-title').value.trim(),
      description: document.getElementById('r-desc').value.trim(),
      serviceId:   document.getElementById('r-service').value,
      owner:       document.getElementById('r-owner').value.trim(),
      probability: document.getElementById('r-prob').value,
      impact:      document.getElementById('r-impact').value,
      status:      document.getElementById('r-status').value,
      dueDate:     document.getElementById('r-due').value,
      mitigation:  document.getElementById('r-mitigation').value.trim(),
    };
  }

  function openAdd() {
    App.showModal({
      title: 'Nuevo Riesgo',
      body: buildForm(),
      onSave: async () => {
        const data = getFormData();
        if (!data.title) { App.toast('El titulo es obligatorio', 'error'); return; }
        try {
          const created = await App.api('/api/risks', { method: 'POST', body: JSON.stringify(data) });
          risks.push(created);
          App.hideModal();
          App.toast('Riesgo creado', 'success');
          draw();
        } catch (e) { App.toast(e.message, 'error'); }
      },
    });
  }

  function openEdit(id) {
    const r = risks.find(x => x.id === id);
    if (!r) return;
    App.showModal({
      title: 'Editar Riesgo',
      body: buildForm(r),
      onSave: async () => {
        const data = getFormData();
        if (!data.title) { App.toast('El titulo es obligatorio', 'error'); return; }
        try {
          const updated = await App.api(`/api/risks/${id}`, { method: 'PUT', body: JSON.stringify(data) });
          const idx = risks.findIndex(x => x.id === id);
          if (idx !== -1) risks[idx] = updated;
          App.hideModal();
          App.toast('Riesgo actualizado', 'success');
          draw();
        } catch (e) { App.toast(e.message, 'error'); }
      },
    });
  }

  function remove(id) {
    const r = risks.find(x => x.id === id);
    App.confirm(`Eliminar riesgo "${r?.title}"?`, async () => {
      try {
        await App.api(`/api/risks/${id}`, { method: 'DELETE' });
        risks = risks.filter(x => x.id !== id);
        App.toast('Riesgo eliminado', 'success');
        draw();
      } catch (e) { App.toast(e.message, 'error'); }
    });
  }

  return { render, filterByService, filterMatrix, showDetail, openAdd, openEdit, remove };
})();
