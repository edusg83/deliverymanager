const SettingsModule = (() => {
  let config = {};
  let services = [];

  async function render() {
    try {
      [config, services] = await Promise.all([App.api('/api/config'), App.api('/api/services')]);
      draw();
    } catch (e) {
      document.getElementById('page-content').innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  function draw() {
    document.getElementById('page-content').innerHTML = `
    <div class="section-header">
      <h2><i class="bi bi-gear-fill me-2" style="color:var(--primary)"></i>Configuracion</h2>
    </div>

    <div class="row g-4">
      <!-- Jira config -->
      <div class="col-12 col-lg-6">
        <div class="card">
          <div class="card-header fw-600"><i class="bi bi-kanban-fill me-2 text-primary"></i>Conexion Jira</div>
          <div class="card-body">
            <div class="mb-3">
              <label class="form-label">URL de instancia Jira</label>
              <input type="url" class="form-control" id="cfg-jira-url" value="${config.jira?.baseUrl || ''}" placeholder="https://jira.empresa.com" />
            </div>
            <div class="mb-3">
              <label class="form-label">Usuario</label>
              <input type="text" class="form-control" id="cfg-jira-user" value="${config.jira?.username || ''}" />
            </div>
            <div class="mb-3">
              <label class="form-label">Token / Password</label>
              <input type="password" class="form-control" id="cfg-jira-token" value="${config.jira?.token || ''}" />
              <div class="form-text">Para Jira Server: usa tu password. Para Jira Cloud: usa un API Token.</div>
            </div>
            <div class="d-flex gap-2">
              <button class="btn btn-primary btn-sm" onclick="SettingsModule.saveJira()">
                <i class="bi bi-save me-1"></i>Guardar
              </button>
              <button class="btn btn-outline-secondary btn-sm" onclick="SettingsModule.testJira()">
                <i class="bi bi-wifi me-1"></i>Probar conexion
              </button>
            </div>
            <div id="jira-test-result" class="mt-2"></div>
          </div>
        </div>
      </div>

      <!-- Services config -->
      <div class="col-12">
        <div class="card">
          <div class="card-header d-flex justify-content-between align-items-center">
            <span class="fw-600"><i class="bi bi-layers-fill me-2 text-primary"></i>Servicios</span>
            <button class="btn btn-sm btn-primary" onclick="SettingsModule.addService()">
              <i class="bi bi-plus-lg me-1"></i>Anadir
            </button>
          </div>
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table table-hover mb-0">
                <thead><tr>
                  <th>Color</th>
                  <th>Nombre</th>
                  <th>Proyecto Jira</th>
                  <th>
                    Issue Vacaciones
                    <i class="bi bi-question-circle text-muted ms-1" title="Clave del issue Jira que contiene las peticiones de vacaciones del servicio. Ej: APPIAN-2"></i>
                  </th>
                  <th>Estado</th>
                  <th></th>
                </tr></thead>
                <tbody id="services-table">
                  ${buildServicesRows()}
                </tbody>
              </table>
            </div>
            <div class="px-3 pb-2">
              <small class="text-muted"><i class="bi bi-info-circle me-1"></i>El <strong>Issue Vacaciones</strong> es el ticket Jira padre cuyas subtareas son las peticiones de vacaciones individuales (ej: APPIAN-2).</small>
            </div>
          </div>
        </div>
      </div>

      <!-- Excel config -->
      <div class="col-12 col-lg-6">
        <div class="card">
          <div class="card-header fw-600"><i class="bi bi-file-earmark-excel me-2 text-success"></i>Fuente de Datos: Excel de Personas</div>
          <div class="card-body">
            <div class="mb-3">
              <label class="form-label">Ruta del fichero Excel</label>
              <input type="text" class="form-control" id="cfg-excel-path"
                value="${config.excelPath || ''}"
                placeholder="C:\\ruta\\al\\fichero.xlsx" />
              <div class="form-text">Ruta absoluta al fichero Excel de personas. Se puede actualizar cuando exportes uno nuevo.</div>
            </div>
            <div class="d-flex gap-2">
              <button class="btn btn-success btn-sm" onclick="SettingsModule.saveExcelPath()">
                <i class="bi bi-save me-1"></i>Guardar ruta
              </button>
              <button class="btn btn-outline-secondary btn-sm" onclick="SettingsModule.previewExcel()">
                <i class="bi bi-eye me-1"></i>Previsualizar
              </button>
            </div>
            <div id="excel-preview" class="mt-2"></div>
          </div>
        </div>
      </div>

      <!-- App info -->
      <div class="col-12 col-lg-6">
        <div class="card">
          <div class="card-header fw-600"><i class="bi bi-info-circle me-2 text-primary"></i>Informacion de la App</div>
          <div class="card-body">
            <dl class="row mb-0">
              <dt class="col-sm-5">Version</dt><dd class="col-sm-7">1.0.0</dd>
              <dt class="col-sm-5">Puerto</dt><dd class="col-sm-7">${config.port || 3000}</dd>
              <dt class="col-sm-5">Datos</dt><dd class="col-sm-7">Almacenados en <code>./data/</code></dd>
              <dt class="col-sm-5">Backup</dt><dd class="col-sm-7">Copia la carpeta <code>delivery-manager/</code></dd>
            </dl>
            <hr />
            <p class="mb-1 text-muted-sm"><i class="bi bi-lightbulb me-1"></i><strong>Portabilidad:</strong> Para llevar la app a otro PC, copia la carpeta completa. En el destino ejecuta <code>npm install</code> y luego <code>npm start</code>.</p>
          </div>
        </div>
      </div>
    </div>`;
  }

  function buildServicesRows() {
    if (!services.length) return '<tr><td colspan="6" class="text-center text-muted">Sin servicios</td></tr>';
    return services.map(s => `
    <tr id="svc-row-${s.id}">
      <td><input type="color" class="form-control form-control-color p-0 border-0" style="width:30px;height:30px" id="svc-color-${s.id}" value="${s.color}" title="Color" /></td>
      <td><input type="text" class="form-control form-control-sm" id="svc-name-${s.id}" value="${s.name}" /></td>
      <td><input type="text" class="form-control form-control-sm" id="svc-jira-${s.id}" value="${s.jiraProject || ''}" placeholder="KEY" /></td>
      <td>
        <input type="text" class="form-control form-control-sm" id="svc-vackey-${s.id}"
          value="${s.vacationIssueKey || ''}"
          placeholder="Ej: APPIAN-2"
          title="Issue Jira padre de peticiones de vacaciones" />
      </td>
      <td>
        <select class="form-select form-select-sm" id="svc-status-${s.id}">
          <option value="active" ${s.status === 'active' ? 'selected' : ''}>Activo</option>
          <option value="inactive" ${s.status === 'inactive' ? 'selected' : ''}>Inactivo</option>
        </select>
      </td>
      <td>
        <div class="d-flex gap-1">
          <button class="btn btn-sm btn-outline-success" onclick="SettingsModule.saveService('${s.id}')" title="Guardar"><i class="bi bi-check-lg"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="SettingsModule.removeService('${s.id}')" title="Eliminar"><i class="bi bi-trash"></i></button>
        </div>
      </td>
    </tr>`).join('');
  }

  async function saveJira() {
    const jira = {
      baseUrl:  document.getElementById('cfg-jira-url').value.trim().replace(/\/$/, ''),
      username: document.getElementById('cfg-jira-user').value.trim(),
      token:    document.getElementById('cfg-jira-token').value.trim(),
      authType: 'basic',
    };
    try {
      await App.api('/api/config', { method: 'PUT', body: JSON.stringify({ jira }) });
      config.jira = jira;
      App.toast('Configuracion Jira guardada', 'success');
    } catch (e) { App.toast(e.message, 'error'); }
  }

  async function testJira() {
    const result = document.getElementById('jira-test-result');
    result.innerHTML = '<div class="text-muted-sm"><div class="spinner-border spinner-border-sm me-2"></div>Probando conexion...</div>';
    try {
      const r = await App.api('/api/jira/test');
      if (r.ok) {
        result.innerHTML = `<div class="alert alert-success py-2 mb-0"><i class="bi bi-check-circle-fill me-2"></i>Conectado como <strong>${r.user?.displayName || r.user?.name || 'usuario'}</strong></div>`;
        document.getElementById('jira-status').className = 'jira-status-dot online';
      } else throw new Error(r.error);
    } catch (e) {
      result.innerHTML = `<div class="alert alert-danger py-2 mb-0"><i class="bi bi-x-circle-fill me-2"></i>${e.message}</div>`;
      document.getElementById('jira-status').className = 'jira-status-dot offline';
    }
  }

  async function saveService(id) {
    const rawVacKey = document.getElementById(`svc-vackey-${id}`)?.value.trim().toUpperCase();
    const svc = {
      name:             document.getElementById(`svc-name-${id}`)?.value.trim(),
      color:            document.getElementById(`svc-color-${id}`)?.value,
      jiraProject:      document.getElementById(`svc-jira-${id}`)?.value.trim().toUpperCase(),
      vacationIssueKey: rawVacKey || '',
      status:           document.getElementById(`svc-status-${id}`)?.value,
    };
    try {
      const updated = await App.api(`/api/services/${id}`, { method: 'PUT', body: JSON.stringify(svc) });
      const idx = services.findIndex(s => s.id === id);
      if (idx !== -1) services[idx] = updated;
      App.toast(`"${svc.name}" guardado`, 'success');
    } catch (e) { App.toast(e.message, 'error'); }
  }

  async function addService() {
    const data = {
      name: 'Nuevo Servicio',
      color: '#003087',
      jiraProject: '',
      status: 'active',
      description: '',
    };
    try {
      const created = await App.api('/api/services', { method: 'POST', body: JSON.stringify(data) });
      services.push(created);
      document.getElementById('services-table').innerHTML = buildServicesRows();
      App.toast('Servicio creado. Edita el nombre y guarda.', 'info');
    } catch (e) { App.toast(e.message, 'error'); }
  }

  function removeService(id) {
    const svc = services.find(s => s.id === id);
    App.confirm(`Eliminar servicio "${svc?.name}"? Esto no elimina el personal asignado.`, async () => {
      try {
        await App.api(`/api/services/${id}`, { method: 'DELETE' });
        services = services.filter(s => s.id !== id);
        document.getElementById('services-table').innerHTML = buildServicesRows();
        App.toast('Servicio eliminado', 'success');
      } catch (e) { App.toast(e.message, 'error'); }
    });
  }

  async function saveExcelPath() {
    const excelPath = document.getElementById('cfg-excel-path')?.value.trim();
    try {
      await App.api('/api/config', { method: 'PUT', body: JSON.stringify({ excelPath }) });
      config.excelPath = excelPath;
      App.toast('Ruta guardada', 'success');
    } catch (e) { App.toast(e.message, 'error'); }
  }

  async function previewExcel() {
    const el = document.getElementById('excel-preview');
    el.innerHTML = '<div class="text-muted-sm"><div class="spinner-border spinner-border-sm me-2"></div>Leyendo Excel...</div>';
    try {
      const data = await App.api('/api/excel/staff');
      el.innerHTML = `
      <div class="alert alert-success py-2 mb-0">
        <i class="bi bi-check-circle me-2"></i>
        <strong>${data.total} personas activas</strong> encontradas en el Excel.
        <br><small class="text-muted">Primeras 3: ${data.people.slice(0,3).map(p => p.name).join(', ')}</small>
      </div>`;
    } catch (e) {
      el.innerHTML = `<div class="alert alert-danger py-2 mb-0"><i class="bi bi-x-circle me-2"></i>${e.message}</div>`;
    }
  }

  return { render, saveJira, testJira, saveService, addService, removeService, saveExcelPath, previewExcel };
})();
