# Control y Trazabilidad de Tarimas — CEDIS Petco

Aplicación web responsive para el control operativo, trazabilidad por zonas, gestión de colaboradores y medición de productividad de tarimas en el **CEDIS Petco**, conectada en tiempo real a **Google Sheets** a través de un backend seguro en **Google Apps Script** y lista para publicarse en **GitHub Pages**.

---

## 1. Estructura del Proyecto

```text
/control-tarimas-petco
  /frontend
    index.html        # Interfaz web responsiva (Desktop, Tablet y HandHeld Scanner)
    styles.css        # Sistema de diseño operativo CEDIS Petco + impresión térmica QR
    app.js            # Lógica operativa, escáner QR, trazabilidad y Dashboard Chart.js
    config.js         # URL del Web App de Google Apps Script (sin credenciales sensibles)
  /backend
    Code.gs           # Backend completo en Google Apps Script (API, seguridad, LockService)
  /assets
    logo-petco.png    # Logotipo CEDIS Petco
  index.html          # Redirección automática a /frontend/index.html para GitHub Pages
  README.md           # Manual de instalación, despliegue y operación
  .gitignore
```

---

## 2. Arquitectura y Seguridad

- **Frontend estático (GitHub Pages):** No almacena credenciales ni el ID del archivo de Google Sheets.
- **Backend exclusivo en Google Apps Script (`Code.gs`):**
  - Accede al Google Sheets con ID `1ByF80lbReKBYStSVabB-bWn6kFTl6fQha7dyozyI9gg` únicamente del lado del servidor.
  - **Validación de roles y permisos en backend:** Cada petición valida un token firmado (`HMAC-SHA256`) con vencimiento configurable (`SESION_DURACION_MINUTOS`), verifica en tiempo real que el usuario siga `ACTIVO` en la hoja `USUARIOS` y exige rol `ADMINISTRADOR` para operaciones administrativas y Dashboard.
  - **Control de concurrencia (`LockService`):** Todas las escrituras (altas, ediciones, creación de tarimas y movimientos) ejecutan bloqueos exclusivos para evitar colisiones y duplicados en horas pico.
  - **Protección anti-duplicados por doble clic:** Idempotencia mediante `requestId` + ventana temporal configurable (`VENTANA_ANTIDUPLICADO_SEG`).
  - **Historial inalterable:** La pestaña `MOVIMIENTOS` es estrictamente de inserción (`append-only`); no existe ningún endpoint para modificar o eliminar movimientos registrados.
  - **Hora oficial del servidor:** Todas las fechas, horas, turnos y cálculos de `TIEMPO_EN_ZONA` se calculan con el reloj del servidor en zona horaria `America/Mexico_City`.

---

## 3. Estructura Automática de Google Sheets

El backend verifica y crea automáticamente las siguientes 5 pestañas si no existen:

| Pestaña | Encabezados | Función |
| :--- | :--- | :--- |
| **`USUARIOS`** | `ID_USUARIO`, `NUMERO_EMPLEADO`, `NOMBRE`, `ROL`, `ESTATUS`, `FECHA_ALTA`, `FECHA_MODIFICACION` | Catálogo de colaboradores (`OPERADOR` / `ADMINISTRADOR`) |
| **`TARIMAS`** | `ID_TARIMA`, `FECHA_CREACION`, `USUARIO_CREADOR`, `ZONA_ACTUAL`, `ESTATUS`, `ULTIMO_MOVIMIENTO`, `TIPO_TARIMA`, `NUMERO_EMPLEADO_CREADOR`, `OBSERVACIONES` | Maestro de tarimas y su ubicación actual |
| **`MOVIMIENTOS`** | `ID_MOVIMIENTO`, `ID_TARIMA`, `FECHA`, `HORA`, `FECHA_HORA`, `NUMERO_EMPLEADO`, `NOMBRE_USUARIO`, `ZONA_ORIGEN`, `ZONA_DESTINO`, `TIEMPO_EN_ZONA`, `OBSERVACIONES`, `TURNO` | Historial cronológico inalterable de cada traslado |
| **`ZONAS`** | `ID_ZONA`, `NOMBRE_ZONA`, `DESCRIPCION`, `ESTATUS` | Catálogo administrable de zonas del CEDIS |
| **`CONFIGURACION`** | `CLAVE`, `VALOR`, `DESCRIPCION` | Parámetros de turnos, zona horaria, prefijo de tarima, tipos y duración de sesión |

### Zonas iniciales creadas automáticamente
1. `CARGA GARANTIZADA`
2. `PASILLO`
3. `ARMADO`
4. `RESERVA`
5. `MESANNIL`
6. `MESANIL 2DO PISO`
7. `EMBARQUES`

### Usuario Administrador inicial
Si la hoja `USUARIOS` se crea vacía, el sistema da de alta automáticamente un primer administrador para iniciar la operación:
- **Número de empleado:** `1000`
- **Nombre:** `ADMINISTRADOR CEDIS`
- **Rol:** `ADMINISTRADOR`

> **Recomendación:** Una vez que ingreses por primera vez, da de alta a tus administradores y operadores reales desde **Administración de Usuarios** y edita o desactiva la cuenta inicial `1000`.

---

## 4. Guía Paso a Paso: Despliegue del Backend (Google Apps Script)

### Paso 1: Abrir Google Apps Script
1. Abre tu hoja de cálculo de Google Sheets:
   `https://docs.google.com/spreadsheets/d/1ByF80lbReKBYStSVabB-bWn6kFTl6fQha7dyozyI9gg/edit`
2. En el menú superior, haz clic en **Extensiones → Apps Script**.
   *(También puedes crear un proyecto independiente en `https://script.google.com/` con una cuenta que tenga permiso de edición sobre ese Google Sheets).*

### Paso 2: Copiar el código del Backend
1. Borra el contenido predeterminado del archivo `Código.gs` (o `Code.gs`).
2. Abre el archivo [`backend/Code.gs`](backend/Code.gs) de este repositorio, copia todo su contenido y pégalo en el editor de Apps Script.
3. Verifica que la línea inicial tenga el ID correcto de tu hoja:
   ```javascript
   var DEFAULT_SPREADSHEET_ID = '1ByF80lbReKBYStSVabB-bWn6kFTl6fQha7dyozyI9gg';
   ```
   *(Opcional: si en el futuro cambias de archivo, puedes llamar a `configurarSpreadsheetId('NUEVO_ID')` sin modificar el código).*
4. Guarda el proyecto (**Ctrl + S**) y ponle nombre: **Control Tarimas CEDIS Petco**.

### Paso 3: Autorizar permisos e inicializar pestañas
1. En la barra superior del editor de Apps Script, selecciona la función **`setupInicial`** en el desplegable de funciones.
2. Haz clic en **Ejecutar**.
3. Google solicitará autorización la primera vez:
   - Haz clic en **Revisar permisos**.
   - Selecciona tu cuenta de Google.
   - Si aparece *"Google no verificó esta app"*, haz clic en **Configuración avanzada → Ir a Control Tarimas CEDIS Petco (no seguro) → Permitir**.
4. Verifica en el registro de ejecución que muestre:
   `Estructura inicializada correctamente en: ...`
5. Regresa a tu Google Sheets y confirma que se crearon las 5 pestañas (`USUARIOS`, `TARIMAS`, `MOVIMIENTOS`, `ZONAS`, `CONFIGURACION`) con sus encabezados y datos iniciales.

### Paso 4: Implementar como Aplicación Web
1. En Apps Script, haz clic en el botón azul **Implementar → Nueva implementación**.
2. En el icono de engrane junto a *"Seleccionar tipo"*, elige **Aplicación web**.
3. Configura los parámetros exactamente así:
   - **Descripción:** `v1.0 Control Tarimas CEDIS Petco`
   - **Ejecutar como:** `Yo` *(tu cuenta con acceso al Google Sheets)*
   - **Quién tiene acceso:** `Cualquier usuario` *(el control de acceso se realiza por número de empleado y token firmado en backend)*
4. Haz clic en **Implementar**.
5. Copia la **URL de la aplicación web** (termina en `/exec`), por ejemplo:
   `https://script.google.com/macros/s/AKfycbxxxxxxxxxxxxxxxxxxxxxxxxxxxx/exec`

### Paso 5: Verificar que el Backend responde
Abre en una nueva pestaña del navegador:
```text
TU_URL_EXEC?action=ping
```
Debes ver una respuesta JSON similar a:
```json
{"ok":true,"service":"Control y Trazabilidad de Tarimas CEDIS Petco","version":"1.0.0","serverTime":"2026-12-22 15:00:00","turnoActual":"VESPERTINO"}
```

> **Nota para futuras actualizaciones de `Code.gs`:** Cada vez que modifiques el backend en Apps Script, ve a **Implementar → Administrar implementaciones → Editar (lápiz) → Versión: Nueva versión → Implementar** para que los cambios se publiquen en la misma URL `/exec`.

---

## 5. Conectar el Frontend con el Backend

1. Abre el archivo [`frontend/config.js`](frontend/config.js).
2. Reemplaza el valor de `API_URL` con la URL `/exec` que copiaste en el paso anterior:
   ```javascript
   window.APP_CONFIG = {
     APP_NAME: 'Control de Tarimas CEDIS Petco',
     VERSION: '1.0.0',
     API_URL: 'https://script.google.com/macros/s/TU_ID_REAL/exec',
     REQUEST_TIMEOUT_MS: 25000,
     ENABLE_AUDIO_FEEDBACK: true
   };
   ```
3. Guarda el archivo.

*(Adicionalmente, en la pantalla de Login existe un enlace **"Configurar servidor"** que permite probar o cambiar la URL del Web App directamente desde un dispositivo móvil/escáner sin volver a desplegar).*

---

## 6. Publicación en GitHub y GitHub Pages

### Paso 1: Crear el repositorio en GitHub
1. Ingresa a [GitHub](https://github.com) y crea un repositorio nuevo llamado `control-tarimas-petco`.

### Paso 2: Subir el código desde tu equipo
Abre PowerShell o terminal dentro de la carpeta `control-tarimas-petco` y ejecuta:

```powershell
git init
git add .
git commit -m "feat: aplicacion web control y trazabilidad de tarimas CEDIS Petco"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/control-tarimas-petco.git
git push -u origin main
```

### Paso 3: Activar GitHub Pages
1. En tu repositorio de GitHub, ve a **Settings → Pages**.
2. En **Build and deployment → Source**, selecciona **Deploy from a branch**.
3. En **Branch**, selecciona **`main`** y carpeta **`/ (root)`**, luego haz clic en **Save**.
4. Espera 1 a 2 minutos y abre tu enlace publicado:
   `https://TU-USUARIO.github.io/control-tarimas-petco/`

El archivo `index.html` de la raíz redirige automáticamente a `/frontend/index.html`. Al servirse sobre **HTTPS**, la cámara del celular/tablet funcionará nativamente para escanear códigos QR y de barras.

---

## 7. Guía Operativa Rápida

### Escáneres compatibles
- **HandHeld / Pistola USB o Bluetooth (modo teclado HID):** Solo posiciona el cursor en el campo de escaneo (auto-enfocado al abrir *Mover Tarima*) y dispara el lector; al enviar `Enter` busca la tarima automáticamente.
- **Cámara de Smartphone o Tablet:** Presiona **📷 Escanear QR** en *Mover Tarima* o *Buscar Tarima*.

### Flujos por Perfil

#### Operador (`OPERADOR`)
- Inicia sesión con su número de empleado.
- **Crear Tarima:** Genera folio automático (`TAR-YYYYMMDD-0001`), elige zona inicial y tipo de tarima, e imprime o descarga la etiqueta QR + Código de barras.
- **Mover Tarima:** Escanea tarima → valida ubicación actual → toca el botón grande de zona destino → presiona **CONFIRMAR MOVIMIENTO**.
- **Buscar Tarima:** Consulta ubicación actual, creador, historial cronológico y tiempo acumulado por zona; puede reimprimir la etiqueta QR.
- **Mi Actividad:** Consulta su historial propio y resumen de movimientos del día.

#### Administrador (`ADMINISTRADOR`)
- Todos los permisos del Operador.
- **Dashboard de Productividad:** 12 indicadores clave, filtros combinables (fechas, usuario, número de empleado, zona origen, zona destino, turno), 6 gráficas interactivas, ranking de operadores, tabla de tarimas con mayor permanencia / sin movimiento y exportación a **Excel (`.xlsx`)** y **CSV (`.csv`)**.
- **Administración de Usuarios:** Alta, modificación, cambio de rol y activación/desactivación de cuentas.
- **Catálogo de Zonas:** Alta, edición y activación/desactivación de zonas operativas.
- **Historial Global:** Auditoría completa de movimientos del CEDIS con filtros y exportación.

---

## 8. Solución de Problemas Frecuentes

| Síntoma | Causa probable | Solución |
| :--- | :--- | :--- |
| *"Respuesta inesperada del servidor"* | La Web App de Apps Script está configurada como "Solo yo" | Cambia **Quién tiene acceso** a **Cualquier usuario** en una nueva versión de implementación. |
| *"Usuario INACTIVO"* | El colaborador fue desactivado en `USUARIOS` | Un administrador debe reactivarlo desde **Administración de Usuarios**. |
| La cámara no abre en móvil | Se abrió la página como archivo local `file://` o sin HTTPS | Publica en **GitHub Pages** (`https://...`) y otorga permisos de cámara al navegador. |
| Los acentos en CSV salen raros | Apertura directa antigua de Excel | Usa el botón **Exportar Excel (.xlsx)** o el CSV generado (incluye BOM UTF-8). |
