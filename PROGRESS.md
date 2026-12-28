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

## Sesión 2 — Datos y catálogo (plan aprobado, pendiente)

### Ajustes confirmados

- `offices`: clave única `(codigo, nombre, ciudad)`; `ciudad` es `NOT NULL` con valor por defecto `''`.
- `work_sessions`: incluir `voided_by` y `voided_at`; actualizar la sección 6 de `SPEC.md` para incluirlas.
- `files.subido`: booleano `NOT NULL` con `false` por defecto.
- `catalog_items.lista` y `catalog_items.fila_origen` admiten `NULL` para ítems creados desde la aplicación, manteniendo el índice único compuesto.
- Usar `utf8mb4_0900_ai_ci` para búsquedas sin distinguir tildes ni mayúsculas y agregar una prueba que lo compruebe.
- No implementar todavía tablas de autenticación ni de límite de intentos; pertenecen a la sesión 3.

### Plan

1. Crear las nueve tablas de la sección 6 (`users`, `workers`, `offices`, `catalog_items`, `cases`, `case_activities`, `case_workers`, `work_sessions`, `files`) con migraciones Umzug, modelos Sequelize y asociaciones, sin `sync`. InnoDB, `utf8mb4_0900_ai_ci`, `DECIMAL` para dinero y cantidades, fechas de caso sin hora y timestamps UTC.
2. Importador transaccional e idempotente de `seed/catalogo.csv` y `seed/oficinas.csv`; no importa `seed/revisar.csv`. Catálogo por `(lista, fila_origen)` y oficinas por `(codigo, nombre, ciudad)`. Solo inserta claves ausentes y nunca sobrescribe cambios hechos en la aplicación.
3. Pruebas: ejecutar dos veces el importador y comprobar 850 ítems y 64 oficinas sin duplicados; preservar cambios y desactivaciones; precios decimales exactos; migrar, revertir todo y volver a migrar en la base de prueba; correspondencia entre modelos y columnas; búsqueda sin tildes ni mayúsculas.
4. Revisión manual del usuario: comparar 10 precios al azar con los Excel.

## Cómo correrlo

Desde la raíz:

```powershell
npm install
# Copiar .env.example a .env y completar las variables de MySQL.
docker compose up -d db
npm run dev
```

- API: `http://localhost:3000`; salud: `curl.exe http://localhost:3000/health`.
- Web: `http://localhost:5173`.
- Pruebas: `npm test` (requiere MySQL y el volumen inicializado con el script de base de prueba).
- Lint: `npm run lint`.
- Build: `npm run build`.
- Migraciones: `npm run db:migrate` y `npm run db:migrate:undo`.
- Detener MySQL sin borrar datos: `docker compose down`.

## Commit propuesto (sin ejecutar)

```text
chore: crear base del proyecto con API, web y MySQL de desarrollo

- Configura npm workspaces, Express, React, Vite, Tailwind y ESLint
- Agrega Compose con MySQL 8.4 y base de prueba
- Expone /health y agrega pruebas, build y comandos en AGENTS.md
```
