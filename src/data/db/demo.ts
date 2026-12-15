import type { DbClient, SqlStatement } from './driver';
import { countWords, nowIso } from '@/lib/utils';

/**
 * Biblioteca de ejemplo.
 *
 * Todo el contenido es ficticio y está pensado para probar cada módulo de
 * NEXUS: notas con enlaces wiki, carpetas, etiquetas, proyectos, bóveda,
 * recursos, conceptos y relaciones del Universo.
 *
 * Reglas:
 * - Cada fila de ejemplo usa un id que empieza por `demo-`, así que se puede
 *   quitar sin tocar nada de lo que haya creado la persona que usa la app.
 * - Las inserciones son `INSERT OR IGNORE`: cargar la demo dos veces no
 *   duplica nada ni pisa una nota editada.
 * - No hay credenciales, ni datos personales, ni claves de API.
 */

export const DEMO_PREFIX = 'demo-';
export const DEMO_SETTING = 'demo.seeded';

const FOLDER_LAB = 'demo-folder-laboratorio';
const FOLDER_REDES = 'demo-folder-redes';
const FOLDER_SERVIDORES = 'demo-folder-servidores';
const FOLDER_PROCEDIMIENTOS = 'demo-folder-procedimientos';
const FOLDER_LECTURAS = 'demo-folder-lecturas';

interface DemoFolder {
  id: string;
  name: string;
  parent: string | null;
  position: number;
}

const FOLDERS: DemoFolder[] = [
  { id: FOLDER_LAB, name: 'Laboratorio doméstico', parent: null, position: 10 },
  { id: FOLDER_REDES, name: 'Redes del laboratorio', parent: FOLDER_LAB, position: 0 },
  { id: FOLDER_SERVIDORES, name: 'Servidores', parent: FOLDER_LAB, position: 1 },
  { id: FOLDER_PROCEDIMIENTOS, name: 'Procedimientos', parent: null, position: 11 },
  { id: FOLDER_LECTURAS, name: 'Lecturas', parent: null, position: 12 },
];

interface DemoNote {
  id: string;
  title: string;
  folder: string | null;
  tags: string[];
  favorite?: boolean;
  minutesAgo: number;
  content: string;
}

const NOTES: DemoNote[] = [
  {
    id: 'demo-note-laboratorio',
    title: 'Guía del laboratorio doméstico',
    folder: FOLDER_LAB,
    tags: ['homelab', 'proxmox', 'documentacion'],
    favorite: true,
    minutesAgo: 35,
    content: `# Guía del laboratorio doméstico

Este es el punto de entrada del laboratorio. Aquí se anota qué hay montado, para qué
sirve y qué queda pendiente. El contenido es de ejemplo: cámbialo por el tuyo.

## Equipo

| Máquina | Función | Dirección |
| --- | --- | --- |
| \`lab-host-01\` | Hipervisor principal | 192.168.56.10 |
| \`lab-files-01\` | Servidor de ficheros | 192.168.56.20 |
| \`lab-web-01\` | Proxy inverso y web interna | 192.168.56.30 |

## Servicios en marcha

- Proxy inverso con certificado interno: ver [[Nginx: proxy inverso en Ubuntu]].
- Copias nocturnas con retención de 30 días: ver [[Copias de seguridad con restic]].
- Acceso administrativo solo con clave: ver [[Endurecimiento de SSH]].

## Pendiente

- [ ] Separar la red de invitados en una VLAN aparte.
- [ ] Documentar el alta de personas nuevas con [[Procedimiento de alta de usuario]].
- [ ] Migrar el servidor de ficheros, según [[Migración del servidor de ficheros]].

## Cómo se usa esta biblioteca

1. Una nota por tema, con un título que se pueda enlazar.
2. Etiquetas cortas y estables: \`homelab\`, \`redes\`, \`seguridad\`.
3. Enlaces \`[[...]]\` cuando una nota dependa de otra.
4. Los comandos van a la Bóveda; las notas explican cuándo usarlos.
`,
  },
  {
    id: 'demo-note-nginx',
    title: 'Nginx: proxy inverso en Ubuntu',
    folder: FOLDER_SERVIDORES,
    tags: ['nginx', 'redes', 'ubuntu'],
    minutesAgo: 180,
    content: `# Nginx: proxy inverso en Ubuntu

Un proxy inverso recibe las peticiones en un solo puerto y las reparte entre los
servicios internos. En el laboratorio se usa para publicar la web interna sin abrir
un puerto por servicio.

## Requisitos

- Ubuntu 24.04 con \`nginx\` instalado desde los repositorios.
- El servicio interno escuchando en \`127.0.0.1\`.
- Un nombre interno resuelto por el DNS del laboratorio.

## Configuración

\`\`\`nginx
server {
    listen 443 ssl;
    server_name web.lab.local;

    ssl_certificate     /etc/nginx/tls/lab.crt;
    ssl_certificate_key /etc/nginx/tls/lab.key;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
\`\`\`

## Verificación

\`\`\`bash
sudo nginx -t
sudo systemctl reload nginx
curl -I https://web.lab.local
\`\`\`

## Diagnóstico

| Síntoma | Causa habitual | Solución |
| --- | --- | --- |
| 502 Bad Gateway | El servicio interno está parado | \`systemctl status\` del servicio |
| 504 | El servicio tarda más que el tiempo de espera | Revisar la carga del servicio |
| Error de certificado | El nombre no está en el certificado | Regenerar el certificado interno |

Si el DNS no resuelve el nombre interno, empieza por
[[Diagnóstico: DNS lento en la red local]].

## Relacionado

- [[Checklist de despliegue de la web interna]]
- [[Docker: pila de servicios internos]]
`,
  },
  {
    id: 'demo-note-restic',
    title: 'Copias de seguridad con restic',
    folder: FOLDER_SERVIDORES,
    tags: ['backup', 'restic', 'linux'],
    minutesAgo: 300,
    content: `# Copias de seguridad con restic

restic guarda copias incrementales cifradas en un repositorio. La regla del
laboratorio es 3-2-1: tres copias, dos medios, una fuera del equipo.

## Preparar el repositorio

\`\`\`bash
export RESTIC_REPOSITORY=/srv/backups/restic
export RESTIC_PASSWORD_FILE=/etc/restic/password
restic init
\`\`\`

La contraseña va en un archivo con permisos \`0600\`, nunca en el comando ni en una
nota. Este ejemplo no incluye ninguna credencial real.

## Copia diaria

\`\`\`bash
restic backup /srv/files /home --exclude-caches
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
restic check --read-data-subset=5%
\`\`\`

## Restaurar

\`\`\`bash
restic snapshots
restic restore latest --target /srv/restore --include /srv/files/informes
\`\`\`

## Comprobaciones

- [ ] La copia termina sin errores.
- [ ] \`restic check\` responde bien una vez por semana.
- [ ] Una restauración de prueba al mes en otra carpeta.
- [ ] El repositorio externo se actualiza cada noche.

## Relacionado

- [[Migración del servidor de ficheros]]
- [[Guía del laboratorio doméstico]]
`,
  },
  {
    id: 'demo-note-dns',
    title: 'Diagnóstico: DNS lento en la red local',
    folder: FOLDER_REDES,
    tags: ['dns', 'redes', 'diagnostico'],
    minutesAgo: 1440,
    content: `# Diagnóstico: DNS lento en la red local

## Síntomas

Las primeras peticiones a nombres internos tardaban entre 3 y 5 segundos. Las
segundas resoluciones iban rápido, así que la caché funcionaba.

## Comandos usados

\`\`\`bash
dig @192.168.56.1 web.lab.local +stats
resolvectl status
resolvectl query web.lab.local
sudo tcpdump -ni any port 53 -c 20
\`\`\`

## Causa

El servidor DNS tenía dos reenviadores: el primero no respondía y el segundo sí.
Cada consulta esperaba el tiempo de espera completo del primero.

## Solución

1. Quitar el reenviador que no responde.
2. Reiniciar el servicio de DNS.
3. Comprobar con \`dig +stats\` que el tiempo baja de 50 ms.

## Prevención

- [ ] Un solo reenviador por red, documentado en [[Registro de direcciones IP del taller]].
- [ ] Una alerta si el tiempo de respuesta supera 500 ms.
- [ ] Revisar los reenviadores después de cada cambio de red.

## Relacionado

- [[Nginx: proxy inverso en Ubuntu]]
`,
  },
  {
    id: 'demo-note-ip',
    title: 'Registro de direcciones IP del taller',
    folder: FOLDER_REDES,
    tags: ['redes', 'inventario'],
    minutesAgo: 2880,
    content: `# Registro de direcciones IP del taller

Rango reservado: \`192.168.56.0/24\`. Las direcciones son ficticias.

| Rango | Uso | Notas |
| --- | --- | --- |
| .1 | Puerta de enlace | Router del laboratorio |
| .10 - .19 | Hipervisores | Reserva fija |
| .20 - .39 | Servidores | Reserva fija |
| .40 - .99 | Equipos de prueba | DHCP |
| .100 - .199 | Invitados | Red separada |
| .200 - .250 | Reserva | Sin uso |

## Reglas

1. Toda máquina nueva se anota aquí antes de encenderla.
2. Las reservas fijas se hacen en el DHCP, no en el sistema operativo.
3. Una dirección libre durante 90 días vuelve a la reserva.

## Relacionado

- [[Diagnóstico: DNS lento en la red local]]
- [[Guía del laboratorio doméstico]]
`,
  },
  {
    id: 'demo-note-ssh',
    title: 'Endurecimiento de SSH',
    folder: FOLDER_SERVIDORES,
    tags: ['seguridad', 'ssh', 'linux'],
    favorite: true,
    minutesAgo: 4320,
    content: `# Endurecimiento de SSH

Objetivo: que el acceso administrativo dependa de una clave y no de una
contraseña, y que solo entre quien debe.

## Configuración

\`\`\`text
# /etc/ssh/sshd_config.d/10-endurecimiento.conf
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers operador
MaxAuthTries 3
ClientAliveInterval 300
\`\`\`

## Aplicar sin perder la sesión

\`\`\`bash
sudo sshd -t
sudo systemctl reload ssh
# En otra terminal, antes de cerrar la actual:
ssh -o PreferredAuthentications=publickey operador@lab-host-01
\`\`\`

## Comprobaciones

- [ ] Entrar con clave funciona.
- [ ] Entrar con contraseña se rechaza.
- [ ] \`root\` no puede entrar por SSH.
- [ ] El cortafuegos solo abre el puerto 22 desde la red de administración.

## Relacionado

- [[Procedimiento de alta de usuario]]
- [[Guía del laboratorio doméstico]]
`,
  },
  {
    id: 'demo-note-docker',
    title: 'Docker: pila de servicios internos',
    folder: FOLDER_SERVIDORES,
    tags: ['devops', 'docker'],
    minutesAgo: 5760,
    content: `# Docker: pila de servicios internos

Una pila pequeña para pruebas: un servicio web y una base de datos SQLite en un
volumen compartido. Sin datos reales.

## compose.yaml

\`\`\`yaml
services:
  web:
    image: nginx:alpine
    ports:
      - "8080:80"
    volumes:
      - ./sitio:/usr/share/nginx/html:ro
    restart: unless-stopped

  tareas:
    image: alpine:3.20
    command: ["sh", "-c", "while true; do date; sleep 60; done"]
    restart: unless-stopped
\`\`\`

## Órdenes habituales

\`\`\`bash
docker compose up -d
docker compose ps
docker compose logs -f --tail=50 web
docker compose down
\`\`\`

## Notas

- Los puertos publicados se limitan a \`127.0.0.1\` cuando no hace falta red externa.
- Una pila no se actualiza sin haber probado antes la copia de seguridad.
- Ver [[Copias de seguridad con restic]].

## Relacionado

- [[Nginx: proxy inverso en Ubuntu]]
`,
  },
  {
    id: 'demo-note-alta-usuario',
    title: 'Procedimiento de alta de usuario',
    folder: FOLDER_PROCEDIMIENTOS,
    tags: ['procedimiento', 'seguridad'],
    minutesAgo: 7200,
    content: `# Procedimiento de alta de usuario

## Antes de empezar

- [ ] Solicitud aprobada por la persona responsable del servicio.
- [ ] Grupo decidido: \`operadores\`, \`lectura\` o \`invitados\`.
- [ ] Fecha de revisión anotada.

## Pasos

\`\`\`bash
sudo adduser --disabled-password nombre.apellido
sudo usermod -aG operadores nombre.apellido
sudo install -d -m 700 -o nombre.apellido /home/nombre.apellido/.ssh
# La clave pública la entrega la propia persona.
sudo install -m 600 -o nombre.apellido -g nombre.apellido clave.pub \\
  /home/nombre.apellido/.ssh/authorized_keys
sudo passwd -l nombre.apellido
\`\`\`

## Verificación

1. La persona entra con su clave.
2. No tiene permisos de administración.
3. La sesión queda registrada en el historial del servidor.

## Baja

\`\`\`bash
sudo usermod -L nombre.apellido
sudo deluser nombre.apellido operadores
\`\`\`

Las cuentas se revisan cada trimestre. Ver [[Endurecimiento de SSH]].

## Relacionado

- [[Chuleta de comandos de systemd]]
`,
  },
  {
    id: 'demo-note-systemd',
    title: 'Chuleta de comandos de systemd',
    folder: FOLDER_PROCEDIMIENTOS,
    tags: ['linux', 'comandos', 'systemd'],
    minutesAgo: 8640,
    content: `# Chuleta de comandos de systemd

## Estado

\`\`\`bash
systemctl status nginx --no-pager
systemctl is-enabled nginx
systemctl list-units --type=service --state=running
systemctl list-timers --all
\`\`\`

## Cambios

\`\`\`bash
sudo systemctl start nginx
sudo systemctl restart nginx
sudo systemctl reload nginx
sudo systemctl enable --now nginx
sudo systemctl disable nginx
\`\`\`

## Registros

\`\`\`bash
journalctl -u nginx --since "1 hour ago"
journalctl -p err -b
journalctl -u nginx -f
\`\`\`

## Unidad propia

\`\`\`ini
[Unit]
Description=Tarea de ejemplo de NEXUS
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/tarea-ejemplo
Restart=on-failure

[Install]
WantedBy=multi-user.target
\`\`\`

## Notas

- \`reload\` relee la configuración; \`restart\` corta el servicio.
- Antes de \`restart\`, comprobar la configuración con la herramienta del servicio.

## Relacionado

- [[Nginx: proxy inverso en Ubuntu]]
- [[Procedimiento de alta de usuario]]
`,
  },
  {
    id: 'demo-note-lectura',
    title: 'Notas de lectura: diseño de sistemas',
    folder: FOLDER_LECTURAS,
    tags: ['lectura', 'arquitectura'],
    minutesAgo: 10080,
    content: `# Notas de lectura: diseño de sistemas

Resumen de ideas de un libro ficticio de arquitectura de sistemas. Sirve para
probar el editor, las etiquetas y la búsqueda.

## Ideas clave

1. Un sistema se entiende por sus límites, no por sus componentes.
2. La copia de seguridad que no se restaura no existe.
3. La documentación operativa se escribe mientras se hace el trabajo.
4. Un cambio pequeño y reversible vale más que uno grande y perfecto.
5. Si un dato no se puede perder, tiene que estar en dos sitios.

## Citas

> La complejidad que no se documenta se paga dos veces: una al construirla y otra
> al intentar cambiarla.

## Práctica

- [ ] Escribir el procedimiento de una tarea antes de automatizarla.
- [ ] Añadir una comprobación de restauración a la copia semanal.
- [ ] Revisar los límites de la red del laboratorio.

## Relacionado

- [[Copias de seguridad con restic]]
- [[Guía del laboratorio doméstico]]
`,
  },
  {
    id: 'demo-note-migracion',
    title: 'Migración del servidor de ficheros',
    folder: FOLDER_LAB,
    tags: ['proyecto', 'servidores'],
    minutesAgo: 2160,
    content: `# Migración del servidor de ficheros

## Objetivo

Mover los datos del servidor antiguo a \`lab-files-01\` sin perder ninguna carpeta y
sin parar el servicio más de una noche.

## Plan

| Fase | Trabajo | Estado |
| --- | --- | --- |
| 1 | Inventario de carpetas y tamaños | hecho |
| 2 | Copia completa con restic | hecho |
| 3 | Copia diferencial y verificación | en curso |
| 4 | Cambio de la ruta compartida | pendiente |
| 5 | Retirada del servidor antiguo | pendiente |

## Riesgos

- Carpetas con nombres repetidos que se diferencian solo por mayúsculas.
- Enlaces simbólicos que apuntan fuera del directorio compartido.
- Copias que se solapan con el horario de trabajo.

## Verificación final

\`\`\`bash
rsync -avn --delete /srv/files/ /mnt/nuevo/files/
find /srv/files -type f | wc -l
find /mnt/nuevo/files -type f | wc -l
\`\`\`

Los dos recuentos deben coincidir. Ver [[Copias de seguridad con restic]].

## Relacionado

- [[Guía del laboratorio doméstico]]
`,
  },
  {
    id: 'demo-note-despliegue',
    title: 'Checklist de despliegue de la web interna',
    folder: FOLDER_PROCEDIMIENTOS,
    tags: ['despliegue', 'checklist'],
    minutesAgo: 600,
    content: `# Checklist de despliegue de la web interna

## Antes

- [ ] La compilación de producción termina sin errores.
- [ ] Las pruebas pasan.
- [ ] La copia de seguridad del día está hecha.
- [ ] El cambio está anotado en el registro.

## Durante

1. Subir la compilación a la carpeta de versiones.
2. Cambiar el enlace simbólico \`current\`.
3. Recargar el proxy inverso.
4. Abrir la web en una ventana privada.

\`\`\`bash
sudo ln -sfn /srv/web/releases/2026-12-09 /srv/web/current
sudo nginx -t && sudo systemctl reload nginx
\`\`\`

## Después

- [ ] Comprobar la página principal y una búsqueda.
- [ ] Revisar los registros durante diez minutos.
- [ ] Anotar el resultado en el proyecto.

## Vuelta atrás

\`\`\`bash
sudo ln -sfn /srv/web/releases/2026-12-01 /srv/web/current
sudo systemctl reload nginx
\`\`\`

## Relacionado

- [[Nginx: proxy inverso en Ubuntu]]
`,
  },
  {
    id: 'demo-note-ideas',
    title: 'Ideas sueltas para el laboratorio',
    folder: null,
    tags: [],
    minutesAgo: 90,
    content: `# Ideas sueltas para el laboratorio

Nota sin carpeta y sin etiquetas: aparece en «Notas por organizar» del Inicio.

- Medir el consumo real del hipervisor durante una semana.
- Probar un segundo método de copia y comparar tiempos.
- Escribir una nota sobre el orden de arranque de los servicios.
- Revisar si el certificado interno se puede renovar solo.
`,
  },
];

interface DemoProject {
  id: string;
  name: string;
  description: string;
  status: 'planning' | 'in_progress' | 'on_hold' | 'completed' | 'archived';
  technologies: string[];
  objectives: string;
  documentation: string;
  notes: string[];
  minutesAgo: number;
}

const PROJECTS: DemoProject[] = [
  {
    id: 'demo-project-ficheros',
    name: 'Migración del servidor de ficheros',
    description: 'Mover las carpetas compartidas al servidor nuevo sin perder datos ni permisos.',
    status: 'in_progress',
    technologies: ['Linux', 'Samba', 'Ansible'],
    objectives: 'Cerrar la migración con menos de una noche de parada y dos verificaciones de integridad.',
    documentation: `## Estado

Fase 3 de 5. La copia completa está hecha y verificada. Falta la diferencial y el
cambio de ruta compartida.

## Decisiones

| Decisión | Motivo |
| --- | --- |
| Usar restic en lugar de una copia manual | Permite verificar y repetir la copia |
| Mantener el servidor antiguo una semana | Vuelta atrás sencilla |
| No cambiar permisos en la migración | Un cambio a la vez |

## Siguiente paso

Programar la ventana de cambio y avisar a las personas que usan las carpetas.`,
    notes: ['demo-note-migracion', 'demo-note-restic', 'demo-note-ssh'],
    minutesAgo: 40,
  },
  {
    id: 'demo-project-web',
    name: 'Web interna del taller',
    description: 'Publicar la documentación del taller en una web interna con acceso desde la red local.',
    status: 'completed',
    technologies: ['Nginx', 'React', 'SQLite'],
    objectives: 'Una web interna con búsqueda, publicada por el proxy inverso y con despliegue repetible.',
    documentation: `## Resultado

La web está publicada en \`web.lab.local\` con certificado interno. El despliegue se
hace por carpetas de versión y un enlace simbólico.

## Lecciones

- El proxy inverso simplifica los certificados.
- La lista de comprobación evita olvidar la copia antes de desplegar.
- Las notas del taller se escriben en Markdown y se importan a NEXUS.`,
    notes: ['demo-note-nginx', 'demo-note-despliegue'],
    minutesAgo: 1500,
  },
  {
    id: 'demo-project-observabilidad',
    name: 'Observabilidad del laboratorio',
    description: 'Medir el estado de los servicios con métricas y avisos sencillos.',
    status: 'planning',
    technologies: ['Prometheus', 'Grafana', 'Docker'],
    objectives: 'Saber en un panel si el hipervisor, el proxy inverso y las copias funcionan.',
    documentation: `## Alcance

Solo métricas del laboratorio. Sin datos de personas.

## Pendiente

- Elegir qué se mide y cada cuánto.
- Definir dos avisos: disco lleno y copia fallida.
- Probar el panel con un servicio parado a propósito.`,
    notes: ['demo-note-docker', 'demo-note-restic'],
    minutesAgo: 3000,
  },
];

interface DemoSnippet {
  id: string;
  name: string;
  description: string;
  language: string;
  category: string;
  kind: 'snippet' | 'command' | 'config' | 'procedure' | 'troubleshooting' | 'documentation' | 'script';
  code: string;
  tags: string[];
  minutesAgo: number;
}

const SNIPPETS: DemoSnippet[] = [
  {
    id: 'demo-snippet-puertos',
    name: 'Ver los puertos en escucha',
    description: 'Lista los puertos abiertos con el proceso que los usa.',
    language: 'bash',
    category: 'networking',
    kind: 'command',
    code: 'ss -tulpn\n# Solo TCP\nss -tlnp',
    tags: ['redes', 'diagnostico'],
    minutesAgo: 240,
  },
  {
    id: 'demo-snippet-systemd-reinicio',
    name: 'Reiniciar un servicio y seguir sus registros',
    description: 'Reinicia la unidad y muestra los registros en vivo.',
    language: 'bash',
    category: 'linux',
    kind: 'command',
    code: 'sudo systemctl restart nginx\njournalctl -u nginx -f --since "5 minutes ago"',
    tags: ['linux', 'systemd'],
    minutesAgo: 260,
  },
  {
    id: 'demo-snippet-nginx-logs',
    name: 'Revisar los errores de nginx',
    description: 'Muestra los últimos errores del proxy inverso, sin ruido de accesos.',
    language: 'bash',
    category: 'networking',
    kind: 'troubleshooting',
    code: 'tail -n 100 /var/log/nginx/error.log\ngrep -c " 502 " /var/log/nginx/access.log',
    tags: ['nginx', 'diagnostico'],
    minutesAgo: 320,
  },
  {
    id: 'demo-snippet-restic',
    name: 'Copia incremental con restic',
    description: 'Copia, retención y comprobación parcial del repositorio.',
    language: 'bash',
    category: 'linux',
    kind: 'script',
    code: '#!/usr/bin/env bash\nset -euo pipefail\n\nexport RESTIC_REPOSITORY=/srv/backups/restic\nexport RESTIC_PASSWORD_FILE=/etc/restic/password\n\nrestic backup /srv/files --exclude-caches\nrestic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune\nrestic check --read-data-subset=5%',
    tags: ['backup', 'linux'],
    minutesAgo: 340,
  },
  {
    id: 'demo-snippet-sshd',
    name: 'Endurecer sshd',
    description: 'Bloquea el acceso de root y la autenticación por contraseña.',
    language: 'text',
    category: 'cybersecurity',
    kind: 'config',
    code: '# /etc/ssh/sshd_config.d/10-endurecimiento.conf\nPermitRootLogin no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\nPubkeyAuthentication yes\nMaxAuthTries 3',
    tags: ['seguridad', 'ssh'],
    minutesAgo: 380,
  },
  {
    id: 'demo-snippet-disco',
    name: 'Comprobar el espacio en disco',
    description: 'Uso por sistema de archivos y las carpetas que más ocupan.',
    language: 'bash',
    category: 'linux',
    kind: 'command',
    code: 'df -h\ndu -xh --max-depth=1 /srv | sort -h',
    tags: ['linux', 'disco'],
    minutesAgo: 400,
  },
  {
    id: 'demo-snippet-ufw',
    name: 'Reglas básicas con ufw',
    description: 'Cortafuegos del laboratorio: solo SSH y la web interna.',
    language: 'bash',
    category: 'networking',
    kind: 'config',
    code: 'sudo ufw default deny incoming\nsudo ufw default allow outgoing\nsudo ufw allow from 192.168.56.0/24 to any port 22 proto tcp\nsudo ufw allow 443/tcp\nsudo ufw enable\nsudo ufw status verbose',
    tags: ['redes', 'seguridad'],
    minutesAgo: 420,
  },
  {
    id: 'demo-snippet-compose',
    name: 'Pila de servicios con Docker Compose',
    description: 'Servicio web y tarea de ejemplo con reinicio automático.',
    language: 'yaml',
    category: 'docker',
    kind: 'config',
    code: 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "127.0.0.1:8080:80"\n    volumes:\n      - ./sitio:/usr/share/nginx/html:ro\n    restart: unless-stopped',
    tags: ['docker', 'devops'],
    minutesAgo: 440,
  },
];

interface DemoResource {
  id: string;
  title: string;
  url: string;
  description: string;
  category: string;
  tags: string[];
  notes: string[];
  minutesAgo: number;
}

const RESOURCES: DemoResource[] = [
  {
    id: 'demo-resource-nginx',
    title: 'Documentación oficial de nginx',
    url: 'https://nginx.org/en/docs/',
    description: 'Referencia de directivas, módulos y configuración del proxy inverso.',
    category: 'documentation',
    tags: ['nginx', 'redes'],
    notes: ['demo-note-nginx'],
    minutesAgo: 200,
  },
  {
    id: 'demo-resource-restic',
    title: 'Manual de restic',
    url: 'https://restic.readthedocs.io/',
    description: 'Guía de copias incrementales, retención y restauración.',
    category: 'documentation',
    tags: ['backup'],
    notes: ['demo-note-restic'],
    minutesAgo: 210,
  },
  {
    id: 'demo-resource-sshd',
    title: 'Página de manual de sshd_config',
    url: 'https://man.openbsd.org/sshd_config',
    description: 'Lista completa de opciones de configuración del servidor SSH.',
    category: 'reference',
    tags: ['seguridad', 'ssh'],
    notes: ['demo-note-ssh'],
    minutesAgo: 220,
  },
  {
    id: 'demo-resource-compose',
    title: 'Referencia de Docker Compose',
    url: 'https://docs.docker.com/compose/',
    description: 'Sintaxis del archivo compose y órdenes habituales.',
    category: 'reference',
    tags: ['docker', 'devops'],
    notes: ['demo-note-docker'],
    minutesAgo: 230,
  },
  {
    id: 'demo-resource-systemd',
    title: 'Página de manual de systemctl',
    url: 'https://www.freedesktop.org/software/systemd/man/latest/systemctl.html',
    description: 'Todas las opciones de systemctl, con ejemplos.',
    category: 'reference',
    tags: ['linux', 'systemd'],
    notes: ['demo-note-systemd'],
    minutesAgo: 240,
  },
  {
    id: 'demo-resource-fts5',
    title: 'Búsqueda de texto completo en SQLite',
    url: 'https://www.sqlite.org/fts5.html',
    description: 'Cómo funciona FTS5, el índice que usa la búsqueda de NEXUS.',
    category: 'documentation',
    tags: ['sqlite', 'programacion'],
    notes: ['demo-note-lectura'],
    minutesAgo: 250,
  },
];

interface DemoConcept {
  id: string;
  name: string;
  description: string;
  region: string;
  notes: string[];
  links: string[];
}

const CONCEPTS: DemoConcept[] = [
  {
    id: 'demo-concept-321',
    name: 'Regla de copia 3-2-1',
    description:
      'Tres copias de los datos, en dos medios distintos, con una fuera del equipo. Si falta una de las tres, la copia no se considera completa.',
    region: 'systems',
    notes: ['demo-note-restic', 'demo-note-migracion'],
    links: ['demo-concept-iac'],
  },
  {
    id: 'demo-concept-proxy',
    name: 'Proxy inverso',
    description:
      'Un único punto de entrada que reparte las peticiones entre servicios internos. Centraliza TLS, nombres y registros.',
    region: 'networking',
    notes: ['demo-note-nginx', 'demo-note-despliegue'],
    links: ['demo-concept-iac'],
  },
  {
    id: 'demo-concept-privilegio',
    name: 'Principio de menor privilegio',
    description:
      'Cada cuenta y cada servicio recibe solo los permisos que necesita para su tarea. Se revisa al alta y en cada cambio.',
    region: 'cybersecurity',
    notes: ['demo-note-ssh', 'demo-note-alta-usuario'],
    links: ['demo-concept-documentacion'],
  },
  {
    id: 'demo-concept-iac',
    name: 'Infraestructura como código',
    description:
      'La configuración del laboratorio vive en archivos versionados y se aplica de forma repetible, no a mano.',
    region: 'devops',
    notes: ['demo-note-docker', 'demo-note-migracion'],
    links: [],
  },
  {
    id: 'demo-concept-documentacion',
    name: 'Documentación operativa',
    description:
      'Procedimientos cortos, con verificación y vuelta atrás, escritos mientras se hace el trabajo.',
    region: 'general',
    notes: ['demo-note-systemd', 'demo-note-despliegue'],
    links: [],
  },
];

/* --------------------------------------------------------------- helpers */

function iso(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

function pushTag(
  statements: SqlStatement[],
  tagIds: Map<string, string>,
  tags: string[],
): void {
  const timestamp = nowIso();
  for (const raw of tags) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    let id = tagIds.get(name);
    if (!id) {
      id = `${DEMO_PREFIX}tag-${name.replace(/[^a-z0-9]+/g, '-')}`;
      tagIds.set(name, id);
      statements.push({
        sql: 'INSERT OR IGNORE INTO tags(id, name, color, created_at) VALUES (?, ?, NULL, ?)',
        params: [id, name, timestamp],
      });
    }
  }
}

/* ------------------------------------------------------------ load/remove */

/**
 * Inserta la biblioteca de ejemplo. Idempotente: los ids `demo-` evitan
 * duplicados y las notas ya editadas se respetan.
 */
export async function loadDemoLibrary(db: DbClient): Promise<{ notes: number; projects: number; snippets: number; resources: number; concepts: number }> {
  const statements: SqlStatement[] = [];
  const tagIds = new Map<string, string>();

  for (const folder of FOLDERS) {
    const timestamp = iso(11_000);
    statements.push({
      sql: `INSERT OR IGNORE INTO folders(id, name, parent_id, is_system, position, created_at, updated_at)
            VALUES (?, ?, ?, 0, ?, ?, ?)`,
      params: [folder.id, folder.name, folder.parent, folder.position, timestamp, timestamp],
    });
  }

  for (const note of NOTES) {
    const timestamp = iso(note.minutesAgo);
    pushTag(statements, tagIds, note.tags);
    statements.push({
      sql: `INSERT OR IGNORE INTO notes(id, title, content, folder_id, status, is_favorite, word_count, tag_string, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
      params: [
        note.id,
        note.title,
        note.content,
        note.folder,
        note.favorite ? 1 : 0,
        countWords(note.content),
        note.tags.join(' '),
        timestamp,
        timestamp,
      ],
    });
    for (const tag of note.tags) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO note_tags(note_id, tag_id) VALUES (?, ?)',
        params: [note.id, tagIds.get(tag.trim().toLowerCase())!],
      });
    }
  }

  // Relaciones wiki: salen del texto real de las notas, no de una lista aparte.
  const noteTitles = new Map(NOTES.map((note) => [note.title.toLowerCase(), note.id]));
  for (const note of NOTES) {
    const links = new Set<string>();
    for (const match of note.content.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) {
      const target = noteTitles.get((match[1] ?? '').trim().toLowerCase());
      if (target && target !== note.id) links.add(target);
    }
    for (const target of links) {
      statements.push({
        sql: `INSERT OR IGNORE INTO note_links(source_id, target_id, created_at, kind)
              VALUES (?, ?, ?, 'wiki')`,
        params: [note.id, target, iso(note.minutesAgo)],
      });
    }
  }

  // Un enlace manual para mostrar que el Universo distingue su origen.
  statements.push({
    sql: `INSERT OR IGNORE INTO note_links(source_id, target_id, created_at, kind)
          VALUES (?, ?, ?, 'manual')`,
    params: ['demo-note-lectura', 'demo-note-systemd', iso(500)],
  });

  for (const project of PROJECTS) {
    const timestamp = iso(project.minutesAgo);
    statements.push({
      sql: `INSERT OR IGNORE INTO projects(id, name, description, status, technologies, objectives, documentation, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        project.id,
        project.name,
        project.description,
        project.status,
        JSON.stringify(project.technologies),
        project.objectives,
        project.documentation,
        timestamp,
        timestamp,
      ],
    });
    for (const noteId of project.notes) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO project_notes(project_id, note_id, created_at) VALUES (?, ?, ?)',
        params: [project.id, noteId, timestamp],
      });
    }
    statements.push({
      sql: `INSERT OR IGNORE INTO activity_log(id, entity_type, entity_id, action, title, created_at)
            VALUES (?, 'project', ?, 'created', ?, ?)`,
      params: [`${project.id}-activity`, project.id, project.name, timestamp],
    });
  }

  for (const snippet of SNIPPETS) {
    const timestamp = iso(snippet.minutesAgo);
    pushTag(statements, tagIds, snippet.tags);
    statements.push({
      sql: `INSERT OR IGNORE INTO snippets(id, name, description, language, category, kind, code, tag_string, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        snippet.id,
        snippet.name,
        snippet.description,
        snippet.language,
        snippet.category,
        snippet.kind,
        snippet.code,
        snippet.tags.join(' '),
        timestamp,
        timestamp,
      ],
    });
    for (const tag of snippet.tags) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO snippet_tags(snippet_id, tag_id) VALUES (?, ?)',
        params: [snippet.id, tagIds.get(tag.trim().toLowerCase())!],
      });
    }
  }

  for (const resource of RESOURCES) {
    const timestamp = iso(resource.minutesAgo);
    pushTag(statements, tagIds, resource.tags);
    statements.push({
      sql: `INSERT OR IGNORE INTO resources(id, title, url, url_normalized, description, category, tag_string, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        resource.id,
        resource.title,
        resource.url,
        resource.url.replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase(),
        resource.description,
        resource.category,
        resource.tags.join(' '),
        timestamp,
        timestamp,
      ],
    });
    for (const tag of resource.tags) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO resource_tags(resource_id, tag_id) VALUES (?, ?)',
        params: [resource.id, tagIds.get(tag.trim().toLowerCase())!],
      });
    }
    for (const noteId of resource.notes) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO resource_notes(resource_id, note_id, created_at) VALUES (?, ?, ?)',
        params: [resource.id, noteId, timestamp],
      });
    }
  }

  // Las notas de la bóveda se enlazan después de insertar los comandos, porque
  // la clave foránea de `note_snippets` exige que el comando exista antes.
  const snippetNotes: [string, string][] = [
    ['demo-note-restic', 'demo-snippet-restic'],
    ['demo-note-ssh', 'demo-snippet-sshd'],
    ['demo-note-docker', 'demo-snippet-compose'],
    ['demo-note-systemd', 'demo-snippet-systemd-reinicio'],
    ['demo-note-nginx', 'demo-snippet-nginx-logs'],
    ['demo-note-ip', 'demo-snippet-puertos'],
  ];
  for (const [noteId, snippetId] of snippetNotes) {
    statements.push({
      sql: 'INSERT OR IGNORE INTO note_snippets(note_id, snippet_id) VALUES (?, ?)',
      params: [noteId, snippetId],
    });
  }

  // Todos los conceptos primero: un concepto puede enlazar con otro que venga
  // más adelante en la lista, y la clave foránea exige que ya exista.
  const conceptTimestamp = iso(9000);
  for (const concept of CONCEPTS) {
    statements.push({
      sql: `INSERT OR IGNORE INTO concepts(id, name, description, region, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      params: [concept.id, concept.name, concept.description, concept.region, conceptTimestamp, conceptTimestamp],
    });
  }
  for (const concept of CONCEPTS) {
    for (const noteId of concept.notes) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO concept_notes(concept_id, note_id, created_at) VALUES (?, ?, ?)',
        params: [concept.id, noteId, conceptTimestamp],
      });
    }
    for (const target of concept.links) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO concept_links(source_id, target_id, created_at) VALUES (?, ?, ?)',
        params: [concept.id, target, conceptTimestamp],
      });
    }
  }

  const activity: [string, string, string, number][] = [
    ['demo-note-laboratorio', 'note', 'created', 35],
    ['demo-note-nginx', 'note', 'updated', 180],
    ['demo-note-restic', 'note', 'updated', 300],
    ['demo-note-despliegue', 'note', 'created', 600],
  ];
  for (const [id, type, action, minutesAgo] of activity) {
    const title = NOTES.find((note) => note.id === id)?.title ?? id;
    statements.push({
      sql: `INSERT OR IGNORE INTO activity_log(id, entity_type, entity_id, action, title, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      params: [`${DEMO_PREFIX}activity-${id}-${action}`, type, id, action, title, iso(minutesAgo)],
    });
  }

  statements.push({
    sql: `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    params: [DEMO_SETTING, JSON.stringify({ version: 1, loadedAt: nowIso() }), nowIso()],
  });

  await db.batch(statements);
  return {
    notes: NOTES.length,
    projects: PROJECTS.length,
    snippets: SNIPPETS.length,
    resources: RESOURCES.length,
    concepts: CONCEPTS.length,
  };
}

/**
 * Quita solo las filas creadas por la biblioteca de ejemplo. Lo que haya
 * escrito la persona que usa la app se conserva, incluidas sus etiquetas.
 */
export async function removeDemoLibrary(db: DbClient): Promise<{ removed: number }> {
  const tables = [
    { table: 'notes', id: 'id' },
    { table: 'projects', id: 'id' },
    { table: 'snippets', id: 'id' },
    { table: 'resources', id: 'id' },
    { table: 'concepts', id: 'id' },
  ];
  let removed = 0;
  for (const { table, id } of tables) {
    const result = await db.run(`DELETE FROM ${table} WHERE ${id} LIKE ?`, [`${DEMO_PREFIX}%`]);
    removed += result.changes;
  }
  // Notes and snippets are gone, so their tags may now be unused.
  await db.run(`DELETE FROM tags
                 WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)
                   AND id NOT IN (SELECT DISTINCT tag_id FROM snippet_tags)
                   AND id NOT IN (SELECT DISTINCT tag_id FROM resource_tags)`);
  await db.run('DELETE FROM activity_log WHERE entity_id LIKE ?', [`${DEMO_PREFIX}%`]);
  // Demo events must not survive as if they were real memory history.
  await db.run('DELETE FROM memory_events WHERE entity_id LIKE ?', [`${DEMO_PREFIX}%`]);
  await db.run('DELETE FROM memory_sequences WHERE id LIKE ?', [`${DEMO_PREFIX}%`]);
  await db.run('DELETE FROM settings WHERE key = ?', [DEMO_SETTING]);
  return { removed };
}

export interface DemoStatus {
  loaded: boolean;
  notes: number;
  projects: number;
  snippets: number;
  resources: number;
  concepts: number;
  totalNotes: number;
}

/** Cuánto contenido de ejemplo queda en la biblioteca. */
export async function demoStatus(db: DbClient): Promise<DemoStatus> {
  const counts = await db.all<{ total: number }>('SELECT COUNT(*) AS total FROM notes');
  const rows = await Promise.all(
    ['notes', 'projects', 'snippets', 'resources', 'concepts'].map(async (table) => {
      const result = await db.all<{ total: number }>(
        `SELECT COUNT(*) AS total FROM ${table} WHERE id LIKE ?`,
        [`${DEMO_PREFIX}%`],
      );
      return [table, result[0]?.total ?? 0] as const;
    }),
  );
  const byTable = Object.fromEntries(rows) as Record<string, number>;
  const notes = byTable.notes ?? 0;
  return {
    loaded: Object.values(byTable).some((value) => value > 0),
    notes,
    projects: byTable.projects ?? 0,
    snippets: byTable.snippets ?? 0,
    resources: byTable.resources ?? 0,
    concepts: byTable.concepts ?? 0,
    totalNotes: counts[0]?.total ?? 0,
  };
}

/**
 * Carga la demo la primera vez que arranca la app. No toca una biblioteca que
 * ya tenga contenido.
 */
export async function seedDemoOnFirstRun(db: DbClient): Promise<boolean> {
  const status = await demoStatus(db);
  const settings = await db.all<{ key: string }>('SELECT key FROM settings WHERE key = ?', [DEMO_SETTING]);
  if (status.loaded || settings.length || status.totalNotes > 0) return false;
  await loadDemoLibrary(db);
  return true;
}
