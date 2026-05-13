const JiraModule = (() => {
  let currentTab = 'sprints';
  let boards = [];
  let services = [];

  async function render() {
    try {
      services = await App.api('/api/services');
      document.getElementById('page-content').innerHTML = buildShell();
      bindTabs();
      loadSprints();
    } catch (e) {
      document.getElementById('page-content').innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  function buildShell() {
    return `
    <ul class="nav nav-tabs mb-4" id="jira-tabs">
      <li class="nav-item"><a class="nav-link active" href="#" data-tab="sprints"><i class="bi bi-play-circle me-1"></i>Sprints Activos</a></li>
      <li class="nav-item"><a class="nav-link" href="#" data-tab="issues"><i class="bi bi-list-task me-1"></i>Issues</a></li>
      <li class="nav-item"><a class="nav-link" href="#" data-tab="projects"><i class="bi bi-folder me-1"></i>Proyectos</a></li>
    </ul>
    <div id="jira-content"></div>`;
  }

  function bindTabs() {
    document.querySelectorAll('#jira-tabs .nav-link').forEach(a => {
      a.addEventListener('click', e => {
        e.preventDefault();
        document.querySelectorAll('#jira-tabs .nav-link').forEach(x => x.classList.remove('active'));
        a.classList.add('active');
        currentTab = a.dataset.tab;
        if (currentTab === 'sprints')  loadSprints();
        if (currentTab === 'issues')   loadIssues();
        if (currentTab === 'projects') loadProjects();
      });
    });
  }

  // ── SPRINTS ───────────────────────────────────────────────────────────────
  async function loadSprints() {
    const el = document.getElementById('jira-content');
    el.innerHTML = '<div class="loading-spinner"><div class="spinner-border"></div> Cargando sprints...</div>';

    const linkedServices = services.filter(s => s.jiraProject);
    if (!linkedServices.length) {
      el.innerHTML = `<div class="alert alert-info"><i class="bi bi-info-circle me-2"></i>
        No hay servicios vinculados a proyectos Jira. Ve a <a href="#" onclick="App.navigate('settings')">Configuracion</a> para mapearlos.</div>`;
      return;
    }

    try {
      const boardsData = await App.api('/api/jira/boards');
      boards = boardsData.values || [];
    } catch {
      boards = [];
    }

    let html = '';
    for (const svc of linkedServices) {
      const svcBoards = boards.filter(b => b.location?.projectKey === svc.jiraProject || b.name.toLowerCase().includes(svc.jiraProject.toLowerCase()));
      html += `<h5 class="mt-3 mb-2" style="color:${svc.color}"><i class="bi bi-circle-fill me-2" style="font-size:10px"></i>${svc.name} <small class="text-muted">(${svc.jiraProject})</small></h5>`;

      if (!svcBoards.length) {
        // Try direct project sprint search
        html += await buildProjectSprints(svc);
      } else {
        for (const board of svcBoards.slice(0, 2)) {
          html += await buildBoardSprints(board, svc);
        }
      }
    }
    el.innerHTML = html || '<div class="empty-state"><i class="bi bi-kanban"></i><p>No se encontraron sprints</p></div>';
  }

  async function buildProjectSprints(svc) {
    try {
      const data = await App.api(`/api/jira/project/${svc.jiraProject}/summary`);
      const byStatus = data.byStatus || {};
      const total = data.total || 0;
      const done = Object.entries(byStatus).filter(([k]) => k.toLowerCase().includes('done') || k.toLowerCase().includes('cerrado')).reduce((a, [, v]) => a + v, 0);
      const pct = total ? Math.round((done / total) * 100) : 0;

      let statusHtml = Object.entries(byStatus).map(([status, count]) => `
        <span class="me-2">${statusBadge(status)} <strong>${count}</strong></span>`).join('');

      return `
      <div class="sprint-card">
        <div class="sprint-name">Sprint Activo</div>
        <div class="d-flex flex-wrap gap-2 my-2">${statusHtml || '<span class="text-muted">Sin datos</span>'}</div>
        <div class="sprint-progress"><div class="sprint-progress-bar" style="width:${pct}%"></div></div>
        <small class="text-muted">${done}/${total} completados (${pct}%)</small>
        <div class="mt-2">
          <button class="btn btn-sm btn-outline-primary" onclick="JiraModule.searchByProject('${svc.jiraProject}')">
            <i class="bi bi-list-task me-1"></i>Ver issues
          </button>
        </div>
      </div>`;
    } catch (e) {
      return `<div class="alert alert-warning py-2">No se pudo cargar: ${e.message}</div>`;
    }
  }

  async function buildBoardSprints(board, svc) {
    try {
      const data = await App.api(`/api/jira/boards/${board.id}/sprints?state=active`);
      const sprints = data.values || [];
      if (!sprints.length) return `<div class="text-muted-sm py-2 ps-2">Sin sprints activos en ${board.name}</div>`;

      return sprints.slice(0, 1).map(sprint => {
        const start = sprint.startDate ? fmtDate(sprint.startDate.split('T')[0]) : '—';
        const end   = sprint.endDate   ? fmtDate(sprint.endDate.split('T')[0])   : '—';
        const today = new Date();
        const endDate = sprint.endDate ? new Date(sprint.endDate) : null;
        const daysLeft = endDate ? Math.ceil((endDate - today) / 86400000) : null;
        return `
        <div class="sprint-card">
          <div class="d-flex justify-content-between align-items-start">
            <div>
              <div class="sprint-name">${sprint.name}</div>
              <div class="sprint-dates"><i class="bi bi-calendar3 me-1"></i>${start} – ${end}</div>
            </div>
            ${daysLeft !== null ? `<span class="badge ${daysLeft <= 3 ? 'bg-danger' : 'bg-primary'}">${daysLeft}d restantes</span>` : ''}
          </div>
          <div class="mt-2">
            <button class="btn btn-sm btn-outline-primary" onclick="JiraModule.loadSprintIssues(${sprint.id}, '${sprint.name}')">
              <i class="bi bi-list-task me-1"></i>Ver issues
            </button>
          </div>
        </div>`;
      }).join('');
    } catch {
      return `<div class="text-muted-sm py-2 ps-2">Error cargando board ${board.name}</div>`;
    }
  }

  // ── ISSUES ────────────────────────────────────────────────────────────────
  async function loadIssues() {
    const el = document.getElementById('jira-content');
    const svcOptions = services.filter(s => s.jiraProject).map(s =>
      `<option value="${s.jiraProject}">${s.name} (${s.jiraProject})</option>`
    ).join('');

    el.innerHTML = `
    <div class="card mb-3">
      <div class="card-body">
        <div class="row g-2 align-items-end">
          <div class="col-md-3">
            <label class="form-label">Proyecto</label>
            <select class="form-select form-select-sm" id="jira-project-filter">
              <option value="">Todos los proyectos</option>
              ${svcOptions}
            </select>
          </div>
          <div class="col-md-2">
            <label class="form-label">Estado</label>
            <select class="form-select form-select-sm" id="jira-status-filter">
              <option value="">Todos</option>
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Done">Done</option>
            </select>
          </div>
          <div class="col-md-5">
            <label class="form-label">JQL personalizado</label>
            <input type="text" class="form-control form-control-sm" id="jira-jql" placeholder='project = XXX AND sprint in openSprints()' />
          </div>
          <div class="col-md-2">
            <button class="btn btn-primary btn-sm w-100" onclick="JiraModule.runSearch()">
              <i class="bi bi-search me-1"></i>Buscar
            </button>
          </div>
        </div>
      </div>
    </div>
    <div id="issues-list"><div class="empty-state"><i class="bi bi-search"></i><p>Realiza una busqueda</p></div></div>`;
  }

  async function runSearch() {
    const project = document.getElementById('jira-project-filter')?.value;
    const status  = document.getElementById('jira-status-filter')?.value;
    const custom  = document.getElementById('jira-jql')?.value?.trim();

    let jql = custom || '';
    if (!jql) {
      const parts = [];
      if (project) parts.push(`project = ${project}`);
      if (status)  parts.push(`status = "${status}"`);
      if (!parts.length && services.length) {
        const projs = services.filter(s => s.jiraProject).map(s => s.jiraProject);
        if (projs.length) parts.push(`project in (${projs.join(',')})`);
      }
      jql = (parts.join(' AND ') + ' ORDER BY updated DESC').trim();
    }

    const el = document.getElementById('issues-list');
    if (!el) return;
    el.innerHTML = '<div class="loading-spinner"><div class="spinner-border"></div> Buscando...</div>';

    try {
      const data = await App.api(`/api/jira/search?jql=${encodeURIComponent(jql)}&maxResults=50`);
      el.innerHTML = buildIssuesTable(data.issues || [], data.total);
    } catch (e) {
      el.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  async function loadSprintIssues(sprintId, sprintName) {
    const el = document.getElementById('jira-content');
    el.innerHTML = `
      <div class="mb-3"><button class="btn btn-sm btn-outline-secondary" onclick="JiraModule.loadSprints()"><i class="bi bi-arrow-left me-1"></i>Volver</button>
      <span class="ms-3 fw-600">${sprintName}</span></div>
      <div class="loading-spinner"><div class="spinner-border"></div> Cargando issues...</div>`;

    try {
      const data = await App.api(`/api/jira/sprints/${sprintId}/issues`);
      el.querySelector('.loading-spinner').outerHTML = buildIssuesTable(data.issues || [], data.total);
    } catch (e) {
      el.innerHTML += `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  async function searchByProject(projectKey) {
    // Switch to issues tab and search
    document.querySelectorAll('#jira-tabs .nav-link').forEach(x => x.classList.remove('active'));
    document.querySelector('[data-tab="issues"]')?.classList.add('active');
    currentTab = 'issues';
    await loadIssues();
    const sel = document.getElementById('jira-project-filter');
    if (sel) { sel.value = projectKey; runSearch(); }
  }

  function buildIssuesTable(issues, total) {
    if (!issues.length) return '<div class="empty-state"><i class="bi bi-inbox"></i><p>No se encontraron issues</p></div>';
    return `
    <div class="card">
      <div class="card-body p-0">
        <div class="d-flex justify-content-between align-items-center p-3 border-bottom">
          <strong>${total || issues.length} issues</strong>
        </div>
        ${issues.map(issue => {
          const f = issue.fields || {};
          const status   = f.status?.name || '—';
          const assignee = f.assignee?.displayName || 'Sin asignar';
          const priority = f.priority?.name || '—';
          const type     = f.issuetype?.name || '';
          const sp       = f.customfield_10016 || f.story_points || '—';
          return `
          <div class="issue-row px-3">
            <span class="issue-type" title="${type}">${issueTypeIcon(type)}</span>
            <a href="#" class="issue-key" onclick="JiraModule.showIssue('${issue.key}')">${issue.key}</a>
            <span class="issue-summary">${f.summary || ''}</span>
            <span class="issue-status">${statusBadge(status)}</span>
            <span class="issue-assignee">${avatar(assignee)} ${assignee}</span>
            ${sp !== '—' ? `<span class="badge bg-light text-dark border" title="Story Points">${sp}sp</span>` : ''}
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }

  async function showIssue(key) {
    try {
      const issue = await App.api(`/api/jira/issue/${key}`);
      const f = issue.fields || {};
      App.showModal({
        title: `${key}: ${f.summary}`,
        body: `
          <div class="row g-3">
            <div class="col-md-8">
              <label class="form-label">Descripcion</label>
              <p class="border rounded p-2 bg-light" style="white-space:pre-wrap;max-height:200px;overflow-y:auto;font-size:13px">${f.description || 'Sin descripcion'}</p>
            </div>
            <div class="col-md-4">
              <div class="mb-2"><label class="form-label">Estado</label><br>${statusBadge(f.status?.name)}</div>
              <div class="mb-2"><label class="form-label">Tipo</label><br>${issueTypeIcon(f.issuetype?.name)} ${f.issuetype?.name || '—'}</div>
              <div class="mb-2"><label class="form-label">Prioridad</label><br>${f.priority?.name || '—'}</div>
              <div class="mb-2"><label class="form-label">Asignado a</label><br>${f.assignee?.displayName || 'Sin asignar'}</div>
              <div class="mb-2"><label class="form-label">Creado</label><br>${f.created ? fmtDate(f.created.split('T')[0]) : '—'}</div>
            </div>
          </div>`,
        hideFooter: true,
      });
    } catch (e) {
      App.toast(`Error cargando issue: ${e.message}`, 'error');
    }
  }

  // ── PROJECTS ──────────────────────────────────────────────────────────────
  async function loadProjects() {
    const el = document.getElementById('jira-content');
    el.innerHTML = '<div class="loading-spinner"><div class="spinner-border"></div> Cargando proyectos...</div>';
    try {
      const projects = await App.api('/api/jira/projects');
      if (!projects.length) {
        el.innerHTML = '<div class="empty-state"><i class="bi bi-folder"></i><p>No se encontraron proyectos en Jira</p></div>';
        return;
      }
      el.innerHTML = `
      <div class="row g-2">
        ${projects.map(p => `
        <div class="col-12 col-md-6 col-lg-4">
          <div class="card h-100">
            <div class="card-body py-3">
              <div class="d-flex align-items-center gap-2">
                ${p.avatarUrls ? `<img src="${p.avatarUrls['24x24']}" width="24" height="24" class="rounded" />` : '<i class="bi bi-folder-fill text-primary fs-5"></i>'}
                <div>
                  <div class="fw-600">${p.name}</div>
                  <div class="text-muted-sm">${p.key} &middot; ${p.projectTypeKey || '—'}</div>
                </div>
              </div>
              <div class="mt-2">
                <button class="btn btn-sm btn-outline-primary" onclick="JiraModule.searchByProject('${p.key}')">
                  <i class="bi bi-list-task me-1"></i>Ver issues
                </button>
              </div>
            </div>
          </div>
        </div>`).join('')}
      </div>`;
    } catch (e) {
      el.innerHTML = `<div class="alert alert-danger"><i class="bi bi-wifi-off me-2"></i>${e.message}</div>`;
    }
  }

  // Expose public methods
  return { render, runSearch, loadSprintIssues, searchByProject, showIssue, loadSprints };
})();
