import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';

let customParseFormatReady = false;

function ensureCustomParseFormat() {
	if (!customParseFormatReady) {
		dayjs.extend(customParseFormat);
		customParseFormatReady = true;
	}
}

const YMD_PREFIX_RE = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?:$|[T\s])/;
const MDY_PREFIX_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|\s)/;
const PURE_DIGITS_RE = /^\d+$/;

/**
 * 将日期选择器值格式化为本地日历日期 YYYY-MM-DD。
 *
 * 输入范围：
 * - Date 实例与数字毫秒时间戳（无效 Date / NaN 返回 'Invalid date'）
 * - ISO-8601 字符串（含本地无时区、Z 与 ±HH:mm 偏移）
 * - 常用日期/时间字符串（YYYY-MM-DD、YYYY/MM/DD、YYYY.MM.DD 及其带时间串、MM/DD/YYYY）
 * - 紧凑纯数字日历串（YYYY、YYYYMM、YYYYMMDD）
 *
 * 边界处理：
 * - 空串、空白串、null、无效 Date 及非法字符串返回 'Invalid date'
 * - 非法日历日（如 2023-02-29、2024-02-30、2024-13-01）通过 customParseFormat 严格校验返回 'Invalid date'，避免溢出到其他日期
 * - 7 位及以上非 YYYYMMDD 纯数字串（如 10/13 位时间戳字符串）与旧版 moment 一致返回 'Invalid date'
 */
export function formatDate(value) {
	if (typeof value === 'string') {
		const trimmed = value.trim();
		if (!trimmed) {
			return 'Invalid date';
		}

		ensureCustomParseFormat();
		if (PURE_DIGITS_RE.test(trimmed)) {
			if (trimmed.length === 8) {
				const parsed = dayjs(trimmed, 'YYYYMMDD', true);
				return parsed.isValid() ? parsed.format('YYYY-MM-DD') : 'Invalid date';
			}
			if (trimmed.length === 6) {
				const parsed = dayjs(trimmed, 'YYYYMM', true);
				return parsed.isValid() ? parsed.format('YYYY-MM-DD') : 'Invalid date';
			}
			if (trimmed.length >= 7) {
				return 'Invalid date';
			}
		} else {
			const ymd = YMD_PREFIX_RE.exec(trimmed);
			if (ymd) {
				const normalized = `${ymd[1]}-${ymd[3].padStart(2, '0')}-${ymd[4].padStart(2, '0')}`;
				if (!dayjs(normalized, 'YYYY-MM-DD', true).isValid()) {
					return 'Invalid date';
				}
			} else {
				const mdy = MDY_PREFIX_RE.exec(trimmed);
				if (mdy) {
					const normalized = `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
					if (!dayjs(normalized, 'YYYY-MM-DD', true).isValid()) {
						return 'Invalid date';
					}
				}
			}
		}
	}

	const parsed = dayjs(value);
	return parsed.isValid() ? parsed.format('YYYY-MM-DD') : 'Invalid date';
}
