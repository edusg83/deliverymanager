const VacationsModule = (() => {
  let vacations = [];
  let staff = [];
  let services = [];
  let currentView = 'list';
  let currentTab = 'manual';
  let calMonth = new Date();

  async function render() {
    try {
      [vacations, staff, services] = await Promise.all([
        App.api('/api/vacations'),
        App.api('/api/staff'),
        App.api('/api/services'),
      ]);
      draw();
    } catch (e) {
      document.getElementById('page-content').innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  function draw() {
    const hasJiraServices = services.some(s => s.vacationIssueKey);
    document.getElementById('page-content').innerHTML = `
    <div class="section-header">
      <h2><i class="bi bi-calendar3 me-2" style="color:var(--primary)"></i>Vacaciones y Ausencias</h2>
      <div class="d-flex gap-2" id="vac-actions">
        ${currentTab === 'manual' ? `
        <div class="btn-group btn-group-sm">
          <button class="btn ${currentView === 'list' ? 'btn-primary' : 'btn-outline-primary'}" onclick="VacationsModule.setView('list')"><i class="bi bi-list-ul"></i></button>
          <button class="btn ${currentView === 'cal' ? 'btn-primary' : 'btn-outline-primary'}" onclick="VacationsModule.setView('cal')"><i class="bi bi-calendar3"></i></button>
        </div>
        <button class="btn btn-primary btn-sm" onclick="VacationsModule.openAdd()">
          <i class="bi bi-plus-lg me-1"></i>Registrar Ausencia
        </button>` : `
        <button class="btn btn-sm btn-outline-primary" onclick="VacationsModule.loadJiraVacations()">
          <i class="bi bi-arrow-clockwise me-1"></i>Actualizar
        </button>`}
      </div>
    </div>

    <ul class="nav nav-tabs mb-4" id="vac-tabs">
      <li class="nav-item">
        <a class="nav-link ${currentTab === 'manual' ? 'active' : ''}" href="#" data-vactab="manual">
          <i class="bi bi-pencil-square me-1"></i>Gestion Manual
        </a>
      </li>
      ${hasJiraServices ? `
      <li class="nav-item">
        <a class="nav-link ${currentTab === 'jira' ? 'active' : ''}" href="#" data-vactab="jira">
          <i class="bi bi-kanban me-1"></i>Vacaciones Jira
        </a>
      </li>` : ''}
    </ul>

    <div id="vac-tab-content">
      ${currentTab === 'manual' ? buildManualContent() : '<div class="loading-spinner"><div class="spinner-border"></div> Cargando desde Jira...</div>'}
    </div>`;

    // Bind tabs
    document.querySelectorAll('#vac-tabs .nav-link').forEach(a => {
      a.addEventListener('click', e => {
        e.preventDefault();
        currentTab = a.dataset.vactab;
        draw();
        if (currentTab === 'jira') loadJiraVacations();
      });
    });
  }

  function buildManualContent() {
    return `
    ${buildConflictAlert()}
    <div id="vac-main">
      ${currentView === 'list' ? buildList() : buildCalendar()}
    </div>`;
  }

  function buildConflictAlert() {
    // Detect weeks where >30% of team is absent
    const conflicts = detectConflicts();
    if (!conflicts.length) return '';
    return `
    <div class="alert alert-warning d-flex align-items-center gap-2 mb-3">
      <i class="bi bi-exclamation-triangle-fill fs-5"></i>
      <div><strong>Conflictos detectados:</strong> ${conflicts.join('; ')}</div>
    </div>`;
  }

  function detectConflicts() {
    const now = new Date();
    const conflicts = [];
    for (let w = 0; w < 12; w++) {
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - now.getDay() + 1 + w * 7);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 4);
      const absent = vacations.filter(v => {
        const vs = new Date(v.startDate);
        const ve = new Date(v.endDate);
        return vs <= weekEnd && ve >= weekStart && v.status !== 'Rechazado';
      });
      // Group by service
      const byService = {};
      absent.forEach(v => {
        const person = staff.find(p => p.id === v.personId);
        if (person?.serviceId) {
          byService[person.serviceId] = (byService[person.serviceId] || 0) + 1;
        }
      });
      Object.entries(byService).forEach(([svcId, count]) => {
        const total = staff.filter(p => p.serviceId === svcId).length;
        const svc = services.find(s => s.id === svcId);
        if (total > 0 && count / total >= 0.5) {
          const wStr = weekStart.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
          conflicts.push(`Semana del ${wStr}: ${count}/${total} de ${svc?.name || 'un servicio'} ausentes`);
        }
      });
    }
    return conflicts.slice(0, 3);
  }

  // ── LIST VIEW ─────────────────────────────────────────────────────────────
  function buildList() {
    const sorted = [...vacations].sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
    if (!sorted.length) return '<div class="empty-state"><i class="bi bi-calendar-x"></i><p>No hay ausencias registradas</p></div>';

    const today = new Date().toISOString().split('T')[0];
    const upcoming = sorted.filter(v => v.endDate >= today);
    const past     = sorted.filter(v => v.endDate < today);

    return `
    <div class="card">
      <div class="card-body p-0">
        <table class="table table-hover mb-0">
          <thead><tr>
            <th>Persona</th><th>Servicio</th><th>Inicio</th><th>Fin</th><th>Dias</th><th>Tipo</th><th>Estado</th><th>Acciones</th>
          </tr></thead>
          <tbody>
            ${upcoming.map(v => buildVacRow(v)).join('')}
            ${past.length ? `<tr><td colspan="8" class="bg-light text-muted text-center py-2 small">── Ausencias pasadas ──</td></tr>${past.map(v => buildVacRow(v, true)).join('')}` : ''}
          </tbody>
        </table>
      </div>
    </div>`;
  }

  function buildVacRow(v, past = false) {
    const person = staff.find(p => p.id === v.personId);
    const svc    = person ? services.find(s => s.id === person.serviceId) : null;
    const days   = Math.ceil((new Date(v.endDate) - new Date(v.startDate)) / 86400000) + 1;
    const statusMap = { Aprobado: 'success', Pendiente: 'warning', Rechazado: 'danger' };
    return `
    <tr class="${past ? 'text-muted' : ''}">
      <td>
        <div class="d-flex align-items-center gap-2">
          ${avatar(v.personName || person?.name || '?')}
          <span class="fw-600">${v.personName || person?.name || '—'}</span>
        </div>
      </td>
      <td>${svc ? `<span class="badge rounded-pill text-white" style="background:${svc.color}">${svc.name}</span>` : '—'}</td>
      <td>${fmtDate(v.startDate)}</td>
      <td>${fmtDate(v.endDate)}</td>
      <td>${days}d</td>
      <td><span class="badge bg-light text-dark border">${v.type || 'Vacaciones'}</span></td>
      <td><span class="badge bg-${statusMap[v.status] || 'secondary'}">${v.status || 'Pendiente'}</span></td>
      <td>
        <div class="table-actions">
          <button class="btn btn-sm btn-outline-primary" onclick="VacationsModule.openEdit('${v.id}')"><i class="bi bi-pencil"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="VacationsModule.remove('${v.id}')"><i class="bi bi-trash"></i></button>
        </div>
      </td>
    </tr>`;
  }

  // ── CALENDAR VIEW ─────────────────────────────────────────────────────────
  function buildCalendar() {
    const year  = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const monthName = calMonth.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

    const firstDay = new Date(year, month, 1).getDay();
    const offset   = (firstDay === 0 ? 6 : firstDay - 1); // Monday start
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const days = ['Lun','Mar','Mie','Jue','Vie','Sab','Dom'];
    let html = `
    <div class="d-flex align-items-center justify-content-between mb-3">
      <button class="btn btn-sm btn-outline-secondary" onclick="VacationsModule.prevMonth()"><i class="bi bi-chevron-left"></i></button>
      <h5 class="mb-0 text-capitalize">${monthName}</h5>
      <button class="btn btn-sm btn-outline-secondary" onclick="VacationsModule.nextMonth()"><i class="bi bi-chevron-right"></i></button>
    </div>
    <div class="cal-grid">
      ${days.map(d => `<div class="cal-header">${d}</div>`).join('')}`;

    // Empty cells before month start
    for (let i = 0; i < offset; i++) html += '<div class="cal-day other-month"></div>';

    const todayStr = new Date().toISOString().split('T')[0];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isToday = dateStr === todayStr;
      const dayVacs = vacations.filter(v => v.startDate <= dateStr && v.endDate >= dateStr && v.status !== 'Rechazado');

      html += `<div class="cal-day${isToday ? ' today' : ''}">
        <div class="cal-day-num">${d}</div>
        ${dayVacs.map(v => {
          const person = staff.find(p => p.id === v.personId);
          const svc = person ? services.find(s => s.id === person.serviceId) : null;
          const color = svc?.color || '#003087';
          return `<div class="cal-event" style="background:${color}" title="${v.personName}: ${v.type}">${v.personName?.split(' ')[0] || '?'}</div>`;
        }).join('')}
      </div>`;
    }
    html += '</div>';
    return html;
  }

  function prevMonth() { calMonth.setMonth(calMonth.getMonth() - 1); draw(); }
  function nextMonth() { calMonth.setMonth(calMonth.getMonth() + 1); draw(); }
  function setView(v) { currentView = v; draw(); }

  // ── FORM ──────────────────────────────────────────────────────────────────
  function buildForm(v = {}) {
    const staffOptions = staff.map(p =>
      `<option value="${p.id}" data-name="${p.name}" ${v.personId === p.id ? 'selected' : ''}>${p.name}</option>`
    ).join('');
    return `
    <div class="row g-3">
      <div class="col-md-6">
        <label class="form-label">Persona *</label>
        <select class="form-select" id="v-person">
          <option value="">Seleccionar...</option>
          ${staffOptions}
        </select>
      </div>
      <div class="col-md-6">
        <label class="form-label">Tipo</label>
        <select class="form-select" id="v-type">
          <option ${v.type === 'Vacaciones' || !v.type ? 'selected' : ''}>Vacaciones</option>
          <option ${v.type === 'Baja medica' ? 'selected' : ''}>Baja medica</option>
          <option ${v.type === 'Permiso' ? 'selected' : ''}>Permiso</option>
          <option ${v.type === 'Formacion' ? 'selected' : ''}>Formacion</option>
          <option ${v.type === 'Otro' ? 'selected' : ''}>Otro</option>
        </select>
      </div>
      <div class="col-md-6">
        <label class="form-label">Fecha inicio *</label>
        <input type="date" class="form-control" id="v-start" value="${v.startDate || ''}" />
      </div>
      <div class="col-md-6">
        <label class="form-label">Fecha fin *</label>
        <input type="date" class="form-control" id="v-end" value="${v.endDate || ''}" />
      </div>
      <div class="col-md-6">
        <label class="form-label">Estado</label>
        <select class="form-select" id="v-status">
          <option ${v.status === 'Pendiente' || !v.status ? 'selected' : ''}>Pendiente</option>
          <option ${v.status === 'Aprobado' ? 'selected' : ''}>Aprobado</option>
          <option ${v.status === 'Rechazado' ? 'selected' : ''}>Rechazado</option>
        </select>
      </div>
      <div class="col-md-6">
        <label class="form-label">Notas</label>
        <input type="text" class="form-control" id="v-notes" value="${v.notes || ''}" />
      </div>
    </div>`;
  }

  function getFormData() {
    const personSel = document.getElementById('v-person');
    const personId  = personSel.value;
    const person    = staff.find(p => p.id === personId);
    return {
      personId,
      personName: person?.name || '',
      type:       document.getElementById('v-type').value,
      startDate:  document.getElementById('v-start').value,
      endDate:    document.getElementById('v-end').value,
      status:     document.getElementById('v-status').value,
      notes:      document.getElementById('v-notes').value,
    };
  }

  function openAdd() {
    App.showModal({
      title: 'Registrar Ausencia',
      body: buildForm(),
      onSave: async () => {
        const data = getFormData();
        if (!data.personId || !data.startDate || !data.endDate) {
          App.toast('Persona, inicio y fin son obligatorios', 'error'); return;
        }
        if (data.endDate < data.startDate) {
          App.toast('La fecha de fin no puede ser anterior al inicio', 'error'); return;
        }
        try {
          const created = await App.api('/api/vacations', { method: 'POST', body: JSON.stringify(data) });
          vacations.push(created);
          App.hideModal();
          App.toast('Ausencia registrada', 'success');
          draw();
        } catch (e) { App.toast(e.message, 'error'); }
      },
    });
  }

  function openEdit(id) {
    const v = vacations.find(x => x.id === id);
    if (!v) return;
    App.showModal({
      title: 'Editar Ausencia',
      body: buildForm(v),
      onSave: async () => {
        const data = getFormData();
        if (!data.personId || !data.startDate || !data.endDate) {
          App.toast('Persona, inicio y fin son obligatorios', 'error'); return;
        }
        try {
          const updated = await App.api(`/api/vacations/${id}`, { method: 'PUT', body: JSON.stringify(data) });
          const idx = vacations.findIndex(x => x.id === id);
          if (idx !== -1) vacations[idx] = updated;
          App.hideModal();
          App.toast('Ausencia actualizada', 'success');
          draw();
        } catch (e) { App.toast(e.message, 'error'); }
      },
    });
  }

  function remove(id) {
    const v = vacations.find(x => x.id === id);
    App.confirm(`Eliminar ausencia de "${v?.personName}"?`, async () => {
      try {
        await App.api(`/api/vacations/${id}`, { method: 'DELETE' });
        vacations = vacations.filter(x => x.id !== id);
        App.toast('Ausencia eliminada', 'success');
        draw();
      } catch (e) { App.toast(e.message, 'error'); }
    });
  }

  // ── JIRA VACATIONS ────────────────────────────────────────────────────────
  let jiraSelectedService = '';

  async function loadJiraVacations() {
    const el = document.getElementById('vac-tab-content');
    if (!el) return;

    // Servicios con issue de vacaciones configurado
    const jiraSvcs = services.filter(s => s.vacationIssueKey);

    const svcOptions = jiraSvcs.map(s =>
      `<option value="${s.id}" ${jiraSelectedService === s.id ? 'selected' : ''}>${s.name} (${s.vacationIssueKey})</option>`
    ).join('');

    el.innerHTML = `
    <div class="card mb-3">
      <div class="card-body py-2 d-flex align-items-center gap-3">
        <label class="form-label mb-0 fw-600 text-nowrap">Servicio:</label>
        <select class="form-select form-select-sm w-auto" id="jira-vac-svc-select">
          <option value="">Selecciona un servicio...</option>
          ${svcOptions}
        </select>
        <button class="btn btn-primary btn-sm" id="jira-vac-load-btn" ${!jiraSelectedService ? 'disabled' : ''}>
          <i class="bi bi-search me-1"></i>Cargar vacaciones
        </button>
        ${!jiraSvcs.length ? `<span class="text-muted-sm">Configura el Issue de Vacaciones en <a href="#" onclick="App.navigate('settings')">Configuracion</a></span>` : ''}
      </div>
    </div>
    <div id="jira-vac-results">
      ${jiraSelectedService ? '<div class="loading-spinner"><div class="spinner-border"></div> Cargando...</div>' : '<div class="empty-state"><i class="bi bi-hand-index"></i><p>Selecciona un servicio para ver sus vacaciones</p></div>'}
    </div>`;

    document.getElementById('jira-vac-svc-select')?.addEventListener('change', e => {
      jiraSelectedService = e.target.value;
      document.getElementById('jira-vac-load-btn').disabled = !jiraSelectedService;
    });

    document.getElementById('jira-vac-load-btn')?.addEventListener('click', () => fetchJiraVacations());

    if (jiraSelectedService) fetchJiraVacations();
  }

  async function fetchJiraVacations() {
    if (!jiraSelectedService) return;
    const el = document.getElementById('jira-vac-results');
    if (!el) return;
    el.innerHTML = '<div class="loading-spinner"><div class="spinner-border"></div> Consultando Jira...</div>';
    try {
      const data = await App.api(`/api/jira/service-vacations?serviceId=${jiraSelectedService}`);
      el.innerHTML = buildJiraContent(data);
    } catch (e) {
      el.innerHTML = `<div class="alert alert-danger"><i class="bi bi-wifi-off me-2"></i>${e.message}</div>`;
    }
  }

  // Cuenta días laborables (L-V) de un conjunto de rangos en un mes concreto
  function workdaysInMonth(ranges, year, month) {
    const mStart = new Date(year, month, 1);
    const mEnd   = new Date(year, month + 1, 0); // último día del mes
    let count = 0;
    for (const { startDate, endDate } of ranges) {
      if (!startDate || !endDate) continue;
      const rStart = new Date(startDate);
      const rEnd   = new Date(endDate);
      const from   = rStart > mStart ? rStart : mStart;
      const to     = rEnd   < mEnd   ? rEnd   : mEnd;
      if (from > to) continue;
      const cur = new Date(from);
      while (cur <= to) {
        const d = cur.getDay();
        if (d !== 0 && d !== 6) count++;
        cur.setDate(cur.getDate() + 1);
      }
    }
    return count;
  }

  function buildJiraContent(serviceVacations) {
    if (!serviceVacations.length) {
      return `<div class="empty-state"><i class="bi bi-kanban"></i>
        <p>Ningun servicio tiene configurado un Issue de Vacaciones.<br>
        Ve a <a href="#" onclick="App.navigate('settings')">Configuracion</a> y rellena el campo "Issue Vacaciones" por servicio.</p>
      </div>`;
    }

    // Columnas de meses: ene año actual → ene año siguiente (13 meses)
    const baseYear = new Date().getFullYear();
    const curMonth = new Date().getMonth();
    const MONTH_NAMES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
    const cols = [];
    for (let m = 0; m < 12; m++) cols.push({ year: baseYear, month: m });
    cols.push({ year: baseYear + 1, month: 0 }); // enero siguiente

    const colHeaders = cols.map(({ year, month }) => {
      const isCurrent = month === curMonth && year === baseYear;
      return `<th class="text-center ${isCurrent ? 'table-primary' : ''}" style="min-width:42px;font-size:11px">
        ${MONTH_NAMES[month]}<br><span style="font-size:10px;opacity:.7">${String(year).slice(2)}</span>
      </th>`;
    }).join('');

    return serviceVacations.map(svc => {
      if (svc.error) {
        return `
        <div class="card mb-3">
          <div class="card-header py-2" style="border-left:4px solid ${svc.color}">
            <span class="fw-600">${svc.serviceName}</span>
            <small class="text-muted ms-2">${svc.issueKey}</small>
          </div>
          <div class="card-body">
            <div class="alert alert-warning mb-0 py-2">
              <i class="bi bi-exclamation-triangle me-2"></i>
              No se pudo cargar: <code>${svc.error}</code>
            </div>
          </div>
        </div>`;
      }

      if (!svc.vacations.length) {
        return `
        <div class="card mb-3">
          <div class="card-header py-2" style="border-left:4px solid ${svc.color}">
            <span class="fw-600">${svc.serviceName}</span>
            <small class="text-muted ms-2">${svc.issueKey}</small>
          </div>
          <div class="card-body text-muted text-center py-3">Sin vacaciones registradas</div>
        </div>`;
      }

      // Agrupar rangos por persona
      const byPerson = {};
      for (const v of svc.vacations) {
        if (!byPerson[v.assignee]) byPerson[v.assignee] = [];
        byPerson[v.assignee].push(v);
      }

      // Construir filas: una por persona, excluyendo quienes no tienen días
      const filteredPersons = Object.entries(byPerson)
        .sort(([a], [b]) => a.localeCompare(b))
        .filter(([, ranges]) => cols.some(({ year, month }) => workdaysInMonth(ranges, year, month) > 0));

      const rows = filteredPersons.map(([name, ranges]) => {
          const monthDays = cols.map(({ year, month }) => workdaysInMonth(ranges, year, month));
          const total = monthDays.reduce((s, d) => s + d, 0);

          const cells = monthDays.map((d, i) => {
            const isCurrent = cols[i].month === curMonth && cols[i].year === baseYear;
            if (d === 0) return `<td class="text-center ${isCurrent ? 'table-primary' : ''}" style="color:#ccc;font-size:12px">—</td>`;
            // Color por intensidad
            const bg = d >= 15 ? '#b71c1c' : d >= 10 ? '#ef6c00' : d >= 5 ? '#f9a825' : '#c8e6c9';
            const fg = d >= 5  ? '#fff' : '#1b5e20';
            return `<td class="text-center ${isCurrent ? 'table-primary' : ''}" style="font-size:12px">
              <span style="background:${bg};color:${fg};border-radius:4px;padding:1px 5px;font-weight:600">${d}</span>
            </td>`;
          }).join('');

          return `
          <tr>
            <td style="white-space:nowrap">
              <div class="d-flex align-items-center gap-2">
                ${avatar(name)}
                <span class="fw-600" style="font-size:13px">${name}</span>
              </div>
            </td>
            ${cells}
            <td class="text-center fw-600" style="font-size:12px;border-left:2px solid #dee2e6">${total}</td>
          </tr>`;
        }).join('');

      // Fila de totales por mes (solo personas filtradas)
      const colTotals = cols.map(({ year, month }) => {
        const t = filteredPersons.reduce((sum, [, ranges]) => sum + workdaysInMonth(ranges, year, month), 0);
        const isCurrent = month === curMonth && year === baseYear;
        return `<td class="text-center fw-600 table-light ${isCurrent ? 'table-primary' : ''}" style="font-size:12px">${t || '—'}</td>`;
      }).join('');
      const grandTotal = filteredPersons.reduce((sum, [, ranges]) =>
        sum + cols.reduce((s, { year, month }) => s + workdaysInMonth(ranges, year, month), 0), 0);

      return `
      <div class="card mb-4">
        <div class="card-header py-2 d-flex align-items-center justify-content-between" style="border-left:4px solid ${svc.color}">
          <div>
            <span class="fw-600">${svc.serviceName}</span>
            <small class="text-muted ms-2">${svc.issueKey} &middot; ${svc.totalWorklogs} imputaciones &middot; ${filteredPersons.length} personas</small>
          </div>
        </div>
        <div class="card-body p-0" style="overflow-x:auto">
          <table class="table table-hover mb-0" style="font-size:13px">
            <thead>
              <tr>
                <th style="min-width:180px">Persona</th>
                ${colHeaders}
                <th class="text-center" style="min-width:50px;border-left:2px solid #dee2e6">Total</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
              <tr class="table-light fw-600">
                <td style="font-size:12px">Total equipo</td>
                ${colTotals}
                <td class="text-center fw-600" style="border-left:2px solid #dee2e6">${grandTotal}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>`;
    }).join('');
  }

  return { render, openAdd, openEdit, remove, setView, prevMonth, nextMonth, loadJiraVacations };
})();
