-- ==========================================================
-- EcoGuía3R · Esquema DDL de Tablas e Índices (SQLite)
-- Generado: 2026-12-02 19:07:39
-- ==========================================================

CREATE TABLE administradores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            usuario TEXT NOT NULL UNIQUE,
            contraseña_hash TEXT NOT NULL
        );

CREATE TABLE sqlite_sequence(name,seq);

CREATE TABLE sugerencias (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT DEFAULT '',
            correo TEXT DEFAULT '',
            telefono TEXT DEFAULT '',
            profesion TEXT DEFAULT '',
            mensaje TEXT DEFAULT '',
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

