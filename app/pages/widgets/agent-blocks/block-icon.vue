<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    width="18"
    height="18"
  >
    <path :d="paths[name] || paths.info" />
  </svg>
</template>

<script setup>
defineProps({
	name: { type: String, default: 'info' }
});
const paths = {
	approval: 'M12 3 4 6v6c0 4 3 7 8 9 5-2 8-5 8-9V6z M8.5 12l2.5 2.5 4.5-5',
	question: 'M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4 M12 16h.01 M21 12a9 9 0 0 1-12 8.5L3 21l1-5a9 9 0 1 1 17-4Z',
	tool_use: 'm7 7-5 5 5 5 M17 7l5 5-5 5 M14 4l-4 16',
	tool_result: 'M5 4v10a3 3 0 0 0 3 3h11 M15 12l5 5-5 5',
	observe: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
	plan: 'M12 2c0 7 3 10 10 10-7 0-10 3-10 10 0-7-3-10-10-10 7 0 10-3 10-10Z',
	final: 'm5 12 5 5L20 7',
	guardrail: 'M12 3 4 6v6c0 4 3 7 8 9 5-2 8-5 8-9V6z M12 8v4 M12 16h.01',
	info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z M12 8h.01 M12 11v5',
	close: 'm6 6 12 12M18 6 6 18',
	book: 'M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Z M12 6v14'
};
</script>

<style scoped>
svg { flex: none; vertical-align: middle; }
</style>
