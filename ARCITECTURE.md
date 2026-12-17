# Архитектура Vivito: устройство проекта и подготовка к защите

> Документ описывает **реализованный код**, а не желаемое состояние из плана. Основа — `src/`, начальная SQL-миграция, конфигурация сборки/контейнеров и тесты текущей версии проекта. Имя файла `ARCITECTURE.md` сохранено намеренно.
>
> Все пути ниже отсчитываются от корня репозитория. Основная документация по запуску — [README.md](README.md), матрица проверок — [docs/testing.md](docs/testing.md). [docs/plan.md](docs/plan.md) описывает план, а [IMP_LOG.md](IMP_LOG.md) — историю работы; наличие пункта в плане само по себе не означает наличия реализации.

## Содержание

1. [Что построено и где границы системы](#overview)
2. [Карта файлов: куда идти за конкретной логикой](#map)
3. [Слои, зависимости и Nest DI](#layers)
4. [Запуск приложения и путь HTTP-запроса](#pipeline)
5. [Контракт HTTP API и маршруты](#routes)
6. [Модель данных, ограничения и индексы](#database)
7. [Пароли, access/refresh-токены и сессии](#auth)
8. [Роли, владение и видимость](#authorization)
9. [Объявления: создание, редактирование, жизненный цикл](#listings)
10. [Каталог, фильтрация, сортировка и пагинация](#catalog)
11. [Избранное и недоступные объявления](#favorites)
12. [Профиль, категории и удаление аккаунта](#accounts)
13. [Транзакции и конкурентные запросы](#concurrency)
14. [DTO, ошибки и защитные меры](#security)
15. [Конфигурация и переменные окружения](#configuration)
16. [Docker, сборка, миграции и команды обслуживания](#operations)
17. [Тестовая архитектура и покрытие](#tests)
18. [Компромиссы, ограничения и возможное развитие](#tradeoffs)
19. [Сценарии и тезисы для защиты](#defense)

<a id="overview"></a>

## 1. Что построено и где границы системы

Vivito — учебный REST API сервиса объявлений. Пользователь регистрируется, создаёт объявления, публикует и закрывает их; другие пользователи просматривают каталог и сохраняют чужие опубликованные объявления в избранное. Администратор управляет категориями, просматривает пользователей и может управлять любыми объявлениями.

Архитектурно это **модульный монолит**:

- один backend-процесс NestJS, HTTP-адаптер Express;
- одна реляционная БД PostgreSQL;
- предметные модули внутри одного приложения, без сетевых вызовов между ними;
- общая инфраструктура конфигурации, безопасности, валидации и обработки ошибок;
- отдельные CLI-процессы для миграций, seed, создания администратора и очистки сессий.

### Технологическая основа

| Область          | Что используется                                              | Где проверять                                                   |
| ---------------- | ------------------------------------------------------------- | --------------------------------------------------------------- |
| Runtime          | Node.js 26.15.x; Docker-образ 26.15.0; npm 12                 | `package.json`, `.nvmrc`, `Dockerfile`                          |
| HTTP и DI        | NestJS 11, Express                                            | `package.json`, `src/main.ts`, `src/app.module.ts`              |
| Язык             | TypeScript 5.9, strict, CommonJS, target ES2023               | `tsconfig.json`                                                 |
| БД               | PostgreSQL 18.4 в Compose и Testcontainers                    | `compose.yaml`, `test/integration/`, `test/e2e/api.e2e-spec.ts` |
| ORM              | TypeORM, драйвер `pg`, QueryBuilder и SQL-миграция            | `src/database/`, `src/modules/*/postgres-*.repository.ts`       |
| Валидация        | `class-validator`, `class-transformer`, Nest `ValidationPipe` | `src/setup-app.ts`, `src/modules/*/dto/`                        |
| Аутентификация   | HS256 JWT для access, случайные opaque refresh-токены         | `src/modules/auth/`                                             |
| Пароли           | Argon2id                                                      | `src/common/security/password.service.ts`                       |
| Защита HTTP      | Helmet, `@nestjs/throttler`, ограничение body, CORS allowlist | `src/setup-app.ts`, `src/app.module.ts`                         |
| API-документация | OpenAPI / Swagger                                             | `src/setup-swagger.ts`, DTO и декораторы контроллеров           |
| Тесты            | Jest, ts-jest, Supertest, PostgreSQL Testcontainers           | `jest*.cjs`, `test/`                                            |

Версии npm-зависимостей задаются диапазонами в `package.json`; конкретное разрешение фиксирует `package-lock.json`. В частности, в текущем манифесте TypeORM записан как `^1.1.4` — версию не следует угадывать по примерам из чужих проектов.

### Чего в текущей системе нет

Нет frontend, загрузки фотографий/файлов, чатов, платежей, доставки, email-подтверждения, восстановления/смены пароля через API, Redis, очередей, микросервисов и фонового планировщика. Нет отдельной сущности сделки и состояния «продано»: `CLOSED` означает закрытие объявления. Валюта только RUB. Это осознанные границы описываемой реализации, а не скрытые возможности.

<a id="map"></a>

## 2. Карта файлов: куда идти за конкретной логикой

### 2.1. Корень и инфраструктура

| Путь                                                         | Ответственность                                                  |
| ------------------------------------------------------------ | ---------------------------------------------------------------- |
| `package.json`, `package-lock.json`                          | Зависимости, runtime-требования, npm-команды                     |
| `tsconfig.json`                                              | Строгая проверка типов исходников и тестов, metadata для DI      |
| `tsconfig.build.json`                                        | Production-сборка без тестов                                     |
| `nest-cli.json`                                              | `src` как корень, очистка `dist` при сборке                      |
| `eslint.config.mjs`, `.prettierrc.json`                      | Статические правила и форматирование                             |
| `Dockerfile`, `compose.yaml`, `.dockerignore`                | Контейнерная сборка и порядок запуска                            |
| `.env.example`                                               | Пример переменных без настоящих секретов                         |
| `jest.config.cjs`                                            | Unit-набор и unit coverage                                       |
| `jest-coverage.config.cjs`                                   | Объединённое покрытие unit + integration + e2e                   |
| `test/jest-integration.json`, `test/jest-e2e.json`           | Настройки специализированных тестовых наборов                    |
| `docs/assignment/`                                           | Исходное задание в Markdown/PDF, не исполняемый код              |
| `README.md`, `docs/testing.md`, `docs/plan.md`, `IMP_LOG.md` | Запуск, матрица тестов, план и история                           |
| `.github/workflows/ci.yml`                                   | CI: качество/coverage и отдельная проверка контейнерного запуска |
| `scripts/demo.mjs`, `docs/demo.md`                           | HTTP-демонстрация без npm-зависимостей и инструкция показа       |

### 2.2. Общие точки входа

| Путь                                                      | Что искать                                                                    |
| --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `src/main.ts`                                             | Создание Nest-приложения, настройка, Swagger, `listen`                        |
| `src/app.module.ts`                                       | Корневые imports, конфигурация, глобальный rate limit                         |
| `src/setup-app.ts`                                        | Middleware, `/api/v1`, ValidationPipe, exception filter, CORS, shutdown hooks |
| `src/setup-swagger.ts`                                    | Создание OpenAPI-документа, `/api/docs`, `/api/docs-json`                     |
| `src/config/app.config.ts`                                | Namespace `app`: окружение, порт, CORS                                        |
| `src/config/auth.config.ts`                               | Namespace `auth`: JWT-настройки и сроки жизни                                 |
| `src/config/database.config.ts`                           | Namespace `database`: URL и запрет synchronize                                |
| `src/config/env.validation.ts`                            | Проверка env на старте, строгий парсинг чисел и origins                       |
| `src/database/database.module.ts`                         | Глобальный TypeORM-модуль, асинхронное создание подключения                   |
| `src/database/data-source.ts`                             | Общие options БД и DataSource для CLI                                         |
| `src/database/migrations/1797465600000-initial-schema.ts` | Реальная SQL-схема, ограничения, индексы, откат                               |
| `src/database/paginate.ts`                                | Общая offset-пагинация                                                        |
| `src/database/seeds/categories.ts`                        | Идемпотентные начальные категории                                             |
| `src/database/commands/create-admin.ts`                   | Интерактивное создание ADMIN                                                  |
| `src/database/commands/cleanup-sessions.ts`               | Удаление истёкших сессий                                                      |

### 2.3. Общие механизмы `src/common/`

- `decorators/public.decorator.ts` — metadata для маршрута без access-аутентификации.
- `decorators/optional-auth.decorator.ts` — можно без Authorization, но предъявленный токен обязан быть валидным.
- `decorators/current-user.decorator.ts` — чтение уже проверенного `request.user`.
- `decorators/roles.decorator.ts` — допустимые роли для `RolesGuard`.
- `guards/jwt-auth.guard.ts` — Bearer/JWT, активность сессии, актуальный пользователь из БД.
- `guards/roles.guard.ts` — проверка ролевой metadata.
- `types/authenticated-user.ts` — минимальная внутренняя identity: `id`, `sessionId`, `role`.
- `security/password.service.ts`, `security/security.module.ts` — Argon2id и переиспользуемый Nest provider.
- `dto/pagination.dto.ts` — общие `page`, `limit` и TypeScript-интерфейс `Page<T>`.
- `dto/error-response.dto.ts`, `filters/api-exception.filter.ts` — формат ошибок и нормализация исключений.
- `validation/transforms.ts` — trim, lowercase email, строгое преобразование query-чисел.
- `validation/patch.validator.ts` — запрет пустого PATCH.
- `entities/timestamped.entity.ts` — общие ORM-поля создания/обновления.
- `api-documentation.ts` — переиспользуемые Swagger-декораторы ошибок и страниц.

### 2.4. Предметные модули `src/modules/`

| Модуль        | Основные файлы                                                                                                                                                                      | Ответственность                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `auth/`       | `auth.controller.ts`, `auth.service.ts`, `auth.module.ts`, `sessions.repository.ts`, `postgres-sessions.repository.ts`, `entities/auth-session.entity.ts`, `dto/`                   | Регистрация/вход, выдача и ротация токенов, logout, список/отзыв сессий; глобальные auth/roles guards |
| `users/`      | `users.controller.ts`, `users.service.ts`, `users.repository.ts`, `postgres-users.repository.ts`, `users.module.ts`, `entities/`, `dto/`                                            | Свой профиль, удаление аккаунта, административное чтение пользователей                                |
| `categories/` | `categories.controller.ts`, `categories.service.ts`, `categories.repository.ts`, `postgres-categories.repository.ts`, `categories.module.ts`, `entities/category.entity.ts`, `dto/` | Публичный справочник и административные изменения                                                     |
| `listings/`   | `listings.controller.ts`, `listings.service.ts`, `listings.repository.ts`, `postgres-listings.repository.ts`, `listings.module.ts`, `entities/`, `dto/`, `domain/listing-status.ts` | Каталог, карточка, свои объявления, административный список, содержимое и статусы                     |
| `favorites/`  | `favorites.controller.ts`, `favorites.service.ts`, `favorites.repository.ts`, `postgres-favorites.repository.ts`, `favorites.module.ts`, `entities/favorite.entity.ts`, `dto/`      | Собственное избранное и безопасное отображение недоступных записей                                    |
| `health/`     | `health.controller.ts`, `health.module.ts`                                                                                                                                          | Публичная readiness-проверка соединения с БД                                                          |

У `listings` два контроллера в одном файле: `ListingsController` и `AdminListingsController`. Правила переходов статуса вынесены в маленькую чистую функцию, а не спрятаны в контроллере.

### Быстрый поиск по вопросу

- «Почему карточка отвечает 404?» — `ListingsService.visible()`.
- «Почему мой JWT больше не работает после logout?» — `JwtAuthGuard` + `SessionsRepository.findActiveById()`.
- «Как исключено двойное использование refresh?» — `PostgresSessionsRepository.rotateToken()`.
- «Почему не удаляется последний администратор?» — `PostgresUsersRepository.deleteAccountAtomically()`.
- «Кто задаёт владельца нового объявления?» — `ListingsService.create()` + `createDraft()` репозитория.
- «Почему цена приходит числом, хотя в БД bigint?» — `priceTransformer` в `listing.entity.ts`.
- «Почему в избранном нет содержимого закрытого объявления?» — join в `findByUserWithListing()` и mapping в `FavoritesService`.
- «Где запрет неизвестных полей?» — глобальный `ValidationPipe` в `setup-app.ts`.
- «Где увидеть ограничения при прямой записи SQL?» — начальная миграция, а не только DTO.

<a id="layers"></a>

## 3. Слои, зависимости и Nest DI

### 3.1. Разделение ответственности

**Контроллер** связывает HTTP с приложением: маршрут, метод, статус ответа, body/query/params, декораторы доступа и OpenAPI. Он передаёт работу сервису. Проверка UUID в path выполняется `ParseUUIDPipe`.

**Сервис** реализует сценарий: проверяет видимость/владение, существование категории, допустимость перехода, выбирает бизнес-ошибку и явно формирует response DTO.

**Абстрактный репозиторий** задаёт контракт доступа к данным. Здесь используются abstract classes, а не только TypeScript-интерфейсы: класс существует в runtime и может быть токеном Nest DI.

**Postgres-репозиторий** реализует SQL/ORM-доступ, join, фильтрацию, сортировку, allowlist записываемых полей и операции, требующие транзакций/блокировок.

**Entity** описывает ORM mapping: таблицу, поля, связи, select-настройки, индексы/проверки. HTTP-ответом entity напрямую не служит.

**DTO** задаёт входной контракт либо разрешённый набор полей ответа. Это разные задачи: валидный вход ещё не гарантирует права на операцию, а response mapping не заменяет проверку видимости.

Обычная последовательность зависимостей: контроллер вызывает сервис, сервис использует контракт репозитория, DI подставляет Postgres-реализацию, реализация обращается к TypeORM/PostgreSQL.

### 3.2. Как зарегистрированы зависимости

Типовой provider в `*.module.ts`:

```ts
{ provide: ListingsRepository, useClass: PostgresListingsRepository }
```

Поэтому `ListingsService` зависит от `ListingsRepository`, а unit-тест может подставить mock этого контракта, не поднимая PostgreSQL.

Связи модулей:

- `AppModule` импортирует `ConfigModule`, `ThrottlerModule`, `DatabaseModule` и все шесть предметных модулей.
- `ConfigModule` глобальный; загружает namespaces `app`, `auth`, `database` и валидирует окружение.
- `DatabaseModule` глобальный; создаёт TypeORM DataSource через `TypeOrmModule.forRootAsync` и экспортирует `TypeOrmModule`.
- `UsersModule` импортирует `SecurityModule`, экспортирует `UsersService` и `UsersRepository`.
- `AuthModule` импортирует `UsersModule`, `SecurityModule`, `ConfigModule`, настроенный `JwtModule`; предоставляет `SessionsRepository`, `AuthService`, глобальные `JwtAuthGuard` и `RolesGuard`; экспортирует `AuthService` и `SecurityModule`.
- `CategoriesModule` экспортирует `CategoriesRepository`.
- `ListingsModule` импортирует `CategoriesModule` и экспортирует `ListingsRepository`.
- `FavoritesModule` предоставляет свой репозиторий самостоятельно: для транзакции с объявлением использует DataSource, а не вызывает HTTP или `ListingsService`.
- `HealthModule` напрямую получает DataSource.

`SecurityModule` не зависит от `AuthModule`. Это позволяет и users, и auth использовать `PasswordService` без циклической модульной зависимости.

### 3.3. Насколько это «чистая архитектура»

Это практичная слоистая архитектура с repository abstraction, **не полная независимость домена от инфраструктуры**:

- сервисы работают с типами entity;
- `AuthService.register()` напрямую использует DataSource и ORM-репозитории, чтобы создать пользователя и сессию в одной транзакции вместе с подготовкой токенов;
- атомарные бизнес-операции специально инкапсулированы в репозиториях;
- `HealthController` выполняет `SELECT 1` непосредственно.

На защите правильнее говорить «модульный монолит со слоями и портами репозиториев», а не заявлять строгое следование всем правилам Clean Architecture или полноценную DDD-модель.

<a id="pipeline"></a>

## 4. Запуск приложения и путь HTTP-запроса

### 4.1. Последовательность старта

1. `main.ts` импортирует `reflect-metadata` и вызывает `NestFactory.create(AppModule, { bodyParser: false })`.
2. Nest собирает module graph, валидирует конфигурацию, создаёт providers и подключение PostgreSQL.
3. `setupApp()` устанавливает Helmet и собственные JSON/urlencoded parsers с лимитом `100kb`. Отключение стандартного parser в production entrypoint позволяет явно контролировать эти настройки.
4. Устанавливаются `/api/v1`, глобальная DTO-валидация и единый exception filter. CORS включается только при непустом списке origins. Включаются shutdown hooks.
5. Если `app.environment !== 'production'`, подключается Swagger.
6. Сервер слушает `0.0.0.0` на настроенном порту.
7. Ошибка bootstrap перехватывается: выводится обобщённое сообщение без исходного exception/URL подключения, `process.exitCode = 1`.

`DatabaseModule` задаёт `retryAttempts: 1`. Автосинхронизация схемы и автоматический запуск миграций выключены; приложение не создаёт таблицы за администратора.

### 4.2. Общий путь запроса

Для обычного бизнес-маршрута последовательность удобно объяснять так:

1. Express middleware: защитные заголовки Helmet, разбор body с ограничением размера, при настройке — CORS.
2. Глобальные guards: rate limiting и контроль доступа. В auth-цепочке JWT-проверка предшествует проверке роли; это отдельно подтверждается HTTP-тестом `auth.module.spec.ts`.
3. Pipes: проверка UUID в path, преобразование и валидация DTO body/query. Guards работают до обработки аргументов контроллера: защищённый маршрут для гостя возвращает 401, даже если входные данные ещё невалидны.
4. Контроллер передаёт вход и `CurrentUser` в сервис.
5. Сервис проверяет бизнес-правила, вызывает репозиторий.
6. Репозиторий выполняет запросы, при необходимости — транзакцию и блокировки PostgreSQL.
7. Сервис явно выбирает поля ответа через `fromEntity()`/другой mapping.
8. Nest сериализует результат в JSON; `Date` в HTTP становится ISO-строкой. Для 204 тела нет.
9. Возникшее исключение централизованно превращается в безопасный JSON через `ApiExceptionFilter`.

Здесь не подразумевается, что rate limiter — один общий счётчик на все URL. В используемой конфигурации budgets привязаны к обработчикам и IP; отдельные маршруты имеют независимые лимиты. Подробности — в разделе о защите HTTP.

### 4.3. Пример: публикация своего черновика

Запрос: `PATCH /api/v1/listings/{id}/status`, Bearer access, body `{"status":"PUBLISHED"}`.

1. JWT guard проверяет подпись/claims, активную сессию и актуального пользователя.
2. Pipes проверяют UUID и enum статуса.
3. `ListingsController.changeStatus()` вызывает сервис.
4. `writable()` проверяет существование, видимость и право владельца/ADMIN.
5. `canTransitionListing()` разрешает переход из прочитанного статуса.
6. Репозиторий начинает транзакцию, получает row lock, повторно сверяет ожидаемый статус.
7. Меняет статус, при первой публикации заполняет `publishedAt`, сохраняет и загружает продавца.
8. Сервис возвращает безопасный `ListingResponseDto`. При проигранной гонке вместо молчаливой перезаписи возвращается 409.

<a id="routes"></a>

## 5. Контракт HTTP API и маршруты

База бизнес-API — **`/api/v1`**. В таблице пути указаны после этого префикса. «Сессия» означает валидный Bearer access-токен и активную запись сессии, а не только криптографически правильный JWT.

| Метод и путь                   | Доступ                              | Результат успешной операции                                   |
| ------------------------------ | ----------------------------------- | ------------------------------------------------------------- |
| `POST /auth/register`          | Public                              | 201, пользователь + access + refresh + `expiresIn`; роль USER |
| `POST /auth/login`             | Public                              | 200, новая сессия и пара токенов                              |
| `POST /auth/refresh`           | Public, refresh в JSON body         | 200, ротация refresh и новый access                           |
| `POST /auth/logout`            | Сессия                              | 204, отзыв текущей сессии                                     |
| `GET /auth/sessions`           | Сессия                              | 200, массив собственных активных сессий                       |
| `DELETE /auth/sessions/:id`    | Сессия, только своя активная сессия | 204; чужая/неактивная/отсутствующая — 404                     |
| `GET /users/me`                | Сессия                              | 200, собственный профиль                                      |
| `PATCH /users/me`              | Сессия                              | 200, изменение только `displayName`                           |
| `DELETE /users/me`             | Сессия + текущий пароль в body      | 204, полное удаление аккаунта и зависимостей                  |
| `GET /users`                   | ADMIN                               | 200, страница пользователей                                   |
| `GET /users/:id`               | ADMIN                               | 200, пользователь без секретов                                |
| `GET /categories`              | Public                              | 200, весь справочник массивом                                 |
| `GET /categories/:id`          | Public                              | 200, категория                                                |
| `POST /categories`             | ADMIN                               | 201, новая категория                                          |
| `PATCH /categories/:id`        | ADMIN                               | 200, изменение имени и/или slug                               |
| `DELETE /categories/:id`       | ADMIN                               | 204, только если категория не используется                    |
| `GET /listings`                | Public                              | 200, страница только PUBLISHED с фильтрами                    |
| `GET /listings/mine`           | Сессия                              | 200, страница своих объявлений всех статусов                  |
| `GET /listings/:id`            | OptionalAuth                        | 200 при доступности карточки; иначе 404                       |
| `POST /listings`               | Сессия                              | 201, собственный DRAFT                                        |
| `PATCH /listings/:id`          | Владелец или ADMIN                  | 200, изменение содержимого                                    |
| `PATCH /listings/:id/status`   | Владелец или ADMIN                  | 200, допустимая смена статуса                                 |
| `DELETE /listings/:id`         | Владелец или ADMIN                  | 204, физическое удаление                                      |
| `GET /admin/listings`          | ADMIN                               | 200, страница всех объявлений, необязательный фильтр `status` |
| `GET /favorites`               | Сессия                              | 200, страница только своего избранного                        |
| `PUT /favorites/:listingId`    | Сессия                              | 204, идемпотентное добавление чужого PUBLISHED                |
| `DELETE /favorites/:listingId` | Сессия                              | 204, идемпотентное удаление своей связи                       |
| `GET /health`                  | Public                              | 200 `{"status":"ok"}` либо 503 при ошибке БД                  |

Публичность не отменяет rate limit. На `GET /listings` Bearer не расширяет выборку до черновиков: маршрут всегда публичный каталог.

Статические `users/me` и `listings/mine` объявлены раньше параметрических `:id`, чтобы слово `me`/`mine` не обрабатывалось как UUID.

Swagger находится вне versioned business-prefix: UI **`/api/docs`**, JSON **`/api/docs-json`**. В обычном production bootstrap они не подключаются. OpenAPI генерируется из реальных контроллеров и DTO; `persistAuthorization: false` отключает сохранение авторизации Swagger UI.

<a id="database"></a>

## 6. Модель данных, ограничения и индексы

Источники истины: SQL в `1797465600000-initial-schema.ts` и mapping в `entities/*.ts`. Схема создаётся миграцией, **не** механизмом `synchronize`.

### 6.1. Общие свойства

- Идентификаторы основных сущностей — UUID с default `gen_random_uuid()` в БД.
- Даты — PostgreSQL `timestamptz`.
- `users`, `categories`, `listings` наследуют ORM-поля `createdAt`, `updatedAt` из `TimestampedEntity`.
- В SQL у дат создания/обновления default `now()`. Обновление `updatedAt` при ORM-записи обеспечивает `@UpdateDateColumn`; отдельного SQL-trigger для произвольного внешнего `UPDATE` в миграции нет.
- Удаления физические; `deleted_at`/soft delete не используются.
- PostgreSQL enum `user_role`: `USER`, `ADMIN`; enum `listing_status`: `DRAFT`, `PUBLISHED`, `CLOSED`.

### 6.2. `users`

| Поле SQL                   | Тип и свойства                               |
| -------------------------- | -------------------------------------------- |
| `id`                       | UUID PK, default generation                  |
| `email`                    | `varchar(254) NOT NULL`, unique index        |
| `password_hash`            | `varchar(255) NOT NULL`, ORM `select: false` |
| `display_name`             | `varchar(100) NOT NULL`                      |
| `role`                     | `user_role NOT NULL DEFAULT 'USER'`          |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()`         |

Ограничения:

- `CHK_users_email_normalized`: `email = lower(btrim(email))` и непустая строка. SQL проверяет нормализацию, но не полную email-грамматику; её проверяет DTO.
- `CHK_users_display_name`: длина `btrim(display_name)` от 2 до 100.
- `UQ_users_email`: уникальный индекс email, закрывающий и конкурентные регистрации.

### 6.3. `categories`

`id` UUID PK; `name varchar(100) NOT NULL`; `slug varchar(100) NOT NULL`; `created_at`, `updated_at`.

- `CHK_categories_name`: длина обрезанного имени 2–100.
- `CHK_categories_slug`: regex `^[a-z0-9]+(-[a-z0-9]+)*$`.
- `UQ_categories_slug`: уникальный slug.

Slug — отдельный вводимый идентификатор. Автоматической транслитерации имени или генерации slug в коде нет. Категории плоские: нет `parent_id` и дерева.

### 6.4. `listings`

| Поле SQL                   | Тип и свойства                                              |
| -------------------------- | ----------------------------------------------------------- |
| `id`                       | UUID PK                                                     |
| `seller_id`                | UUID NOT NULL, FK на `users(id)`, `ON DELETE RESTRICT`      |
| `category_id`              | UUID NOT NULL, FK на `categories(id)`, `ON DELETE RESTRICT` |
| `title`                    | `varchar(120) NOT NULL`                                     |
| `description`              | `text NOT NULL`                                             |
| `price_minor`              | `bigint NOT NULL`                                           |
| `city`                     | `varchar(100) NOT NULL`                                     |
| `status`                   | `listing_status NOT NULL DEFAULT 'DRAFT'`                   |
| `published_at`             | nullable `timestamptz`                                      |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()`                        |

CHECK-ограничения:

- `CHK_listings_price`: целое значение от **0 до 100 000 000 000** включительно.
- `CHK_listings_title`: длина `btrim(title)` 3–120.
- `CHK_listings_description`: длина `btrim(description)` 10–5000.
- `CHK_listings_city`: длина `btrim(city)` 2–100.

Цена хранится **в копейках**, а не как float в рублях. Например, 12345 означает 123,45 RUB. PostgreSQL `bigint` драйвер возвращает строкой; `priceTransformer` переводит её в JS `number`. Это безопасно в рамках CHECK-диапазона, который меньше `Number.MAX_SAFE_INTEGER`. `currency: 'RUB'` добавляется response DTO; отдельной колонки валюты нет.

Составные индексы:

| Имя                             | Колонки                                 | Для каких выборок предусмотрен                        |
| ------------------------------- | --------------------------------------- | ----------------------------------------------------- |
| `IDX_listings_catalog`          | `(status, created_at, id)`              | Каталог определённого статуса и порядок новых записей |
| `IDX_listings_category_catalog` | `(category_id, status, created_at, id)` | Каталог выбранной категории                           |
| `IDX_listings_seller`           | `(seller_id, created_at, id)`           | Список объявлений продавца                            |

Индексы не означают, что каждый запрос обязательно использует Index Scan. Реальный план зависит от статистики, селективности и сортировки. Отдельных индексов для `lower(city)`, цены и `%ILIKE%` в миграции нет; ускорение этих фильтров не следует обещать без `EXPLAIN`.

### 6.5. `favorites`

- `user_id UUID NOT NULL`, FK на users, `ON DELETE CASCADE`.
- `listing_id UUID NOT NULL`, FK на listings, `ON DELETE CASCADE`.
- `created_at timestamptz NOT NULL DEFAULT now()`.
- Составной PK **`(user_id, listing_id)`**: один пользователь не может сохранить одно объявление дважды.
- `IDX_favorites_listing` на `listing_id`: обратный доступ к связям объявления, в том числе при удалении.

Отдельного surrogate `id` нет: естественный ключ пары достаточно точно отражает смысл отношения many-to-many.

### 6.6. `auth_sessions`

| Поле SQL             | Тип и свойства                                  |
| -------------------- | ----------------------------------------------- |
| `id`                 | UUID PK                                         |
| `user_id`            | UUID NOT NULL, FK на users, `ON DELETE CASCADE` |
| `refresh_token_hash` | `varchar(64) NOT NULL`, ORM `select: false`     |
| `expires_at`         | `timestamptz NOT NULL`                          |
| `revoked_at`         | nullable `timestamptz`                          |
| `created_at`         | `timestamptz NOT NULL DEFAULT now()`            |
| `last_used_at`       | `timestamptz NOT NULL DEFAULT now()`            |

- `UQ_auth_sessions_refresh_hash`: уникальный refresh-хеш.
- `IDX_auth_sessions_user`: индекс по владельцу сессии.
- Активность определяется одновременно `revoked_at IS NULL` и `expires_at > now`, а не наличием строки.
- `last_used_at` обновляется при refresh-ротации, **не при каждом access-запросе**.
- IP, User-Agent и device name не сохраняются. «Сессия» здесь — серверная запись выдачи токенов, а не идентифицированное устройство.

### 6.7. Где заканчивается защита схемой

БД гарантирует типы, NOT NULL, CHECK, уникальность и ссылочную целостность. Но она сама не проверяет, что вызывающий HTTP-пользователь — владелец, что своё объявление нельзя добавить в избранное или что переход DRAFT → CLOSED запрещён. Эти правила реализованы сервисом/атомарной репозиторной операцией.

Также нет CHECK, связывающего `status` и `published_at`, нет DB-trigger для графа переходов и нет SQL-ограничения «хотя бы один ADMIN». Поэтому прямые административные SQL-записи могут обойти часть прикладных инвариантов.

<a id="auth"></a>

## 7. Пароли, access/refresh-токены и сессии

### 7.1. Хеширование пароля

`PasswordService.hash()` использует Argon2id:

- `memoryCost: 19456`;
- `timeCost: 2`;
- `parallelism: 1`.

Пароль не шифруется обратимо и не сохраняется открытым. Salt и параметры включаются в результат Argon2 библиотекой. DTO требует строку длиной **12–128** символов. Пароль не проходит trim: пробелы являются частью пароля.

`verify()` возвращает `false` и при неправильном пароле, и при повреждённом хеше. Если email не найден, login всё равно делает сравнимую парольную работу через `verifyDummy()` с лениво создаваемым dummy-хешем. Для неверного пароля и отсутствующего email используется одно сообщение `Invalid email or password`. Это уменьшает различимость сценариев, но не является доказательством абсолютно одинакового времени исполнения.

### 7.2. Регистрация

`AuthService.register()`:

1. Получает нормализованный DTO; дополнительно нормализует email при записи.
2. Вычисляет Argon2id-хеш и генерирует refresh.
3. В **одной транзакции** создаёт USER, создаёт его `AuthSession`, подготавливает ответ с подписанным access.
4. Использует явный allowlist полей: клиент не выбирает роль, ID или владельца сессии.
5. Конфликт именно `UQ_users_email` с PostgreSQL code `23505` переводится в HTTP 409.

Две параллельные регистрации одного нормализованного email не обходят уникальность. Проигравшая транзакция не оставляет отдельную сессию. Ошибка подписания access внутри registration-транзакции откатывает создание пользователя и сессии.

### 7.3. Вход

`login()` получает пользователя через `findByEmailWithPassword()`. Это специальная выборка с `addSelect('u.passwordHash')`; обычные чтения не выбирают парольный хеш.

После успешной проверки пароля создаётся **новая** сессия. Старые сессии автоматически не отзываются; одновременно возможны несколько независимых login. Ответ: `user`, `accessToken`, `refreshToken`, `expiresIn`.

### 7.4. Access JWT

Настройка находится в `auth.module.ts`:

- симметричная подпись **HS256**;
- общий secret из env;
- issuer по умолчанию `vivito`;
- audience по умолчанию `vivito-api`;
- access TTL по умолчанию **900 секунд**;
- при verify разрешён HS256, проверяются issuer, audience и expiration.

Полезная нагрузка, которую задаёт сервис: **`sub` — user ID, `sid` — session ID**. JWT-библиотека добавляет стандартные временные claims. Роль не нужна в payload: guard намеренно использует актуальную роль из БД и игнорирует возможный role claim.

JWT — подписанный, **не зашифрованный** контейнер. Секретные данные в payload не кладутся.

### 7.5. Проверка access на каждом защищённом запросе

`JwtAuthGuard`:

1. Для `@Public()` сразу разрешает запрос без разбора Bearer.
2. На остальных маршрутах очищает предварительно установленный `request.user`, не доверяя identity от другого middleware.
3. При `@OptionalAuth()` допускает отсутствие Authorization. Если заголовок присутствует, он должен пройти все проверки.
4. Требует единственный корректно сформированный Bearer JWT; допускает регистронезависимое слово Bearer.
5. Проверяет JWT через `JwtService`.
6. Отдельно требует строковые UUID в `sub` и `sid`, числовой целый безопасный `exp`, который ещё не истёк.
7. Загружает сессию по **session ID + user ID**, проверяя отсутствие revocation и срок.
8. Загружает текущего пользователя.
9. Заполняет `request.user = { id, sessionId, role }`.

Следствие: подпись JWT необходима, но недостаточна. Удалённый пользователь, отозванная/истёкшая сессия или несоответствие владельца делают access недействительным до его собственного `exp`.

Это **stateful JWT authentication**: как минимум проверки сессии и пользователя требуют БД. В обмен получены отзыв сессий и актуальная авторизация без ожидания истечения access.

### 7.6. Refresh-токен и его хранение

Refresh — не JWT, а **32 случайных байта** из `randomBytes(32)`, закодированные в base64url без padding. Получается строка из **43** символов.

В БД сохраняется только **SHA-256 hex**, 64 символа. Для случайного высокоэнтропийного токена быстрый криптографический хеш уместен; для выбираемого человеком пароля нужен медленный Argon2id.

Refresh принимается только в поле `refreshToken` JSON body `POST /auth/refresh`. Не используются cookie, query string или refresh из Authorization. DTO допускает длину 43–512, а сервис затем требует точный формат `[A-Za-z0-9_-]{43}`: ошибки DTO дают 400, корректный по DTO, но неприемлемый/неизвестный токен — 401.

### 7.7. Атомарная ротация

При refresh:

1. Сервис проверяет формат старого токена.
2. Генерирует новый refresh, вычисляет оба хеша.
3. `PostgresSessionsRepository.rotateToken()` в транзакции выполняет один условный `UPDATE`:

   ```sql
   WHERE refresh_token_hash = :oldHash
     AND revoked_at IS NULL
     AND expires_at > :now
   ```

4. Записывает новый хеш и `last_used_at`; через `RETURNING id` и повторное чтение в той же транзакции получает сессию.
5. Сервис загружает пользователя и выдаёт новый access и новый refresh.

Старый токен после успешной ротации больше не подходит. Два параллельных refresh с одним старым значением дают **не более одного успеха**: второй UPDATE уже не находит старый хеш.

**Срок сессии не продлевается.** `expires_at` задан при register/login и не меняется при refresh. По умолчанию это 604800 секунд, то есть 7 дней от создания сессии, а не от последнего использования. Refresh сохраняет тот же `sid`.

Новый access может иметь `exp` позже абсолютного срока сессии, но фактически guard прекратит принимать его, когда истечёт сессия.

Важные границы:

- старые access JWT этой сессии после refresh остаются работоспособными до своего `exp`/отзыва/истечения сессии;
- повтор старого refresh даёт 401, но **не отзывает автоматически всю сессию**; token-family/reuse detection не реализован;
- клиент должен сериализовать обновление токенов, а не отправлять несколько refresh параллельно.

### 7.8. Logout и управление сессиями

- `POST /auth/logout` ставит `revokedAt` у текущего `sessionId` и пользователя; остальные сессии не затрагиваются.
- `GET /auth/sessions` возвращает только свои активные записи, порядок `createdAt DESC, id DESC`.
- Session DTO содержит только `id`, `createdAt`, `lastUsedAt`, `expiresAt`. Хеш, user ID и revoked metadata не выдаются.
- `DELETE /auth/sessions/:id` требует свою активную сессию; чужая, истёкшая, отозванная или исчезнувшая при гонке даёт 404.
- Можно отозвать и текущую сессию; после успешного ответа её access уже не проходит новую guard-проверку.
- `sessions:cleanup` физически удаляет записи с `expiresAt <= now`. Отозванные, но ещё не истёкшие записи эта команда не удаляет.

«Немедленный отзыв» означает отказ **при следующей проверке guard после отзыва**, а не отмену уже выполняющегося запроса. Никакой механизм не прерывает обработчик, который ранее успешно прошёл аутентификацию.

<a id="authorization"></a>

## 8. Роли, владение и видимость

### 8.1. Роль и владение — разные проверки

`RolesGuard` читает metadata `@Roles(...)`. Если ограничение роли отсутствует, guard сам по себе ничего не запрещает: обязательность входа обеспечивает глобальный JWT guard.

`ADMIN` нужен для:

- чтения списка пользователей и отдельного пользователя;
- создания/изменения/удаления категорий;
- административного списка объявлений.

Правило «владелец или ADMIN» проверяется **в `ListingsService`**, а не только декоратором роли. Обычному пользователю разрешено редактировать своё объявление без ADMIN.

ADMIN не имеет универсального обхода любых правил: он не может добавить своё объявление в избранное, удалить последнего администратора через self-delete или выполнить запрещённый переход статуса.

### 8.2. Матрица карточки и изменения объявления

| Статус    | Гость: чтение | Чужой USER: чтение         | Владелец: чтение/изменение | ADMIN: чтение/изменение |
| --------- | ------------- | -------------------------- | -------------------------- | ----------------------- |
| DRAFT     | 404           | 404                        | Разрешено                  | Разрешено               |
| PUBLISHED | Разрешено     | Разрешено; изменение — 403 | Разрешено                  | Разрешено               |
| CLOSED    | 404           | 404                        | Разрешено                  | Разрешено               |

Для гостя попытка изменения сначала останавливается JWT guard с 401. Для чужого аутентифицированного пользователя изменение скрытого объявления возвращает 404, а изменение видимого чужого PUBLISHED — 403.

Реализация:

- `visible()` объединяет «не найдено» и «не доступно этому пользователю» в один 404.
- `writable()` сначала вызывает `visible()`, затем проверяет `sellerId` либо роль ADMIN.
- `findOne()` выполняет response mapping только после `visible()`.

Это снижает утечку факта существования скрытых объявлений. Непрозрачный UUID сам по себе не считается контролем доступа.

### 8.3. Public и OptionalAuth

- `@Public()`: маршрут вообще не требует и не разбирает access через JWT guard. Например, некорректный Authorization не делает публичный каталог приватным.
- `@OptionalAuth()`: без заголовка можно, с неверным/истёкшим токеном — 401, без «молчаливого понижения» до гостя.
- OptionalAuth используется для карточки, чтобы владельцу/ADMIN показать скрытый объект, а гостю — только опубликованный.

Проверки роли используют текущее состояние users в БД. Если роль изменена административно в БД, старый access-токен на следующем запросе получает новые права. HTTP API изменения ролей в проекте нет; тесты меняют роль напрямую как подготовку сценария.

<a id="listings"></a>

## 9. Объявления: создание, редактирование, жизненный цикл

### 9.1. Создание и содержимое

Create DTO содержит только `title`, `description`, `priceMinor`, `categoryId`, `city`.

- `sellerId` берётся из `CurrentUser`, не из body.
- Сначала сервис проверяет категорию.
- Репозиторий ещё раз явно задаёт `status: DRAFT`, `publishedAt: null` и разрешённые поля.
- Даже ADMIN через этот маршрут создаёт собственный черновик, а не объявление от имени произвольного пользователя.

Content PATCH позволяет менять те же пять содержательных полей. Нельзя менять ID, seller, статус, даты или валюту. Статус меняется отдельной операцией.

Content-редактирование в коде не ограничено только DRAFT: владелец/ADMIN может изменять содержание и PUBLISHED, и CLOSED. Нет автомодерации, автоматического возврата в черновик или истории версий.

### 9.2. Разрешённые переходы

Источник — `domain/listing-status.ts`:

| Текущий статус | Запрошенный статус | Результат               |
| -------------- | ------------------ | ----------------------- |
| DRAFT          | PUBLISHED          | Разрешено               |
| PUBLISHED      | CLOSED             | Разрешено               |
| CLOSED         | PUBLISHED          | Разрешено               |
| Любой          | Тот же самый       | Разрешено, идемпотентно |
| DRAFT          | CLOSED             | 409                     |
| PUBLISHED      | DRAFT              | 409                     |
| CLOSED         | DRAFT              | 409                     |

`publishedAt` устанавливается только при первом переходе в PUBLISHED, если ещё равен null. Закрытие его не очищает, повторная публикация не перезаписывает. Это дата первой публикации, а не последнего поднятия.

Для идемпотентного перехода в тот же статус репозиторий не вызывает save: не делает искусственного изменения `updatedAt`.

### 9.3. Удаление

Владелец или ADMIN может физически удалить объявление любого статуса. Связи избранного удалятся каскадно по FK. Не создаётся архив/корзина/запись истории.

Категория и пользователь проверяются при создании/обновлении не только предварительно: если между проверкой и записью исчезла связанная запись, FK не даст сохранить повреждённую ссылку. ListingsService переводит соответствующий `23503` в безопасный 409 «Категория или пользователь больше недоступны».

<a id="catalog"></a>

## 10. Каталог, фильтрация, сортировка и пагинация

### 10.1. Публичный каталог

`PostgresListingsRepository.findPublished()` всегда начинает с `status = PUBLISHED`. Передать `status=DRAFT` или произвольный seller-фильтр через DTO нельзя.

| Query-параметр  | Значение и поведение                                                          |
| --------------- | ----------------------------------------------------------------------------- |
| `search`        | Trim, строка 1–200; поиск подстроки в title **или** description через `ILIKE` |
| `categoryId`    | UUID; точное совпадение category ID                                           |
| `city`          | Trim, длина 2–100; точное сравнение `lower(city) = lower(:city)`              |
| `minPriceMinor` | Целое 0–100 000 000 000; нижняя граница включительно                          |
| `maxPriceMinor` | То же; верхняя граница включительно                                           |
| `sort`          | `newest` по умолчанию, `priceAsc`, `priceDesc`                                |
| `page`          | Целое от 1 до `Number.MAX_SAFE_INTEGER`, по умолчанию 1                       |
| `limit`         | Целое 1–100, по умолчанию 20                                                  |

Минимальная цена не может превышать максимальную: class-level по смыслу проверка прикреплена к полю `sort`, которое имеет default и проходит валидацию.

Поиск параметризован. Введённые `%`, `_` и обратный слеш экранируются функцией `literalSearch()`, чтобы пользователь искал буквальные символы, а не навязывал LIKE-маску. Затем приложение само добавляет `%` с двух сторон. Это не full-text search, не морфология и не ранжирование релевантности.

Неизвестная категория в фильтре даёт пустую выборку, а не отдельную проверку существования категории. Проверка существования нужна при записи объявления, не для поиска по каталогу.

### 10.2. Порядок

- `newest`: **`createdAt DESC, id DESC`**, не `publishedAt`.
- `priceAsc`: `priceMinor ASC, id DESC`.
- `priceDesc`: `priceMinor DESC, id DESC`.
- «Мои», административный список и пользователи: `createdAt DESC, id DESC`.
- Категории: `name ASC, id ASC`, без пагинации.
- Избранное: по времени добавления `createdAt DESC`, затем `listingId DESC`.

Второй уникальный ключ делает порядок однозначным при одинаковых датах/ценах. Переоткрытие объявления не поднимает его наверх newest, потому что `createdAt` не изменяется.

### 10.3. Формат страницы

`Page<T>`:

```json
{
  "items": [],
  "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```

`total` — число записей после фильтрации до page/limit, `totalPages = ceil(total / limit)`. Пустая выборка имеет 0 страниц, не искусственную страницу 1. Запрос страницы за концом даёт пустые items с сохранённой metadata, не 404.

`database/paginate.ts` использует `skip`/`take` и `getManyAndCount()`. Offset считается через `BigInt(page - 1) * BigInt(limit)`. Если он превышает `Number.MAX_SAFE_INTEGER`, SQL OFFSET не отправляется: возвращаются пустые items и отдельно подсчитанный total. Это предотвращает опасное преобразование слишком большого offset в неточное JS-число.

**Ограничение:** это offset pagination, а не cursor pagination. Уникальный tie-breaker стабилизирует порядок на неизменной выборке, но не фиксирует snapshot между отдельными HTTP-запросами страниц. Новые записи и удаления могут сдвигать страницы; большой допустимый OFFSET может быть дорогим. Items и count также не обёрнуты общим прикладным snapshot-контрактом.

### 10.4. Что загружается вместе с объявлением

Базовый listing-query делает `leftJoinAndSelect('l.seller', 'seller')`, чтобы response mapper мог построить публичное описание продавца без отдельного запроса на каждый item. В ответ входит только seller `id`, `displayName`; не email, роль или парольный хеш. Категория возвращается как `categoryId`, не вложенный объект категории.

<a id="favorites"></a>

## 11. Избранное и недоступные объявления

### 11.1. Добавление

`PUT /favorites/:listingId` семантически задаёт наличие связи, поэтому повторный успешный вызов оставляет то же состояние и отвечает 204.

Репозиторий выполняет в одной транзакции:

1. Читает объявление с `pessimistic_read` — PostgreSQL SHARE row lock.
2. Проверяет PUBLISHED; отсутствие/закрытое/черновик дают результат `unavailable`, сервис отвечает 404.
3. Проверяет, что `sellerId !== userId`; иначе 409.
4. Вставляет пару с `.orIgnore()` и `RETURNING`; повторная пара даёт `exists`, а не ошибку.

SHARE lock позволяет параллельное добавление разными читателями, но согласует проверку статуса с конкурирующим изменением/удалением объявления. Составной PK — последняя защита от дублей при одновременных одинаковых запросах.

Повторный PUT уже существующей связи после закрытия объявления не обязан отвечать 204: текущая доступность проверяется до вставки, поэтому будет 404. Идемпотентность означает отсутствие дополнительных эффектов повтора, а не одинаковый ответ при изменившихся внешних условиях.

### 11.2. Получение списка

Каждый запрос фильтруется по user ID из проверенной identity. Чужой user ID из query не принимается.

Join объявления содержит условие **`l.status = PUBLISHED`**. Поэтому для закрытого объявления его скрытый текст даже не загружается в приложение этим запросом.

Два варианта ответа item:

```json
{ "listingId": "UUID", "available": false }
```

```json
{ "listingId": "UUID", "available": true, "listing": { "id": "UUID" } }
```

Во втором примере listing сокращён только для иллюстрации: реальный ответ содержит полный `ListingResponseDto`. В первом **свойства `listing` нет**, а не `listing: null` с частично заполненным объектом.

После закрытия связь остаётся и учитывается в total, но становится `available: false`. После повторной публикации снова доступно содержимое. После физического удаления объявления связь исчезает каскадно — tombstone для удалённого объявления не сохраняется.

### 11.3. Удаление

`DELETE /favorites/:listingId` удаляет только пару текущего пользователя и указанного объявления. Отсутствие пары не является ошибкой: 204. Существование самого объявления перед удалением связи не проверяется.

<a id="accounts"></a>

## 12. Профиль, категории и удаление аккаунта

### 12.1. Пользовательский профиль

Профильный API позволяет менять только `displayName`. Email, роль и пароль этим PATCH не изменяются. `UserResponseDto` выдаёт `id`, `email`, `displayName`, `role`, `createdAt`, `updatedAt`; это полный собственный/административный профиль, не публичный seller DTO.

Администратор может читать пользователей, но API удаления **чужого** аккаунта или назначения ADMIN не реализован. Создание ADMIN — отдельная CLI-команда.

### 12.2. Категории

Чтение справочника публично, изменение — только ADMIN. Репозиторий явно копирует только `name` и `slug`.

При ошибках БД `CategoriesService` переводит:

- `23505` — в 409 «Категория с таким slug уже существует»;
- `23503` или `23001` — в 409 «Категория используется объявлениями».

FK `RESTRICT` не даёт удалить используемую категорию и не полагается только на предварительный подсчёт объявлений. Нельзя обойти запрет гонкой между «проверить отсутствие объявлений» и DELETE.

Seed вставляет пять категорий: электроника, транспорт, дом и сад, одежда, хобби и отдых. `.orIgnore()` сохраняет существующую запись с тем же slug, не перезаписывая её отредактированное имя. Seed не создаёт пользователей, паролей и администратора. Если slug существующей категории изменить, повторный seed вправе снова вставить исходный slug: идемпотентность привязана именно к уникальному slug.

### 12.3. Удаление своего аккаунта

`DELETE /users/me` требует и действующий access, и текущий пароль в body.

Сервис:

1. Находит пользователя.
2. Отдельно загружает credentials по email, проверяет совпадение ID и пароль.
3. Вызывает `deleteAccountAtomically(id)`.
4. Превращает `last_admin` в 409, `not_found` — в 404.

Репозиторий в транзакции:

1. **До чтения ролей и подсчётов** получает общий `pg_advisory_xact_lock(1797465600)`.
2. Читает удаляемого пользователя с `pessimistic_write`.
3. Если это ADMIN и администраторов не больше одного, возвращает `last_admin` без удаления.
4. Явно удаляет все объявления этого продавца, потому что FK seller настроен `RESTRICT`.
5. Удаляет пользователя.
6. PostgreSQL каскадно удаляет его сессии и его избранное; удаление его объявлений также каскадно убирает чужое избранное на эти объявления.

Любая ошибка откатывает всю транзакцию, включая уже удалённые объявления. Категории и чужие аккаунты не удаляются.

Почему общий advisory lock? Одних row locks на **разных** администраторах недостаточно: два запроса могли бы каждый увидеть двух ADMIN и удалить «своего», оставив ноль. Все account-deletion операции используют один транзакционный lock, поэтому второй запрос считает уже актуальное число после завершения первого. Lock освобождается PostgreSQL при завершении транзакции.

Это сериализует все удаления аккаунтов, включая USER. Для учебного сервиса это простой и понятный компромисс. Прямое SQL-удаление или изменение роли вне этих операций не обязано соблюдать advisory lock и не получает ту же гарантию автоматически.

<a id="concurrency"></a>

## 13. Транзакции и конкурентные запросы

Не каждый метод обёрнут транзакцией «для надёжности». Она применяется там, где несколько действий должны составлять одну согласованную операцию либо нужен lock.

| Сценарий                     | Механизм                                                                   | Что гарантируется                                                                       |
| ---------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Регистрация                  | Транзакция создания user + session + подготовки JWT; unique email          | Нет частичного user/session при ошибке регистрации; один email не регистрируется дважды |
| Refresh                      | Условный UPDATE старого хеша/активности в транзакции, RETURNING и reselect | Один старый refresh не превращается в два успешных новых; expiresAt не продлевается     |
| Смена статуса                | Транзакция, `pessimistic_write`, сравнение с expected status               | Переход выполняется относительно ожидаемого состояния; первая публикация сохраняется    |
| Добавление избранного        | Транзакция, SHARE lock объявления, insert ignore, составной PK             | Проверка публикации согласована со вставкой; дубли не создаются                         |
| Удаление аккаунта            | Общий advisory transaction lock, row lock user, явные/каскадные удаления   | Последний ADMIN защищён от параллельного self-delete; нет частичного удаления           |
| Уникальность категорий/почты | UNIQUE в PostgreSQL                                                        | Гарантия при гонке, а не только при последовательной проверке                           |
| Ссылки на категорию/продавца | FK с RESTRICT/CASCADE                                                      | Нет висячих ссылок; определённое поведение удаления                                     |

### 13.1. Compare-and-set статуса

Сервис сначала читает текущий статус и проверяет права. Репозиторий под блокировкой ещё раз сравнивает статус с expected. Если он уже изменился, возвращает null, а сервис даёт 409 «Объявление изменено другим запросом».

Это проверка конкретного состояния, не универсальное versioning: отдельной колонки version/ETag нет. Она не обнаруживает любой возможный цикл изменений, вернувший статус к тому же значению, и не защищает все поля объявления от lost update.

### 13.2. Что не атомарно целиком

- Content PATCH выполняет проверку доступа, затем UPDATE и повторное чтение; общей транзакции с version check для редактирования нет. При одновременном изменении одного поля фактически возможна политика «последняя запись побеждает».
- Удаление объявления проверяет права отдельно от DELETE; если объект уже исчез, возвращает 404.
- Login создаёт сессию до подписания ответа; в отличие от register, это не общая транзакция с подписью. При редкой ошибке подписи может остаться созданная сессия.
- Refresh фиксирует ротацию в репозитории, затем сервис загружает пользователя и подписывает access. При последующей ошибке старый refresh уже может быть недействителен, хотя клиент не получил новый. Общей транзакции на весь refresh-сценарий нет.
- Проверка access/роли не держит lock на весь последующий бизнес-запрос. Отзыв сессии не откатывает уже запущенную операцию.

Код не задаёт отдельный уровень изоляции для этих `transaction()`; нельзя приписывать ему глобальную `SERIALIZABLE`-изоляцию. Гарантии получаются из конкретных SQL-условий, ограничений и locks.

<a id="security"></a>

## 14. DTO, ошибки и защитные меры

### 14.1. Вход: проверка структуры и значений

Глобальный `ValidationPipe` настроен так:

- `transform: true` — создание экземпляров DTO и выполнение явно объявленных transforms;
- `whitelist: true` и `forbidNonWhitelisted: true` — неизвестные поля не просто удаляются, а приводят к 400;
- `validationError: { target: false, value: false }` — исходный объект и введённое значение не включаются в validation errors;
- собственный `exceptionFactory` — единый `VALIDATION_ERROR` с массивом `{ field, message }`.

Это закрывает попытки mass assignment вида `role: ADMIN` при регистрации, `sellerId`/`status` в content PATCH, служебные ID и даты.

При этом глобального «превратить любые строки в любые числа» нет:

- query-числа преобразует `QueryInteger()` только для строки из десятичных цифр;
- пустая строка, `1e2`, массив повторяющихся query-параметров, boolean не становятся валидным integer;
- `priceMinor` в JSON должен быть числом, строка `"100"` не принимается;
- trim работает только для строк и не маскирует неверный тип;
- email trim + lowercase;
- `null` у необязательного поля не трактуется как «поле пропущено» и не очищает данные.

`AtLeastOneOf()` вместе с `ValidateIf()` запрещает пустой PATCH категорий/объявлений. Валидатор прикреплён к существующему полю: нет искусственного `_atLeastOne` свойства, которое клиент мог бы передать как допустимый вход. Нулевая цена считается настоящим значением, а не отсутствием поля.

Проверки повторяются на разных границах: DTO для удобной API-ошибки, explicit allowlist при записи для защиты от лишних полей, SQL constraints для целостности независимо от источника записи.

### 14.2. Выход: явные безопасные DTO

Нельзя полагаться только на `select: false`:

- `User.passwordHash` и `AuthSession.refreshTokenHash` не выбираются обычным ORM-чтением;
- дополнительно response mapper вручную перечисляет разрешённые поля;
- seller публично получает только ID и имя;
- session response не содержит hash;
- favorite с `available: false` не содержит hidden listing;
- парольные поля во входном Swagger описании помечены writeOnly.

Response DTO не является автоматическим фильтром любого возвращённого объекта: защита реально обеспечивается тем, что сервисы вызывают `fromEntity()`/явно строят объект, а не возвращают entity как есть. `ListingResponseDto.fromEntity()` предполагает загруженного seller и уже выполненную проверку видимости; сам mapper не авторизует.

### 14.3. Формат ошибок

Пример validation-ошибки:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Некорректные параметры запроса",
  "details": [
    { "field": "priceMinor", "message": "priceMinor must not be less than 0" }
  ]
}
```

Точный текст отдельных validator messages задаёт библиотека/декоратор; клиенту надёжнее опираться на status/code/field, а не на произвольный английский текст.

| HTTP | Код и смысл                                                                          |
| ---- | ------------------------------------------------------------------------------------ |
| 400  | `BAD_REQUEST` либо `VALIDATION_ERROR`: синтаксис/типы/UUID/поля                      |
| 401  | `UNAUTHORIZED`: нет подходящего access/refresh, неверные credentials/пароль удаления |
| 403  | `FORBIDDEN`: роль или права на видимый чужой объект                                  |
| 404  | `NOT_FOUND`: объект отсутствует либо намеренно скрыт                                 |
| 409  | `CONFLICT`: уникальность, запрещённый переход, last-admin, обнаруженная гонка        |
| 413  | `PAYLOAD_TOO_LARGE`: превышен body limit                                             |
| 429  | `TOO_MANY_REQUESTS`: исчерпан budget маршрута/IP                                     |
| 503  | `SERVICE_UNAVAILABLE`: readiness не смог проверить БД                                |
| 500  | `INTERNAL_ERROR`: непредусмотренная внутренняя ошибка                                |

`ApiExceptionFilter` перехватывает любые исключения. Для 5xx не возвращает исходное сообщение, stack, SQL или driver details, а пишет в лог только статус. Не логирует body, URL или исходный exception в этом фильтре. Для 503 выдаёт обобщённое «Сервис временно недоступен», для остальных 5xx — «Внутренняя ошибка сервера».

Ошибки известных JSON/body parsers переводятся в безопасные HttpException: malformed JSON — 400, слишком большой body — 413. Остальные неизвестные исключения не объявляются автоматически validation-ошибками.

Цена такой осторожности — слабее диагностические логи. Она не означает, что весь будущий middleware или внешний reverse proxy автоматически перестанет логировать секреты.

### 14.4. Ограничения HTTP

- Helmet задаёт защитные заголовки, включая `nosniff`, frame policy, CSP и скрытие `X-Powered-By`; наличие части заголовков проверено HTTP-тестом.
- Собственные parsers JSON и urlencoded имеют лимит **100kb**; multipart/upload middleware не подключён.
- Глобальный `ThrottlerGuard`: **120 запросов за 60 000 ms** на budget обработчика/IP.
- `register`, `login`, `refresh`: отдельная настройка **10 за 60 000 ms** на каждый из этих обработчиков/IP.
- Используется стандартное in-memory хранилище throttler; общего Redis storage для нескольких экземпляров нет.
- При превышении возвращаются 429 и `Retry-After`; это проверяется отдельно от бизнес-e2e.
- `trust proxy` явно не включён; произвольный `X-Forwarded-For` не даёт клиенту сменить identity limiter, что проверено тестом. За реальным reverse proxy настройку доверия и IP-лимитов нужно проектировать отдельно.
- CORS — точный allowlist HTTP(S) origins без wildcard. Пустой список означает отсутствие CORS middleware/разрешающих заголовков, а не wildcard.
- CORS не является авторизацией и не блокирует запросы небраузерных клиентов. Для неразрешённого origin обычный GET может выполниться с 200 без `Access-Control-Allow-Origin`; браузер не даст странице читать ответ.

Access/refresh передаются явно, cookie-аутентификации нет. Сервер не выбирает за frontend способ хранения токенов и не реализует cookie/CSRF-протокол. HTTPS/TLS в Nest/Compose не настроен: для внешнего deployment нужен отдельный защищённый контур.

<a id="configuration"></a>

## 15. Конфигурация и переменные окружения

`ConfigModule.forRoot()` работает глобально, с `cache: true`, `validateEnvironment` и тремя именованными config factories. При обычном Nest-запуске `.env` читается средствами ConfigModule. В конфигурационных ошибках перечисляются имена переменных, а не их секретные значения.

| Env                      | Default / обязательность | Проверка и использование                                                                 |
| ------------------------ | ------------------------ | ---------------------------------------------------------------------------------------- |
| `NODE_ENV`               | `development`            | Только development/test/production; управляет включением Swagger                         |
| `PORT`                   | `3000`                   | Целое 1–65535                                                                            |
| `DATABASE_URL`           | Обязательно              | Непустой PostgreSQL URL (`postgres:`/`postgresql:`), hostname и имя БД                   |
| `JWT_SECRET`             | Обязательно              | Не менее 32 символов после trim; примерное значение запрещено в production               |
| `JWT_ISSUER`             | `vivito`                 | Непустая, не blank строка                                                                |
| `JWT_AUDIENCE`           | `vivito-api`             | Непустая, не blank строка                                                                |
| `JWT_ACCESS_TTL_SECONDS` | `900`                    | Целое 1–86400                                                                            |
| `REFRESH_TTL_SECONDS`    | `604800`                 | Целое 1–31536000                                                                         |
| `CORS_ORIGINS`           | Пустая строка            | Через запятую точные origins, например `https://client.example`, без slash/path/wildcard |
| `POSTGRES_PASSWORD`      | Требуется Compose        | Пароль сервиса db; не часть Nest Environment DTO                                         |

Числовые env-строки принимаются только как последовательность цифр: пробелы, экспоненциальная запись и случайные суффиксы не проходят. `JWT_SECRET` проверяется на длину, но приложение не измеряет реальную энтропию: случайную генерацию должен обеспечить оператор.

Для CORS `new URL(origin).origin` должен точно совпасть с исходной trimmed записью. Поэтому `https://client.example/` с завершающим slash — не тот формат, который ожидает validator.

### Важное различие API и CLI

`src/database/data-source.ts` намеренно получает `DATABASE_URL` прямо из `process.env` и не загружает `.env` сам. Поэтому:

- запущенный через Nest API может прочитать `.env`;
- `migration:*`, seed и отдельные CLI требуют уже экспортированного окружения;
- они не проходят полный Nest `validateEnvironment()`;
- Compose передаёт env контейнерам через `environment`, поэтому там это различие не мешает.

Одного наличия файла `.env` недостаточно для локального `npm run migration:run`. Переменные нужно загрузить в окружение соответствующей оболочки без публикации секретов в командах/логах.

<a id="operations"></a>

## 16. Docker, сборка, миграции и команды обслуживания

### 16.1. Локальная разработка

После установки Node/npm нужных версий и настройки PostgreSQL:

```bash
npm ci
# Создать .env на основе .env.example, заменить секреты.
# Для CLI экспортировать DATABASE_URL в окружение текущей оболочки.
npm run migration:run
npm run seed:categories
npm run create-admin
npm run start:dev
```

`start:dev` использует Nest watch. `npm run build` создаёт `dist/`, `npm run start:prod` запускает `node dist/main.js`. Production-сборка исключает `test/` и `*.spec.ts`. TypeScript включает `strict`, `noUncheckedIndexedAccess`, `noFallthroughCasesInSwitch`, decorator metadata.

Это команды для настроенной среды, а не указание запускать миграции на случайной существующей БД. Начальная обратная миграция удаляет все пять предметных таблиц и оба enum-типа; `migration:revert` разрушителен для данных этого API.

### 16.2. Dockerfile

Три стадии на `node:26.15.0-bookworm-slim`:

1. `build`: `npm ci`, копирование build-конфигурации и src, `npm run build`.
2. `production-dependencies`: отдельный `npm ci --omit=dev`, очистка npm cache.
3. `runtime`: только production node_modules, dist и package manifests; пользователь **`node`**, не root; `NODE_ENV=production`; команда `node dist/main.js`.

Секретный `.env`, node_modules, dist, coverage и прочие исключённые `.dockerignore` артефакты не используются как исходники контейнерной сборки. Исходные docs не требуются runtime. `EXPOSE 3000` описывает порт образа, а не публикует его наружу сам по себе.

### 16.3. Compose и порядок готовности

```bash
cp .env.example .env
# Заменить JWT_SECRET и POSTGRES_PASSWORD случайными значениями.
docker compose up --build --wait --wait-timeout 180 api
```

Последовательность:

1. `db`: PostgreSQL `18.4-bookworm`, именованный volume `postgres-data`, `pg_isready` healthcheck.
2. `migrate`: тот же backend-образ, TypeORM CLI из production dependencies, `migration:run` по **скомпилированному** `dist/database/data-source.js`; ждёт healthy db.
3. `api`: стартует только после `service_completed_successfully` migrate; использует `init: true`, `restart: unless-stopped`.

Внутри контейнера API слушает 3000; наружу публикуется **`127.0.0.1:${PORT:-3000}:3000`**. Это loopback, не все интерфейсы хоста. PostgreSQL не имеет опубликованного host-port; локальный npm-клиент не подключится к Compose db через localhost без отдельного изменения сетевой схемы.

Compose формирует свой DATABASE_URL с хостом `db`, не берёт локальный URL целиком из `.env.example`. `POSTGRES_PASSWORD` рекомендуется случайный hex без зарезервированных URL-символов, потому что пароль подставляется в URL.

`docker compose down` оставляет volume. Удаление volume уничтожает данные. Смена `POSTGRES_PASSWORD` в `.env` не меняет автоматически пароль уже инициализированной БД в существующем volume.

У `db` есть `pg_isready` healthcheck; у `api` — HTTP healthcheck через встроенный Node `fetch` к `/api/v1/health` с таймаутом. `up --wait` ждёт healthy API, а tools-сервис `demo` зависит от `service_healthy` API. Он монтирует `scripts/demo.mjs` read-only, выполняет реальные HTTP-запросы по внутренней сети и не требует Node на хосте. Образ задаётся через `BACKEND_IMAGE` (по умолчанию `vivito:local`), а отдельный `-p` изолирует контейнеры, сеть и volume. Подробности — [docs/demo.md](docs/demo.md).

Healthcheck не перезапускает unhealthy контейнер сам по себе: `restart: unless-stopped` реагирует на завершение процесса. Readiness подтверждает доступность БД, а не полноту схемы и всех бизнес-функций.

### 16.4. Служебные команды

| Назначение              | Локально                   | Через Compose tools-profile                                |
| ----------------------- | -------------------------- | ---------------------------------------------------------- |
| Начальные категории     | `npm run seed:categories`  | `docker compose --profile tools run --rm seed`             |
| Создать ADMIN           | `npm run create-admin`     | `docker compose --profile tools run --rm create-admin`     |
| Удалить истёкшие сессии | `npm run sessions:cleanup` | `docker compose --profile tools run --rm cleanup-sessions` |

`create-admin.ts`:

- требует интерактивные stdin/stdout TTY;
- спрашивает email, display name, пароль и подтверждение;
- скрывает ввод пароля и не принимает его как аргумент командной строки;
- валидирует данные через `RegisterDto`, использует общий `PasswordService`;
- создаёт **нового** пользователя с ролью ADMIN; не повышает существующего по email и не создаёт сессию;
- при ошибке выдаёт обобщённое сообщение, не driver details;
- после создания вход выполняется обычным `/auth/login`.

Очистка сессий — ручной/внешне планируемый CLI-процесс. Встроенного cron/job scheduler нет. До истечения/отзыва guard и так отказывает в доступе: cleanup нужна для удаления накопленных строк, не для вступления expiration в силу.

### 16.5. Readiness

`HealthController` выполняет `SELECT 1`. При успехе возвращает только `{"status":"ok"}`; при ошибке — безопасный 503. Он не раскрывает URL/версию/схему БД.

Это проверка доступности БД, а не полная диагностика: она не подтверждает наличие всех таблиц, применённость нужной миграции, свободное место, производительность и готовность любых будущих внешних сервисов.

<a id="tests"></a>

## 17. Тестовая архитектура и покрытие

### 17.1. Unit и локальные HTTP wiring-проверки

`npm test` запускает **unit**, не все наборы. Файлы `src/**/*.spec.ts` расположены рядом с кодом:

- `src/config/env.validation.spec.ts` — плохие env, URL, secret, строгие числа, CORS.
- `src/common/dto/validation.spec.ts` — преобразования, запрет неизвестных/null/пустого PATCH, цены, диапазоны и пагинация.
- `src/common/dto/response-mapping.spec.ts` — allowlist ответа и отсутствие секретов.
- `src/common/guards/jwt-auth.guard.spec.ts` — заголовки, токены/claims, Public/OptionalAuth, сессии, роль из БД.
- `src/common/guards/roles.guard.spec.ts` — metadata и ролевые отказы.
- `src/common/filters/api-exception.filter.spec.ts` — безопасная форма ошибок.
- `src/common/security/password.service.spec.ts` — реальное password hashing/verification и отказ на повреждённом хеше.
- `src/modules/auth/auth.service.spec.ts` — сценарии регистрации/login/refresh/logout и сессий, включая ошибки/гонки на границе сервиса.
- `src/modules/users/users.service.spec.ts`, `categories/categories.service.spec.ts`, `listings/listings.service.spec.ts`, `favorites/favorites.service.spec.ts` — бизнес-правила с подставными репозиториями.
- `src/modules/listings/domain/listing-status.spec.ts` — таблица переходов чистой функции.
- `src/app.module.spec.ts` — сборка module graph с подставным DataSource.
- `src/modules/auth/auth.module.spec.ts` — HTTP wiring реального AuthModule с подставными репозиториями: порядок JWT/roles, /me, safe DTO, UUID.

Название «unit-набор» здесь определяется Jest match, а не тем, что каждый его файл тестирует ровно одну функцию: некоторые проверки компилируют Nest module и выполняют HTTP-запросы без настоящей БД.

### 17.2. Integration на реальном PostgreSQL

Файл **`test/integration/repositories.integration-spec.ts`**, команда `npm run test:integration`.

Тесты поднимают собственный `postgres:18.4-bookworm` через Testcontainers, инициализируют DataSource с реальными entities и запускают **реальные миграции**, не synchronize и не SQLite-замену.

Проверяются:

- применение, откат и повторное применение миграции;
- сборка настоящего AppModule и разрешение всех repository tokens;
- нормализация email, форсирование USER, select:false;
- unique/check/NOT NULL/enum/FK/RESTRICT при фактической записи в PostgreSQL;
- точность bigint-цены, включая 0 и верхнюю границу;
- каталог, literal wildcard search, параметризация, разные sort и tie-breaker;
- конкурентная смена статуса и дата первой публикации;
- конкурентное идемпотентное избранное, скрытие closed и каскадное удаление;
- конкурентная ротация refresh, отсутствие продления срока, owner/expiry/revocation;
- полное удаление аккаунта и зависимостей;
- rollback удаления аккаунта при искусственной ошибке DB-trigger;
- параллельное удаление двух ADMIN с сохранением одного.

Перед TRUNCATE проверяются наличие своего контейнера, `current_database() = vivito_test` и `NODE_ENV = test`. Набор не принимает пользовательский DATABASE_URL как цель разрушительной очистки. После завершения DataSource закрывается, контейнер останавливается.

### 17.3. E2E: разные уровни проверки

Команда `npm run test:e2e`, три файла:

**`test/e2e/app.e2e-spec.ts`** — тестовый probe-модуль без БД. Проверяет общую настройку `/api/v1`, реальные HTTP transforms/validation, безопасный 500 и CORS allowlist. Probe-маршруты находятся только в тесте, не в production AppModule.

**`test/e2e/api.e2e-spec.ts`** — настоящий AppModule, PostgreSQL Testcontainers, миграции, реальные сервисы/репозитории/JWT/Argon2 и Supertest. Проверяет успешные цепочки и отказы всех бизнес-маршрутов, горизонтальный доступ, роль из актуальной БД, регистрацию в гонке, last-admin в HTTP-гонке, refresh/logout, Swagger schema, health, malformed/oversized body и Helmet headers.

В этом большом API-наборе **ThrottlerGuard подменён на разрешающий**, чтобы многочисленные проверки бизнес-ошибок не исчерпывали IP-бюджет. DataSource подставляется контейнерный, а не mock persistence. ADMIN-фикстура создаётся регистрацией с последующим прямым обновлением роли в тестовой БД — это не публичный способ назначить роль.

**`test/e2e/rate-limit.e2e-spec.ts`** — настоящий глобальный ThrottlerGuard, но подставные DataSource/AuthService. Отдельно проверяет лимиты register/login/refresh, общий default для других обработчиков, `Retry-After`, независимость budgets и невозможность обойти их случайными `X-Forwarded-For`.

Такое разделение важно на защите: не нужно утверждать, что каждый e2e-тест одновременно использует все реальные компоненты. Наборы сознательно изолируют разные свойства.

### 17.4. Команды и объединённое покрытие

```bash
npm run typecheck
npm run lint
npm run format:check
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:all
npm run test:cov
```

- `test:all` последовательно выполняет unit, integration, e2e; это не команда coverage.
- `test:cov:unit` — только unit coverage в `coverage/unit`.
- `test:cov` — один Jest run со всеми тремя группами, `--runInBand`, результат в `coverage/combined`.
- Combined config объединяет Istanbul counters по исходному пути; **проценты разных наборов не усредняются**.
- Порог global: statements/functions/lines **90%**, branches **85%**.
- Репортеры combined: text, JSON, JSON summary, lcov, HTML.
- Из collectCoverage исключены, среди прочего, main, module-файлы, entity-файлы, миграции, data-source и config factories. Поэтому «90% покрытия» не означает покрытие 90% вообще всех строк репозитория.
- Для integration и PostgreSQL API-e2e нужен доступный Docker daemon. Все Jest scripts запускаются с `--experimental-vm-modules` согласно package.json.

Актуальные числа конкретного прогона фиксируются в [IMP_LOG.md](IMP_LOG.md) и coverage-артефактах. В этапе 5 локально прошли 265 Jest-тестов, все четыре порога, сборка и audit. Демонстрация и проверка ADMIN CLI через псевдотерминал выполнялись отдельно от Jest и не увеличивают его coverage.

### 17.5. CI и контейнерная демонстрация

`.github/workflows/ci.yml` запускается на push/PR и вручную. Job `checks` устанавливает Node из `.nvmrc`, выполняет `npm ci`, format/lint/typecheck, combined coverage с Testcontainers, build и audit; coverage загружается GitHub-артефактом на 7 дней. Job `compose` независимо генерирует временные секреты, собирает runtime-образ, запускает миграции на пустой БД, ждёт healthy API, дважды выполняет seed и запускает demo. Cleanup с `if: always()` удаляет только одноразовый Compose-проект. Workflow не публикует образы, не деплоит сервер и не требует внешних секретов.

`scripts/demo.mjs` использует только встроенные Node API (`fetch`, `assert`, `crypto`): два USER, скрытый DRAFT, публикация/поиск, идемпотентное избранное, 403 для чужого PATCH, refresh/replay, отзыв первой сессии из второй и немедленный отказ её access/refresh. В `finally` удаляются аккаунты с каскадами; при ошибке очистки итоговый код ненулевой. Пароли, токены и HTTP-body не печатаются. Сценарий следует выполнять на одноразовой БД: при аварийной остановке процесса cleanup не гарантируется.

Локальная проверка чистого снимка выполнена без host node_modules/dist и с новой БД. Это не равнозначно удалённому GitHub Actions: push и запуск GitHub runner в этой итерации не выполнялись.

<a id="tradeoffs"></a>

## 18. Компромиссы, ограничения и возможное развитие

Ниже предложения отделены от существующей реализации.

| Решение сейчас               | Что даёт                                                        | Ограничение / направление развития                                                       |
| ---------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Модульный монолит            | Простая сборка, единые транзакции, легко показать весь сценарий | Масштабирование идёт целым приложением; отдельные сервисы пока не нужны и не реализованы |
| JWT + серверная сессия       | Отзыв и актуальная роль без ожидания exp                        | Запросы в БД на auth; это не stateless-система                                           |
| HS256                        | Простая проверка и конфигурация одного backend                  | Общий signing secret; нет key rotation/JWKS-механизма                                    |
| Один текущий refresh-хеш     | Минимум хранимых секретов, атомарная одноразовость              | Нет истории token-family, автоматического revoke при reuse и grace window                |
| Абсолютный срок сессии       | Предсказуемая максимальная длительность                         | Refresh не продлевает сессию; клиенту потребуется новый login                            |
| Explicit response mapping    | Видно и проверяемо, какие поля публичны                         | Новые поля надо осознанно добавлять в DTO/mapping                                        |
| SQL CHECK/FK/UNIQUE          | Защита целостности и конкурентных записей                       | Не заменяют авторизацию и все бизнес-правила                                             |
| Row locks + expected status  | Понятная защита статусного перехода                             | Нет общего optimistic versioning содержимого                                             |
| Общий advisory lock удаления | Простая защита последнего ADMIN от write skew                   | Все account deletion сериализованы; внешний SQL может обойти протокол                    |
| OFFSET и exact count         | Простой понятный контракт страниц                               | Дорогие большие offset/count; нет snapshot между страницами                              |
| `ILIKE %...%`                | Простой буквальный поиск                                        | Без full-text/trigram-индекса может сканировать много строк                              |
| In-memory throttler          | Защита без дополнительного сервиса                              | При рестарте счётчики теряются, разные API-инстансы не делят budget                      |
| Минимальные безопасные логи  | Меньше шансов утечки секретов                                   | Труднее диагностировать production; нет request ID, tracing и аудита изменений           |
| Физическое удаление          | Простая модель, зависимости очищаются FK                        | Нет восстановления, истории и аудита                                                     |
| CLI для ADMIN                | Нет публичного повышения роли/дефолтного пароля                 | Требуется доверенный оператор и интерактивный терминал                                   |
| Отдельный migrate-сервис     | API не меняет схему при каждом старте                           | Для нескольких deployments нужен управляемый общий порядок миграций                      |

### Что можно предложить как следующий шаг, не выдавая это за готовое

- Выполнить добавленный CI на GitHub после push и проверить оба job; локальный успешный прогон не заменяет конкретный удалённый run.
- Cursor pagination и выборочные индексы по результатам `EXPLAIN ANALYZE`, а не «добавить индексы на всё».
- Общий limiter storage и аккуратный proxy trust при горизонтальном deployment.
- TLS/reverse proxy, secret management, резервное копирование и мониторинг PostgreSQL.
- Наблюдаемость с request ID и редактированием секретов без возврата SQL/stack клиенту.
- Version/ETag для content PATCH, если появится требование обнаруживать любые lost updates.
- Более сложный refresh lifecycle, только если продукту действительно нужны token-family и reuse detection.
- Внешнее расписание session cleanup и измерение роста таблицы.

Нет необходимости защищать проект утверждением «все гонки невозможны» или «готов к любой production-нагрузке». Сильнее точно назвать закрытые инварианты и границы гарантий.

<a id="defense"></a>

## 19. Сценарии и тезисы для защиты

### 19.1. Короткое объяснение на минуту

> Это REST API доски объявлений на NestJS и PostgreSQL, организованный как модульный монолит. Контроллеры отвечают за HTTP-контракт, сервисы — за сценарии и права, репозитории — за запросы и атомарные операции. Схема управляется миграциями с CHECK, UNIQUE и внешними ключами. Access JWT связан с серверной сессией: на каждом защищённом запросе проверяются её активность и текущая роль пользователя, поэтому отзыв сессии не ждёт истечения access. Refresh хранится только в виде хеша и меняется условным атомарным UPDATE. Скрытые объявления доступны владельцу и ADMIN, остальным возвращается 404. Критические гонки проверяются на настоящем PostgreSQL, HTTP-контракт — Supertest, а общее покрытие собирается из unit, integration и e2e.

### 19.2. Что открыть в редакторе по порядку

1. `src/main.ts`, `src/app.module.ts`, `src/setup-app.ts` — показать точку входа, состав модулей и единый HTTP pipeline.
2. `src/modules/listings/listings.controller.ts`, `listings.service.ts`, `listings.repository.ts`, `postgres-listings.repository.ts` — показать один сценарий через все слои.
3. `src/database/migrations/1797465600000-initial-schema.ts` — показать реальные constraints/индексы и связи.
4. `src/common/guards/jwt-auth.guard.ts`, `src/modules/auth/auth.service.ts`, `postgres-sessions.repository.ts` — объяснить stateful access и одноразовый refresh.
5. `src/modules/listings/domain/listing-status.ts` и `transitionStatus()` — правила отдельно от конкурентного механизма.
6. `src/modules/users/postgres-users.repository.ts` — защита last-admin и полный rollback удаления.
7. `test/integration/repositories.integration-spec.ts`, `test/e2e/api.e2e-spec.ts`, `test/e2e/rate-limit.e2e-spec.ts` — показать не только happy path, но и реальные гонки/отказы.
8. `compose.yaml`, `Dockerfile`, `jest-coverage.config.cjs` — воспроизводимость запуска и проверки.

### 19.3. Демонстрационная бизнес-цепочка

В подготовленной среде с миграциями, категориями и ADMIN:

1. Зарегистрировать двух USER, показать отсутствие возможности передать `role`.
2. Первый создаёт DRAFT; гость и второй USER получают 404, владелец видит карточку.
3. Опубликовать DRAFT, показать его в публичном каталоге и поиск/ценовой фильтр.
4. Второй USER добавляет объявление в избранное дважды: оба успешных запроса 204, связь одна.
5. Закрыть объявление; в каталоге его нет, в избранном `available: false` без текста.
6. Повторно опубликовать: первая дата `publishedAt` сохранена.
7. Обновить токены; старый refresh больше не работает, прежний access не отозван одной ротацией.
8. Выполнить logout; новый защищённый запрос этой сессией получает 401.
9. Показать 403 для USER на ADMIN-маршруте и безопасный публичный seller без email.
10. Объяснить тестами, а не разрушением рабочей БД, гонку удаления двух ADMIN и rollback удаления аккаунта.

### 19.4. Частые вопросы и точные ответы

**Почему NestJS?** Модули, DI, guards, pipes, filters и OpenAPI дают единые механизмы для общих требований. В коде видно, где transport, бизнес-правила и инфраструктура.

**Почему PostgreSQL, а не хранение в памяти?** Нужны устойчивые данные, реляционные связи, уникальность и транзакции. Критические конкурентные гарантии опираются на конкретные механизмы PostgreSQL, а не на порядок вызовов в одном Node-процессе.

**Зачем репозиторий поверх TypeORM?** Чтобы сервис зависел от сценарного контракта, а запросы/locks находились в одном месте и подменялись в unit-тесте. Это не обещание заменить PostgreSQL без изменений: часть операций заведомо PostgreSQL-специфична.

**Почему JWT, если всё равно идём в БД?** JWT даёт проверяемый подписанный access-контейнер, а серверная session state — отзыв и актуальную роль. Это выбранный гибрид, не попытка избежать всех чтений БД.

**Как обеспечен отзыв access?** Проверкой `sid + sub`, `revokedAt` и `expiresAt` на каждом новом защищённом запросе. Не blacklist отдельных access JWT и не отмена уже выполняющегося запроса.

**Почему SHA-256 для refresh, а Argon2id для пароля?** Refresh генерируется из 256 случайных бит, пароль выбирает человек и может иметь низкую энтропию. Для них нужны разные по стоимости механизмы проверки.

**Что будет при двух refresh одновременно?** Один условный UPDATE сможет заменить старый хеш, второй уже не совпадёт. Максимум один успешный новый refresh.

**Что будет при двух изменениях статуса?** Репозиторий берёт row lock и проверяет expected status. Проигравший запрос получает конфликт, если ожидаемое состояние уже изменилось.

**Почему черновик возвращает 404, а не 403?** Для чужого пользователя он скрыт: одинаковый ответ для отсутствия и недоступности уменьшает раскрытие существования объекта. Для публичного чужого объявления изменение даёт 403.

**Как не потерять последнего администратора при гонке?** Общий advisory transaction lock берётся до чтения/подсчёта. Поэтому два удаления не принимают решение независимо на одном старом числе ADMIN.

**Почему цена — bigint в копейках?** Нет ошибок дробной арифметики денег. Диапазон ограничен так, чтобы JSON number и JS number представляли цену точно.

**Пагинация полностью стабильна?** Есть однозначный порядок благодаря ID, но нет snapshot между запросами страниц. При вставках offset-страницы могут сдвигаться.

**Что реально подтверждают тесты?** Unit — решения сервисов и валидацию; integration — фактические constraints/locks/rollback PostgreSQL; e2e — HTTP wiring и бизнес-цепочки. Rate limit проверяется отдельным набором с настоящим guard. Проценты coverage не заменяют эти инварианты.

**Где недостатки?** Нет общего content versioning, распределённого rate limiter, refresh-family reuse detection, production-наблюдаемости и TLS внутри приложения. Они явно отделены от уже реализованной функциональности.

Главный тезис защиты: **каждая заявленная гарантия должна иметь конкретное место в коде и, для критических сценариев, тест, который проверяет её нарушение или конкурентный случай**.
