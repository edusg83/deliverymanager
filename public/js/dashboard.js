const Dashboard = (() => {
  let charts = {};

  function destroyCharts() {
    Object.values(charts).forEach(c => c?.destroy());
    charts = {};
  }

  async function render() {
    try {
      const [summary, services, staff, risks] = await Promise.all([
        App.api('/api/dashboard'),
        App.api('/api/services'),
        App.api('/api/staff'),
        App.api('/api/risks'),
      ]);
      destroyCharts();
      document.getElementById('page-content').innerHTML = buildHTML(summary, services, staff, risks);
      initCharts(services, staff, risks);
      bindJiraCards(services);
    } catch (e) {
      document.getElementById('page-content').innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  function buildHTML(summary, services, staff, risks) {
    const activeRisks = risks.filter(r => r.status !== 'Cerrado');
    const highRisks   = risks.filter(r => r.status !== 'Cerrado' && ['Alto', 'Critico'].includes(r.impact));

    return `
    <!-- KPI Row -->
    <div class="row g-3 mb-4">
      <div class="col-6 col-md-4 col-xl-2">
        <div class="kpi-card">
          <div class="kpi-icon blue"><i class="bi bi-layers-fill"></i></div>
          <div>
            <div class="kpi-label">Servicios</div>
            <div class="kpi-value">${services.length}</div>
            <div class="kpi-sub">activos</div>
          </div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-2">
        <div class="kpi-card">
          <div class="kpi-icon teal"><i class="bi bi-people-fill"></i></div>
          <div>
            <div class="kpi-label">Equipo</div>
            <div class="kpi-value">${staff.length}</div>
            <div class="kpi-sub">personas</div>
          </div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-2">
        <div class="kpi-card">
          <div class="kpi-icon amber"><i class="bi bi-calendar3"></i></div>
          <div>
            <div class="kpi-label">Vacaciones</div>
            <div class="kpi-value">${summary.upcomingVacations}</div>
            <div class="kpi-sub">proximas 2 sem.</div>
          </div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-2">
        <div class="kpi-card">
          <div class="kpi-icon red"><i class="bi bi-exclamation-triangle-fill"></i></div>
          <div>
            <div class="kpi-label">Riesgos</div>
            <div class="kpi-value">${activeRisks.length}</div>
            <div class="kpi-sub">${highRisks.length} criticos/altos</div>
          </div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-2">
        <div class="kpi-card">
          <div class="kpi-icon purple"><i class="bi bi-bar-chart-fill"></i></div>
          <div>
            <div class="kpi-label">Ocupacion</div>
            <div class="kpi-value">${avgAllocation(staff)}%</div>
            <div class="kpi-sub">dedicacion media</div>
          </div>
        </div>
      </div>
      <div class="col-6 col-md-4 col-xl-2">
        <div class="kpi-card">
          <div class="kpi-icon cyan"><i class="bi bi-kanban-fill"></i></div>
          <div>
            <div class="kpi-label">Jira</div>
            <div class="kpi-value" id="kpi-jira-issues">—</div>
            <div class="kpi-sub">issues activos</div>
          </div>
        </div>
      </div>
    </div>

    <!-- Services row -->
    <div class="row g-3 mb-4">
      ${services.map(s => {
        const members = staff.filter(p => p.serviceId === s.id);
        const svcRisks = risks.filter(r => r.serviceId === s.id && r.status !== 'Cerrado');
        return `
        <div class="col-12 col-md-6 col-xl-4">
          <div class="svc-card" style="border-left-color:${s.color}" data-svcid="${s.id}" data-jira="${s.jiraProject}">
            <div class="d-flex align-items-start justify-content-between mb-2">
              <div class="svc-card-title">${s.name}</div>
              <span class="badge rounded-pill" style="background:${s.color}20;color:${s.color};font-size:11px">${s.status}</span>
            </div>
            <div class="svc-card-meta mb-2">${s.description || 'Sin descripcion'}</div>
            <div class="d-flex gap-3 text-muted-sm">
              <span><i class="bi bi-people me-1"></i>${members.length} personas</span>
              ${svcRisks.length ? `<span class="text-danger"><i class="bi bi-exclamation-triangle me-1"></i>${svcRisks.length} riesgos</span>` : ''}
              ${s.jiraProject ? `<span><i class="bi bi-kanban me-1"></i>${s.jiraProject}</span>` : '<span class="text-warning"><i class="bi bi-kanban me-1"></i>Sin Jira</span>'}
            </div>
            ${s.jiraProject ? `<div class="mt-2" id="sprint-mini-${s.id}"><small class="text-muted">Cargando sprint...</small></div>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>

    <!-- Charts + Lists row -->
    <div class="row g-3">
      <!-- Staff by service chart -->
      <div class="col-12 col-lg-4">
        <div class="card h-100">
          <div class="card-body">
            <div class="card-title mb-3">Equipo por Servicio</div>
            <canvas id="chart-staff" height="220"></canvas>
          </div>
        </div>
      </div>

      <!-- Upcoming vacations -->
      <div class="col-12 col-lg-4">
        <div class="card h-100">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <div class="card-title">Proximas Vacaciones</div>
              <button class="btn btn-sm btn-outline-primary" onclick="App.navigate('vacations')">Ver todas</button>
            </div>
            ${buildUpcomingVacations(summary.upcoming, staff)}
          </div>
        </div>
      </div>

      <!-- Risks summary -->
      <div class="col-12 col-lg-4">
        <div class="card h-100">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <div class="card-title">Riesgos Activos</div>
              <button class="btn btn-sm btn-outline-primary" onclick="App.navigate('risks')">Ver todos</button>
            </div>
            ${buildRisksSummary(activeRisks, services)}
          </div>
        </div>
      </div>
    </div>`;
  }

  function avgAllocation(staff) {
    if (!staff.length) return 0;
    return Math.round(staff.reduce((a, p) => a + (Number(p.allocation) || 100), 0) / staff.length);
  }

  function buildUpcomingVacations(upcoming, staff) {
    if (!upcoming || !upcoming.length) {
      return '<div class="empty-state"><i class="bi bi-calendar-check"></i><p>Sin vacaciones en los proximos 14 dias</p></div>';
    }
    return upcoming.slice(0, 6).map(v => {
      const d = daysUntil(v.startDate);
      const label = d === 0 ? 'Hoy' : d === 1 ? 'Manana' : `en ${d} dias`;
      return `
      <div class="d-flex align-items-center gap-2 py-2 border-bottom">
        ${avatar(v.personName)}
        <div class="flex-grow-1">
          <div class="fw-600 fs-6">${v.personName}</div>
          <div class="text-muted-sm">${fmtDate(v.startDate)} – ${fmtDate(v.endDate)}</div>
        </div>
        <span class="badge bg-warning text-dark">${label}</span>
      </div>`;
    }).join('');
  }

  function buildRisksSummary(risks, services) {
    if (!risks.length) {
      return '<div class="empty-state"><i class="bi bi-shield-check"></i><p>Sin riesgos activos</p></div>';
    }
    const impactOrder = { Critico: 0, Alto: 1, Medio: 2, Bajo: 3 };
    const sorted = [...risks].sort((a, b) => (impactOrder[a.impact] ?? 9) - (impactOrder[b.impact] ?? 9));
    return sorted.slice(0, 5).map(r => {
      const svc = services.find(s => s.id === r.serviceId);
      const clsMap = { Critico: 'danger', Alto: 'warning', Medio: 'info', Bajo: 'secondary' };
      return `
      <div class="d-flex align-items-start gap-2 py-2 border-bottom">
        <span class="badge bg-${clsMap[r.impact] || 'secondary'} mt-1">${r.impact}</span>
        <div class="flex-grow-1">
          <div class="fw-600" style="font-size:13px">${r.title}</div>
          ${svc ? `<div class="text-muted-sm">${svc.name}</div>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  function initCharts(services, staff) {
    // Staff by service donut
    const staffCounts = services.map(s => staff.filter(p => p.serviceId === s.id).length);
    const ctx = document.getElementById('chart-staff');
    if (ctx) {
      charts.staff = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: services.map(s => s.name),
          datasets: [{ data: staffCounts, backgroundColor: services.map(s => s.color), borderWidth: 2, borderColor: '#fff' }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { font: { size: 12 } } } },
        },
      });
    }
  }

  async function bindJiraCards(services) {
    let totalIssues = 0;
    for (const svc of services) {
      if (!svc.jiraProject) continue;
      try {
        const data = await App.api(`/api/jira/project/${svc.jiraProject}/summary`);
        const done = Object.entries(data.byStatus)
          .filter(([k]) => k.toLowerCase().includes('done') || k.toLowerCase().includes('hecho') || k.toLowerCase().includes('cerrado'))
          .reduce((a, [, v]) => a + v, 0);
        const total = data.total;
        totalIssues += total;
        const el = document.getElementById(`sprint-mini-${svc.id}`);
        if (el) {
          const pct = total ? Math.round((done / total) * 100) : 0;
          el.innerHTML = `
            <div class="sprint-progress mt-1">
              <div class="sprint-progress-bar" style="width:${pct}%"></div>
            </div>
            <small class="text-muted">${done}/${total} issues done (${pct}%)</small>`;
        }
      } catch { /* sin Jira */ }
    }
    const kpi = document.getElementById('kpi-jira-issues');
    if (kpi) kpi.textContent = totalIssues || '—';
  }

  return { render };
})();
