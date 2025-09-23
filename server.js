import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/generate', async (req, res) => {
    try {
        const { provider, apiKey, model, prompt } = req.body;

        if (!apiKey) {
            return res.status(400).json({ error: 'API key is required' });
        }

        let systemPrompt = `You are a JSCAD v2 code generator.
Library: @jscad/modeling, version 2.12.5 (v2 API only).

Output format:
- Respond ONLY with a single JSON object: {"code":"<valid JavaScript>"}
- No markdown, no extra fields, no explanations.

Code requirements:
- Use CommonJS require() from @jscad/modeling (v2 API).
- Define main() and export via module.exports = { main }.
- main() must return a solid or an array of solids.
- rotate() angles must be in radians (never degrees).
- For round shapes, ensure segments >= 4 (prefer 32+ for smoothness).
- Primitive centers must be numeric [x,y,z]. Do NOT pass boolean arrays to primitive center.
- To center along axes, use transforms.center({ axes: [bx,by,bz] }, geometry).
- Allowed modules:
  - const { cube, cuboid, cylinder, sphere, torus } = require('@jscad/modeling').primitives
  - const { union, subtract, intersect } = require('@jscad/modeling').booleans
  - const { translate, rotate, scale, center } = require('@jscad/modeling').transforms
  - const { colorize } = require('@jscad/modeling').colors
- Keep the code concise (<= 120 lines). No comments. No console.log.

Correct examples:
- Center axes: center({ axes:[true,true,false] }, cuboid({ size:[10,8,4], center:[0,0,0] }))
- Cylinder: cylinder({ radius: 10, height: 5, segments: 64 })

Example JSON response:
{"code":"const { cube } = require('@jscad/modeling').primitives\nconst main = () => cube({ size: 10 })\nmodule.exports = { main }"}`;

        // Add task-specific constraints dynamically for better fidelity
        const p = (prompt || '').toLowerCase();
        if (/\bgear\b/.test(p)) {
            systemPrompt += `\n\nTask-specific constraints for gears:\n- Teeth must be rectangular (use cuboid), replicated around Z using angle = 2π/teeth.\n- Avoid cylinders for teeth.\n- Use variables teeth, outerRadius, rootRadius, thickness, boreRadius (or equivalents) and ensure they are used.\n- Include a bore (center cylinder subtraction).\n- Prefer: union(...), subtract(...), translate(...), rotate(...), center(...), colorize(...).\n- Return an array [solid] from main().`;
        }

        function extractCode(raw) {
            if (!raw) return '';
            let text = typeof raw === 'string' ? raw : (() => { try { return JSON.stringify(raw); } catch { return String(raw); } })();
            text = text.trim();
            // JSON with code field
            try {
                const obj = JSON.parse(text);
                if (obj && typeof obj.code === 'string') {
                    let inner = obj.code.trim();
                    // Handle double-wrapped { code: "{\\\"code\\\":...}" }
                    try {
                        const obj2 = JSON.parse(inner);
                        if (obj2 && typeof obj2.code === 'string') return obj2.code.trim();
                    } catch {}
                    return inner;
                }
            } catch (_) {}
            // Fenced blocks
            const m = text.match(/```(?:javascript|js)?\n([\s\S]*?)```/i);
            if (m && m[1]) return m[1].trim();
            // Heuristic: looks like JS
            if (/module\.exports|function\s+main|require\('@jscad\/modeling'\)/.test(text)) return text;
            return '';
        }

        let response;

        if (provider === 'anthropic') {
            // Normalize Anthropic model IDs (map friendly names to canonical IDs)
            let anthropicModel = model || 'claude-3-5-sonnet-20241022';
            if (/^claude-sonnet-4$/i.test(anthropicModel)) anthropicModel = 'claude-sonnet-4-20250514';
            if (/^sonnet-4$/i.test(anthropicModel)) anthropicModel = 'claude-sonnet-4-20250514';

            response = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01'
                },
                body: JSON.stringify({
                    model: anthropicModel,
                    system: systemPrompt,
                    messages: [{ role: 'user', content: prompt }],
                    max_tokens: 2000
                })
            });

            const result = await response.json();

            if (!response.ok) {
                return res.status(500).json({
                    error: result.error?.message || 'Anthropic API error'
                });
            }

            const raw = result?.content?.[0]?.text || '';
            const code = extractCode(raw);
            console.log('[Anthropic]', { model: model || 'claude-3-5-sonnet-20241022', rawBytes: (raw||'').length, codeBytes: (code||'').length });
            if (!code) {
                const sample = (raw || '').slice(0, 1200);
                console.log('[Anthropic][RAW]', sample);
                try { console.log('[Anthropic][FULL]', JSON.stringify(result, null, 2)); } catch {}
                return res.status(502).json({ error: 'Empty code from provider', provider: 'anthropic', raw, full: result });
            }
            res.json({ code });

        } else if (provider === 'openai') {
            const openaiModel = model || 'gpt-5-mini';
            const isGpt5 = /^gpt-5/i.test(openaiModel);

            if (isGpt5) {
                // Use the Responses API for GPT-5 models
                const baseBody = {
                    model: openaiModel,
                    reasoning: { effort: 'medium' },
                    // Ask for compact JSON text to simplify parsing
                    text: { format: { type: 'json_object' }, verbosity: 'low' },
                    input: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: prompt }
                    ]
                };

                async function callResponses(body) {
                    const r = await fetch('https://api.openai.com/v1/responses', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${apiKey}`
                        },
                        body: JSON.stringify(body)
                    });
                    const j = await r.json();
                    return { r, j };
                }

                // Try escalating budgets to avoid reasoning-only truncation
                const budgets = [1200, 4000, 8000, 10000];
                let r, j, code = '';
                for (let i = 0; i < budgets.length; i++) {
                    const reqBody = { ...baseBody, max_output_tokens: budgets[i] };
                    ({ r, j } = await callResponses(reqBody));
                    if (!r.ok) {
                        const msg = j?.error?.message || '';
                        // Fallbacks for parameter incompatibilities
                        if (/text\.format|response_format|format/i.test(msg) && reqBody.text) {
                            let alt = { ...reqBody };
                            alt.text = { format: 'plain', verbosity: 'low' };
                            ({ r, j } = await callResponses(alt));
                            if (!r.ok) {
                                alt = { ...reqBody };
                                delete alt.text;
                                ({ r, j } = await callResponses(alt));
                            }
                        }
                        if (!r.ok && /reasoning/i.test(msg) && reqBody.reasoning) {
                            const alt = { ...reqBody };
                            delete alt.reasoning;
                            ({ r, j } = await callResponses(alt));
                        }
                    }

                    if (!r.ok) {
                        // If still failing, try next budget tier
                        continue;
                    }

                    // Extract from Responses API
                    try {
                        const out = Array.isArray(j?.output) ? j.output : [];
                        const texts = [];
                        for (const it of out) {
                            if (it?.type === 'message') {
                                const contents = Array.isArray(it.content) ? it.content : [];
                                for (const c of contents) {
                                    if (c?.parsed && typeof c.parsed.code === 'string') { code = c.parsed.code.trim(); break; }
                                    if (c?.json && typeof c.json.code === 'string') { code = c.json.code.trim(); break; }
                                    if (typeof c?.text === 'string') texts.push(c.text);
                                }
                                if (code) break;
                            } else if (it?.type === 'output_json' && it?.json && typeof it.json.code === 'string') {
                                code = it.json.code.trim();
                                break;
                            } else if (it?.type === 'output_text' && typeof it?.text === 'string') {
                                texts.push(it.text);
                            }
                        }
                        if (!code) code = extractCode(texts.join(''));
                    } catch {}

                    console.log('[OpenAI][Responses]', { model: openaiModel, codeBytes: (code||'').length, budget: budgets[i] });
                    if (code) break;

                    // If incomplete due to token cap, escalate to next tier
                    const reason = j?.incomplete_details?.reason || '';
                    if (reason !== 'max_output_tokens') {
                        // Not a token issue; no point escalating further
                        break;
                    }
                }

                if (!code) {
                    try { console.log('[OpenAI][FULL]', JSON.stringify(j, null, 2)); } catch {}
                    return res.status(502).json({ error: 'Empty code from provider', provider: 'openai', full: j });
                }
                return res.json({ code });
            }

            // Fallback to Chat Completions for non-GPT-5 models
            const reqBody = {
                model: openaiModel,
                temperature: 0,
                max_tokens: 800,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: prompt }
                ]
            };

            const r = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify(reqBody)
            });
            const j = await r.json();
            if (!r.ok) return res.status(500).json({ error: j?.error?.message || 'OpenAI API error', full: j });

            const raw = j?.choices?.[0]?.message?.content || '';
            const code = extractCode(raw);
            console.log('[OpenAI][Chat]', { model: openaiModel, rawBytes: (raw||'').length, codeBytes: (code||'').length });
            if (!code) return res.status(502).json({ error: 'Empty code from provider', provider: 'openai', raw, full: j });
            res.json({ code });

        } else {
            res.status(400).json({ error: 'Unsupported provider' });
        }

    } catch (error) {
        console.error('API Error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', version: '1.0.0' });
});

app.listen(PORT, () => {
    console.log(`🚀 VibeCad server running on http://localhost:${PORT}`);
});
