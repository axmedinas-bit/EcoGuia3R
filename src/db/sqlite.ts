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

// Token y usuario mantenidos exclusivamente en memoria JS (sin localStorage/sessionStorage)
let memoryAuthToken: string | null = null;
let memoryAdminUsuario: string = 'admin';
let onUnauthorizedCallback: (() => void) | null = null;

const activeSugerenciasRefreshers = new Set<() => Promise<void>>();
const activeAdminsRefreshers = new Set<() => Promise<void>>();
const activeStatsRefreshers = new Set<() => Promise<void>>();

function coerceText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

async function apiRequest<T>(
  url: string,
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

  const res = await fetch(url, {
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
    // Conexión inicial gestionada mediante la API global del servidor + Cloud SQL PostgreSQL
  },

  setOnUnauthorized(cb: (() => void) | null): void {
    onUnauthorizedCallback = cb;
  },

  /**
   * Suscripción en tiempo real (polling periódico + actualización inmediata) al conteo público global.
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
   * Inserta un registro global desde el Buzón Ciudadano público.
   */
  async createSugerencia(
    nombre?: string | null,
    correo?: string | null,
    telefono?: string | null,
    profesion?: string | null,
    mensaje?: string | null
  ): Promise<Sugerencia> {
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
   * Guarda un registro de forma atómica en PostgreSQL (actualiza si ya tiene `id`, o crea uno nuevo sin duplicar).
   */
  async saveSugerencia(payload: SugerenciaPayload): Promise<SaveSugerenciaResult> {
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
    // Semilla inicial ya gestionada en Cloud SQL PostgreSQL
  },

  async syncMetadataTotal(_totalSugerencias: number): Promise<void> {
    // El conteo global se calcula directamente en PostgreSQL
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
    dump += `-- Base de Datos SQL (Respaldo desde Cloud SQL Global) - EcoGuía3R\n`;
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

    dump += `\n-- Registros en sugerencias (${sugerencias.length} globales)\n`;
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
