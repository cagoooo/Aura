import { GoogleGenAI, HarmCategory, HarmBlockThreshold, type ContentListUnion, type SafetySetting } from '@google/genai';
import { z } from 'zod';

// Lazy-init: Firebase Functions injects GEMINI_API_KEY into process.env at
// invocation time (not module load), so we delay client creation until first call.
let _client: GoogleGenAI | null = null;

export const MODEL_NAME = 'gemini-3.1-flash-lite';

export function getClient(): GoogleGenAI {
  if (!_client) {
    _client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return _client;
}

// 明確關閉思考，避免多付思考字詞費用（日後模型預設改變也不受影響）。
export const NO_THINKING = { thinkingConfig: { thinkingBudget: 0 } } as const;

export const SAFETY_STANDARD: SafetySetting[] = [
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
];

export const SAFETY_WITH_CIVIC: SafetySetting[] = [
  ...SAFETY_STANDARD,
  { category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
];

export function dataUrlToInlineData(dataUrl: string): { mimeType: string; data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('不支援的圖片資料格式，請重新上傳圖片。');
  }
  return { mimeType: match[1], data: match[2] };
}

export async function generateStructured<T extends z.ZodType>(options: {
  contents: ContentListUnion;
  schema: T;
  temperature?: number;
  safetySettings?: SafetySetting[];
}): Promise<z.infer<T> | null> {
  const client = getClient();
  const response = await client.models.generateContent({
    model: MODEL_NAME,
    contents: options.contents,
    config: {
      ...NO_THINKING,
      responseMimeType: 'application/json',
      responseJsonSchema: z.toJSONSchema(options.schema),
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options.safetySettings ? { safetySettings: options.safetySettings } : {}),
    },
  });

  const text = response.text?.trim();
  if (!text) return null;
  const parsed = JSON.parse(text);
  return options.schema.parse(parsed);
}
