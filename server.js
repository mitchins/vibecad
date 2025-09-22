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

        const systemPrompt = `You are a JSCAD v2 code generator. Generate ONLY valid JSCAD v2 JavaScript code without markdown, backticks, or explanations.

Requirements:
- Use require() statements to import from @jscad/modeling
- Define a main() function that returns geometry
- Export main via module.exports = { main }
- Use JSCAD v2 API: cube({size}), sphere({radius}), etc.
- Do not include any text outside of JavaScript code

Available imports:
- const { cube, sphere, cylinder, cuboid } = require('@jscad/modeling').primitives
- const { union, subtract, intersect } = require('@jscad/modeling').booleans
- const { translate, rotate, scale } = require('@jscad/modeling').transforms
- const { colorize } = require('@jscad/modeling').colors

Example:
const { cube, sphere } = require('@jscad/modeling').primitives
const { union } = require('@jscad/modeling').booleans
const { translate } = require('@jscad/modeling').transforms
const { colorize } = require('@jscad/modeling').colors

const main = () => {
  const box = cube({ size: 10 })
  const ball = translate([5, 5, 5], sphere({ radius: 4, segments: 32 }))
  return colorize([0.4, 0.6, 1], union(box, ball))
}

module.exports = { main }`;

        let response;

        if (provider === 'anthropic') {
            response = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01'
                },
                body: JSON.stringify({
                    model: model || 'claude-3-5-sonnet-20241022',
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

            res.json({ code: result.content[0].text });

        } else if (provider === 'openai') {
            response = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: model || 'gpt-4o',
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: prompt }
                    ],
                    max_tokens: 2000
                })
            });

            const result = await response.json();

            if (!response.ok) {
                return res.status(500).json({
                    error: result.error?.message || 'OpenAI API error'
                });
            }

            res.json({ code: result.choices[0].message.content });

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
