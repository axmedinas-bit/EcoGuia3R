import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { findAdminById } from '../db/repository.ts';

export interface AdminSessionPayload {
  adminId: number;
  usuario: string;
  esPrincipal: boolean;
  exp: number;
}

export interface AuthRequest extends Request {
  admin?: AdminSessionPayload;
}

let ephemeralSecret: string | null = null;
function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) return configured;
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralSecret;
}

export function createSessionToken(admin: {
  id: number;
  usuario: string;
  esPrincipal: boolean;
}): string {
  const payload: AdminSessionPayload = {
    adminId: admin.id,
    usuario: admin.usuario,
    esPrincipal: admin.esPrincipal,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): AdminSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as AdminSessionPayload;
    if (
      typeof parsed.adminId !== 'number' ||
      typeof parsed.usuario !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'No autorizado: inicia sesión como administrador.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesión expirada o inválida. Vuelve a iniciar sesión.' });
    return;
  }

  try {
    const activeAdmin = await findAdminById(payload.adminId);
    if (!activeAdmin) {
      res.status(401).json({ error: 'El acceso de este administrador fue revocado.' });
      return;
    }
    req.admin = {
      adminId: activeAdmin.id,
      usuario: activeAdmin.usuario,
      esPrincipal: activeAdmin.esPrincipal,
      exp: payload.exp,
    };
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(500).json({ error: 'No se pudo validar la sesión en la base de datos.' });
  }
};
