# Инструкция для Codex (и любого агента) в этом репозитории

Video Assembler собирает документальные ролики канала. Основной путь сейчас — **готовый проект VarAgent → наш
Remotion-моушн по смыслу**: VarAgent уже дал монтаж (сцены, видео, озвучку, слова с таймкодами), а мы поверх
него ставим свою графику (карты, разбор фото, сравнения, даты, короткий текст) по режиссёрскому стайлгайду канала.
Этот файл объясняет, что поменялось в этапах 1–4, зачем, и как теперь работать. Подробности по старым режимам —
в `README.md`.

## Жёсткие правила (не нарушать)

1. **ИИ-стоп-кадры (webp, `media_kind: ai_still`) НИКОГДА не оформляются как архивные фото.** Для них только
   полноэкранный показ (`full_bleed`) с мягким движением камеры. Архивная карточка, кредит, «подлинник» —
   только для `real_photo`.
2. Папка проекта VarAgent **только читается**. Всё, что создаётся, пишется в `output/<имя>/`.
3. FPS не менять. Границы, порядок, длительность сцен и озвучку не менять — меняется только графика.
4. Шрифты — только через роли из `assets/remotion/paper_card/src/Fonts.jsx` (см. ниже). Никаких новых
   шрифтов, Google Fonts CDN и захардкоженных `fontFamily: 'Имя'` в компонентах.
5. Старые планы и ручной процесс через Codex должны продолжать работать (обратная совместимость).
6. Отчёты пользователю — по-русски.

## Что сделано и зачем (этапы 1–4)

| Этап | Что | Зачем |
|---|---|---|
| 1 | Тестовые окна (рендер куска ролика по секундам или сценам), честные типы медиа `ai_video / ai_still / real_photo`, чистые кредиты источников, подачи фото без шаблона, тема выпуска | Проверять результат на 20–60 с, а не на всём ролике; не выдавать ИИ-картинки за архив; не показывать на экране мусорные заголовки веб-страниц |
| 2 | Паспорт выпуска + память канала, режиссёрский бриф, жёсткая проверка плана, профили движения, SFX по энергии сцены | Каждый выпуск выглядит по-своему и не повторяет прошлые; графика идёт волной по смыслу и музыке, а не квотой |
| 3 | Честный «воздух», скины и камеры 3D-карт, полноэкранные модули `photo_dissection` и `split_compare`, один апскейл, каталог шаблонов | Чистые реальные фото считаются воздухом, а не графикой; карты никогда не пустые; документальные приёмы «разбор фото» и «сравнение» |
| 4 | Новые шрифты канала, плотность 18–28 % и воздух ≥ 65 %, защищённые сцены стайлгайда v14 | Финальная калибровка под режиссёрский стайлгайд: графика хирургически, кадр VarAgent главный |

### Этап 4 подробно

**Шрифты.** Прежний шрифт канала, Special Elite и Libre Baskerville удалены. Три роли, одна типографика для всех четырёх тем:

| Роль | Шрифт | Где |
|---|---|---|
| `display` | Barlow Condensed 600/700 | главы, вопросы, крупные слова, цифры-удары |
| `ui` | IBM Plex Sans 400/500/600 | подписи, теги, списки, карты, split_compare, photo_dissection |
| `mono` | IBM Plex Mono 400/500 | даты, годы, координаты, кредиты |

Шрифты ставятся из npm (`@fontsource/barlow-condensed`, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`)
вместе с расширенной латиницей; рендер проверяет испанские á é í ó ú ñ ü ¿ ¡ при загрузке. В JSX брать
`FONT.display / FONT.ui / FONT.mono`, `type(role)`, `fitFont(...)`, `textWidth(...)`. Оверлей
`assets/overlays/support_channel_de.mov` перерендерен в IBM Plex Sans; прежнее имя этого файла в старых планах
автоматически подменяется новым (`presets.RENAMED_ASSETS`).

**Плотность.** Новые паспорта (документальный режим VarAgent) — 18–28 % хронометража с активной графикой,
воздуха (чистое видео + чистые реальные фото без наложений) не меньше **65 %**. Цели по стилю хука:
`cold_clean_cinema` 18–21, `dossier_zoom` 22–28, `stat_impact` и `contrast_cut` 20–26. Старые паспорта с
плотностью 35–55 % сохраняют прежний минимум воздуха 33 %. Графика ставится только там, где без неё зритель не
поймёт: **карта, photo_dissection, split_compare, дата/таймлайн или одна точечная цифра/факт**.

**Защищённые сцены** (`protected_scenes.py`). Размечаются автоматически при импорте по `visual_intent`, `reason` и
таймингам `montage_plan.json` (часть промпта после `NEGATIVE:` не учитывается; реальное фото никогда не
«рисованное»):

- `cold_open` — первые 25 секунд выпуска: оживает обложка. Без полноэкранных вставок, карточек и плашек текста.
  Исключение — максимум один маркер (`marker_highlight` или `selective_marker`) и только с
  `params_json: {"cold_open_accent": true}`.
- `illustrated_moment` — рисованный регистр: illustration, hand-made, pastel, kraft paper, linocut, watercolour,
  ink, charcoal, engraving, explainer sheet, drawn (и испанские аналоги). Рисунок и есть кадр.
- `locked_frame` — locked-off / fixed tripod / кадры под призыв к подписке.

На защищённой сцене нельзя: шаблон, подачу фото кроме `full_bleed`, текстовую вставку. Список лежит в брифе
(`director_brief.protected_scenes`). Строгая проверка считает графику на них нарушением, авто-исправление её снимает.
Пример на проекте coatlinchan: из 164 сцен защищены 18 (cold_open 7, illustrated_moment 6, locked_frame 5).

## Как работать

### Установка / обновление

После получения новой версии из GitHub обязательно доустанови зависимости Remotion — в этапе 4 добавлены шрифты:

```bash
git pull
.venv/bin/python -m pip install -r requirements.txt
npm ci --prefix assets/remotion/paper_card
```

### Основной путь: проект VarAgent

1. Веб-интерфейс: `.venv/bin/python -m flask --app app run --host 127.0.0.1 --port 5001`, раздел
   **«VarAgent → наш Remotion по смыслу»**, путь к папке проекта → «Импортировать без подбора», затем
   «Заново подобрать моушн по речи» — приложение само вызывает Codex CLI с инструкциями
   `varagent_import.MOTION_INSTRUCTIONS` и брифом. Либо скачать «JSON для Codex» и написать план вручную (ниже).
2. Без интерфейса — тестовое окно (рекомендуется сначала проверять так):

   ```bash
   .venv/bin/python render_varagent_window.py /путь/к/проекту --start 137 --duration 36 --preview
   .venv/bin/python render_varagent_window.py /путь/к/проекту --scenes 25-28 --plan plan.json --preview
   .venv/bin/python render_varagent_window.py /путь/к/проекту --start 0 --duration 60 --passport-only
   ```

   Флаги: `--theme neutral|horror|paleo|celebrity`, `--hook`, `--profile`, `--seed`,
   `--check strict|fix|report`, `--record` (записать выпуск в память канала `output/channel_history.json`).
   Итог — `output/<имя>/` с MP4 и `window_summary.json`.

### Ручной путь (Codex пишет план сам)

1. В проекте нажать «JSON для Codex» — это `varagent_planner_input.json`: сцены, слова, бриф, пул шаблонов,
   паспорт `episode`.
2. Составить план строго по `MOTION_INSTRUCTIONS` (в `varagent_import.py`) и брифу:
   `scene_updates`, `text_cues`, `transitions`, `episode`, `still_treatments`. Паспорт `episode` вернуть без
   изменений. Шаблоны — только из `episode_pool.allowed_templates`. У каждой графики есть `energy`
   (`breather / context / emphasis / impact`) и `anchor_word`. Кадры входа анимаций не задавать — их считает код.
3. Перед записью плана свериться:
   - графики 18–28 %, воздуха ≥ 65 % (`director_brief.density`);
   - ни одной графики на сценах из `director_brief.protected_scenes`;
   - текст на экране — 2–5 опорных слов, дата, цифра или имя, не фраза диктора;
   - один модуль не чаще раза в 4 сцены; не больше двух оверлеев подряд поверх ИИ-видео;
   - `ai_still` — только `full_bleed`.
4. Загрузить план через «Загрузить новый timeline.json» или `--plan plan.json`.

### Проверка плана (`plan_rules.py`)

- `strict` — план с нарушениями отклоняется с отчётом (по умолчанию для планов с `energy`).
- `fix` — код сам снимает самые слабые нарушения (графику на защищённых сценах — первой) и применяет план.
- `report` — план применяется как есть, нарушения только в отчёте (по умолчанию для старых планов без `energy`).

Отчёт: `air_percent` и `min_air_percent`, `motion_graphics_percent`, `clean_photo_percent`, `protected`
(сцены по причинам), `violations` с правилами `module / cooldown / limit / plane / air / hook / redundancy /
protected`. При `validation_feedback` исправить ровно указанный конфликт, остальное сохранить.

### Визуальная проверка шаблонов

```bash
.venv/bin/python template_catalog.py --preview --media /путь/к/проекту --out output/catalog
.venv/bin/python template_catalog.py --preview --typography --media /путь/к/проекту --out output/typography
```

Первое — контакт-листы всех модулей, второе — лист типографики (6 кадров с испанской диакритикой).

### Тесты

```bash
.venv/bin/python -m unittest
.venv/bin/python -m unittest test_episode_stage1 test_episode_stage2 test_episode_stage3 test_episode_stage4
```

Известные падения, не связанные с этапами 1–4 (зависят от окружения): `test_music_inserts` (нативный рендер),
`test_photo_camera` (numpy), `test_presets` (`photo_pan`), `test_varagent_import` (CLI и `motion_planned`).
Любое другое падение — это регресс.

## Карта кода

| Файл | Что внутри |
|---|---|
| `varagent_import.py` | импорт VarAgent, разметка защищённых сцен, инструкции Codex, применение плана |
| `director_brief.py` | бриф для Codex: главы, энергия музыки, паузы, хук, плотность, защищённые сцены |
| `episode_style.py` | темы, стили хука, профили движения, модули, паспорт и память канала, плотность |
| `plan_rules.py` | проверка и авто-исправление плана (воздух, повторы, лимиты, защищённые сцены) |
| `protected_scenes.py` | cold_open / illustrated_moment / locked_frame |
| `still_treatment.py` | подача фото без шаблона (ai_still → только full_bleed) |
| `render_varagent_window.py` | рендер окна без интерфейса |
| `template_catalog.py` | контакт-листы модулей и лист типографики |
| `assets/remotion/paper_card/src/Fonts.jsx` | шрифты канала и их роли |
