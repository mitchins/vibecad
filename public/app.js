// Global state
let apiProvider = 'anthropic';
let apiKey = '';
let selectedModel = 'claude-3-5-sonnet-20241022';
let viewer = null;
let loadingEl = null;
let viewerInitialized = false;

// Load saved API key on page load
window.addEventListener('load', () => {
    const savedKey = localStorage.getItem(`${apiProvider}_api_key`);
    if (savedKey) {
        document.getElementById('api-key').value = savedKey;
        apiKey = savedKey;
    }

    // Initialize model options
    updateModelOptions();
});

// Initialize viewer when JSCAD is ready (avoids race conditions)
window.addEventListener('jscad-loaded', () => {
    try {
        if (viewerInitialized) {
            console.log('Viewer already initialized, skipping');
            return;
        }
        console.log('🎯 JSCAD event received, initializing viewer...');
        console.log('Available globals:', {
            jscadModeling: !!window.jscadModeling,
            jscadReglRenderer: !!window.jscadReglRenderer
        });
        // With real JSCAD, no shims needed
        viewerInitialized = true;
        initializeViewer();
    } catch (err) {
        console.error('Failed to initialize viewer:', err);
        document.getElementById('jscad-viewer').innerHTML =
            '<div style="color: #666; text-align: center; padding: 50px;">3D viewer unavailable</div>';
    }
});

// If modules were cached and already on window, initialize immediately
if (typeof window !== 'undefined' && typeof window.jscadModeling !== 'undefined') {
    window.dispatchEvent(new Event('jscad-loaded'));
}

// Model selection based on provider
function updateModelOptions() {
    const modelSelect = document.getElementById('model-select');
    modelSelect.innerHTML = '';

    if (apiProvider === 'anthropic') {
        modelSelect.innerHTML = `
            <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet</option>
            <option value="claude-3-5-haiku-20241022">Claude 3.5 Haiku</option>
            <option value="claude-sonnet-4-20250514">Claude Sonnet 4 (2025-05-14)</option>
            <option value="claude-3-opus-20240229">Claude 3 Opus</option>
        `;
        selectedModel = 'claude-3-5-haiku-20241022';
    } else {
        modelSelect.innerHTML = `
            <option value="gpt-5-mini">GPT-5 Mini</option>
            <option value="gpt-5-nano">GPT-5 Nano</option>
            <option value="gpt-4o">GPT-4o</option>
            <option value="gpt-4o-mini">GPT-4o Mini</option>
        `;
        selectedModel = 'gpt-5-mini';
    }
}

// Model selection
document.getElementById('model-select').addEventListener('change', (e) => {
    selectedModel = e.target.value;
});

// Provider selection
document.getElementById('anthropic-btn').addEventListener('click', () => {
    apiProvider = 'anthropic';
    document.getElementById('anthropic-btn').classList.add('active');
    document.getElementById('openai-btn').classList.remove('active');
    updateModelOptions();
    const savedKey = localStorage.getItem('anthropic_api_key') || '';
    document.getElementById('api-key').value = savedKey;
    apiKey = savedKey;
});

document.getElementById('openai-btn').addEventListener('click', () => {
    apiProvider = 'openai';
    document.getElementById('openai-btn').classList.add('active');
    document.getElementById('anthropic-btn').classList.remove('active');
    updateModelOptions();
    const savedKey = localStorage.getItem('openai_api_key') || '';
    document.getElementById('api-key').value = savedKey;
    apiKey = savedKey;
});

// API key input
document.getElementById('api-key').addEventListener('input', (e) => {
    apiKey = e.target.value;
    localStorage.setItem(`${apiProvider}_api_key`, apiKey);
});

// Initialize WebGL viewer - back to working version, just fix the API issue
function initializeViewer() {
    const container = document.getElementById('jscad-viewer');
    if (!container) {
        console.error('jscad-viewer container not found');
        return;
    }

    console.log('Container dimensions:', container.clientWidth, 'x', container.clientHeight);

    // Clear container safely
    container.innerHTML = '';

    // Ensure libs are present
    if (typeof window.jscadReglRenderer === 'undefined' || typeof window.jscadModeling === 'undefined') {
        container.innerHTML = '<div style="color:#4CAF50;display:flex;align-items:center;justify-content:center;height:100%;text-align:center;"><div>🎯 vibeCAD Ready!<br><small>JSCAD libraries loading...</small></div></div>';
        console.warn('JSCAD libs not present, showing placeholder');
        return;
    }

    // Create canvas with explicit constraints
    const canvas = document.createElement('canvas');
    const containerWidth = container.clientWidth || 800;
    const containerHeight = container.clientHeight || 600;

    canvas.style.cssText = `
        display: block;
        position: absolute;
        top: 0;
        left: 0;
        z-index: 1;
    `;

    // Set both intrinsic and CSS pixel size for initial paint
    canvas.width = containerWidth;
    canvas.height = containerHeight;
    canvas.style.width = `${containerWidth}px`;
    canvas.style.height = `${containerHeight}px`;

    console.log('Canvas size:', canvas.width, 'x', canvas.height);
    container.appendChild(canvas);

    // Loading overlay (hidden initially)
    loadingEl = document.createElement('div');
    Object.assign(loadingEl.style, {
        position: 'absolute', inset: '0', display: 'none',
        background: 'rgba(10,10,10,0.6)', backdropFilter: 'blur(2px)',
        alignItems: 'center', justifyContent: 'center',
        color: '#bbb', fontSize: '16px'
    });
    loadingEl.style.pointerEvents = 'none';
    loadingEl.innerHTML = '<div style="padding: 10px 14px; border: 1px solid #333; border-radius: 8px; background:#111;">Thinking… generating model</div>';
    container.appendChild(loadingEl);

    try {
        console.log('JSCAD renderer available functions:', Object.keys(jscadReglRenderer));

        const { prepareRender, drawCommands, cameras, controls, entitiesFromSolids } = jscadReglRenderer;

        console.log('drawCommands available:', !!drawCommands, drawCommands);
        console.log('cameras available:', !!cameras, cameras);

        // Create a camera state and ensure sensible defaults
        const cameraState = { ...(cameras?.perspective?.defaults || {}) };
        if (!cameraState.position) cameraState.position = [60, 45, 40];
        if (!cameraState.target) cameraState.target = [0, 0, 0];
        if (!cameraState.up) cameraState.up = [0, 0, 1];
        if (!cameraState.fov) cameraState.fov = 45;

        // Use only basic parameters for prepareRender
        const rendererState = {};
        let render = prepareRender({
            glOptions: { canvas },
            camera: cameras.perspective, // supply module camera
            drawCommands,
            renderOptions: { backgroundColor: [0.04, 0.04, 0.04, 1] }
        }, rendererState);

        console.log('WebGL renderer initialized successfully');

        function computeFit(solids) {
            try {
                const mm = jscadModeling?.measurements;
                if (!mm || !solids?.length) return { center: [0, 0, 0], size: 100 };
                let min = [Infinity, Infinity, Infinity];
                let max = [-Infinity, -Infinity, -Infinity];
                for (const s of solids) {
                    const bb = mm.measureBoundingBox(s);
                    const a = bb?.[0] || [0, 0, 0];
                    const b = bb?.[1] || [0, 0, 0];
                    min = [Math.min(min[0], a[0]), Math.min(min[1], a[1]), Math.min(min[2], a[2])];
                    max = [Math.max(max[0], b[0]), Math.max(max[1], b[1]), Math.max(max[2], b[2])];
                }
                const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
                const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 100;
                return { center, size };
            } catch (e) {
                console.warn('Bounding box measurement failed:', e);
                return { center: [0, 0, 0], size: 100 };
            }
        }

        viewer = {
            canvas,
            container,
            render,
            entitiesFromSolids,
            updateModel: (solids) => {
                if (solids && solids.length > 0) {
                    try {
                        const entities = entitiesFromSolids({ color: [0.4, 0.6, 1, 1] }, solids);
                        viewer.lastEntities = entities;
                        viewer.lastSolids = solids;

                        // Fit camera to the model
                        const fit = computeFit(solids);
                        cameraState.target = fit.center;
                        const dist = fit.size * 2.2;
                        cameraState.position = [fit.center[0] + dist, fit.center[1] + dist, fit.center[2] + dist];

                        // Render entities
                        render({
                            entities: entities,
                            camera: cameraState,
                            drawCommands: drawCommands
                        });

                        console.log('✅ Model updated in viewer');
                    } catch (renderError) {
                        console.error('Render error:', renderError);
                    }
                }
            },
            fit() {
                console.log('Fit to view requested');
            }
        };

        console.log('Viewer initialized');

        // Keep canvas sized to container; re-create renderer on resize
        const resize = () => {
            const w = Math.floor(container.clientWidth || 0);
            const h = Math.floor(container.clientHeight || 0);
            if (!w || !h) return;
            canvas.width = w;
            canvas.height = h;
            canvas.style.width = `${w}px`;
            canvas.style.height = `${h}px`;
            render = prepareRender({
                glOptions: { canvas },
                camera: cameras.perspective,
                drawCommands,
                renderOptions: { backgroundColor: [0.04, 0.04, 0.04, 1] }
            }, rendererState);
            if (viewer.lastEntities) {
                render({ entities: viewer.lastEntities, camera: cameraState, drawCommands });
            }
        };

        const ro = new ResizeObserver(() => resize());
        ro.observe(container);

        // Kick once after layout settles
        requestAnimationFrame(() => resize());

        // Render a tiny demo so users see readiness
        const demo = `
const { cuboid } = jscadModeling.primitives;
function main() { return [cuboid({ size: [20,20,20] })]; }
main();`;
        executeCode(demo);

    } catch (error) {
        console.error('WebGL initialization failed:', error);
        container.innerHTML = '<div style="color:#4CAF50;display:flex;align-items:center;justify-content:center;height:100%;text-align:center;"><div>🎯 vibeCAD Ready!<br><small>WebGL viewer failed to initialize<br>Chat functionality still works!</small></div></div>';
    }
}

// Send message to AI
const sendBtn = document.getElementById('send-btn');
if (sendBtn) {
    sendBtn.addEventListener('click', (e) => {
        console.log('🖱️ Send button clicked');
        sendMessage();
    });
    console.log('✅ Send button listener attached');
} else {
    console.error('❌ Send button not found');
}

// Match the actual textarea id used in HTML
const chatInputEl = document.getElementById('chat-input');
if (chatInputEl) {
    chatInputEl.addEventListener('keydown', (e) => {
        console.log('⌨️ Key pressed in chat input:', e.key);
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });
    console.log('✅ Chat input listener attached');
} else {
    console.error('❌ Chat input not found');
}

async function sendMessage() {
    const input = document.getElementById('chat-input');
    const message = input.value.trim();

    if (!message) return;
    if (!apiKey) {
        alert('Please enter your API key');
        return;
    }

    // Add user message
    addMessage('user', message);
    input.value = '';

    // Show loading
    const sendBtn = document.getElementById('send-btn');
    sendBtn.disabled = true;
    sendBtn.textContent = 'Creating...';
    showLoading(true);

    try {
        const response = await fetch('/api/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                provider: apiProvider,
                apiKey: apiKey,
                model: selectedModel,
                prompt: message
            })
        });

        const data = await response.json();

        if (data.error) {
            addMessage('system', `Error: ${data.error}`);
            return;
        }

        // Server returns plain JS code in data.code per provider
        const code = (data.code || '').trim();
        if (!code) {
            addMessage('system', 'No code returned from API');
            return;
        }
        addMessage('assistant', 'Generated 3D model code');
        document.getElementById('code-display').textContent = code;
        executeCode(code);

    } catch (error) {
        addMessage('system', `Error: ${error.message}`);
    } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Send';
        showLoading(false);
    }
}

function getSystemPrompt() {
    return `You are a JSCAD v2 code generator.
Library: @jscad/modeling, version 2.12.5 (v2 API only).

Respond with ONLY JavaScript code (no markdown, no comments).
Use the jscadModeling global object (already provided on window).

Rules:
- Define main() and return a solid or an array of solids.
- Use modules: jscadModeling.primitives, .booleans, .transforms, .colors.
- rotate() angles in radians (never degrees).
- For round shapes, segments >= 4.
- Primitive centers must be numeric [x,y,z]; do NOT use boolean arrays.
- To center along axes: jscadModeling.transforms.center({ axes:[bx,by,bz] }, geometry).
- Keep the code <= 120 lines. No console.log.

Example:
const { cube } = jscadModeling.primitives;
function main() { return cube({ size: 10 }); };
main();`;
}

function executeCode(code) {
    try {
        console.log('🔧 Executing code:', code);

        if (!viewer) {
            console.log('⚠️ Viewer not ready, initializing...');
            initializeViewer();
        }

        console.log('📦 jscadModeling available:', !!window.jscadModeling);

        // If LLM code didn't destructure from jscadModeling, inject a safe header
        const hasJscadRefs = /jscadModeling\s*\./.test(code) || /const\s*\{[^}]*\}\s*=\s*jscadModeling/.test(code);
        const header = hasJscadRefs ? '' : `
// Compatibility destructuring for common primitives
const { cube, cuboid, roundedCuboid, cylinder, sphere, torus, roundedCylinder, ellipsoid } = jscadModeling.primitives;
const { union, subtract, intersect } = jscadModeling.booleans;
const { translate, rotate, scale, center } = jscadModeling.transforms;
const { colorize } = (jscadModeling.colors || { colorize: (c,g)=>g });
// Shim sphere/ellipsoid to accept scalar radius
const __sphere = sphere;
const __ellipsoid = ellipsoid || ((opts={})=>__sphere(opts));
const sphereCompat = (opts={}) => {
  if (opts && typeof opts.radius === 'number') return __ellipsoid({ ...opts, radius: [opts.radius, opts.radius, opts.radius] });
  return __sphere(opts);
};
const ellipsoidCompat = (opts={}) => {
  if (opts && typeof opts.radius === 'number') return __ellipsoid({ ...opts, radius: [opts.radius, opts.radius, opts.radius] });
  return __ellipsoid(opts);
};
// expose compat names if user calls bare sphere()
const sphere = sphereCompat;
const ellipsoid = ellipsoidCompat;
`;

        // Wrap code to return main() result
        const wrapped = `"use strict";\n${header}${code}\n;return (typeof main === 'function') ? main() : undefined;`;
        const run = new Function('jscadModeling', wrapped);
        const result = run(jscadModeling);

        console.log('🎲 Code execution result:', result);

        const solids = Array.isArray(result) ? result : (result ? [result] : []);
        console.log('🟦 Solids to render:', solids.length, solids);

        if (!solids.length) {
            addMessage('system', 'No geometry returned. Ensure code defines main() and returns solids.');
            return;
        }

        // Update the viewer with new model
        if (viewer && viewer.updateModel) {
            console.log('🎯 Updating viewer with solids...');
            viewer.updateModel(solids);
            console.log('✅ Model updated in viewer');
        } else {
            console.warn('⚠️ Viewer not available for model update', {viewer: !!viewer, updateModel: viewer?.updateModel});
        }

    } catch (error) {
        addMessage('system', `Code execution error: ${error.message}`);
        console.error('💥 Code execution error:', error);
    }
}

function showLoading(show) {
    if (!loadingEl) return;
    loadingEl.style.display = show ? 'flex' : 'none';
}

// Wire control buttons
const resetBtn = document.getElementById('reset-view');
if (resetBtn) {
    resetBtn.addEventListener('click', () => {
        if (viewer && viewer.fit) {
            viewer.fit();
        } else {
            console.log('Reset view requested but viewer not available');
        }
    });
}

const exportBtn = document.getElementById('export-stl');
if (exportBtn) {
    exportBtn.addEventListener('click', () => {
        try {
            if (!window.jscadStlSerializer || !window.jscadStlSerializer.serialize) {
                addMessage('system', 'STL serializer not available');
                return;
            }
            if (!viewer || !viewer.lastSolids || !viewer.lastSolids.length) {
                addMessage('system', 'No geometry to export');
                return;
            }
            const { serialize } = window.jscadStlSerializer;
            const out = serialize({ binary: false }, viewer.lastSolids);
            const txt = Array.isArray(out) ? (out[0]?.data || '') : (out?.data || out || '');
            if (!txt) {
                addMessage('system', 'Failed to serialize STL');
                return;
            }
            const blob = new Blob([txt], { type: 'model/stl' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'model.stl';
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            addMessage('system', 'STL exported');
        } catch (e) {
            console.error('STL export failed:', e);
            addMessage('system', `STL export failed: ${e.message}`);
        }
    });
}

function addMessage(type, text) {
    const messagesDiv = document.getElementById('chat-messages');
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}`;
    messageDiv.textContent = text;
    messagesDiv.appendChild(messageDiv);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
}
