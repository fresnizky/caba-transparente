# Glosario

El vocabulario de CABA Transparente: los datos públicos de la Ciudad que el proyecto archiva, normaliza y publica. Los términos van en inglés, como en el código. Entre paréntesis, cómo se dicen en la web, en los CSV publicados y en la documentación.

## Compras

**Process** (proceso):
Una compra de la Ciudad, desde que se convoca hasta que se adjudica o se cae. Se divide en uno o más lots.
_Avoid_: tender, purchase, licitación (es solo un tipo de procedure)

**Lot** (lote):
Una parte de un process que se adjudica por separado, con su propio estimate y a lo sumo un award.
_Avoid_: item (un lot puede tener varios ítems)

**Award** (adjudicación):
La decisión de comprarle un lot a un supplier, por el monto de toda la duración del contrato y contada en el año en que se adjudica. No es plata gastada: no incluye redeterminaciones, ampliaciones, rescisiones ni pagos.
_Avoid_: contract, spending, payment, gasto

**Estimate** (monto estimado):
Lo que el agency calcula que va a costar un lot o un process antes de adjudicarlo.
_Avoid_: budget, presupuesto (es el presupuesto de la Ciudad)

**Agency** (organismo):
La unidad ejecutora de la Ciudad que compra. Se identifica por su código, porque el nombre cambia.
_Avoid_: buyer, entity, ministry

**Supplier** (proveedor):
A quien se le adjudica un lot: un legal entity, un individual o uno sin identificar, porque la Ciudad no publica un CUIT válido (con su dígito verificador). Los dos primeros tienen nombre, CUIT y ficha propia en la web. Uno sin identificar cuenta en los totales pero no se nombra, y es de dos clases: `cuit_invalido` si la Ciudad publica un id que no es un CUIT válido (dígitos de más o de menos, un dígito verificador que no da o un prefijo que no es de legal entity ni de individual), que hay que corregir a mano contra el original, y `sin_cuit` si no publica ninguno.
_Avoid_: vendor, contractor

**Legal entity** (empresa):
Un supplier con CUIT que empieza con 30, 33 o 34.
_Avoid_: company para cualquier supplier

**Individual** (persona humana):
Un supplier con CUIT que empieza con 20, 23, 24 o 27. Se publica igual que un legal entity: nombre, CUIT y ficha propia (D-17).
_Avoid_: person, particular

**Procedure** (procedimiento):
La forma en que se elige al supplier: licitación pública, contratación directa, contratación menor y otras. Es la clasificación que publica Buenos Aires Compras.
_Avoid_: method, modalidad

**Hidden title** (título oculto):
El título de un process o de un award que no se publica porque tiene marcas de que nombra a un paciente. El resto de la compra se muestra igual.
_Avoid_: redacted, censored

**Signal** (señal):
Un patrón en los datos que merece una explicación. Es una pregunta, no una acusación: dice cómo se calculó, lista sus casos y trae lo que podría explicarla sin que haya nada raro.
_Avoid_: alert, red flag, irregularidad, anomalía

## Montos

**Nominal pesos** (pesos de cada año):
Un monto tal como lo publica la Ciudad, sin ajustar por inflación. Sirve para ordenar, no para comparar años.
_Avoid_: current pesos, pesos corrientes

**Constant pesos** (pesos constantes):
Un monto llevado a pesos del último mes publicado del IPC de INDEC. Existe solo desde 2017.
_Avoid_: real pesos, pesos reales, pesos ajustados

## Boletín Oficial

**Bulletin** (boletín):
Una edición del Boletín Oficial de la Ciudad, identificada por su número.
_Avoid_: gazette, issue

**Norm** (norma):
Cada acto publicado en un bulletin, con su sumario y su documento.
_Avoid_: act, law, resolución (es solo un tipo)

## Datos

**Source** (fuente):
Un conjunto de datos que publica un organismo oficial y que el proyecto sigue, con un `id` único en el catálogo.
_Avoid_: dataset (es la unidad del portal de datos abiertos), feed

**Scraper** (recolector):
Lo que descarga una source, archiva sus originals y produce su processed data. Hay uno por source.
_Avoid_: collector, crawler, importer

**Original**:
Un archivo tal como lo publicó el Estado. Nunca se edita ni se borra.
_Avoid_: backup

**Manifest**:
El registro de cada original descargado de una source: de dónde salió, cuándo y su huella sha256.
_Avoid_: log, index

**Processed data** (procesados):
Los datos de una source normalizados a partir de sus originals. Sus columnas son un contrato público.
_Avoid_: clean data, output, "processed" a secas (se confunde con process)

**Curated data** (curado):
Contenido escrito o revisado a mano, con la fuente oficial y la fecha de revisión de cada entrada.
_Avoid_: manual data

**Official link** (enlace oficial):
El documento en el sitio del Estado. Puede desaparecer.

**Our copy** (nuestra copia):
El original que guarda el proyecto. Se publica en su archivo, salvo que traiga personal data.
_Avoid_: backup, cache

**Mirror** (espejo):
La segunda copia, en archive.org. En la práctica no se puede borrar.
_Avoid_: backup

**Personal data** (datos personales):
Lo que identifica a una persona o dice algo de ella: nombre, DNI, CUIL o CUIT, edad, domicilio, mail personal, familiares y datos de salud. Lo que una fuente oficial publica sobre una persona se publica, salvo sus datos de salud, como el nombre de un paciente (D-17).
_Avoid_: sensitive data, PII
