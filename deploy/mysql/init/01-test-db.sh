#!/bin/sh
set -eu

case "${DB_NAME_TEST:-}" in
  ''|*[!A-Za-z0-9_]*)
    echo "DB_NAME_TEST debe contener solo letras, números y guiones bajos." >&2
    exit 1
    ;;
esac

case "${MYSQL_USER:-}" in
  ''|*[!A-Za-z0-9_]*)
    echo "DB_USER debe contener solo letras, números y guiones bajos." >&2
    exit 1
    ;;
esac

if [ "$DB_NAME_TEST" = "$MYSQL_DATABASE" ]; then
  echo "DB_NAME_TEST debe ser distinta de DB_NAME." >&2
  exit 1
fi

mysql -uroot -p"$MYSQL_ROOT_PASSWORD" <<-EOSQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME_TEST}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
GRANT ALL PRIVILEGES ON \`${DB_NAME_TEST}\`.* TO '${MYSQL_USER}'@'%';
FLUSH PRIVILEGES;
EOSQL
