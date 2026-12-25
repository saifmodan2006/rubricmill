import { fields, schema, prompt, type Finding } from "../assessment.mjs";
import type { Pack } from "./packs";

type Model = {
  availability(): Promise<string>;
  create(options: {signal: AbortSignal}): Promise<{
    prompt(input: string, options: {signal: AbortSignal, responseConstraint: object}): Promise<string>;
    destroy(): void;
  }>;
};

const model = (window as Window & {LanguageModel?: Model}).LanguageModel;

export async function deviceReady() {
  try { return await model?.availability() === "available"; }
  catch { return false; }
}

export async function devicePack(description: string, minutes: number, signal: AbortSignal, findings: Finding[] = []): Promise<Pack> {
  if (!model) throw new Error();
  const session = await model.create({signal});
  try {
    const raw = await session.prompt(prompt(description, minutes, findings), {signal, responseConstraint: schema});
    const data = JSON.parse(raw);
    if (!fields.every(k => typeof data?.[k] === "string" && data[k].trim()) ||
      data.questions.trim().split(/\r?\n/).filter(Boolean).length < 3) throw new Error();
    return { ...data, minutes };
  } finally { session.destroy(); }
}
