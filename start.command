#!/bin/bash
# Запуск календаря релизов в Docker. Двойной клик в Finder.
cd "$(dirname "$0")" || exit 1

if ! docker info >/dev/null 2>&1; then
  echo "Docker не запущен. Откройте Docker Desktop и повторите."
  read -r -p "Нажмите Enter, чтобы закрыть..."
  exit 1
fi

docker compose up -d
echo
echo "Календарь релизов: http://localhost:4000"
echo "Логин администратора: admin / admin12345 (смените пароль в админке)."
read -r -p "Нажмите Enter, чтобы закрыть..."
