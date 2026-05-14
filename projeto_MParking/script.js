/* =========================================================
   MParking — Lógica principal
   ========================================================= */

// ─── CONFIGURAÇÕES ───────────────────────────────────────
const TOTAL_SPOTS = 25;
const VIP_SPOTS   = [1, 2, 3];   // vagas 1,2,3 são VIP
const RATE_COMUM  = 8;            // R$/hora
const RATE_VIP    = 12;           // R$/hora VIP

// ─── ESTADO ──────────────────────────────────────────────
let spots   = {};   // mapa de vagas
let log     = [];   // movimentos recentes (máx 50)
let history = [];   // todos os registros com saída
let charts  = {};   // instâncias Chart.js
let currentChartMode = 'dia';

// ─── INICIALIZAÇÃO ────────────────────────────────────────
function init() {
  buildSpots();
  loadDemoData();
  populateVagaSelect();
  refreshAll();
  refreshClock();
  setInterval(refreshClock, 1000);
  setInterval(() => {
    refreshMetrics();
    renderActiveTbl();
  }, 30000);
}

function buildSpots() {
  for (let i = 1; i <= TOTAL_SPOTS; i++) {
    const isVip = VIP_SPOTS.includes(i);
    const id    = isVip ? 'V' + i : 'A' + i;
    spots[id]   = { id, type: isVip ? 'vip' : 'comum', occ: false, vehicle: null };
  }
}

function loadDemoData() {
  // Histórico de saídas (demo)
  const hist = [
    { placa:'BRA-2024', motorista:'Carlos Lima',   tipo:'vip',       vaga:'V1', hrsBack:3,  durHrs:2  },
    { placa:'MPA-1234', motorista:'Ana Costa',     tipo:'comum',     vaga:'A5', hrsBack:5,  durHrs:2  },
    { placa:'PRK-9999', motorista:'João Silva',    tipo:'mensalista', vaga:'A8', hrsBack:8,  durHrs:4  },
    { placa:'SPO-4567', motorista:'Maria Luz',     tipo:'comum',     vaga:'A12',hrsBack:6,  durHrs:3  },
    { placa:'ABC-7891', motorista:'Pedro Ramos',   tipo:'vip',       vaga:'V2', hrsBack:2,  durHrs:1.5},
    { placa:'CAR-1111', motorista:'Lucia Matos',   tipo:'comum',     vaga:'A4', hrsBack:4,  durHrs:3  },
    { placa:'BRA-3210', motorista:'Fernanda S.',   tipo:'comum',     vaga:'A9', hrsBack:7,  durHrs:2  },
    { placa:'VIP-0001', motorista:'Diretor CEO',   tipo:'vip',       vaga:'V3', hrsBack:9,  durHrs:3  },
    { placa:'MPA-5500', motorista:'Ricardo N.',    tipo:'mensalista', vaga:'A15',hrsBack:10, durHrs:5  },
    { placa:'GHI-3344', motorista:'Beatriz W.',    tipo:'comum',     vaga:'A7', hrsBack:12, durHrs:2  },
  ];

  hist.forEach(h => {
    const entrada = subH(h.hrsBack);
    const saida   = new Date(entrada.getTime() + h.durHrs * 3600000);
    const valor   = calcValor(h.tipo, h.durHrs);
    history.push({ placa: h.placa, motorista: h.motorista, tipo: h.tipo,
                   vaga: h.vaga, entrada, saida, valor });
  });

  // Veículos ativos (demo)
  const ativos = [
    { placa:'BRA-5678', motorista:'Roberto N.',   tipo:'vip',       vaga:'V1', minsBack:90  },
    { placa:'MPA-0099', motorista:'Fernanda K.',  tipo:'comum',     vaga:'A4', minsBack:45  },
    { placa:'XYZ-3344', motorista:'Pedro M.',     tipo:'mensalista', vaga:'A11',minsBack:200 },
  ];

  ativos.forEach(v => {
    spots[v.vaga].occ     = true;
    spots[v.vaga].vehicle = {
      placa:    v.placa,
      motorista:v.motorista,
      tipo:     v.tipo,
      vaga:     v.vaga,
      entrada:  subM(v.minsBack),
    };
    log.unshift({ hora: new Date(), placa: v.placa, tipo: v.tipo,
                  vaga: v.vaga, valor: '-', status: 'in' });
  });
}

// ─── HELPERS DE TEMPO ────────────────────────────────────
function subH(h) {
  const d = new Date();
  d.setTime(d.getTime() - h * 3600000);
  return d;
}

function subM(m) {
  const d = new Date();
  d.setTime(d.getTime() - m * 60000);
  return d;
}

function fmtTime(date) {
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function fmtDate(date) {
  return date.toLocaleDateString('pt-BR');
}

function minutesBetween(a, b) {
  return Math.floor((b - a) / 60000);
}

function hoursBetween(a, b) {
  return (b - a) / 3600000;
}

// ─── CÁLCULO DE VALOR ────────────────────────────────────
function calcValor(tipo, hrs) {
  if (tipo === 'mensalista') return 0;
  const rate = tipo === 'vip' ? RATE_VIP : RATE_COMUM;
  return Math.ceil(hrs) * rate;
}

// ─── VAGAS LIVRES ────────────────────────────────────────
function freeSpot(tipo) {
  if (tipo === 'vip') {
    const s = Object.values(spots).find(s => s.type === 'vip' && !s.occ);
    if (s) return s.id;
  }
  const s = Object.values(spots).find(s => s.type === 'comum' && !s.occ);
  return s ? s.id : null;
}

function populateVagaSelect() {
  const sel = document.getElementById('vagaIn');
  sel.innerHTML = '<option value="">Auto (melhor vaga disponível)</option>';
  Object.values(spots).filter(s => !s.occ).forEach(s => {
    const opt = document.createElement('option');
    opt.value       = s.id;
    opt.textContent = s.id + (s.type === 'vip' ? ' ⭐ VIP' : '');
    sel.appendChild(opt);
  });
}

// ─── REGISTRAR ENTRADA ────────────────────────────────────
function registrarEntrada() {
  const placa     = document.getElementById('placaIn').value.trim().toUpperCase();
  const motorista = document.getElementById('motoristIn').value.trim() || '—';
  const tipo      = document.getElementById('tipoIn').value;
  let vagaId      = document.getElementById('vagaIn').value || freeSpot(tipo);

  if (!placa) { notify('Informe a placa!', 'err'); return; }

  const jaEsta = Object.values(spots).some(
    s => s.occ && s.vehicle && s.vehicle.placa === placa
  );
  if (jaEsta) { notify('Veículo já está no estacionamento!', 'err'); return; }
  if (!vagaId) { notify('Sem vagas disponíveis!', 'err'); return; }

  spots[vagaId].occ     = true;
  spots[vagaId].vehicle = { placa, motorista, tipo, vaga: vagaId, entrada: new Date() };

  log.unshift({ hora: new Date(), placa, tipo, vaga: vagaId, valor: '-', status: 'in' });
  if (log.length > 50) log.pop();

  notify(`Entrada registrada: ${placa} → Vaga ${vagaId}`, 'ok');

  document.getElementById('placaIn').value    = '';
  document.getElementById('motoristIn').value = '';

  refreshAll();
  populateVagaSelect();
}

// ─── REGISTRAR SAÍDA ─────────────────────────────────────
function registrarSaida() {
  const placa = document.getElementById('placaOut').value.trim().toUpperCase();
  if (!placa) { notify('Informe a placa!', 'err'); return; }

  const entry = Object.values(spots).find(
    s => s.occ && s.vehicle && s.vehicle.placa === placa
  );
  if (!entry) { notify('Veículo não encontrado!', 'err'); return; }

  const v    = entry.vehicle;
  const hrs  = hoursBetween(v.entrada, new Date());
  const valor = calcValor(v.tipo, hrs);

  history.unshift({
    placa:     v.placa, motorista: v.motorista, tipo: v.tipo,
    vaga:      v.vaga,  entrada:   v.entrada,   saida: new Date(), valor
  });

  const valorLabel = v.tipo === 'mensalista' ? 'Mensalista' : 'R$' + valor;
  log.unshift({ hora: new Date(), placa: v.placa, tipo: v.tipo,
                vaga: v.vaga, valor: valorLabel, status: 'out' });
  if (log.length > 50) log.pop();

  entry.occ     = false;
  entry.vehicle = null;

  notify(`Saída: ${placa} • ${valorLabel}`, 'ok');

  document.getElementById('placaOut').value = '';
  document.getElementById('previewSaida').textContent =
    'Informe a placa para calcular o valor';

  refreshAll();
  populateVagaSelect();
}

// Preview de saída ao digitar placa
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('placaOut').addEventListener('input', function () {
    const placa = this.value.trim().toUpperCase();
    const entry = Object.values(spots).find(
      s => s.occ && s.vehicle && s.vehicle.placa === placa
    );
    const box = document.getElementById('previewSaida');
    if (entry) {
      const v    = entry.vehicle;
      const mins = minutesBetween(v.entrada, new Date());
      const hrs  = mins / 60;
      const val  = v.tipo === 'mensalista'
        ? 'Mensalista — sem cobrança'
        : 'R$' + Math.ceil(hrs) * (v.tipo === 'vip' ? RATE_VIP : RATE_COMUM);
      box.innerHTML =
        `<span style="color:var(--g)">✓ ${v.motorista || placa}</span>` +
        ` &nbsp;•&nbsp; Vaga ${v.vaga}` +
        ` &nbsp;•&nbsp; ${mins}min` +
        ` &nbsp;•&nbsp; <strong style="color:#fff">${val}</strong>`;
    } else {
      box.textContent = 'Informe a placa para calcular o valor';
    }
  });
});

// Forçar saída a partir da lista de ativos
function forcarSaida(placa) {
  document.getElementById('placaOut').value = placa;
  registrarSaida();
  goPage('entradas');
}

// ─── REFRESH GERAL ────────────────────────────────────────
function refreshAll() {
  refreshMetrics();
  renderLotGrid();
  renderLogTbl();
  renderActiveTbl();
  renderHistTbl();
  buildCharts();
  refreshVagaMetrics();
  refreshRelatorios();
  refreshTopClientes();
}

// ─── RELÓGIO ─────────────────────────────────────────────
function refreshClock() {
  const n = new Date();
  document.getElementById('clockPill').textContent =
    n.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  document.getElementById('datePill').textContent = fmtDate(n);
}

// ─── MÉTRICAS DASHBOARD ───────────────────────────────────
function getFatTotal()  { return history.reduce((s, h) => s + h.valor, 0); }
function getOccupied()  { return Object.values(spots).filter(s => s.occ).length; }

function getTodayClients() {
  const today = new Date().toDateString();
  return history.filter(h => h.saida && h.saida.toDateString() === today).length
       + getOccupied();
}

function getWeekFat() {
  const limit = Date.now() - 7 * 86400000;
  return history.filter(h => h.saida && h.saida.getTime() > limit)
                .reduce((s, h) => s + h.valor, 0);
}

function getMonthFat() {
  const m = new Date().getMonth();
  return history.filter(h => h.saida && h.saida.getMonth() === m)
                .reduce((s, h) => s + h.valor, 0);
}

function refreshMetrics() {
  const occ  = getOccupied();
  const free = TOTAL_SPOTS - occ;
  const pct  = Math.round(occ / TOTAL_SPOTS * 100);
  const vipA = Object.values(spots).filter(
    s => s.occ && s.vehicle && s.vehicle.tipo === 'vip'
  ).length;

  document.getElementById('metricCards').innerHTML = `
    <div class="mc">
      <div class="label"><i class="ti ti-coin" aria-hidden="true"></i> Faturamento total</div>
      <div class="val">R$${getFatTotal().toLocaleString('pt-BR')}</div>
      <div class="trend">↑ acumulado</div>
    </div>
    <div class="mc purple">
      <div class="label"><i class="ti ti-users" aria-hidden="true"></i> Clientes hoje</div>
      <div class="val">${getTodayClients()}</div>
      <div class="sub">entradas registradas</div>
    </div>
    <div class="mc cian">
      <div class="label"><i class="ti ti-parking" aria-hidden="true"></i> Ocupação</div>
      <div class="val">${occ}/${TOTAL_SPOTS}</div>
      <div class="sub">${pct}% ocupado &bull; ${free} livres</div>
    </div>
    <div class="mc">
      <div class="label"><i class="ti ti-calendar-month" aria-hidden="true"></i> Mês atual</div>
      <div class="val">R$${getMonthFat().toLocaleString('pt-BR')}</div>
      <div class="sub">faturamento do mês</div>
    </div>
    <div class="mc purple">
      <div class="label"><i class="ti ti-calendar-week" aria-hidden="true"></i> Esta semana</div>
      <div class="val">R$${getWeekFat().toLocaleString('pt-BR')}</div>
      <div class="sub">últimos 7 dias</div>
    </div>
    <div class="mc cian">
      <div class="label"><i class="ti ti-crown" aria-hidden="true"></i> VIP ativos</div>
      <div class="val">${vipA}/${VIP_SPOTS.length}</div>
      <div class="sub">vagas VIP ocupadas</div>
    </div>
  `;
}

// ─── LOG TABELA ───────────────────────────────────────────
function renderLogTbl() {
  document.getElementById('logTbl').innerHTML = log.slice(0, 14).map(l => `
    <tr>
      <td>${fmtTime(l.hora)}</td>
      <td style="font-weight:500">${l.placa}</td>
      <td><span class="badge ${badgeClass(l.tipo)}">${l.tipo}</span></td>
      <td>${l.vaga}</td>
      <td>${l.valor === '-' ? '—' : l.valor}</td>
      <td><span class="badge ${l.status}">${l.status === 'in' ? 'Entrada' : 'Saída'}</span></td>
    </tr>
  `).join('');
}

// ─── VEÍCULOS ATIVOS ─────────────────────────────────────
function renderActiveTbl() {
  const active = Object.values(spots).filter(s => s.occ && s.vehicle);
  document.getElementById('inCount').textContent = active.length + ' dentro';

  document.getElementById('activeTbl').innerHTML = active.length === 0
    ? '<tr><td colspan="8" style="text-align:center;color:var(--txt2);padding:20px">Nenhum veículo no momento</td></tr>'
    : active.map(s => {
        const v    = s.vehicle;
        const mins = minutesBetween(v.entrada, new Date());
        const hrs  = mins / 60;
        const prev = v.tipo === 'mensalista'
          ? '<span style="color:#f0e060">Mensalista</span>'
          : '<span style="color:var(--g);font-weight:500">R$' + Math.ceil(hrs) * (v.tipo === 'vip' ? RATE_VIP : RATE_COMUM) + '</span>';
        return `
          <tr>
            <td style="font-weight:500">${v.placa}</td>
            <td>${v.motorista}</td>
            <td><span class="badge ${badgeClass(v.tipo)}">${v.tipo}</span></td>
            <td>${v.vaga}</td>
            <td>${fmtTime(v.entrada)}</td>
            <td>${mins}min</td>
            <td>${prev}</td>
            <td>
              <button class="btn small red" onclick="forcarSaida('${v.placa}')">
                <i class="ti ti-logout" aria-hidden="true"></i> Saída
              </button>
            </td>
          </tr>
        `;
      }).join('');
}

// ─── HISTÓRICO ────────────────────────────────────────────
function renderHistTbl() {
  document.getElementById('histTbl').innerHTML = history.slice(0, 30).map(h => `
    <tr>
      <td>${h.saida ? fmtDate(h.saida) : '—'}</td>
      <td style="font-weight:500">${h.placa}</td>
      <td>${h.motorista}</td>
      <td><span class="badge ${badgeClass(h.tipo)}">${h.tipo}</span></td>
      <td>${fmtTime(h.entrada)}</td>
      <td>${h.saida ? fmtTime(h.saida) : '—'}</td>
      <td>${h.saida ? minutesBetween(h.entrada, h.saida) + 'min' : '—'}</td>
      <td style="color:var(--g);font-weight:500">${
        h.tipo === 'mensalista' ? 'Mensalista' : 'R$' + h.valor
      }</td>
    </tr>
  `).join('');
}

// ─── GRADE DE VAGAS ───────────────────────────────────────
function renderLotGrid() {
  document.getElementById('lotGrid').innerHTML = Object.values(spots).map(s => {
    let cls, icon;
    if (s.type === 'vip' && !s.occ)  { cls = 'vip-free'; icon = 'ti-parking'; }
    if (s.type === 'vip' && s.occ)   { cls = 'vip-occ';  icon = 'ti-car'; }
    if (s.type === 'comum' && !s.occ) { cls = 'free';     icon = 'ti-parking'; }
    if (s.type === 'comum' && s.occ)  { cls = 'occ';      icon = 'ti-car'; }
    const title = s.vehicle
      ? `${s.id} — ${s.vehicle.placa} (${s.vehicle.tipo})`
      : `${s.id} — Livre`;
    return `
      <div class="spot ${cls}" title="${title}" onclick="openVagaModal('${s.id}')">
        <i class="ti ${icon}" aria-hidden="true"></i>
        <div class="spot-label">${s.id}</div>
      </div>
    `;
  }).join('');
}

// Modal de detalhe da vaga
function openVagaModal(id) {
  const s   = spots[id];
  const box = document.getElementById('modalContent');
  if (!s.occ || !s.vehicle) {
    box.innerHTML = `
      <h2><i class="ti ti-parking" style="color:var(--g)"></i> Vaga ${id}</h2>
      <div class="info-row"><span>Status</span><strong style="color:var(--g)">Livre</strong></div>
      <div class="info-row"><span>Tipo</span><strong>${s.type.toUpperCase()}</strong></div>
    `;
  } else {
    const v    = s.vehicle;
    const mins = minutesBetween(v.entrada, new Date());
    const hrs  = mins / 60;
    const val  = calcValor(v.tipo, hrs);
    box.innerHTML = `
      <h2><i class="ti ti-car" style="color:var(--p)"></i> Vaga ${id}</h2>
      <div class="info-row"><span>Placa</span>    <strong>${v.placa}</strong></div>
      <div class="info-row"><span>Motorista</span><strong>${v.motorista}</strong></div>
      <div class="info-row"><span>Tipo</span>     <strong>${v.tipo}</strong></div>
      <div class="info-row"><span>Entrada</span>  <strong>${fmtTime(v.entrada)}</strong></div>
      <div class="info-row"><span>Tempo</span>    <strong>${mins} minutos</strong></div>
      <div class="info-row"><span>Valor atual</span>
        <strong style="color:var(--g)">${v.tipo === 'mensalista' ? 'Mensalista' : 'R$' + val}</strong>
      </div>
      <button class="btn exit" style="margin-top:14px" onclick="forcarSaida('${v.placa}');closeModal()">
        <i class="ti ti-logout"></i> Registrar saída
      </button>
    `;
  }
  document.getElementById('vagaModal').classList.add('open');
}

function closeModal() {
  document.getElementById('vagaModal').classList.remove('open');
}

// ─── MÉTRICAS VAGAS ───────────────────────────────────────
function refreshVagaMetrics() {
  const occ    = getOccupied();
  const free   = TOTAL_SPOTS - occ;
  const vipOcc = Object.values(spots).filter(s => s.type === 'vip' && s.occ).length;
  document.getElementById('vagaMetrics').innerHTML = `
    <div class="mc">
      <div class="label">Total de vagas</div>
      <div class="val">${TOTAL_SPOTS}</div>
    </div>
    <div class="mc purple">
      <div class="label">Ocupadas</div>
      <div class="val" style="color:var(--p)">${occ}</div>
    </div>
    <div class="mc">
      <div class="label">Disponíveis</div>
      <div class="val" style="color:var(--g)">${free}</div>
    </div>
    <div class="mc cian">
      <div class="label">VIP ocupadas</div>
      <div class="val">${vipOcc}/${VIP_SPOTS.length}</div>
    </div>
  `;
}

// ─── RELATÓRIOS ───────────────────────────────────────────
function refreshRelatorios() {
  const fat   = getFatTotal();
  const week  = getWeekFat();
  const mes   = getMonthFat();
  const total = history.length + getOccupied();
  document.getElementById('relMetrics').innerHTML = `
    <div class="mc">
      <div class="label">Faturamento total</div>
      <div class="val">R$${fat.toLocaleString('pt-BR')}</div>
    </div>
    <div class="mc purple">
      <div class="label">Esta semana</div>
      <div class="val">R$${week}</div>
    </div>
    <div class="mc">
      <div class="label">Este mês</div>
      <div class="val">R$${mes}</div>
    </div>
    <div class="mc cian">
      <div class="label">Total de clientes</div>
      <div class="val">${total}</div>
    </div>
  `;
}

function refreshTopClientes() {
  const map = {};
  history.forEach(h => {
    if (!map[h.placa]) map[h.placa] = { placa: h.placa, motorista: h.motorista, visitas: 0, gasto: 0 };
    map[h.placa].visitas++;
    map[h.placa].gasto += h.valor;
  });
  const top = Object.values(map).sort((a, b) => b.gasto - a.gasto).slice(0, 6);
  document.getElementById('topClientes').innerHTML = top.map((c, i) => `
    <div class="top-cliente-row">
      <div style="display:flex;align-items:center;gap:9px">
        <div class="top-rank">${i + 1}</div>
        <div>
          <div style="font-size:12px;font-weight:500">${c.placa}</div>
          <div style="font-size:10px;color:var(--txt2)">${c.motorista} &bull; ${c.visitas} visita${c.visitas > 1 ? 's' : ''}</div>
        </div>
      </div>
      <div style="font-size:13px;font-weight:500;color:var(--g)">R$${c.gasto}</div>
    </div>
  `).join('');
}

// ─── BADGE HELPER ────────────────────────────────────────
function badgeClass(tipo) {
  if (tipo === 'vip')        return 'vip';
  if (tipo === 'mensalista') return 'mensalista';
  return '';
}

// ─── NAVEGAÇÃO ENTRE PÁGINAS ──────────────────────────────
function goPage(p) {
  document.querySelectorAll('.page').forEach(e => e.classList.remove('active'));
  document.getElementById('page-' + p).classList.add('active');

  const pages = ['dashboard', 'entradas', 'vagas', 'relatorios'];
  document.querySelectorAll('.tab').forEach((el, i) => {
    el.classList.toggle('active', pages[i] === p);
  });

  if (p === 'vagas')     { refreshVagaMetrics(); renderLotGrid(); }
  if (p === 'relatorios') { refreshRelatorios(); refreshTopClientes(); buildRelChart(); buildPicoChart(); buildTipoChart(); }
  if (p === 'entradas')   { renderActiveTbl(); renderHistTbl(); }
}

// ─── NOTIFICAÇÕES ────────────────────────────────────────
function notify(msg, type = 'ok') {
  const bar = document.getElementById('notifBar');
  const n   = document.createElement('div');
  n.className = 'notif' + (type === 'err' ? ' err' : '');
  n.innerHTML = `<i class="ti ${type === 'ok' ? 'ti-check' : 'ti-alert-triangle'}" style="margin-right:6px" aria-hidden="true"></i>${msg}`;
  bar.appendChild(n);
  setTimeout(() => n.classList.add('show'), 10);
  setTimeout(() => { n.classList.remove('show'); setTimeout(() => n.remove(), 400); }, 3500);
}

// ─── GRÁFICOS ────────────────────────────────────────────
function destroyChart(key) {
  if (charts[key]) { charts[key].destroy(); delete charts[key]; }
}

const CHART_DEFAULTS = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: {
    x: { ticks: { color: '#888', font: { size: 11 } }, grid: { color: '#1e1e1e' } },
    y: { ticks: { color: '#888', font: { size: 11 } }, grid: { color: '#1e1e1e' } },
  }
};

// --- Faturamento por dia/semana/mês ---
function getFatData(mode) {
  if (mode === 'dia') {
    const labels = Array.from({ length: 12 }, (_, i) => `${String(i * 2).padStart(2, '0')}h`);
    const data   = Array.from({ length: 12 }, (_, i) =>
      history.filter(e => e.saida && e.saida.getHours() === i * 2)
             .reduce((s, e) => s + e.valor, 0)
    );
    return { labels, data };
  }
  if (mode === 'semana') {
    const days  = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const data  = days.map((_, i) =>
      history.filter(e => e.saida && e.saida.getDay() === i)
             .reduce((s, e) => s + e.valor, 0)
    );
    return { labels: days, data };
  }
  const months = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const data   = months.map((_, i) =>
    history.filter(e => e.saida && e.saida.getMonth() === i)
           .reduce((s, e) => s + e.valor, 0)
  );
  return { labels: months, data };
}

function buildFatChart() {
  const el = document.getElementById('fatChart');
  if (!el) return;
  const { labels, data } = getFatData(currentChartMode);
  destroyChart('fat');
  charts.fat = new Chart(el, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'R$ Faturamento',
        data,
        backgroundColor: '#8b2fc944',
        borderColor:     '#8b2fc9',
        borderWidth: 1.5,
        borderRadius: 4,
        hoverBackgroundColor: '#00c96e44',
        hoverBorderColor:     '#00c96e',
      }]
    },
    options: {
      ...CHART_DEFAULTS,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: c => 'R$' + c.parsed.y } }
      },
      scales: {
        x: { ticks: { color: '#888', font: { size: 11 } }, grid: { color: '#1e1e1e' } },
        y: {
          ticks: { color: '#888', font: { size: 11 }, callback: v => 'R$' + v },
          grid:  { color: '#1e1e1e' }
        }
      }
    }
  });
}

function switchChart(mode) {
  currentChartMode = mode;
  document.querySelectorAll('.ct').forEach(el => {
    el.classList.toggle('active', el.dataset.mode === mode);
  });
  buildFatChart();
}

// --- Faturamento mensal (linha) ---
function buildRelChart() {
  const el = document.getElementById('relChart');
  if (!el) return;
  const months = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const data   = months.map((_, i) =>
    history.filter(e => e.saida && e.saida.getMonth() === i)
           .reduce((s, e) => s + e.valor, 0)
  );
  destroyChart('rel');
  charts.rel = new Chart(el, {
    type: 'line',
    data: {
      labels: months,
      datasets: [{
        label: 'Faturamento',
        data,
        borderColor:     '#00c96e',
        backgroundColor: '#00c96e22',
        tension: 0.4,
        fill: true,
        pointBackgroundColor: '#00c96e',
        pointRadius: 4,
      }]
    },
    options: {
      ...CHART_DEFAULTS,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: c => 'R$' + c.parsed.y } }
      },
      scales: {
        x: { ticks: { color: '#888', font: { size: 11 } }, grid: { color: '#1e1e1e' } },
        y: {
          ticks: { color: '#888', font: { size: 11 }, callback: v => 'R$' + v },
          grid:  { color: '#1e1e1e' }
        }
      }
    }
  });
}

// --- Horários de pico ---
function buildPicoChart() {
  const el = document.getElementById('picoChart');
  if (!el) return;
  const labels = ['6h','8h','10h','12h','14h','16h','18h','20h','22h','0h','2h','4h'];
  const data   = [5, 8, 22, 30, 18, 12, 25, 40, 35, 28, 20, 15];
  destroyChart('pico');
  charts.pico = new Chart(el, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Movimentos',
        data,
        backgroundColor: '#6a1fa066',
        borderColor:     '#8b2fc9',
        borderWidth: 1,
        borderRadius: 3,
        hoverBackgroundColor: '#00c96e44',
      }]
    },
    options: { ...CHART_DEFAULTS }
  });
}

// --- Faturamento por tipo de cliente ---
function buildTipoChart() {
  const el = document.getElementById('tipoChart');
  if (!el) return;
  const tipos  = ['comum', 'vip', 'mensalista'];
  const labels = ['Comum', 'VIP', 'Mensalista'];
  const data   = tipos.map(t =>
    history.filter(h => h.tipo === t).reduce((s, h) => s + h.valor, 0)
  );
  destroyChart('tipo');
  charts.tipo = new Chart(el, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: ['#6a1fa0', '#00c96e', '#00e5ff'],
        borderColor:     ['#8b2fc9', '#00a857', '#00b5cc'],
        borderWidth: 1.5,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: 'right',
          labels: { color: '#aaa', font: { size: 12 }, boxWidth: 12 }
        },
        tooltip: { callbacks: { label: c => c.label + ': R$' + c.parsed } }
      }
    }
  });
}

function buildCharts() {
  buildFatChart();
}

// ─── ARRANQUE ────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);