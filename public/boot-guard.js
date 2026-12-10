/**
 * Guardia de arranque de NEXUS.
 *
 * Es un script clásico, del mismo origen, que se ejecuta antes que la interfaz.
 * Si el bundle de React no llega a montar (error de carga, error de sintaxis o
 * una excepción al iniciar), la ventana no se queda de un color liso: muestra
 * el motivo en pantalla para que se pueda copiar y enviar.
 *
 * No conoce React ni la API. No cambia nada cuando la aplicación arranca bien.
 */
(function () {
  var problems = [];
  var mounted = false;

  function record(message) {
    var text = String(message || '').trim();
    if (!text) return;
    if (problems.indexOf(text) !== -1) return;
    problems.push(text);
  }

  // Errores de ejecución y de carga de recursos (tercer argumento true para
  // escuchar también el evento `error` de <script> y <link>).
  window.addEventListener(
    'error',
    function (event) {
      var target = event.target;
      if (target && target !== window && (target.tagName === 'SCRIPT' || target.tagName === 'LINK')) {
        var resource = target.src || target.href || '';
        // Solo lo que viene del propio paquete: un recurso externo no explica
        // que la interfaz no arranque.
        if (resource.indexOf(location.origin) !== 0) return;
        record('No se pudo cargar ' + resource.replace(location.origin, ''));
        return;
      }
      if (event.message) {
        var where = '';
        if (event.filename) {
          where = ' · ' + event.filename.split('/').pop() + ':' + event.lineno;
        }
        record(event.message + where);
      }
    },
    true,
  );

  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    record(reason && reason.message ? reason.message : reason);
  });

  function panelHtml() {
    var rows = problems
      .slice(0, 6)
      .map(function (text) {
        return '<li>' + escapeHtml(text) + '</li>';
      })
      .join('');
    if (!rows) {
      rows = '<li>La interfaz no llegó a dibujarse y no hay mensaje de error registrado.</li>';
    }
    return [
      '<div style="max-width:640px;padding:26px 28px;border:1px solid #4a3526;border-radius:14px;background:#221710;color:#efe3ce;',
      'font-family:\'Segoe UI\',system-ui,sans-serif;font-size:13px;line-height:1.6;box-shadow:0 24px 60px -24px rgba(0,0,0,0.8)">',
      '<p style="margin:0 0 6px;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#c6a76a">NEXUS · arranque</p>',
      '<h1 style="margin:0 0 10px;font-size:18px;font-weight:600">La interfaz no se ha cargado</h1>',
      '<p style="margin:0 0 10px;color:#c4b19a">La ventana está abierta, pero el código de la aplicación no llegó a ejecutarse.</p>',
      '<ul style="margin:0 0 14px 18px;padding:0;color:#e3b7a8;font-family:Consolas,\'Cascadia Mono\',monospace;font-size:11.5px">',
      rows,
      '</ul>',
      '<p style="margin:0 0 6px;color:#c4b19a">Qué puedes hacer:</p>',
      '<ol style="margin:0 0 14px 18px;padding:0;color:#c4b19a">',
      '<li>Pulsa <strong>Reintentar</strong>.</li>',
      '<li>Cierra NEXUS, vuelve a abrirlo y espera unos segundos.</li>',
      '<li>Pulsa <strong>F12</strong> y copia lo que aparezca en la pestaña «Consola».</li>',
      '</ol>',
      '<p style="margin:0 0 10px;color:#c4b19a">Si el problema continúa, envía este diagnóstico:</p>',
      '<pre style="margin:0 0 12px;padding:9px 11px;border:1px solid #4a3526;border-radius:8px;background:#170f0a;color:#e8dfd0;',
      'font-family:Consolas,\'Cascadia Mono\',monospace;font-size:11px;white-space:pre-wrap;word-break:break-word">',
      escapeHtml(diagnostics()),
      '</pre>',
      '<p style="margin:0;color:#9d8b76;font-size:11.5px">Datos y registro: <code>%APPDATA%\\NEXUS\\logs\\nexus-service.log</code></p>',
      '<p style="margin:14px 0 0"><button type="button" onclick="location.reload()" ',
      'style="padding:8px 16px;border:1px solid #6b533b;border-radius:8px;background:#2f2117;color:#f0e9dd;font-size:12.5px;cursor:pointer">',
      'Reintentar</button></p>',
      '</div>',
    ].join('');
  }

  function diagnostics() {
    var api = window.__NEXUS_API_BASE__;
    return (
      'navegador: ' + navigator.userAgent + '\n' +
      'api local: ' + (typeof api === 'string' && api ? api : 'no inyectada') + '\n' +
      'origen: ' + location.origin + '\n' +
      'script: ' + (window.__NEXUS_DESKTOP__ ? 'escritorio' : 'navegador')
    );
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function show() {
    var root = document.getElementById('root');
    var host = root || document.body;
    if (!host) return;
    var wrapper = document.createElement('div');
    wrapper.setAttribute('data-nexus-boot-error', 'true');
    wrapper.style.cssText =
      'position:fixed;inset:0;display:grid;place-items:center;padding:24px;background:#1a110c;z-index:2147483647';
    wrapper.innerHTML = panelHtml();
    host.appendChild(wrapper);
  }

  // La aplicación está viva en cuanto React escribe el primer nodo en #root.
  function watchMount() {
    var root = document.getElementById('root');
    if (!root) return false;
    if (root.childElementCount > 0) {
      mounted = true;
      return true;
    }
    return false;
  }

  var observer = null;
  if (typeof MutationObserver === 'function') {
    var start = function () {
      var root = document.getElementById('root');
      if (!root || observer) return;
      observer = new MutationObserver(function () {
        if (watchMount() && observer) {
          observer.disconnect();
          observer = null;
        }
      });
      observer.observe(root, { childList: true });
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start);
    } else {
      start();
    }
  }

  // Margen para que la interfaz monte sin ruido en equipos lentos.
  window.setTimeout(function () {
    if (mounted || watchMount()) return;
    console.error('[NEXUS] la interfaz no montó:', problems);
    show();
  }, 4000);
})();
