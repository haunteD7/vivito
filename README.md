# Vivito

Учебный REST API сервиса объявлений на **NestJS + TypeScript + PostgreSQL**.
Объём и порядок разработки: [docs/plan.md](docs/plan.md).
История изменений и результаты проверок: [IMP_LOG.md](IMP_LOG.md).

## Текущее состояние: этап 4 — тестирование и усиление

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

**Следующий этап 5:** CI, демонстрация и финальная проверка чистого клона.
Дополнительных системных инструментов или новых npm-зависимостей для этапа 4 нет.

## Запуск через Docker Compose

Требуются Docker Engine и Docker Compose. Системные Node.js, npm и PostgreSQL
для запуска контейнеров не нужны. Образы используют Node.js **26.15.0**
(с npm 12) и PostgreSQL **18.4**, такую же версию БД используют integration-тесты.
Версии npm-пакетов воспроизводимо устанавливаются через `npm ci` из lockfile.

```bash
cp .env.example .env
# Укажите разные случайные значения JWT_SECRET и POSTGRES_PASSWORD:
# openssl rand -hex 32
# POSTGRES_PASSWORD должен быть hex-строкой без специальных символов URL.
docker compose up --build
```

Compose ждёт готовности БД, выполняет миграции отдельным сервисом `migrate`,
после их успешного завершения запускает API на `http://localhost:3000`.
Порт API привязан к loopback; PostgreSQL наружу не публикуется.
`JWT_SECRET` из примера запрещён в production: перед запуском замените его.

Начальные категории добавляются отдельно:

```bash
docker compose --profile tools run --rm seed
```

Повторный seed не создаёт дубли и не перезаписывает отредактированные категории.
Создание администратора (интерактивный ввод email, имени и пароля; пароль
не отображается и не передаётся в аргументах команды):

```bash
docker compose --profile tools run --rm create-admin
```

Команда создаёт нового администратора, но не повышает роль существующего
пользователя. Пароль — 12–128 символов. Для удаления истёкших сессий
периодически запускайте отдельную команду (встроенного планировщика нет):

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

## Локальная разработка

Требуются **Node.js 26.15.x** (`.nvmrc`) и **npm 12**, а также доступный PostgreSQL
18.4. Для integration-тестов нужен работающий Docker daemon.

```bash
npm ci
cp .env.example .env
# Настройте DATABASE_URL и JWT_SECRET.
# Экспортируйте переменные .env в окружение текущей оболочки перед CLI-командами.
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

| Переменная               | Значение по умолчанию      | Назначение                                          |
| ------------------------ | -------------------------- | --------------------------------------------------- |
| `NODE_ENV`               | `development`              | `development`, `test` или `production`              |
| `PORT`                   | `3000`                     | HTTP-порт                                           |
| `DATABASE_URL`           | обязательно для npm-команд | PostgreSQL URL; Compose формирует его с хостом `db` |
| `POSTGRES_PASSWORD`      | обязательно для Compose    | Пароль БД; используйте случайную hex-строку         |
| `JWT_SECRET`             | обязательно                | Не менее 32 символов, без внешних пробелов          |
| `JWT_ISSUER`             | `vivito`                   | Issuer access-токена                                |
| `JWT_AUDIENCE`           | `vivito-api`               | Audience access-токена                              |
| `JWT_ACCESS_TTL_SECONDS` | `900`                      | Срок access-токена                                  |
| `REFRESH_TTL_SECONDS`    | `604800`                   | Срок refresh-сессии                                 |
| `CORS_ORIGINS`           | пусто                      | Точные HTTP(S) origins через запятую                |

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

## Следующий этап

Этап 5: CI, демонстрационный сценарий Docker Compose, проверка запуска
из чистого клона и финальная подготовка к сдаче. Этап 4 завершён;
интерактивное создание администратора и внешний TLS/reverse proxy
не входят в выполненные автоматические проверки.
