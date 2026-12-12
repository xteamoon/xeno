import type { BuiltinToolFactory } from '../../../../types/ai.d.ts';
import serviceInvokeTool from './service-invoke.tool.ts';

export const builtinTools: BuiltinToolFactory[] = [serviceInvokeTool];
