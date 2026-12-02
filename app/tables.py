from app.db import get_connection


def init_tables():
    conn = get_connection()
    cursor = conn.cursor()

    # Tabla de sugerencias de los usuarios (Buzón Ciudadano)
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS sugerencias (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL,
            correo TEXT NOT NULL,
            telefono TEXT NOT NULL DEFAULT '',
            profesion TEXT NOT NULL DEFAULT '',
            mensaje TEXT NOT NULL,
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    # Migración retrocompatible para bases de datos existentes sin las columnas nuevas
    cursor.execute("PRAGMA table_info(sugerencias)")
    columnas_existentes = {row[1] for row in cursor.fetchall()}
    if "telefono" not in columnas_existentes:
        cursor.execute("ALTER TABLE sugerencias ADD COLUMN telefono TEXT NOT NULL DEFAULT ''")
    if "profesion" not in columnas_existentes:
        cursor.execute("ALTER TABLE sugerencias ADD COLUMN profesion TEXT NOT NULL DEFAULT ''")

    # Tabla de administradores
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS administradores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            usuario TEXT NOT NULL UNIQUE,
            contraseña_hash TEXT NOT NULL
        )
        """
    )

    conn.commit()
    conn.close()
