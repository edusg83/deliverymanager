/* ── App principal ─────────────────────────────────────────────────────── */
const App = (() => {
  const pages = {
    dashboard:    { title: 'Dashboard',       module: () => Dashboard },
    jira:         { title: 'Jira',            module: () => JiraModule },
    staff:        { title: 'Equipo',          module: () => StaffModule },
    vacations:    { title: 'Vacaciones',      module: () => VacationsModule },
    availability: { title: 'Disponibilidad',  module: () => AvailabilityModule },
    risks:        { title: 'Riesgos',         module: () => RisksModule },
    settings:     { title: 'Configuracion',   module: () => SettingsModule },
  };

  let currentPage = null;

  function navigate(page) {
    if (!pages[page]) return;
    currentPage = page;

    // Update sidebar
    document.querySelectorAll('.sidebar-nav .nav-link').forEach(a => {
      a.classList.toggle('active', a.dataset.page === page);
    });

    // Update title
    document.getElementById('page-title').textContent = pages[page].title;

    // Render
    const mod = pages[page].module();
    if (mod && typeof mod.render === 'function') {
      document.getElementById('page-content').innerHTML = '<div class="loading-spinner"><div class="spinner-border"></div> Cargando...</div>';
      mod.render();
    }
  }

  function refresh() {
    if (currentPage) navigate(currentPage);
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || res.statusText);
    }
    return res.json();
  }

  function showModal({ title, body, onSave, hideFooter = false }) {
    document.getElementById('globalModalTitle').textContent = title;
    document.getElementById('globalModalBody').innerHTML = body;
    const footer = document.getElementById('globalModalFooter');
    footer.style.display = hideFooter ? 'none' : '';

    const saveBtn = document.getElementById('globalModalSave');
    const newSaveBtn = saveBtn.cloneNode(true);
    saveBtn.parentNode.replaceChild(newSaveBtn, saveBtn);
    if (onSave) newSaveBtn.addEventListener('click', onSave);

    new bootstrap.Modal(document.getElementById('globalModal')).show();
  }

  function hideModal() {
    bootstrap.Modal.getInstance(document.getElementById('globalModal'))?.hide();
  }

  function confirm(message, onOk) {
    document.getElementById('confirmModalBody').textContent = message;
    const okBtn = document.getElementById('confirmModalOk');
    const newOk = okBtn.cloneNode(true);
    okBtn.parentNode.replaceChild(newOk, okBtn);
    newOk.addEventListener('click', () => {
      bootstrap.Modal.getInstance(document.getElementById('confirmModal'))?.hide();
      onOk();
    });
    new bootstrap.Modal(document.getElementById('confirmModal')).show();
  }

  function toast(message, type = 'info') {
    const id = 'toast-' + Date.now();
    const icons = { success: 'bi-check-circle-fill', error: 'bi-x-circle-fill', info: 'bi-info-circle-fill' };
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.id = id;
    el.className = `toast ${type}`;
    el.setAttribute('role', 'alert');
    el.innerHTML = `
      <div class="toast-header">
        <i class="bi ${icons[type] || icons.info} me-2"></i>
        <strong class="me-auto">${type === 'error' ? 'Error' : type === 'success' ? 'Exito' : 'Info'}</strong>
        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="toast"></button>
      </div>
      <div class="toast-body">${message}</div>`;
    container.appendChild(el);
    const t = new bootstrap.Toast(el, { delay: 3500 });
    t.show();
    el.addEventListener('hidden.bs.toast', () => el.remove());
  }

  function initDate() {
    const d = new Date();
    document.getElementById('today-date').textContent = d.toLocaleDateString('es-ES', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  async function checkJiraStatus() {
    const dot = document.getElementById('jira-status');
    dot.className = 'jira-status-dot checking';
    dot.title = 'Jira: verificando...';
    try {
      const r = await fetch('/api/jira/test');
      if (r.ok) {
        dot.className = 'jira-status-dot online';
        dot.title = 'Jira: conectado';
      } else throw new Error();
    } catch {
      dot.className = 'jira-status-dot offline';
      dot.title = 'Jira: sin conexion';
    }
  }

  function init() {
    initDate();

    // Sidebar toggle
    document.getElementById('sidebar-toggle').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('collapsed');
    });

    // Navigation
    document.querySelectorAll('.sidebar-nav .nav-link').forEach(a => {
      a.addEventListener('click', e => {
        e.preventDefault();
        navigate(a.dataset.page);
      });
    });

    // Default page
    navigate('dashboard');

    // Check Jira
    checkJiraStatus();
  }

  return { init, navigate, refresh, api, showModal, hideModal, confirm, toast };
})();

// ── Helpers globales ───────────────────────────────────────────────────────
function avatarColor(name = '') {
  const colors = ['#003087','#00a3e0','#00875a','#ff7043','#7b1fa2','#e91e63','#009688'];
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % colors.length;
  return colors[Math.abs(h)];
}

function avatar(name = '') {
  const initials = name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return `<span class="avatar" style="background:${avatarColor(name)}">${initials}</span>`;
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysUntil(d) {
  if (!d) return null;
  const diff = new Date(d) - new Date();
  return Math.ceil(diff / 86400000);
}

function statusBadge(status) {
  const map = {
    'To Do': 'open', 'Por Hacer': 'open', 'Backlog': 'open',
    'In Progress': 'inprogress', 'En Progreso': 'inprogress',
    'Done': 'done', 'Hecho': 'done', 'Cerrado': 'done',
    'In Review': 'review', 'En Revision': 'review',
    'Blocked': 'blocked', 'Bloqueado': 'blocked',
  };
  const cls = map[status] || 'open';
  return `<span class="status-badge ${cls}">${status}</span>`;
}

function issueTypeIcon(type = '') {
  const t = type.toLowerCase();
  if (t.includes('bug'))   return '<i class="bi bi-bug-fill text-danger"></i>';
  if (t.includes('epic'))  return '<i class="bi bi-lightning-fill text-purple" style="color:#7b1fa2"></i>';
  if (t.includes('story')) return '<i class="bi bi-bookmark-fill text-success"></i>';
  if (t.includes('task'))  return '<i class="bi bi-check-square-fill text-primary"></i>';
  return '<i class="bi bi-circle-fill text-secondary"></i>';
}

document.addEventListener('DOMContentLoaded', () => App.init());
