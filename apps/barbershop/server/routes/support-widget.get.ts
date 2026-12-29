import { barbershopSupportAppearance } from '../../utils/dobrodesk'

export default defineEventHandler((event) => {
  if (getRequestURL(event).hostname !== 'www.soulcuts.com.ua') throw createError({ statusCode: 404 })
  const config = useRuntimeConfig(event)
  const parentOrigin = new URL(config.public.siteUrl).origin
  const integrationId = config.public.dobrodeskIntegrationId
  if (!config.public.dobrodeskEnabled || !/^wgt_[a-zA-Z0-9_-]+$/.test(integrationId)) throw createError({ statusCode: 404 })
  setResponseHeaders(event, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'unsafe-inline' https://widget.dobrodesk.com; style-src 'unsafe-inline'; frame-src https://widget.dobrodesk.com; connect-src https://widget.dobrodesk.com wss://widget.dobrodesk.com; img-src https: data:; base-uri 'none'; form-action https://widget.dobrodesk.com; frame-ancestors ${parentOrigin}`,
  })
  const serialized = JSON.stringify({ parentOrigin, integrationId, appearance: barbershopSupportAppearance }).replace(/</g, '\\u003c')
  return `<!doctype html><html><head><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden}#dobrodesk-widget-frame{inset:0!important;width:100%!important;height:100%!important;max-height:100%!important}#handoff{position:fixed;z-index:2147483647;top:62px;left:10px;right:10px;padding:12px;border-radius:8px;background:#181818;color:#fff;font:15px/1.4 system-ui;pointer-events:none}</style></head><body><div role="status" aria-live="polite"><div id="handoff" hidden></div></div><script>
    const config = ${serialized};
    const send = (type, extra = {}) => parent.postMessage({source:'soulcuts-support',type,...extra}, config.parentOrigin);
    window.DobroDeskWidget = [];
    const command = (name, value) => typeof window.DobroDeskWidget === 'function' ? window.DobroDeskWidget(name, value) : window.DobroDeskWidget.push([name, value]);
    let locale = 'uk', waiting = false, timer;
    const notice = document.getElementById('handoff');
    function updateHandoff(next) {
      if (waiting === next) return;
      waiting = next;
      clearTimeout(timer);
      notice.hidden = !waiting;
      if (!waiting) return;
      notice.textContent = locale === 'en' ? 'Your question has been passed to our team. Keep the chat open for a reply.' : 'Ваше запитання передано команді. Залиште чат відкритим, щоб побачити відповідь.';
      timer = setTimeout(() => { notice.hidden = true }, 9000);
    }
    const methods = new Set(['open','close','show','hide','setLocale','setLauncherVisibility']);
    window.addEventListener('message', event => {
      if(event.source !== parent || event.origin !== config.parentOrigin || event.data?.source !== 'soulcuts-support' || !methods.has(event.data.command)) return;
      const {command:name,value} = event.data;
      if(name === 'setLocale' && !['uk','en'].includes(value)) return;
      if(name === 'setLauncherVisibility' && typeof value !== 'boolean') return;
      if (name === 'setLocale') locale = value;
      if (name === 'hide' || name === 'close') updateHandoff(false);
      command(name, value);
    });
    window.addEventListener('dobrodesk:ready', event => { if(event.detail?.integrationId === config.integrationId) send('ready') });
    window.addEventListener('dobrodesk:error', () => send('error'));
    window.addEventListener('dobrodesk:event', event => {
      if (event.detail?.integrationId !== config.integrationId) return;
      const detail = event.detail.event;
      if (detail?.type === 'closed' || detail?.type === 'conversationStarted') updateHandoff(false);
      if (detail?.type === 'closed') send('closed');
      if (detail?.type === 'handoffStateChanged' && detail.supportState) updateHandoff(detail.supportState === 'waiting-for-teammate');
    });
    window.addEventListener('dobrodesk:state', event => {
      if(event.detail?.integrationId !== config.integrationId) return;
      const state = event.detail.state;
      send('presentation', {open:state?.presentation === 'panel' && state?.visible === true});
    });
    const script = document.createElement('script');
    script.src = 'https://widget.dobrodesk.com/widget/loader/v1.min.js';
    script.dataset.dobrodeskIntegration = config.integrationId;
    script.dataset.dobrodeskLocale = 'uk';
    script.dataset.dobrodeskLauncher = 'hidden';
    script.dataset.dobrodeskAppearance = JSON.stringify(config.appearance);
    script.onerror = () => send('error');
    document.head.append(script);
  </script></body></html>`
})
