import { Sugerencia, Administrador } from '../types';

export interface SugerenciaPayload {
  id?: string | null;
  nombre?: string | null;
  correo?: string | null;
  telefono?: string | null;
  profesion?: string | null;
  mensaje?: string | null;
}

export interface SaveSugerenciaResult {
  success: boolean;
  mode?: 'created' | 'updated';
  sugerencia?: Sugerencia;
  error?: string;
}

export interface LoginResult {
  success: boolean;
  usuario?: string;
  error?: string;
}

export type BackendSyncMode = 'detecting' | 'cloud-api' | 'static-pages';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const DEFAULT_ADMIN_SHA256 = '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9';

function buildApiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

// Token, modo de conexión y respaldo estático mantenidos exclusivamente en memoria JS (sin localStorage/sessionStorage)
let memoryAuthToken: string | null = null;
let memoryAdminUsuario: string = 'admin';
let onUnauthorizedCallback: (() => void) | null = null;

let currentSyncMode: BackendSyncMode = 'detecting';
let modeDetectionPromise: Promise<'cloud-api' | 'static-pages'> | null = null;
const activeModeListeners = new Set<(mode: BackendSyncMode) => void>();

const activeSugerenciasRefreshers = new Set<() => Promise<void>>();
const activeAdminsRefreshers = new Set<() => Promise<void>>();
const activeStatsRefreshers = new Set<() => Promise<void>>();

// --- Almacén en memoria para modo estático en GitHub Pages (cuando no hay servidor Node/Cloud SQL conectado) ---
interface StaticAdminEntry {
  id: string;
  usuario: string;
  passwordHash: string;
  esPrincipal: boolean;
  addedBy: string;
  createdAt: string;
}

const DEFAULT_STATIC_SUGERENCIAS: Sugerencia[] = [
  {
    id: '5',
    nombre: '',
    correo: 'sin_nombre@test',
    telefono: '',
    profesion: 'ESTUDIANTE / voluntario',
    mensaje: '',
    fecha: '2026-12-02 02:30:41',
  },
  {
    id: '4',
    nombre: 'Anonimo 123',
    correo: '',
    telefono: '00',
    profesion: '',
    mensaje: '   Solo probando registro con campos vacíos y símbolos @#$%   ',
    fecha: '2026-12-02 02:30:41',
  },
  {
    id: '3',
    nombre: 'VaLeNtInA cAsTrO',
    correo: 'valen.castro@gmail.com',
    telefono: '+57 321-ABC-5512 ##',
    profesion: '  ing. anbiental / recicladora ',
    mensaje: 'Me gustaría que compartieran talleres sencillos de compostaje casero.',
    fecha: '2026-12-02 02:30:41',
  },
  {
    id: '2',
    nombre: '  Carlos   Rojas ',
    correo: 'carlos.rojas(at)udea',
    telefono: 'ext. 402 / no tiene cel',
    profesion: 'docente  UNIV.',
    mensaje: 'Muy completa la guía!! Recomiendo agregar afiches descargables   para imprimir.',
    fecha: '2026-12-02 02:30:41',
  },
  {
    id: '1',
    nombre: 'María Gómez',
    correo: 'maria.gomez@eco.co',
    telefono: '+57 300 412 8890',
    profesion: 'Ingeniera Ambiental',
    mensaje: 'Sería de gran ayuda ubicar un punto de recolección de pilas y bombillos posconsumo en los parques del barrio.',
    fecha: '2026-12-02 02:30:41',
  },
];

let staticSugerencias: Sugerencia[] = [];
let staticSeedLoaded = false;
let staticSeedPromise: Promise<void> | null = null;
let staticNextSugId = 100;
let staticNextAdminId = 2;

const staticAdmins: StaticAdminEntry[] = [
  {
    id: '1',
    usuario: 'admin',
    passwordHash: DEFAULT_ADMIN_SHA256,
    esPrincipal: true,
    addedBy: 'system',
    createdAt: '2026-12-02T00:00:00.000Z',
  },
];

let pagesBroadcastChannel: BroadcastChannel | null = null;
if (typeof BroadcastChannel !== 'undefined') {
  try {
    pagesBroadcastChannel = new BroadcastChannel('ecoguia3r_pages_sync');
    pagesBroadcastChannel.onmessage = (event: MessageEvent) => {
      if (currentSyncMode !== 'static-pages') return;
      const payload = event.data as { type?: string; items?: Sugerencia[] } | null;
      if (payload?.type === 'sugerencias_sync' && Array.isArray(payload.items)) {
        staticSugerencias = payload.items;
        staticSeedLoaded = true;
        notifySugerenciasListeners();
      }
    };
  } catch {
    pagesBroadcastChannel = null;
  }
}

function coerceText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function formatNowDisplay(): string {
  return new Date().toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return text === 'admin123' ? DEFAULT_ADMIN_SHA256 : text;
}

function setSyncMode(mode: 'cloud-api' | 'static-pages') {
  currentSyncMode = mode;
  for (const listener of activeModeListeners) {
    listener(mode);
  }
}

function isLikelyStaticHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io') || window.location.protocol === 'file:';
}

async function detectBackendMode(): Promise<'cloud-api' | 'static-pages'> {
  if (currentSyncMode !== 'detecting') {
    return currentSyncMode;
  }
  if (modeDetectionPromise) {
    return modeDetectionPromise;
  }

  modeDetectionPromise = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 3500) : null;

    try {
      const res = await fetch(buildApiUrl('/api/health'), {
        method: 'GET',
        signal: controller?.signal,
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as { ok?: boolean };
        if (data?.ok === true) {
          setSyncMode('cloud-api');
          return 'cloud-api';
        }
      }
      if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
        setSyncMode('static-pages');
        return 'static-pages';
      }
    } catch {
      if (isLikelyStaticHost() && !API_BASE_URL) {
        setSyncMode('static-pages');
        return 'static-pages';
      }
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      modeDetectionPromise = null;
    }

    // En localhost o Cloud Run con backend propio, mantener cloud-api como predeterminado
    const fallbackMode = isLikelyStaticHost() ? 'static-pages' : 'cloud-api';
    setSyncMode(fallbackMode);
    return fallbackMode;
  })();

  return modeDetectionPromise;
}

async function ensureStaticSeedLoaded(): Promise<void> {
  if (staticSeedLoaded) return;
  if (staticSeedPromise) return staticSeedPromise;

  staticSeedPromise = (async () => {
    try {
      const res = await fetch('./api_sugerencias.json', { method: 'GET' });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as {
          ultimas_sugerencias?: Array<Record<string, unknown>>;
        };
        if (Array.isArray(data.ultimas_sugerencias) && data.ultimas_sugerencias.length > 0) {
          staticSugerencias = data.ultimas_sugerencias.map((row, idx) => {
            const idStr = coerceText(row.id || idx + 1);
            const numId = Number.parseInt(idStr, 10);
            if (Number.isFinite(numId) && numId >= staticNextSugId) {
              staticNextSugId = numId + 1;
            }
            return {
              id: idStr,
              nombre: coerceText(row.nombre),
              correo: coerceText(row.correo),
              telefono: coerceText(row.telefono),
              profesion: coerceText(row.profesion),
              mensaje: coerceText(row.mensaje),
              fecha: coerceText(row.fecha) || formatNowDisplay(),
            };
          });
          staticSeedLoaded = true;
          return;
        }
      }
    } catch {
      // Usar semilla integrada si no está disponible api_sugerencias.json
    }

    staticSugerencias = DEFAULT_STATIC_SUGERENCIAS.map((s) => ({ ...s }));
    staticSeedLoaded = true;
  })().finally(() => {
    staticSeedPromise = null;
  });

  return staticSeedPromise;
}

function broadcastStaticSugerencias() {
  if (!pagesBroadcastChannel) return;
  try {
    pagesBroadcastChannel.postMessage({
      type: 'sugerencias_sync',
      items: staticSugerencias,
    });
  } catch {
    // Ignorar errores de canal
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  includeAuth = true
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (includeAuth && memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }

  const res = await fetch(buildApiUrl(path), {
    ...options,
    headers,
  });

  let data = {} as T;
  try {
    data = (await res.json()) as T;
  } catch {
    data = {} as T;
  }

  if (res.status === 401 && includeAuth && memoryAuthToken) {
    memoryAuthToken = null;
    memoryAdminUsuario = 'admin';
    if (onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
  }

  return { ok: res.ok, status: res.status, data };
}

function notifySugerenciasListeners() {
  for (const refresh of activeSugerenciasRefreshers) {
    void refresh();
  }
  for (const refreshStats of activeStatsRefreshers) {
    void refreshStats();
  }
}

function notifyAdminsListeners() {
  for (const refresh of activeAdminsRefreshers) {
    void refresh();
  }
}

/**
 * Validación relajada para pruebas con datos sucios: acepta texto libre, espacios extra,
 * símbolos, teléfonos con letras o campos vacíos sin bloquear el guardado.
 */
export function validateSugerenciaInput(_input: Omit<SugerenciaPayload, 'id'>): string | null {
  return null;
}

export const sqliteService = {
  init(): void {
    void detectBackendMode();
  },

  getSyncMode(): BackendSyncMode {
    return currentSyncMode;
  },

  getApiBaseUrl(): string {
    return API_BASE_URL;
  },

  subscribeSyncMode(onModeChange: (mode: BackendSyncMode) => void): () => void {
    activeModeListeners.add(onModeChange);
    onModeChange(currentSyncMode);
    void detectBackendMode().then((mode) => {
      onModeChange(mode);
    });
    return () => {
      activeModeListeners.delete(onModeChange);
    };
  },

  setOnUnauthorized(cb: (() => void) | null): void {
    onUnauthorizedCallback = cb;
  },

  /**
   * Suscripción en tiempo real al conteo público global (Cloud SQL o modo estático GitHub Pages).
   */
  subscribePublicStats(onCountChange: (count: number) => void): () => void {
    let active = true;

    const refresh = async () => {
      if (!active) return;
      try {
        const count = await this.fetchPublicStatsOnce();
        if (active) onCountChange(count);
      } catch {
        // Ignorar errores transitorios de red en polling público
      }
    };

    activeStatsRefreshers.add(refresh);
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 5000);

    return () => {
      active = false;
      clearInterval(timer);
      activeStatsRefreshers.delete(refresh);
    };
  },

  async fetchPublicStatsOnce(): Promise<number> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      await ensureStaticSeedLoaded();
      return staticSugerencias.length;
    }

    try {
      const { ok, data } = await apiRequest<{ totalSugerencias?: number }>(
        '/api/stats',
        { method: 'GET' },
        false
      );
      if (ok && typeof data.totalSugerencias === 'number') {
        return data.totalSugerencias;
      }
      return 0;
    } catch {
      return 0;
    }
  },

  /**
   * Suscripción continua a TODA la colección global `sugerencias` (sin filtros por usuario/IP/dispositivo).
   */
  subscribeSugerencias(
    onData: (items: Sugerencia[]) => void,
    onError?: (msg: string) => void
  ): () => void {
    let active = true;

    const refresh = async () => {
      if (!active) return;
      try {
        const items = await this.fetchSugerenciasOnce();
        if (active) onData(items);
      } catch (error) {
        if (active && onError) {
          onError(
            error instanceof Error
              ? error.message
              : 'No se pudieron sincronizar los registros globales.'
          );
        }
      }
    };

    activeSugerenciasRefreshers.add(refresh);
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 4000);

    return () => {
      active = false;
      clearInterval(timer);
      activeSugerenciasRefreshers.delete(refresh);
    };
  },

  async fetchSugerenciasOnce(): Promise<Sugerencia[]> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      if (!memoryAuthToken) {
        throw new Error('Debes iniciar sesión como administrador.');
      }
      await ensureStaticSeedLoaded();
      return staticSugerencias.map((item) => ({ ...item }));
    }

    const { ok, data } = await apiRequest<{
      success?: boolean;
      items?: Sugerencia[];
      error?: string;
    }>('/api/sugerencias', { method: 'GET' }, true);

    if (!ok || !Array.isArray(data.items)) {
      throw new Error(data.error || 'No se pudieron consultar los registros globales.');
    }
    return data.items;
  },

  /**
   * Inserta un registro desde el Buzón Ciudadano público.
   */
  async createSugerencia(
    nombre?: string | null,
    correo?: string | null,
    telefono?: string | null,
    profesion?: string | null,
    mensaje?: string | null
  ): Promise<Sugerencia> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      await ensureStaticSeedLoaded();
      const created: Sugerencia = {
        id: String(staticNextSugId++),
        nombre: coerceText(nombre),
        correo: coerceText(correo),
        telefono: coerceText(telefono),
        profesion: coerceText(profesion),
        mensaje: coerceText(mensaje),
        fecha: formatNowDisplay(),
      };
      staticSugerencias = [created, ...staticSugerencias];
      broadcastStaticSugerencias();
      notifySugerenciasListeners();
      return { ...created };
    }

    const { ok, data } = await apiRequest<{
      success?: boolean;
      sugerencia?: Sugerencia;
      error?: string;
    }>(
      '/api/sugerencias',
      {
        method: 'POST',
        body: JSON.stringify({
          nombre: coerceText(nombre),
          correo: coerceText(correo),
          telefono: coerceText(telefono),
          profesion: coerceText(profesion),
          mensaje: coerceText(mensaje),
        }),
      },
      false
    );

    if (!ok || !data.sugerencia) {
      throw new Error(data.error || 'No se pudo guardar la sugerencia en la base de datos global.');
    }

    notifySugerenciasListeners();
    return data.sugerencia;
  },

  /**
   * Guarda un registro de forma atómica (actualiza si ya tiene `id`, o crea uno nuevo sin duplicar).
   */
  async saveSugerencia(payload: SugerenciaPayload): Promise<SaveSugerenciaResult> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      if (!memoryAuthToken) {
        return { success: false, error: 'Sesión administrativa no autorizada.' };
      }
      await ensureStaticSeedLoaded();
      const cleanId = payload.id ? String(payload.id).trim() : '';
      if (cleanId) {
        const idx = staticSugerencias.findIndex((item) => item.id === cleanId);
        if (idx >= 0) {
          const updated: Sugerencia = {
            ...staticSugerencias[idx],
            nombre: coerceText(payload.nombre),
            correo: coerceText(payload.correo),
            telefono: coerceText(payload.telefono),
            profesion: coerceText(payload.profesion),
            mensaje: coerceText(payload.mensaje),
          };
          staticSugerencias[idx] = updated;
          broadcastStaticSugerencias();
          notifySugerenciasListeners();
          return { success: true, mode: 'updated', sugerencia: { ...updated } };
        }
      }

      const created: Sugerencia = {
        id: String(staticNextSugId++),
        nombre: coerceText(payload.nombre),
        correo: coerceText(payload.correo),
        telefono: coerceText(payload.telefono),
        profesion: coerceText(payload.profesion),
        mensaje: coerceText(payload.mensaje),
        fecha: formatNowDisplay(),
      };
      staticSugerencias = [created, ...staticSugerencias];
      broadcastStaticSugerencias();
      notifySugerenciasListeners();
      return { success: true, mode: 'created', sugerencia: { ...created } };
    }

    try {
      const { ok, data } = await apiRequest<{
        success?: boolean;
        mode?: 'created' | 'updated';
        sugerencia?: Sugerencia;
        error?: string;
      }>(
        '/api/sugerencias/save',
        {
          method: 'POST',
          body: JSON.stringify({
            id: payload.id ?? null,
            nombre: coerceText(payload.nombre),
            correo: coerceText(payload.correo),
            telefono: coerceText(payload.telefono),
            profesion: coerceText(payload.profesion),
            mensaje: coerceText(payload.mensaje),
          }),
        },
        true
      );

      if (!ok || !data.success || !data.sugerencia) {
        return {
          success: false,
          error: data.error || 'No se pudo guardar el registro en la base de datos global.',
        };
      }

      notifySugerenciasListeners();
      return {
        success: true,
        mode: data.mode,
        sugerencia: data.sugerencia,
      };
    } catch {
      return {
        success: false,
        error: 'Sin conexión con el servidor de base de datos global.',
      };
    }
  },

  async deleteSugerencia(id: string): Promise<{ success: boolean; error?: string }> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      if (!memoryAuthToken) {
        return { success: false, error: 'Sesión administrativa no autorizada.' };
      }
      await ensureStaticSeedLoaded();
      const before = staticSugerencias.length;
      staticSugerencias = staticSugerencias.filter((item) => item.id !== id);
      if (staticSugerencias.length === before) {
        return { success: false, error: 'Registro no encontrado.' };
      }
      broadcastStaticSugerencias();
      notifySugerenciasListeners();
      return { success: true };
    }

    try {
      const { ok, data } = await apiRequest<{ success?: boolean; error?: string }>(
        `/api/sugerencias/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        true
      );
      if (!ok || !data.success) {
        return { success: false, error: data.error || 'No se pudo eliminar el registro.' };
      }
      notifySugerenciasListeners();
      return { success: true };
    } catch {
      return { success: false, error: 'Error de red al eliminar el registro.' };
    }
  },

  async ensureInitialSeed(): Promise<void> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      await ensureStaticSeedLoaded();
    }
  },

  async syncMetadataTotal(_totalSugerencias: number): Promise<void> {
    // El conteo global se calcula directamente en PostgreSQL o en el snapshot activo
  },

  async syncDatabase(): Promise<{
    success: boolean;
    items: Sugerencia[];
    totalSugerencias: number;
    syncedAt: string;
    error?: string;
  }> {
    const syncedAt = new Date().toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    try {
      const items = await this.fetchSugerenciasOnce();
      return {
        success: true,
        items,
        totalSugerencias: items.length,
        syncedAt,
      };
    } catch (error) {
      return {
        success: false,
        items: [],
        totalSugerencias: 0,
        syncedAt,
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo sincronizar con la base de datos global.',
      };
    }
  },

  // --- Autenticación clásica con usuario y contraseña ---
  async signInWithCredentials(usuario: string, password: string): Promise<LoginResult> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      await ensureStaticSeedLoaded();
      const cleanUser = usuario.trim().toLowerCase();
      if (!cleanUser || !password) {
        return { success: false, error: 'Ingresa tu usuario y contraseña.' };
      }
      const found = staticAdmins.find((a) => a.usuario.toLowerCase() === cleanUser);
      if (!found) {
        return { success: false, error: 'Usuario o contraseña incorrectos.' };
      }
      const hashed = await sha256Hex(password);
      if (hashed !== found.passwordHash) {
        return { success: false, error: 'Usuario o contraseña incorrectos.' };
      }
      memoryAuthToken = `pages-static-${found.id}`;
      memoryAdminUsuario = found.usuario;
      return { success: true, usuario: found.usuario };
    }

    try {
      const { ok, data } = await apiRequest<{
        success?: boolean;
        token?: string;
        admin?: { id: string; usuario: string; esPrincipal: boolean };
        error?: string;
      }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ usuario, password }),
        },
        false
      );

      if (!ok || !data.success || !data.token || !data.admin) {
        return {
          success: false,
          error: data.error || 'Usuario o contraseña incorrectos.',
        };
      }

      memoryAuthToken = data.token;
      memoryAdminUsuario = data.admin.usuario;

      return {
        success: true,
        usuario: data.admin.usuario,
      };
    } catch {
      return {
        success: false,
        error: 'No se pudo conectar con el servidor de autenticación.',
      };
    }
  },

  async signOutAdmin(): Promise<void> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      memoryAuthToken = null;
      memoryAdminUsuario = 'admin';
      return;
    }

    try {
      await apiRequest('/api/auth/logout', { method: 'POST' }, true);
    } catch {
      // Limpieza local garantizada incluso sin red
    } finally {
      memoryAuthToken = null;
      memoryAdminUsuario = 'admin';
    }
  },

  getCurrentAdminUsername(): string {
    return memoryAdminUsuario;
  },

  subscribeAdministradores(
    onData: (admins: Administrador[]) => void,
    onError?: (msg: string) => void
  ): () => void {
    let active = true;

    const refresh = async () => {
      if (!active) return;
      try {
        const mode = await detectBackendMode();
        if (mode === 'static-pages') {
          if (!memoryAuthToken) {
            throw new Error('Debes iniciar sesión como administrador.');
          }
          if (active) {
            onData(
              staticAdmins.map((a) => ({
                id: a.id,
                usuario: a.usuario,
                email: `${a.usuario}@ecoguia.local`,
                esPrincipal: a.esPrincipal,
                addedBy: a.addedBy,
              }))
            );
          }
          return;
        }

        const { ok, data } = await apiRequest<{
          success?: boolean;
          admins?: Administrador[];
          error?: string;
        }>('/api/administradores', { method: 'GET' }, true);

        if (!ok || !Array.isArray(data.admins)) {
          throw new Error(data.error || 'No se pudo cargar la lista de administradores.');
        }
        if (active) onData(data.admins);
      } catch (error) {
        if (active && onError) {
          onError(
            error instanceof Error
              ? error.message
              : 'No se pudo cargar la lista de administradores.'
          );
        }
      }
    };

    activeAdminsRefreshers.add(refresh);
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 6000);

    return () => {
      active = false;
      clearInterval(timer);
      activeAdminsRefreshers.delete(refresh);
    };
  },

  async createAdminUser(
    usuario: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      const cleanUser = usuario.trim().toLowerCase();
      if (!cleanUser || cleanUser.length < 3) {
        return { success: false, error: 'El usuario debe tener al menos 3 caracteres.' };
      }
      if (!password || password.length < 4) {
        return { success: false, error: 'La contraseña debe tener al menos 4 caracteres.' };
      }
      if (staticAdmins.some((a) => a.usuario.toLowerCase() === cleanUser)) {
        return { success: false, error: 'Ese nombre de usuario ya existe.' };
      }
      staticAdmins.push({
        id: String(staticNextAdminId++),
        usuario: cleanUser,
        passwordHash: await sha256Hex(password),
        esPrincipal: false,
        addedBy: memoryAdminUsuario,
        createdAt: new Date().toISOString(),
      });
      notifyAdminsListeners();
      return { success: true };
    }

    try {
      const { ok, data } = await apiRequest<{ success?: boolean; error?: string }>(
        '/api/administradores',
        {
          method: 'POST',
          body: JSON.stringify({ usuario, password }),
        },
        true
      );
      if (!ok || !data.success) {
        return { success: false, error: data.error || 'No se pudo crear el administrador.' };
      }
      notifyAdminsListeners();
      return { success: true };
    } catch {
      return { success: false, error: 'Error de conexión al crear el administrador.' };
    }
  },

  async deleteAdminUser(adminId: string): Promise<{ success: boolean; error?: string }> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      const idx = staticAdmins.findIndex((a) => a.id === adminId);
      if (idx < 0) {
        return { success: false, error: 'Administrador no encontrado.' };
      }
      if (staticAdmins[idx].esPrincipal) {
        return { success: false, error: 'No se puede eliminar al administrador principal.' };
      }
      if (staticAdmins[idx].usuario === memoryAdminUsuario) {
        return { success: false, error: 'No puedes eliminar tu propia sesión activa.' };
      }
      staticAdmins.splice(idx, 1);
      notifyAdminsListeners();
      return { success: true };
    }

    try {
      const { ok, data } = await apiRequest<{ success?: boolean; error?: string }>(
        `/api/administradores/${encodeURIComponent(adminId)}`,
        { method: 'DELETE' },
        true
      );
      if (!ok || !data.success) {
        return { success: false, error: data.error || 'No se pudo eliminar el administrador.' };
      }
      notifyAdminsListeners();
      return { success: true };
    } catch {
      return { success: false, error: 'Error de conexión al eliminar el administrador.' };
    }
  },

  async changeCurrentAdminPassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    const mode = await detectBackendMode();
    if (mode === 'static-pages') {
      const active = staticAdmins.find((a) => a.usuario === memoryAdminUsuario);
      if (!active) {
        return { success: false, error: 'Administrador activo no encontrado.' };
      }
      if ((await sha256Hex(currentPassword)) !== active.passwordHash) {
        return { success: false, error: 'La contraseña actual no es correcta.' };
      }
      if (!newPassword || newPassword.length < 4) {
        return { success: false, error: 'La nueva contraseña debe tener al menos 4 caracteres.' };
      }
      active.passwordHash = await sha256Hex(newPassword);
      return { success: true };
    }

    try {
      const { ok, data } = await apiRequest<{ success?: boolean; error?: string }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        },
        true
      );
      if (!ok || !data.success) {
        return { success: false, error: data.error || 'No se pudo cambiar la contraseña.' };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Error de conexión al actualizar la contraseña.' };
    }
  },

  exportSQLDump(sugerencias: Sugerencia[], administradores: Administrador[] = []): string {
    let dump = `-- =====================================================\n`;
    dump += `-- Base de Datos SQL (Respaldo desde EcoGuía3R) - EcoGuía3R\n`;
    dump += `-- Generado: ${new Date().toISOString()}\n`;
    dump += `-- =====================================================\n\n`;

    dump += `CREATE TABLE IF NOT EXISTS sugerencias (\n`;
    dump += `    id INTEGER PRIMARY KEY AUTOINCREMENT,\n`;
    dump += `    nombre TEXT DEFAULT '',\n`;
    dump += `    correo TEXT DEFAULT '',\n`;
    dump += `    telefono TEXT DEFAULT '',\n`;
    dump += `    profesion TEXT DEFAULT '',\n`;
    dump += `    mensaje TEXT DEFAULT '',\n`;
    dump += `    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n`;
    dump += `);\n\n`;

    dump += `CREATE TABLE IF NOT EXISTS administradores (\n`;
    dump += `    id INTEGER PRIMARY KEY AUTOINCREMENT,\n`;
    dump += `    usuario TEXT NOT NULL UNIQUE,\n`;
    dump += `    contraseña_hash TEXT NOT NULL\n`;
    dump += `);\n\n`;

    dump += `-- Registros en administradores\n`;
    administradores.forEach((a, index) => {
      dump += `INSERT OR IGNORE INTO administradores (id, usuario, contraseña_hash) VALUES (${index + 1}, '${coerceText(a.usuario).replace(/'/g, "''")}', 'scrypt-protected');\n`;
    });

    dump += `\n-- Registros en sugerencias (${sugerencias.length} registros)\n`;
    sugerencias.forEach((s, index) => {
      const nom = coerceText(s.nombre).replace(/'/g, "''");
      const cor = coerceText(s.correo).replace(/'/g, "''");
      const tel = coerceText(s.telefono).replace(/'/g, "''");
      const prof = coerceText(s.profesion).replace(/'/g, "''");
      const msg = coerceText(s.mensaje).replace(/'/g, "''");
      const fec = coerceText(s.fecha).replace(/'/g, "''");
      dump += `INSERT INTO sugerencias (id, nombre, correo, telefono, profesion, mensaje, fecha) VALUES (${index + 1}, '${nom}', '${cor}', '${tel}', '${prof}', '${msg}', '${fec}');\n`;
    });

    return dump;
  },
};
