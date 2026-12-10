import type { Context } from 'koa';
import baseControllerFactory from './base.ts';
import type projectServiceFactory from '../service/project.ts';
import type { XenoApp } from '../../types/app.ts';

type ProjectService = InstanceType<ReturnType<typeof projectServiceFactory>>;

export default (app: XenoApp) => {
	const BaseController = baseControllerFactory(app);
	const getProjectService = () => app.service.project as ProjectService;

	return class ProjectController extends BaseController {
		/**
		 * 根据 proj_key 获取项目配置
		 */
		get(ctx: Context): void {
			const projKey = ctx.request.query.proj_key as string | undefined;

			const projConfg = getProjectService().get(projKey);

			if (!projConfg) {
				this.fail(ctx, '获取项目异常', 50000);
				return;
			}

			this.success(ctx, projConfg);
		}

		/**
		 * 获取当前 projectKey 对应模型下的项目列表（如果无 projKey，全量获取）
		 */
		getList(ctx: Context): void {
			const projKey = ctx.request.query.proj_key as string | undefined;

			const projectList = getProjectService().getList({ projKey });

			// 构造关键数据 list
			const dtoProjectList = projectList.map(item => {
				const { modelKey, key, name, desc, homePage } = item;
				return { modelKey, key, name, desc, homePage };
			});

			this.success(ctx, dtoProjectList);
		}

		/**
		 * 获取所有模型鱼项目的结构化数据
		 */
		async getModelList(ctx: Context): Promise<void> {
			const modelList = await getProjectService().getModelList();

			// 构造返回结果，只返回关键数据
			const dtoModelList = modelList.reduce<unknown[]>((preList, item) => {
				const { model, project } = item;

				// 构造 model 关键数据
				const { key, name, desc } = model;
				const dtoModel = { key, name, desc };

				// 构造 project 关键数据
				const dtoProject = Object.keys(project).reduce<Record<string, unknown>>((preObj, projKey) => {
					const { key, name, desc, homePage } = project[projKey];
					preObj[projKey] = { key, name, desc, homePage };
					return preObj;
				}, {});

				// 整合返回结构
				preList.push({
					model: dtoModel,
					project: dtoProject
				});

				return preList;
			}, []);

			this.success(ctx, dtoModelList);
		}
	};
};
