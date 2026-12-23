/**
 * Configuración del Frontend - Control y Trazabilidad de Tarimas CEDIS Petco
 *
 * IMPORTANTE DE SEGURIDAD:
 * - NO colocar aquí el ID del archivo de Google Sheets ni credenciales.
 * - El acceso a Google Sheets ocurre exclusivamente desde Google Apps Script.
 * - Reemplace `API_URL` con la URL "/exec" obtenida al implementar `backend/Code.gs`
 *   como Aplicación Web en Google Apps Script.
 */
window.APP_CONFIG = {
  APP_NAME: 'Control de Tarimas CEDIS Petco',
  VERSION: '1.0.0',

  // URL de despliegue de la Web App de Google Apps Script:
  API_URL: 'https://script.google.com/macros/s/AKfycbzNWqaKa-DCIxIAoL_nBpYdYIdhOdM1qvEkBO7sAlTX5URSfJNAzP-9sJLuzKqgarlp/exec',

  // Tiempo máximo de espera por petición al servidor (ms)
  REQUEST_TIMEOUT_MS: 25000,

  // Sonido de confirmación al escanear y confirmar movimientos (útil en piso de CEDIS)
  ENABLE_AUDIO_FEEDBACK: true
};
