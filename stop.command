#!/bin/bash
# Остановка календаря релизов. Двойной клик в Finder.
cd "$(dirname "$0")" || exit 1
docker compose down
read -r -p "Нажмите Enter, чтобы закрыть..."
