#!/usr/bin/env bash

# Fairway Atelier をローカルで確認するためのサーバーです。
# server/.venv があれば FastAPI（server/app.py）、なければ静的配信だけを行います。
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dist_dir="$script_dir/dist"
requested_port="${PORT:-}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 が見つかりません。Python 3 をインストールしてから実行してください。" >&2
  exit 1
fi

if [[ ! -d "$dist_dir" ]]; then
  echo "配信対象のディレクトリが見つかりません: $dist_dir" >&2
  exit 1
fi

if [[ -n "$requested_port" ]] && { [[ ! "$requested_port" =~ ^[0-9]+$ ]] || (( requested_port < 1 || requested_port > 65535 )); }; then
  echo "PORT には 1〜65535 の整数を指定してください: $requested_port" >&2
  exit 1
fi

if [[ -n "$requested_port" ]]; then
  port="$requested_port"
else
  for candidate_port in {8080..8089}; do
    if python3 -c 'import socket, sys; sock = socket.socket(); sock.bind(("127.0.0.1", int(sys.argv[1]))); sock.close()' "$candidate_port" 2>/dev/null; then
      port="$candidate_port"
      break
    fi
  done

  if [[ -z "${port:-}" ]]; then
    echo "8080〜8089 がすべて使用中です。PORT=3000 ./start-local.sh のように空いているポートを指定してください。" >&2
    exit 1
  fi
fi

venv_python="$script_dir/server/.venv/bin/python"
if [[ -x "$venv_python" ]]; then
  echo "Fairway Atelier を http://localhost:$port で起動します（依頼の受け渡しあり）。終了するには Ctrl+C を押してください。"
  exec "$venv_python" -m uvicorn app:app --app-dir "$script_dir/server" --host 127.0.0.1 --port "$port"
fi

echo "Fairway Atelier を http://localhost:$port で起動します（配信のみ。依頼の受け渡しは README の「ローカルサーバー」を参照）。終了するには Ctrl+C を押してください。"
exec python3 -m http.server "$port" --bind 127.0.0.1 --directory "$dist_dir"
