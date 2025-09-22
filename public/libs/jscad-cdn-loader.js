// Loads official JSCAD packages from CDN and exposes globals
// Avoids bundling while keeping browser-first execution

async function loadJscad() {
  try {
    // esm.sh serves browser-ready ESM with proper CORS + MIME
    const [modeling, rendererMod, stlSerializer] = await Promise.all([
      import('https://esm.sh/@jscad/modeling@2'),
      import('https://esm.sh/@jscad/regl-renderer@2'),
      import('https://esm.sh/@jscad/stl-serializer@2')
    ]);

    // Expose globals expected by the app
    window.jscadModeling = modeling;
    window.jscadReglRenderer = rendererMod.default || rendererMod;
    window.jscadStlSerializer = stlSerializer;

    // Notify the app that JSCAD is ready
    window.dispatchEvent(new Event('jscad-loaded'));
    console.log('✅ JSCAD libs loaded from CDN');
  } catch (err) {
    console.error('❌ Failed to load JSCAD libs from CDN:', err);
  }
}

// Kick off load after DOM is ready to reduce race conditions
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', loadJscad);
} else {
  loadJscad();
}

