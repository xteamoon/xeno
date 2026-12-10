import baseServiceFactory from './base.ts';
import modelLoader from '../../model/index.ts';
import type { ProjectConfig } from '../../model/index.ts';
import type { XenoApp } from '../../types/app.ts';

export default (app: XenoApp) => {
	const BaseService = baseServiceFactory(app);
	const modelList = modelLoader(app);
	return class ProjectService extends BaseService {
		/**
		 * 根据 projKey 获取项目配置
		 */
		get(projKey?: string): ProjectConfig | undefined {
			let projConfig: ProjectConfig | undefined;

			modelList.forEach(modelItem => {
				if (projKey && modelItem.project[projKey]) {
					projConfig = modelItem.project[projKey];
				}
			});

			return projConfig;
		}

		/**
		 * 获取统一模型下的项目列表（如果无 projKey，取全量）
		 */
		getList({ projKey }: { projKey?: string }): ProjectConfig[] {
			return modelList.reduce<ProjectConfig[]>((preList, modelItem) => {
				const { project } = modelItem;

				// 如果有传 projKey 则只去当前同模型下的项目，不传的情况下则取全量。
				if (projKey && !project[projKey]) {
					return preList;
				}

				for (const pKey in project) {
					preList.push(project[pKey]);
				}

				return preList;
			}, []);
		}

		/**
		 * 获取所有模型与项目的结构化数据
		 */
		async getModelList() {
			return modelList;
		}
	};
};
