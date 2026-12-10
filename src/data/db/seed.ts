import type { DbClient } from './driver';
import { nowIso } from '@/lib/utils';

/**
 * Contenido inicial: carpetas del sistema y las diez plantillas de arranque.
 * No se insertan notas, proyectos ni estadísticas de ejemplo: cada número del
 * panel debe salir de datos que ha creado el usuario.
 */

const INBOX_ID = 'folder-inbox';
const KNOWLEDGE_ID = 'folder-knowledge';

interface SeedTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  content: string;
}

const TEMPLATES: SeedTemplate[] = [
  {
    id: 'tpl-general',
    name: 'Nota general',
    description: 'Un punto de partida limpio para cualquier idea.',
    icon: 'file-text',
    content: `# {{title}}

## Resumen
Escribe la idea clave en dos o tres frases.

## Detalles
- 

## Próximos pasos
- [ ] 

## Relacionado
- [[]]
`,
  },
  {
    id: 'tpl-technical-doc',
    name: 'Documentación técnica',
    description: 'Documentación estructurada de un sistema o componente.',
    icon: 'book-open',
    content: `# {{title}}

## Descripción general
Qué hace este componente y por qué existe.

## Requisitos
- 

## Arquitectura
Describe las partes, sus responsabilidades y cómo se comunican.

\`\`\`text
cliente -> api -> base de datos
\`\`\`

## Configuración
| Clave | Valor por defecto | Descripción |
| ----- | ----------------- | ----------- |
|       |                   |             |

## Operación
### Inicio
\`\`\`bash
# comando
\`\`\`

### Verificación
\`\`\`bash
# comando
\`\`\`

## Diagnóstico
| Síntoma | Causa | Solución |
| ------- | ----- | -------- |
|         |       |          |

## Relacionado
- [[]]
`,
  },
  {
    id: 'tpl-server-setup',
    name: 'Configuración de servidor',
    description: 'Registra el estado y la configuración de un servidor.',
    icon: 'server',
    content: `# {{title}}

## Host
| Campo | Valor |
| ----- | ----- |
| Nombre | |
| IP | |
| SO | |
| Función | |
| Entorno | |

## Hardware
- CPU:
- RAM:
- Disco:

## Red
| Interfaz | Dirección | Uso |
| -------- | --------- | --- |
|          |           |     |

## Servicios
| Servicio | Puerto | Unidad | Notas |
| -------- | ------ | ------ | ----- |
|          |        |        |       |

## Paquetes instalados
\`\`\`bash
# dpkg -l | grep -E 'nginx|postgres'
\`\`\`

## Lista de endurecimiento
- [ ] Solo autenticación con clave SSH
- [ ] Cortafuegos activo
- [ ] Actualizaciones de seguridad automáticas
- [ ] Copias de seguridad verificadas
- [ ] Registros centralizados

## Registro de cambios
| Fecha | Cambio | Autor |
| ----- | ------ | ----- |
|       |        |       |
`,
  },
  {
    id: 'tpl-incident',
    name: 'Resolución de incidentes',
    description: 'Recoge un incidente, su causa y la solución.',
    icon: 'siren',
    content: `# {{title}}

## Resumen
| Campo | Valor |
| ----- | ----- |
| Fecha | |
| Gravedad | |
| Sistema | |
| Impacto | |
| Duración | |

## Síntomas
- 

## Cronología
| Hora | Evento |
| ---- | ------ |
|      |        |

## Diagnóstico
\`\`\`bash
# comandos usados para diagnosticar
\`\`\`

## Causa raíz


## Solución
\`\`\`bash
# comandos aplicados
\`\`\`

## Verificación
- 

## Prevención
- [ ] 

## Referencias
- 
`,
  },
  {
    id: 'tpl-linux-commands',
    name: 'Comandos de Linux',
    description: 'Una hoja de referencia de comandos para un área concreta.',
    icon: 'terminal',
    content: `# {{title}}

## Contexto
Cuándo y por qué se usan estos comandos.

## Comandos
### Inspeccionar
\`\`\`bash
# uso del sistema de archivos
df -h
du -sh /var/log/* | sort -h
\`\`\`

### Cambiar
\`\`\`bash
# reiniciar una unidad y seguir los registros
systemctl restart nginx && journalctl -u nginx -f
\`\`\`

## Notas de seguridad
- 

## Relacionado
- [[]]
`,
  },
  {
    id: 'tpl-script',
    name: 'Script',
    description: 'Documenta un script con uso, entradas y salidas.',
    icon: 'code',
    content: `# {{title}}

## Propósito
Qué automatiza el script.

## Uso
\`\`\`bash
./script.sh --entrada valor
\`\`\`

## Entradas
| Argumento | Obligatorio | Descripción |
| --------- | ----------- | ----------- |
|           |             |             |

## Código
\`\`\`bash
#!/usr/bin/env bash
set -euo pipefail

main() {
  echo "hola"
}

main "$@"
\`\`\`

## Pruebas
- 

## Límites conocidos
- 
`,
  },
  {
    id: 'tpl-security-research',
    name: 'Investigación de ciberseguridad',
    description: 'Notas estructuradas para un tema o un trabajo de seguridad.',
    icon: 'shield',
    content: `# {{title}}

## Alcance
| Campo | Valor |
| ----- | ----- |
| Objetivo | |
| Autorización | |
| Ventana | |

## Objetivo


## Reconocimiento
\`\`\`bash
# comandos
\`\`\`

## Hallazgos
| ID | Gravedad | Hallazgo | Evidencia |
| -- | -------- | -------- | --------- |
|    |          |          |           |

## Análisis


## Remediación
- [ ] 

## Lecciones aprendidas
- 

## Nota legal
Prueba solo sistemas para los que tengas autorización.
`,
  },
  {
    id: 'tpl-project-doc',
    name: 'Documentación de proyecto',
    description: 'Describe objetivos, stack, decisiones y estado.',
    icon: 'folder-kanban',
    content: `# {{title}}

## Objetivo
Un párrafo. Qué entrega el proyecto.

## Estado
| Campo | Valor |
| ----- | ----- |
| Fase | |
| Responsable | |
| Inicio | |

## Stack
- 

## Decisiones de arquitectura
| Decisión | Motivo | Fecha |
| -------- | ------ | ----- |
|          |        |       |

## Hitos
- [ ] 
- [ ] 

## Riesgos
| Riesgo | Impacto | Mitigación |
| ------ | ------- | ---------- |
|        |         |            |

## Notas relacionadas
- [[]]
`,
  },
  {
    id: 'tpl-learning',
    name: 'Resumen de aprendizaje',
    description: 'Consolida lo que has aprendido en una sesión.',
    icon: 'graduation-cap',
    content: `# {{title}}

## Qué he estudiado


## Conceptos clave
1. 
2. 
3. 

## Ejemplos
\`\`\`text
ejemplo
\`\`\`

## Dudas pendientes
- 

## Práctica
- [ ] 

## Relacionado
- [[]]
`,
  },
  {
    id: 'tpl-tutorial',
    name: 'Tutorial',
    description: 'Recorrido paso a paso con verificación.',
    icon: 'list-ordered',
    content: `# {{title}}

## Qué vas a construir


## Requisitos
- 

## Pasos
### 1. Preparar
\`\`\`bash
# comando
\`\`\`

### 2. Configurar
\`\`\`bash
# comando
\`\`\`

### 3. Verificar
\`\`\`bash
# comando
\`\`\`

## Resultado


## Diagnóstico
| Problema | Solución |
| -------- | -------- |
|          |          |

## Referencias
- 
`,
  },
];

export async function seedDefaults(db: DbClient): Promise<void> {
  const timestamp = nowIso();

  await db.run(
    `INSERT OR IGNORE INTO folders(id, name, parent_id, is_system, position, created_at, updated_at)
     VALUES (?, ?, NULL, 1, 0, ?, ?)`,
    [INBOX_ID, 'Bandeja de entrada', timestamp, timestamp],
  );
  await db.run(
    `INSERT OR IGNORE INTO folders(id, name, parent_id, is_system, position, created_at, updated_at)
     VALUES (?, ?, NULL, 1, 1, ?, ?)`,
    [KNOWLEDGE_ID, 'Base de conocimiento', timestamp, timestamp],
  );

  for (const template of TEMPLATES) {
    await db.run(
      `INSERT OR IGNORE INTO templates(id, name, description, icon, content, is_system, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      [template.id, template.name, template.description, template.icon, template.content, timestamp, timestamp],
    );
  }
}

export const INBOX_FOLDER_ID = INBOX_ID;
export const KNOWLEDGE_FOLDER_ID = KNOWLEDGE_ID;
