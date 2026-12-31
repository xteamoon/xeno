<template>
	<el-date-picker
		v-model="dtoValue"
		v-bind="schema.option"
		type="daterange"
		range-separator="至"
		:start-placeholder="schema.label + '(开始)'"
		:end-placeholder="schema.label + '(结束)'"
		class="date-range"
	></el-date-picker>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { formatDate } from './format-date.js';

const { schemaKey, schema } = defineProps({
	schemaKey: String,
	schema: Object
});

const emit = defineEmits([ 'loaded' ]);

const dtoValue = ref([]);
const getValue = () => {
	return dtoValue.value?.length === 2 ? {
		[`${schemaKey}_start`]: formatDate(dtoValue.value[0]),
		[`${schemaKey}_end`]: formatDate(dtoValue.value[1])
	} : {}
}

const reset = () => {
	dtoValue.value = [];
}

onMounted(() => {
	reset();
	emit('loaded');
});

defineExpose({
	getValue,
	reset
});
</script>

<style lang="less" scoped></style>