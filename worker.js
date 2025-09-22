export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);

        const corsHeaders = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
        };

        if (request.method === 'OPTIONS') {
            return new Response(null, { headers: corsHeaders });
        }

        if (url.pathname === '/api/health') {
            return new Response(JSON.stringify({
                status: 'ok',
                version: '1.0.0',
                runtime: 'cloudflare'
            }), {
                headers: {
                    'Content-Type': 'application/json',
                    ...corsHeaders
                }
            });
        }

        if (url.pathname === '/api/generate' && request.method === 'POST') {
            try {
                const body = await request.json();
                const { provider, apiKey, model, prompt } = body;

                if (!apiKey) {
                    return new Response(JSON.stringify({ error: 'API key is required' }), {
                        status: 400,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                const systemPrompt = `You are a JSCad code generator. Generate ONLY valid JSCad JavaScript code without any markdown, backticks, or explanations. The code should use JSCad's modeling API.

Available functions include:
- cube({size: [x,y,z]}) or cube({size: n})
- sphere({radius: r, segments: n})
- cylinder({height: h, radius: r})
- cuboid({size: [x,y,z]})
- roundedCuboid({size: [x,y,z], roundRadius: r})
- translate([x,y,z], object)
- rotate([x,y,z], object)
- scale([x,y,z], object)
- union(obj1, obj2, ...)
- subtract(obj1, obj2)
- intersect(obj1, obj2)
- colorize([r,g,b,a], object)

Always return a main() function that returns the final geometry. Example:
const main = () => {
  return cube({size: 10})
}`;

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
                        return new Response(JSON.stringify({
                            error: result.error?.message || 'Anthropic API error'
                        }), {
                            status: 500,
                            headers: {
                                'Content-Type': 'application/json',
                                ...corsHeaders
                            }
                        });
                    }

                    return new Response(JSON.stringify({
                        code: result.content[0].text
                    }), {
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });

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
                        return new Response(JSON.stringify({
                            error: result.error?.message || 'OpenAI API error'
                        }), {
                            status: 500,
                            headers: {
                                'Content-Type': 'application/json',
                                ...corsHeaders
                            }
                        });
                    }

                    return new Response(JSON.stringify({
                        code: result.choices[0].message.content
                    }), {
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });

                } else {
                    return new Response(JSON.stringify({
                        error: 'Unsupported provider'
                    }), {
                        status: 400,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

            } catch (error) {
                return new Response(JSON.stringify({
                    error: error.message
                }), {
                    status: 500,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }
        }

        return env.ASSETS.fetch(request);
    }
};