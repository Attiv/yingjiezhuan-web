#!/bin/zsh
# 只启动本机游戏。不开启局域网访问，不换端口，不读写其他浏览器的数据。
set -eu
project="${0:A:h:h}"
cd "$project"
url='http://127.0.0.1:5173/'
export PATH="$HOME/.local/node/current/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
no_open=0
[[ "${1:-}" != "--no-open" ]] || no_open=1
ready() {
  local html
  html=$(/usr/bin/curl --noproxy '*' -fsS --max-time 2 "$url" 2>/dev/null) || return 1
  [[ "$html" == *'id="mode-picker"'* && "$html" == *'三國志英傑傳'* ]]
}
show_game() {
  echo "英杰传已就绪：$url"
  echo "若原来的地址是 http://localhost:5173/，请继续用原地址以读取原浏览器存档。"
  (( no_open )) || /usr/bin/open "$url"
}
if ready; then show_game; exit 0; fi
if /usr/sbin/lsof -nP -iTCP:5173 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "本机 5173 已被其他服务占用或不是新版英杰传。没有停止该程序，请在关掉它后重试。"; exit 1
fi
if [[ ! -r dist/index.html || ! -r node_modules/vite/bin/vite.js ]]; then
  echo "缺少本机英杰传生产构建或依赖：$project"; exit 1
fi
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5173 --strictPort &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM HUP
for i in {1..80}; do
  if ready; then show_game; echo "保留此终端窗口即可游玩；关闭窗口会停止本地服务。"; wait "$pid"; exit 0; fi
  kill -0 "$pid" 2>/dev/null || exit 1
  sleep .1
done
echo "等待本机英杰传超时。"; exit 1
