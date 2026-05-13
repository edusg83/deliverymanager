const express = require('express');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const https = require('https');
const XLSX = require('xlsx');

const app = express();
const CONFIG_FILE = path.join(__dirname, 'config.json');
const DATA_DIR = path.join(__dirname, 'data');

// ─── Config ────────────────────────────────────────────────────────────────
function loadConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

// ─── Data helpers ──────────────────────────────────────────────────────────
function loadData(filename) {
  const file = path.join(DATA_DIR, filename);
  if (!fs.existsSync(file)) return [];
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return []; }
}

function saveData(filename, data) {
  fs.writeFileSync(path.join(DATA_DIR, filename), JSON.stringify(data, null, 2));
}

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

// ─── Jira client factory ───────────────────────────────────────────────────
function getJiraClient() {
  const cfg = loadConfig();
  const agent = new https.Agent({ rejectUnauthorized: false });
  const auth = Buffer.from(`${cfg.jira.username}:${cfg.jira.token}`).toString('base64');
  return axios.create({
    baseURL: cfg.jira.baseUrl,
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    httpsAgent: agent,
    timeout: 15000,
  });
}

// ─── Middleware ────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Config routes ─────────────────────────────────────────────────────────
app.get('/api/config', (req, res) => {
  res.json(loadConfig());
});

app.put('/api/config', (req, res) => {
  try {
    const current = loadConfig();
    const updated = { ...current, ...req.body };
    saveConfig(updated);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Jira routes ──────────────────────────────────────────────────────────
app.get('/api/jira/test', async (req, res) => {
  try {
    const jira = getJiraClient();
    const r = await jira.get('/rest/api/2/myself');
    res.json({ ok: true, user: r.data });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/jira/projects', async (req, res) => {
  try {
    const jira = getJiraClient();
    const r = await jira.get('/rest/api/2/project');
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/jira/project/:key', async (req, res) => {
  try {
    const jira = getJiraClient();
    const r = await jira.get(`/rest/api/2/project/${req.params.key}`);
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/jira/boards', async (req, res) => {
  try {
    const jira = getJiraClient();
    const params = { maxResults: 50 };
    if (req.query.project) params.projectKeyOrId = req.query.project;
    const r = await jira.get('/rest/agile/1.0/board', { params });
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/jira/boards/:boardId/sprints', async (req, res) => {
  try {
    const jira = getJiraClient();
    const state = req.query.state || 'active,future';
    const r = await jira.get(`/rest/agile/1.0/board/${req.params.boardId}/sprint`, {
      params: { state, maxResults: 10 },
    });
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/jira/sprints/:sprintId/issues', async (req, res) => {
  try {
    const jira = getJiraClient();
    const r = await jira.get(`/rest/agile/1.0/sprint/${req.params.sprintId}/issue`, {
      params: { maxResults: 100, fields: 'summary,status,assignee,priority,issuetype,story_points,customfield_10016' },
    });
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/jira/search', async (req, res) => {
  try {
    const jira = getJiraClient();
    const { jql = '', startAt = 0, maxResults = 50 } = req.query;
    const r = await jira.get('/rest/api/2/search', {
      params: {
        jql,
        startAt: Number(startAt),
        maxResults: Number(maxResults),
        fields: 'summary,status,assignee,priority,issuetype,created,updated,duedate,customfield_10016',
      },
    });
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Miembros de un proyecto Jira (usuarios asignables activos, paginado)
app.get('/api/jira/project-members/:key', async (req, res) => {
  try {
    const jira = getJiraClient();
    const all = [];
    let startAt = 0;
    while (true) {
      const r = await jira.get('/rest/api/2/user/assignable/search', {
        params: { project: req.params.key, maxResults: 200, startAt },
      });
      const active = r.data.filter(u => u.active);
      all.push(...active);
      if (r.data.length < 200) break;
      startAt += 200;
    }
    res.json(all);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/jira/issue/:key', async (req, res) => {
  try {
    const jira = getJiraClient();
    const r = await jira.get(`/rest/api/2/issue/${req.params.key}`);
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Vacaciones desde Jira (vía worklogs) ─────────────────────────────────
// Las vacaciones se registran como worklogs sobre un issue concreto por servicio.
// Agrupa días consecutivos de un mismo autor en rangos (periodo de vacaciones).

async function fetchWorklogsInRange(jira, issueKey, fromMs, toMs) {
  const all = [];
  let startAt = 0;
  while (true) {
    const r = await jira.get(`/rest/api/2/issue/${issueKey}/worklog`, {
      params: { startAt, maxResults: 5000, startedAfter: fromMs, startedBefore: toMs },
    });
    const { worklogs, total, maxResults } = r.data;
    all.push(...worklogs);
    if (startAt + maxResults >= total) break;
    startAt += maxResults;
    if (all.length > 10000) break; // safety
  }
  return all;
}

function groupWorklogsIntoRanges(worklogs) {
  // Agrupar por persona
  const byPerson = {};
  for (const w of worklogs) {
    const name = w.author?.displayName || w.author?.name || 'Sin asignar';
    const key  = w.author?.name || w.author?.accountId || name;
    if (!byPerson[key]) byPerson[key] = { name, days: new Set() };
    byPerson[key].days.add(w.started.split('T')[0]);
  }

  const ranges = [];
  for (const { name, days } of Object.values(byPerson)) {
    const sorted = [...days].sort();
    if (!sorted.length) continue;

    let start = sorted[0];
    let end   = sorted[0];

    for (let i = 1; i <= sorted.length; i++) {
      const curr = sorted[i];
      const gap  = curr ? Math.ceil((new Date(curr) - new Date(end)) / 86400000) : null;
      // Permitir hueco de fin de semana (≤3 dias: vie→lun=3)
      if (!curr || gap > 3) {
        ranges.push({ assignee: name, startDate: start, endDate: end });
        start = curr;
        end   = curr;
      } else {
        end = curr;
      }
    }
  }

  return ranges.sort((a, b) => new Date(b.startDate) - new Date(a.startDate));
}

app.get('/api/jira/service-vacations', async (req, res) => {
  try {
    let services = loadData('services.json');
    if (req.query.serviceId) services = services.filter(s => s.id === req.query.serviceId);
    const jira = getJiraClient();

    // Rango de fechas: 1 enero año actual → 31 enero año siguiente
    const now   = new Date();
    const from  = new Date(now.getFullYear(), 0, 1);      // 1 enero año actual
    const to    = new Date(now.getFullYear() + 1, 0, 31); // 31 enero año siguiente
    const fromMs = from.getTime();
    const toMs   = to.getTime();

    const results = [];

    for (const svc of services) {
      if (!svc.vacationIssueKey) continue;

      const svcResult = {
        serviceId: svc.id,
        serviceName: svc.name,
        color: svc.color,
        issueKey: svc.vacationIssueKey,
        vacations: [],
        totalWorklogs: 0,
        error: null,
      };

      try {
        const worklogs = await fetchWorklogsInRange(jira, svc.vacationIssueKey, fromMs, toMs);
        svcResult.totalWorklogs = worklogs.length;
        svcResult.vacations = groupWorklogsIntoRanges(worklogs);
      } catch (e) {
        svcResult.error = e.response?.data?.errorMessages?.[0] || e.message;
      }

      results.push(svcResult);
    }

    res.json(results);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/jira/project/:key/versions', async (req, res) => {
  try {
    const jira = getJiraClient();
    const r = await jira.get(`/rest/api/2/project/${req.params.key}/versions`);
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Summary: issues by status for a project
app.get('/api/jira/project/:key/summary', async (req, res) => {
  try {
    const jira = getJiraClient();
    const key = req.params.key;
    const r = await jira.get('/rest/api/2/search', {
      params: {
        jql: `project = ${key} AND sprint in openSprints()`,
        maxResults: 0,
        fields: 'status',
      },
    });
    // Get counts by status
    const counts = {};
    const detail = await jira.get('/rest/api/2/search', {
      params: {
        jql: `project = ${key} AND sprint in openSprints()`,
        maxResults: 200,
        fields: 'status,priority',
      },
    });
    detail.data.issues.forEach(i => {
      const s = i.fields.status.name;
      counts[s] = (counts[s] || 0) + 1;
    });
    res.json({ total: r.data.total, byStatus: counts, issues: detail.data.issues });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── CRUD factory ──────────────────────────────────────────────────────────
function crudRoutes(router, filename) {
  router.get('/', (req, res) => res.json(loadData(filename)));

  router.post('/', (req, res) => {
    const items = loadData(filename);
    const item = { id: genId(), ...req.body, createdAt: new Date().toISOString() };
    items.push(item);
    saveData(filename, items);
    res.status(201).json(item);
  });

  router.put('/:id', (req, res) => {
    const items = loadData(filename);
    const idx = items.findIndex(i => i.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    items[idx] = { ...items[idx], ...req.body, id: req.params.id };
    saveData(filename, items);
    res.json(items[idx]);
  });

  router.delete('/:id', (req, res) => {
    let items = loadData(filename);
    const before = items.length;
    items = items.filter(i => i.id !== req.params.id);
    if (items.length === before) return res.status(404).json({ error: 'Not found' });
    saveData(filename, items);
    res.json({ ok: true });
  });
}

// ─── Excel import ──────────────────────────────────────────────────────────
const SENIORITY_MAP = {
  'Managing Consultant':      'Senior',
  'Senior Consultant':        'Senior',
  'Consultant':               'Middle',
  'Functional Specialist':    'Senior',
  'Technical Specialist':     'Senior',
  'Associate Consultant':     'Middle',
  'Junior Consultant':        'Junior',
  'Student 1':                'Junior',
  'Student 2':                'Junior',
};

function buildServiceAssignmentMap(wb) {
  // Find the "Asignación Servicios" sheet (flexible name matching)
  const assignSheetName = wb.SheetNames.find(n => n.toLowerCase().includes('asign'));
  if (!assignSheetName) return {};

  const sheet = wb.Sheets[assignSheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  if (rows.length < 2) return {};

  const [header, ...data] = rows;
  const col = name => header.findIndex(h => String(h).toLowerCase().includes(name.toLowerCase()));

  const iEmpId       = col('numero');           // Numero Empleado
  const iSvcId       = col('id servicio');      // ID Servicio (numeric)
  const iFechaIni    = col('fecha ini');         // Fecha Inicio
  const iFechaFin    = col('fecha fin');         // Fecha Fin (null = active)
  const iSvcTeamName = col('nombre service team'); // Nombre Service Team

  if (iEmpId === -1 || iSvcId === -1) return {};

  // Load services to build excelServiceId → serviceId map
  const services = loadData('services.json');
  const excelIdToSvcId = {};
  services.forEach(s => {
    if (s.excelServiceId) excelIdToSvcId[String(s.excelServiceId)] = s.id;
  });

  // Build map: empId → best assignment
  // Also track if any row for this employee has Nombre Service Team = "Disponible"
  const empMap = {};
  const availableEmpIds = new Set();
  data.forEach(row => {
    const empId  = String(row[iEmpId]  || '').trim();
    if (!empId) return;

    const svcTeamName = String(row[iSvcTeamName] || '').trim();
    if (svcTeamName.toLowerCase() === 'disponible') availableEmpIds.add(empId);

    const svcExId = String(row[iSvcId] || '').trim();
    const svcId  = excelIdToSvcId[svcExId];
    if (!svcId) return;

    const fechaFin = row[iFechaFin];
    const isActive = !fechaFin || String(fechaFin).trim() === '' || String(fechaFin).trim() === '0';
    const fechaIni = row[iFechaIni];

    const existing = empMap[empId];
    // Prefer active (no Fecha Fin), then most recent Fecha Inicio
    if (!existing) {
      empMap[empId] = { svcId, isActive, fechaIni };
    } else if (isActive && !existing.isActive) {
      empMap[empId] = { svcId, isActive, fechaIni };
    } else if (isActive === existing.isActive) {
      // Both same status: pick most recent Fecha Inicio
      if ((fechaIni || 0) > (existing.fechaIni || 0)) {
        empMap[empId] = { svcId, isActive, fechaIni };
      }
    }
  });

  // Return empId → { svcId, available }
  const result = {};
  Object.entries(empMap).forEach(([empId, { svcId }]) => {
    result[empId] = { svcId, available: availableEmpIds.has(empId) };
  });
  // Also include employees with "Disponible" but no mapped service
  availableEmpIds.forEach(empId => {
    if (!result[empId]) result[empId] = { svcId: '', available: true };
  });
  return result;
}

function parseExcel(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`Fichero no encontrado: ${filePath}`);
  const wb = XLSX.readFile(filePath);

  // Build service assignment map from "Asignación Servicios" tab
  const assignMap = buildServiceAssignmentMap(wb);

  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

  const [header, ...data] = rows;
  const col = name => header.findIndex(h => String(h).toLowerCase().includes(name.toLowerCase()));

  const iEmpId     = col('numero');
  const iNombre    = col('nombre');
  const iApellido  = col('apellido');
  const iCategoria = col('nivel categoria');
  const iEstado    = col('estado');
  const iAlta      = col('fecha alta');
  const iBaja      = col('fecha baja');

  return data
    .filter(row => row[iEstado] && String(row[iEstado]).toLowerCase() === 'active')
    .map(row => {
      const empId    = String(row[iEmpId]   || '').trim();
      const nombre   = String(row[iNombre]  || '').trim();
      const apellido = String(row[iApellido] || '').trim();
      const categoria = String(row[iCategoria] || '').trim();
      return {
        empId,
        name:      `${nombre} ${apellido}`.trim(),
        categoria,
        seniority: SENIORITY_MAP[categoria] || 'Middle',
        startDate: row[iAlta] ? String(row[iAlta]).trim() : '',
        endDate:   row[iBaja] ? String(row[iBaja]).trim() : '',
        status:    'active',
        serviceId: assignMap[empId]?.svcId || '',
        available: assignMap[empId]?.available || false,
      };
    });
}

// Leer Excel y devolver lista de personas activas
app.get('/api/excel/staff', (req, res) => {
  try {
    const cfg = loadConfig();
    if (!cfg.excelPath) return res.status(400).json({ error: 'Ruta de Excel no configurada' });
    const people = parseExcel(cfg.excelPath);
    res.json({ total: people.length, people });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Sincronizar Excel → staff.json (añade nuevos, marca baja los que ya no están)
app.post('/api/excel/sync', (req, res) => {
  try {
    const cfg = loadConfig();
    if (!cfg.excelPath) return res.status(400).json({ error: 'Ruta de Excel no configurada' });

    const excelPeople = parseExcel(cfg.excelPath);
    const current = loadData('staff.json');

    const excelNames = new Set(excelPeople.map(p => p.name.toLowerCase()));
    let added = 0, updated = 0;

    for (const ep of excelPeople) {
      const existing = current.find(p => p.name.toLowerCase() === ep.name.toLowerCase());
      if (!existing) {
        current.push({ id: genId(), ...ep, createdAt: new Date().toISOString() });
        added++;
      } else {
        // Actualizar campos del Excel; serviceId del Excel tiene prioridad si lo trae, sino preservar manual
        existing.empId     = ep.empId     || existing.empId;
        existing.seniority = ep.seniority || existing.seniority;
        existing.categoria = ep.categoria || existing.categoria;
        existing.startDate = ep.startDate || existing.startDate;
        existing.endDate   = ep.endDate   || existing.endDate;
        existing.status    = 'active';
        if (ep.serviceId) existing.serviceId = ep.serviceId;
        existing.available = ep.available;
        updated++;
      }
    }

    // Marcar como inactivos los que ya no están en el Excel
    let deactivated = 0;
    for (const p of current) {
      if (p.status === 'active' && !excelNames.has(p.name.toLowerCase())) {
        p.status = 'inactive';
        deactivated++;
      }
    }

    saveData('staff.json', current);
    res.json({ added, updated, deactivated, total: current.length });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const servicesRouter = express.Router();
crudRoutes(servicesRouter, 'services.json');
app.use('/api/services', servicesRouter);

const staffRouter = express.Router();
crudRoutes(staffRouter, 'staff.json');
app.use('/api/staff', staffRouter);

const vacationsRouter = express.Router();
crudRoutes(vacationsRouter, 'vacations.json');
app.use('/api/vacations', vacationsRouter);

const risksRouter = express.Router();
crudRoutes(risksRouter, 'risks.json');
app.use('/api/risks', risksRouter);

// ─── Dashboard summary ─────────────────────────────────────────────────────
app.get('/api/dashboard', (req, res) => {
  const staff = loadData('staff.json');
  const vacations = loadData('vacations.json');
  const services = loadData('services.json');
  const risks = loadData('risks.json');

  const today = new Date();
  const in14 = new Date(today); in14.setDate(today.getDate() + 14);

  const upcoming = vacations.filter(v => {
    const s = new Date(v.startDate);
    return s >= today && s <= in14;
  });

  const activeRisks = risks.filter(r => r.status !== 'Cerrado');
  const highRisks = risks.filter(r => r.status !== 'Cerrado' && (r.impact === 'Alto' || r.impact === 'Critico'));

  const staffByService = {};
  services.forEach(s => { staffByService[s.id] = 0; });
  staff.forEach(p => {
    if (p.serviceId && staffByService[p.serviceId] !== undefined) {
      staffByService[p.serviceId]++;
    }
  });

  res.json({
    totalStaff: staff.length,
    totalServices: services.length,
    upcomingVacations: upcoming.length,
    activeRisks: activeRisks.length,
    highRisks: highRisks.length,
    upcoming,
    staffByService,
    services,
  });
});

// ─── Availability ──────────────────────────────────────────────────────────
app.get('/api/availability', (req, res) => {
  const staff = loadData('staff.json');
  const vacations = loadData('vacations.json');
  const services = loadData('services.json');

  // Build week slots: next 8 weeks
  const weeks = [];
  const base = new Date();
  base.setDate(base.getDate() - base.getDay() + 1); // Monday
  for (let w = 0; w < 8; w++) {
    const start = new Date(base);
    start.setDate(base.getDate() + w * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 4); // Friday
    weeks.push({ start: start.toISOString().split('T')[0], end: end.toISOString().split('T')[0] });
  }

  const matrix = staff.filter(p => p.available).map(person => {
    const weekData = weeks.map(week => {
      const onVacation = vacations.some(v => {
        const vs = new Date(v.startDate);
        const ve = new Date(v.endDate);
        const ws = new Date(week.start);
        const we = new Date(week.end);
        return v.personId === person.id && vs <= we && ve >= ws;
      });
      const allocation = Number(person.allocation) || 100;
      const available = onVacation ? 0 : Math.max(0, 100 - allocation);
      return { onVacation, allocation, available };
    });
    const service = services.find(s => s.id === person.serviceId);
    return { person, service, weeks: weekData };
  });

  res.json({ weeks, matrix, services });
});

// ─── Start server ──────────────────────────────────────────────────────────
const cfg = loadConfig();
const PORT = cfg.port || 3000;
app.listen(PORT, () => {
  console.log(`\n  Delivery Manager corriendo en http://localhost:${PORT}`);
  console.log(`  Configuracion Jira: ${cfg.jira.baseUrl}`);
  console.log(`  Presiona Ctrl+C para detener\n`);
});
