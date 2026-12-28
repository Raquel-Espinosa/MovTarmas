/**
 * ============================================================================
 * CONTROL Y TRAZABILIDAD DE TARIMAS - CEDIS PETCO
 * Lógica Principal del Frontend (SPA Responsiva para GitHub Pages)
 * ============================================================================
 */

(function () {
  'use strict';

  const STORAGE_KEYS = {
    TOKEN: 'petco_tarimas_token',
    API_URL: 'petco_tarimas_api_url_override',
    SOUND: 'petco_tarimas_sound'
  };

  const SECTION_META = {
    home: { title: 'Menú Principal', subtitle: 'Accesos rápidos de piso CEDIS Petco' },
    move: { title: 'Mover Tarima', subtitle: 'Captura rápida de traslado entre zonas' },
    create: { title: 'Crear Tarima', subtitle: 'Alta con folio único y etiqueta QR' },
    search: { title: 'Buscar Tarima', subtitle: 'Ubicación actual, trazabilidad y tiempos por zona' },
    history: { title: 'Historial de Movimientos', subtitle: 'Registro inalterable de operaciones' },
    dashboard: { title: 'Dashboard de Productividad', subtitle: 'Indicadores ejecutivos y exportación' },
    users: { title: 'Administración de Usuarios', subtitle: 'Gestión de operadores y administradores' },
    zones: { title: 'Catálogo de Zonas', subtitle: 'Configuración de ubicaciones del CEDIS' }
  };

  const CHART_COLORS = [
    '#0057B8', '#00205B', '#E31837', '#059669', '#D97706',
    '#7C3AED', '#0284C7', '#DB2777', '#0D9488', '#4F46E5'
  ];

  // Estado global de la aplicación
  const state = {
    token: null,
    user: null,
    zones: [],
    locations: [],
    publicConfig: { tiposTarima: ['ESTANDAR', 'CHEP', 'PLASTICO'] },
    currentShift: '---',
    currentSection: 'home',
    soundEnabled: true,

    // Estado de pantallas activas
    createdPallet: null,
    movePallet: null,
    moveSelectedZone: '',
    moveInFlight: false,
    createInFlight: false,
    detailPallet: null,

    // Datos administrativos cacheados
    allUsers: [],
    allZones: [],
    historyMovements: [],
    dashboardData: null,
    dashTimeMode: 'hour',
    charts: {},

    // Escáner de cámara
    html5QrScanner: null,
    scannerCallback: null
  };

  /* ==========================================================================
     UTILIDADES BASE, API Y AUDIO
     ========================================================================== */

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getApiUrl() {
    const override = localStorage.getItem(STORAGE_KEYS.API_URL);
    if (override && override.trim().startsWith('http')) {
      return override.trim();
    }
    const cfgUrl = (window.APP_CONFIG && window.APP_CONFIG.API_URL) ? window.APP_CONFIG.API_URL.trim() : '';
    return cfgUrl;
  }

  function isApiConfigured() {
    const url = getApiUrl();
    return Boolean(url && url.startsWith('https://') && !url.includes('PEGAR_AQUI'));
  }

  function generateRequestId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'REQ-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function formatDuration(minutes) {
    const mins = Number(minutes) || 0;
    if (mins < 1) return '< 1 min';
    if (mins < 60) return Math.round(mins) + ' min';
    const hrs = Math.floor(mins / 60);
    const rem = Math.round(mins % 60);
    if (hrs < 24) {
      return rem > 0 ? hrs + 'h ' + rem + 'm' : hrs + 'h';
    }
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    return days + 'd ' + remHrs + 'h';
  }

  function formatDateYMD(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function playBeep(type) {
    if (!state.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const beep = (freq, start, duration, gainVal) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type === 'error' ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(gainVal, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration);
      };

      if (type === 'success') {
        beep(880, now, 0.1, 0.14);
        beep(1174, now + 0.11, 0.14, 0.14);
      } else if (type === 'scan') {
        beep(1046, now, 0.08, 0.12);
      } else if (type === 'error') {
        beep(240, now, 0.22, 0.16);
      }
    } catch (_) {
      // Ignora si el navegador bloquea Web Audio antes de interacción
    }
  }

  function showLoading(message) {
    $('loading-text').textContent = message || 'Procesando en servidor...';
    $('loading-overlay').classList.remove('hidden');
  }

  function hideLoading() {
    $('loading-overlay').classList.add('hidden');
  }

  function showToast(message, type) {
    const container = $('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast' + (type ? ' toast-' + type : '');
    const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : type === 'warning' ? '⚠️' : 'ℹ️';
    toast.innerHTML = `<span>${icon}</span><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 4200);
  }

  /**
   * Cliente HTTP para Google Apps Script Web App.
   * Envía Content-Type: text/plain;charset=utf-8 para evitar preflight CORS en GitHub Pages.
   */
  async function apiCall(action, payload, options) {
    const opts = options || {};
    if (!isApiConfigured()) {
      throw new Error('La URL del servidor Apps Script aún no está configurada en frontend/config.js.');
    }

    const url = getApiUrl();
    const timeoutMs = (window.APP_CONFIG && window.APP_CONFIG.REQUEST_TIMEOUT_MS) || 25000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    if (!opts.silent) {
      showLoading(opts.loadingText || 'Sincronizando con Google Sheets...');
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: action,
          payload: payload || {},
          token: state.token || ''
        }),
        redirect: 'follow',
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`Error de comunicación con el servidor (HTTP ${response.status}).`);
      }

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        throw new Error('Respuesta inesperada del servidor. Verifica que la Web App de Apps Script tenga acceso para "Cualquier usuario".');
      }

      if (!data.ok) {
        if (['UNAUTHORIZED', 'SESSION_EXPIRED', 'USER_INACTIVE'].includes(data.code) && action !== 'login') {
          forceLogout(data.message || 'Tu sesión expiró. Inicia sesión nuevamente.');
        }
        const err = new Error(data.message || 'Error al procesar la solicitud.');
        err.code = data.code;
        throw err;
      }

      return data;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Tiempo de espera agotado al conectar con Google Sheets. Verifica tu red e intenta nuevamente.');
      }
      if (err instanceof TypeError && /fetch|network/i.test(err.message)) {
        throw new Error('No se pudo conectar con el servidor. Revisa tu conexión a internet o la URL de Apps Script.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (!opts.silent) {
        hideLoading();
      }
    }
  }

  /* ==========================================================================
     INICIALIZACIÓN Y AUTENTICACIÓN
     ========================================================================== */

  async function initApp() {
    const savedSound = localStorage.getItem(STORAGE_KEYS.SOUND);
    if (savedSound !== null) {
      state.soundEnabled = savedSound === '1';
    } else if (window.APP_CONFIG && window.APP_CONFIG.ENABLE_AUDIO_FEEDBACK !== undefined) {
      state.soundEnabled = Boolean(window.APP_CONFIG.ENABLE_AUDIO_FEEDBACK);
    }
    updateSoundIcon();

    bindGlobalEvents();
    checkApiHealthBanner();

    const savedToken = localStorage.getItem(STORAGE_KEYS.TOKEN);
    if (savedToken && isApiConfigured()) {
      state.token = savedToken;
      try {
        const res = await apiCall('validateSession', {}, { loadingText: 'Validando sesión activa...' });
        applySessionData(res, savedToken);
        enterAppShell();
        return;
      } catch (_) {
        localStorage.removeItem(STORAGE_KEYS.TOKEN);
        state.token = null;
      }
    }

    showLoginView();
  }

  async function checkApiHealthBanner() {
    const warning = $('api-warning-banner');
    const statusPill = $('login-connection-status');

    if (!isApiConfigured()) {
      warning.classList.remove('hidden');
      statusPill.innerHTML = '<span class="status-dot dot-err"></span><span>Servidor sin configurar</span>';
      return;
    }

    warning.classList.add('hidden');
    statusPill.innerHTML = '<span class="status-dot dot-pending"></span><span>Conectando con CEDIS...</span>';

    try {
      const res = await apiCall('ping', {}, { silent: true });
      statusPill.innerHTML = `<span class="status-dot dot-ok"></span><span>Servidor en línea (${escapeHtml(res.turnoActual || 'OK')})</span>`;
    } catch (err) {
      statusPill.innerHTML = '<span class="status-dot dot-err"></span><span>Sin conexión al servidor</span>';
    }
  }

  function showLoginView() {
    $('app-shell').classList.add('hidden');
    $('view-login').classList.remove('hidden');
    $('login-error').classList.add('hidden');
    $('login-employee-number').value = '';
    setTimeout(() => $('login-employee-number').focus(), 80);
  }

  function applySessionData(res, token) {
    state.token = token;
    state.user = res.user;
    state.zones = res.zones || [];

    if (Array.isArray(res.locations) && res.locations.length) {
      state.locations = res.locations;
    } else {
      // Respaldo si el backend devuelve ubicaciones anidadas dentro de zones
      const derived = [];
      (state.zones || []).forEach(z => {
        const zName = z.idZona || z.nombreZona;
        if (Array.isArray(z.ubicaciones) && z.ubicaciones.length) {
          z.ubicaciones.forEach(u => derived.push({ ubicacion: u, zona: zName, descripcion: '' }));
        } else if (z.nombreZona) {
          derived.push({ ubicacion: z.nombreZona, zona: zName, descripcion: z.descripcion || '' });
        }
      });
      state.locations = derived;
    }

    state.publicConfig = res.publicConfig || state.publicConfig;
    state.currentShift = res.turnoActual || '---';
    localStorage.setItem(STORAGE_KEYS.TOKEN, token);
  }

  const EXTRA_VALID_STORES = ['7608', '7609', '8501', '8601'];

  function isValidStoreNumber(val) {
    const s = String(val || '').trim();
    if (!/^\d{4}$/.test(s)) return false;
    if (EXTRA_VALID_STORES.includes(s)) return true;
    const n = Number(s);
    return n >= 7101 && n <= 7501;
  }

  function extractPalletId8(rawCode) {
    const clean = String(rawCode || '').trim().toUpperCase().replace(/\s+/g, '');
    if (/^\d{14}$/.test(clean)) {
      return clean.substring(2, 10);
    }
    return clean;
  }

  function isAdmin() {
    return Boolean(state.user && state.user.rol === 'ADMINISTRADOR');
  }

  function enterAppShell() {
    $('view-login').classList.add('hidden');
    const shell = $('app-shell');
    shell.classList.remove('hidden');
    shell.classList.toggle('mode-operator', !isAdmin());

    // Pintar datos del usuario
    const u = state.user;
    $('sidebar-user-name').textContent = u.nombre;
    $('sidebar-user-emp').textContent = '#' + u.numeroEmpleado;
    $('sidebar-user-dept').textContent = u.departamento ? 'Depto: ' + u.departamento : '';
    const roleEl = $('sidebar-user-role');
    roleEl.textContent = u.rol;
    roleEl.classList.toggle('role-admin', isAdmin());

    const initials = u.nombre
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(p => p[0])
      .join('')
      .toUpperCase() || 'US';
    $('sidebar-user-initials').textContent = initials;

    $('sidebar-shift').textContent = state.currentShift;
    $('topbar-shift').textContent = 'Turno: ' + state.currentShift;
    $('home-greeting').textContent = 'Hola, ' + u.nombre;
    $('home-user-subtitle').textContent = isAdmin()
      ? 'Selecciona una operación rápida para administrar el control de tarimas.'
      : `#${u.numeroEmpleado}${u.departamento ? ' · ' + u.departamento : ''} · Turno ${state.currentShift}`;
    $('home-active-zones').textContent = String(state.zones.length);

    // Mostrar/ocultar controles por perfil en UI (el backend valida todo independientemente)
    document.querySelectorAll('.admin-only').forEach(el => {
      el.classList.toggle('hidden', !isAdmin());
    });
    document.querySelectorAll('.operator-only').forEach(el => {
      el.classList.toggle('hidden', isAdmin());
    });

    if (isAdmin()) {
      $('nav-history-label').textContent = 'Historial Global';
      $('home-card-history-title').textContent = 'Historial Global de Tarimas';
      $('home-card-history-desc').textContent = 'Consulta y exporta todos los movimientos de tarimas registrados en el CEDIS.';
      $('history-view-title').textContent = 'Historial Global de Movimientos';
      $('history-view-subtitle').textContent = 'Registro inalterable de todos los traslados del centro de distribución';
    } else {
      $('nav-history-label').textContent = 'Mi Actividad';
      $('home-card-history-title').textContent = 'Mi Actividad';
      $('home-card-history-desc').textContent = 'Consulta tus movimientos registrados y tarimas creadas en el turno.';
      $('history-view-title').textContent = 'Mi Actividad';
      $('history-view-subtitle').textContent = 'Movimientos registrados con tu número de empleado #' + u.numeroEmpleado;
    }

    populateZoneSelects();
    populatePalletTypes();
    navigateTo('home');
    loadHomeSummary();
  }

  function forceLogout(message) {
    stopCameraScanner();
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    state.token = null;
    state.user = null;
    state.movePallet = null;
    state.detailPallet = null;
    state.dashboardData = null;
    showLoginView();
    if (message) {
      showToast(message, 'warning');
    }
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    const empNum = $('login-employee-number').value.trim();
    const errBox = $('login-error');
    errBox.classList.add('hidden');

    if (!empNum) {
      errBox.textContent = 'Ingresa tu número de empleado.';
      errBox.classList.remove('hidden');
      return;
    }

    try {
      const res = await apiCall('login', { numeroEmpleado: empNum }, { loadingText: 'Verificando credenciales...' });
      applySessionData(res, res.token);
      playBeep('success');
      showToast('Bienvenido, ' + res.user.nombre, 'success');
      enterAppShell();
    } catch (err) {
      playBeep('error');
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  }

  async function handleLogoutClick() {
    try {
      await apiCall('logout', {}, { silent: true });
    } catch (_) {
      // Cierra sesión localmente aunque no haya red
    }
    forceLogout('Sesión cerrada correctamente.');
  }

  /* ==========================================================================
     NAVEGACIÓN Y SINCRONIZACIÓN DE CONTEXTO
     ========================================================================== */

  function navigateTo(sectionName) {
    if (['dashboard', 'users', 'zones'].includes(sectionName) && !isAdmin()) {
      showToast('Acceso restringido exclusivamente para administradores.', 'error');
      return;
    }

    state.currentSection = sectionName;
    closeMobileSidebar();

    document.querySelectorAll('.view-section').forEach(sec => {
      sec.classList.toggle('active', sec.id === 'section-' + sectionName);
    });

    document.querySelectorAll('.nav-item, .bottom-nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.section === sectionName);
    });

    const meta = SECTION_META[sectionName] || { title: 'Control de Tarimas', subtitle: '' };
    $('topbar-title').textContent = meta.title;
    $('topbar-subtitle').textContent = meta.subtitle;

    // Acciones al entrar a cada sección
    if (sectionName === 'home') {
      loadHomeSummary();
    } else if (sectionName === 'create') {
      syncActiveZonesSilent();
      setTimeout(() => $('create-pallet-code').focus(), 80);
    } else if (sectionName === 'move') {
      syncActiveZonesSilent();
      setTimeout(() => $('move-scan-input').focus(), 80);
    } else if (sectionName === 'search') {
      loadRecentPallets();
      setTimeout(() => $('search-pallet-input').focus(), 80);
    } else if (sectionName === 'history') {
      loadHistorySection();
    } else if (sectionName === 'users') {
      loadUsersSection();
    } else if (sectionName === 'zones') {
      loadZonesSection();
    } else if (sectionName === 'dashboard') {
      loadDashboardSection();
    }
  }

  async function loadHomeSummary() {
    try {
      const res = await apiCall('getMyActivity', { limit: 20 }, { silent: true });
      $('home-my-moves-today').textContent = String(res.summary.movimientosHoy || 0);
      $('home-my-pallets-today').textContent = String(res.summary.tarimasCreadasHoy || 0);
      if (res.summary.turnoActual) {
        state.currentShift = res.summary.turnoActual;
        $('sidebar-shift').textContent = state.currentShift;
        $('topbar-shift').textContent = 'Turno: ' + state.currentShift;
      }
    } catch (_) {
      // Silencioso en resumen inicial
    }
  }

  async function syncActiveZonesSilent() {
    try {
      const res = await apiCall('getActiveZones', {}, { silent: true });
      if (Array.isArray(res.zones)) state.zones = res.zones;
      if (Array.isArray(res.locations)) state.locations = res.locations;
      populateZoneSelects();
      $('home-active-zones').textContent = String(state.zones.length);
      updateDetectedZoneFromLocation($('create-pallet-location').value);
    } catch (_) {
      // Silencioso en actualización de fondo
    }
  }

  async function refreshSessionContext() {
    try {
      const res = await apiCall('validateSession', {}, { loadingText: 'Actualizando catálogos...' });
      applySessionData(res, state.token);
      $('sidebar-shift').textContent = state.currentShift;
      $('topbar-shift').textContent = 'Turno: ' + state.currentShift;
      $('home-active-zones').textContent = String(state.zones.length);
      populateZoneSelects();
      populatePalletTypes();
      showToast('Catálogos y sesión sincronizados.', 'success');
      if (state.currentSection === 'dashboard') loadDashboardSection();
      if (state.currentSection === 'users') loadUsersSection();
      if (state.currentSection === 'zones') loadZonesSection();
      if (state.currentSection === 'search') loadRecentPallets();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function populateZoneSelects() {
    const activeZones = state.zones || [];

    populateCreateLocationOptions();

    // Datalist de zonas existentes para modal de administración
    const zonesDatalist = $('existing-zones-datalist');
    if (zonesDatalist) {
      zonesDatalist.innerHTML = activeZones.map(z => {
        const zn = z.idZona || z.nombreZona;
        return `<option value="${escapeHtml(zn)}"></option>`;
      }).join('');
    }

    // Filtro de zona en Tarimas Recientes
    const recentSel = $('recent-pallets-zone-filter');
    const prevRecent = recentSel.value;
    recentSel.innerHTML = '<option value="">Todas las zonas</option>' +
      activeZones.map(z => {
        const zn = z.idZona || z.nombreZona;
        return `<option value="${escapeHtml(zn)}">${escapeHtml(zn)}</option>`;
      }).join('');
    if (prevRecent) recentSel.value = prevRecent;

    // Filtros Dashboard
    const originSel = $('dash-zone-origin');
    const destSel = $('dash-zone-dest');
    const optsHtml = '<option value="">Todas</option>' +
      activeZones.map(z => {
        const zn = z.idZona || z.nombreZona;
        return `<option value="${escapeHtml(zn)}">${escapeHtml(zn)}</option>`;
      }).join('');
    const prevO = originSel.value;
    const prevD = destSel.value;
    originSel.innerHTML = optsHtml;
    destSel.innerHTML = optsHtml;
    if (prevO) originSel.value = prevO;
    if (prevD) destSel.value = prevD;
  }

  function populateCreateLocationOptions() {
    const allLocs = state.locations || [];
    const dl = $('create-locations-datalist');
    dl.innerHTML = allLocs.map(l =>
      `<option value="${escapeHtml(l.ubicacion)}">${escapeHtml(l.zona)}</option>`
    ).join('');
  }

  function updateDetectedZoneFromLocation(ubicacionVal) {
    const clean = String(ubicacionVal || '').trim().toUpperCase().replace(/\s+/g, '');
    const box = $('create-detected-zone-box');
    const label = $('create-detected-zone');
    if (!clean) {
      box.classList.add('hidden');
      return null;
    }
    const found = (state.locations || []).find(l => String(l.ubicacion || '').replace(/\s+/g, '') === clean);
    if (found) {
      label.textContent = found.zona;
      box.classList.remove('hidden');
      return found;
    }
    box.classList.add('hidden');
    return null;
  }

  function updateExtractedIdPreview() {
    const raw = $('create-pallet-code').value.trim().replace(/\s+/g, '');
    const previewBox = $('create-extracted-preview');
    const idLabel = $('create-extracted-id');
    if (/^\d{14}$/.test(raw)) {
      idLabel.textContent = raw.substring(2, 10);
      previewBox.classList.remove('hidden');
      return raw.substring(2, 10);
    }
    previewBox.classList.add('hidden');
    return null;
  }

  function populatePalletTypes() {
    const types = (state.publicConfig && state.publicConfig.tiposTarima && state.publicConfig.tiposTarima.length)
      ? state.publicConfig.tiposTarima
      : ['ESTANDAR', 'CHEP', 'PLASTICO', 'MEDIA TARIMA', 'EXPORTACION'];

    const sel = $('create-pallet-type');
    sel.innerHTML = types.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
  }

  /* ==========================================================================
     C. CREAR TARIMA Y GENERACIÓN DE QR / CÓDIGO DE BARRAS
     ========================================================================== */

  async function handleCreatePalletSubmit(e) {
    e.preventDefault();
    if (state.createInFlight) return;

    const codigoTarima = $('create-pallet-code').value.trim().replace(/\s+/g, '');
    const numeroTienda = $('create-pallet-store').value.trim().replace(/\s+/g, '');
    const ubicacion = $('create-pallet-location').value.trim().toUpperCase();
    const tipoTarima = $('create-pallet-type').value;
    const observaciones = $('create-pallet-obs').value.trim();

    if (!/^\d{14}$/.test(codigoTarima)) {
      playBeep('error');
      showToast('Escanea un código de tarima válido de 14 dígitos (ej. 00118452670001).', 'warning');
      $('create-pallet-code').focus();
      return;
    }

    if (!isValidStoreNumber(numeroTienda)) {
      playBeep('error');
      showToast('Tienda inválida. Usa 4 dígitos entre 7101-7501 o las tiendas 7608, 7609, 8501, 8601.', 'warning');
      $('create-pallet-store').focus();
      return;
    }

    if (!ubicacion) {
      playBeep('error');
      showToast('Captura o selecciona la ubicación donde se deja la tarima (ej. A1-01).', 'warning');
      $('create-pallet-location').focus();
      return;
    }

    // Dejar que el servidor valide en vivo contra la hoja ZONAS (evita bloqueos por caché local desactualizado)
    state.createInFlight = true;
    const btn = $('btn-save-pallet');
    btn.disabled = true;

    try {
      const res = await apiCall('createPallet', {
        codigoTarima: codigoTarima,
        numeroTienda: numeroTienda,
        ubicacion: ubicacion,
        tipoTarima: tipoTarima,
        observaciones: observaciones,
        requestId: generateRequestId()
      }, { loadingText: 'Registrando tarima en Google Sheets...' });

      state.createdPallet = res.pallet;
      renderCreatedQrLabel(res.pallet);

      // Limpiar formulario para siguiente escaneo rápido
      $('create-pallet-code').value = '';
      $('create-pallet-store').value = '';
      $('create-pallet-location').value = '';
      $('create-pallet-obs').value = '';
      $('create-extracted-preview').classList.add('hidden');
      $('create-detected-zone-box').classList.add('hidden');

      playBeep('success');
      showToast(res.message, 'success');
      loadHomeSummary();
      $('create-pallet-code').focus();
    } catch (err) {
      playBeep('error');
      showToast(err.message, 'error');
    } finally {
      state.createInFlight = false;
      btn.disabled = false;
    }
  }

  function renderQrAndBarcode(qrContainerId, barcodeSvgId, palletId) {
    const qrBox = $(qrContainerId);
    qrBox.innerHTML = '';

    if (typeof window.QRCode === 'function') {
      new window.QRCode(qrBox, {
        text: palletId,
        width: 176,
        height: 176,
        colorDark: '#00205B',
        colorLight: '#FFFFFF',
        correctLevel: window.QRCode.CorrectLevel.H
      });
    } else {
      qrBox.innerHTML = `<div class="mono" style="padding:1rem;border:1px solid #ccc;">${escapeHtml(palletId)}</div>`;
    }

    if (typeof window.JsBarcode === 'function') {
      try {
        window.JsBarcode('#' + barcodeSvgId, palletId, {
          format: 'CODE128',
          width: 1.6,
          height: 44,
          displayValue: false,
          margin: 4
        });
      } catch (_) {
        // Ignora si el ID no soporta código de barras
      }
    }
  }

  function renderCreatedQrLabel(pallet) {
    $('create-qr-panel').classList.remove('hidden');

    $('qr-label-type').textContent = pallet.tipoTarima || 'ESTANDAR';
    $('qr-label-id').textContent = pallet.idTarima;
    $('qr-label-store').textContent = pallet.numeroTienda || '—';
    $('qr-label-zone').textContent = pallet.zonaActual;
    $('qr-label-date').textContent = pallet.fechaCreacion;

    renderQrAndBarcode('create-qrcode-canvas', 'create-barcode-svg', pallet.idTarima);
  }

  function printLabelFromElement(sourceBoxId) {
    const source = $(sourceBoxId);
    const printArea = $('print-area');
    printArea.innerHTML = '';
    const clone = source.cloneNode(true);

    // Convertir canvas QR a imagen PNG para garantizar impresión nítida en todos los navegadores
    const origCanvas = source.querySelector('canvas');
    const cloneQrBox = clone.querySelector('.qr-canvas-box');
    if (origCanvas && cloneQrBox) {
      const img = document.createElement('img');
      img.src = origCanvas.toDataURL('image/png');
      img.width = 176;
      img.height = 176;
      cloneQrBox.innerHTML = '';
      cloneQrBox.appendChild(img);
    }

    printArea.appendChild(clone);
    window.print();
  }

  function downloadQrPng(containerId, palletId) {
    const box = $(containerId);
    const canvas = box.querySelector('canvas');
    const img = box.querySelector('img');
    const dataUrl = canvas ? canvas.toDataURL('image/png') : (img ? img.src : null);

    if (!dataUrl) {
      showToast('No hay código QR generado para descargar.', 'warning');
      return;
    }

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `QR_${palletId}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ==========================================================================
     D. MOVER TARIMA (FLUJO RÁPIDO PARA OPERADORES EN PISO)
     ========================================================================== */

  async function lookupPalletForMove(codeOverride) {
    const input = $('move-scan-input');
    const rawCode = (codeOverride !== undefined ? codeOverride : input.value).trim().toUpperCase();
    const idTarima = extractPalletId8(rawCode);
    if (!idTarima) {
      showToast('Escanea o ingresa el código de la tarima.', 'warning');
      input.focus();
      return;
    }

    input.value = idTarima;
    $('move-success-banner').classList.add('hidden');

    try {
      const res = await apiCall('getPallet', { idTarima: idTarima }, { loadingText: 'Consultando ubicación actual...' });
      state.movePallet = res.pallet;
      state.moveSelectedZone = '';
      playBeep('scan');
      renderMoveWorkspace(res.pallet);
    } catch (err) {
      playBeep('error');
      state.movePallet = null;
      $('move-pallet-workspace').classList.add('hidden');
      showToast(err.message, 'error');
      input.select();
    }
  }

  function renderMoveWorkspace(pallet) {
    $('move-pallet-workspace').classList.remove('hidden');
    $('move-pallet-id').textContent = pallet.idTarima;
    $('move-pallet-store').textContent = 'Tienda: ' + (pallet.numeroTienda || '—');
    $('move-pallet-location').textContent = 'Ubic: ' + (pallet.ubicacionActual || '—');
    $('move-pallet-type').textContent = pallet.tipoTarima || 'ESTANDAR';
    $('move-pallet-dwell').textContent = 'Permanencia: ' + formatDuration(pallet.tiempoEnZonaActualMin);
    $('move-current-zone').textContent = pallet.zonaActual;
    $('move-current-idzona').textContent = 'ID_ZONA: ' + (pallet.idZonaActual || '—');
    $('move-last-date').textContent = 'Último mov: ' + (pallet.ultimoMovimiento || pallet.fechaCreacion);
    $('move-dest-location').value = '';
    $('move-detected-zone-box').classList.add('hidden');
    $('move-observations').value = '';

    // Renderizar botones táctiles de zonas destino mostrando NOMBRE_ZONA y su ID_ZONA
    const grid = $('move-zone-buttons');
    grid.innerHTML = '';

    state.zones.forEach(z => {
      const zonaName = z.nombreZona || z.idZona;
      const idCode = z.codigoIdZona && z.codigoIdZona !== zonaName ? z.codigoIdZona : '';
      const isCurrent = zonaName === pallet.zonaActual;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'zone-btn';
      btn.dataset.zone = zonaName;
      btn.disabled = isCurrent;
      const subText = isCurrent
        ? 'Zona actual'
        : (idCode ? `ID: ${idCode}` : 'Tocar destino');
      btn.innerHTML = `<span>${escapeHtml(zonaName)}</span><small>${escapeHtml(subText)}</small>`;
      if (!isCurrent) {
        btn.addEventListener('click', () => selectMoveDestination(zonaName, true));
      }
      grid.appendChild(btn);
    });

    $('btn-confirm-movement').disabled = true;
    setTimeout(() => $('move-dest-location').focus(), 80);
  }

  function updateMoveDetectedLocation(rawVal) {
    const clean = String(rawVal || '').trim().toUpperCase().replace(/\s+/g, '');
    const box = $('move-detected-zone-box');
    const label = $('move-detected-zone');

    if (!clean) {
      box.classList.add('hidden');
      if (!state.moveSelectedZone) {
        $('btn-confirm-movement').disabled = true;
      }
      return null;
    }

    const found = (state.locations || []).find(l => String(l.ubicacion || '').replace(/\s+/g, '') === clean);
    if (found) {
      label.textContent = found.zona;
      box.classList.remove('hidden');
      state.moveSelectedZone = found.zona;
      document.querySelectorAll('#move-zone-buttons .zone-btn').forEach(b => {
        b.classList.toggle('selected', b.dataset.zone === found.zona);
      });
    } else {
      box.classList.add('hidden');
      state.moveSelectedZone = '';
      document.querySelectorAll('#move-zone-buttons .zone-btn').forEach(b => b.classList.remove('selected'));
    }

    // Permitir confirmar para que el servidor valide en vivo contra ZONAS
    $('btn-confirm-movement').disabled = !state.movePallet || !clean;
    return found;
  }

  function selectMoveDestination(zoneName, clearLocationInput) {
    state.moveSelectedZone = zoneName;
    if (clearLocationInput) {
      $('move-dest-location').value = '';
      $('move-detected-zone-box').classList.add('hidden');
    }
    document.querySelectorAll('#move-zone-buttons .zone-btn').forEach(b => {
      b.classList.toggle('selected', b.dataset.zone === zoneName);
    });
    $('btn-confirm-movement').disabled = (!zoneName && !$('move-dest-location').value.trim()) || !state.movePallet;
  }

  function resetMoveWorkspace() {
    state.movePallet = null;
    state.moveSelectedZone = '';
    $('move-pallet-workspace').classList.add('hidden');
    $('move-scan-input').value = '';
    $('move-dest-location').value = '';
    $('move-detected-zone-box').classList.add('hidden');
    $('move-observations').value = '';
    $('btn-confirm-movement').disabled = true;
    $('move-scan-input').focus();
  }

  async function confirmMovement() {
    if (state.moveInFlight || !state.movePallet) return;

    const ubicacionDestino = $('move-dest-location').value.trim().toUpperCase();
    const dest = state.moveSelectedZone;

    if (!ubicacionDestino && !dest) {
      showToast('Escanea la nueva ubicación (ej. A1-01) o toca una zona destino.', 'warning');
      return;
    }
    if (!ubicacionDestino && dest === state.movePallet.zonaActual) {
      showToast('La zona destino no puede ser igual a la zona actual.', 'error');
      return;
    }

    state.moveInFlight = true;
    const btn = $('btn-confirm-movement');
    btn.disabled = true;
    btn.textContent = 'REGISTRANDO...';

    try {
      const res = await apiCall('registerMovement', {
        idTarima: state.movePallet.idTarima,
        ubicacionDestino: ubicacionDestino,
        zonaDestino: dest,
        observaciones: $('move-observations').value.trim(),
        requestId: generateRequestId()
      }, { loadingText: 'Guardando movimiento en historial...' });

      const mov = res.movement;
      playBeep('success');

      $('move-success-title').textContent = `Movimiento confirmado: ${mov.idTarima}`;
      const destLabel = mov.ubicacionDestino && mov.ubicacionDestino !== mov.zonaDestino
        ? `${mov.zonaDestino} (${mov.ubicacionDestino})`
        : mov.zonaDestino;
      $('move-success-detail').textContent =
        `${mov.zonaOrigen} → ${destLabel} | Permanencia anterior: ${formatDuration(mov.tiempoEnZona)} | Hora servidor: ${mov.hora} (${mov.turno})`;
      $('move-success-banner').classList.remove('hidden');

      resetMoveWorkspace();
      loadHomeSummary();
    } catch (err) {
      playBeep('error');
      showToast(err.message, 'error');
      btn.disabled = false;
    } finally {
      state.moveInFlight = false;
      btn.textContent = 'CONFIRMAR MOVIMIENTO';
    }
  }

  /* ==========================================================================
     E. BUSCAR TARIMA E HISTORIAL CRONOLÓGICO
     ========================================================================== */

  async function searchPalletDetail(codeOverride) {
    const input = $('search-pallet-input');
    const rawCode = (codeOverride !== undefined ? codeOverride : input.value).trim().toUpperCase();
    const idTarima = extractPalletId8(rawCode);
    if (!idTarima) {
      showToast('Ingresa o escanea un identificador de tarima.', 'warning');
      return;
    }
    input.value = idTarima;

    try {
      const res = await apiCall('getPallet', { idTarima: idTarima }, { loadingText: 'Consultando trazabilidad de tarima...' });
      state.detailPallet = res.pallet;
      renderPalletDetail(res);
      playBeep('scan');
    } catch (err) {
      playBeep('error');
      $('search-detail-container').classList.add('hidden');
      showToast(err.message, 'error');
    }
  }

  function renderPalletDetail(res) {
    const p = res.pallet;
    $('search-detail-container').classList.remove('hidden');
    $('detail-pallet-id').textContent = p.idTarima;
    $('detail-current-zone').textContent = p.zonaActual;
    $('detail-id-zona').textContent = p.idZonaActual || '—';
    $('detail-location').textContent = p.ubicacionActual || '—';
    $('detail-store').textContent = p.numeroTienda || '—';
    $('detail-created-at').textContent = p.fechaCreacion;
    $('detail-creator').textContent = p.usuarioCreador;
    $('detail-last-move').textContent = p.ultimoMovimiento || p.fechaCreacion;
    $('detail-type-status').textContent = `${p.tipoTarima || 'ESTANDAR'} · ${p.estatus}`;
    $('detail-move-count').textContent = String(p.totalMovimientos || 0);

    // Tiempo acumulado por zona
    const zoneTimesEl = $('detail-zone-times');
    const times = res.tiempoPorZona || [];
    const maxMin = Math.max(1, ...times.map(t => Number(t.minutos) || 0));

    if (!times.length) {
      zoneTimesEl.innerHTML = '<p class="text-muted">Sin datos de permanencia registrados.</p>';
    } else {
      zoneTimesEl.innerHTML = times.map(t => {
        const pct = Math.max(6, Math.round(((Number(t.minutos) || 0) / maxMin) * 100));
        return `
          <div class="zone-time-item">
            <div class="zone-time-head">
              <span>${escapeHtml(t.zona)} ${t.esActual ? '<span class="badge badge-info">Actual</span>' : ''}</span>
              <span class="mono">${escapeHtml(formatDuration(t.minutos))}</span>
            </div>
            <div class="zone-time-bar-bg">
              <div class="zone-time-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    // Historial cronológico
    const timelineEl = $('detail-timeline');
    const history = res.history || [];
    let html = `
      <div class="timeline-item timeline-item-origin">
        <div class="timeline-time mono">${escapeHtml(p.fechaCreacion)}</div>
        <div class="timeline-route">ALTA DE TARIMA ${history.length ? 'en ' + escapeHtml(history[0].zonaOrigen) : 'en ' + escapeHtml(p.zonaActual)}</div>
        <div class="timeline-meta">Creada por: <strong>${escapeHtml(p.usuarioCreador)}</strong> · Tipo: ${escapeHtml(p.tipoTarima || 'ESTANDAR')}</div>
      </div>
    `;

    history.forEach(m => {
      html += `
        <div class="timeline-item">
          <div class="timeline-time mono">${escapeHtml(m.fechaHora)} · Turno ${escapeHtml(m.turno)}</div>
          <div class="timeline-route">${escapeHtml(m.zonaOrigen)} → ${escapeHtml(m.zonaDestino)}</div>
          <div class="timeline-meta">
            Por: <strong>${escapeHtml(m.nombreUsuario)}</strong> (#${escapeHtml(m.numeroEmpleado)})
            · Permanencia en origen: <strong>${escapeHtml(formatDuration(m.tiempoEnZona))}</strong>
            ${m.observaciones ? '<br>Obs: ' + escapeHtml(m.observaciones) : ''}
          </div>
        </div>
      `;
    });

    timelineEl.innerHTML = html;
  }

  async function loadRecentPallets() {
    const zona = $('recent-pallets-zone-filter').value;
    const tbody = $('recent-pallets-tbody');
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">Cargando tarimas...</td></tr>';

    try {
      const res = await apiCall('listRecentPallets', { zona: zona, limit: 60 }, { silent: true });
      const list = res.pallets || [];
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No hay tarimas registradas con este filtro.</td></tr>';
        return;
      }

      tbody.innerHTML = list.map(p => `
        <tr>
          <td class="mono"><strong>${escapeHtml(p.idTarima)}</strong></td>
          <td class="mono">${escapeHtml(p.numeroTienda || '—')}</td>
          <td class="mono"><strong>${escapeHtml(p.ubicacionActual || '—')}</strong></td>
          <td class="mono"><span class="badge badge-neutral">${escapeHtml(p.idZonaActual || '—')}</span></td>
          <td><span class="badge badge-info">${escapeHtml(p.zonaActual)}</span></td>
          <td class="mono">${escapeHtml(p.ultimoMovimiento || p.fechaCreacion)}</td>
          <td>${escapeHtml(formatDuration(p.tiempoEnZonaActualMin))}</td>
          <td>
            <div class="btn-group-wrap">
              <button type="button" class="btn btn-secondary btn-sm btn-inspect-pallet" data-id="${escapeHtml(p.idTarima)}">Detalle</button>
              <button type="button" class="btn btn-primary btn-sm btn-quick-move" data-id="${escapeHtml(p.idTarima)}">Mover</button>
            </div>
          </td>
        </tr>
      `).join('');
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function openQrModalForPallet(pallet) {
    if (!pallet) return;
    $('modal-qr-type').textContent = pallet.tipoTarima || 'ESTANDAR';
    $('modal-qr-id').textContent = pallet.idTarima;
    $('modal-qr-store').textContent = pallet.numeroTienda || '—';
    $('modal-qr-zone').textContent = pallet.zonaActual;
    $('modal-qr-date').textContent = pallet.fechaCreacion;
    renderQrAndBarcode('modal-qrcode-canvas', 'modal-barcode-svg', pallet.idTarima);
    openModal('modal-qr');
  }

  /* ==========================================================================
     HISTORIAL / MI ACTIVIDAD
     ========================================================================== */

  async function loadHistorySection() {
    const tbody = $('history-tbody');
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">Consultando movimientos...</td></tr>';

    const filters = {
      fechaInicio: $('hist-date-start').value,
      fechaFin: $('hist-date-end').value
    };

    try {
      let res;
      if (isAdmin()) {
        filters.idTarima = $('hist-pallet-id').value.trim();
        filters.numeroEmpleado = $('hist-emp').value.trim();
        filters.turno = $('hist-turno').value;
        filters.limit = 500;
        res = await apiCall('getAllMovements', filters, { loadingText: 'Cargando historial global...' });
      } else {
        filters.limit = 200;
        res = await apiCall('getMyActivity', filters, { loadingText: 'Cargando tu actividad...' });
      }

      const movs = res.movements || [];
      state.historyMovements = movs;

      if (!movs.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No se encontraron movimientos para los filtros seleccionados.</td></tr>';
        return;
      }

      tbody.innerHTML = movs.map(m => `
        <tr>
          <td class="mono">${escapeHtml(m.fechaHora)}</td>
          <td class="mono">
            <button type="button" class="btn-link btn-inspect-pallet" data-id="${escapeHtml(m.idTarima)}">${escapeHtml(m.idTarima)}</button>
          </td>
          <td>${escapeHtml(m.zonaOrigen)}</td>
          <td><span class="badge badge-info">${escapeHtml(m.zonaDestino)}</span></td>
          <td class="mono">${escapeHtml(formatDuration(m.tiempoEnZona))}</td>
          <td>${escapeHtml(m.nombreUsuario)} <small class="text-muted">(#${escapeHtml(m.numeroEmpleado)})</small></td>
          <td><span class="badge badge-neutral">${escapeHtml(m.turno)}</span></td>
          <td>${escapeHtml(m.observaciones || '—')}</td>
        </tr>
      `).join('');
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted">${escapeHtml(err.message)}</td></tr>`;
      showToast(err.message, 'error');
    }
  }

  /* ==========================================================================
     F. ADMINISTRACIÓN DE USUARIOS (EXCLUSIVO ADMINISTRADOR)
     ========================================================================== */

  async function loadUsersSection() {
    try {
      const res = await apiCall('listUsers', {}, { loadingText: 'Cargando catálogo de usuarios...' });
      state.allUsers = res.users || [];
      renderUsersTable();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderUsersTable() {
    const q = $('users-search').value.trim().toUpperCase();
    const dept = $('users-filter-dept').value;
    const role = $('users-filter-role').value;
    const status = $('users-filter-status').value;

    const filtered = state.allUsers.filter(u => {
      if (dept && u.departamento !== dept) return false;
      if (role && u.rol !== role) return false;
      if (status && u.estatus !== status) return false;
      if (q) {
        const hay = (u.numeroEmpleado + ' ' + u.nombre + ' ' + u.idUsuario + ' ' + (u.departamento || '')).toUpperCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const tbody = $('users-tbody');
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No se encontraron usuarios.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(u => {
      const isSelf = state.user && u.idUsuario === state.user.idUsuario;
      const nextStatus = u.estatus === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
      return `
        <tr>
          <td class="mono">${escapeHtml(u.idUsuario)}</td>
          <td class="mono"><strong>${escapeHtml(u.numeroEmpleado)}</strong></td>
          <td>${escapeHtml(u.nombre)} ${isSelf ? '<span class="badge badge-info">Tú</span>' : ''}</td>
          <td><span class="badge badge-info">${escapeHtml(u.departamento || '—')}</span></td>
          <td><span class="badge ${u.rol === 'ADMINISTRADOR' ? 'badge-danger' : 'badge-neutral'}">${escapeHtml(u.rol)}</span></td>
          <td><span class="badge ${u.estatus === 'ACTIVO' ? 'badge-success' : 'badge-warning'}">${escapeHtml(u.estatus)}</span></td>
          <td class="mono">${escapeHtml(u.fechaAlta)}</td>
          <td>
            <div class="btn-group-wrap">
              <button type="button" class="btn btn-secondary btn-sm btn-edit-user" data-id="${escapeHtml(u.idUsuario)}">Editar</button>
              ${isSelf ? '' : `
                <button type="button" class="btn ${u.estatus === 'ACTIVO' ? 'btn-danger' : 'btn-success'} btn-sm btn-toggle-user"
                  data-id="${escapeHtml(u.idUsuario)}" data-next="${nextStatus}">
                  ${u.estatus === 'ACTIVO' ? 'Desactivar' : 'Activar'}
                </button>
              `}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function openUserModal(userObj) {
    const isEdit = Boolean(userObj);
    $('modal-user-title').textContent = isEdit ? 'Editar Usuario' : 'Alta de Nuevo Usuario';
    $('user-modal-id').value = isEdit ? userObj.idUsuario : '';
    $('user-modal-emp').value = isEdit ? userObj.numeroEmpleado : '';
    $('user-modal-name').value = isEdit ? userObj.nombre : '';
    $('user-modal-dept').value = isEdit ? (userObj.departamento || '') : '';
    $('user-modal-role').value = isEdit ? userObj.rol : 'OPERADOR';
    $('user-modal-status').value = isEdit ? userObj.estatus : 'ACTIVO';
    openModal('modal-user');
    setTimeout(() => $('user-modal-emp').focus(), 60);
  }

  async function handleUserModalSubmit(e) {
    e.preventDefault();
    const idUsuario = $('user-modal-id').value;
    const departamento = $('user-modal-dept').value;
    if (!departamento) {
      showToast('Selecciona el departamento del colaborador.', 'warning');
      return;
    }

    const payload = {
      idUsuario: idUsuario,
      numeroEmpleado: $('user-modal-emp').value.trim(),
      nombre: $('user-modal-name').value.trim(),
      departamento: departamento,
      rol: $('user-modal-role').value,
      estatus: $('user-modal-status').value
    };

    try {
      const action = idUsuario ? 'updateUser' : 'createUser';
      const res = await apiCall(action, payload, { loadingText: 'Guardando usuario...' });
      closeModal('modal-user');
      showToast(res.message, 'success');
      await loadUsersSection();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function toggleUserStatus(idUsuario, nextStatus) {
    try {
      const res = await apiCall('toggleUserStatus', { idUsuario: idUsuario, estatus: nextStatus }, { loadingText: 'Actualizando estatus...' });
      showToast(res.message, 'success');
      await loadUsersSection();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  /* ==========================================================================
     CATÁLOGO DE ZONAS Y UBICACIONES (EXCLUSIVO ADMINISTRADOR)
     ========================================================================== */

  async function loadZonesSection() {
    try {
      const [allRes, activeRes] = await Promise.all([
        apiCall('listZones', {}, { loadingText: 'Cargando zonas y ubicaciones...' }),
        apiCall('getActiveZones', {}, { silent: true })
      ]);
      state.allZones = allRes.zones || [];
      state.zones = activeRes.zones || [];
      state.locations = activeRes.locations || [];
      populateZoneSelects();
      $('home-active-zones').textContent = String(state.zones.length);
      renderZonesTable();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderZonesTable() {
    const tbody = $('zones-tbody');
    if (!state.allZones.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No hay ubicaciones/zonas registradas.</td></tr>';
      return;
    }

    tbody.innerHTML = state.allZones.map(z => {
      const nextStatus = z.estatus === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
      return `
        <tr>
          <td><span class="badge badge-info">${escapeHtml(z.idZona)}</span></td>
          <td class="mono"><strong>${escapeHtml(z.nombreZona)}</strong></td>
          <td>${escapeHtml(z.descripcion || '—')}</td>
          <td><span class="badge ${z.estatus === 'ACTIVO' ? 'badge-success' : 'badge-warning'}">${escapeHtml(z.estatus)}</span></td>
          <td>
            <div class="btn-group-wrap">
              <button type="button" class="btn btn-secondary btn-sm btn-edit-zone" data-row="${z.rowIndex}">Editar</button>
              <button type="button" class="btn ${z.estatus === 'ACTIVO' ? 'btn-danger' : 'btn-success'} btn-sm btn-toggle-zone"
                data-row="${z.rowIndex}" data-next="${nextStatus}">
                ${z.estatus === 'ACTIVO' ? 'Desactivar' : 'Activar'}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function openZoneModal(zoneObj) {
    const isEdit = Boolean(zoneObj);
    $('modal-zone-title').textContent = isEdit ? 'Editar Ubicación / Zona' : 'Nueva Ubicación / Zona';
    $('zone-modal-rowindex').value = isEdit ? String(zoneObj.rowIndex || '') : '';
    $('zone-modal-idzona').value = isEdit ? zoneObj.idZona : '';
    $('zone-modal-name').value = isEdit ? zoneObj.nombreZona : '';
    $('zone-modal-desc').value = isEdit ? zoneObj.descripcion : '';
    $('zone-modal-status').value = isEdit ? zoneObj.estatus : 'ACTIVO';
    openModal('modal-zone');
    setTimeout(() => $('zone-modal-idzona').focus(), 60);
  }

  async function handleZoneModalSubmit(e) {
    e.preventDefault();
    const rowIndex = $('zone-modal-rowindex').value;
    const payload = {
      rowIndex: rowIndex ? Number(rowIndex) : null,
      idZona: $('zone-modal-idzona').value.trim(),
      nombreZona: $('zone-modal-name').value.trim(),
      descripcion: $('zone-modal-desc').value.trim(),
      estatus: $('zone-modal-status').value
    };

    try {
      const action = rowIndex ? 'updateZone' : 'createZone';
      const res = await apiCall(action, payload, { loadingText: 'Guardando ubicación...' });
      closeModal('modal-zone');
      showToast(res.message, 'success');
      await loadZonesSection();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function toggleZoneStatus(rowIndex, nextStatus) {
    try {
      const res = await apiCall('toggleZoneStatus', { rowIndex: Number(rowIndex), estatus: nextStatus }, { loadingText: 'Actualizando estatus...' });
      showToast(res.message, 'success');
      await loadZonesSection();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  /* ==========================================================================
     G. DASHBOARD DE PRODUCTIVIDAD Y EXPORTACIÓN EXCEL / CSV
     ========================================================================== */

  async function loadDashboardSection() {
    const filters = {
      fechaInicio: $('dash-date-start').value,
      fechaFin: $('dash-date-end').value,
      usuario: $('dash-user').value.trim(),
      numeroEmpleado: $('dash-emp').value.trim(),
      numeroTienda: $('dash-store').value.trim(),
      zonaOrigen: $('dash-zone-origin').value,
      zonaDestino: $('dash-zone-dest').value,
      turno: $('dash-turno').value
    };

    try {
      const res = await apiCall('getDashboard', filters, { loadingText: 'Calculando indicadores de productividad...' });
      state.dashboardData = res;
      renderDashboard(res);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function applyDashboardPreset(preset) {
    const today = new Date();
    const startInput = $('dash-date-start');
    const endInput = $('dash-date-end');

    if (preset === 'today') {
      const s = formatDateYMD(today);
      startInput.value = s;
      endInput.value = s;
    } else if (preset === '7d') {
      const d = new Date(today);
      d.setDate(d.getDate() - 6);
      startInput.value = formatDateYMD(d);
      endInput.value = formatDateYMD(today);
    } else if (preset === '30d') {
      const d = new Date(today);
      d.setDate(d.getDate() - 29);
      startInput.value = formatDateYMD(d);
      endInput.value = formatDateYMD(today);
    } else {
      startInput.value = '';
      endInput.value = '';
    }
    loadDashboardSection();
  }

  function renderDashboard(data) {
    const k = data.kpis;
    $('dash-updated-at').textContent = 'Actualizado (hora servidor): ' + (data.generatedAt || '---');

    // KPIs
    $('kpi-tarimas-creadas').textContent = String(k.totalTarimasCreadasPeriodo);
    $('kpi-tarimas-total').textContent = 'Histórico total: ' + k.totalTarimasHistorico;
    $('kpi-total-movimientos').textContent = String(k.totalMovimientos);
    $('kpi-movs-hora').textContent = String(k.movimientosPorHora);
    $('kpi-prom-colaborador').textContent = String(k.promedioMovimientosPorColaborador);
    $('kpi-colaboradores-activos').textContent = `${k.colaboradoresActivosPeriodo} colaborador(es) activos`;
    $('kpi-permanencia-prom').textContent = formatDuration(k.tiempoPromedioPermanenciaMin);
    $('kpi-sin-movimiento').textContent = String(k.tarimasSinMovimiento);

    if (k.zonaMayorFlujo) {
      $('kpi-zona-top').textContent = k.zonaMayorFlujo.zona;
      $('kpi-zona-top-sub').textContent = `${k.zonaMayorFlujo.flujoTotal} flujo (${k.zonaMayorFlujo.entradas} ent / ${k.zonaMayorFlujo.salidas} sal)`;
    } else {
      $('kpi-zona-top').textContent = 'Sin datos';
      $('kpi-zona-top-sub').textContent = '0 movimientos';
    }

    if (k.usuarioMayorProductividad) {
      $('kpi-user-top').textContent = k.usuarioMayorProductividad.nombreUsuario;
      $('kpi-user-top-sub').textContent = `${k.usuarioMayorProductividad.movimientos} movs (#${k.usuarioMayorProductividad.numeroEmpleado})`;
    } else {
      $('kpi-user-top').textContent = 'Sin datos';
      $('kpi-user-top-sub').textContent = '0 movimientos';
    }

    // Actualizar filtros de zonas con catálogo completo (incluyendo inactivas con histórico)
    if (data.catalogs && data.catalogs.zones) {
      const curO = $('dash-zone-origin').value;
      const curD = $('dash-zone-dest').value;
      const opts = '<option value="">Todas</option>' +
        data.catalogs.zones.map(z => `<option value="${escapeHtml(z)}">${escapeHtml(z)}</option>`).join('');
      $('dash-zone-origin').innerHTML = opts;
      $('dash-zone-dest').innerHTML = opts;
      $('dash-zone-origin').value = curO;
      $('dash-zone-dest').value = curD;
    }

    // Actualizar catálogo de tiendas en el filtro del dashboard
    if (data.catalogs && Array.isArray(data.catalogs.stores)) {
      $('dash-stores-datalist').innerHTML = data.catalogs.stores
        .map(s => `<option value="${escapeHtml(s)}"></option>`)
        .join('');
    }

    renderDashboardCharts(data.charts);
    renderDashboardTables(data.tables);
  }

  function destroyChart(key) {
    if (state.charts[key]) {
      state.charts[key].destroy();
      delete state.charts[key];
    }
  }

  function renderDashboardCharts(charts) {
    if (typeof window.Chart !== 'function') return;

    // 1. Barras: Movimientos por colaborador
    destroyChart('byUser');
    const usersData = charts.movimientosPorColaborador || [];
    state.charts.byUser = new window.Chart($('chart-by-user'), {
      type: 'bar',
      data: {
        labels: usersData.map(u => u.nombreUsuario),
        datasets: [{
          label: 'Movimientos',
          data: usersData.map(u => u.movimientos),
          backgroundColor: '#0057B8',
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
      }
    });

    // 2. Barras: Movimientos por zona (Entradas y Salidas)
    destroyChart('byZone');
    const zoneData = charts.movimientosPorZona || [];
    state.charts.byZone = new window.Chart($('chart-by-zone'), {
      type: 'bar',
      data: {
        labels: zoneData.map(z => z.zona),
        datasets: [
          { label: 'Entradas', data: zoneData.map(z => z.entradas), backgroundColor: '#0057B8', borderRadius: 4 },
          { label: 'Salidas', data: zoneData.map(z => z.salidas), backgroundColor: '#00205B', borderRadius: 4 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
      }
    });

    // 3. Líneas: Movimientos por hora o por día
    renderTimeLineChart();

    // 4. Dona: Distribución actual de tarimas por zona
    destroyChart('palletsZone');
    const pZone = charts.tarimasPorZona || [];
    state.charts.palletsZone = new window.Chart($('chart-pallets-zone'), {
      type: 'doughnut',
      data: {
        labels: pZone.map(z => z.zona),
        datasets: [{
          data: pZone.map(z => z.cantidad),
          backgroundColor: pZone.map((_, idx) => CHART_COLORS[idx % CHART_COLORS.length]),
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'right' } }
      }
    });

    // 5. Barras horizontales: Tiempo promedio de permanencia por zona
    destroyChart('dwellZone');
    const dwellData = charts.permanenciaPorZona || [];
    state.charts.dwellZone = new window.Chart($('chart-dwell-zone'), {
      type: 'bar',
      data: {
        labels: dwellData.map(z => z.zona),
        datasets: [{
          label: 'Promedio (min)',
          data: dwellData.map(z => z.promedioMin),
          backgroundColor: '#D97706',
          borderRadius: 6
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true } }
      }
    });

    // 6. Movimientos por turno
    destroyChart('byShift');
    const shiftData = charts.movimientosPorTurno || [];
    state.charts.byShift = new window.Chart($('chart-by-shift'), {
      type: 'bar',
      data: {
        labels: shiftData.map(s => s.turno),
        datasets: [{
          label: 'Movimientos',
          data: shiftData.map(s => s.movimientos),
          backgroundColor: ['#0057B8', '#059669', '#00205B', '#7C3AED'],
          borderRadius: 8
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
      }
    });
  }

  function renderTimeLineChart() {
    if (!state.dashboardData || typeof window.Chart !== 'function') return;
    destroyChart('byTime');

    const charts = state.dashboardData.charts;
    const isHour = state.dashTimeMode === 'hour';
    const series = isHour ? (charts.movimientosPorHora || []) : (charts.movimientosPorDia || []);

    state.charts.byTime = new window.Chart($('chart-by-time'), {
      type: 'line',
      data: {
        labels: series.map(item => isHour ? item.hora : item.fecha),
        datasets: [{
          label: isHour ? 'Movimientos por hora' : 'Movimientos por día',
          data: series.map(item => item.movimientos),
          borderColor: '#E31837',
          backgroundColor: 'rgba(227, 24, 55, 0.12)',
          fill: true,
          tension: 0.25,
          pointRadius: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
      }
    });
  }

  function renderDashboardTables(tables) {
    // Ranking de productividad por operador
    const rankTbody = $('dash-ranking-tbody');
    const rank = tables.rankingProductividad || [];
    if (!rank.length) {
      rankTbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">Sin movimientos en el periodo seleccionado.</td></tr>';
    } else {
      rankTbody.innerHTML = rank.map((r, idx) => `
        <tr>
          <td><strong>${idx + 1}</strong></td>
          <td>${escapeHtml(r.nombreUsuario)} <small class="text-muted">(#${escapeHtml(r.numeroEmpleado)})</small></td>
          <td class="mono"><strong>${r.movimientos}</strong></td>
          <td class="mono">${r.movimientosPorHora}</td>
          <td class="mono">${r.tarimasUnicas}</td>
          <td class="mono">${r.porcentajeTotal}%</td>
        </tr>
      `).join('');
    }

    renderDwellTable();
  }

  function renderDwellTable() {
    if (!state.dashboardData) return;
    const onlyStagnant = $('dash-only-stagnant').checked;
    const list = onlyStagnant
      ? (state.dashboardData.tables.tarimasSinMovimientoLista || [])
      : (state.dashboardData.tables.tarimasMayorPermanencia || []);

    const tbody = $('dash-dwell-tbody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">Sin tarimas para mostrar.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(t => `
      <tr>
        <td class="mono">
          <button type="button" class="btn-link btn-inspect-pallet" data-id="${escapeHtml(t.idTarima)}">${escapeHtml(t.idTarima)}</button>
        </td>
        <td class="mono">${escapeHtml(t.numeroTienda || '—')}</td>
        <td><span class="badge badge-info">${escapeHtml(t.zonaActual)}</span></td>
        <td class="mono"><strong>${escapeHtml(formatDuration(t.permanenciaActualMin))}</strong></td>
        <td class="mono">${escapeHtml(t.ultimoMovimiento || t.fechaCreacion)}</td>
        <td>${t.sinMovimientos ? '<span class="badge badge-warning">Sin movimiento</span>' : '<span class="badge badge-success">Con flujo</span>'}</td>
      </tr>
    `).join('');
  }

  /* ==========================================================================
     EXPORTACIÓN A CSV Y EXCEL (.XLSX)
     ========================================================================== */

  function exportMovementsCsv(movements, filenamePrefix) {
    if (!movements || !movements.length) {
      showToast('No hay datos disponibles para exportar.', 'warning');
      return;
    }

    const headers = [
      'ID_MOVIMIENTO', 'ID_TARIMA', 'NUMERO_TIENDA', 'FECHA', 'HORA', 'FECHA_HORA',
      'NUMERO_EMPLEADO', 'NOMBRE_USUARIO', 'ZONA_ORIGEN', 'ZONA_DESTINO',
      'TIEMPO_EN_ZONA_MIN', 'TURNO', 'OBSERVACIONES'
    ];

    const csvCell = (val) => '"' + String(val === null || val === undefined ? '' : val).replace(/"/g, '""') + '"';
    const lines = [headers.join(',')];

    movements.forEach(m => {
      lines.push([
        m.idMovimiento, m.idTarima, m.numeroTienda || '', m.fecha, m.hora, m.fechaHora,
        m.numeroEmpleado, m.nombreUsuario, m.zonaOrigen, m.zonaDestino,
        m.tiempoEnZona, m.turno, m.observaciones
      ].map(csvCell).join(','));
    });

    // BOM UTF-8 para compatibilidad total con acentos en Excel
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `${filenamePrefix}_${formatDateYMD(new Date())}.csv`);
    showToast('Archivo CSV descargado.', 'success');
  }

  function exportDashboardExcel() {
    if (!state.dashboardData) {
      showToast('Carga el dashboard antes de exportar.', 'warning');
      return;
    }
    if (typeof window.XLSX === 'undefined') {
      showToast('Librería Excel no disponible; exportando en CSV...', 'warning');
      exportMovementsCsv(state.dashboardData.filteredMovements, 'dashboard_petco');
      return;
    }

    const d = state.dashboardData;
    const wb = window.XLSX.utils.book_new();

    // Hoja 1: Resumen KPIs
    const kpiRows = [
      { Indicador: 'Fecha generación', Valor: d.generatedAt },
      { Indicador: 'Total tarimas creadas (periodo)', Valor: d.kpis.totalTarimasCreadasPeriodo },
      { Indicador: 'Total tarimas histórico', Valor: d.kpis.totalTarimasHistorico },
      { Indicador: 'Total movimientos válidos', Valor: d.kpis.totalMovimientos },
      { Indicador: 'Movimientos por hora promedio', Valor: d.kpis.movimientosPorHora },
      { Indicador: 'Colaboradores activos', Valor: d.kpis.colaboradoresActivosPeriodo },
      { Indicador: 'Promedio movimientos por colaborador', Valor: d.kpis.promedioMovimientosPorColaborador },
      { Indicador: 'Tiempo promedio de permanencia (min)', Valor: d.kpis.tiempoPromedioPermanenciaMin },
      { Indicador: 'Tarimas sin movimiento', Valor: d.kpis.tarimasSinMovimiento },
      { Indicador: 'Zona mayor flujo', Valor: d.kpis.zonaMayorFlujo ? d.kpis.zonaMayorFlujo.zona : 'N/A' },
      { Indicador: 'Usuario mayor productividad', Valor: d.kpis.usuarioMayorProductividad ? d.kpis.usuarioMayorProductividad.nombreUsuario : 'N/A' }
    ];
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(kpiRows), 'Resumen_KPIs');

    // Hoja 2: Ranking de Operadores
    const rankRows = (d.tables.rankingProductividad || []).map((r, i) => ({
      Posicion: i + 1,
      Numero_Empleado: r.numeroEmpleado,
      Nombre: r.nombreUsuario,
      Movimientos: r.movimientos,
      Movimientos_Por_Hora: r.movimientosPorHora,
      Tarimas_Unicas: r.tarimasUnicas,
      Porcentaje_Total: r.porcentajeTotal + '%',
      Turnos: r.turnos
    }));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(rankRows.length ? rankRows : [{ Info: 'Sin datos' }]), 'Ranking_Operadores');

    // Hoja 3: Movimientos Filtrados
    const movRows = (d.filteredMovements || []).map(m => ({
      ID_MOVIMIENTO: m.idMovimiento,
      ID_TARIMA: m.idTarima,
      NUMERO_TIENDA: m.numeroTienda || '',
      FECHA: m.fecha,
      HORA: m.hora,
      FECHA_HORA: m.fechaHora,
      NUMERO_EMPLEADO: m.numeroEmpleado,
      NOMBRE_USUARIO: m.nombreUsuario,
      ZONA_ORIGEN: m.zonaOrigen,
      ZONA_DESTINO: m.zonaDestino,
      TIEMPO_EN_ZONA_MIN: m.tiempoEnZona,
      TURNO: m.turno,
      OBSERVACIONES: m.observaciones
    }));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(movRows.length ? movRows : [{ Info: 'Sin movimientos' }]), 'Movimientos');

    // Hoja 4: Permanencia de Tarimas
    const dwellRows = (d.tables.tarimasMayorPermanencia || []).map(t => ({
      ID_TARIMA: t.idTarima,
      NUMERO_TIENDA: t.numeroTienda || '',
      ZONA_ACTUAL: t.zonaActual,
      UBICACION_ACTUAL: t.ubicacionActual || '',
      TIPO_TARIMA: t.tipoTarima,
      PERMANENCIA_MIN: t.permanenciaActualMin,
      ULTIMO_MOVIMIENTO: t.ultimoMovimiento,
      SIN_MOVIMIENTOS: t.sinMovimientos ? 'SI' : 'NO',
      CREADOR: t.usuarioCreador
    }));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(dwellRows.length ? dwellRows : [{ Info: 'Sin tarimas' }]), 'Permanencia_Tarimas');

    window.XLSX.writeFile(wb, `Productividad_CEDIS_Petco_${formatDateYMD(new Date())}.xlsx`);
    showToast('Reporte Excel (.xlsx) descargado.', 'success');
  }

  function exportHistoryExcel() {
    if (!state.historyMovements.length) {
      showToast('No hay movimientos para exportar.', 'warning');
      return;
    }
    if (typeof window.XLSX === 'undefined') {
      exportMovementsCsv(state.historyMovements, 'historial_tarimas_petco');
      return;
    }
    const wb = window.XLSX.utils.book_new();
    const rows = state.historyMovements.map(m => ({
      ID_MOVIMIENTO: m.idMovimiento,
      ID_TARIMA: m.idTarima,
      FECHA: m.fecha,
      HORA: m.hora,
      FECHA_HORA: m.fechaHora,
      NUMERO_EMPLEADO: m.numeroEmpleado,
      NOMBRE_USUARIO: m.nombreUsuario,
      ZONA_ORIGEN: m.zonaOrigen,
      ZONA_DESTINO: m.zonaDestino,
      TIEMPO_EN_ZONA_MIN: m.tiempoEnZona,
      TURNO: m.turno,
      OBSERVACIONES: m.observaciones
    }));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(rows), 'Movimientos');
    window.XLSX.writeFile(wb, `Historial_Tarimas_Petco_${formatDateYMD(new Date())}.xlsx`);
    showToast('Historial exportado a Excel.', 'success');
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ==========================================================================
     ESCÁNER DE CÁMARA QR / CÓDIGO DE BARRAS (MÓVIL Y TABLET)
     ========================================================================== */

  async function startCameraScanner(onScanned) {
    if (typeof window.Html5Qrcode === 'undefined') {
      showToast('El módulo de cámara no se cargó. Usa captura manual o escáner Bluetooth/USB.', 'warning');
      return;
    }

    state.scannerCallback = onScanned;
    openModal('modal-scanner');

    try {
      state.html5QrScanner = new window.Html5Qrcode('qr-reader');
      await state.html5QrScanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          const code = String(decodedText || '').trim().toUpperCase();
          if (!code) return;
          const cb = state.scannerCallback;
          stopCameraScanner();
          closeModal('modal-scanner');
          if (typeof cb === 'function') cb(code);
        },
        () => {}
      );
    } catch (err) {
      showToast('No se pudo acceder a la cámara. Verifica permisos HTTPS o captura manualmente.', 'error');
      stopCameraScanner();
      closeModal('modal-scanner');
    }
  }

  async function stopCameraScanner() {
    if (state.html5QrScanner) {
      try {
        await state.html5QrScanner.stop();
        state.html5QrScanner.clear();
      } catch (_) {
        // Ignora errores de detención si ya estaba cerrado
      }
      state.html5QrScanner = null;
    }
    state.scannerCallback = null;
  }

  /* ==========================================================================
     MODALES, SIDEBAR MÓVIL Y ENLACE DE EVENTOS
     ========================================================================== */

  function openModal(id) {
    $(id).classList.remove('hidden');
  }

  function closeModal(id) {
    $(id).classList.add('hidden');
    if (id === 'modal-scanner') {
      stopCameraScanner();
    }
  }

  function openMobileSidebar() {
    $('sidebar').classList.add('open');
    $('sidebar-backdrop').classList.remove('hidden');
  }

  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebar-backdrop').classList.add('hidden');
  }

  function updateSoundIcon() {
    $('btn-sound-toggle').textContent = state.soundEnabled ? '🔊' : '🔇';
    $('btn-sound-toggle').title = state.soundEnabled ? 'Sonido activado' : 'Sonido silenciado';
  }

  function bindGlobalEvents() {
    // Login y configuración de API
    $('login-form').addEventListener('submit', handleLoginSubmit);
    $('btn-logout').addEventListener('click', handleLogoutClick);
    $('btn-operator-logout-top').addEventListener('click', handleLogoutClick);
    $('btn-operator-logout-home').addEventListener('click', handleLogoutClick);

    $('btn-open-api-config').addEventListener('click', () => {
      $('input-api-url').value = isApiConfigured() ? getApiUrl() : '';
      openModal('modal-api-config');
    });

    $('form-api-config').addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = $('input-api-url').value.trim();
      if (!val.startsWith('https://')) {
        showToast('La URL debe iniciar con https://', 'warning');
        return;
      }
      localStorage.setItem(STORAGE_KEYS.API_URL, val);
      closeModal('modal-api-config');
      await checkApiHealthBanner();
      showToast('URL del servidor guardada.', 'success');
    });

    $('btn-reset-api-url').addEventListener('click', async () => {
      localStorage.removeItem(STORAGE_KEYS.API_URL);
      closeModal('modal-api-config');
      await checkApiHealthBanner();
      showToast('Se restableció la URL desde config.js.', 'info');
    });

    // Navegación
    document.querySelectorAll('.nav-item, .bottom-nav-item').forEach(btn => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.section));
    });

    document.querySelectorAll('.action-card[data-go]').forEach(card => {
      card.addEventListener('click', () => navigateTo(card.dataset.go));
    });

    $('btn-open-sidebar').addEventListener('click', openMobileSidebar);
    $('btn-close-sidebar').addEventListener('click', closeMobileSidebar);
    $('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

    $('btn-sound-toggle').addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      localStorage.setItem(STORAGE_KEYS.SOUND, state.soundEnabled ? '1' : '0');
      updateSoundIcon();
      if (state.soundEnabled) playBeep('scan');
    });

    $('btn-refresh-context').addEventListener('click', refreshSessionContext);

    // Cerrar modales
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal').forEach(modal => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal(modal.id);
      });
    });

    // C. Crear Tarima
    $('form-create-pallet').addEventListener('submit', handleCreatePalletSubmit);
    $('create-pallet-code').addEventListener('input', () => {
      const extracted = updateExtractedIdPreview();
      if (extracted) {
        playBeep('scan');
        $('create-pallet-store').focus();
      }
    });
    $('create-pallet-code').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (updateExtractedIdPreview()) {
          $('create-pallet-store').focus();
        }
      }
    });
    $('create-pallet-store').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        $('create-pallet-location').focus();
      }
    });
    $('btn-create-camera').addEventListener('click', () => {
      startCameraScanner((code) => {
        $('create-pallet-code').value = code;
        if (updateExtractedIdPreview()) {
          playBeep('scan');
          $('create-pallet-store').focus();
        } else {
          showToast('Código leído (' + code + '). Se requieren 14 dígitos numéricos.', 'warning');
        }
      });
    });
    $('btn-create-location-camera').addEventListener('click', () => {
      startCameraScanner((code) => {
        const loc = String(code || '').trim().toUpperCase();
        $('create-pallet-location').value = loc;
        if (updateDetectedZoneFromLocation(loc)) {
          playBeep('scan');
        } else {
          playBeep('error');
          showToast(`Ubicación "${loc}" no encontrada en el catálogo de ZONAS.`, 'warning');
        }
      });
    });
    $('create-pallet-location').addEventListener('input', (e) => {
      updateDetectedZoneFromLocation(e.target.value);
    });
    $('btn-close-created-qr').addEventListener('click', () => $('create-qr-panel').classList.add('hidden'));
    $('btn-print-created-qr').addEventListener('click', () => printLabelFromElement('created-label-box'));
    $('btn-download-created-qr').addEventListener('click', () => {
      if (state.createdPallet) downloadQrPng('create-qrcode-canvas', state.createdPallet.idTarima);
    });
    $('btn-move-created-pallet').addEventListener('click', () => {
      if (!state.createdPallet) return;
      navigateTo('move');
      lookupPalletForMove(state.createdPallet.idTarima);
    });

    // D. Mover Tarima
    $('btn-move-lookup').addEventListener('click', () => lookupPalletForMove());
    $('move-scan-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        lookupPalletForMove();
      }
    });
    $('btn-move-camera').addEventListener('click', () => {
      startCameraScanner((code) => lookupPalletForMove(code));
    });
    $('move-dest-location').addEventListener('input', (e) => {
      updateMoveDetectedLocation(e.target.value);
    });
    $('move-dest-location').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (updateMoveDetectedLocation($('move-dest-location').value)) {
          playBeep('scan');
          $('btn-confirm-movement').focus();
        }
      }
    });
    $('btn-move-location-camera').addEventListener('click', () => {
      startCameraScanner((code) => {
        const loc = String(code || '').trim().toUpperCase();
        $('move-dest-location').value = loc;
        if (updateMoveDetectedLocation(loc)) {
          playBeep('scan');
        } else {
          playBeep('error');
          showToast(`Ubicación "${loc}" no detectada en caché local; se validará al confirmar.`, 'warning');
        }
      });
    });
    $('btn-confirm-movement').addEventListener('click', confirmMovement);
    $('btn-cancel-movement').addEventListener('click', resetMoveWorkspace);
    $('btn-dismiss-move-banner').addEventListener('click', () => $('move-success-banner').classList.add('hidden'));

    // E. Buscar Tarima
    $('btn-search-pallet').addEventListener('click', () => searchPalletDetail());
    $('search-pallet-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchPalletDetail();
      }
    });
    $('btn-search-camera').addEventListener('click', () => {
      startCameraScanner((code) => searchPalletDetail(code));
    });
    $('recent-pallets-zone-filter').addEventListener('change', loadRecentPallets);
    $('btn-reload-recent-pallets').addEventListener('click', loadRecentPallets);
    $('btn-detail-qr').addEventListener('click', () => openQrModalForPallet(state.detailPallet));
    $('btn-detail-move').addEventListener('click', () => {
      if (!state.detailPallet) return;
      navigateTo('move');
      lookupPalletForMove(state.detailPallet.idTarima);
    });
    $('btn-modal-print-qr').addEventListener('click', () => printLabelFromElement('modal-label-box'));
    $('btn-modal-download-qr').addEventListener('click', () => {
      if (state.detailPallet) downloadQrPng('modal-qrcode-canvas', state.detailPallet.idTarima);
    });

    // Delegación para botones de tablas (Detalle / Mover / Usuarios / Zonas)
    document.body.addEventListener('click', (e) => {
      const inspectBtn = e.target.closest('.btn-inspect-pallet');
      if (inspectBtn) {
        const id = inspectBtn.dataset.id;
        navigateTo('search');
        searchPalletDetail(id);
        return;
      }

      const quickMoveBtn = e.target.closest('.btn-quick-move');
      if (quickMoveBtn) {
        const id = quickMoveBtn.dataset.id;
        navigateTo('move');
        lookupPalletForMove(id);
        return;
      }

      const editUserBtn = e.target.closest('.btn-edit-user');
      if (editUserBtn) {
        const user = state.allUsers.find(u => u.idUsuario === editUserBtn.dataset.id);
        if (user) openUserModal(user);
        return;
      }

      const toggleUserBtn = e.target.closest('.btn-toggle-user');
      if (toggleUserBtn) {
        toggleUserStatus(toggleUserBtn.dataset.id, toggleUserBtn.dataset.next);
        return;
      }

      const editZoneBtn = e.target.closest('.btn-edit-zone');
      if (editZoneBtn) {
        const rowNum = Number(editZoneBtn.dataset.row);
        const zone = state.allZones.find(z => z.rowIndex === rowNum);
        if (zone) openZoneModal(zone);
        return;
      }

      const toggleZoneBtn = e.target.closest('.btn-toggle-zone');
      if (toggleZoneBtn) {
        toggleZoneStatus(toggleZoneBtn.dataset.row, toggleZoneBtn.dataset.next);
      }
    });

    // Historial
    $('form-history-filters').addEventListener('submit', (e) => {
      e.preventDefault();
      loadHistorySection();
    });
    $('btn-hist-clear').addEventListener('click', () => {
      $('hist-date-start').value = '';
      $('hist-date-end').value = '';
      $('hist-pallet-id').value = '';
      $('hist-emp').value = '';
      $('hist-turno').value = '';
      loadHistorySection();
    });
    $('btn-history-export-csv').addEventListener('click', () => exportMovementsCsv(state.historyMovements, 'historial_tarimas_petco'));
    $('btn-history-export-xlsx').addEventListener('click', exportHistoryExcel);

    // F. Usuarios
    $('btn-new-user').addEventListener('click', () => openUserModal(null));
    $('form-user-modal').addEventListener('submit', handleUserModalSubmit);
    $('users-search').addEventListener('input', renderUsersTable);
    $('users-filter-dept').addEventListener('change', renderUsersTable);
    $('users-filter-role').addEventListener('change', renderUsersTable);
    $('users-filter-status').addEventListener('change', renderUsersTable);

    // Zonas
    $('btn-new-zone').addEventListener('click', () => openZoneModal(null));
    $('form-zone-modal').addEventListener('submit', handleZoneModalSubmit);

    // G. Dashboard
    $('form-dashboard-filters').addEventListener('submit', (e) => {
      e.preventDefault();
      loadDashboardSection();
    });
    $('btn-dash-reset').addEventListener('click', () => {
      $('dash-date-start').value = '';
      $('dash-date-end').value = '';
      $('dash-user').value = '';
      $('dash-emp').value = '';
      $('dash-store').value = '';
      $('dash-zone-origin').value = '';
      $('dash-zone-dest').value = '';
      $('dash-turno').value = '';
      loadDashboardSection();
    });
    document.querySelectorAll('.dash-preset').forEach(btn => {
      btn.addEventListener('click', () => applyDashboardPreset(btn.dataset.preset));
    });
    document.querySelectorAll('.seg-btn[data-time-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.seg-btn[data-time-mode]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.dashTimeMode = btn.dataset.timeMode;
        renderTimeLineChart();
      });
    });
    $('dash-only-stagnant').addEventListener('change', renderDwellTable);
    $('btn-dash-export-csv').addEventListener('click', () => {
      if (state.dashboardData) exportMovementsCsv(state.dashboardData.filteredMovements, 'productividad_petco');
    });
    $('btn-dash-export-xlsx').addEventListener('click', exportDashboardExcel);
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();
