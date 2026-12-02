import express from 'express';
import path from 'path';
import crypto from 'crypto';
import * as dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  createAdminRecord,
  createSugerenciaRecord,
  deleteAdminRecord,
  deleteSugerenciaRecord,
  findAdminByUsuario,
  getSugerenciasCount,
  listAdministradores,
  listAllSugerencias,
  updateAdminPassword,
  upsertSugerenciaRecord,
  verifyPassword,
} from './src/db/repository.ts';
import {
  createSessionToken,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const extraOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const appUrlOrigin = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrlOrigin && /^https?:\/\//i.test(appUrlOrigin)) {
    try {
      extraOrigins.push(new URL(appUrlOrigin).origin);
    } catch {
      // Ignorar APP_URL no válida
    }
  }

  const isAllowedCorsOrigin = (origin: string): boolean => {
    const clean = origin.trim().replace(/\/+$/, '');
    if (!clean) return false;
    if (extraOrigins.includes(clean)) return true;
    if (/^https:\/\/[a-z0-9-]+\.github\.io$/i.test(clean)) return true;
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clean)) return true;
    return false;
  };

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && isAllowedCorsOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/stats', async (_req, res) => {
    try {
      const totalSugerencias = await getSugerenciasCount();
      res.json({ totalSugerencias });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error consultando estadísticas.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/sugerencias', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const sugerencia = await createSugerenciaRecord({
        nombre: body.nombre,
        correo: body.correo,
        telefono: body.telefono,
        profesion: body.profesion,
        mensaje: body.mensaje,
      });
      res.status(201).json({ success: true, sugerencia });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo guardar la sugerencia.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const usuario = typeof body.usuario === 'string' ? body.usuario.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!usuario || !password) {
        res.status(400).json({ success: false, error: 'Ingresa tu usuario y contraseña.' });
        return;
      }

      const adminRow = await findAdminByUsuario(usuario);
      if (!adminRow) {
        res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const envOverride =
        adminRow.esPrincipal && process.env.ADMIN_PASSWORD
          ? process.env.ADMIN_PASSWORD
          : '';
      const matchesOverride = envOverride !== '' && timingSafeTextEqual(password, envOverride);
      const matchesDb = verifyPassword(password, adminRow.passwordHash);

      if (!matchesOverride && !matchesDb) {
        res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const token = createSessionToken({
        id: adminRow.id,
        usuario: adminRow.usuario,
        esPrincipal: adminRow.esPrincipal,
      });

      res.json({
        success: true,
        token,
        admin: {
          id: String(adminRow.id),
          usuario: adminRow.usuario,
          esPrincipal: adminRow.esPrincipal,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error al iniciar sesión.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ success: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({
      success: true,
      admin: {
        id: String(req.admin!.adminId),
        usuario: req.admin!.usuario,
        esPrincipal: req.admin!.esPrincipal,
      },
    });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      const result = await updateAdminPassword(req.admin!.adminId, currentPassword, newPassword);
      if (!result.success) {
        res.status(400).json(result);
        return;
      }
      res.json({ success: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo cambiar la contraseña.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.get('/api/sugerencias', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const items = await listAllSugerencias();
      res.json({ success: true, items, total: items.length });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudieron obtener los registros.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.post('/api/sugerencias/save', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const result = await upsertSugerenciaRecord({
        id: body.id,
        nombre: body.nombre,
        correo: body.correo,
        telefono: body.telefono,
        profesion: body.profesion,
        mensaje: body.mensaje,
      });
      res.json({
        success: true,
        mode: result.mode,
        sugerencia: result.sugerencia,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo guardar el registro.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.delete('/api/sugerencias/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const deleted = await deleteSugerenciaRecord(String(req.params.id ?? ''));
      if (!deleted) {
        res.status(404).json({ success: false, error: 'Registro no encontrado.' });
        return;
      }
      res.json({ success: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo eliminar el registro.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.get('/api/administradores', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const admins = await listAdministradores();
      res.json({ success: true, admins });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error al consultar administradores.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.post('/api/administradores', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const usuario = typeof body.usuario === 'string' ? body.usuario : '';
      const password = typeof body.password === 'string' ? body.password : '';

      const result = await createAdminRecord(usuario, password, req.admin!.usuario);
      if (!result.success) {
        res.status(400).json(result);
        return;
      }
      res.status(201).json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo crear el administrador.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.delete('/api/administradores/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await deleteAdminRecord(String(req.params.id ?? ''), req.admin!.adminId);
      if (!result.success) {
        res.status(400).json(result);
        return;
      }
      res.json({ success: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo eliminar el administrador.';
      res.status(500).json({ success: false, error: msg });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ success: false, error: 'Ruta API no encontrada.' });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EcoGuía3R full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
