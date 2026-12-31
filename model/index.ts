import path from 'node:path';
import _ from 'lodash';
import loadModule from '../xeno-core/utils/load-module.ts';
import { globFiles } from '../xeno-core/utils/scan-files.ts';
import type { XenoApp } from '../types/app.ts';

// model / project 配置结构（字段说明见 README「model配置」）
export interface MenuItem {
	key: string;
	[key: string]: unknown;
}
export interface ModelConfig {
	key: string;
	name?: string;
	desc?: string;
	menu?: MenuItem[];
	[key: string]: unknown;
}
export interface ProjectConfig extends ModelConfig {
	modelKey: string;
	homePage?: string;
}
export interface ModelItem {
	model: ModelConfig;
	project: Record<string, ProjectConfig>;
}

type Mergeable = Record<string, unknown>;

// project 继承 model 方法
const projectExtendModel = (model: Mergeable, project: Mergeable): Mergeable => {
	return _.mergeWith({}, model, project, (modelValue: unknown, projValue: unknown) => {
		// 处理数组合并的特殊情况
		if (Array.isArray(modelValue) && Array.isArray(projValue)) {
			const result: Mergeable[] = [];

			// 因为 project 继承 model，所以需要处理修改和新增内容的情况
			// project有的键值，model也有 => 修改（重载）
			// project有的键值，model没有 => 新增
			// model有的键值，project没有 => 保留（继承）

			// 处理修改和保留
			for (let i = 0; i < modelValue.length; ++i) {
				const modelItem = modelValue[i] as Mergeable;
				const projItem = (projValue as Mergeable[]).find(item => item.key === modelItem.key);
				// project有的键值，model也有，则递归调用 projectExtendModel 方法覆盖修改
				result.push(projItem ? projectExtendModel(modelItem, projItem) : modelItem);
			}

			// 处理新增
			for (let i = 0; i < projValue.length; ++i) {
				const projItem = projValue[i] as Mergeable;
				const modelItem = (modelValue as Mergeable[]).find(item => item.key === projItem.key);
				if (!modelItem) {
					result.push(projItem);
				}
			}

			return result;
		}
		return undefined;
	});
};

/**
 * 解析 model 配置，并返回组织且继承后的数据结构
   [{
	   model: ${model}
	   project: {
			 proj1Key: ${proj1},
			 proj2Key: ${proj2}
	   }
   }, ...]
 */
export default (app: XenoApp): ModelItem[] => {
	const modelList: Partial<ModelItem>[] = [];

	// 遍历当前文件夹，构造模型数据结构，挂载到 modelList 上（支持 .js / .ts）
	const modelPath = path.resolve(process.cwd(), './model');
	const fileList = globFiles(modelPath, '**/*.{js,ts}', { excludeDts: true });
	fileList.forEach(file => {
		if (/\/index\.(js|ts)$/.test(file)) { return; }

		// 区分配置类型 (model / project)
		const type = file.indexOf(`${path.sep}project${path.sep}`) > -1 ? 'project' : 'model';

		if (type === 'project') {
			const modelKey = file.match(/\/model\/(.*?)\/project/)?.[1] as string;
			const projKey = file.match(/\/project\/(.*?)\.(js|ts)$/)?.[1] as string;
			let modelItem = modelList.find(item => item.model?.key === modelKey);
			if (!modelItem) { // 初始化 model 数据结构
				modelItem = {};
				modelList.push(modelItem);
			}
			if (!modelItem.project) { // 初始化 project 数据结构
				modelItem.project = {};
			}
			const projConfig = loadModule<ProjectConfig>(path.resolve(file));
			projConfig.key = projKey; // 注入 projectKey
			projConfig.modelKey = modelKey; // 注入 modelKey
			modelItem.project[projKey] = projConfig;
		}

		if (type === 'model') {
			const modelKey = file.match(/\/model\/(.*?)\/model\.(js|ts)$/)?.[1] as string;
			let modelItem = modelList.find(item => item.model?.key === modelKey);
			if (!modelItem) {  // 初始化 model 数据结构
				modelItem = {};
				modelList.push(modelItem);
			}
			modelItem.model = loadModule<ModelConfig>(path.resolve(file));
			modelItem.model.key = modelKey; // 注入 modelKey
		}
	});

	// 数据进一步整理： project => 继承 model
	modelList.forEach(item => {
		const { model, project } = item;
		for (const key in project) {
			project[key] = projectExtendModel(model as Mergeable, project[key] as Mergeable) as unknown as ProjectConfig;
		}
	});

	return modelList as ModelItem[];
};
