# CABA Transparente: guía para agentes

Guía única para cualquier agente (Claude Code, Codex, Cursor…). `CLAUDE.md` solo la importa.

Proyecto cívico: recopilar los datos públicos del Gobierno de la Ciudad de Buenos Aires, archivarlos tal cual, normalizarlos y publicarlos con la fuente de cada número. Antes de empezar, leer `docs/decisiones.md` y `docs/relevamiento-fuentes.md`.

## Idioma

| Qué | Idioma |
|---|---|
| Código: variables, funciones, tipos, nombres de archivo, comentarios | Inglés |
| Documentación: `docs/`, README, este archivo, mensajes de commit | Español |
| Columnas de los CSV publicados (`data/processed`) | Español, `snake_case`. Son un contrato público: no se renombran sin plan de migración |

## Datos y código

Antes de tocar datos o código, leer `CODING_STANDARDS.md`: ahí están las reglas de datos personales (sin excepciones), de datos y de código. Los términos del proyecto están en `GLOSSARY.md`.

Es un monorepo con Bun workspaces y TypeScript estricto. Un recolector se corre con `bun run scrape <id>`.

## Ramas y PR

Todo cambio va en una rama `<tipo>/<descripcion>` que sale de `main` y vuelve por PR, con mensajes en Conventional Commits (tipo en inglés, descripción en español). Los agentes abren el PR pero no lo mergean salvo pedido explícito para ese PR. Detalle en `docs/procesos/ramas-y-prs.md`.

## Verificación

`bun run typecheck`, `bun test` y `bun run lint` antes de dar algo por terminado.
