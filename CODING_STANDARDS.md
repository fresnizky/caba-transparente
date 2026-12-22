# Coding standards

Criterios de review. No repiten lo que ya hacen cumplir `tsc` y Biome. Las decisiones citadas (D-03, D-04…) están en `docs/decisiones.md`.

## Datos personales

Regla sin excepciones: romper cualquiera de estos puntos es una violación dura. Qué se publica de una persona lo decide D-17; qué se archiva de los originales sigue abierto en D-04.

- **Lo que una fuente oficial publica sobre una persona se publica.** Nombre, DNI, CUIL o CUIT, sea de un funcionario, de un proveedor o de quien nombre un sumario del Boletín. Los proveedores se publican igual, sean empresas o personas humanas: nombre, CUIT, ficha propia, fila en las listas y nombre en las señales. Los sumarios del Boletín se publican completos, también los de los edictos y los que citan una causa por su carátula. Por qué: son actos públicos que el Estado ya publica (D-17).
- **Los datos de salud de una persona no se publican, aunque estén en una fuente pública.** Es la única excepción a la regla anterior. Los títulos que nombran a un paciente se ocultan (`titulo_oculto`); si aparece una marca que la detección no conoce, se agrega a `PERSONAL_DATA` (`compras-bac.ts`) y se reprocesa. Por qué: son datos sensibles (Ley 25.326), y que aparezcan suele ser un descuido del organismo.
- **Un id se trata como CUIT solo si es un CUIT válido.** `normalizeCuit()` controla el dígito verificador. Un proveedor con un id que no es un CUIT válido es `cuit_invalido` (una marca para corregirlo a mano contra el original), y uno sin id es `sin_cuit`. Los dos cuentan en los totales, pero sin nombre, CUIT ni ficha, y donde una lista o una señal los deja afuera, se dice cuánto suman. Por qué: un CUIT mal tipeado puede ser el CUIL de otra persona (D-17).
- **Los originales con datos personales no salen de la máquina local.** Quedan solo en `data/raw/`: no se suben a R2 ni a archive.org. La fuente va en `RAW_EXCLUDED` (`packages/scrapers/src/raw-excluded.ts`) en el mismo commit que agrega su recolector. La excepción son las publicaciones oficiales obligatorias, como el Boletín Oficial: se guardan como copia fiel en R2 y archive.org (D-04). Por qué: lo que llega a archive.org es casi imposible de borrar, y sin la exclusión la próxima corrida de `archivar` los sube.
- **Solo lo que el Estado publica.** Nunca pasar un login o un captcha, ni guardar datos expuestos por error. Por qué: que algo sea accesible no quiere decir que sea público.

## Datos

- **Un recolector descarga siempre con `@ct/core`.** `get()` + `archive()`, `fetchAndArchive()`, `fetchOrReuse()` o `streamAndArchive()`, nunca `fetch` directo. Por qué: mandan User-Agent de navegador, reintentan y registran cada descarga en `data/raw/<id>/manifest.jsonl` con su sha256, que es lo que permite probar de dónde salió un número.
- **`data/raw/` es de solo agregar.** Ningún código edita ni borra un original. Ni los originales ni los datos procesados van a git: se publican en R2 con `bun run subir-r2`. A git van solo los `manifest.jsonl`, los `archive-org.jsonl`, los `cobertura.jsonl` y `data/curado/` (D-03). Por qué: el archivo vale porque es fiel a lo que se publicó, y git conservaría para siempre cualquier dato personal que se escape en un procesado.
- **Lo que no entra en memoria se procesa en streaming.** Por qué: los CSV de Buenos Aires Compras pesan entre 250 MB y 2,6 GB.
- **Los procesados tienen un solo formato.** CSV UTF-8 con `writeProcessed()`, columnas en español y `snake_case`, montos en pesos nominales y su `<archivo>.meta.json` al lado. Una columna publicada no se renombra sin plan de migración. Por qué: son un contrato público, y otros los usan sin leer el código.
- **Cada recolector es idempotente.** Correrlo dos veces seguidas no duplica nada. Por qué: las corridas se cortan y se retoman.
- **Pedidos en secuencia y con pausa.** Nunca en paralelo contra un mismo sitio. Por qué: el firewall de `data.buenosaires.gob.ar` bloquea las ráfagas (`docs/relevamiento-fuentes.md`).
- **Los cambios se detectan con `Last-Modified` o `ETag` del servidor.** No con el `last_modified` del catálogo CKAN. Por qué: el catálogo decía 2023 para archivos que el servidor había actualizado en 2026.

## Código

- **Identificadores y comentarios en inglés; documentación y textos de la web en español.** Los términos del dominio son los de `GLOSSARY.md`, también en los nombres de tests. Las claves de los JSON y las columnas que se publican van en español. Por qué: quien contribuye encuentra un solo nombre para cada cosa.
- **Un recolector por fuente.** `packages/scrapers/src/sources/<id>.ts`, que exporta `async function run(args: string[])`. El `<id>` es el de `sources.yaml` y también la carpeta en `data/raw/` y `data/processed/`. Por qué: el CLI lo encuentra por el nombre del archivo.
- **Antes de escribir una función auxiliar, buscarla en `packages/core/src/util.ts`.** Una copia de algo que ya está ahí se marca. Por qué: dos versiones de la misma normalización (por ejemplo, la del CUIT) pueden dar totales distintos.
- **Una fuente terminada actualiza su `estado` en `sources.yaml`**, en el mismo PR. Por qué: la web muestra ese catálogo.
- **TypeScript sin paso de build.** Los paquetes y los scripts los ejecuta Bun directo; solo la web se construye, con Vite. Por qué: es la forma de trabajo que se eligió con Bun (D-02), y un paso de build en un paquete obligaría a correrlo antes de cada comando.
- **Los cambios a la web cumplen las «Reglas» de `docs/procesos/web.md`.** Por ejemplo, cada número con su fuente y cada señal con su matiz. Por qué: es lo que separa mostrar datos de acusar.
