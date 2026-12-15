# Infraestructura: importación inteligente y relaciones

NEXUS puede leer un inventario real (CSV, JSON, Markdown o texto) y convertirlo
en fichas de servidores, máquinas virtuales, servicios, redes y dominios. El
análisis se ejecuta en este equipo, sin API de IA y sin servicios externos.
Nada se guarda sin confirmación: una importación es una **sesión de revisión**.

## Flujo

1. **Importar inventario** (Infraestructura → Importar inventario). El navegador
   lee los archivos y el motor local los analiza.
2. NEXUS crea una sesión `review` con tres bloques: nuevas fichas,
   coincidencias con fichas existentes y relaciones propuestas.
3. Aceptas, rechazas o incorporas cada propuesta por separado.
4. Cuando no queda ninguna propuesta pendiente, la sesión pasa a `applied`.
5. Las fichas y relaciones confirmadas aparecen en el grafo, en el Universo y
   en Animus; Eagle Vision las lee del Universo.

Cerrar la revisión (`cancelSession`) descarta las propuestas pendientes. Lo ya
aceptado sigue guardado: no se deshace trabajo confirmado.

## Qué reconoce el análisis

`src/features/infra/analyze.ts` no escribe en SQLite y no llama a la red.

| Dato | Cómo se detecta |
| --- | --- |
| IPv4 | Expresión regular con octetos 0–255 |
| IPv6 | Candidato amplio y validación real (grupos, `::`, descarta MAC) |
| FQDN | Etiquetas válidas y TLD alfabético; ignora extensiones de archivo |
| Hostname | Primera etiqueta del FQDN, nombres tipo `SV113A`, `srv-db01` |
| Dominio | Sufijo del FQDN (`sv113a.midom57.et` → `midom57.et`) |
| Sistema operativo | Catálogo de versiones conocidas (Windows Server, Ubuntu…) |
| Herramientas y agentes | Catálogo con alias: Wazuh, Zabbix, Proxmox, AD, SQL Server… |
| Servicios y bases de datos | Columnas del archivo más el catálogo |
| Usuarios, grupos y redes | Columnas `usuario`, `grupo`, `red`/`vlan` |

Formatos:

- **CSV/TSV**: cabecera en español o inglés; delimita por `,`, `;` o tabulador;
  respeta comillas.
- **JSON**: lista de objetos, objeto plano o colecciones (`{"servers": [...]}`).
- **Markdown/texto**: `clave: valor`, título `#`, y escaneo del cuerpo.

Cada registro produce un **candidato** con identificadores, menciones y
evidencia (el archivo y los datos de los que sale).

## Coincidencias y confianza

`infraRepo.findMatches()` compara los identificadores del candidato con
`infra_identifiers`. Devuelve como máximo tres fichas ordenadas por confianza,
cada una con sus motivos:

| Coincidencia | Confianza |
| --- | --- |
| FQDN idéntico | 0,97 |
| Hostname idéntico | 0,95 |
| Hostname = primera etiqueta del FQDN guardado | 0,85 |
| Nombre idéntico | 0,80 |
| Misma IPv4 o IPv6 | 0,70 |

El dominio se guarda como identificador, pero **no** propone coincidencias: dos
máquinas de `midom57.et` no son la misma máquina. Tampoco una red CIDR
(`10.20.30.0/24`) cuenta como dirección de host.

Una dirección IP **nunca** fusiona dos fichas: el motivo lo dice en la interfaz
(«una IP puede cambiar o compartirse»). La decisión es del usuario:

- **Incorporar a la ficha**: rellena huecos, añade identificadores y suma la
  descripción y las etiquetas sin borrar nada.
- **Crear aparte**: la coincidencia era falsa.
- **Rechazar**: se descarta la propuesta.

## Relaciones propuestas

Cada relación guarda origen, tipo, destino, fuente del dato, confianza y estado
(`proposed`, `confirmed`, `rejected`).

| Relación | Ejemplo |
| --- | --- |
| `monitors` | Wazuh supervisa SV113A |
| `installed_on` | El agente Wazuh está instalado en SV113A |
| `hosts` | Proxmox aloja una máquina virtual |
| `runs` | SV113A ejecuta SQL Server |
| `depends_on` | Una máquina depende de un servicio |
| `member_of` | SV113A pertenece a midom57.et |
| `belongs_to_network` | Un servidor está en la red 10.0.0.0/24 |
| `manages` | Active Directory administra SV113A |

El destino puede ser una herramienta, un dominio o una red: si no existe, al
aceptar la relación se crea una **ficha de referencia** (misma tabla, sin
duplicados por `kind + nombre normalizado`). Aceptar una relación exige que la
ficha de la máquina esté aceptada antes; si no, la operación se rechaza con un
mensaje claro.

## Fusión de fichas

`infraRepo.merge()` une dos o más fichas en una:

- Eliges el valor de `hostname`, `fqdn`, `domain`, `os`, `environment` y
  `description` (destino, una ficha concreta o «combinar»).
- Las etiquetas, los identificadores y las relaciones se combinan siempre.
- Las relaciones de las fichas absorbidas se reapuntan al destino; los
  duplicados y los bucles se eliminan.
- La ficha absorbida **no se borra**: queda marcada con `merged_into` y deja de
  contar en el inventario, en Animus y en los mapas.
- El nombre de la ficha destino se conserva. Se puede editar después.

Antes de escribir nada se guarda un `snapshot` completo (fichas,
identificadores, relaciones y vínculos) en `infra_merges`. **Deshacer** restaura
ese snapshot en una sola transacción y marca `undone_at`. El historial de
fusiones muestra qué fichas se unieron y cuándo.

## Animus

Animus lee filas, no eventos, así que la importación mueve el porcentaje sin
tocar el histórico:

- **Exploración** = etiquetas + conceptos + fichas sin fusionar.
- **Conexiones** = enlaces de notas + conceptos + relaciones de infraestructura
  **confirmadas** entre fichas sin fusionar.
- Una ficha eliminada o fusionada deja de contar; borrar baja el porcentaje.
- La definición cambió de versión (`METRICS_VERSION = 3`): `runSync()` no compara
  contadores con análisis antiguos y lo indica como incidencia.
- `runSync()` añade las fases «Fichas de infraestructura» y «Relaciones de
  infraestructura» y avisa de propuestas de importación sin revisar.

Los cambios generan eventos en `memory_events` con triggers (`asset_created`,
`asset_updated`, `asset_deleted`, `relation_created`, `relation_status`,
`asset_merged`, `merge_undone`). `source_key` es único, así que una operación
repetida no duplica eventos. Esos eventos pueden formar parte de una secuencia
de memoria como cualquier otro.

## Grafo, Universo y Eagle Vision

- **Grafo de conocimiento**: cada ficha es un nodo (`asset`) y cada relación
  confirmada una arista (`infra`). Las propuestas no se dibujan.
- **Universo**: las fichas se colocan en una región según su tipo (bases de
  datos, redes, virtualización, sistemas, seguridad) y se enlazan con
  `infra`.
- **Eagle Vision**: al leer el Universo, el modo Conexiones incluye las fichas y
  sus vecinos reales; Descubrimientos marca las fichas aisladas.

## Base de datos

Migración aditiva `id = 11`, `infrastructure_inventory`:

| Tabla | Contenido |
| --- | --- |
| `infra_imports` | sesión de revisión: estado, archivos, totales |
| `infra_import_items` | una propuesta: sección, estado, carga JSON, coincidencia |
| `infra_assets` | ficha: tipo, nombre normalizado, hostname, FQDN, dominio, SO, etiquetas, procedencia, `merged_into` |
| `infra_identifiers` | valores comparables (`name`, `hostname`, `fqdn`, `domain`, `ipv4`, `ipv6`…) |
| `infra_relations` | origen, destino, tipo, fuente, confianza, estado, evidencia |
| `infra_asset_links` | vínculo con una nota o un proyecto |
| `infra_merges` | historial y snapshot reversible de cada fusión |

Índices: nombre único por tipo entre fichas no fusionadas, búsqueda por
identificador, relaciones por destino y estado, merges por fecha.

## Pruebas

`tests/infra.test.ts` (12 pruebas) cubre: extracción de CSV, JSON y Markdown,
validación de IPv4/IPv6/FQDN, coincidencias por hostname/FQDN/IP con motivo y
confianza, ausencia de fusión automática, relación rechazada sin ficha,
fusión con campos elegidos (descripción combinada, etiquetas, identificadores y
relaciones), reversión, historial, recálculo de Animus al eliminar, presencia en
grafo/Universo/Eagle Vision y eventos sin duplicados.

## Límites conocidos

- El motor es determinista y local: reconoce lo que está en el catálogo y en el
  texto, no interpreta lenguaje libre. Un dato ambiguo queda como propuesta.
- El nombre de la ficha destino no se sustituye en una fusión; se edita después.
- Una sesión cancelada no deshace las propuestas ya aceptadas; para eso existe
  la fusión reversible y las copias de seguridad.
