# Шаблоны Video Assembler: как устроено и как дорабатывать

Этот файл — инструкция для того, кто продолжает работу над шаблонами (человек или нейросеть).
Прочитай его целиком перед правками.

## Что это

Библиотека параметризованных сцен на Remotion. Python-сборщик вызывает `render.mjs` с заданием
(композиция, длительность, параметры, медиа) и получает MP4. Рендер идёт локально, без нейросетей.

- Точка входа и регистрация композиций: `src/index.jsx`.
- Запуск: `node render.mjs --job job.json` или `npm run render -- ФОН ФОТО ВЫХОД [вход] [кадры] [масштаб]`.
- Предпросмотр: `npm run studio`.

## Что нельзя ломать

1. ID композиций, имена экспортов, имена параметров и вариантов (`from`, `variant`, `style`, `template`).
2. Внешний вид вызова `render.mjs` и `remotion_renderer.py`.
3. Любой новый параметр необязателен и имеет безопасное значение по умолчанию.
4. Движение зависит только от номера кадра (`useCurrentFrame()`), fps и длительности. Никаких
   `Date.now()`, таймеров, `requestAnimationFrame`, `Math.random()`. Случайность — только через
   `vary(seed, n)` и `pick(seed, [...])` из `Theme.jsx`.
5. Не трогать без просьбы владельца: `AvatarScene`, `GeographicMap`, `PhotoCamera`, переходы
   (`TransitionWindow` и `src/remotion/primitives`), нижнюю плашку `lower_third_contrast`.
6. Версии `remotion` и всех `@remotion/*` должны совпадать. Новые зависимости — только при явной необходимости.

## Карта файлов

| Файл | Что внутри |
|---|---|
| `Theme.jsx` | Темы, зерно и дрожание кадра, уход из сцены, «семя» сцены для вариаций |
| `TextKit.jsx` | Общие кирпичики текста: маркер, плашка, поднимающиеся слова и строки, перенос строк |
| `Fonts.jsx` | Загрузка шрифтов (`coolvetica`, `special elite`, `libre baskerville` курсив) |
| `PaperCard.jsx` | Карточка с фото или видео, режим с подписью |
| `EditorialText.jsx` | `marker_highlight`, `question_panel_top`, `question_panel_bottom` |
| `NarrativeText.jsx` | `impact_typewriter`, `speech_words_grid`, `speech_words_overlay`, `selective_marker` |
| `TitleCard.jsx` | `title_card` — титульная заставка поверх видео |
| `FractureText.jsx` | `fracture_words` — фраза по словам, фон размывается и расходится на панели |
| `ReferenceScene.jsx` | `chapter_heading`, `date_countback`, `editorial_statement`, `paired_evidence` |
| `NextReferenceScene.jsx` | `object_pointer`, `corner_section`, `date_interval`, `bullet_panel`, `echo_statement` |
| `LateReferenceScene.jsx` | `detail_callouts`, `text_highlight_split`, `split_verdict`, `lower_third_contrast` |
| `DocumentaryScene.jsx` | `stat_callout`, `portrait_profile`, `data_comparison`, `document_focus` |
| `PhotoCarousel.jsx` | Карусель (`paper`, `editorial`, `dark`, `film`) и доска улик (`board`) |
| `HistoryTimeline.jsx` | Таймлайн: горизонтальный, вертикальный, с несколькими событиями |
| `PersonIntro.jsx` | Представление персонажа |

## Кирпичики, которые нужно переиспользовать

Не пиши своё, если есть готовое.

Из `TextKit.jsx`:
- `EASE_OUT` — появление (быстро вошло, мягко остановилось). `EASE_PEN` — движение пера или маркера.
- `MarkerStroke` — мазок маркера. `tone="marker"` (цвет выделителя) или `tone="accent"` (акцент темы).
- `Marked` — выделенная фраза. `variant`: `color`, `dim`, `grow` (без фигур) или `highlight`, `double`, `underline`, `circle`, `strike`.
  Для текста на видео цвет выделения — `theme.accentText`.
- `LabelBar` — бумажная плашка: раскрывается шторкой, текст поднимается внутри.
- `RisingWords`, `RisingLines` — слова и строки, поднимающиеся из-под маски.
- `fitLines(text, size, maxWidth, maxLines)` — перенос на ровные строки, уменьшение только если не влезло.
- `measureText`, `breakLines`, `strokeProgress` (делит один прогресс между несколькими мазками).
- `PRINT_SHADOW` — тень фотоотпечатка.

Из `Theme.jsx`:
- `useTheme()` — цвета темы. Никогда не пиши красный, жёлтый или цвет бумаги числом: бери
  `theme.accent`, `theme.accentInk`, `theme.marker`, `theme.markerInk`, `theme.paper`,
  `theme.surface`, `theme.surfaceInk`, `theme.block`.
- `Exit` — обёртка для блока, который должен уйти в конце сцены. `useExit()` — прогресс ухода 0→1.
- `useSeed()`, `vary(seed, n)`, `pick(seed, [...], n)` — вариации без случайности.
- `withStage(Component)` — подключает тему, уход и плёночный слой; применяется в `index.jsx`.

## Правила стиля движения

- Появление: `EASE_OUT`. Уход: ускорение (`t*t*t`), короче появления.
- Прозрачность доходит до 1 раньше, чем заканчивается движение. Долгий общий fade выглядит дёшево.
- Текст не «прилетает через весь экран». Он поднимается из-под маски на высоту строки или раскрывается шторкой.
- Группа элементов появляется по очереди со сдвигом 2–4 кадра, а не одновременно.
- Без свечений (`text-shadow: 0 0 Npx цвет`). Тень только тёмная, для читаемости.
- Скругления маленькие (2–12 px). Большие радиусы выглядят как интерфейс приложения.
- Ничто не стоит абсолютно неподвижно: медленный наезд 2–5 % за сцену.
- Тень — отдельно от объекта и зависит от высоты: чем выше, тем дальше и мягче.
- Длинный текст сначала переносится (`fitLines`), потом уменьшается.
- Длительности в кадрах умножай на `tempo = fps / 30`, размеры — на `k = width / 1920`.
- Проверяй короткую (3 с) и длинную (12 с) сцену: скорость движения не должна зависеть от длительности.

## Параметры, добавленные при доработке (все необязательные)

Общие:
- `theme`: `neutral` (по умолчанию), `horror`, `paleo`, `celebrity`. Верхним полем в пропсах или в `motionParams`.
- `exit_frames` в `motionParams` или `exitFrames` верхним полем — сколько кадров в конце отдать на уход.
- `seed` — число; фиксирует вариации сцены. По умолчанию считается из содержимого сцены.

PaperCard (`motionParams`):
- `caption_title`, `caption_text` — включают режим с подписью. `caption_start`, `caption_side`, `caption_color`.
- `tape`: `none`, `top`, `corner`. `rest_angle`, `card_scale`, `camera_drift`, `motion_blur`.

Текстовые вставки (`cue.params`):
- `marker_style`: тихие стили `color` (слова берут акцентный цвет), `dim` (остальное гаснет), `grow` (слова растут и плотнеют) —
  из них шаблон выбирает сам, если стиль не задан. По явному запросу: `highlight`, `double`, `underline`, `circle`, `strike`;
  для `marker_highlight` ещё `bracket`. Заливку маркером в автоматический выбор не возвращать: владелец её не хочет.
- Новый шаблон `title_card`: `cue.text` — главное слово, `cue.params.lines` — мелкие строки над ним,
  `lines_start`, `word_start`, `type_frames`, `font_size`.

- Новый шаблон `fracture_words`: `cue.text` — фраза; `cue.speech_words` — тайминги слов (без них слова идут равномерно);
  `highlight_ranges` — диапазоны ключевых слов `[[от, до], ...]`; `marker_style`: `color`, `dim`, `grow`; `parts` — число панелей 3–6;
  `font_size`, `word_start`, `word_step`. Шаблон сам рисует копии исходного видео, поэтому работает только внутри `TextScene`.

`chapter_heading`: `number` (крупная цифра за текстом; по умолчанию первая цифра из текста), `reveal`: `words` или `letters`.

`stat_callout`: `side`: `left` или `right`; `number_style`: `count`, `typewriter`, `rise`; `number_exit_frames`.

HistoryTimeline: `layout: 'vertical'`; `events: [{year, label}, ...]` — несколько событий на одной шкале.

## Как добавить новую тему

В `Theme.jsx` добавь блок в `THEMES` по образцу существующих. Все поля обязательны.
Проверь на четырёх сценах: карточка с подписью, маркер, цитата, таймлайн.
`accentInk` и `markerInk` — цвет текста поверх акцента и маркера; следи за контрастом.

## Как добавить вариант в существующий шаблон

1. Добавь необязательный параметр с именем варианта.
2. Если параметр не задан, выбирай через `pick(seed, [...])`, чтобы сцены не повторялись.
3. Вариант, который меняет смысл (например, зачёркивание), в автоматический выбор не включай.
4. Отрендерь каждый вариант и посмотри кадры.

## Как добавить новый шаблон

1. Новый файл в `src/`. Используй кирпичики и тему.
2. Зарегистрируй: текстовый шаблон — в `V2.jsx` (`TextCue`), сцену — в соответствующем списке
   компонентов (`ReferenceScene.jsx`) или новой композицией в `index.jsx` (тогда добавь её ID в список в `render.mjs`).
3. Оберни уходящие блоки в `Exit`.
4. Допиши параметры в этот файл.

## Как проверять

Код без рендера не считается готовым.

1. Составь `job.json`:
   `{"composition": "...", "output": "/путь/out.mp4", "frames": 120, "width": 1920, "height": 1080, "props": {...}, "media": {"picture": "/путь/фото.jpg", "background": "/путь/фон.jpg"}}`
2. `node render.mjs --job job.json`
3. Вырежи кадры и посмотри глазами: первый кадр, середину появления, покой, последний кадр.
   `ffmpeg -i out.mp4 -vf "select='eq(n\,0)+eq(n\,12)+eq(n\,40)+eq(n\,119)',scale=640:-1,tile=4x1" -vsync 0 -frames:v 1 sheet.jpg`
4. Проверь на светлом и тёмном фоне, на горизонтальном и вертикальном фото, на коротком и длинном тексте.

Частые ошибки, которые видны только на кадрах:
- Два слоя в одной 3D-плоскости пересекаются и режут друг друга полосой — разнеси их по `translateZ`.
- `filter` или `opacity < 1` на родителе делает 3D-потомков плоскими.
- Размытие движения захватывает текст рядом — выноси текст в отдельный слой.
- Хуки React вызываются после условного `return` — все хуки должны стоять в начале компонента.

## Известные ограничения

- `title_card` и `fracture_words` доступны через `text_cues` от двух секунд. Звук мазка для
  `marker_highlight` и `selective_marker` включается только у рисуемых вариантов.
- В `history_timeline` можно передать `params.layout` или `params.events` (2–6 событий разных лет).
- `TextScene` получает от темы только цвета: зерно и обработка картинки поверх видео не накладываются.
- Карусель при рендере кусками (`frameOffset`): `exitFrames` передавать только в последний кусок.
- Тема `horror` заметно увеличивает размер файла и время рендера из-за зерна.
