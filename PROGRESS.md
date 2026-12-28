# PROGRESS

## Sesión 1 — Base del proyecto (2026-12-27)

### Hecho

- Estructura con npm workspaces `api/` y `web/`; Node 26 LTS y `package-lock.json`.
- `compose.yaml` con MySQL 8.4 en `127.0.0.1`, volumen persistente, `utf8mb4_0900_ai_ci` y healthcheck. El script `deploy/mysql/init/01-test-db.sh` crea `DB_NAME_TEST` y otorga permisos al usuario de la aplicación en un volumen nuevo.
- API Express 5 en ESM, configuración validada con Zod, conexión Sequelize/`mysql2` y migrador Umzug preparado (sin migraciones todavía).
- `GET /health`: público, consulta `SELECT 1` y responde `200 {"status":"ok","database":"up"}` o `503 {"status":"error","database":"down"}` sin exponer errores internos.
- Web React 19 + Vite 8 + Tailwind 4 con pantalla base en español, sin funciones de negocio.
- ESLint 10, Vitest 5, Supertest y Testing Library. Pruebas de API contra `DB_NAME_TEST` y prueba de render de la web.
- `.gitignore` para `.env`, dependencias, builds y almacenamiento. `.env.example` se conservó; `.env` no se versiona.
- Comandos documentados en `AGENTS.md`.
- Sin funciones de negocio, sin modelos ni migraciones de negocio y sin cambios en `SPEC.md`.

### Verificación ejecutada

- `npm test`: API 2/2 pruebas y web 1/1 prueba.
- `npm run lint`: sin errores.
- `npm run build`: build de Vite correcto.
- Humo con `npm run dev`: `GET /health` respondió 200 y la web respondió 200 en `http://localhost:5173`.
- `npm run db:migrate` y `npm run db:migrate:undo` en la base de prueba: 0 migraciones, sin errores.

### Decisiones

- Node 26, Express 5, Sequelize 6, MySQL 8.4, Umzug, Zod, React 19, Vite 8 y Tailwind 4.
- En desarrollo Compose levanta solo MySQL; API y web corren con npm. El Compose de producción queda para la sesión 9.
- Las pruebas cargan `.env` sin sobrescribir variables del proceso; en `NODE_ENV=test` usan `DB_NAME_TEST`, que debe terminar en `_test` y ser distinta de `DB_NAME`.
- Se habilita `allowPublicKeyRetrieval` solo fuera de producción para que `mysql2` pueda autenticar contra MySQL 8.4 local sin TLS. Producción deberá definir TLS o la configuración equivalente en la sesión 9.
- La base se configura en UTC (`timezone: '+00:00'`) y con intercalación `utf8mb4_0900_ai_ci`.

### Pendiente antes de ejecutar

- El `.env` local no tiene `DB_PASSWORD` ni `DB_ROOT_PASSWORD`; hay que completarlos (y confirmar `DB_NAME_TEST`) antes de `docker compose up -d db`. No se leyó ni modificó `.env`.
- Para la verificación se usaron credenciales locales efímeras solo en el entorno de los procesos y se eliminó después el contenedor y su volumen de prueba. El primer arranque con el `.env` completo inicializará la base y creará la base de prueba.
- Las comparaciones de precios contra los Excel y los puntos `[CONFIRMAR]` del spec siguen pendientes de revisión manual.

## Sesión 2 — Datos y catálogo (2026-12-27)

### Hecho

- Nueve migraciones Umzug en `api/src/db/migrations/` para `users`, `workers`, `offices`, `catalog_items`, `cases`, `case_activities`, `case_workers`, `work_sessions` y `files`. InnoDB, `utf8mb4_0900_ai_ci`, claves únicas y foráneas explícitas.
- Modelos Sequelize en `api/src/models/` con atributos iguales a las columnas y asociaciones declaradas en `api/src/models/index.js`. Sin `sync`.
- Ajustes confirmados aplicados:
  - `offices`: clave única `(codigo, nombre, ciudad)` y `ciudad` `NOT NULL` con valor por defecto `''`.
  - `work_sessions`: `voided_by` y `voided_at`; se actualizó la sección 6 de `SPEC.md`.
  - `files.subido`: booleano `NOT NULL` con `false` por defecto.
  - `catalog_items.lista` y `catalog_items.fila_origen` admiten `NULL` para ítems creados desde la aplicación, manteniendo el índice único compuesto.
  - `precio_referencia` es `DECIMAL(14,2)` y `cantidad` es `DECIMAL(12,2)`; las fechas del caso son `DATE` y `created_at`/`edited_at`/`voided_at` son `DATETIME`.
  - Búsquedas sin distinguir tildes ni mayúsculas mediante `utf8mb4_0900_ai_ci`.
  - Sin tablas de autenticación ni de límite de intentos; pertenecen a la sesión 3.
- Importador transaccional e idempotente en `api/src/db/seed/` (`csv.js`, `importer.js`) y CLI en `api/src/db/seed-cli.js`, expuesto como `npm run db:seed` (también en `api/`) y documentado en `AGENTS.md`.
  - Importa `seed/catalogo.csv` por `(lista, fila_origen)` y `seed/oficinas.csv` por `(codigo, nombre, ciudad)`.
  - No importa `seed/revisar.csv`.
  - Valida encabezados, columnas, filas, enteros y precios; usa una sola transacción para ambas tablas y solo inserta claves ausentes, sin sobrescribir ni reactivar registros.
- Corrección en `api/src/db/migrator.js`: el resolvedor de Umzug debe ser síncrono porque Umzug expande el resultado con `{ path, ...resolver(...) }`; la importación dinámica de cada migración quedó dentro de `up` y `down`. El fallo no se había visto en la sesión 1 porque aún no había migraciones.
- Pruebas agregadas: `api/test/migrations.test.js`, `api/test/models.test.js`, `api/test/seed-import.test.js` y `api/test/helpers/database.js`.

### Verificación ejecutada

- `npm test`: API 4 archivos y 11/11 pruebas aprobadas; web 1/1 prueba aprobada.
- `npm run lint`: sin errores.
- `npm run build`: build de Vite correcto.
- Humo de CLI con `NODE_ENV=test`: `npm run db:seed` importó 850 ítems y 64 oficinas en la base de prueba (que conservaba registros de la prueba de modelos: totales 852 y 65) y `npm run db:migrate` respondió 0 migraciones pendientes.
- No se ejecutaron migraciones ni importación sobre la base de desarrollo; las pruebas y el humo usaron `DB_NAME_TEST`.

### Decisiones

- `case_activities` y `case_workers` usan llave primaria compuesta. Las llaves foráneas de las tablas de unión se eliminan en cascada al borrar un caso; `catalog_items` y `workers` referenciados usan `RESTRICT`; `office_id`, `edited_by` y `voided_by` usan `SET NULL`.
- Valores por defecto: `activo = true`, `cases.estado = 'abierto'`, `work_sessions.estado = 'borrador'`, `tiene_novedad = false`, `created_at = CURRENT_TIMESTAMP` y `files.subido = false`.
- Los timestamps se guardan en UTC con la conexión en `+00:00` y el contenedor MySQL en `TZ=UTC`; la prueba de modelos verifica que `created_at` quede cerca de la hora actual.
- El parser CSV es propio (soporta BOM, CRLF, comillas, comas y comillas escapadas) para no agregar dependencias. Las migraciones y el importador no leen ni escriben `.env` directamente.
- El importador valida ambos archivos antes de abrir la transacción y usa los índices únicos más `ignoreDuplicates` como protección adicional.
- Algunas filas de `seed/revisar.csv` también están presentes en `seed/catalogo.csv` y se importan porque provienen de `catalogo.csv`; las que solo están en `revisar.csv` (por ejemplo `civil` 323 a 332) no se importan.
- Las pruebas de base reinician el esquema de `DB_NAME_TEST` antes de cada archivo o prueba que lo necesita, por lo que la base de prueba queda con los datos de la última prueba ejecutada.

### Pendiente

- Revisión manual del usuario: comparar 10 precios al azar del catálogo importado con los Excel.
- Los puntos `[CONFIRMAR]` del spec siguen pendientes de revisión manual.
- Queda pendiente ejecutar `npm run db:migrate` y `npm run db:seed` en la base de desarrollo cuando el usuario lo requiera.
- Commit y push pendientes de indicación del usuario.

## Cómo correrlo

Desde la raíz:

```powershell
npm install
# Copiar .env.example a .env y completar las variables de MySQL.
docker compose up -d db
npm run db:migrate
npm run db:seed
npm run dev
```

- API: `http://localhost:3000`; salud: `curl.exe http://localhost:3000/health`.
- Web: `http://localhost:5173`.
- Pruebas: `npm test` (requiere MySQL y el volumen inicializado con el script de base de prueba; las pruebas reinician el esquema de `DB_NAME_TEST`).
- Lint: `npm run lint`.
- Build: `npm run build`.
- Migraciones: `npm run db:migrate` y `npm run db:migrate:undo`.
- Datos iniciales: `npm run db:seed` (se puede repetir sin duplicar).
- Detener MySQL sin borrar datos: `docker compose down`.

## Commit propuesto (sin ejecutar)

Los cambios de la sesión 1 siguen sin commit y están en el mismo árbol de trabajo. Si se quiere separar el historial, ejecutar primero el commit de la sesión 1 y después el de la sesión 2:

```text
chore: crear base del proyecto con API, web y MySQL de desarrollo

- Configura npm workspaces, Express, React, Vite, Tailwind y ESLint
- Agrega Compose con MySQL 8.4 y base de prueba
- Expone /health y agrega pruebas, build y comandos en AGENTS.md
```

```text
feat: agregar esquema de datos e importador de catálogo

- Crea nueve migraciones Umzug y modelos Sequelize con asociaciones
- Importa catálogo y oficinas de forma transaccional e idempotente
- Agrega pruebas de migraciones, modelos, decimales y búsqueda sin tildes
- Corrige el resolvedor de migraciones para ESM
```
