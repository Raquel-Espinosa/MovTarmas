/**
 * ============================================================================
 * CONTROL Y TRAZABILIDAD DE TARIMAS - CEDIS PETCO
 * Backend: Google Apps Script Web App
 * ============================================================================
 *
 * INSTRUCCIONES RÁPIDAS DE CONFIGURACIÓN:
 * 1. El ID del archivo de Google Sheets está configurado por defecto abajo.
 *    Opcionalmente puede sobrescribirse en Propiedades del Script con la clave:
 *    SPREADSHEET_ID
 * 2. Ejecute manualmente la función `setupInicial()` desde el editor de Apps
 *    Script para autorizar permisos y crear automáticamente todas las pestañas.
 * 3. Implemente como Aplicación Web:
 *    - Ejecutar como: Yo (propietario autorizado de la hoja)
 *    - Quién tiene acceso: Cualquier usuario
 * 4. Copie la URL de la aplicación web en `/frontend/config.js`.
 */

var DEFAULT_SPREADSHEET_ID = '1ByF80lbReKBYStSVabB-bWn6kFTl6fQha7dyozyI9gg';

var SHEET_NAMES = {
  USUARIOS: 'USUARIOS',
  TARIMAS: 'TARIMAS',
  MOVIMIENTOS: 'MOVIMIENTOS',
  ZONAS: 'ZONAS',
  CONFIGURACION: 'CONFIGURACION'
};

var SCHEMAS = {
  USUARIOS: [
    'ID_USUARIO',
    'NUMERO_EMPLEADO',
    'NOMBRE',
    'ROL',
    'ESTATUS',
    'FECHA_ALTA',
    'FECHA_MODIFICACION',
    'DEPARTAMENTO'
  ],
  TARIMAS: [
    'ID_TARIMA',
    'FECHA_CREACION',
    'USUARIO_CREADOR',
    'ZONA_ACTUAL',
    'ESTATUS',
    'ULTIMO_MOVIMIENTO',
    'TIPO_TARIMA',
    'NUMERO_EMPLEADO_CREADOR',
    'OBSERVACIONES',
    'NUMERO_TIENDA',
    'UBICACION_ACTUAL',
    'CODIGO_ORIGINAL'
  ],
  ZONAS: [
    'ID_ZONA',
    'NOMBRE_ZONA',
    'DESCRIPCION',
    'ESTATUS'
  ],
  MOVIMIENTOS: [
    'ID_MOVIMIENTO',
    'ID_TARIMA',
    'FECHA',
    'HORA',
    'FECHA_HORA',
    'NUMERO_EMPLEADO',
    'NOMBRE_USUARIO',
    'ZONA_ORIGEN',
    'ZONA_DESTINO',
    'TIEMPO_EN_ZONA',
    'OBSERVACIONES',
    'TURNO',
    'UBICACION_ORIGEN',
    'UBICACION_DESTINO'
  ],
  CONFIGURACION: [
    'CLAVE',
    'VALOR',
    'DESCRIPCION'
  ]
};

var DEFAULT_ZONAS = [
  ['CARGA GARANTIZADA', 'CG-01', 'Zona de recepción y carga garantizada', 'ACTIVO'],
  ['PASILLO', 'A2-11', 'Pasillos principales de almacenaje y tránsito', 'ACTIVO'],
  ['ARMADO', 'ARM-01', 'Área de armado y consolidación de pedidos', 'ACTIVO'],
  ['RESERVA', 'RES-01', 'Zona de reserva y resguardo de inventario', 'ACTIVO'],
  ['MESANNIL', 'MES-01', 'Nivel Mezzanine primer nivel', 'ACTIVO'],
  ['MESANIL 2DO PISO', 'MES2-01', 'Nivel Mezzanine segundo piso', 'ACTIVO'],
  ['EMBARQUES', 'EMB-01', 'Andenes y zona de embarques de salida', 'ACTIVO']
];

var DEFAULT_CONFIG = [
  ['TIMEZONE', 'America/Mexico_City', 'Zona horaria oficial del CEDIS Petco'],
  ['SESION_DURACION_MINUTOS', '480', 'Duración máxima de sesión en minutos (8 horas)'],
  ['TURNO_MATUTINO_INICIO', '06:00', 'Hora de inicio del turno Matutino (HH:mm)'],
  ['TURNO_MATUTINO_FIN', '14:00', 'Hora de fin del turno Matutino (HH:mm)'],
  ['TURNO_VESPERTINO_INICIO', '14:00', 'Hora de inicio del turno Vespertino (HH:mm)'],
  ['TURNO_VESPERTINO_FIN', '22:00', 'Hora de fin del turno Vespertino (HH:mm)'],
  ['TURNO_NOCTURNO_INICIO', '22:00', 'Hora de inicio del turno Nocturno (HH:mm)'],
  ['TURNO_NOCTURNO_FIN', '06:00', 'Hora de fin del turno Nocturno (HH:mm)'],
  ['PREFIJO_TARIMA', 'TAR', 'Prefijo para generación automática de ID de tarima'],
  ['TIPOS_TARIMA', 'ESTANDAR,CHEP,PLASTICO,MEDIA TARIMA,EXPORTACION', 'Tipos de tarima disponibles separados por coma'],
  ['VENTANA_ANTIDUPLICADO_SEG', '10', 'Segundos para bloquear movimientos duplicados por doble clic']
];

var VALID_ROLES = ['OPERADOR', 'ADMINISTRADOR'];
var VALID_ESTATUS = ['ACTIVO', 'INACTIVO'];
var VALID_DEPARTAMENTOS = ['CARGA GARANTIZADA', 'ARMADO', 'EMBARQUES', 'APOYO'];
var VALID_TARIMA_ESTATUS = ['ACTIVA', 'EN TRANSITO', 'EMBARCADA', 'RETENIDA', 'CERRADA'];
var STORE_NUM_MIN = 7101;
var STORE_NUM_MAX = 7501;
var EXTRA_VALID_STORES = ['7608', '7609', '8501', '8601'];

function isValidStoreNumber_(val) {
  var s = String(val || '').trim();
  if (!/^\d{4}$/.test(s)) return false;
  if (EXTRA_VALID_STORES.indexOf(s) !== -1) return true;
  var n = parseInt(s, 10);
  return n >= STORE_NUM_MIN && n <= STORE_NUM_MAX;
}

/* ============================================================================
 * PUNTOS DE ENTRADA WEB APP (doGet / doPost)
 * ============================================================================ */

/**
 * Permite validar conectividad básica del servicio desde navegador o monitoreo.
 */
function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action).trim() : 'ping';
    if (action === 'ping') {
      var ss = getSpreadsheet_();
      ensureSchema_(ss);
      var cfg = getConfigMap_(ss);
      var now = new Date();
      return jsonResponse_({
        ok: true,
        service: 'Control y Trazabilidad de Tarimas CEDIS Petco',
        version: '1.1.5',
        serverTime: formatDateTime_(now, cfg.TIMEZONE),
        turnoActual: determineShift_(now, cfg)
      });
    }
    return jsonResponse_({
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      message: 'Utilice peticiones POST para interactuar con la API.'
    });
  } catch (err) {
    return jsonResponse_(formatError_(err));
  }
}

/**
 * Punto de entrada principal para todas las operaciones del frontend.
 * Recibe JSON enviado como text/plain o application/json para evitar preflight CORS.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw createAppError_('BAD_REQUEST', 'Cuerpo de solicitud vacío.');
    }

    var body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      throw createAppError_('BAD_REQUEST', 'Formato JSON inválido.');
    }

    var action = sanitizeText_(body.action, 60);
    var payload = body.payload || {};
    var token = body.token ? String(body.token) : '';

    if (!action) {
      throw createAppError_('BAD_REQUEST', 'Acción no especificada.');
    }

    var ss = getSpreadsheet_();
    ensureSchema_(ss);

    // Acciones públicas (sin sesión previa)
    if (action === 'ping') {
      var cfgPing = getConfigMap_(ss);
      var nowPing = new Date();
      return jsonResponse_({
        ok: true,
        service: 'Control y Trazabilidad de Tarimas CEDIS Petco',
        version: '1.1.5',
        serverTime: formatDateTime_(nowPing, cfgPing.TIMEZONE),
        turnoActual: determineShift_(nowPing, cfgPing)
      });
    }

    if (action === 'login') {
      return jsonResponse_(handleLogin_(ss, payload));
    }

    // Todas las demás acciones requieren sesión válida y usuario ACTIVO en backend
    var session = verifySession_(ss, token);

    switch (action) {
      case 'validateSession':
        return jsonResponse_(handleValidateSession_(ss, session));

      case 'logout':
        return jsonResponse_(handleLogout_(session));

      case 'getActiveZones':
        return jsonResponse_({
          ok: true,
          zones: getUniqueZones_(ss, true),
          locations: getActiveLocations_(ss)
        });

      case 'getNextPalletId':
        return jsonResponse_({
          ok: true,
          nextId: generateNextPalletId_(ss, getConfigMap_(ss))
        });

      case 'createPallet':
        return jsonResponse_(handleCreatePallet_(ss, session, payload));

      case 'getPallet':
        return jsonResponse_(handleGetPallet_(ss, session, payload));

      case 'listRecentPallets':
        return jsonResponse_(handleListRecentPallets_(ss, session, payload));

      case 'registerMovement':
        return jsonResponse_(handleRegisterMovement_(ss, session, payload));

      case 'getMyActivity':
        return jsonResponse_(handleGetMyActivity_(ss, session, payload));

      // ===== ACCIONES EXCLUSIVAS DE ADMINISTRADOR (VALIDADAS EN BACKEND) =====
      case 'listUsers':
        requireAdmin_(session);
        return jsonResponse_({
          ok: true,
          users: getAllUsers_(ss)
        });

      case 'createUser':
        requireAdmin_(session);
        return jsonResponse_(handleCreateUser_(ss, session, payload));

      case 'updateUser':
        requireAdmin_(session);
        return jsonResponse_(handleUpdateUser_(ss, session, payload));

      case 'toggleUserStatus':
        requireAdmin_(session);
        return jsonResponse_(handleToggleUserStatus_(ss, session, payload));

      case 'listZones':
        requireAdmin_(session);
        return jsonResponse_({
          ok: true,
          zones: getZonesList_(ss, false)
        });

      case 'createZone':
        requireAdmin_(session);
        return jsonResponse_(handleCreateZone_(ss, session, payload));

      case 'updateZone':
        requireAdmin_(session);
        return jsonResponse_(handleUpdateZone_(ss, session, payload));

      case 'toggleZoneStatus':
        requireAdmin_(session);
        return jsonResponse_(handleToggleZoneStatus_(ss, session, payload));

      case 'getAllMovements':
        requireAdmin_(session);
        return jsonResponse_(handleGetAllMovements_(ss, payload));

      case 'getDashboard':
        requireAdmin_(session);
        return jsonResponse_(handleGetDashboard_(ss, payload));

      default:
        throw createAppError_('UNKNOWN_ACTION', 'Acción no reconocida: ' + action);
    }
  } catch (err) {
    return jsonResponse_(formatError_(err));
  }
}

/* ============================================================================
 * INICIALIZACIÓN AUTOMÁTICA DEL GOOGLE SHEETS
 * ============================================================================ */

/**
 * Ejecutar manualmente una vez desde Apps Script para autorizar permisos
 * y verificar/crear toda la estructura de pestañas, encabezados y datos semilla.
 */
function setupInicial() {
  var ss = getSpreadsheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSchema_(ss, true);
    getSessionSecret_();
    Logger.log('Estructura inicializada correctamente en: ' + ss.getName());
    return 'OK - Estructura creada/verificada en ' + ss.getName();
  } finally {
    lock.releaseLock();
  }
}

/**
 * Permite configurar el ID de Google Sheets por script property sin tocar código.
 */
function configurarSpreadsheetId(nuevoId) {
  if (!nuevoId || String(nuevoId).trim().length < 10) {
    throw new Error('ID de Spreadsheet inválido.');
  }
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', String(nuevoId).trim());
  CacheService.getScriptCache().remove('SCHEMA_VERIFIED_V3');
  return setupInicial();
}

function getSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SPREADSHEET_ID') || DEFAULT_SPREADSHEET_ID;
  if (!id) {
    throw createAppError_('CONFIG_ERROR', 'No se ha configurado el ID del Google Sheets.');
  }
  return SpreadsheetApp.openById(id);
}

/**
 * Verifica que existan las 5 pestañas obligatorias y sus encabezados.
 * Si alguna no existe, la crea automáticamente y carga datos iniciales.
 */
function ensureSchema_(ss, forceCheck) {
  var cache = CacheService.getScriptCache();
  if (!forceCheck && cache.get('SCHEMA_VERIFIED_V3') === '1') {
    return;
  }

  var sheetOrder = [
    SHEET_NAMES.USUARIOS,
    SHEET_NAMES.TARIMAS,
    SHEET_NAMES.MOVIMIENTOS,
    SHEET_NAMES.ZONAS,
    SHEET_NAMES.CONFIGURACION
  ];

  var createdAny = false;

  for (var i = 0; i < sheetOrder.length; i++) {
    var name = sheetOrder[i];
    var headers = SCHEMAS[name];
    var sheet = ss.getSheetByName(name);

    if (!sheet) {
      sheet = ss.insertSheet(name);
      createdAny = true;
    }

    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      formatHeaderRow_(sheet, headers.length);
    } else {
      // Garantiza que existan todos los encabezados requeridos sin destruir datos existentes
      var existingHeaders = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getValues()[0];
      var existingClean = existingHeaders.map(function(h) { return String(h || '').trim().toUpperCase(); });
      if (!existingClean[0]) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        formatHeaderRow_(sheet, headers.length);
      } else {
        for (var hIdx = 0; hIdx < headers.length; hIdx++) {
          if (existingClean.indexOf(headers[hIdx]) === -1) {
            var nextCol = sheet.getLastColumn() + 1;
            sheet.getRange(1, nextCol).setValue(headers[hIdx]);
            formatHeaderCell_(sheet.getRange(1, nextCol));
            createdAny = true;
          }
        }
      }
    }
  }

  // Semilla de CONFIGURACION si está vacía
  var cfgSheet = ss.getSheetByName(SHEET_NAMES.CONFIGURACION);
  if (cfgSheet.getLastRow() <= 1) {
    cfgSheet.getRange(2, 2, DEFAULT_CONFIG.length, 1).setNumberFormat('@');
    cfgSheet.getRange(2, 1, DEFAULT_CONFIG.length, 3).setValues(DEFAULT_CONFIG);
  }

  // Semilla de ZONAS si está vacía
  var zonasSheet = ss.getSheetByName(SHEET_NAMES.ZONAS);
  if (zonasSheet.getLastRow() <= 1) {
    zonasSheet.getRange(2, 1, DEFAULT_ZONAS.length, 4).setValues(DEFAULT_ZONAS);
  }

  // Semilla de USUARIOS si está vacía (Administrador inicial para primer acceso)
  var usersSheet = ss.getSheetByName(SHEET_NAMES.USUARIOS);
  if (usersSheet.getLastRow() <= 1) {
    var nowStr = formatDateTime_(new Date(), 'America/Mexico_City');
    usersSheet.getRange(2, 1, 1, 8).setValues([[
      'USR-0001',
      '1000',
      'ADMINISTRADOR CEDIS',
      'ADMINISTRADOR',
      'ACTIVO',
      nowStr,
      nowStr,
      'APOYO'
    ]]);
  }

  if (createdAny) {
    SpreadsheetApp.flush();
  }

  // Cachea verificación durante 10 minutos para máxima velocidad operativa
  cache.put('SCHEMA_VERIFIED_V3', '1', 600);
}

function formatHeaderRow_(sheet, colCount) {
  var range = sheet.getRange(1, 1, 1, colCount);
  formatHeaderCell_(range);
  sheet.setFrozenRows(1);
}

function formatHeaderCell_(range) {
  range
    .setBackground('#00205B')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
}

/* ============================================================================
 * SEGURIDAD, AUTENTICACIÓN Y SESIONES CONTROLADAS CON VENCIMIENTO
 * ============================================================================ */

function getSessionSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SESSION_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid() + '-' + new Date().getTime();
    props.setProperty('SESSION_SECRET', secret);
  }
  return secret;
}

function createSessionToken_(user, ttlMinutes) {
  var nowMs = new Date().getTime();
  var ttlMs = Math.max(15, Number(ttlMinutes) || 480) * 60 * 1000;
  var expMs = nowMs + ttlMs;
  var jti = Utilities.getUuid();

  var payloadObj = {
    jti: jti,
    uid: user.idUsuario,
    emp: user.numeroEmpleado,
    rol: user.rol,
    iat: nowMs,
    exp: expMs
  };

  var payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(payloadObj));
  var sigBytes = Utilities.computeHmacSha256Signature(payloadB64, getSessionSecret_());
  var sigB64 = Utilities.base64EncodeWebSafe(sigBytes);

  return {
    token: payloadB64 + '.' + sigB64,
    expiresAt: new Date(expMs).toISOString(),
    jti: jti
  };
}

function verifySession_(ss, token) {
  if (!token || token.indexOf('.') === -1) {
    throw createAppError_('UNAUTHORIZED', 'Sesión no válida. Inicie sesión nuevamente.');
  }

  var parts = token.split('.');
  if (parts.length !== 2) {
    throw createAppError_('UNAUTHORIZED', 'Token de sesión mal formado.');
  }

  var payloadB64 = parts[0];
  var sigB64 = parts[1];

  var expectedSigBytes = Utilities.computeHmacSha256Signature(payloadB64, getSessionSecret_());
  var expectedSigB64 = Utilities.base64EncodeWebSafe(expectedSigBytes);

  if (!constantTimeEquals_(sigB64, expectedSigB64)) {
    throw createAppError_('UNAUTHORIZED', 'Firma de sesión inválida.');
  }

  var payload;
  try {
    var decodedBytes = Utilities.base64DecodeWebSafe(payloadB64);
    payload = JSON.parse(Utilities.newBlob(decodedBytes).getDataAsString('UTF-8'));
  } catch (e) {
    throw createAppError_('UNAUTHORIZED', 'No se pudo validar la sesión.');
  }

  if (!payload || !payload.exp || new Date().getTime() > Number(payload.exp)) {
    throw createAppError_('SESSION_EXPIRED', 'Tu sesión ha expirado. Inicia sesión nuevamente.');
  }

  // Verificar si el token fue revocado explícitamente al cerrar sesión
  var cache = CacheService.getScriptCache();
  if (payload.jti && cache.get('REVOKED_' + payload.jti) === '1') {
    throw createAppError_('SESSION_EXPIRED', 'La sesión fue cerrada. Inicia sesión nuevamente.');
  }

  // Revalidación en tiempo real contra hoja USUARIOS (estatus y rol actuales)
  var liveUser = findUserByEmployeeNumber_(ss, payload.emp);
  if (!liveUser || liveUser.idUsuario !== payload.uid) {
    throw createAppError_('UNAUTHORIZED', 'Usuario no encontrado en el catálogo.');
  }

  if (liveUser.estatus !== 'ACTIVO') {
    throw createAppError_('USER_INACTIVE', 'Tu cuenta se encuentra INACTIVA. Contacta al administrador.');
  }

  return {
    jti: payload.jti,
    idUsuario: liveUser.idUsuario,
    numeroEmpleado: liveUser.numeroEmpleado,
    nombre: liveUser.nombre,
    rol: liveUser.rol,
    estatus: liveUser.estatus,
    departamento: liveUser.departamento,
    expiresAt: new Date(Number(payload.exp)).toISOString()
  };
}

function requireAdmin_(session) {
  if (!session || session.rol !== 'ADMINISTRADOR') {
    throw createAppError_('FORBIDDEN', 'Acceso denegado. Esta operación requiere perfil de ADMINISTRADOR.');
  }
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function handleLogin_(ss, payload) {
  var numeroEmpleado = normalizeEmployeeNumber_(payload.numeroEmpleado);
  if (!numeroEmpleado) {
    throw createAppError_('VALIDATION_ERROR', 'Ingresa un número de empleado válido.');
  }

  var user = findUserByEmployeeNumber_(ss, numeroEmpleado);
  if (!user) {
    throw createAppError_('INVALID_CREDENTIALS', 'Número de empleado no registrado.');
  }

  if (user.estatus !== 'ACTIVO') {
    throw createAppError_('USER_INACTIVE', 'Usuario INACTIVO. No tiene permiso de acceso al sistema.');
  }

  var cfg = getConfigMap_(ss);
  var sessionInfo = createSessionToken_(user, cfg.SESION_DURACION_MINUTOS);
  var now = new Date();

  return {
    ok: true,
    token: sessionInfo.token,
    expiresAt: sessionInfo.expiresAt,
    user: {
      idUsuario: user.idUsuario,
      numeroEmpleado: user.numeroEmpleado,
      nombre: user.nombre,
      rol: user.rol,
      estatus: user.estatus,
      departamento: user.departamento
    },
    zones: getUniqueZones_(ss, true),
    locations: getActiveLocations_(ss),
    publicConfig: getPublicConfig_(cfg),
    serverTime: formatDateTime_(now, cfg.TIMEZONE),
    turnoActual: determineShift_(now, cfg)
  };
}

function handleValidateSession_(ss, session) {
  var cfg = getConfigMap_(ss);
  var now = new Date();
  return {
    ok: true,
    user: {
      idUsuario: session.idUsuario,
      numeroEmpleado: session.numeroEmpleado,
      nombre: session.nombre,
      rol: session.rol,
      estatus: session.estatus,
      departamento: session.departamento
    },
    expiresAt: session.expiresAt,
    zones: getUniqueZones_(ss, true),
    locations: getActiveLocations_(ss),
    publicConfig: getPublicConfig_(cfg),
    serverTime: formatDateTime_(now, cfg.TIMEZONE),
    turnoActual: determineShift_(now, cfg)
  };
}

function handleLogout_(session) {
  if (session && session.jti) {
    // 21600 segundos = 6 horas (máximo permitido por CacheService)
    CacheService.getScriptCache().put('REVOKED_' + session.jti, '1', 21600);
  }
  return { ok: true, message: 'Sesión cerrada correctamente.' };
}

/* ============================================================================
 * ADMINISTRACIÓN DE USUARIOS (SOLO ADMINISTRADOR)
 * ============================================================================ */

function getAllUsers_(ss) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.USUARIOS);
  return rows.map(function(r) {
    return {
      rowIndex: r._rowIndex,
      idUsuario: String(r.ID_USUARIO || '').trim(),
      numeroEmpleado: normalizeEmployeeNumber_(r.NUMERO_EMPLEADO),
      nombre: String(r.NOMBRE || '').trim(),
      rol: String(r.ROL || '').trim().toUpperCase(),
      estatus: String(r.ESTATUS || '').trim().toUpperCase(),
      departamento: String(r.DEPARTAMENTO || '').trim().toUpperCase(),
      fechaAlta: formatCellDateTime_(r.FECHA_ALTA),
      fechaModificacion: formatCellDateTime_(r.FECHA_MODIFICACION)
    };
  }).filter(function(u) { return u.idUsuario || u.numeroEmpleado; });
}

function findUserByEmployeeNumber_(ss, numeroEmpleado) {
  var target = normalizeEmployeeNumber_(numeroEmpleado);
  if (!target) return null;
  var users = getAllUsers_(ss);
  for (var i = 0; i < users.length; i++) {
    if (users[i].numeroEmpleado === target) {
      return users[i];
    }
  }
  return null;
}

function handleCreateUser_(ss, session, payload) {
  var numeroEmpleado = normalizeEmployeeNumber_(payload.numeroEmpleado);
  var nombre = sanitizeText_(payload.nombre, 120).toUpperCase();
  var rol = sanitizeText_(payload.rol || 'OPERADOR', 20).toUpperCase();
  var estatus = sanitizeText_(payload.estatus || 'ACTIVO', 20).toUpperCase();
  var departamento = sanitizeText_(payload.departamento || '', 40).toUpperCase();

  if (!numeroEmpleado) {
    throw createAppError_('VALIDATION_ERROR', 'El número de empleado es obligatorio.');
  }
  if (!nombre || nombre.length < 3) {
    throw createAppError_('VALIDATION_ERROR', 'El nombre completo es obligatorio (mínimo 3 caracteres).');
  }
  if (VALID_ROLES.indexOf(rol) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Rol inválido. Debe ser OPERADOR o ADMINISTRADOR.');
  }
  if (VALID_ESTATUS.indexOf(estatus) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Estatus inválido. Debe ser ACTIVO o INACTIVO.');
  }
  if (VALID_DEPARTAMENTOS.indexOf(departamento) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Departamento inválido. Selecciona: Carga garantizada, Armado, Embarques o Apoyo.');
  }

  return withLock_(function() {
    var users = getAllUsers_(ss);
    var maxNum = 0;
    for (var i = 0; i < users.length; i++) {
      if (users[i].numeroEmpleado === numeroEmpleado) {
        throw createAppError_('DUPLICATE_USER', 'Ya existe un usuario con el número de empleado ' + numeroEmpleado + '.');
      }
      var match = /^USR-(\d+)$/.exec(users[i].idUsuario);
      if (match) {
        var n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }

    var cfg = getConfigMap_(ss);
    var nowStr = formatDateTime_(new Date(), cfg.TIMEZONE);
    var newId = 'USR-' + padLeft_(maxNum + 1, 4);

    var sheet = ss.getSheetByName(SHEET_NAMES.USUARIOS);
    appendObjectRow_(sheet, {
      ID_USUARIO: newId,
      NUMERO_EMPLEADO: numeroEmpleado,
      NOMBRE: nombre,
      ROL: rol,
      ESTATUS: estatus,
      DEPARTAMENTO: departamento,
      FECHA_ALTA: nowStr,
      FECHA_MODIFICACION: nowStr
    });

    return {
      ok: true,
      message: 'Usuario ' + nombre + ' registrado correctamente.',
      user: {
        idUsuario: newId,
        numeroEmpleado: numeroEmpleado,
        nombre: nombre,
        rol: rol,
        estatus: estatus,
        departamento: departamento,
        fechaAlta: nowStr,
        fechaModificacion: nowStr
      }
    };
  });
}

function handleUpdateUser_(ss, session, payload) {
  var idUsuario = sanitizeText_(payload.idUsuario, 40);
  var numeroEmpleado = normalizeEmployeeNumber_(payload.numeroEmpleado);
  var nombre = sanitizeText_(payload.nombre, 120).toUpperCase();
  var rol = sanitizeText_(payload.rol, 20).toUpperCase();
  var estatus = sanitizeText_(payload.estatus, 20).toUpperCase();
  var departamento = sanitizeText_(payload.departamento || '', 40).toUpperCase();

  if (!idUsuario) {
    throw createAppError_('VALIDATION_ERROR', 'ID de usuario requerido.');
  }
  if (!numeroEmpleado) {
    throw createAppError_('VALIDATION_ERROR', 'El número de empleado es obligatorio.');
  }
  if (!nombre || nombre.length < 3) {
    throw createAppError_('VALIDATION_ERROR', 'El nombre completo es obligatorio.');
  }
  if (VALID_ROLES.indexOf(rol) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Rol inválido.');
  }
  if (VALID_ESTATUS.indexOf(estatus) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Estatus inválido.');
  }
  if (VALID_DEPARTAMENTOS.indexOf(departamento) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Departamento inválido. Selecciona: Carga garantizada, Armado, Embarques o Apoyo.');
  }

  return withLock_(function() {
    var users = getAllUsers_(ss);
    var target = null;

    for (var i = 0; i < users.length; i++) {
      if (users[i].idUsuario === idUsuario) {
        target = users[i];
      } else if (users[i].numeroEmpleado === numeroEmpleado) {
        throw createAppError_('DUPLICATE_USER', 'El número de empleado ' + numeroEmpleado + ' ya pertenece a otro usuario.');
      }
    }

    if (!target) {
      throw createAppError_('NOT_FOUND', 'Usuario no encontrado.');
    }

    if (target.idUsuario === session.idUsuario) {
      if (estatus !== 'ACTIVO') {
        throw createAppError_('VALIDATION_ERROR', 'No puedes desactivar tu propia cuenta activa.');
      }
      if (rol !== 'ADMINISTRADOR') {
        throw createAppError_('VALIDATION_ERROR', 'No puedes retirar tu propio perfil de ADMINISTRADOR.');
      }
    }

    var cfg = getConfigMap_(ss);
    var nowStr = formatDateTime_(new Date(), cfg.TIMEZONE);
    var sheet = ss.getSheetByName(SHEET_NAMES.USUARIOS);

    updateObjectRow_(sheet, target.rowIndex, {
      NUMERO_EMPLEADO: numeroEmpleado,
      NOMBRE: nombre,
      ROL: rol,
      ESTATUS: estatus,
      DEPARTAMENTO: departamento,
      FECHA_MODIFICACION: nowStr
    });

    return {
      ok: true,
      message: 'Usuario actualizado correctamente.',
      user: {
        idUsuario: target.idUsuario,
        numeroEmpleado: numeroEmpleado,
        nombre: nombre,
        rol: rol,
        estatus: estatus,
        departamento: departamento,
        fechaAlta: target.fechaAlta,
        fechaModificacion: nowStr
      }
    };
  });
}

function handleToggleUserStatus_(ss, session, payload) {
  var idUsuario = sanitizeText_(payload.idUsuario, 40);
  var estatus = sanitizeText_(payload.estatus, 20).toUpperCase();

  if (!idUsuario || VALID_ESTATUS.indexOf(estatus) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Parámetros inválidos para cambio de estatus.');
  }

  return withLock_(function() {
    var users = getAllUsers_(ss);
    var target = null;
    for (var i = 0; i < users.length; i++) {
      if (users[i].idUsuario === idUsuario) {
        target = users[i];
        break;
      }
    }
    if (!target) {
      throw createAppError_('NOT_FOUND', 'Usuario no encontrado.');
    }
    if (target.idUsuario === session.idUsuario && estatus !== 'ACTIVO') {
      throw createAppError_('VALIDATION_ERROR', 'No puedes desactivar tu propia cuenta.');
    }

    var cfg = getConfigMap_(ss);
    var nowStr = formatDateTime_(new Date(), cfg.TIMEZONE);
    var sheet = ss.getSheetByName(SHEET_NAMES.USUARIOS);
    updateObjectRow_(sheet, target.rowIndex, {
      ESTATUS: estatus,
      FECHA_MODIFICACION: nowStr
    });

    return {
      ok: true,
      message: 'Usuario ' + target.nombre + ' marcado como ' + estatus + '.',
      idUsuario: idUsuario,
      estatus: estatus
    };
  });
}

/* ============================================================================
 * CATÁLOGO DE ZONAS Y UBICACIONES
 * En la pestaña ZONAS:
 *   - ID_ZONA      = Zona padre (ej. CARGA GARANTIZADA, PASILLO, ARMADO, EMBARQUES)
 *   - NOMBRE_ZONA  = Ubicación específica dentro de la zona (ej. A2-11)
 * Varias ubicaciones (NOMBRE_ZONA) pueden pertenecer a una misma zona (ID_ZONA).
 * ============================================================================ */

function isActiveZoneStatus_(rawStatus) {
  var s = String(rawStatus || '').trim().toUpperCase();
  if (!s) return true;
  if (s === 'INACTIVO' || s === 'INACTIVA' || s === 'NO' || s === 'FALSE' || s === '0' || s === 'BAJA') {
    return false;
  }
  return true;
}

function getZonesList_(ss, onlyActive) {
  var sheet = ss.getSheetByName(SHEET_NAMES.ZONAS);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  // Usar getDisplayValues() evita que códigos como "A1-10" o "OCT-01" se conviertan en fechas
  var values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  var headers = values[0].map(function(h) {
    return String(h || '').trim().toUpperCase().replace(/\s+/g, '_');
  });

  var stdCols = {
    ID_ZONA: true,
    ZONA: true,
    NOMBRE_ZONA: true,
    DESCRIPCION: true,
    'DESCRIPCIÓN': true,
    ESTATUS: true,
    ESTADO: true
  };

  var zones = [];
  for (var r = 1; r < values.length; r++) {
    var rowArr = values[r];
    var obj = {};
    var extraValues = [];
    for (var c = 0; c < headers.length; c++) {
      var h = headers[c];
      var cellVal = String(rowArr[c] || '').trim();
      if (h) obj[h] = cellVal;
      if (cellVal && (!h || !stdCols[h])) {
        extraValues.push(cellVal);
      }
    }

    var idZona = String(obj.ID_ZONA || obj.ZONA || '').trim().toUpperCase();
    var nombreZona = String(obj.NOMBRE_ZONA || '').trim().toUpperCase();
    var descripcion = String(obj.DESCRIPCION || obj['DESCRIPCIÓN'] || '').trim();
    var rawStatus = String(obj.ESTATUS || obj.ESTADO || '').trim().toUpperCase();
    var isAct = isActiveZoneStatus_(rawStatus);

    if (!idZona && !nombreZona && !extraValues.length) continue;

    // Recolecta ubicaciones desde cualquier columna que las contenga (Columna extra/UBICACION, ID_ZONA, DESCRIPCION)
    var locCandidates = [];
    for (var eIdx = 0; eIdx < extraValues.length; eIdx++) {
      locCandidates = locCandidates.concat(expandLocationCell_(extraValues[eIdx]));
    }
    if (idZona) {
      locCandidates = locCandidates.concat(expandLocationCell_(idZona));
    }
    if (descripcion) {
      locCandidates = locCandidates.concat(expandLocationCell_(descripcion));
    }
    if (nombreZona) {
      locCandidates = locCandidates.concat(expandLocationCell_(nombreZona));
    }

    // Deduplicar candidatos de esta fila
    var uniqueLocs = [];
    var seenLocs = {};
    for (var lIdx = 0; lIdx < locCandidates.length; lIdx++) {
      var code = locCandidates[lIdx];
      if (code && !seenLocs[code]) {
        seenLocs[code] = true;
        uniqueLocs.push(code);
      }
    }

    var item = {
      rowIndex: r + 1,
      idZona: idZona || nombreZona,
      nombreZona: nombreZona || idZona,
      descripcion: descripcion,
      estatus: isAct ? 'ACTIVO' : 'INACTIVO',
      ubicacionesRow: uniqueLocs
    };

    if (!onlyActive || item.estatus === 'ACTIVO') {
      zones.push(item);
    }
  }

  return zones;
}

/**
 * Expande una celda de ubicaciones (ej. "A1-10", "A1-01, A1-02, A1-10",
 * saltos de línea, espacios entre códigos rack o rangos "A1-01 A A1-10") en ubicaciones individuales.
 */
function expandLocationCell_(rawText) {
  var text = String(rawText || '').trim().toUpperCase();
  if (!text) return [];

  var parts = text.split(/[,;|\r\n\t]+/);
  var results = [];

  for (var i = 0; i < parts.length; i++) {
    var token = parts[i].trim();
    if (!token) continue;

    // Detectar rangos tipo "A1-01 A A1-10", "A1-01 AL A1-10" o "A1-01 - A1-10"
    var rangeMatch = /^([A-Z0-9\-]*?)(\d+)\s+(?:A|AL|TO|-)\s+([A-Z0-9\-]*?)(\d+)$/.exec(token);
    if (rangeMatch && rangeMatch[1] === rangeMatch[3]) {
      var prefix = rangeMatch[1];
      var startStr = rangeMatch[2];
      var endStr = rangeMatch[4];
      var startNum = parseInt(startStr, 10);
      var endNum = parseInt(endStr, 10);
      if (!isNaN(startNum) && !isNaN(endNum) && startNum <= endNum && (endNum - startNum) <= 500) {
        var width = Math.max(startStr.length, endStr.length);
        for (var n = startNum; n <= endNum; n++) {
          results.push(prefix + padLeft_(n, width));
        }
        continue;
      }
    }

    // Si hay varios códigos de rack separados por espacio (ej. "A1-01 A1-02 A1-10")
    if (token.indexOf(' ') !== -1) {
      var words = token.split(/\s+/);
      var allRackCodes = words.length > 1;
      for (var w = 0; w < words.length; w++) {
        if (!/^[A-Z]+\d+[-_][A-Z0-9]+$/.test(words[w])) {
          allRackCodes = false;
          break;
        }
      }
      if (allRackCodes) {
        for (var w2 = 0; w2 < words.length; w2++) {
          results.push(words[w2]);
        }
        continue;
      }
    }

    results.push(token);
  }

  return results;
}

/**
 * Devuelve la lista de ZONAS únicas (agrupadas por NOMBRE_ZONA: ARMADO, EMBARQUES, PASILLO 01...)
 * para los botones de Mover Tarima y filtros del Dashboard.
 */
function getUniqueZones_(ss, onlyActive) {
  var rows = getZonesList_(ss, onlyActive);
  var map = {};
  var order = [];

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var zonaKey = row.nombreZona || row.idZona;
    if (!zonaKey) continue;
    if (!map[zonaKey]) {
      map[zonaKey] = {
        idZona: zonaKey,
        nombreZona: zonaKey,
        codigoIdZona: row.idZona || '',
        codigosIdZona: [],
        ubicaciones: [],
        estatus: row.estatus
      };
      order.push(zonaKey);
    }
    if (row.idZona && map[zonaKey].codigosIdZona.indexOf(row.idZona) === -1) {
      map[zonaKey].codigosIdZona.push(row.idZona);
    }
    var locs = row.ubicacionesRow || [];
    for (var j = 0; j < locs.length; j++) {
      if (map[zonaKey].ubicaciones.indexOf(locs[j]) === -1) {
        map[zonaKey].ubicaciones.push(locs[j]);
      }
    }
    if (row.estatus === 'ACTIVO') {
      map[zonaKey].estatus = 'ACTIVO';
    }
  }

  return order.map(function(k) {
    var z = map[k];
    // Si una zona tiene un solo ID_ZONA (ej. Z-01) lo exponemos directo; si tiene varios, los resumimos
    z.codigoIdZona = z.codigosIdZona.length === 1
      ? z.codigosIdZona[0]
      : (z.codigosIdZona.length > 1 ? z.codigosIdZona[0] : '');
    return z;
  });
}

function resolveIdZonaForPallet_(zoneRows, zonaActual, ubicacionActual) {
  var zTarget = String(zonaActual || '').trim().toUpperCase();
  var uTarget = String(ubicacionActual || '').trim().toUpperCase().replace(/\s+/g, '');

  // 1. Si coincide la ubicación y la zona actual, devolver el ID_ZONA exacto de esa fila
  if (uTarget) {
    for (var i = 0; i < zoneRows.length; i++) {
      var r = zoneRows[i];
      if (zTarget && r.nombreZona !== zTarget) continue;
      var locs = r.ubicacionesRow || [];
      for (var j = 0; j < locs.length; j++) {
        if (locs[j].replace(/\s+/g, '') === uTarget) {
          return r.idZona || '';
        }
      }
    }
  }

  // 2. Si la tarima se movió a otra zona, devolver el ID_ZONA correspondiente a su ZONA_ACTUAL
  if (zTarget) {
    for (var k = 0; k < zoneRows.length; k++) {
      if (zoneRows[k].nombreZona === zTarget || zoneRows[k].idZona === zTarget) {
        return zoneRows[k].idZona || '';
      }
    }
  }
  return '';
}

/**
 * Devuelve el catálogo plano de ubicaciones activas (ubicacion -> zona padre NOMBRE_ZONA)
 * para captura y autocompletado al crear tarimas.
 */
function getActiveLocations_(ss) {
  var rows = getZonesList_(ss, true);
  var seen = {};
  var list = [];

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var zonaPadre = r.nombreZona || r.idZona;
    var locs = r.ubicacionesRow || [];
    for (var j = 0; j < locs.length; j++) {
      var locCode = locs[j];
      if (!locCode || seen[locCode]) continue;
      seen[locCode] = true;
      list.push({
        ubicacion: locCode,
        zona: zonaPadre,
        descripcion: r.descripcion
      });
    }
  }
  return list;
}

function findLocationByUbicacion_(ss, ubicacion) {
  var target = sanitizeText_(ubicacion, 100).toUpperCase().replace(/\s+/g, '');
  if (!target) return null;
  var rows = getZonesList_(ss, false);
  for (var i = 0; i < rows.length; i++) {
    var locs = rows[i].ubicacionesRow || [];
    for (var j = 0; j < locs.length; j++) {
      if (locs[j].replace(/\s+/g, '') === target) {
        return {
          rowIndex: rows[i].rowIndex,
          zona: rows[i].nombreZona || rows[i].idZona,
          ubicacion: locs[j],
          idZona: rows[i].nombreZona || rows[i].idZona,
          nombreZona: locs[j],
          descripcion: rows[i].descripcion,
          estatus: rows[i].estatus
        };
      }
    }
  }
  return null;
}

function findZoneByIdZona_(ss, zonaDestino) {
  var target = sanitizeText_(zonaDestino, 100).toUpperCase();
  if (!target) return null;
  var rows = getZonesList_(ss, false);
  var foundAny = null;
  for (var i = 0; i < rows.length; i++) {
    var zNombre = rows[i].nombreZona || rows[i].idZona;
    if (zNombre === target || rows[i].idZona === target) {
      if (rows[i].estatus === 'ACTIVO') {
        return { idZona: zNombre, nombreZona: zNombre, estatus: 'ACTIVO' };
      }
      foundAny = { idZona: zNombre, nombreZona: zNombre, estatus: rows[i].estatus };
    }
  }
  return foundAny;
}

function handleCreateZone_(ss, session, payload) {
  var idZona = sanitizeText_(payload.idZona, 80).toUpperCase();
  var nombreZona = sanitizeText_(payload.nombreZona, 80).toUpperCase();
  var descripcion = sanitizeText_(payload.descripcion, 200);
  var estatus = sanitizeText_(payload.estatus || 'ACTIVO', 20).toUpperCase();

  if (!idZona || idZona.length < 2) {
    throw createAppError_('VALIDATION_ERROR', 'La zona (ID_ZONA) es obligatoria.');
  }
  if (!nombreZona || nombreZona.length < 2) {
    throw createAppError_('VALIDATION_ERROR', 'La ubicación (NOMBRE_ZONA, ej. A2-11) es obligatoria.');
  }
  if (VALID_ESTATUS.indexOf(estatus) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Estatus de zona inválido.');
  }

  return withLock_(function() {
    var zones = getZonesList_(ss, false);
    for (var i = 0; i < zones.length; i++) {
      if (zones[i].nombreZona === nombreZona) {
        throw createAppError_('DUPLICATE_ZONE', 'Ya existe la ubicación "' + nombreZona + '" en el catálogo (Zona: ' + zones[i].idZona + ').');
      }
    }

    var sheet = ss.getSheetByName(SHEET_NAMES.ZONAS);
    appendObjectRow_(sheet, {
      ID_ZONA: idZona,
      NOMBRE_ZONA: nombreZona,
      DESCRIPCION: descripcion,
      ESTATUS: estatus
    });

    return {
      ok: true,
      message: 'Ubicación "' + nombreZona + '" agregada en zona "' + idZona + '".',
      zone: {
        idZona: idZona,
        nombreZona: nombreZona,
        descripcion: descripcion,
        estatus: estatus
      }
    };
  });
}

function handleUpdateZone_(ss, session, payload) {
  var rowIndex = Number(payload.rowIndex);
  var idZona = sanitizeText_(payload.idZona, 80).toUpperCase();
  var nombreZona = sanitizeText_(payload.nombreZona, 80).toUpperCase();
  var descripcion = sanitizeText_(payload.descripcion, 200);
  var estatus = sanitizeText_(payload.estatus, 20).toUpperCase();

  if (!idZona || !nombreZona) {
    throw createAppError_('VALIDATION_ERROR', 'Zona (ID_ZONA) y ubicación (NOMBRE_ZONA) son obligatorios.');
  }
  if (VALID_ESTATUS.indexOf(estatus) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Estatus inválido.');
  }

  return withLock_(function() {
    var zones = getZonesList_(ss, false);
    var target = null;
    for (var i = 0; i < zones.length; i++) {
      if ((rowIndex && zones[i].rowIndex === rowIndex) || (!rowIndex && zones[i].nombreZona === nombreZona)) {
        target = zones[i];
      } else if (zones[i].nombreZona === nombreZona) {
        throw createAppError_('DUPLICATE_ZONE', 'Ya existe otra fila con la ubicación "' + nombreZona + '".');
      }
    }
    if (!target) {
      throw createAppError_('NOT_FOUND', 'Registro de zona/ubicación no encontrado.');
    }

    var sheet = ss.getSheetByName(SHEET_NAMES.ZONAS);
    updateObjectRow_(sheet, target.rowIndex, {
      ID_ZONA: idZona,
      NOMBRE_ZONA: nombreZona,
      DESCRIPCION: descripcion,
      ESTATUS: estatus
    });

    return {
      ok: true,
      message: 'Ubicación actualizada correctamente.',
      zone: {
        rowIndex: target.rowIndex,
        idZona: idZona,
        nombreZona: nombreZona,
        descripcion: descripcion,
        estatus: estatus
      }
    };
  });
}

function handleToggleZoneStatus_(ss, session, payload) {
  var rowIndex = Number(payload.rowIndex);
  var nombreZona = sanitizeText_(payload.nombreZona || payload.idZona, 80).toUpperCase();
  var estatus = sanitizeText_(payload.estatus, 20).toUpperCase();

  if ((!rowIndex && !nombreZona) || VALID_ESTATUS.indexOf(estatus) === -1) {
    throw createAppError_('VALIDATION_ERROR', 'Parámetros inválidos.');
  }

  return withLock_(function() {
    var zones = getZonesList_(ss, false);
    var target = null;
    for (var i = 0; i < zones.length; i++) {
      if ((rowIndex && zones[i].rowIndex === rowIndex) || (!rowIndex && zones[i].nombreZona === nombreZona)) {
        target = zones[i];
        break;
      }
    }
    if (!target) {
      throw createAppError_('NOT_FOUND', 'Ubicación/zona no encontrada.');
    }

    var sheet = ss.getSheetByName(SHEET_NAMES.ZONAS);
    updateObjectRow_(sheet, target.rowIndex, { ESTATUS: estatus });

    return {
      ok: true,
      message: 'Ubicación "' + target.nombreZona + '" (' + target.idZona + ') actualizada a ' + estatus + '.',
      rowIndex: target.rowIndex,
      estatus: estatus
    };
  });
}

/* ============================================================================
 * CONTROL DE TARIMAS
 * ============================================================================ */

/**
 * Extrae el ID de 8 dígitos desde un código escaneado de 14 dígitos.
 * Ejemplo: 00118452670001 -> posiciones 3 a 10 (substring(2, 10)) = 11845267.
 */
function extractPalletIdFromCode_(rawCode, require14Digits) {
  var cleaned = sanitizeText_(rawCode, 60).toUpperCase().replace(/\s+/g, '');
  if (!cleaned) {
    throw createAppError_('VALIDATION_ERROR', 'Escanea o captura el código de la tarima.');
  }
  if (/^\d{14}$/.test(cleaned)) {
    return {
      idTarima: cleaned.substring(2, 10),
      codigoOriginal: cleaned
    };
  }
  if (require14Digits) {
    throw createAppError_('VALIDATION_ERROR', 'El código escaneado debe tener exactamente 14 dígitos numéricos (ej. 00118452670001).');
  }
  return {
    idTarima: cleaned,
    codigoOriginal: ''
  };
}

function getAllPallets_(ss) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.TARIMAS);
  return rows.map(function(r) {
    return {
      rowIndex: r._rowIndex,
      idTarima: String(r.ID_TARIMA || '').trim().toUpperCase(),
      fechaCreacion: formatCellDateTime_(r.FECHA_CREACION),
      usuarioCreador: String(r.USUARIO_CREADOR || '').trim(),
      numeroEmpleadoCreador: normalizeEmployeeNumber_(r.NUMERO_EMPLEADO_CREADOR),
      zonaActual: String(r.ZONA_ACTUAL || '').trim().toUpperCase(),
      ubicacionActual: String(r.UBICACION_ACTUAL || '').trim().toUpperCase(),
      numeroTienda: String(r.NUMERO_TIENDA || '').trim(),
      codigoOriginal: String(r.CODIGO_ORIGINAL || '').trim(),
      estatus: String(r.ESTATUS || 'ACTIVA').trim().toUpperCase(),
      ultimoMovimiento: formatCellDateTime_(r.ULTIMO_MOVIMIENTO),
      tipoTarima: String(r.TIPO_TARIMA || 'ESTANDAR').trim().toUpperCase(),
      observaciones: String(r.OBSERVACIONES || '').trim()
    };
  }).filter(function(t) { return t.idTarima; });
}

function generateNextPalletId_(ss, cfg) {
  var prefix = sanitizeText_(cfg.PREFIJO_TARIMA || 'TAR', 10).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'TAR';
  var datePart = Utilities.formatDate(new Date(), cfg.TIMEZONE, 'yyyyMMdd');
  var base = prefix + '-' + datePart + '-';

  var pallets = getAllPallets_(ss);
  var maxSeq = 0;
  var existingSet = {};

  for (var i = 0; i < pallets.length; i++) {
    var id = pallets[i].idTarima;
    existingSet[id] = true;
    if (id.indexOf(base) === 0) {
      var suffix = id.substring(base.length);
      var num = parseInt(suffix, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  var candidate;
  do {
    maxSeq++;
    candidate = base + padLeft_(maxSeq, 4);
  } while (existingSet[candidate]);

  return candidate;
}

function handleCreatePallet_(ss, session, payload) {
  var codigoEscaneado = payload.codigoTarima || payload.customId || '';
  var extracted = extractPalletIdFromCode_(codigoEscaneado, true);
  var idTarima = extracted.idTarima;
  var codigoOriginal = extracted.codigoOriginal;

  var numeroTienda = sanitizeText_(payload.numeroTienda || '', 10).replace(/\s+/g, '');
  var ubicacion = sanitizeText_(payload.ubicacion || payload.ubicacionInicial || '', 80).toUpperCase();
  var tipoTarima = sanitizeText_(payload.tipoTarima || 'ESTANDAR', 40).toUpperCase();
  var observaciones = sanitizeText_(payload.observaciones, 250);
  var requestId = sanitizeText_(payload.requestId || '', 80);

  if (!isValidStoreNumber_(numeroTienda)) {
    throw createAppError_(
      'VALIDATION_ERROR',
      'Número de tienda inválido. Debe ser de 4 dígitos entre ' + STORE_NUM_MIN + ' y ' + STORE_NUM_MAX + ', o una de las tiendas autorizadas (' + EXTRA_VALID_STORES.join(', ') + ').'
    );
  }

  if (!ubicacion) {
    throw createAppError_('VALIDATION_ERROR', 'Captura o selecciona la ubicación donde se deja la tarima (ej. A2-11).');
  }

  return withLock_(function() {
    // Protección anti-duplicado por idempotencia de solicitud
    if (requestId) {
      var cached = CacheService.getScriptCache().get('REQ_PALLET_' + requestId);
      if (cached) {
        return JSON.parse(cached);
      }
    }

    var loc = findLocationByUbicacion_(ss, ubicacion);
    if (!loc) {
      var zSheet = ss.getSheetByName(SHEET_NAMES.ZONAS);
      var diag = '';
      if (zSheet && zSheet.getLastRow() >= 2) {
        var hdr = zSheet.getRange(1, 1, 1, zSheet.getLastColumn()).getDisplayValues()[0].join(' | ');
        var row2 = zSheet.getRange(2, 1, 1, zSheet.getLastColumn()).getDisplayValues()[0].join(' | ');
        diag = ' [Columnas: ' + hdr + ' || Ejemplo fila 2: ' + row2 + ']';
      }
      throw createAppError_(
        'INVALID_LOCATION',
        'La ubicación "' + ubicacion + '" no se encontró en la pestaña ZONAS.' + diag
      );
    }
    if (loc.estatus !== 'ACTIVO') {
      throw createAppError_('INACTIVE_LOCATION', 'La ubicación "' + ubicacion + '" se encuentra INACTIVA.');
    }

    var zonaPadre = loc.zona || loc.idZona || loc.nombreZona;
    var ubicacionFinal = loc.ubicacion || loc.nombreZona;
    var cfg = getConfigMap_(ss);
    var pallets = getAllPallets_(ss);

    for (var i = 0; i < pallets.length; i++) {
      if (pallets[i].idTarima === idTarima) {
        throw createAppError_('DUPLICATE_PALLET', 'Ya existe una tarima registrada con el identificador ' + idTarima + '.');
      }
    }

    var now = new Date();
    var nowStr = formatDateTime_(now, cfg.TIMEZONE);
    var usuarioCreadorLabel = session.nombre + ' (' + session.numeroEmpleado + ')';

    var sheet = ss.getSheetByName(SHEET_NAMES.TARIMAS);
    appendObjectRow_(sheet, {
      ID_TARIMA: idTarima,
      FECHA_CREACION: nowStr,
      USUARIO_CREADOR: usuarioCreadorLabel,
      ZONA_ACTUAL: zonaPadre,
      ESTATUS: 'ACTIVA',
      ULTIMO_MOVIMIENTO: nowStr,
      TIPO_TARIMA: tipoTarima,
      NUMERO_EMPLEADO_CREADOR: session.numeroEmpleado,
      OBSERVACIONES: observaciones,
      NUMERO_TIENDA: numeroTienda,
      UBICACION_ACTUAL: ubicacionFinal,
      CODIGO_ORIGINAL: codigoOriginal
    });

    var result = {
      ok: true,
      message: 'Tarima ' + idTarima + ' (Tienda ' + numeroTienda + ') registrada en ' + ubicacionFinal + ' (' + zonaPadre + ').',
      pallet: {
        idTarima: idTarima,
        codigoOriginal: codigoOriginal,
        numeroTienda: numeroTienda,
        ubicacionActual: ubicacionFinal,
        fechaCreacion: nowStr,
        usuarioCreador: usuarioCreadorLabel,
        numeroEmpleadoCreador: session.numeroEmpleado,
        zonaActual: zonaPadre,
        estatus: 'ACTIVA',
        ultimoMovimiento: nowStr,
        tipoTarima: tipoTarima,
        observaciones: observaciones
      }
    };

    if (requestId) {
      CacheService.getScriptCache().put('REQ_PALLET_' + requestId, JSON.stringify(result), 120);
    }

    return result;
  });
}

function handleGetPallet_(ss, session, payload) {
  var extracted = extractPalletIdFromCode_(payload.idTarima, false);
  var idTarima = extracted.idTarima;

  var pallets = getAllPallets_(ss);
  var pallet = null;
  for (var i = 0; i < pallets.length; i++) {
    if (pallets[i].idTarima === idTarima) {
      pallet = pallets[i];
      break;
    }
  }

  if (!pallet) {
    throw createAppError_('PALLET_NOT_FOUND', 'No se encontró la tarima "' + idTarima + '".');
  }

  var cfg = getConfigMap_(ss);
  var allMovs = getAllMovementsRaw_(ss);
  var history = allMovs.filter(function(m) {
    return m.idTarima === idTarima;
  });

  // Orden cronológico ascendente (del más antiguo al más reciente)
  history.sort(function(a, b) {
    return a.timestampMs - b.timestampMs;
  });

  // Calcular tiempo acumulado por zona (histórico + tiempo actual en zona vigente)
  var nowMs = new Date().getTime();
  var zoneTotals = {};

  for (var j = 0; j < history.length; j++) {
    var mov = history[j];
    var origin = mov.zonaOrigen;
    if (!zoneTotals[origin]) {
      zoneTotals[origin] = { zona: origin, minutos: 0, estancias: 0, esActual: false };
    }
    zoneTotals[origin].minutos = round1_(zoneTotals[origin].minutos + (Number(mov.tiempoEnZona) || 0));
    zoneTotals[origin].estancias += 1;
  }

  var refDateMs = parseDateTimeMs_(pallet.ultimoMovimiento || pallet.fechaCreacion, cfg.TIMEZONE);
  var currentDwellMin = refDateMs ? Math.max(0, round1_((nowMs - refDateMs) / 60000)) : 0;

  if (!zoneTotals[pallet.zonaActual]) {
    zoneTotals[pallet.zonaActual] = { zona: pallet.zonaActual, minutos: 0, estancias: 0, esActual: true };
  }
  zoneTotals[pallet.zonaActual].minutos = round1_(zoneTotals[pallet.zonaActual].minutos + currentDwellMin);
  zoneTotals[pallet.zonaActual].estancias += 1;
  zoneTotals[pallet.zonaActual].esActual = true;

  var tiempoPorZona = Object.keys(zoneTotals).map(function(k) {
    return zoneTotals[k];
  }).sort(function(a, b) {
    return b.minutos - a.minutos;
  });

  var zoneRows = getZonesList_(ss, false);
  var idZonaActual = resolveIdZonaForPallet_(zoneRows, pallet.zonaActual, pallet.ubicacionActual);

  return {
    ok: true,
    pallet: {
      idTarima: pallet.idTarima,
      codigoOriginal: pallet.codigoOriginal,
      numeroTienda: pallet.numeroTienda,
      ubicacionActual: pallet.ubicacionActual,
      idZonaActual: idZonaActual,
      fechaCreacion: pallet.fechaCreacion,
      usuarioCreador: pallet.usuarioCreador,
      numeroEmpleadoCreador: pallet.numeroEmpleadoCreador,
      zonaActual: pallet.zonaActual,
      estatus: pallet.estatus,
      ultimoMovimiento: pallet.ultimoMovimiento,
      tipoTarima: pallet.tipoTarima,
      observaciones: pallet.observaciones,
      tiempoEnZonaActualMin: currentDwellMin,
      totalMovimientos: history.length
    },
    history: history.map(stripInternalFields_),
    tiempoPorZona: tiempoPorZona
  };
}

function handleListRecentPallets_(ss, session, payload) {
  var search = sanitizeText_(payload.search || '', 60).toUpperCase();
  var zona = sanitizeText_(payload.zona || '', 80).toUpperCase();
  var limit = Math.min(200, Math.max(10, Number(payload.limit) || 50));

  var cfg = getConfigMap_(ss);
  var nowMs = new Date().getTime();
  var pallets = getAllPallets_(ss);
  var zoneRows = getZonesList_(ss, false);

  var filtered = pallets.filter(function(p) {
    if (zona && p.zonaActual !== zona) return false;
    if (search) {
      var hay = (p.idTarima + ' ' + p.numeroTienda + ' ' + p.ubicacionActual + ' ' + p.zonaActual + ' ' + p.usuarioCreador + ' ' + p.tipoTarima).toUpperCase();
      if (hay.indexOf(search) === -1) return false;
    }
    return true;
  });

  filtered.sort(function(a, b) {
    var ma = parseDateTimeMs_(a.ultimoMovimiento || a.fechaCreacion, cfg.TIMEZONE) || 0;
    var mb = parseDateTimeMs_(b.ultimoMovimiento || b.fechaCreacion, cfg.TIMEZONE) || 0;
    return mb - ma;
  });

  var items = filtered.slice(0, limit).map(function(p) {
    var refMs = parseDateTimeMs_(p.ultimoMovimiento || p.fechaCreacion, cfg.TIMEZONE);
    return {
      idTarima: p.idTarima,
      numeroTienda: p.numeroTienda,
      ubicacionActual: p.ubicacionActual,
      idZonaActual: resolveIdZonaForPallet_(zoneRows, p.zonaActual, p.ubicacionActual),
      fechaCreacion: p.fechaCreacion,
      usuarioCreador: p.usuarioCreador,
      zonaActual: p.zonaActual,
      estatus: p.estatus,
      ultimoMovimiento: p.ultimoMovimiento,
      tipoTarima: p.tipoTarima,
      tiempoEnZonaActualMin: refMs ? Math.max(0, round1_((nowMs - refMs) / 60000)) : 0
    };
  });

  return {
    ok: true,
    total: filtered.length,
    pallets: items
  };
}

/* ============================================================================
 * REGISTRO INALTERABLE DE MOVIMIENTOS
 * ============================================================================ */

function getAllMovementsRaw_(ss) {
  var cfg = getConfigMap_(ss);
  var rows = readSheetObjects_(ss, SHEET_NAMES.MOVIMIENTOS);
  return rows.map(function(r) {
    var fechaHora = formatCellDateTime_(r.FECHA_HORA);
    var fecha = formatCellDate_(r.FECHA) || (fechaHora ? fechaHora.substring(0, 10) : '');
    var hora = formatCellTime_(r.HORA) || (fechaHora && fechaHora.length >= 19 ? fechaHora.substring(11, 19) : '');
    if (!fechaHora && fecha) {
      fechaHora = fecha + ' ' + (hora || '00:00:00');
    }
    return {
      idMovimiento: String(r.ID_MOVIMIENTO || '').trim(),
      idTarima: String(r.ID_TARIMA || '').trim().toUpperCase(),
      fecha: fecha,
      hora: hora,
      fechaHora: fechaHora,
      numeroEmpleado: normalizeEmployeeNumber_(r.NUMERO_EMPLEADO),
      nombreUsuario: String(r.NOMBRE_USUARIO || '').trim(),
      zonaOrigen: String(r.ZONA_ORIGEN || '').trim().toUpperCase(),
      zonaDestino: String(r.ZONA_DESTINO || '').trim().toUpperCase(),
      ubicacionOrigen: String(r.UBICACION_ORIGEN || '').trim().toUpperCase(),
      ubicacionDestino: String(r.UBICACION_DESTINO || '').trim().toUpperCase(),
      tiempoEnZona: parseNumeric_(r.TIEMPO_EN_ZONA),
      observaciones: String(r.OBSERVACIONES || '').trim(),
      turno: String(r.TURNO || '').trim().toUpperCase(),
      timestampMs: parseDateTimeMs_(fechaHora, cfg.TIMEZONE) || 0
    };
  }).filter(function(m) { return m.idMovimiento && m.idTarima; });
}

function handleRegisterMovement_(ss, session, payload) {
  var extracted = extractPalletIdFromCode_(payload.idTarima, false);
  var idTarima = extracted.idTarima;
  var ubicacionDestinoRaw = sanitizeText_(payload.ubicacionDestino || '', 80).toUpperCase();
  var zonaDestinoId = sanitizeText_(payload.zonaDestino || '', 80).toUpperCase();
  var observaciones = sanitizeText_(payload.observaciones, 250);
  var requestId = sanitizeText_(payload.requestId || '', 80);

  if (!idTarima) {
    throw createAppError_('VALIDATION_ERROR', 'Escanea o ingresa el código de la tarima.');
  }
  if (!ubicacionDestinoRaw && !zonaDestinoId) {
    throw createAppError_('VALIDATION_ERROR', 'Escanea la nueva ubicación (ej. A1-01) o selecciona la zona destino.');
  }

  return withLock_(function() {
    var cache = CacheService.getScriptCache();

    // 1. Idempotencia por requestId (evita duplicados por reintentos o doble clic)
    if (requestId) {
      var prevResp = cache.get('REQ_MOV_' + requestId);
      if (prevResp) {
        return JSON.parse(prevResp);
      }
    }

    // 2. Revalidar usuario activo dentro del lock
    var liveUser = findUserByEmployeeNumber_(ss, session.numeroEmpleado);
    if (!liveUser || liveUser.estatus !== 'ACTIVO') {
      throw createAppError_('USER_INACTIVE', 'El usuario está INACTIVO y no puede registrar movimientos.');
    }

    // 3. Validar existencia de tarima
    var pallets = getAllPallets_(ss);
    var pallet = null;
    for (var i = 0; i < pallets.length; i++) {
      if (pallets[i].idTarima === idTarima) {
        pallet = pallets[i];
        break;
      }
    }
    if (!pallet) {
      throw createAppError_('PALLET_NOT_FOUND', 'La tarima "' + idTarima + '" no existe en el sistema.');
    }

    // 4. Resolver destino por Ubicación escaneada (prioridad) o por Zona seleccionada
    var destZoneName = '';
    var ubicacionDestinoFinal = '';

    if (ubicacionDestinoRaw) {
      var destLoc = findLocationByUbicacion_(ss, ubicacionDestinoRaw);
      if (!destLoc) {
        throw createAppError_('INVALID_LOCATION', 'La ubicación destino "' + ubicacionDestinoRaw + '" no existe en la pestaña ZONAS.');
      }
      if (destLoc.estatus !== 'ACTIVO') {
        throw createAppError_('INACTIVE_LOCATION', 'No se permiten movimientos hacia la ubicación inactiva "' + ubicacionDestinoRaw + '".');
      }
      destZoneName = destLoc.zona || destLoc.idZona;
      ubicacionDestinoFinal = destLoc.ubicacion || ubicacionDestinoRaw;
    } else {
      var destZone = findZoneByIdZona_(ss, zonaDestinoId);
      if (!destZone) {
        throw createAppError_('INVALID_ZONE', 'La zona destino "' + zonaDestinoId + '" no existe en el catálogo.');
      }
      if (destZone.estatus !== 'ACTIVO') {
        throw createAppError_('INACTIVE_ZONE', 'No se permiten movimientos hacia la zona inactiva "' + destZone.idZona + '".');
      }
      destZoneName = destZone.idZona;
      ubicacionDestinoFinal = destZone.idZona;
    }

    // 5. No permitir movimientos hacia la misma ubicación / zona sin cambio real
    var zonaOrigen = pallet.zonaActual;
    var ubicacionOrigen = pallet.ubicacionActual || zonaOrigen;
    var sameZone = zonaOrigen === destZoneName;
    var sameLocation = ubicacionOrigen.replace(/\s+/g, '') === ubicacionDestinoFinal.replace(/\s+/g, '');

    if (ubicacionDestinoRaw) {
      if (sameZone && sameLocation) {
        throw createAppError_('SAME_ZONE', 'La tarima ' + idTarima + ' ya se encuentra en la ubicación "' + ubicacionDestinoFinal + '" (' + zonaOrigen + ').');
      }
    } else if (sameZone) {
      throw createAppError_('SAME_ZONE', 'La tarima ' + idTarima + ' ya se encuentra en "' + zonaOrigen + '". Selecciona una zona o ubicación diferente.');
    }

    // 6. Ventana anti-duplicado adicional por tarima
    var cfg = getConfigMap_(ss);
    var antiDupSec = Math.max(3, Number(cfg.VENTANA_ANTIDUPLICADO_SEG) || 10);
    var recentKey = 'LAST_MOV_' + idTarima;
    var recentRaw = cache.get(recentKey);
    if (recentRaw) {
      var recentInfo = JSON.parse(recentRaw);
      var elapsedSec = (new Date().getTime() - recentInfo.ts) / 1000;
      if (elapsedSec < antiDupSec && recentInfo.dest === destZoneName && recentInfo.loc === ubicacionDestinoFinal) {
        throw createAppError_('DUPLICATE_MOVEMENT', 'Movimiento duplicado detectado. Esta tarima acaba de moverse.');
      }
    }

    // 7. Calcular hora del servidor, turno y tiempo en zona anterior
    var now = new Date();
    var tz = cfg.TIMEZONE;
    var fechaStr = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
    var horaStr = Utilities.formatDate(now, tz, 'HH:mm:ss');
    var fechaHoraStr = fechaStr + ' ' + horaStr;
    var turno = determineShift_(now, cfg);

    var prevTsMs = parseDateTimeMs_(pallet.ultimoMovimiento || pallet.fechaCreacion, tz);
    var tiempoEnZonaMin = prevTsMs ? Math.max(0, round1_((now.getTime() - prevTsMs) / 60000)) : 0;

    // 8. Generar ID único de movimiento
    var idMovimiento = 'MOV-' + Utilities.formatDate(now, tz, 'yyyyMMddHHmmss') + '-' + Utilities.getUuid().substring(0, 6).toUpperCase();

    // 9. Insertar registro INALTERABLE al final de MOVIMIENTOS (nunca sobrescribir)
    var movSheet = ss.getSheetByName(SHEET_NAMES.MOVIMIENTOS);
    appendObjectRow_(movSheet, {
      ID_MOVIMIENTO: idMovimiento,
      ID_TARIMA: idTarima,
      FECHA: fechaStr,
      HORA: horaStr,
      FECHA_HORA: fechaHoraStr,
      NUMERO_EMPLEADO: liveUser.numeroEmpleado,
      NOMBRE_USUARIO: liveUser.nombre,
      ZONA_ORIGEN: zonaOrigen,
      ZONA_DESTINO: destZoneName,
      TIEMPO_EN_ZONA: tiempoEnZonaMin,
      OBSERVACIONES: observaciones,
      TURNO: turno,
      UBICACION_ORIGEN: ubicacionOrigen,
      UBICACION_DESTINO: ubicacionDestinoFinal
    });

    // 10. Actualizar zona actual, ubicación actual y último movimiento en TARIMAS
    var tarimasSheet = ss.getSheetByName(SHEET_NAMES.TARIMAS);
    updateObjectRow_(tarimasSheet, pallet.rowIndex, {
      ZONA_ACTUAL: destZoneName,
      UBICACION_ACTUAL: ubicacionDestinoFinal,
      ULTIMO_MOVIMIENTO: fechaHoraStr
    });

    SpreadsheetApp.flush();

    cache.put(recentKey, JSON.stringify({
      ts: now.getTime(),
      dest: destZoneName,
      loc: ubicacionDestinoFinal,
      user: liveUser.numeroEmpleado
    }), Math.max(30, antiDupSec * 2));

    var zoneRows = getZonesList_(ss, false);
    var newIdZona = resolveIdZonaForPallet_(zoneRows, destZoneName, ubicacionDestinoFinal);

    var response = {
      ok: true,
      message: 'Tarima ' + idTarima + ' movida a ' + ubicacionDestinoFinal + ' (' + destZoneName + ').',
      movement: {
        idMovimiento: idMovimiento,
        idTarima: idTarima,
        fecha: fechaStr,
        hora: horaStr,
        fechaHora: fechaHoraStr,
        numeroEmpleado: liveUser.numeroEmpleado,
        nombreUsuario: liveUser.nombre,
        zonaOrigen: zonaOrigen,
        zonaDestino: destZoneName,
        ubicacionOrigen: ubicacionOrigen,
        ubicacionDestino: ubicacionDestinoFinal,
        tiempoEnZona: tiempoEnZonaMin,
        observaciones: observaciones,
        turno: turno
      },
      pallet: {
        idTarima: pallet.idTarima,
        numeroTienda: pallet.numeroTienda,
        ubicacionActual: ubicacionDestinoFinal,
        idZonaActual: newIdZona,
        fechaCreacion: pallet.fechaCreacion,
        usuarioCreador: pallet.usuarioCreador,
        zonaActual: destZoneName,
        estatus: pallet.estatus,
        ultimoMovimiento: fechaHoraStr,
        tipoTarima: pallet.tipoTarima
      }
    };

    if (requestId) {
      cache.put('REQ_MOV_' + requestId, JSON.stringify(response), 120);
    }

    return response;
  });
}

/* ============================================================================
 * ACTIVIDAD DEL OPERADOR Y CONSULTA GLOBAL DE MOVIMIENTOS
 * ============================================================================ */

function handleGetMyActivity_(ss, session, payload) {
  var fechaInicio = sanitizeText_(payload.fechaInicio || '', 15);
  var fechaFin = sanitizeText_(payload.fechaFin || '', 15);
  var limit = Math.min(300, Math.max(10, Number(payload.limit) || 100));

  var cfg = getConfigMap_(ss);
  var todayStr = Utilities.formatDate(new Date(), cfg.TIMEZONE, 'yyyy-MM-dd');

  var allMovs = getAllMovementsRaw_(ss);
  var myMovs = allMovs.filter(function(m) {
    if (m.numeroEmpleado !== session.numeroEmpleado) return false;
    if (fechaInicio && m.fecha < fechaInicio) return false;
    if (fechaFin && m.fecha > fechaFin) return false;
    return true;
  });

  myMovs.sort(function(a, b) { return b.timestampMs - a.timestampMs; });

  var movsHoy = allMovs.filter(function(m) {
    return m.numeroEmpleado === session.numeroEmpleado && m.fecha === todayStr;
  }).length;

  var pallets = getAllPallets_(ss);
  var myPalletsHoy = pallets.filter(function(p) {
    var createdByMe = p.numeroEmpleadoCreador === session.numeroEmpleado ||
      p.usuarioCreador.indexOf('(' + session.numeroEmpleado + ')') !== -1;
    return createdByMe && p.fechaCreacion.substring(0, 10) === todayStr;
  }).length;

  return {
    ok: true,
    summary: {
      movimientosHoy: movsHoy,
      tarimasCreadasHoy: myPalletsHoy,
      totalFiltrado: myMovs.length,
      turnoActual: determineShift_(new Date(), cfg)
    },
    movements: myMovs.slice(0, limit).map(stripInternalFields_)
  };
}

function handleGetAllMovements_(ss, payload) {
  var allMovs = getAllMovementsRaw_(ss);
  var filtered = filterMovements_(allMovs, payload || {});
  var limit = Math.min(2000, Math.max(10, Number(payload && payload.limit) || 500));

  filtered.sort(function(a, b) { return b.timestampMs - a.timestampMs; });

  return {
    ok: true,
    total: filtered.length,
    movements: filtered.slice(0, limit).map(stripInternalFields_)
  };
}

function filterMovements_(movements, filters) {
  var fechaInicio = sanitizeText_(filters.fechaInicio || '', 15);
  var fechaFin = sanitizeText_(filters.fechaFin || '', 15);
  var usuario = sanitizeText_(filters.usuario || '', 120).toUpperCase();
  var numeroEmpleado = normalizeEmployeeNumber_(filters.numeroEmpleado || '');
  var zonaOrigen = sanitizeText_(filters.zonaOrigen || '', 80).toUpperCase();
  var zonaDestino = sanitizeText_(filters.zonaDestino || '', 80).toUpperCase();
  var turno = sanitizeText_(filters.turno || '', 30).toUpperCase();
  var idTarima = sanitizeText_(filters.idTarima || '', 50).toUpperCase();
  var numeroTienda = sanitizeText_(filters.numeroTienda || '', 10).replace(/\s+/g, '');

  return movements.filter(function(m) {
    // Solo considerar movimientos válidos (cambio de zona o cambio de ubicación específica)
    var validMove = m.zonaOrigen && m.zonaDestino && (
      m.zonaOrigen !== m.zonaDestino ||
      (m.ubicacionOrigen && m.ubicacionDestino && m.ubicacionOrigen !== m.ubicacionDestino)
    );
    if (!validMove) return false;
    if (fechaInicio && m.fecha < fechaInicio) return false;
    if (fechaFin && m.fecha > fechaFin) return false;
    if (usuario && m.nombreUsuario.toUpperCase().indexOf(usuario) === -1) return false;
    if (numeroEmpleado && m.numeroEmpleado !== numeroEmpleado) return false;
    if (zonaOrigen && m.zonaOrigen !== zonaOrigen) return false;
    if (zonaDestino && m.zonaDestino !== zonaDestino) return false;
    if (turno && m.turno !== turno) return false;
    if (idTarima && m.idTarima.indexOf(idTarima) === -1) return false;
    if (numeroTienda && String(m.numeroTienda || '').trim() !== numeroTienda) return false;
    return true;
  });
}

/* ============================================================================
 * DASHBOARD DE PRODUCTIVIDAD (EXCLUSIVO ADMINISTRADOR)
 * ============================================================================ */

function handleGetDashboard_(ss, filters) {
  filters = filters || {};
  var cfg = getConfigMap_(ss);
  var nowMs = new Date().getTime();

  var allPallets = getAllPallets_(ss);
  var allMovsRaw = getAllMovementsRaw_(ss);
  var allUsers = getAllUsers_(ss);

  // Mapa de tarima -> tienda y catálogo de tiendas existentes
  var palletStoreMap = {};
  var storesSet = {};
  for (var pIdx = 0; pIdx < allPallets.length; pIdx++) {
    var pt = allPallets[pIdx];
    palletStoreMap[pt.idTarima] = pt.numeroTienda || '';
    if (pt.numeroTienda) {
      storesSet[pt.numeroTienda] = true;
    }
  }
  var allStoresCatalog = Object.keys(storesSet).sort();

  var filtroTienda = sanitizeText_(filters.numeroTienda || '', 10).replace(/\s+/g, '');

  // Eliminar posibles duplicados por ID_MOVIMIENTO, enriquecer con tienda y validar movimientos reales
  var seenMovIds = {};
  var validAllMovs = [];
  for (var i = 0; i < allMovsRaw.length; i++) {
    var m = allMovsRaw[i];
    var isRealMove = m.zonaOrigen && m.zonaDestino && (
      m.zonaOrigen !== m.zonaDestino ||
      (m.ubicacionOrigen && m.ubicacionDestino && m.ubicacionOrigen !== m.ubicacionDestino)
    );
    if (!seenMovIds[m.idMovimiento] && isRealMove) {
      seenMovIds[m.idMovimiento] = true;
      m.numeroTienda = palletStoreMap[m.idTarima] || '';
      validAllMovs.push(m);
    }
  }

  var filteredMovs = filterMovements_(validAllMovs, filters);

  // Ámbito de tarimas (filtradas por tienda si se eligió una tienda)
  var scopedPallets = filtroTienda
    ? allPallets.filter(function(p) { return p.numeroTienda === filtroTienda; })
    : allPallets;

  // Tarimas creadas dentro del periodo filtrado
  var fechaInicio = sanitizeText_(filters.fechaInicio || '', 15);
  var fechaFin = sanitizeText_(filters.fechaFin || '', 15);
  var palletsInPeriod = scopedPallets.filter(function(p) {
    var d = p.fechaCreacion ? p.fechaCreacion.substring(0, 10) : '';
    if (fechaInicio && d < fechaInicio) return false;
    if (fechaFin && d > fechaFin) return false;
    return true;
  });

  // Mapa de tarimas que han tenido al menos un movimiento en todo el historial
  var palletsWithMovesSet = {};
  for (var k = 0; k < validAllMovs.length; k++) {
    palletsWithMovesSet[validAllMovs[k].idTarima] = true;
  }

  var stagnantPallets = scopedPallets.filter(function(p) {
    return !palletsWithMovesSet[p.idTarima];
  });

  // 1. Movimientos por colaborador + ranking de productividad
  var colabMap = {};
  var zoneFlowMap = {};
  var zoneDwellMap = {};
  var hourMap = {};
  var dayMap = {};
  var shiftMap = { MATUTINO: 0, VESPERTINO: 0, NOCTURNO: 0 };
  var activeHourKeys = {};

  for (var h = 0; h < 24; h++) {
    hourMap[padLeft_(h, 2) + ':00'] = 0;
  }

  for (var j = 0; j < filteredMovs.length; j++) {
    var mov = filteredMovs[j];

    // Por colaborador
    var empKey = mov.numeroEmpleado || mov.nombreUsuario;
    if (!colabMap[empKey]) {
      colabMap[empKey] = {
        numeroEmpleado: mov.numeroEmpleado,
        nombreUsuario: mov.nombreUsuario,
        movimientos: 0,
        tarimasUnicasSet: {},
        horasActivasSet: {},
        turnosSet: {},
        ultimoMovimiento: mov.fechaHora
      };
    }
    var col = colabMap[empKey];
    col.movimientos += 1;
    col.tarimasUnicasSet[mov.idTarima] = true;
    var hourSlot = mov.fecha + ' ' + (mov.hora ? mov.hora.substring(0, 2) : '00');
    col.horasActivasSet[hourSlot] = true;
    if (mov.turno) col.turnosSet[mov.turno] = true;
    if (mov.fechaHora > col.ultimoMovimiento) col.ultimoMovimiento = mov.fechaHora;

    // Por zona (entradas, salidas y flujo total)
    if (!zoneFlowMap[mov.zonaOrigen]) {
      zoneFlowMap[mov.zonaOrigen] = { zona: mov.zonaOrigen, salidas: 0, entradas: 0, flujoTotal: 0 };
    }
    if (!zoneFlowMap[mov.zonaDestino]) {
      zoneFlowMap[mov.zonaDestino] = { zona: mov.zonaDestino, salidas: 0, entradas: 0, flujoTotal: 0 };
    }
    zoneFlowMap[mov.zonaOrigen].salidas += 1;
    zoneFlowMap[mov.zonaOrigen].flujoTotal += 1;
    zoneFlowMap[mov.zonaDestino].entradas += 1;
    zoneFlowMap[mov.zonaDestino].flujoTotal += 1;

    // Permanencia promedio por zona (tiempo que la tarima permaneció en zonaOrigen)
    if (!zoneDwellMap[mov.zonaOrigen]) {
      zoneDwellMap[mov.zonaOrigen] = { zona: mov.zonaOrigen, totalMin: 0, count: 0 };
    }
    zoneDwellMap[mov.zonaOrigen].totalMin += (Number(mov.tiempoEnZona) || 0);
    zoneDwellMap[mov.zonaOrigen].count += 1;

    // Por hora del día y por día
    var hh = mov.hora ? mov.hora.substring(0, 2) : '00';
    var hourLabel = hh + ':00';
    if (hourMap[hourLabel] !== undefined) {
      hourMap[hourLabel] += 1;
    }
    activeHourKeys[hourSlot] = true;

    if (mov.fecha) {
      dayMap[mov.fecha] = (dayMap[mov.fecha] || 0) + 1;
    }

    // Por turno
    var sh = mov.turno || 'OTRO';
    shiftMap[sh] = (shiftMap[sh] || 0) + 1;
  }

  var totalMovimientos = filteredMovs.length;
  var totalActiveHours = Object.keys(activeHourKeys).length;
  var movimientosPorHoraPromedio = totalActiveHours > 0 ? round1_(totalMovimientos / totalActiveHours) : 0;

  var rankingOperadores = Object.keys(colabMap).map(function(k) {
    var c = colabMap[k];
    var horasActivas = Math.max(1, Object.keys(c.horasActivasSet).length);
    return {
      numeroEmpleado: c.numeroEmpleado,
      nombreUsuario: c.nombreUsuario,
      movimientos: c.movimientos,
      tarimasUnicas: Object.keys(c.tarimasUnicasSet).length,
      horasActivas: horasActivas,
      movimientosPorHora: round1_(c.movimientos / horasActivas),
      porcentajeTotal: totalMovimientos > 0 ? round1_((c.movimientos / totalMovimientos) * 100) : 0,
      turnos: Object.keys(c.turnosSet).join(', '),
      ultimoMovimiento: c.ultimoMovimiento
    };
  }).sort(function(a, b) {
    return b.movimientos - a.movimientos;
  });

  var promedioMovimientosPorColaborador = rankingOperadores.length > 0
    ? round1_(totalMovimientos / rankingOperadores.length)
    : 0;

  var flujoPorZona = Object.keys(zoneFlowMap).map(function(k) {
    return zoneFlowMap[k];
  }).sort(function(a, b) {
    return b.flujoTotal - a.flujoTotal;
  });

  var permanenciaPorZona = Object.keys(zoneDwellMap).map(function(k) {
    var z = zoneDwellMap[k];
    return {
      zona: z.zona,
      promedioMin: z.count > 0 ? round1_(z.totalMin / z.count) : 0,
      muestras: z.count
    };
  }).sort(function(a, b) {
    return b.promedioMin - a.promedioMin;
  });

  var totalDwellAll = 0;
  for (var d = 0; d < filteredMovs.length; d++) {
    totalDwellAll += (Number(filteredMovs[d].tiempoEnZona) || 0);
  }
  var tiempoPromedioGeneralMin = totalMovimientos > 0 ? round1_(totalDwellAll / totalMovimientos) : 0;

  // Distribución actual de tarimas por zona + top tarimas con mayor tiempo de permanencia actual
  var tarimasPorZonaMap = {};
  var tarimasConPermanencia = scopedPallets.map(function(p) {
    tarimasPorZonaMap[p.zonaActual] = (tarimasPorZonaMap[p.zonaActual] || 0) + 1;
    var refMs = parseDateTimeMs_(p.ultimoMovimiento || p.fechaCreacion, cfg.TIMEZONE);
    var permanenciaMin = refMs ? Math.max(0, round1_((nowMs - refMs) / 60000)) : 0;
    return {
      idTarima: p.idTarima,
      numeroTienda: p.numeroTienda,
      zonaActual: p.zonaActual,
      ubicacionActual: p.ubicacionActual,
      tipoTarima: p.tipoTarima,
      estatus: p.estatus,
      usuarioCreador: p.usuarioCreador,
      fechaCreacion: p.fechaCreacion,
      ultimoMovimiento: p.ultimoMovimiento,
      permanenciaActualMin: permanenciaMin,
      sinMovimientos: !palletsWithMovesSet[p.idTarima]
    };
  });

  tarimasConPermanencia.sort(function(a, b) {
    return b.permanenciaActualMin - a.permanenciaActualMin;
  });

  var tarimasPorZona = Object.keys(tarimasPorZonaMap).map(function(z) {
    return { zona: z, cantidad: tarimasPorZonaMap[z] };
  }).sort(function(a, b) {
    return b.cantidad - a.cantidad;
  });

  var movimientosPorHoraSerie = Object.keys(hourMap).map(function(hLabel) {
    return { hora: hLabel, movimientos: hourMap[hLabel] };
  });

  var movimientosPorDiaSerie = Object.keys(dayMap).sort().map(function(day) {
    return { fecha: day, movimientos: dayMap[day] };
  });

  var movimientosPorTurno = Object.keys(shiftMap).map(function(shKey) {
    return { turno: shKey, movimientos: shiftMap[shKey] };
  }).filter(function(item) {
    return item.movimientos > 0 || item.turno === 'MATUTINO' || item.turno === 'VESPERTINO' || item.turno === 'NOCTURNO';
  });

  // Ordenar movimientos filtrados para exportación (más recientes primero)
  filteredMovs.sort(function(a, b) { return b.timestampMs - a.timestampMs; });

  return {
    ok: true,
    generatedAt: formatDateTime_(new Date(), cfg.TIMEZONE),
    kpis: {
      totalTarimasCreadasPeriodo: palletsInPeriod.length,
      totalTarimasHistorico: scopedPallets.length,
      totalMovimientos: totalMovimientos,
      movimientosPorHora: movimientosPorHoraPromedio,
      colaboradoresActivosPeriodo: rankingOperadores.length,
      promedioMovimientosPorColaborador: promedioMovimientosPorColaborador,
      tiempoPromedioPermanenciaMin: tiempoPromedioGeneralMin,
      tarimasSinMovimiento: stagnantPallets.length,
      zonaMayorFlujo: flujoPorZona.length > 0 ? flujoPorZona[0] : null,
      usuarioMayorProductividad: rankingOperadores.length > 0 ? rankingOperadores[0] : null
    },
    charts: {
      movimientosPorColaborador: rankingOperadores.slice(0, 15),
      movimientosPorZona: flujoPorZona,
      movimientosPorHora: movimientosPorHoraSerie,
      movimientosPorDia: movimientosPorDiaSerie,
      tarimasPorZona: tarimasPorZona,
      movimientosPorTurno: movimientosPorTurno,
      permanenciaPorZona: permanenciaPorZona
    },
    tables: {
      rankingProductividad: rankingOperadores,
      tarimasMayorPermanencia: tarimasConPermanencia.slice(0, 50),
      tarimasSinMovimientoLista: tarimasConPermanencia.filter(function(t) { return t.sinMovimientos; }).slice(0, 50)
    },
    catalogs: {
      zones: getUniqueZones_(ss, false).map(function(z) { return z.idZona; }),
      stores: allStoresCatalog,
      users: allUsers.map(function(u) {
        return { numeroEmpleado: u.numeroEmpleado, nombre: u.nombre, estatus: u.estatus, departamento: u.departamento };
      })
    },
    filteredMovements: filteredMovs.slice(0, 1500).map(stripInternalFields_)
  };
}

/* ============================================================================
 * UTILIDADES DE HOJAS, CONFIGURACIÓN, FECHAS Y CONCURRENCIA
 * ============================================================================ */

function getConfigMap_(ss) {
  var map = {};
  for (var i = 0; i < DEFAULT_CONFIG.length; i++) {
    map[DEFAULT_CONFIG[i][0]] = DEFAULT_CONFIG[i][1];
  }
  var sheet = ss.getSheetByName(SHEET_NAMES.CONFIGURACION);
  if (!sheet || sheet.getLastRow() < 2) return map;

  var displayRows = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.min(2, sheet.getLastColumn())).getDisplayValues();
  for (var j = 0; j < displayRows.length; j++) {
    var k = String(displayRows[j][0] || '').trim().toUpperCase();
    var v = String(displayRows[j][1] || '').trim();
    if (k && v !== '') {
      // Normaliza horarios leídos como "6:00:00" o "14:00:00" a "HH:mm"
      if (k.indexOf('TURNO_') === 0) {
        var hm = /^(\d{1,2}):(\d{2})/.exec(v);
        if (hm) {
          v = padLeft_(parseInt(hm[1], 10), 2) + ':' + hm[2];
        }
      }
      map[k] = v;
    }
  }
  return map;
}

function getPublicConfig_(cfg) {
  var tipos = String(cfg.TIPOS_TARIMA || 'ESTANDAR,CHEP,PLASTICO')
    .split(',')
    .map(function(t) { return t.trim().toUpperCase(); })
    .filter(function(t) { return t.length > 0; });

  return {
    timezone: cfg.TIMEZONE,
    prefijoTarima: cfg.PREFIJO_TARIMA,
    tiposTarima: tipos,
    turnos: {
      MATUTINO: cfg.TURNO_MATUTINO_INICIO + ' - ' + cfg.TURNO_MATUTINO_FIN,
      VESPERTINO: cfg.TURNO_VESPERTINO_INICIO + ' - ' + cfg.TURNO_VESPERTINO_FIN,
      NOCTURNO: cfg.TURNO_NOCTURNO_INICIO + ' - ' + cfg.TURNO_NOCTURNO_FIN
    }
  };
}

function determineShift_(dateObj, cfg) {
  var hhmm = Utilities.formatDate(dateObj, cfg.TIMEZONE, 'HH:mm');
  var currentMin = hhmmToMinutes_(hhmm);

  var shifts = [
    { name: 'MATUTINO', start: cfg.TURNO_MATUTINO_INICIO || '06:00', end: cfg.TURNO_MATUTINO_FIN || '14:00' },
    { name: 'VESPERTINO', start: cfg.TURNO_VESPERTINO_INICIO || '14:00', end: cfg.TURNO_VESPERTINO_FIN || '22:00' },
    { name: 'NOCTURNO', start: cfg.TURNO_NOCTURNO_INICIO || '22:00', end: cfg.TURNO_NOCTURNO_FIN || '06:00' }
  ];

  for (var i = 0; i < shifts.length; i++) {
    var s = hhmmToMinutes_(shifts[i].start);
    var e = hhmmToMinutes_(shifts[i].end);
    if (s < e) {
      if (currentMin >= s && currentMin < e) return shifts[i].name;
    } else {
      // Turno que cruza medianoche (ej. 22:00 - 06:00)
      if (currentMin >= s || currentMin < e) return shifts[i].name;
    }
  }
  return 'GENERAL';
}

function hhmmToMinutes_(hhmm) {
  var parts = String(hhmm || '00:00').split(':');
  return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  var acquired = lock.tryLock(15000);
  if (!acquired) {
    throw createAppError_('CONCURRENCY_BUSY', 'El servidor está procesando otra operación simultánea. Intenta de nuevo en un segundo.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function readSheetObjects_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function(h) { return String(h || '').trim().toUpperCase(); });
  var objects = [];

  for (var r = 1; r < values.length; r++) {
    var rowArr = values[r];
    var isEmpty = true;
    var obj = { _rowIndex: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      var key = headers[c];
      if (!key) continue;
      var val = rowArr[c];
      if (val !== '' && val !== null && val !== undefined) {
        isEmpty = false;
      }
      obj[key] = val;
    }
    if (!isEmpty) {
      objects.push(obj);
    }
  }
  return objects;
}

function appendObjectRow_(sheet, dataObj) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
    return String(h || '').trim().toUpperCase();
  });
  var textCols = {
    ID_TARIMA: true,
    CODIGO_ORIGINAL: true,
    NUMERO_TIENDA: true,
    NUMERO_EMPLEADO: true,
    NUMERO_EMPLEADO_CREADOR: true,
    UBICACION_ACTUAL: true,
    ID_ZONA: true,
    NOMBRE_ZONA: true
  };
  var row = headers.map(function(h) {
    return dataObj[h] !== undefined ? dataObj[h] : '';
  });
  var nextRow = sheet.getLastRow() + 1;
  var targetRange = sheet.getRange(nextRow, 1, 1, lastCol);
  for (var i = 0; i < headers.length; i++) {
    if (textCols[headers[i]]) {
      sheet.getRange(nextRow, i + 1).setNumberFormat('@');
    }
  }
  targetRange.setValues([row]);
}

function updateObjectRow_(sheet, rowIndex, updatesObj) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
    return String(h || '').trim().toUpperCase();
  });
  var rowRange = sheet.getRange(rowIndex, 1, 1, lastCol);
  var currentValues = rowRange.getValues()[0];

  for (var i = 0; i < headers.length; i++) {
    var key = headers[i];
    if (updatesObj[key] !== undefined) {
      currentValues[i] = updatesObj[key];
    }
  }
  rowRange.setValues([currentValues]);
}

function formatDateTime_(dateObj, tz) {
  return Utilities.formatDate(dateObj, tz || 'America/Mexico_City', 'yyyy-MM-dd HH:mm:ss');
}

function formatCellDateTime_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'America/Mexico_City', 'yyyy-MM-dd HH:mm:ss');
  }
  return String(val).trim();
}

function formatCellDate_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'America/Mexico_City', 'yyyy-MM-dd');
  }
  return String(val).trim();
}

function formatCellTime_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'America/Mexico_City', 'HH:mm:ss');
  }
  return String(val).trim();
}

function parseDateTimeMs_(str, tz) {
  if (!str) return null;
  if (Object.prototype.toString.call(str) === '[object Date]') {
    return isNaN(str.getTime()) ? null : str.getTime();
  }
  var s = String(str).trim();
  // Formato esperado: yyyy-MM-dd HH:mm:ss
  var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (m) {
    // Construir fecha respetando la zona horaria del script
    var isoLike = m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + (m[6] || '00');
    var parsed = Utilities.parseDate(
      m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5] + ':' + (m[6] || '00'),
      tz || 'America/Mexico_City',
      'yyyy-MM-dd HH:mm:ss'
    );
    return parsed ? parsed.getTime() : new Date(isoLike).getTime();
  }
  var fallback = new Date(s);
  return isNaN(fallback.getTime()) ? null : fallback.getTime();
}

function normalizeEmployeeNumber_(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim().toUpperCase().replace(/\s+/g, '');
}

function sanitizeText_(val, maxLen) {
  if (val === null || val === undefined) return '';
  var s = String(val).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (maxLen && s.length > maxLen) {
    s = s.substring(0, maxLen);
  }
  return s;
}

function parseNumeric_(val) {
  var n = Number(val);
  return isNaN(n) ? 0 : n;
}

function round1_(num) {
  return Math.round((Number(num) || 0) * 10) / 10;
}

function padLeft_(num, size) {
  var s = String(num);
  while (s.length < size) s = '0' + s;
  return s;
}

function stripInternalFields_(mov) {
  return {
    idMovimiento: mov.idMovimiento,
    idTarima: mov.idTarima,
    numeroTienda: mov.numeroTienda || '',
    fecha: mov.fecha,
    hora: mov.hora,
    fechaHora: mov.fechaHora,
    numeroEmpleado: mov.numeroEmpleado,
    nombreUsuario: mov.nombreUsuario,
    zonaOrigen: mov.zonaOrigen,
    zonaDestino: mov.zonaDestino,
    ubicacionOrigen: mov.ubicacionOrigen || '',
    ubicacionDestino: mov.ubicacionDestino || '',
    tiempoEnZona: mov.tiempoEnZona,
    observaciones: mov.observaciones,
    turno: mov.turno
  };
}

function createAppError_(code, message) {
  var err = new Error(message);
  err.appCode = code;
  return err;
}

function formatError_(err) {
  return {
    ok: false,
    code: (err && err.appCode) ? err.appCode : 'SERVER_ERROR',
    message: (err && err.message) ? err.message : 'Error interno del servidor.'
  };
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
