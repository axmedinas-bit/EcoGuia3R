import { boolean, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const sugerencias = pgTable('sugerencias', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull().default(''),
  correo: text('correo').notNull().default(''),
  telefono: text('telefono').notNull().default(''),
  profesion: text('profesion').notNull().default(''),
  mensaje: text('mensaje').notNull().default(''),
  fecha: text('fecha').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const administradores = pgTable('administradores', {
  id: serial('id').primaryKey(),
  usuario: text('usuario').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  esPrincipal: boolean('es_principal').notNull().default(false),
  addedBy: text('added_by').notNull().default('sistema'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const metadataStats = pgTable('metadata_stats', {
  id: text('id').primaryKey(),
  seeded: boolean('seeded').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
