import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  ROOT_ADMIN_EMAIL,
} from '../firebase';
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

const SUGERENCIAS_COLLECTION = 'sugerencias';
const ADMIN_EMAILS_COLLECTION = 'admin_emails';
const ADMINS_COLLECTION = 'admins';
const STATS_DOC_PATH = 'metadata/stats';

const SEED_SUGERENCIAS: Array<{ id: string; data: Omit<Sugerencia, 'id'> }> = [
  {
    id: 'seed-1',
    data: {
      nombre: 'María Gómez',
      correo: 'maria.gomez@eco.co',
      telefono: '+57 300 412 8890',
      profesion: 'Ingeniera Ambiental',
      mensaje:
        'Sería de gran ayuda ubicar un punto de recolección de pilas y bombillos posconsumo en los parques del barrio.',
      fecha: '2026-10-06 14:32:10',
      createdAtMs: 1791297130000,
    },
  },
  {
    id: 'seed-2',
    data: {
      nombre: '  Carlos   Rojas ',
      correo: 'carlos.rojas(at)udea',
      telefono: 'ext. 402 / no tiene cel',
      profesion: 'docente  UNIV.',
      mensaje: 'Muy completa la guía!! Recomiendo agregar afiches descargables   para imprimir.',
      fecha: '2026-10-07 09:15:22',
      createdAtMs: 1791364522000,
    },
  },
  {
    id: 'seed-3',
    data: {
      nombre: 'VaLeNtInA cAsTrO',
      correo: 'valen.castro@gmail.com',
      telefono: '+57 321-ABC-5512 ##',
      profesion: '  ing. anbiental / recicladora ',
      mensaje: 'Me gustaría que compartieran talleres sencillos de compostaje casero.',
      fecha: '2026-10-08 11:40:05',
      createdAtMs: 1791459605000,
    },
  },
  {
    id: 'seed-4',
    data: {
      nombre: 'Anonimo 123',
      correo: '',
      telefono: '00',
      profesion: '',
      mensaje: '   Solo probando registro con campos vacíos y símbolos @#$%   ',
      fecha: '2026-10-09 16:05:44',
      createdAtMs: 1791561944000,
    },
  },
  {
    id: 'seed-5',
    data: {
      nombre: '',
      correo: 'sin_nombre@test',
      telefono: '',
      profesion: 'ESTUDIANTE / voluntario',
      mensaje: '',
      fecha: '2026-10-10 08:20:11',
      createdAtMs: 1791620411000,
    },
  },
];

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

function mapDocToSugerencia(docId: string, raw: Record<string, unknown>): Sugerencia {
  let createdAtMs = Date.now();
  const createdAt = raw.createdAt;
  if (createdAt instanceof Timestamp) {
    createdAtMs = createdAt.toMillis();
  }
  return {
    id: docId,
    nombre: coerceText(raw.nombre),
    correo: coerceText(raw.correo),
    telefono: coerceText(raw.telefono),
    profesion: coerceText(raw.profesion),
    mensaje: coerceText(raw.mensaje),
    fecha: coerceText(raw.fecha),
    createdAtMs,
  };
}

function friendlyErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('Missing or insufficient permissions') || raw.includes('PERMISSION_DENIED')) {
    return 'Permisos insuficientes en la base de datos. Verifica que hayas iniciado sesión con una cuenta autorizada.';
  }
  if (raw.includes('unavailable') || raw.includes('offline')) {
    return 'Sin conexión con la base de datos en la nube. Verifica tu internet e intenta nuevamente.';
  }
  return 'No se pudo completar la operación en la base de datos remota.';
}

/**
 * Validación relajada para pruebas con datos sucios: acepta texto libre, espacios extra,
 * símbolos, teléfonos con letras o campos vacíos sin bloquear el guardado.
 */
export function validateSugerenciaInput(_input: Omit<SugerenciaPayload, 'id'>): string | null {
  return null;
}

async function incrementPublicStats(): Promise<void> {
  const statsRef = doc(db, 'metadata', 'stats');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(statsRef);
      if (!snap.exists()) {
        tx.set(statsRef, {
          totalSugerencias: 1,
          seeded: false,
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = Number(snap.data().totalSugerencias) || 0;
        tx.update(statsRef, {
          totalSugerencias: current + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    console.warn('No se pudo actualizar el contador público de estadísticas:', error);
  }
}

export const sqliteService = {
  init(): void {
    // Conexión inicial gestionada mediante Firebase Firestore
  },

  /**
   * Suscripción en tiempo real al conteo público global (sin PII) para visitantes.
   */
  subscribePublicStats(onCountChange: (count: number) => void): Unsubscribe {
    const statsRef = doc(db, 'metadata', 'stats');
    return onSnapshot(
      statsRef,
      (snap) => {
        if (snap.exists()) {
          const total = Number(snap.data().totalSugerencias) || 0;
          onCountChange(total);
        } else {
          onCountChange(0);
        }
      },
      (error) => {
        console.warn('Listener stats público:', error.message);
      }
    );
  },

  async fetchPublicStatsOnce(): Promise<number> {
    try {
      const snap = await getDocFromServer(doc(db, 'metadata', 'stats'));
      if (snap.exists()) {
        return Number(snap.data().totalSugerencias) || 0;
      }
      return 0;
    } catch {
      return 0;
    }
  },

  /**
   * Suscripción en tiempo real a TODA la colección global `sugerencias` (sin filtros por usuario/IP/dispositivo).
   */
  subscribeSugerencias(
    onData: (items: Sugerencia[]) => void,
    onError?: (msg: string) => void
  ): Unsubscribe {
    const q = query(collection(db, SUGERENCIAS_COLLECTION), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) =>
          mapDocToSugerencia(d.id, d.data() as Record<string, unknown>)
        );
        onData(list);
      },
      (error) => {
        const msg = friendlyErrorMessage(error);
        if (onError) onError(msg);
        handleFirestoreError(error, OperationType.LIST, SUGERENCIAS_COLLECTION);
      }
    );
  },

  /**
   * Consulta directa al servidor Firestore (útil al enfocar la ventana o pulsar sincronizar).
   */
  async fetchSugerenciasOnce(): Promise<Sugerencia[]> {
    try {
      const q = query(collection(db, SUGERENCIAS_COLLECTION), orderBy('createdAt', 'desc'));
      const snap = await getDocsFromServer(q);
      return snap.docs.map((d) =>
        mapDocToSugerencia(d.id, d.data() as Record<string, unknown>)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, SUGERENCIAS_COLLECTION);
    }
  },

  /**
   * Inserta un registro global desde cualquier dispositivo (Buzón Ciudadano o Admin).
   */
  async createSugerencia(
    nombre?: string | null,
    correo?: string | null,
    telefono?: string | null,
    profesion?: string | null,
    mensaje?: string | null
  ): Promise<Sugerencia> {
    const newRef = doc(collection(db, SUGERENCIAS_COLLECTION));
    const fecha = formatNowString();
    const cleanPayload = {
      nombre: clampString(coerceText(nombre), 500),
      correo: clampString(coerceText(correo), 500),
      telefono: clampString(coerceText(telefono), 500),
      profesion: clampString(coerceText(profesion), 500),
      mensaje: clampString(coerceText(mensaje), 5000),
      fecha: clampString(fecha, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(newRef, cleanPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${SUGERENCIAS_COLLECTION}/${newRef.id}`);
    }

    await incrementPublicStats();

    return {
      id: newRef.id,
      nombre: cleanPayload.nombre,
      correo: cleanPayload.correo,
      telefono: cleanPayload.telefono,
      profesion: cleanPayload.profesion,
      mensaje: cleanPayload.mensaje,
      fecha,
      createdAtMs: Date.now(),
    };
  },

  /**
   * Guarda un registro de forma atómica en Firestore (actualiza si ya tiene `id`, o crea uno nuevo sin duplicar).
   */
  async saveSugerencia(payload: SugerenciaPayload): Promise<SaveSugerenciaResult> {
    const rawNombre = clampString(coerceText(payload.nombre), 500);
    const rawCorreo = clampString(coerceText(payload.correo), 500);
    const rawTelefono = clampString(coerceText(payload.telefono), 500);
    const rawProfesion = clampString(coerceText(payload.profesion), 500);
    const rawMensaje = clampString(coerceText(payload.mensaje), 5000);

    try {
      if (payload.id && typeof payload.id === 'string' && payload.id.trim() !== '') {
        const docRef = doc(db, SUGERENCIAS_COLLECTION, payload.id);
        const existingSnap = await getDoc(docRef);
        const fechaActual = existingSnap.exists()
          ? coerceText(existingSnap.data().fecha) || formatNowString()
          : formatNowString();

        if (existingSnap.exists()) {
          await updateDoc(docRef, {
            nombre: rawNombre,
            correo: rawCorreo,
            telefono: rawTelefono,
            profesion: rawProfesion,
            mensaje: rawMensaje,
            fecha: clampString(fechaActual, 100),
            updatedAt: serverTimestamp(),
          });

          return {
            success: true,
            mode: 'updated',
            sugerencia: {
              id: payload.id,
              nombre: rawNombre,
              correo: rawCorreo,
              telefono: rawTelefono,
              profesion: rawProfesion,
              mensaje: rawMensaje,
              fecha: fechaActual,
            },
          };
        }
      }

      const newRef = doc(collection(db, SUGERENCIAS_COLLECTION));
      const fecha = formatNowString();
      await setDoc(newRef, {
        nombre: rawNombre,
        correo: rawCorreo,
        telefono: rawTelefono,
        profesion: rawProfesion,
        mensaje: rawMensaje,
        fecha,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await incrementPublicStats();

      return {
        success: true,
        mode: 'created',
        sugerencia: {
          id: newRef.id,
          nombre: rawNombre,
          correo: rawCorreo,
          telefono: rawTelefono,
          profesion: rawProfesion,
          mensaje: rawMensaje,
          fecha,
          createdAtMs: Date.now(),
        },
      };
    } catch (error) {
      return {
        success: false,
        error: friendlyErrorMessage(error),
      };
    }
  },

  async deleteSugerencia(id: string): Promise<{ success: boolean; error?: string }> {
    const docPath = `${SUGERENCIAS_COLLECTION}/${id}`;
    try {
      await deleteDoc(doc(db, SUGERENCIAS_COLLECTION, id));
      try {
        const statsRef = doc(db, 'metadata', 'stats');
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(statsRef);
          if (snap.exists()) {
            const current = Number(snap.data().totalSugerencias) || 0;
            tx.update(statsRef, {
              totalSugerencias: Math.max(0, current - 1),
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch {
        // El listener del panel recalculará el total exacto
      }
      return { success: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, docPath);
      } catch {
        return { success: false, error: friendlyErrorMessage(error) };
      }
    }
  },

  /**
   * Inicializa las 5 sugerencias semilla una única vez en la base remota si aún no se han sembrado.
   */
  async ensureInitialSeed(): Promise<void> {
    try {
      const statsRef = doc(db, 'metadata', 'stats');
      const statsSnap = await getDocFromServer(statsRef);
      if (statsSnap.exists() && statsSnap.data().seeded === true) {
        return;
      }

      const existingSugerencias = await getDocs(collection(db, SUGERENCIAS_COLLECTION));
      const existingIds = new Set(existingSugerencias.docs.map((d) => d.id));

      for (const seed of SEED_SUGERENCIAS) {
        if (!existingIds.has(seed.id)) {
          await setDoc(doc(db, SUGERENCIAS_COLLECTION, seed.id), {
            nombre: seed.data.nombre,
            correo: seed.data.correo,
            telefono: seed.data.telefono,
            profesion: seed.data.profesion,
            mensaje: seed.data.mensaje,
            fecha: seed.data.fecha,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const finalDocs = await getDocsFromServer(collection(db, SUGERENCIAS_COLLECTION));
      await setDoc(statsRef, {
        totalSugerencias: finalDocs.size,
        seeded: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn('No se pudo inicializar semilla remota:', error);
    }
  },

  async syncMetadataTotal(totalSugerencias: number): Promise<void> {
    try {
      const statsRef = doc(db, 'metadata', 'stats');
      const snap = await getDoc(statsRef);
      const seeded = snap.exists() ? Boolean(snap.data().seeded) : true;
      const currentTotal = snap.exists() ? Number(snap.data().totalSugerencias) : -1;
      if (currentTotal !== totalSugerencias) {
        await setDoc(statsRef, {
          totalSugerencias,
          seeded,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Silencioso si no hay permisos de admin o está desconectado
    }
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
      await this.syncMetadataTotal(items.length);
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
        error: friendlyErrorMessage(error),
      };
    }
  },

  // --- Autenticación y gestión global de administradores ---
  async signInWithGoogleAdmin(): Promise<{
    success: boolean;
    user?: User;
    error?: string;
  }> {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const authorized = await this.verifyUserIsAdmin(cred.user);
      if (!authorized) {
        await signOut(auth);
        return {
          success: false,
          error: `La cuenta "${cred.user.email}" no está autorizada como administrador. Solicita a ${ROOT_ADMIN_EMAIL} que agregue tu correo en el apartado de administradores.`,
        };
      }
      return { success: true, user: cred.user };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('popup-closed-by-user')) {
        return { success: false, error: 'Se cerró la ventana de inicio de sesión antes de completar el acceso.' };
      }
      if (msg.includes('popup-blocked')) {
        return { success: false, error: 'El navegador bloqueó la ventana emergente de Google. Por favor permite ventanas emergentes e intenta de nuevo.' };
      }
      return { success: false, error: 'No se pudo iniciar sesión con Google.' };
    }
  },

  async signOutAdmin(): Promise<void> {
    await signOut(auth);
  },

  async verifyUserIsAdmin(user: User | null): Promise<boolean> {
    if (!user) return false;
    const email = (user.email || '').trim().toLowerCase();
    if (!email || !user.emailVerified) return false;

    if (email === ROOT_ADMIN_EMAIL.toLowerCase()) {
      // Registrar UID en /admins si aún no existe
      try {
        const adminUidRef = doc(db, ADMINS_COLLECTION, user.uid);
        const snap = await getDoc(adminUidRef);
        if (!snap.exists()) {
          await setDoc(adminUidRef, {
            email,
            displayName: clampString(user.displayName || 'Administrador Principal', 200),
            role: 'admin',
            addedBy: ROOT_ADMIN_EMAIL,
            createdAt: serverTimestamp(),
          });
        }
      } catch {
        // Ignorar si ya está cubierto por email raíz
      }
      return true;
    }

    try {
      const inviteSnap = await getDoc(doc(db, ADMIN_EMAILS_COLLECTION, email));
      if (inviteSnap.exists()) {
        const adminUidRef = doc(db, ADMINS_COLLECTION, user.uid);
        const uidSnap = await getDoc(adminUidRef);
        if (!uidSnap.exists()) {
          await setDoc(adminUidRef, {
            email,
            displayName: clampString(user.displayName || inviteSnap.data().nombre || email, 200),
            role: 'admin',
            addedBy: coerceText(inviteSnap.data().addedBy) || ROOT_ADMIN_EMAIL,
            createdAt: serverTimestamp(),
          });
        }
        return true;
      }

      const uidSnap = await getDoc(doc(db, ADMINS_COLLECTION, user.uid));
      return uidSnap.exists();
    } catch {
      return false;
    }
  },

  subscribeAdministradores(
    onData: (admins: Administrador[]) => void,
    onError?: (msg: string) => void
  ): Unsubscribe {
    const q = query(collection(db, ADMIN_EMAILS_COLLECTION), orderBy('createdAt', 'asc'));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: Administrador[] = [
          {
            id: ROOT_ADMIN_EMAIL,
            email: ROOT_ADMIN_EMAIL,
            usuario: 'Administrador Principal',
            addedBy: 'Sistema',
            esPrincipal: true,
          },
        ];

        for (const d of snapshot.docs) {
          const data = d.data();
          const email = coerceText(data.email || d.id).toLowerCase();
          if (email === ROOT_ADMIN_EMAIL.toLowerCase()) continue;
          list.push({
            id: d.id,
            email,
            usuario: coerceText(data.nombre) || email,
            addedBy: coerceText(data.addedBy),
            esPrincipal: false,
          });
        }
        onData(list);
      },
      (error) => {
        if (onError) onError(friendlyErrorMessage(error));
      }
    );
  },

  async createAdminEmail(emailInput: string, nombreInput: string): Promise<{ success: boolean; error?: string }> {
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanNombre = nombreInput.trim() || cleanEmail;
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, error: 'Ingresa un correo de Google válido (ejemplo: usuario@gmail.com).' };
    }
    if (cleanEmail === ROOT_ADMIN_EMAIL.toLowerCase()) {
      return { success: false, error: 'Ese correo ya es el administrador principal del sistema.' };
    }

    try {
      const ref = doc(db, ADMIN_EMAILS_COLLECTION, cleanEmail);
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        return { success: false, error: 'Ese correo ya está autorizado como administrador.' };
      }

      await setDoc(ref, {
        email: cleanEmail,
        nombre: clampString(cleanNombre, 200),
        addedBy: clampString(auth.currentUser?.email || ROOT_ADMIN_EMAIL, 320),
        createdAt: serverTimestamp(),
      });
      return { success: true };
    } catch (error) {
      return { success: false, error: friendlyErrorMessage(error) };
    }
  },

  async deleteAdminEmail(emailId: string): Promise<{ success: boolean; error?: string }> {
    const cleanId = emailId.trim().toLowerCase();
    if (cleanId === ROOT_ADMIN_EMAIL.toLowerCase()) {
      return { success: false, error: 'No es posible eliminar al administrador principal.' };
    }
    try {
      await deleteDoc(doc(db, ADMIN_EMAILS_COLLECTION, cleanId));
      return { success: true };
    } catch (error) {
      return { success: false, error: friendlyErrorMessage(error) };
    }
  },

  exportSQLDump(sugerencias: Sugerencia[], administradores: Administrador[] = []): string {
    let dump = `-- =====================================================\n`;
    dump += `-- Base de Datos SQLite (Respaldo desde Firestore Global) - EcoGuía3R\n`;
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
      dump += `INSERT OR IGNORE INTO administradores (id, usuario, contraseña_hash) VALUES (${index + 1}, '${coerceText(a.email).replace(/'/g, "''")}', 'firebase-google-auth');\n`;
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
