import md5 from 'md5';
import axios from 'axios';
import { ElMessage } from 'element-plus';

const formatQueryValue = (val) => {
	if (val instanceof Date) {
		return val.toISOString();
	}
	if (val !== null && typeof val === 'object') {
		return JSON.stringify(val);
	}
	return String(val);
};

// 保持与 axios 0.19 query 序列化约定一致（嵌套对象与对象数组按 JSON 字符串传递，不修改入参）
const normalizeQuery = (query) => {
	if (!query || query instanceof URLSearchParams || typeof query !== 'object') {
		return query;
	}
	const params = new URLSearchParams();
	for (const [key, val] of Object.entries(query)) {
		if (val === null || val === undefined) {
			continue;
		}
		if (Array.isArray(val)) {
			for (const item of val) {
				params.append(`${key}[]`, formatQueryValue(item));
			}
		} else {
			params.append(key, formatQueryValue(val));
		}
	}
	return params;
};

/**
 * 前端封装的 curl 方法
 * @params options 请求参数
 */
const curl = ({
	url, // 请求地址
	method = 'post', // 请求方法
	headers = {}, // 请求头
	query = {}, // url query
	data = {}, // post body
	responseType = 'json', // response data type
	timeout = 60000, // timeout
	errorMessage = '网络异常'
}) => {
	// 接口签名处理(让接口变动态)
	const signKey = 'klx05hb3n1c9ujp8uhxbs2ikkiowp212';
	const st = Date.now();

	const dtoHeaders = {
		...headers,
		s_t: st,
		s_sign: md5(`${signKey}_${st}`)
	}
	if (url.indexOf('/api/proj/') > -1 && typeof window !== 'undefined' && window.projKey) {
		dtoHeaders.proj_key = window.projKey;
	}

	// 构造请求参数 (把参数转换为 axios 参数)
	const ajaxStting = {
		url,
		method,
		params: normalizeQuery(query),
		data,
		responseType,
		timeout,
		headers: dtoHeaders
	};

	return axios.request(ajaxStting).then((response) => {
		const resData = response.data || {};

		// 后端API返回格式
		const { success } = resData;

		// 失败
		if (!success) {
			const { message, code } = resData;
			if (code === 442) {
				ElMessage.error('请求参数异常');
			} else if (code === 445) {
				ElMessage.error('请求不合法');
			} else if (code === 446) {
				ElMessage.error('缺少项目必要参数');
			} else if (code === 50000) {
				ElMessage.error(message);
			} else {
				ElMessage.error(errorMessage);
			}

			console.error(message);

			return Promise.resolve({ success, code, message });
		}

		// 成功
		const { data, metadata } = resData;
		return Promise.resolve({ success, data, metadata });
	}).catch((error) => {
		const message = error?.message || '';

		if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT' || message.match(/timeout/i)) {
			return Promise.resolve({
				message: 'Request Timeout',
				code: 504
			})
		}

		return Promise.resolve(error);
	});
}

export default curl;