export const fields: string[];
export const schema: object;
export const maxFindings: number;
export type Finding = { title: string; excerpt: string };
export function prompt(description: string, minutes: number, findings?: Finding[]): string;
