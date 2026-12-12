import { createAiRuntime } from '../ai/index.ts';
import type { XenoApp } from '../../types/app.ts';

export default (app: XenoApp) => createAiRuntime(app);
