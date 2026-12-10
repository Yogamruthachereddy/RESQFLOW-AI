import { env } from '../config/env.js';

export interface LlmReasoningRequest {
  systemPrompt: string;
  userPrompt: string;
  deterministicFallback: string;
}

export interface LlmReasoningResponse {
  text: string;
  provider: 'demo_rule_engine' | 'openai' | 'gemini';
  usedFallback: boolean;
}

/**
 * LLM Adapter for natural-language summarization & Ask ReliefMind explanations.
 * IMPORTANT: Never used for inventory arithmetic, access control, or unverified route safety decisions.
 */
export async function generateReasoningSummary(req: LlmReasoningRequest): Promise<LlmReasoningResponse> {
  if (env.llmProvider === 'openai' && env.openaiApiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.2,
          messages: [
            { role: 'system', content: req.systemPrompt },
            { role: 'user', content: req.userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const content = json.choices?.[0]?.message?.content?.trim();
        if (content) {
          return { text: content, provider: 'openai', usedFallback: false };
        }
      }
    } catch {
      // fall back deterministically
    }
  }

  if (env.llmProvider === 'gemini' && env.geminiApiKey) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${env.geminiApiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${req.systemPrompt}\n\n${req.userPrompt}` }] }],
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const content = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (content) {
          return { text: content, provider: 'gemini', usedFallback: false };
        }
      }
    } catch {
      // fall back deterministically
    }
  }

  return {
    text: req.deterministicFallback,
    provider: 'demo_rule_engine',
    usedFallback: true,
  };
}
