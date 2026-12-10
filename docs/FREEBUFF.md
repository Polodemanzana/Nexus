# Freebuff como proveedor de IA

## Qué se comprobó

Comprobado el 9 de diciembre de 2026 en la documentación pública de Freebuff:

- **Sí existe una API oficial para aplicaciones.** La página de claves de Freebuff la describe como
  «an OpenAI-compatible endpoint, with a key you create and fund in your account at
  freebuff.com/account/api». Es una API de desarrollador, con créditos propios, separada de las
  horas de los planes.
  Fuente: <https://docs.freebuff.page/api-keys/> y
  <https://docs.freebuff.page/account/#api>.
- **La autenticación es una clave Bearer.** La clave se crea en `freebuff.com/?settings=api`
  (Developer API), se muestra una sola vez y se factura a su propietario.
- **La API es compatible con OpenAI.** Usa el formato de `/chat/completions` y los identificadores
  de modelo de Freebuff, por ejemplo `deepseek/deepseek-v4-flash`
  (<https://docs.freebuff.page/models/>).
- **Los términos separan el acceso gratuito de la API.** El uso gratuito es para uso humano a
  través de los productos oficiales. Está prohibido llamar a los servidores gratuitos «directly or
  through scripts, custom clients, wrappers, integrations, or third-party software». Por eso NEXUS
  no usa sesiones gratuitas, no imita al cliente de Freebuff y no usa proxies de terceros.
  Fuente: <https://freebuff.com/terms-of-service>.

## Cómo se integra

`AiProviderKind` incluye `freebuff`. Se comporta como un proveedor compatible con OpenAI, con estas
diferencias:

- La interfaz lo presenta como **Freebuff (API oficial)** y avisa de que usa la clave y los créditos
  del usuario.
- Exige una **URL base** y una **clave**. La URL base se copia de la cuenta de Freebuff, porque la
  documentación pública no publica un host fijo y la página de la cuenta solo se ve tras iniciar
  sesión. NEXUS no adivina ni sondea endpoints.
- La prueba de conexión consulta `/models` y comprueba que hay clave, URL y consentimiento remoto.
- La clave se guarda cifrada con AES-256-GCM en el equipo y nunca se devuelve al navegador.
- El envío de texto de notas sigue exigiendo «Permitir proveedor remoto».
- Freebuff no se ofrece para embeddings: el índice vectorial sigue en Ollama, una API compatible o
  el índice léxico local. El RAG y las citas no cambian.

No se añadió ninguna dependencia ni se accedió a endpoints privados.

## Limitaciones

- **No hay URL base pública verificable.** `api.freebuff.com` no resuelve y
  `freebuff.com/provider/v1` devuelve 404. La URL exacta aparece en la cuenta autenticada. Por eso
  el campo empieza vacío y el usuario la pega. Es una decisión deliberada, no un fallo.
- **Sin clave no se puede probar el chat real.** En este entorno no hay cuenta ni créditos de
  Freebuff. Se comprobó la validación, el guardado cifrado y la prueba de conexión; no se envió una
  pregunta a Freebuff.
- **Los modelos disponibles pueden cambiar.** El valor inicial
  `deepseek/deepseek-v4-flash` es un identificador documentado, pero el catálogo de la cuenta manda.
- **Los embeddings no están cubiertos** por la API documentada. No se inventó un endpoint.
- **No se implementó el SDK de agentes de Codebuff.** NEXUS solo necesita chat; un agente añadiría
  herramientas y permisos que la app no usa.
