import { buildBeautyAdvisorPrompt, GeminiProductContextInput } from '../utils/storeLogic';

export interface GeminiAdvisorResult {
  ok: true;
  model: string;
  text: string;
}

export async function askProductRoutineAdvisor(
  question: string,
  productContext?: GeminiProductContextInput | null
): Promise<GeminiAdvisorResult> {
  const { prompt, systemInstruction } = buildBeautyAdvisorPrompt(question, productContext);
  if (!prompt) {
    throw new Error('Please enter a question about this product.');
  }

  const statusRes = await fetch('/api/gemini/status').catch(() => null);
  if (statusRes?.ok) {
    const statusJson = (await statusRes.json().catch(() => null)) as {
      configured?: boolean;
    } | null;
    if (statusJson && statusJson.configured === false) {
      throw new Error(
        'GEMINI_API_KEY is not configured. Please add your API key in the Settings > Secrets panel.'
      );
    }
  }

  const response = await fetch('/api/gemini/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      systemInstruction,
    }),
  });

  const payload = (await response.json().catch(() => null)) as {
    ok?: boolean;
    model?: string;
    text?: string;
    error?: string;
  } | null;

  if (!response.ok || !payload?.ok || !payload.text) {
    throw new Error(
      payload?.error || `Routine advisor request failed (${response.status}). Please try again.`
    );
  }

  return {
    ok: true,
    model: payload.model || 'gemini-4-hydrogen',
    text: payload.text,
  };
}
