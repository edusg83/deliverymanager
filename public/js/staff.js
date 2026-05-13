const StaffModule = (() => {
  let staff = [];
  let services = [];

  async function render() {
    try {
      [staff, services] = await Promise.all([App.api('/api/staff'), App.api('/api/services')]);
      draw();
    } catch (e) {
      document.getElementById('page-content').innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  function draw(filterSvc = '') {
    const filtered = filterSvc ? staff.filter(p => p.serviceId === filterSvc) : staff;
    const svcOptions = services.map(s => `<option value="${s.id}">${s.name}</option>`).join('');

    const jiraSvcs = services.filter(s => s.jiraProject);

    document.getElementById('page-content').innerHTML = `
    <div class="section-header">
      <h2><i class="bi bi-people-fill me-2" style="color:var(--primary)"></i>Gestion de Equipo</h2>
      <div class="d-flex gap-2">
        <button class="btn btn-outline-success btn-sm" onclick="StaffModule.openSyncModal()">
          <i class="bi bi-file-earmark-excel me-1"></i>Sincronizar desde Excel
        </button>
        <button class="btn btn-primary btn-sm" onclick="StaffModule.openAdd()">
          <i class="bi bi-person-plus-fill me-1"></i>Anadir Persona
        </button>
      </div>
    </div>

    <!-- Filters -->
    <div class="card mb-3">
      <div class="card-body py-2">
        <div class="d-flex gap-2 align-items-center flex-wrap">
          <label class="form-label mb-0 fw-600">Filtrar por servicio:</label>
          <select class="form-select form-select-sm w-auto" id="staff-filter" onchange="StaffModule.filter(this.value)">
            <option value="">Todos</option>
            ${svcOptions}
          </select>
          <span class="text-muted-sm ms-auto">${filtered.length} personas</span>
        </div>
      </div>
    </div>

    <!-- By service groups -->
    ${buildTable(filtered)}`;

    const sel = document.getElementById('staff-filter');
    if (sel) sel.value = filterSvc;
  }

  function buildTable(filtered) {
    if (!filtered.length) return '<div class="empty-state"><i class="bi bi-people"></i><p>No hay personas que mostrar</p></div>';

    // Group by service
    const grouped = {};
    filtered.forEach(p => {
      const svc = services.find(s => s.id === p.serviceId) || { id: 'none', name: 'Sin Servicio', color: '#aaa' };
      if (!grouped[svc.id]) grouped[svc.id] = { svc, people: [] };
      grouped[svc.id].people.push(p);
    });

    return Object.values(grouped).map(({ svc, people }) => `
    <div class="card mb-3">
      <div class="card-header py-2" style="background:${svc.color}18;border-left:4px solid ${svc.color}">
        <div class="d-flex align-items-center justify-content-between">
          <span class="fw-600">${svc.name}</span>
          <span class="badge rounded-pill text-white" style="background:${svc.color}">${people.length} personas</span>
        </div>
      </div>
      <div class="card-body p-0">
        <table class="table table-hover mb-0">
          <thead>
            <tr>
              <th>Nº Empleado</th>
              <th>Persona</th>
              <th>Nivel Categoria</th>
              <th>Seniority</th>
              <th>Fecha Alta</th>
              <th>Fecha Baja</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${people.map(p => buildRow(p)).join('')}
          </tbody>
        </table>
      </div>
    </div>`).join('');
  }

  function buildRow(p) {
    const seniorityBadge = { Senior: 'primary', Middle: 'info', Junior: 'secondary' }[p.seniority] || 'secondary';
    return `
    <tr>
      <td><small class="text-muted">${p.empId || '—'}</small></td>
      <td>
        <div class="d-flex align-items-center gap-2">
          ${avatar(p.name)}
          <div class="fw-600">${p.name}</div>
        </div>
      </td>
      <td><small class="text-muted">${p.categoria || '—'}</small></td>
      <td><span class="badge bg-${seniorityBadge}-subtle text-${seniorityBadge}-emphasis">${p.seniority || '—'}</span></td>
      <td>${p.startDate || '—'}</td>
      <td>${p.endDate || '—'}</td>
      <td><span class="badge ${p.status === 'active' ? 'bg-success' : 'bg-secondary'}">${p.status === 'active' ? 'Activo' : 'Inactivo'}</span></td>
      <td>
        <div class="table-actions">
          <button class="btn btn-sm btn-outline-danger" onclick="StaffModule.remove('${p.id}')"><i class="bi bi-trash"></i></button>
        </div>
      </td>
    </tr>`;
  }

  function filter(svcId) { draw(svcId); }

  function buildForm(p = {}) {
    const svcOptions = services.map(s =>
      `<option value="${s.id}" ${p.serviceId === s.id ? 'selected' : ''}>${s.name}</option>`
    ).join('');
    return `
    <div class="row g-3">
      <div class="col-12">
        <label class="form-label">Nombre completo *</label>
        <input type="text" class="form-control" id="f-name" value="${p.name || ''}" required />
      </div>
      <div class="col-md-6">
        <label class="form-label">Nivel Categoria</label>
        <input type="text" class="form-control" id="f-categoria" value="${p.categoria || ''}" />
      </div>
      <div class="col-md-6">
        <label class="form-label">Seniority</label>
        <select class="form-select" id="f-seniority">
          <option ${p.seniority === 'Junior' ? 'selected' : ''}>Junior</option>
          <option ${p.seniority === 'Middle' ? 'selected' : ''}>Middle</option>
          <option ${(p.seniority === 'Senior' || !p.seniority) ? 'selected' : ''}>Senior</option>
        </select>
      </div>
      <div class="col-md-6">
        <label class="form-label">Fecha Alta</label>
        <input type="text" class="form-control" id="f-start" value="${p.startDate || ''}" />
      </div>
      <div class="col-md-6">
        <label class="form-label">Fecha Baja</label>
        <input type="text" class="form-control" id="f-end" value="${p.endDate || ''}" />
      </div>
      <div class="col-md-6">
        <label class="form-label">Servicio</label>
        <select class="form-select" id="f-service">
          <option value="">Sin asignar</option>
          ${svcOptions}
        </select>
      </div>
      <div class="col-md-6">
        <label class="form-label">Estado</label>
        <select class="form-select" id="f-status">
          <option value="active" ${p.status !== 'inactive' ? 'selected' : ''}>Activo</option>
          <option value="inactive" ${p.status === 'inactive' ? 'selected' : ''}>Inactivo</option>
        </select>
      </div>
    </div>`;
  }

  function getFormData() {
    return {
      name:      document.getElementById('f-name').value.trim(),
      categoria: document.getElementById('f-categoria').value.trim(),
      seniority: document.getElementById('f-seniority').value,
      startDate: document.getElementById('f-start').value.trim(),
      endDate:   document.getElementById('f-end').value.trim(),
      serviceId: document.getElementById('f-service').value,
      status:    document.getElementById('f-status').value,
    };
  }

  function openAdd() {
    App.showModal({
      title: 'Anadir Persona',
      body: buildForm(),
      onSave: async () => {
        const data = getFormData();
        if (!data.name) { App.toast('El nombre es obligatorio', 'error'); return; }
        try {
          const created = await App.api('/api/staff', { method: 'POST', body: JSON.stringify(data) });
          staff.push(created);
          App.hideModal();
          App.toast('Persona anadida correctamente', 'success');
          draw();
        } catch (e) { App.toast(e.message, 'error'); }
      },
    });
  }

  function openEdit(id) {
    const p = staff.find(x => x.id === id);
    if (!p) return;
    App.showModal({
      title: 'Editar Persona',
      body: buildForm(p),
      onSave: async () => {
        const data = getFormData();
        if (!data.name) { App.toast('El nombre es obligatorio', 'error'); return; }
        try {
          const updated = await App.api(`/api/staff/${id}`, { method: 'PUT', body: JSON.stringify(data) });
          const idx = staff.findIndex(x => x.id === id);
          if (idx !== -1) staff[idx] = updated;
          App.hideModal();
          App.toast('Persona actualizada', 'success');
          draw();
        } catch (e) { App.toast(e.message, 'error'); }
      },
    });
  }

  function remove(id) {
    const p = staff.find(x => x.id === id);
    App.confirm(`Eliminar a "${p?.name}"?`, async () => {
      try {
        await App.api(`/api/staff/${id}`, { method: 'DELETE' });
        staff = staff.filter(x => x.id !== id);
        App.toast('Persona eliminada', 'success');
        draw();
      } catch (e) { App.toast(e.message, 'error'); }
    });
  }

  // ── SYNC FROM EXCEL ───────────────────────────────────────────────────────
  async function openSyncModal() {
    App.showModal({
      title: 'Sincronizar equipo desde Excel',
      body: `
      <p class="text-muted-sm mb-3">
        Lee el fichero Excel configurado en <strong>Configuracion</strong> y sincroniza el equipo:
        añade nuevas personas, actualiza campos del Excel en las existentes y marca como inactivas
        las que ya no aparecen.
      </p>
      <div id="sync-preview">
        <div class="text-muted-sm"><div class="spinner-border spinner-border-sm me-2"></div>Leyendo Excel...</div>
      </div>`,
      onSave: () => confirmSync(),
    });

    // Cargar preview inmediatamente
    try {
      const data = await App.api('/api/excel/staff');
      const existingNames = new Set(staff.map(p => p.name.toLowerCase()));
      const toAdd    = data.people.filter(p => !existingNames.has(p.name.toLowerCase()));
      const toUpdate = data.people.filter(p =>  existingNames.has(p.name.toLowerCase()));
      const excelNames = new Set(data.people.map(p => p.name.toLowerCase()));
      const toDeact  = staff.filter(p => p.status === 'active' && !excelNames.has(p.name.toLowerCase()));

      document.getElementById('sync-preview').innerHTML = `
      <div class="row g-2 mb-3">
        <div class="col-4"><div class="kpi-card py-2">
          <div class="kpi-icon teal"><i class="bi bi-person-plus-fill"></i></div>
          <div><div class="kpi-label">Nuevos</div><div class="kpi-value">${toAdd.length}</div></div>
        </div></div>
        <div class="col-4"><div class="kpi-card py-2">
          <div class="kpi-icon blue"><i class="bi bi-arrow-repeat"></i></div>
          <div><div class="kpi-label">Actualizar</div><div class="kpi-value">${toUpdate.length}</div></div>
        </div></div>
        <div class="col-4"><div class="kpi-card py-2">
          <div class="kpi-icon amber"><i class="bi bi-person-dash-fill"></i></div>
          <div><div class="kpi-label">Dar de baja</div><div class="kpi-value">${toDeact.length}</div></div>
        </div></div>
      </div>
      ${toAdd.length ? `
      <div class="mb-2"><strong class="text-success">Nuevas incorporaciones (${toAdd.length}):</strong>
        <div style="max-height:140px;overflow-y:auto;font-size:12px" class="mt-1">
          ${toAdd.map(p => `<div class="d-flex align-items-center gap-2 py-1 border-bottom">
            ${avatar(p.name)}<span>${p.name}</span>
            <small class="text-muted ms-auto">${p.categoria}</small>
          </div>`).join('')}
        </div>
      </div>` : ''}
      ${toDeact.length ? `
      <div><strong class="text-warning">Se marcan inactivos (${toDeact.length}):</strong>
        <div style="max-height:100px;overflow-y:auto;font-size:12px" class="mt-1">
          ${toDeact.map(p => `<div class="py-1 border-bottom">${p.name}</div>`).join('')}
        </div>
      </div>` : ''}`;

      document.getElementById('globalModalSave').textContent = 'Sincronizar ahora';
    } catch (e) {
      document.getElementById('sync-preview').innerHTML =
        `<div class="alert alert-danger py-2">${e.message} — <a href="#" onclick="App.navigate('settings')">Configura la ruta del Excel</a></div>`;
      document.getElementById('globalModalSave').disabled = true;
    }
  }

  async function confirmSync() {
    try {
      const result = await App.api('/api/excel/sync', { method: 'POST' });
      App.hideModal();
      App.toast(`Excel sincronizado: +${result.added} nuevos, ${result.updated} actualizados, ${result.deactivated} dados de baja`, 'success');
      // Recargar staff desde servidor
      staff = await App.api('/api/staff');
      draw();
    } catch (e) { App.toast(e.message, 'error'); }
  }

  return { render, filter, openAdd, openEdit, remove, openSyncModal };
})();
