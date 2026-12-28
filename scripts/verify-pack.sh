#!/usr/bin/env bash
# 打包冒烟：npm pack → 装进临时空项目 → 以「npm 安装」方式（走 dist/）验证 xeno 可用
# 见 sdd/part2-ts/plan.md「发布」
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
PORT="${VERIFY_PORT:-18090}"
SERVER_PID=""
cleanup() {
	[ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null || true
	rm -rf "$WORK"
}
trap cleanup EXIT

cd "$ROOT"
TGZ="$WORK/$(npm pack --silent --pack-destination "$WORK" | tail -1)"
echo "[verify:pack] packed $(basename "$TGZ")"

# 1. 产物必须包含 dist 编译结果与非代码资源，不得包含测试 / fixture / 源码 .ts 之外的私有内容
FILES="$(tar tzf "$TGZ")"
for f in package/LICENSE package/index.cjs package/types/public.d.ts package/types/ai.d.ts package/dist/xeno.js package/dist/xeno-core/index.js package/app/public/static/logo.png package/app/public/static/normalize.css package/app/view/entry.tpl package/app/vite/libs/blank.js package/app/pages/common/agent-turn.js package/app/pages/common/agent-timeline.js package/app/pages/widgets/agent-blocks/agent-blocks.vue; do
	echo "$FILES" | grep -qx "$f" || { echo "[verify:pack] missing $f"; exit 1; }
done
if echo "$FILES" | grep -qE '^package/(test/|model/fixture-|sdd/|logs/)'; then
	echo "[verify:pack] tgz contains test / fixture / sdd / logs"; exit 1
fi

tar -xOzf "$TGZ" package/LICENSE | cmp - "$ROOT/LICENSE" || { echo "[verify:pack] LICENSE mismatch"; exit 1; }

# 2. 装进空项目（node_modules 里只能跑 dist/）
cd "$WORK"
echo '{ "name": "verify-xeno", "private": true }' > package.json
npm install --no-audit --no-fund "$TGZ" >/dev/null

node -e "
const pkg = require('@xteamoon/xeno/package.json');
if (pkg.license !== 'SEE LICENSE IN LICENSE') throw new Error('invalid license metadata');
const xeno = require('@xteamoon/xeno');
for (const k of ['serverStart', 'frontendBuild']) {
	if (typeof xeno[k] !== 'function') throw new Error('missing ' + k);
}
if (typeof xeno.Controller.Base !== 'function' || typeof xeno.Service.Base !== 'function') {
	throw new Error('missing Controller.Base / Service.Base');
}
console.log('[verify:pack] require(@xteamoon/xeno) ok');
"

# 3. 空业务项目启动服务：中间件 + 路由链路可用
IP=127.0.0.1 _ENV=production PORT="$PORT" node -e "require('@xteamoon/xeno').serverStart({ name: 'verify' })" > server.log 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 40); do
	curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break
	sleep 0.25
done
CODE="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")"
SIGN="$(curl -s "http://127.0.0.1:$PORT/api/project/list")"
[ "$CODE" = "302" ] || { echo "[verify:pack] GET / expected 302, got $CODE"; cat server.log; exit 1; }
echo "$SIGN" | grep -q '"code":445' || { echo "[verify:pack] /api without sign expected 445, got $SIGN"; cat server.log; exit 1; }
echo "[verify:pack] serverStart ok (GET / 302, /api 445)"

# 4. 构建层也走 dist：空业务项目跑一次生产构建（框架自带 entry.dashboard，$business* 全部落到 blank.js）
_ENV=production node -e "require('@xteamoon/xeno').frontendBuild('production')" > build.log 2>&1 || { cat build.log; exit 1; }
grep -q 'build done' build.log || { echo "[verify:pack] frontendBuild(production) failed"; tail -20 build.log; exit 1; }
TPL="app/public/dist/entry.dashboard.tpl"
[ -f "$TPL" ] || { echo "[verify:pack] missing $TPL"; exit 1; }
for ref in $(grep -oE '(href|src)="/dist/prod/[^"]*"' "$TPL" | sed -E 's#.*"/dist/prod/([^"]*)"#\1#'); do
	[ -f "app/public/dist/prod/$ref" ] || { echo "[verify:pack] tpl refers missing $ref"; exit 1; }
done
echo "[verify:pack] frontendBuild(production) ok ($(grep -c '' <<< "$(ls app/public/dist/prod/js)") js chunks)"
echo "[verify:pack] passed"
