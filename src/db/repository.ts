import crypto from 'crypto';
import { count, desc, eq, asc } from 'drizzle-orm';
import { db } from './index.ts';
import { administradores, sugerencias } from './schema.ts';

export interface SugerenciaRecord {
  id: string;
  nombre: string;
  correo: string;
  telefono: string;
  profesion: string;
  mensaje: string;
  fecha: string;
  createdAtMs: number;
}

export interface AdminRecord {
  id: string;
  usuario: string;
  email: string;
  esPrincipal: boolean;
  addedBy: string;
}

function coerceText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function clampString(value: string, maxLen: number): string {
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function formatNowString(): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function mapSugerencia(row: typeof sugerencias.$inferSelect): SugerenciaRecord {
  return {
    id: String(row.id),
    nombre: coerceText(row.nombre),
    correo: coerceText(row.correo),
    telefono: coerceText(row.telefono),
    profesion: coerceText(row.profesion),
    mensaje: coerceText(row.mensaje),
    fecha: coerceText(row.fecha),
    createdAtMs: row.createdAt ? new Date(row.createdAt).getTime() : Date.now(),
  };
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function getSugerenciasCount(): Promise<number> {
  try {
    const rows = await db.select({ total: count() }).from(sugerencias);
    return Number(rows[0]?.total ?? 0);
  } catch (error) {
    console.error('Database query failed (getSugerenciasCount):', error);
    throw new Error('No se pudo consultar el total de registros.', { cause: error });
  }
}

export async function listAllSugerencias(): Promise<SugerenciaRecord[]> {
  try {
    const rows = await db
      .select()
      .from(sugerencias)
      .orderBy(desc(sugerencias.id));
    return rows.map(mapSugerencia);
  } catch (error) {
    console.error('Database query failed (listAllSugerencias):', error);
    throw new Error('No se pudieron consultar los registros globales.', { cause: error });
  }
}

export async function createSugerenciaRecord(input: {
  nombre?: unknown;
  correo?: unknown;
  telefono?: unknown;
  profesion?: unknown;
  mensaje?: unknown;
}): Promise<SugerenciaRecord> {
  try {
    const fecha = formatNowString();
    const inserted = await db
      .insert(sugerencias)
      .values({
        nombre: clampString(coerceText(input.nombre), 500),
        correo: clampString(coerceText(input.correo), 500),
        telefono: clampString(coerceText(input.telefono), 500),
        profesion: clampString(coerceText(input.profesion), 500),
        mensaje: clampString(coerceText(input.mensaje), 5000),
        fecha: clampString(fecha, 100),
      })
      .returning();

    return mapSugerencia(inserted[0]);
  } catch (error) {
    console.error('Database query failed (createSugerenciaRecord):', error);
    throw new Error('No se pudo guardar el registro en la base de datos.', { cause: error });
  }
}

export async function upsertSugerenciaRecord(input: {
  id?: unknown;
  nombre?: unknown;
  correo?: unknown;
  telefono?: unknown;
  profesion?: unknown;
  mensaje?: unknown;
}): Promise<{ mode: 'created' | 'updated'; sugerencia: SugerenciaRecord }> {
  try {
    const numericId =
      input.id !== undefined && input.id !== null && String(input.id).trim() !== ''
        ? Number.parseInt(String(input.id), 10)
        : Number.NaN;

    const cleanNombre = clampString(coerceText(input.nombre), 500);
    const cleanCorreo = clampString(coerceText(input.correo), 500);
    const cleanTelefono = clampString(coerceText(input.telefono), 500);
    const cleanProfesion = clampString(coerceText(input.profesion), 500);
    const cleanMensaje = clampString(coerceText(input.mensaje), 5000);

    if (Number.isInteger(numericId) && numericId > 0) {
      const existing = await db
        .select()
        .from(sugerencias)
        .where(eq(sugerencias.id, numericId));

      if (existing.length > 0) {
        const updated = await db
          .update(sugerencias)
          .set({
            nombre: cleanNombre,
            correo: cleanCorreo,
            telefono: cleanTelefono,
            profesion: cleanProfesion,
            mensaje: cleanMensaje,
            updatedAt: new Date(),
          })
          .where(eq(sugerencias.id, numericId))
          .returning();

        return { mode: 'updated', sugerencia: mapSugerencia(updated[0]) };
      }
    }

    const inserted = await db
      .insert(sugerencias)
      .values({
        nombre: cleanNombre,
        correo: cleanCorreo,
        telefono: cleanTelefono,
        profesion: cleanProfesion,
        mensaje: cleanMensaje,
        fecha: formatNowString(),
      })
      .returning();

    return { mode: 'created', sugerencia: mapSugerencia(inserted[0]) };
  } catch (error) {
    console.error('Database query failed (upsertSugerenciaRecord):', error);
    throw new Error('No se pudo guardar el registro en la base de datos.', { cause: error });
  }
}

export async function deleteSugerenciaRecord(idParam: string): Promise<boolean> {
  const numericId = Number.parseInt(idParam, 10);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return false;
  }

  try {
    const deleted = await db
      .delete(sugerencias)
      .where(eq(sugerencias.id, numericId))
      .returning({ id: sugerencias.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed (deleteSugerenciaRecord):', error);
    throw new Error('No se pudo eliminar el registro.', { cause: error });
  }
}

export async function findAdminByUsuario(usuario: string) {
  try {
    const clean = usuario.trim().toLowerCase();
    const rows = await db
      .select()
      .from(administradores)
      .where(eq(administradores.usuario, clean));
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed (findAdminByUsuario):', error);
    throw new Error('Error al consultar las credenciales de administrador.', { cause: error });
  }
}

export async function findAdminById(id: number) {
  try {
    const rows = await db
      .select({
        id: administradores.id,
        usuario: administradores.usuario,
        esPrincipal: administradores.esPrincipal,
        addedBy: administradores.addedBy,
      })
      .from(administradores)
      .where(eq(administradores.id, id));
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed (findAdminById):', error);
    throw new Error('Error al verificar la sesión de administrador.', { cause: error });
  }
}

export async function listAdministradores(): Promise<AdminRecord[]> {
  try {
    const rows = await db
      .select({
        id: administradores.id,
        usuario: administradores.usuario,
        esPrincipal: administradores.esPrincipal,
        addedBy: administradores.addedBy,
      })
      .from(administradores)
      .orderBy(desc(administradores.esPrincipal), asc(administradores.id));

    return rows.map((r) => ({
      id: String(r.id),
      usuario: r.usuario,
      email: `${r.usuario}@ecoguia.local`,
      esPrincipal: r.esPrincipal,
      addedBy: r.addedBy,
    }));
  } catch (error) {
    console.error('Database query failed (listAdministradores):', error);
    throw new Error('No se pudo obtener la lista de administradores.', { cause: error });
  }
}

export async function createAdminRecord(
  usuario: string,
  password: string,
  addedBy: string
): Promise<{ success: boolean; admin?: AdminRecord; error?: string }> {
  const cleanUser = usuario.trim().toLowerCase();
  if (!/^[a-z0-9_.\-]{3,40}$/.test(cleanUser)) {
    return {
      success: false,
      error:
        'El nombre de usuario debe tener entre 3 y 40 caracteres (solo letras, números, punto, guion o guion bajo).',
    };
  }
  if (password.length < 4) {
    return {
      success: false,
      error: 'La contraseña debe tener al menos 4 caracteres.',
    };
  }

  try {
    const existing = await findAdminByUsuario(cleanUser);
    if (existing) {
      return { success: false, error: `El usuario "${cleanUser}" ya existe.` };
    }

    const inserted = await db
      .insert(administradores)
      .values({
        usuario: cleanUser,
        passwordHash: hashPassword(password),
        esPrincipal: false,
        addedBy: clampString(addedBy, 100),
      })
      .returning({
        id: administradores.id,
        usuario: administradores.usuario,
        esPrincipal: administradores.esPrincipal,
        addedBy: administradores.addedBy,
      });

    const row = inserted[0];
    return {
      success: true,
      admin: {
        id: String(row.id),
        usuario: row.usuario,
        email: `${row.usuario}@ecoguia.local`,
        esPrincipal: row.esPrincipal,
        addedBy: row.addedBy,
      },
    };
  } catch (error) {
    console.error('Database query failed (createAdminRecord):', error);
    throw new Error('No se pudo crear el administrador.', { cause: error });
  }
}

export async function deleteAdminRecord(
  targetIdParam: string,
  currentAdminId: number
): Promise<{ success: boolean; error?: string }> {
  const targetId = Number.parseInt(targetIdParam, 10);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return { success: false, error: 'Identificador de administrador inválido.' };
  }
  if (targetId === currentAdminId) {
    return { success: false, error: 'No puedes eliminar tu propia sesión activa.' };
  }

  try {
    const rows = await db
      .select({
        id: administradores.id,
        esPrincipal: administradores.esPrincipal,
      })
      .from(administradores)
      .where(eq(administradores.id, targetId));

    if (rows.length === 0) {
      return { success: false, error: 'Administrador no encontrado.' };
    }
    if (rows[0].esPrincipal) {
      return { success: false, error: 'No es posible eliminar al administrador principal.' };
    }

    await db.delete(administradores).where(eq(administradores.id, targetId));
    return { success: true };
  } catch (error) {
    console.error('Database query failed (deleteAdminRecord):', error);
    throw new Error('No se pudo eliminar el administrador.', { cause: error });
  }
}

export async function updateAdminPassword(
  adminId: number,
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  if (newPassword.length < 4) {
    return {
      success: false,
      error: 'La nueva contraseña debe tener al menos 4 caracteres.',
    };
  }

  try {
    const rows = await db
      .select()
      .from(administradores)
      .where(eq(administradores.id, adminId));

    if (rows.length === 0) {
      return { success: false, error: 'Administrador no encontrado.' };
    }

    if (!verifyPassword(currentPassword, rows[0].passwordHash)) {
      return { success: false, error: 'La contraseña actual es incorrecta.' };
    }

    await db
      .update(administradores)
      .set({ passwordHash: hashPassword(newPassword) })
      .where(eq(administradores.id, adminId));

    return { success: true };
  } catch (error) {
    console.error('Database query failed (updateAdminPassword):', error);
    throw new Error('No se pudo actualizar la contraseña.', { cause: error });
  }
}
