import type { Application } from 'express';
export const app: Application;
export function closeApplication(): Promise<void>;
export default app;
