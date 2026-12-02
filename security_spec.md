# Especificación de Seguridad Firestore · EcoGuía3R

## 1. Invariantes de Datos y Acceso
1. **Colección global `/sugerencias/{sugerenciaId}`**:
   - Cualquier ciudadano (sin necesidad de cuenta) puede **crear** registros en el Buzón Ciudadano con texto libre/sucio dentro de límites máximos (`<= 500` o `<= 5000` caracteres) y marcas de tiempo del servidor (`createdAt == request.time`, `updatedAt == request.time`).
   - La **lectura** (`get`, `list`), **actualización** (`update`) y **eliminación** (`delete`) de `/sugerencias` (que contiene PII: `correo`, `telefono`) está restringida estrictamente a administradores autenticados (`isAdmin()`).
2. **Colección `/metadata/{docId}` (pública sin PII)**:
   - `/metadata/stats` expone únicamente `totalSugerencias`, `seeded` y `updatedAt`, sin datos personales.
3. **Colección administrativa `/admins/{adminUid}`**:
   - Solo administradores verificados por sesión Email/Password de Firebase (`isAdmin()`, mediante documento en `/admins/{uid}` o cuenta principal `admin@ecoguia.local`) pueden listar, crear o revocar administradores.
   - No se permite eliminar al administrador principal (`esPrincipal == true`) ni autoeliminarse.

## 2. Casos de Prueba Adversarios ("Dirty Dozen")
1. **Lectura pública de PII en `/sugerencias` (no autenticado)**: `PERMISSION_DENIED`.
2. **Lectura de `/sugerencias` por usuario autenticado no administrador**: `PERMISSION_DENIED`.
3. **Escalada de privilegios mediante escritura en `/admins/{uid}` por usuario no admin**: `PERMISSION_DENIED`.
4. **Campo fantasma en creación de sugerencia (ej. `isAdmin: true`)**: Bloqueado por `hasOnly(...)`.
5. **Campo fantasma en actualización de sugerencia**: Bloqueado por `affectedKeys().hasOnly(...)`.
6. **Falsificación de `createdAt` distinto a `request.time`**: Bloqueado por `incoming().createdAt == request.time`.
7. **Mutación de `createdAt` en `update`**: Bloqueado por `incoming().createdAt == existing().createdAt`.
8. **Envenenamiento de ID de documento (ID > 128 chars o caracteres inválidos)**: Bloqueado por `isValidId(sugerenciaId)`.
9. **Envenenamiento de memoria (`mensaje` > 5000 chars)**: Bloqueado por `data.mensaje.size() <= 5000`.
10. **Eliminación de sugerencia por usuario no administrador**: `PERMISSION_DENIED`.
11. **Eliminación del administrador principal (`esPrincipal: true`)**: Bloqueado por `existing().esPrincipal != true`.
12. **Mutación de `email` o `esPrincipal` de un admin existente**: Bloqueado por `update` inmutable.
