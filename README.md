# Кадровое бюро

Учебный MVP системы управления резюме, вакансиями и откликами для кадрового агентства. Веб-интерфейс на JavaScript обращается к API Gateway по GraphQL. Три сервиса на TypeScript хранят свои документы в отдельных логических базах MongoDB.

## Запуск в Docker

В корне проекта выполните команды. Docker Desktop должен использовать Linux-контейнеры.

```powershell
docker compose -f infra/compose.yml up -d --build --wait --wait-timeout 180
```

Откройте [http://127.0.0.1:8080](http://127.0.0.1:8080). Пароль для локального стенда — `recruit-demo`. Начальные списки пусты. Все введённые данные хранит том `data`. Команда `docker compose -f infra/compose.yml down` остановит сервисы и сохранит этот том.

### Демонстрация

1. В разделе «Резюме» добавьте карточку «Ирина Дёмина», `irina@example.test`, «Аналитик», навыки `SQL, TypeScript` и опыт 3 года.
2. В разделе «Вакансии» добавьте «Системный аналитик», «Демо Вектор», «Москва» и минимальный опыт 4 года. Измените локацию на «Казань», затем найдите вакансию по названию или локации.
3. В разделе «Отклики» выберите созданные карточки. В форме появится оценка 75%. Сохраните отклик, проведите его по этапам «На рассмотрении», «Собеседование», «Принят» и проверьте фильтр «Принят».
4. Перенесите резюме в архив. Проверьте, что отклик остался в списке, а резюме видно с флажком «Показать архив».

Опыт вводится в годах от 0 до 80 с точностью до одной десятой. Если оба значения указаны, оценка равна 100% при выполнении минимума, иначе берётся целая часть отношения стажа к минимуму в процентах. Оценка учитывает только стаж и сохраняется при регистрации отклика. Старые карточки и отклики без этих полей остаются доступны. В карточку можно внести стаж при редактировании.

### Проверки и IntelliJ IDEA

Требуется Node.js 24. В IntelliJ IDEA откройте каталог с `package.json`, укажите установленный Node.js как интерпретатор проекта и запустите `npm ci` из терминала. В `.run` хранятся конфигурации «Проверка TypeScript» и «Модульные тесты» для IDE с плагинами Node.js и JavaScript/TypeScript. Из терминала выполняются те же команды.

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run smoke
```

`smoke` ожидает работающий стенд и создаёт синтетические записи с уникальным суффиксом. Переменные `BASE_URL` и `DEMO_PASSWORD` позволяют выбрать адрес и пароль. Для запуска используется PowerShell. Если политика выполнения блокирует `npm.ps1`, команды `npm.cmd` используют штатный Windows-обёртчик npm.

## Запуск без контейнеров на Windows

Для локальной демонстрации подойдут Node.js 24 и установленный MongoDB 8. В первом терминале запустите учебный экземпляр MongoDB, привязанный к loopback. Укажите полный путь к `mongod.exe`, если он отсутствует в PATH.

```powershell
New-Item -ItemType Directory -Force .local-data | Out-Null
mongod.exe --dbpath .local-data --bind_ip 127.0.0.1 --port 27017
```

Во втором терминале в корне проекта выполните `npm.cmd ci` и `npm.cmd run start:local`. Локальный менеджер запускает четыре процесса и проверяет готовность каждого. Приложение доступно на [http://127.0.0.1:8080](http://127.0.0.1:8080). Чтобы использовать другой порт или отдельный MongoDB, задайте `WEB_PORT` или `MONGO_URI` перед запуском. В качестве резервного запуска этот вариант использует тот же код сервисов и GraphQL-схему, что и контейнерный стенд.


## Kubernetes

Для Docker Desktop нужен запущенный кластер с контекстом `docker-desktop`, локальный образ должен быть доступен узлам кластера. При выключенной классической интеграции с Docker image store используйте containerd image store Docker Desktop. Для отдельно созданного kind-кластера передайте контекст `kind-<имя>`; скрипт загрузит образ в его узлы через `kind load`. Нужен класс хранения по умолчанию для PVC.

```powershell
docker build -t recruitment-mvp:demo-v1 .
.\scripts\deploy.ps1 -Image recruitment-mvp:demo-v1 -Context docker-desktop
kubectl --context docker-desktop -n recruitment port-forward svc/gateway 8081:8080
```

Откройте [http://127.0.0.1:8081](http://127.0.0.1:8081). Для проверки в другом терминале задайте `$env:BASE_URL = 'http://127.0.0.1:8081'` и выполните `npm.cmd run smoke`. Первый запуск создаёт Kubernetes Secret с паролем из `DEMO_PASSWORD` или значением `recruit-demo`. Последующие развёртывания используют существующий Secret и PVC. Для каждой сборки используйте новый тег образа.

## GitHub Actions и Jenkins

Workflow `.github/workflows/jenkins.yml` запускается по push, pull request и вручную из Actions. На Ubuntu runner он поднимает временный кластер kind и локальный Jenkins. Jenkins выполняет этапы из `Jenkinsfile` и передаёт итог сборки в GitHub Actions. В логе остаются команды сборки образа, проверка Docker Compose, состояние объектов Kubernetes и сквозной тест API после развёртывания. Временный кластер действует на протяжении задания runner.

Для отдельного Jenkins используйте Pipeline script from SCM и укажите `Jenkinsfile`. Агенту нужны Git, Node.js 24, PowerShell 7 и доступ к Docker Engine. Для Kubernetes включите параметр `DEPLOY` и укажите `KUBE_CONTEXT`. Для учебного запуска допускаются `docker-desktop` и контексты `kind-*`.

## Технические материалы

- [Спецификация и трассировка всех восьми пунктов задания](docs/technical-spec.md)
- [Восемь редактируемых диаграмм UML, DFD и ER](docs/architecture.drawio)
- [Контракт GraphQL SDL](src/schema.graphql)
- [Инструкция для открытия исходного XML в draw.io](https://www.drawio.com/docs/reference/file-format/)
- [Документация по локальным образам Kubernetes](https://kubernetes.io/docs/concepts/containers/images/#pre-pulled-images)
- [Руководство по Jenkins Pipeline](https://www.jenkins.io/doc/book/pipeline/getting-started/)
- [Настройка Node.js в IntelliJ IDEA](https://www.jetbrains.com/help/idea/developing-node-js-applications.html)
