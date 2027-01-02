import type { Message } from './message';

// The AI helper and every reason why an AI task did not run.
export const ai: Message[] = [
  [
    'The AI settings changed, so nothing was sent. Check the choice and try again.',
    'Настройки ИИ изменились, поэтому ничего не отправлено. Проверьте выбор и попробуйте снова.',
  ],
  ['AI is off.', 'ИИ выключен.'],
  [
    'AI is off for this task. You can continue by hand.',
    'ИИ для этой задачи выключен. Можно продолжить вручную.',
  ],
  [
    'The AI service is not set up or did not accept the sign-in. Check its key or sign-in, then try again.',
    'ИИ-сервис не настроен или не принял вход. Проверьте ключ или вход и попробуйте снова.',
  ],
  [
    'The AI service cannot be reached. Check the internet connection and try again.',
    'ИИ-сервис недоступен. Проверьте подключение к интернету и попробуйте снова.',
  ],
  [
    'The AI usage limit is reached. Try again later or continue by hand.',
    'Лимит ИИ исчерпан. Попробуйте позже или продолжите вручную.',
  ],
  [
    'AI did not answer in time. Try again or continue by hand.',
    'ИИ не ответил вовремя. Попробуйте снова или продолжите вручную.',
  ],
  [
    'The AI answer did not pass the checks and was not used. Try again or continue by hand.',
    'Ответ ИИ не прошёл проверку и не использован. Попробуйте снова или продолжите вручную.',
  ],
  [
    'AI refused this request. You can continue by hand.',
    'ИИ отказался выполнить этот запрос. Можно продолжить вручную.',
  ],
  [
    'There is too much text for one AI request. Shorten it and start again.',
    'Слишком много текста для одного запроса к ИИ. Сократите его и запустите снова.',
  ],
  [
    'The data saved for this AI request is no longer valid. Start it again.',
    'Данные этого запроса к ИИ устарели. Запустите его заново.',
  ],
  [
    'AI could not complete this request. Try again or continue by hand.',
    'ИИ не смог выполнить запрос. Попробуйте снова или продолжите вручную.',
  ],
  [
    'Background work is stopped, so AI cannot start. Restart the app or continue by hand.',
    'Фоновая работа остановлена, поэтому ИИ не запустится. Перезапустите приложение или продолжите вручную.',
  ],
  [
    'AI is working. This can take a few minutes; you can leave this page.',
    'ИИ работает. Это может занять несколько минут; страницу можно закрыть.',
  ],
  [
    'The first try did not work. AI will try again in a moment.',
    'С первого раза не получилось. ИИ сейчас попробует ещё раз.',
  ],
  ['Cancelled. Nothing was changed.', 'Отменено. Ничего не изменилось.'],
  [
    'The text was too long for AI: it read {sent} of {total} characters, without the middle part. Check that part yourself.',
    'Текст слишком длинный для ИИ: прочитано {sent} из {total} символов, без средней части. Проверьте её сами.',
  ],
  ['Try with {provider}', 'Попробовать через {provider}'],
  ['AI', 'ИИ'],
  [
    'Choose who does the AI work. Everything in the app also works without it.',
    'Выберите, кто выполняет работу ИИ. Всё в приложении работает и без него.',
  ],
  ['Loading settings…', 'Загружаю настройки…'],
  [
    'Background work is stopped, so the state of AI is unknown. Restart the app.',
    'Фоновая работа остановлена, поэтому состояние ИИ неизвестно. Перезапустите приложение.',
  ],
  ['Providers', 'Провайдеры'],
  ['Ready', 'Готов'],
  ['Choose a model', 'Выберите модель'],
  ['No key', 'Нет ключа'],
  ['Checking', 'Проверяется'],
  ['Not installed', 'Не установлен'],
  ['Not signed in', 'Нет входа'],
  ['Version does not fit', 'Версия не подходит'],
  ['Not safe to use', 'Небезопасно использовать'],
  [
    'Open PowerShell, run this command and then press Check connection:',
    'Откройте PowerShell, выполните эту команду и нажмите «Проверить подключение»:',
  ],
  [
    'Open PowerShell, run this command, sign in in the browser and then press Check connection:',
    'Откройте PowerShell, выполните эту команду, войдите в браузере и нажмите «Проверить подключение»:',
  ],
  [
    'The installed version does not work with this app. Update it and then press Check connection:',
    'Установленная версия не работает с этим приложением. Обновите её и нажмите «Проверить подключение»:',
  ],
  [
    'The installed version gives AI tools that can read files on this computer, and they cannot be turned off. It is not used. Update it or choose another provider:',
    'Установленная версия даёт ИИ инструменты, которые могут читать файлы на этом компьютере, и отключить их нельзя. Она не используется. Обновите её или выберите другого провайдера:',
  ],
  [
    'Write the key into the file .env in the folder of the app as OPENAI_API_KEY and restart the app. Keys are never entered or shown here.',
    'Запишите ключ в файл .env в папке приложения как OPENAI_API_KEY и перезапустите приложение. Здесь ключи не вводятся и не показываются.',
  ],
  [
    'Write the name of a model next to this provider below.',
    'Укажите название модели рядом с этим провайдером ниже.',
  ],
  [
    'Uses your Claude subscription and its limits. Requests go to Anthropic.',
    'Работает по вашей подписке Claude и её лимитам. Запросы уходят в Anthropic.',
  ],
  [
    'Uses your ChatGPT subscription and its limits. Requests go to OpenAI.',
    'Работает по вашей подписке ChatGPT и её лимитам. Запросы уходят в OpenAI.',
  ],
  [
    'Uses an API key; every request is paid. Requests go to OpenAI.',
    'Работает по API-ключу, каждый запрос платный. Запросы уходят в OpenAI.',
  ],
  ['Checking the connection…', 'Проверяю подключение…'],
  ['The connection worked: {date}', 'Подключение работало: {date}'],
  ['Last check: {date}', 'Последняя проверка: {date}'],
  ['Check connection', 'Проверить подключение'],
  ['Check connection: {name}', 'Проверить подключение: {name}'],
  [
    'The check sends one very short request without your data.',
    'Проверка отправляет один очень короткий запрос без ваших данных.',
  ],
  ['What is sent', 'Что отправляется'],
  [
    'Only the text that one task needs, for example a vacancy, confirmed facts of your profile or your answer to a question. It goes to the provider of the task over the internet.',
    'Только текст, нужный одной задаче: например, вакансия, подтверждённые факты профиля или ваш ответ на вопрос. Он уходит провайдеру этой задачи через интернет.',
  ],
  [
    'Never sent: your name, email, phone, address, personal links, other applications and notes. Contacts inside a text are replaced before sending.',
    'Никогда не отправляются: имя, почта, телефон, адрес, личные ссылки, другие отклики и заметки. Контакты внутри текста заменяются перед отправкой.',
  ],
  ['Who does the work', 'Кто выполняет работу'],
  [
    'A part of the saved choice no longer fits, so those tasks are off. Check and save.',
    'Часть сохранённого выбора больше не подходит, поэтому эти задачи выключены. Проверьте и сохраните.',
  ],
  [
    'Nothing is chosen here yet. The configuration file says: {name}.',
    'Здесь пока ничего не выбрано. В файле настроек указано: {name}.',
  ],
  ['No AI', 'Без ИИ'],
  ['All tasks', 'Все задачи'],
  ['When the first provider cannot answer', 'Если первый провайдер не может ответить'],
  ['Ask me before using the second one', 'Спросить меня перед использованием второго'],
  ['Use the second one at once', 'Сразу использовать второго'],
  ['Different choice for some tasks: {count}', 'Другой выбор для отдельных задач: {count}'],
  ['Same as for all tasks', 'Как для всех задач'],
  ['Provider', 'Провайдер'],
  ['Second provider', 'Второй провайдер'],
  ['None', 'Нет'],
  ['Model (empty: the usual one)', 'Модель (пусто: обычная)'],
  ['Save AI settings', 'Сохранить настройки ИИ'],
  ['Check of an AI connection', 'Проверка подключения ИИ'],
  [
    'The usage limit is reached. AI will try again by itself: {date}. {manual}',
    'Лимит исчерпан. ИИ попробует снова сам: {date}. {manual}',
  ],
  ['Repeat by itself when the limit opens', 'Повторить само, когда лимит откроется'],
  [
    'Only a run that met the usage limit can wait for it.',
    'Ждать лимита может только запрос, который в него упёрся.',
  ],
];
