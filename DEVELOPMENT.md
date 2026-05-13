# Delivery Manager — Documentación de Desarrollo

## Descripción
Herramienta de gestión para un Senior Delivery Leader que gestiona 5 servicios de tecnología. Aplicación portable: Node.js + Express backend, SPA vanilla JS + Bootstrap 5 en frontend, almacenamiento en ficheros JSON. Sin base de datos, sin build tools.

## Stack
- **Backend**: Node.js + Express (`server.js`)
- **Frontend**: Vanilla JS + Bootstrap 5 + Chart.js (CDN, sin build)
- **Almacenamiento**: Ficheros JSON en `data/`
- **Jira**: REST API v2 + Agile API, autenticación Basic, `rejectUnauthorized: false` (cert corporativo)
- **Excel**: librería `xlsx` (npm)

## Arranque
```bash
npm install
npm start        # node server.js, puerto 3000
```
Para matar el proceso en Windows:
```powershell
powershell -Command "Get-Process -Id (Get-NetTCPConnection -LocalPort 3000 -State Listen).OwningProcess | Stop-Process -Force"
```

## Estructura de ficheros
```
delivery-manager/
├── server.js              # Backend completo (Express + rutas + lógica Excel/Jira)
├── config.json            # Configuración Jira, puerto, ruta Excel
├── package.json
├── data/
│   ├── services.json      # 5 servicios
│   ├── staff.json         # 130 empleados (fuente: Excel)
│   ├── vacations.json     # Vacaciones manuales
│   └── risks.json         # Registro de riesgos
└── public/
    ├── index.html
    └── js/
        ├── app.js             # Router SPA, App.api(), App.toast(), App.showModal()
        ├── dashboard.js
        ├── staff.js           # Módulo Equipo
        ├── vacations.js       # Módulo Vacaciones (manual + Jira worklogs)
        ├── availability.js    # Módulo Disponibilidad
        ├── risks.js           # Módulo Riesgos
        └── settings.js        # Configuración (Jira, servicios, Excel)
```

## Configuración (`config.json`)
```json
{
  "jira": {
    "baseUrl": "https://umane.emeal.nttdata.com/jiraito",
    "username": "usr_lowcode",
    "token": "TFbHvwSgJGocr1AknY1bcy75YFX3sLKwmBn0WO",
    "authType": "basic"
  },
  "port": 3000,
  "excelPath": "C:\\Users\\edu_8\\Downloads\\Personas_export_XXXX.xlsx"
}
```

## Servicios (`data/services.json`)
Cada servicio tiene:
```json
{
  "id": "svc1",
  "name": "Appian",
  "jiraProject": "APPIAN",
  "color": "#003087",
  "status": "active",
  "vacationIssueKey": "APPIAN-2",
  "excelServiceId": 280
}
```

| id   | Nombre      | jiraProject | vacationIssueKey | excelServiceId |
|------|-------------|-------------|------------------|----------------|
| svc1 | Appian      | APPIAN      | APPIAN-2         | 280            |
| svc2 | ServiceNow  | SERVICENOW  | SERVICENOW-2     | 632            |
| svc3 | OutSystems  | OUTSYST     | OUTSYST-27       | 166            |
| svc4 | IA          | IAOPT       | IAOPT-2          | 1724           |
| svc5 | Shori       | (vacío)     | (vacío)          | 607            |

## Empleados (`data/staff.json`)
130 empleados activos. Campos almacenados:
```json
{
  "id": "...",
  "empId": "131907",
  "name": "Nombre Apellido",
  "categoria": "Functional Specialist",
  "seniority": "Senior",
  "startDate": "03/06/2024",
  "endDate": "",
  "status": "active",
  "serviceId": "svc1",
  "available": false,
  "createdAt": "..."
}
```
- `available: true` = tiene "Nombre Service Team" = "Disponible" en la pestaña "Asignación Servicios" del Excel
- La sección **Disponibilidad** solo muestra empleados con `available: true` (~9 personas)

## Integración Excel

### Fichero
Ruta configurable en `config.json → excelPath`. El usuario lo exporta y actualiza la ruta en Configuración.

### Pestañas usadas
1. **Personas** — hoja 0. Columnas relevantes:
   - `Numero Empleado`, `Nombre`, `Apellido`, `Nivel Categoria`, `Estado`, `Fecha Alta`, `Fecha Baja`
   - Solo se importan filas con `Estado = "active"`

2. **Asignación Servicios** — usada para:
   - Asignar `serviceId` a cada empleado via `ID Servicio` → `excelServiceId` de services.json
   - Detectar `available: true` cuando `Nombre Service Team = "Disponible"`
   - Para empleados en múltiples servicios: se usa la asignación activa (`Fecha Fin` vacío), desempate por `Fecha Inicio` más reciente

### Función `buildServiceAssignmentMap(wb)` en server.js
Retorna un mapa `empId → { svcId, available }`.

### SENIORITY_MAP (en server.js)
Mapea `Nivel Categoria` → `Senior/Middle/Junior`. Categorías como "Functional Specialist" → Senior, "Centers Developer" → Middle, "Student 1" → Junior, etc.

### Endpoints Excel
- `GET /api/excel/staff` — lee Excel, devuelve `{ total, people }`
- `POST /api/excel/sync` — sincroniza Excel → staff.json: añade nuevos, actualiza existentes (preserva `serviceId` si Excel no lo trae), marca inactivos los que ya no están

## Integración Jira

### Vacaciones (worklogs)
- Cada servicio tiene un `vacationIssueKey` (ej: `APPIAN-2`)
- Las vacaciones son **worklogs** en ese issue (no subtareas)
- Rango: 1 enero año actual → 31 enero año siguiente
- `GET /api/jira/service-vacations?serviceId=svc1` — devuelve períodos por persona
- `fetchWorklogsInRange(jira, issueKey, fromMs, toMs)` — pagina la API de worklogs
- `groupWorklogsIntoRanges(worklogs)` — agrupa días consecutivos por autor (gap ≤3 días = mismo periodo)

### JQL importante
```js
// ORDER BY NO debe unirse con AND
jql = parts.join(' AND ') + ' ORDER BY updated DESC';
```

### Axios config
```js
const https = require('https');
const agent = new https.Agent({ rejectUnauthorized: false }); // cert corporativo
axios.create({ httpsAgent: agent, auth: { username, password: token } });
```

## Módulos Frontend

### app.js
- `App.api(url, options)` — fetch con manejo de errores y JSON
- `App.toast(msg, type)` — notificaciones
- `App.showModal({ title, body, onSave })` / `App.hideModal()`
- `App.confirm(msg, callback)`
- `App.navigate(section)` — router SPA
- `avatar(name)` — función global para iniciales coloreadas

### staff.js
- Tabla agrupada por servicio
- Columnas: Nº Empleado, Persona, Nivel Categoria, Seniority, Fecha Alta, Fecha Baja, Estado
- Botón "Sincronizar desde Excel" → preview + confirmación

### vacations.js
- Tab 1: Gestión manual de vacaciones (CRUD)
- Tab 2: Vacaciones Jira — selector de servicio, tabla pivot persona × mes (13 meses), días laborables por mes

### availability.js
- Solo muestra empleados con `available: true`
- Filtro por servicio (client-side, no recarga datos)
- Matriz semana × persona, 8 semanas vista

### settings.js
- Configuración Jira (URL, usuario, token) + test de conexión
- Tabla de servicios (nombre, color, jiraProject, vacationIssueKey, estado)
- Ruta del Excel + previsualización

## API Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/config` | Lee config.json |
| PUT | `/api/config` | Actualiza config.json |
| GET/POST | `/api/services` | CRUD servicios |
| PUT/DELETE | `/api/services/:id` | CRUD servicios |
| GET/POST | `/api/staff` | CRUD empleados |
| PUT/DELETE | `/api/staff/:id` | CRUD empleados |
| GET | `/api/vacations` | Vacaciones manuales |
| GET | `/api/availability` | Matriz disponibilidad (solo `available:true`) |
| GET | `/api/excel/staff` | Lee Excel, devuelve personas |
| POST | `/api/excel/sync` | Sincroniza Excel → staff.json |
| GET | `/api/jira/test` | Test conexión Jira |
| GET | `/api/jira/service-vacations?serviceId=` | Vacaciones por servicio desde Jira |
| GET | `/api/dashboard` | KPIs del dashboard |

## Pendientes / Ideas futuras
- Módulo de informes / exportación
- Historial de cambios en staff
- Notificaciones de vacaciones próximas
- Dashboard con gráficas por servicio (Chart.js ya incluido)
- Posibilidad de adjuntar notas a cada empleado
