# Especificación de Seguridad Firestore · EcoGuía3R

## 1. Invariantes de Datos y Acceso
1. **Colección global `/sugerencias/{sugerenciaId}`**:
   - Cualquier ciudadano (incluso sin sesión iniciada) puede **crear** registros desde el Buzón Ciudadano con texto libre/sucio dentro de límites máximos de tamaño (`<= 500` o `<= 5000` caracteres) y marcas de tiempo del servidor (`createdAt == request.time`, `updatedAt == request.time`).
   - La **lectura** (`get`, `list`), **actualización** (`update`) y **eliminación** (`delete`) de `/sugerencias` (que contiene PII: `correo`, `telefono`) está restringida estrictamente a administradores verificados (`isAdmin()`).
   - No existe ningún filtro por dispositivo, IP ni sesión al listar `/sugerencias` para un administrador autorizado: ve el total global completo.
2. **Colección `/metadata/{docId}` (pública sin PII)**:
   - `/metadata/stats` expone únicamente `totalSugerencias` (entero >= 0), `seeded` (booleano) y `updatedAt` (timestamp), sin datos personales, permitiendo que cualquier visitante vea el contador global sincronizado.
   - Los ciudadanos pueden inicializar o incrementar en +1 `totalSugerencias` únicamente con llaves estrictas y timestamp del servidor; los administradores pueden sincronizarlo libremente.
3. **Colecciones administrativas `/admins/{adminUid}` y `/admin_emails/{adminEmail}`**:
   - Solo un administrador verificado (`isAdmin()`) puede leer, crear o eliminar administradores autorizados.
   - Se valida el email verificado (`request.auth.token.email_verified == true`) contra el administrador raíz (`ximenagamer809@gmail.com`) o contra `/admin_emails/{email}` o `/admins/{uid}`.

## 2. Casos de Prueba Adversarios ("Dirty Dozen")
1. **Lectura pública de PII en `/sugerencias` (no autenticado)**: Debe devolver `PERMISSION_DENIED`.
2. **Lectura de `/sugerencias` por usuario autenticado NO administrador**: Debe devolver `PERMISSION_DENIED`.
3. **Escalada de privilegios mediante escritura en `/admins/{uid}` por usuario normal**: Debe devolver `PERMISSION_DENIED`.
4. **Escalada de privilegios en `/admin_emails/{email}` por usuario normal**: Debe devolver `PERMISSION_DENIED`.
5. **Suplantación de correo no verificado (`email_verified: false`)**: Debe devolver `PERMISSION_DENIED`.
6. **Campo fantasma en creación de sugerencia (ej. `isAdmin: true`)**: Bloqueado por `hasOnly(...)`.
7. **Campo fantasma en actualización de sugerencia**: Bloqueado por `affectedKeys().hasOnly(...)`.
8. **Falsificación de `createdAt` distinto a `request.time`**: Bloqueado por `incoming().createdAt == request.time`.
9. **Mutación de `createdAt` en `update`**: Bloqueado por `incoming().createdAt == existing().createdAt`.
10. **Envenenamiento de ID de documento (ID > 128 chars o caracteres inválidos)**: Bloqueado por `isValidId(sugerenciaId)`.
11. **Envenenamiento de memoria / Denial of Wallet (`mensaje` > 5000 chars)**: Bloqueado por `data.mensaje.size() <= 5000`.
12. **Eliminación de sugerencia por usuario no administrador**: Debe devolver `PERMISSION_DENIED`.
