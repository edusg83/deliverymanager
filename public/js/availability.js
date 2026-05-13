const AvailabilityModule = (() => {
  let _data = null;

  async function render() {
    try {
      _data = await App.api('/api/availability');
      draw('');
    } catch (e) {
      document.getElementById('page-content').innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }

  function filter(svcId) {
    draw(svcId);
    const sel = document.getElementById('avail-filter');
    if (sel) sel.value = svcId;
  }

  function draw(filterSvc) {
    const { weeks, matrix, services } = _data;
    const filtered = filterSvc ? matrix.filter(m => m.person.serviceId === filterSvc) : matrix;

    const svcOptions = services.map(s =>
      `<option value="${s.id}">${s.name}</option>`
    ).join('');

    document.getElementById('page-content').innerHTML = `
    <div class="section-header mb-3">
      <h2><i class="bi bi-bar-chart-steps me-2" style="color:var(--primary)"></i>Disponibilidad del Equipo</h2>
      <button class="btn btn-sm btn-outline-primary" onclick="AvailabilityModule.render()"><i class="bi bi-arrow-clockwise me-1"></i>Actualizar</button>
    </div>
    <div class="card mb-3">
      <div class="card-body py-2 d-flex flex-wrap gap-3 align-items-center">
        <label class="form-label mb-0 fw-600">Filtrar por servicio:</label>
        <select class="form-select form-select-sm w-auto" id="avail-filter" onchange="AvailabilityModule.filter(this.value)">
          <option value="">Todos</option>
          ${svcOptions}
        </select>
        <span class="text-muted-sm ms-2">${filtered.length} personas disponibles</span>
        <div class="ms-auto d-flex flex-wrap gap-3 align-items-center">
          <span><span class="avail-cell vacation d-inline-flex px-2 py-1 me-1">VAC</span> De vacaciones</span>
          <span><span class="avail-cell full d-inline-flex px-2 py-1 me-1">+25%</span> Disponible (&ge;25%)</span>
          <span><span class="avail-cell partial d-inline-flex px-2 py-1 me-1">&lt;25%</span> Poco disponible</span>
          <span><span class="avail-cell unavailable d-inline-flex px-2 py-1 me-1">100%</span> Sin disponibilidad</span>
        </div>
      </div>
    </div>
    <div class="avail-matrix card">
      <div class="card-body p-0">
        ${buildMatrix(weeks, filtered)}
      </div>
    </div>`;

    const sel = document.getElementById('avail-filter');
    if (sel) sel.value = filterSvc;
  }

  function buildMatrix(weeks, matrix) {
    if (!matrix.length) {
      return '<div class="empty-state"><i class="bi bi-people"></i><p>No hay personas en el equipo</p></div>';
    }

    const weekHeaders = weeks.map(w => {
      const d = new Date(w.start + 'T00:00:00');
      return `<th class="text-center" style="min-width:90px;font-size:11px;font-weight:600">
        Sem ${d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}
      </th>`;
    }).join('');

    const rows = matrix.map(({ person, service, weeks: wData }) => {
      const cells = wData.map(w => {
        let cls, label, title;
        if (w.onVacation) {
          cls = 'vacation'; label = 'Vacaciones'; title = 'De vacaciones';
        } else if (w.available >= 25) {
          cls = 'full'; label = `+${w.available}%`; title = `Disponible ${w.available}%`;
        } else if (w.available > 0) {
          cls = 'partial'; label = `${w.available}%`; title = `Solo ${w.available}% disponible`;
        } else {
          cls = 'unavailable'; label = '100% ded.'; title = `Dedicacion 100% al proyecto`;
        }
        return `<td class="text-center py-2 px-1">
          <div class="avail-cell mx-auto" style="font-size:10px" title="${title}">${label}</div>
        </td>`;
      }).join('');

      const svcColor = service?.color || '#aaa';
      return `
      <tr>
        <td style="white-space:nowrap;min-width:180px" class="ps-3 py-2">
          <div class="d-flex align-items-center gap-2">
            ${avatar(person.name)}
            <div>
              <div class="fw-600" style="font-size:13px">${person.name}</div>
              <div class="text-muted-sm">${person.role || ''}</div>
            </div>
          </div>
        </td>
        <td class="py-2" style="white-space:nowrap">
          ${service ? `<span class="badge rounded-pill text-white" style="background:${svcColor};font-size:10px">${service.name}</span>` : '—'}
        </td>
        ${cells}
      </tr>`;
    }).join('');

    // Summary row
    const summaryRow = weeks.map((_, wi) => {
      const available = matrix.filter(m => !m.weeks[wi].onVacation && m.weeks[wi].available > 0).length;
      const total = matrix.length;
      const pct = total ? Math.round((available / total) * 100) : 0;
      const cls = pct >= 80 ? 'text-success' : pct >= 50 ? 'text-warning' : 'text-danger';
      return `<td class="text-center"><small class="${cls} fw-600">${available}/${total}</small></td>`;
    }).join('');

    return `
    <div class="table-responsive">
      <table class="table table-hover mb-0">
        <thead>
          <tr>
            <th style="min-width:180px" class="ps-3">Persona</th>
            <th style="min-width:120px">Servicio</th>
            ${weekHeaders}
          </tr>
        </thead>
        <tbody>
          ${rows}
          <tr class="table-light">
            <td class="ps-3 fw-600" style="font-size:12px">Disponibles</td>
            <td></td>
            ${summaryRow}
          </tr>
        </tbody>
      </table>
    </div>`;
  }

  return { render, filter };
})();
