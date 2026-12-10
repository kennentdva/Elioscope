// Elioscope's book frame around wakfu.guide (translated by Google) in the `dungeon-guide`
// window. Runs inside their page, at document start, main frame only.
// - Only restyles and hides parts of the page (menus, sidebar, Google's bar); never copies text.
// - The page's text is read only to show the chapter title, always through `textContent`.
// - The window has no OS frame: drag, minimize and close go through the three window
//   permissions of the `dungeon-guide` capability, and nothing else of Elioscope.
(() => {
  if (window.__elioscopeFrame) return;
  window.__elioscopeFrame = true;

  const css = `
:root { color-scheme: light !important; --ink: #3a2814; --ink-soft: #6e5434; --rust: #8a3b12; --gold: #e9c77b;
  --leather: #3b2414; --parch: #f4e6c3; --edge: #6a4a26; }
html, body { background: #2a1a0e !important; top: 0 !important; margin-top: 0 !important; overflow-x: hidden !important; }
article main img, article main table { max-width: 100% !important; height: auto; }
#gt-nvframe, .skiptranslate, .goog-te-banner-frame, .uwy, [class^="uw-s"], .nav-container, aside.sidebar-container,
nav.hextra-toc, footer.hextra-footer, .mobile-menu-overlay, article main > .hx-mt-16 { display: none !important; }
body > .hx-mx-auto { max-width: none !important; }
article { max-width: none !important; padding: 58px 18px 28px !important; background: transparent !important; }
article main { max-width: 760px !important; margin: 0 auto !important; padding: 30px 34px 40px !important; border-radius: 6px;
  background: radial-gradient(ellipse at 20% 0%, rgba(255,250,232,.9), transparent 55%),
    radial-gradient(ellipse at 100% 100%, rgba(170,120,60,.25), transparent 60%),
    radial-gradient(circle at 85% 18%, rgba(150,100,40,.10) 0 40px, transparent 41px), var(--parch) !important;
  box-shadow: 0 0 0 1px #c9a56a, 0 0 0 5px #8b6a3c, 0 0 0 6px #3b2414, inset 0 0 60px rgba(120,80,30,.35), 0 18px 40px rgba(0,0,0,.55) !important; }
article main { color: var(--ink) !important; }
article main * { color: var(--ink) !important; background-color: transparent !important; border-color: rgba(106,74,38,.35) !important;
  font-family: "Palatino Linotype", "Book Antiqua", Georgia, serif !important; }
article main h1, article main h2, article main h3, article main h4 { color: var(--rust) !important; letter-spacing: .01em; scroll-margin-top: 64px; }
article main h2 { font-size: 1.6rem !important; margin-top: 2.4em !important; padding-bottom: .35em !important; text-align: center;
  border-bottom: 0 !important; background: linear-gradient(90deg, transparent, var(--edge) 20%, var(--edge) 80%, transparent) bottom / 100% 1px no-repeat !important; }
article main h2::after { content: "❖"; display: block; margin: .3em auto -.95em; width: 1.6em; color: var(--edge) !important; background: var(--parch) !important; font-size: .8rem; }
article main [id] { scroll-margin-top: 64px; }
article main a { color: var(--rust) !important; text-decoration-color: rgba(138,59,18,.4) !important; }
article main strong, article main b { color: #5a2c0c !important; }
article main li::marker { color: var(--edge); }
article main img { border: 2px solid #8b6a3c !important; border-radius: 4px; box-shadow: 0 3px 8px rgba(60,35,10,.35); background: #fff8 !important; }
article main hr { border: 0 !important; height: 1px; background: linear-gradient(90deg, transparent, var(--edge), transparent) !important; }
article main table { border-collapse: collapse; }
article main th, article main td { border: 1px solid rgba(106,74,38,.35) !important; padding: 4px 8px; }
::-webkit-scrollbar { width: 12px; } ::-webkit-scrollbar-track { background: #2a1a0e; }
::-webkit-scrollbar-thumb { background: linear-gradient(90deg, #8b6a3c, #c9a56a, #8b6a3c); border-radius: 6px; border: 2px solid #2a1a0e; }
html::after { content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;
  border: 5px solid var(--leather); box-shadow: inset 0 0 0 1px #c9a56a, inset 0 0 0 3px #5a3a1c; }
#eli-bar { position: fixed; top: 0; left: 0; right: 0; height: 42px; z-index: 2147483647; display: flex; align-items: center; gap: 8px;
  padding: 0 8px 0 14px; user-select: none; cursor: grab; color: var(--gold);
  background: linear-gradient(#5a3a1f, #3b2414 60%, #2c1a0c); border-bottom: 2px solid #c9a56a;
  box-shadow: 0 1px 0 #5a3a1c, 0 4px 10px rgba(0,0,0,.5); font: 600 14px "Palatino Linotype", Georgia, serif; }
#eli-bar::before, #eli-bar::after { content: ""; position: absolute; bottom: -9px; width: 16px; height: 16px; border-radius: 50%;
  background: radial-gradient(circle, #3b2414 0 3px, #e9c77b 4px 5px, #8b6a3c 6px 8px); }
#eli-bar::before { left: -2px; } #eli-bar::after { right: -2px; }
#eli-bar .eli-seal { width: 24px; height: 24px; border-radius: 50%; flex: none; display: grid; place-items: center; font-size: 13px;
  color: #3b2414; background: radial-gradient(circle at 35% 30%, #ffe7a8, #c99a45 60%, #8b6a3c); box-shadow: 0 0 0 1px #2c1a0c; }
#eli-bar .eli-title { flex: 1; min-width: 0; display: grid; line-height: 1.1; pointer-events: none; }
#eli-bar .eli-title b { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 14.5px; color: #ffe7a8; text-shadow: 0 1px 0 #000; }
#eli-bar .eli-title small { font: italic 11px Georgia, serif; color: #c9a56a; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#eli-bar button { flex: none; height: 26px; min-width: 26px; padding: 0 8px; border-radius: 4px; cursor: pointer;
  border: 1px solid #c9a56a; color: #ffe7a8; background: linear-gradient(#6e4826, #3b2414); font: 600 12px Georgia, serif; }
#eli-bar button:hover { background: linear-gradient(#8b5a2e, #4d2e18); }
#eli-bar button:focus-visible { outline: 2px solid #ffe7a8; outline-offset: 1px; }
#eli-bar button.eli-close:hover { background: linear-gradient(#a3341c, #5e1a0c); }
@media (prefers-reduced-motion: no-preference) {
  #eli-bar { animation: eli-in .25s ease-out; } article main { animation: eli-page .35s ease-out; }
  @keyframes eli-in { from { opacity: 0; transform: translateY(-8px); } }
  @keyframes eli-page { from { opacity: 0; transform: translateY(10px); } }
}`;
  // At document start there is no <html> yet: add the style as soon as the page has a root,
  // and again if the page's own scripts replace <head>.
  const addStyle = () => {
    if (document.getElementById('eli-style')) return true;
    const root = document.head || document.documentElement;
    if (!root) return false;
    const style = document.createElement('style');
    style.id = 'eli-style';
    style.textContent = css;
    root.appendChild(style);
    return true;
  };
  if (!addStyle()) {
    const waiting = new MutationObserver(() => { if (addStyle()) waiting.disconnect(); });
    waiting.observe(document, { childList: true, subtree: true });
  }

  const call = (command) => {
    const ipc = window.__TAURI_INTERNALS__;
    if (ipc) ipc.invoke(`plugin:window|${command}`, { label: 'dungeon-guide' }).catch(() => {});
  };

  const button = (text, label, onClick, extra) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = text;
    node.title = label;
    node.setAttribute('aria-label', label);
    if (extra) node.className = extra;
    node.addEventListener('mousedown', event => event.stopPropagation());
    node.addEventListener('click', onClick);
    return node;
  };

  const target = () => {
    try { return document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { return null; }
  };

  const build = () => {
    addStyle();
    if (document.getElementById('eli-bar')) return;
    const bar = document.createElement('header');
    bar.id = 'eli-bar';
    const seal = document.createElement('span');
    seal.className = 'eli-seal';
    seal.textContent = '✦';
    const title = document.createElement('span');
    title.className = 'eli-title';
    const chapter = document.createElement('b');
    chapter.textContent = 'Guía de mazmorras';
    const credit = document.createElement('small');
    credit.textContent = 'wakfu.guide · Jaivujesus y Ennano · traducción de Google';
    title.append(chapter, credit);
    bar.append(seal, title,
      button('⌖ Mi mazmorra', 'Volver a la mazmorra del combate', () => target()?.scrollIntoView({ block: 'start' })),
      ...(window.__TAURI_INTERNALS__ ? [
        button('—', 'Minimizar', () => call('minimize')),
        button('✕', 'Cerrar la guía', () => call('close'), 'eli-close'),
      ] : []));
    bar.addEventListener('mousedown', event => { if (event.button === 0) call('start_dragging'); });
    document.body.appendChild(bar);

    // The chapter being read: the last dungeon title above the top of the window.
    let queued = false;
    const update = () => {
      queued = false;
      let current = null;
      for (const heading of document.querySelectorAll('article main h2')) {
        if (heading.getBoundingClientRect().top > 90) break;
        current = heading;
      }
      const text = (current ?? target()?.closest('h2') ?? target())?.textContent?.trim();
      if (text) chapter.textContent = text;
    };
    const later = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener('scroll', later, { passive: true });
    addEventListener('hashchange', () => { target()?.scrollIntoView({ block: 'start' }); later(); });
    // Google translates after loading: refresh the title a few times while it does.
    [400, 1500, 3500, 7000].forEach(ms => setTimeout(later, ms));
    update();
  };

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build, { once: true });
})();
