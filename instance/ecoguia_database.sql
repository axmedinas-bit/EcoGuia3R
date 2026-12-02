-- ==========================================================
-- EcoGuía3R · Dump de Base de Datos SQLite
-- Generado: 2026-12-02 02:30:41
-- ==========================================================
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE administradores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            usuario TEXT NOT NULL UNIQUE,
            contraseña_hash TEXT NOT NULL
        );
INSERT INTO "administradores" VALUES(1,'admin','240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9');
CREATE TABLE sugerencias (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT DEFAULT '',
            correo TEXT DEFAULT '',
            telefono TEXT DEFAULT '',
            profesion TEXT DEFAULT '',
            mensaje TEXT DEFAULT '',
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
INSERT INTO "sugerencias" VALUES(1,'María Gómez','maria.gomez@eco.co','+57 300 412 8890','Ingeniera Ambiental','Sería de gran ayuda ubicar un punto de recolección de pilas y bombillos posconsumo en los parques del barrio.','2026-12-02 02:30:41');
INSERT INTO "sugerencias" VALUES(2,'  Carlos   Rojas ','carlos.rojas(at)udea','ext. 402 / no tiene cel','docente  UNIV.','Muy completa la guía!! Recomiendo agregar afiches descargables   para imprimir.','2026-12-02 02:30:41');
INSERT INTO "sugerencias" VALUES(3,'VaLeNtInA cAsTrO','valen.castro@gmail.com','+57 321-ABC-5512 ##','  ing. anbiental / recicladora ','Me gustaría que compartieran talleres sencillos de compostaje casero.','2026-12-02 02:30:41');
INSERT INTO "sugerencias" VALUES(4,'Anonimo 123','','00','','   Solo probando registro con campos vacíos y símbolos @#$%   ','2026-12-02 02:30:41');
INSERT INTO "sugerencias" VALUES(5,'','sin_nombre@test','','ESTUDIANTE / voluntario','','2026-12-02 02:30:41');
DELETE FROM "sqlite_sequence";
INSERT INTO "sqlite_sequence" VALUES('administradores',1);
INSERT INTO "sqlite_sequence" VALUES('sugerencias',5);
COMMIT;
