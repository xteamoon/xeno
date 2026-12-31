import type KoaRouter from '@koa/router';
import type projectControllerFactory from '../controller/project.ts';
import type { XenoApp } from '../../types/app.ts';

type ProjectController = InstanceType<ReturnType<typeof projectControllerFactory>>;

export default (app: XenoApp, router: KoaRouter): void => {
	const projectController = app.controller.project as ProjectController;
	router.get('/api/project', projectController.get.bind(projectController));
	router.get('/api/project/list', projectController.getList.bind(projectController));
	router.get('/api/project/model_list', projectController.getModelList.bind(projectController));
};
