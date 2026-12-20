# Imagen de los runs de la factory: la base de fresnizky/factory más Bun, en la versión de `packageManager`.
FROM oven/bun:1.3.5 AS bun

FROM factory-base
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
ENV BUN_INSTALL_CACHE_DIR=/cache/bun
