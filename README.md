# Vivito

Учебный REST API сервиса объявлений на **NestJS + TypeScript + PostgreSQL**.
Объём и порядок разработки: [docs/plan.md](docs/plan.md).
История изменений и результаты проверок: [IMP_LOG.md](IMP_LOG.md).

Архитектура и навигация по коду для защиты: [ARCITECTURE.md](ARCITECTURE.md).

## Текущее состояние: этап 5 — финальная проверка и сдача

Реализованы:

- NestJS 11, strict TypeScript, ESLint, Prettier и lockfile.
- Модули `auth`, `users`, `categories`, `listings`, `favorites`, `health`.
- TypeORM-сущности, подключение PostgreSQL, начальная обратимая миграция
  с ограничениями, внешними ключами и индексами. `synchronize: false`.
- Реальные реализации пяти репозиториев, зарегистрированные в Nest DI.
- Атомарная ротация refresh-хеша, смена статусов, идемпотентное избранное,
  транзакционное удаление аккаунта с защитой последнего администратора.
- Идемпотентный seed категорий без секретов и пользователей.
- Dockerfile и Compose с отдельным сервисом миграций.
- DTO, безопасные response-преобразования, конфигурация и обработка ошибок.
- Unit/HTTP-тестовый каркас и integration-тесты на реальном PostgreSQL.

Дополнительно реализованы все бизнес-маршруты плана: регистрация и вход,
Argon2id, JWT/guards, роли, refresh-сессии с ротацией и немедленным отзывом,
профиль и удаление аккаунта, безопасный CRUD категорий и объявлений,
каталог, избранное, health/readiness, Swagger и HTTP-тесты с PostgreSQL.
Добавлены Helmet, лимиты запросов и команды обслуживания.

Этап 4 добавляет расширенную матрицу отказов и конкурентных HTTP-сценариев,
проверки Helmet, ограничения тела запроса и всех rate limits, объединённое
unit/integration/e2e-покрытие с обязательными порогами.
[Матрица тестирования и границы проверок](docs/testing.md).

Этап 5 добавляет GitHub Actions (`.github/workflows/ci.yml`), healthcheck API,
автоматическую HTTP-демонстрацию (`scripts/demo.mjs`) и инструкцию проверки
чистого клона. Новые npm-зависимости и системные установки не требуются.
Подробности демонстрации: [docs/demo.md](docs/demo.md).

## Быстрый выбор режима

| Задача                                       | Что нужно на компьютере                                 | С чего начать                                           |
| -------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------- |
| Запустить API и показать проект              | Docker Engine + Compose v2+ с `--wait`, доступ к daemon | Следующий раздел; Node/npm/PostgreSQL на хосте не нужны |
| Писать код, открыть Swagger, запускать тесты | Node 26.15.x, npm 12; Docker для integration/e2e        | «Локальная разработка» и «Проверки»                     |
| Проверить публичный сервер                   | Docker на сервере, HTTPS reverse proxy, резервные копии | «Развёртывание и обновление»                            |

Примеры команд рассчитаны на Bash/POSIX shell; в Fish команды `export`,
`set -a` и подстановки нужно запускать через Bash или адаптировать.
Для скачивания образов и `npm ci` нужен интернет. Не добавляйте `.env` и токены в Git.

## Запуск через Docker Compose

Требуются Docker Engine и Docker Compose. Системные Node.js, npm и PostgreSQL
для запуска контейнеров не нужны. Образы используют Node.js **26.15.0**
(с npm 12) и PostgreSQL **18.4**, такую же версию БД используют integration-тесты.
Версии npm-пакетов воспроизводимо устанавливаются через `npm ci` из lockfile.

```bash
# Для первого запуска получите репозиторий и перейдите в его каталог:
# git clone <URL-вашего-репозитория> vivito && cd vivito
# Если .env уже существует, не перезаписывайте его.
cp .env.example .env
```

Замените `JWT_SECRET` и `POSTGRES_PASSWORD` в `.env` **разными** случайными
hex-строками. Без Node на хосте их можно сгенерировать Docker-командой,
выполнив её дважды (вывод — секрет, не публикуйте):

```bash
docker run --rm node:26.15.0-bookworm-slim node -e \
  "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
# Альтернатива, если установлен OpenSSL: openssl rand -hex 32
```

В `.env` достаточно настроить `POSTGRES_PASSWORD` и `JWT_SECRET`;
`PORT=3000` можно заменить на свободный порт, например 3300.
`DATABASE_URL` из шаблона используется только локальными npm-командами:
Compose сам формирует адрес с `db:5432` и `POSTGRES_PASSWORD`.

```bash
docker compose up --build --wait --wait-timeout 180 api
docker compose ps
# Не требует curl на хосте; успешный ответ означает готовность API и БД:
docker compose exec -T api node -e \
  "fetch('http://127.0.0.1:3000/api/v1/health').then(async r => { console.log(r.status, await r.text()); process.exit(r.ok ? 0 : 1); }).catch(() => process.exit(1))"
```

`--wait` запускает контейнеры в фоне и ждёт healthcheck API; при ошибке
смотрите `docker compose logs --tail=100 migrate api db`. Первый запуск
дольше из-за загрузки образов и установки зависимостей в build stages.
Режим с логами в терминале: `docker compose up --build api`;
после Ctrl+C контейнеры можно снова поднять той же командой.

Compose ждёт готовности БД, выполняет миграции отдельным сервисом `migrate`,
после их успешного завершения запускает API на `http://localhost:3000`.
Порт API привязан к loopback; PostgreSQL наружу не публикуется.
`JWT_SECRET` из примера запрещён в production: перед запуском замените его.

Начальные категории добавляются отдельно:

```bash
docker compose --profile tools run --rm seed
```

Повторный seed не создаёт дубли и не перезаписывает отредактированные категории.
После seed можно выполнить полную демонстрацию без Node/npm на хосте:

```bash
docker compose --profile tools run --rm demo
```

Ожидаемый итог: `DEMO PASSED`. Сценарий создаёт два временных аккаунта,
проверяет публикацию, поиск, избранное, запрет чужого изменения, refresh
и немедленный отзыв сессии, затем удаляет созданные аккаунты и их данные.
Он не выводит пароли или токены. Используйте тестовую БД; после сетевого
сбоя очистка может не завершиться. Подробный разбор — [docs/demo.md](docs/demo.md).
Несколько быстрых повторов могут дать штатный `429`: ждите `Retry-After`,
не отключайте guard. Демонстрация не заменяет полную тестовую матрицу.

Создание администратора (интерактивный ввод email, имени и пароля; пароль
не отображается и не передаётся в аргументах команды):

```bash
docker compose --profile tools run --rm create-admin
```

Команда создаёт нового администратора, но не повышает роль существующего
пользователя. Пароль — 12–128 символов. Нужен настоящий интерактивный терминал:
не добавляйте `-T`, не передавайте пароль через аргументы, pipe или CI-логи.
После создания войдите через `/api/v1/auth/login`; регистрация через API
всегда создаёт только `USER`. CLI намеренно не создаёт сессию автоматически.
Для удаления истёкших сессий периодически запускайте отдельную команду
(встроенного планировщика нет):

```bash
docker compose --profile tools run --rm cleanup-sessions
```

Остановка без удаления данных:

```bash
docker compose down
```

**Удаление всех данных БД, необратимо:** только при необходимости выполните
`docker compose down --volumes`. Пароль в `.env` должен соответствовать паролю
уже созданного volume: изменение переменной не меняет пароль существующей БД.

## Развёртывание и обновление

Compose подходит для учебного развёртывания на одном сервере. Это не готовая
HA-инфраструктура: нет встроенных TLS, планировщика, общего rate-limit storage,
автоматического backup, мониторинга и ротации секретов.

1. Установите Docker Engine и Compose, скопируйте репозиторий на сервер.
2. Создайте `.env` и задайте секреты по инструкции выше; ограничьте доступ
   к файлу, например `chmod 600 .env`. Сохраните секреты отдельно безопасным способом.
3. Запустите `docker compose up --build --wait --wait-timeout 180 api`,
   выполните seed и при необходимости создайте администратора.
4. API слушает только `127.0.0.1:${PORT:-3000}` хоста; для публичного доступа
   поставьте перед ним HTTPS reverse proxy. БД наружу не публикуйте.
5. Не включайте `trust proxy` без списка доверенных proxy: сейчас клиенты
   за proxy делят его IP-бюджет. Для нескольких API-процессов требуется
   отдельное решение распределённых лимитов; текущий storage — в памяти.
6. Если появится браузерный клиент, задайте его точный origin в `CORS_ORIGINS`.
   Swagger в production выключен; используйте README и HTTP-клиент.

### Обновление версии и миграции

Перед обновлением сделайте backup. Получите проверенную версию исходников
и повторите `docker compose up --build --wait --wait-timeout 180 api`:
сервис `migrate` применяет ещё не выполненные миграции перед запуском новой API.
При неуспешной миграции API не должен стартовать; изучите логи `migrate`,
не обходите зависимость и не включайте `synchronize`.
При обновлении работающей системы нужен план окна обслуживания: Compose
не гарантирует zero-downtime и совместимость старого API с новой схемой.
Откат образа не откатывает схему автоматически.

Пример ручного backup из запущенного Compose (Bash, защищённый локальный файл):

```bash
umask 077
docker compose exec -T db pg_dump -U vivito -d vivito -Fc > backup.dump
# Проверьте код завершения и сохраните копию вне сервера.
```

Восстанавливать backup следует в отдельную подготовленную БД с проверкой
совместимости версии. Не запускайте очистку/restore поверх рабочей БД
без отдельного плана. В backup есть персональные данные и хеши — не коммитьте его.

### Диагностика

| Симптом                                  | Что проверить                                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Compose сообщает `Set ... in .env`       | Текущий каталог, наличие `.env`, непустые `JWT_SECRET`/`POSTGRES_PASSWORD`                                |
| API не стартует из-за конфигурации       | Секрет не из примера, длина ≥32, корректные TTL/origins; `logs api`                                       |
| Порт занят                               | Измените `PORT` в `.env`; внутренний порт API остаётся 3000                                               |
| `migrate` завершился с ошибкой           | `logs migrate db`, готовность БД, пароль существующего volume                                             |
| После изменения пароля БД нет соединения | `.env` не меняет пароль уже созданной БД; восстановите прежний секрет или меняйте пароль через PostgreSQL |
| Пустые категории                         | Выполните seed; он не запускается автоматически                                                           |
| `/api/docs` даёт 404 в Compose           | Это штатно: Swagger подключён только вне production                                                       |
| 429                                      | Следуйте `Retry-After`; частые demo/login и health-запросы расходуют лимит                                |
| Testcontainers не стартует               | `docker info`, права на daemon, доступ к образу PostgreSQL; локальная БД не помогает                      |
| ADMIN CLI завершается ошибкой            | Интерактивный TTY, новый email, пароль/подтверждение, выполненные миграции                                |

`docker compose restart api` только перезапускает прежний контейнер, а не
пересобирает код. Используйте `up --build` для новой версии.
`docker compose down` сохраняет volume. `down --volumes` удаляет его навсегда;
не используйте для устранения ошибки на рабочей системе. Не применяйте
`docker system prune` как штатную очистку проекта.

## Локальная разработка

Требуются **Node.js 26.15.x** (`.nvmrc`) и **npm 12**, а также доступный PostgreSQL
18.4 для локального API. Для integration/e2e/coverage нужен работающий Docker
daemon; локальная БД для этих тестов не нужна. Если Docker доступен, простой
вариант отдельной development-БД с портом на loopback:

```bash
# Не используйте пароль из примера; сначала задайте его в окружении Bash.
# export DEV_DB_PASSWORD=<случайная-hex-строка>
docker run -d --name vivito-dev-db \
  -e POSTGRES_USER=vivito -e POSTGRES_DB=vivito \
  -e POSTGRES_PASSWORD="$DEV_DB_PASSWORD" \
  -p 127.0.0.1:5432:5432 -v vivito-dev-data:/var/lib/postgresql \
  postgres:18.4-bookworm
```

В `.env` задайте `DATABASE_URL=postgresql://vivito:<тот-же-пароль>@localhost:5432/vivito`.
Этот контейнер не является Compose-БД: не смешивайте их volumes и конфигурации.
Для остановки: `docker stop vivito-dev-db`, повторного запуска —
`docker start vivito-dev-db`. `docker rm` и `docker volume rm vivito-dev-data`
используйте только после решения удалить именно development-окружение.

```bash
npm ci
cp .env.example .env
# Настройте DATABASE_URL и JWT_SECRET.
# Для Bash: проверьте содержимое своего .env перед source.
set -a
. ./.env
set +a
npm run migration:run
npm run seed:categories
npm run create-admin  # интерактивно; DATABASE_URL из окружения
npm run start:dev
```

Nest загружает `.env` при запуске; CLI миграций и seed получают `DATABASE_URL`
из окружения явно, без неявного чтения локального файла. Если БД запущена через
Compose, локальные npm-команды не смогут обращаться к ней через localhost:
используйте команды внутри контейнеров или отдельный локальный PostgreSQL.

```bash
npm run build
npm run start:prod
# Откат последней миграции (начальная миграция удаляет все таблицы проекта!):
# npm run migration:revert
```

Автосинхронизация и автоматический запуск миграций в API отключены.
Миграции выполняются один раз до запуска приложения, не каждым экземпляром API.

### Переменные окружения

| Переменная               | Значение по умолчанию      | Назначение                                                                |
| ------------------------ | -------------------------- | ------------------------------------------------------------------------- |
| `NODE_ENV`               | `development`              | `development`, `test` или `production`                                    |
| `PORT`                   | `3000`                     | HTTP-порт                                                                 |
| `DATABASE_URL`           | обязательно для npm-команд | PostgreSQL URL; Compose формирует его с хостом `db`                       |
| `POSTGRES_PASSWORD`      | обязательно для Compose    | Пароль БД; используйте случайную hex-строку                               |
| `JWT_SECRET`             | обязательно                | Не менее 32 символов, без внешних пробелов                                |
| `JWT_ISSUER`             | `vivito`                   | Issuer access-токена                                                      |
| `JWT_AUDIENCE`           | `vivito-api`               | Audience access-токена                                                    |
| `JWT_ACCESS_TTL_SECONDS` | `900`                      | Срок access-токена                                                        |
| `REFRESH_TTL_SECONDS`    | `604800`                   | Срок refresh-сессии                                                       |
| `CORS_ORIGINS`           | пусто                      | Точные HTTP(S) origins через запятую                                      |
| `BACKEND_IMAGE`          | `vivito:local`             | Compose: локальный тег backend-образа, без автоматической публикации      |
| `COMPOSE_PROJECT_NAME`   | `vivito`                   | Compose: отдельное имя для контейнеров, сети и volume; также можно `-p`   |
| `DEMO_BASE_URL`          | `http://127.0.0.1:3000`    | Только `node scripts/demo.mjs`; Compose demo использует `http://api:3000` |

При пустом `CORS_ORIGINS` CORS не включается. CORS не заменяет аутентификацию.
`.env` игнорируется Git и не попадает в Docker build context.
Access JWT подписывается HS256, проверяются issuer/audience/exp и активная
сессия в БД. Роль читается из БД на каждом запросе. Refresh — случайные
32 байта, в БД только SHA-256; ротация не продлевает исходный срок сессии.
`npm run sessions:cleanup` удаляет истёкшие сессии, используя `DATABASE_URL`
из окружения. Токены возвращаются в JSON; cookie-аутентификации нет.

## API и примеры запросов

Базовый префикс: `/api/v1`. Полный список маршрутов и правила:
[план, раздел 6](docs/plan.md#6-общие-соглашения-rest-api).

При локальном `npm run start:dev` доступны:

- Swagger UI: `http://localhost:3000/api/docs`.
- OpenAPI JSON: `http://localhost:3000/api/docs-json`.
- Readiness: `GET http://localhost:3000/api/v1/health` (`200` / `503`).

**В production Swagger отключён**, включая JSON. Compose запускает API
именно в production; публичные бизнес-маршруты и health при этом работают.

Регистрация (используйте собственные данные и пароль, не публикуйте ответ с токенами):

```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"reader@example.test","password":"example-password-12345","displayName":"Покупатель"}'
```

Ответ: `user`, `accessToken`, `refreshToken`, `expiresIn`.
Вход: `POST /auth/login` с `email` и `password`.
Далее задайте `ACCESS_TOKEN` и `REFRESH_TOKEN` из ответа только в локальном
окружении; не сохраняйте токены в Git или общедоступных логах.

```bash
curl http://localhost:3000/api/v1/users/me \
  -H "Authorization: Bearer $ACCESS_TOKEN"
curl http://localhost:3000/api/v1/categories
curl 'http://localhost:3000/api/v1/listings?search=велосипед&sort=priceAsc&page=1&limit=20'
curl -X POST http://localhost:3000/api/v1/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"
curl -X POST http://localhost:3000/api/v1/auth/logout \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

После refresh используйте **новый** refresh-токен: старый больше не действует.
Потеря ответа после ротации требует повторного входа. Logout и отзыв сессии
немедленно блокируют и ранее выпущенные access-токены этой сессии.
`GET /auth/sessions` возвращает массив безопасных метаданных активных сессий,
`DELETE /auth/sessions/:id` отзывает выбранную собственную сессию.

Создание объявления (`CATEGORY_ID` возьмите из списка категорий):

```bash
curl -X POST http://localhost:3000/api/v1/listings \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"title\":\"Городской велосипед\",\"description\":\"Исправный велосипед после обслуживания\",\"priceMinor\":1500000,\"categoryId\":\"$CATEGORY_ID\",\"city\":\"Москва\"}"
# LISTING_ID — id из ответа, изначально status=DRAFT
curl -X PATCH "http://localhost:3000/api/v1/listings/$LISTING_ID/status" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H 'Content-Type: application/json' -d '{"status":"PUBLISHED"}'
# Добавить чужое опубликованное объявление (токен второго пользователя):
curl -X PUT "http://localhost:3000/api/v1/favorites/$LISTING_ID" \
  -H "Authorization: Bearer $SECOND_ACCESS_TOKEN"
```

`USER` управляет только своими ресурсами; `ADMIN` дополнительно управляет
категориями, просматривает пользователей и модерирует любые объявления.
Чужие черновики/закрытые объявления скрыты (`404`), изменение видимого
чужого объявления запрещено (`403`). Удаление аккаунта:
`DELETE /users/me` с JSON `{ "password": "текущий пароль" }`.
Последнего администратора удалить нельзя (`409`).

Защита: Helmet, тело запроса до 100 KB, точный CORS allowlist, глобальный
лимит 120 запросов/минуту/IP, для register/login/refresh — по 10/минуту/IP.
Лимиты хранятся в памяти одного процесса. Reverse proxy не считается доверенным
автоматически; `X-Forwarded-For` не позволяет подменить IP, но за proxy без
отдельной настройки клиенты делят его лимит. Для внешнего доступа нужен HTTPS.

Лимит 100 KB применяется одинаково в приложении и HTTP-тестах к JSON и
URL-encoded: превышение возвращает `413 PAYLOAD_TOO_LARGE`, некорректный JSON —
`400 BAD_REQUEST`, без исходного тела или технических подробностей.

## Проверки

Сначала `npm ci` на Node 26.15.x/npm 12. Unit, lint, format, typecheck и build
не требуют запущенной БД. Для integration/e2e и итогового coverage проверьте
`docker info`; Testcontainers должен иметь право создавать/удалять контейнеры
и скачивать `postgres:18.4-bookworm`. Не отключайте защиту тестовой очистки.
Не запускайте несколько integration/coverage-команд одновременно.

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:all
npm run test:cov
npm run build
npm audit
```

- Unit-тесты: `src/**/*.spec.ts`; подключение к БД в них заменено заглушкой.
- Integration: `test/integration`, последовательный запуск. Testcontainers
  создаёт одноразовую `vivito_test`, применяет настоящую миграцию и очищает
  таблицы перед тестами. Внешняя `DATABASE_URL` не используется, очистка
  проверяет имя БД и `NODE_ENV=test`. Соединения и контейнер закрываются.
- Проверяются CRUD репозиториев, ограничения, скрытые поля, точные bigint-цены,
  каталог и стабильная пагинация, seed, конкурентные операции, каскады,
  откат удаления и реальное подключение модулей Nest.
- HTTP/e2e: настоящее Nest-приложение со всеми pipes, filters, guards и
  одноразовым PostgreSQL `vivito_e2e_test`, миграции перед запуском. Проверяются
  все бизнес-маршруты, изоляция пользователей, роли, видимость, конкурентный
  refresh, отзыв сессий, каталог, избранное, удаление аккаунта и OpenAPI.
  Бизнес-suite отключает rate limit для независимости сценариев; отдельный
  HTTP-suite проверяет реальные `429` для register/login/refresh, общий лимит
  120 запросов, `Retry-After` и невозможность обхода через `X-Forwarded-For`.
  Добавлены проверки ошибок всех защищённых маршрутов, UUID, mass assignment,
  смены роли и конкурентной регистрации/удаления последних администраторов.
  Тестовый probe-suite сохранён для проверки общей HTTP-валидации.
- `npm run test:cov` — **итоговое покрытие всех трёх уровней** одним
  последовательным запуском Jest. Требуются Docker daemon и возможность
  запустить PostgreSQL Testcontainers; локальная БД и `.env` не нужны.
  Порог: **90% statements/functions/lines и 85% branches**. Команда завершается
  ошибкой при непрохождении тестов или любого порога.
- Отчёты: `coverage/combined/index.html`, `lcov.info`, `coverage-final.json`,
  `coverage-summary.json`. Счётчики объединяются по исходным файлам с source
  maps, проценты не складываются и не усредняются.
- Последний результат: **265 тестов** (151 unit + 20 integration + 94 HTTP),
  **93,51% statements, 89,11% branches, 97,30% functions, 93,41% lines**.
- Диагностический unit-only отчёт: `npm run test:cov:unit` → `coverage/unit`;
  `npm run test:integration -- --coverage` → `coverage/integration`.
  Их проценты не заменяют итоговую проверку. Сервисы, контроллеры, guards,
  репозитории и CLI-команды не исключены; узкие декларативные исключения
  и границы проверок описаны в [матрице](docs/testing.md#покрытие-и-границы).

## CI и проверка чистого клона

GitHub Actions: `.github/workflows/ci.yml`, события `push`, `pull_request`
и ручной `workflow_dispatch`. Два независимых job:

- `checks`: Node из `.nvmrc`, `npm ci`, format, lint, typecheck, полный coverage
  с PostgreSQL Testcontainers, build, audit. Отчёт coverage сохраняется
  артефактом на 7 дней, в том числе при падении последующих шагов.
- `compose`: генерирует временные секреты, собирает Dockerfile, поднимает
  пустую БД, выполняет миграции, ждёт healthcheck API, дважды запускает seed,
  выполняет HTTP demo и всегда пытается удалить временные контейнеры/volume.

Нужен Linux runner с Docker daemon/Compose (используется `ubuntu-latest`).
Внешняя БД, секреты GitHub и registry credentials не нужны; образы не публикуются.
Workflow добавлен в репозиторий; реальный запуск на GitHub возможен только
после push. Локальная успешная проверка не выдаётся за удалённый зелёный CI.

Чтобы независимо проверить контейнерный путь, клонируйте **версию с файлами
этапа 5** в новый каталог. Не копируйте `node_modules`, `dist`, `coverage`,
рабочий `.env` или данные PostgreSQL. Создайте новый `.env` по инструкции,
поставьте `PORT=3305` (или другой свободный порт) и `BACKEND_IMAGE=vivito:clean-check`.
Во всех командах используйте одинаковое `-p`, чтобы не затронуть рабочую БД:

```bash
docker compose -p vivito-clean-check up --build --wait --wait-timeout 180 api
docker compose -p vivito-clean-check --profile tools run --rm seed
docker compose -p vivito-clean-check --profile tools run --rm demo
# Только для созданного выше одноразового проекта; удалит его тестовую БД:
docker compose -p vivito-clean-check --profile tools down --volumes --remove-orphans
```

Итог локальной финальной проверки: Docker-only запуск, миграции пустой БД,
двойной seed, HTTP demo и очистка данных прошли. Так как изменения этапа 5
ещё не закоммичены в этой итерации, проверялся свежий локальный клон HEAD
с наложением текущих изменённых Compose/demo/CI файлов; это проверка
рабочего снимка без локальных зависимостей, не скачивание опубликованной версии.
Детали и ограничения — [IMP_LOG.md](IMP_LOG.md).

## Структура

```text
src/
  main.ts, app.module.ts, setup-app.ts, setup-swagger.ts
  config/                    # настройки и валидация окружения
  common/                    # DTO, фильтр, guards, decorators, Argon2id
  database/
    database.module.ts       # подключение через Nest TypeOrmModule
    data-source.ts           # общая конфигурация API, CLI и тестов
    migrations/              # начальная схема, up/down
    seeds/categories.ts      # отдельный идемпотентный seed
    commands/                # create-admin, cleanup-sessions
    paginate.ts              # метаданные и безопасный offset
  modules/
    auth/, users/, categories/, listings/, favorites/, health/
    # Controllers → services → repository contracts → PostgreSQL
 test/
  integration/               # PostgreSQL/Testcontainers
  e2e/                       # бизнес-API с PostgreSQL, Swagger, rate limit
```

## Правила хранения

- Создание пользователя всегда задаёт `USER`; email нормализуется при записи
  и поиске. Уникальный индекс защищает конкурентную регистрацию. Известные
  конфликты уникальности и используемой категории преобразуются в HTTP `409`.
- Создание объявления всегда задаёт `DRAFT`. Обновление содержимого принимает
  только явно разрешённые поля; статус меняется отдельно с проверкой ожидаемого
  состояния и блокировкой строки. Первая дата публикации сохраняется.
- Цена хранится целым `bigint` в диапазоне 0–100 000 000 000 копеек.
- Каталог показывает только `PUBLISHED`, использует параметризованный поиск
  `ILIKE` с экранированием `%`, `_` и `\`. Город сравнивается без учёта регистра.
  Сортировка стабильна за счёт дополнительного ключа `id`.
- Добавление избранного проверяет публикацию и владельца под блокировкой строки,
  дубли обрабатываются `ON CONFLICT`. Для скрытых объявлений запрос избранного
  не загружает содержимое (связь `listing` равна `null`). API возвращает
  такую запись как `{ listingId, available: false }`.
- Используемую категорию нельзя удалить (`RESTRICT`); избранное и сессии
  каскадно удаляются с владельцем. Удаление аккаунта сначала удаляет объявления,
  затем пользователя, в одной транзакции. Общая advisory-блокировка сериализует
  удаление аккаунтов и защищает последнего администратора. Будущие операции
  понижения роли должны использовать тот же протокол блокировки.
- Ротация refresh проверяет старый хеш, срок и отзыв одним атомарным UPDATE,
  не продлевает срок сессии. Обычные чтения не возвращают хеши паролей/токенов.

## Подготовка к защите

По текущему запросу выполнен этап 5: добавлены CI и демонстрационный сценарий,
проверен Docker-only запуск свежего снимка. Для изучения кода используйте
[ARCITECTURE.md](ARCITECTURE.md), для показа — [docs/demo.md](docs/demo.md).
Интерактивное создание ADMIN проверено через псевдотерминал, включая скрытие
пароля, вход и ADMIN-доступ. Результаты и ограничения записаны в IMP_LOG.md.

Не выполнялись push, удалённый GitHub Actions, публичный деплой, настройка
TLS/reverse proxy, нагрузочное тестирование и внешний pentest. Согласование
замены Spring на NestJS с преподавателем остаётся организационным условием
сдачи, а не результатом автоматических тестов.
