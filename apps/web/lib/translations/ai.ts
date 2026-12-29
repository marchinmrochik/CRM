import type { Message } from './message';

// The AI helper and every reason why an AI task did not run.
export const ai: Message[] = [
  [
    'The AI settings changed, so nothing was sent. Check the choice and try again.',
    'Настройки AI изменились, поэтому ничего не отправлено. Проверьте выбор и попробуйте снова.',
    'Налаштування AI змінилися, тому нічого не надіслано. Перевірте вибір і спробуйте знову.',
  ],
  ['AI is off.', 'AI выключен.', 'AI вимкнено.'],
  [
    'AI is off for this task. You can continue by hand.',
    'AI для этой задачи выключен. Можно продолжить вручную.',
    'AI для цього завдання вимкнено. Можна продовжити вручну.',
  ],
  [
    'The AI service is not set up or did not accept the sign-in. Check its key or sign-in, then try again.',
    'AI-сервис не настроен или не принял вход. Проверьте ключ или вход и попробуйте снова.',
    'AI-сервіс не налаштовано або він не прийняв вхід. Перевірте ключ чи вхід і спробуйте знову.',
  ],
  [
    'The AI service cannot be reached. Check the internet connection and try again.',
    'AI-сервис недоступен. Проверьте подключение к интернету и попробуйте снова.',
    'AI-сервіс недоступний. Перевірте підключення до інтернету та спробуйте знову.',
  ],
  [
    'The AI usage limit is reached. Try again later or continue by hand.',
    'Лимит AI исчерпан. Попробуйте позже или продолжите вручную.',
    'Ліміт AI вичерпано. Спробуйте пізніше або продовжте вручну.',
  ],
  [
    'AI did not answer in time. Try again or continue by hand.',
    'AI не ответил вовремя. Попробуйте снова или продолжите вручную.',
    'AI не відповів вчасно. Спробуйте знову або продовжте вручну.',
  ],
  [
    'The AI answer did not pass the checks and was not used. Try again or continue by hand.',
    'Ответ AI не прошёл проверку и не использован. Попробуйте снова или продолжите вручную.',
    'Відповідь AI не пройшла перевірку й не використана. Спробуйте знову або продовжте вручну.',
  ],
  [
    'AI refused this request. You can continue by hand.',
    'AI отказался выполнить этот запрос. Можно продолжить вручную.',
    'AI відмовився виконати цей запит. Можна продовжити вручну.',
  ],
  [
    'There is too much text for one AI request. Shorten it and start again.',
    'Слишком много текста для одного запроса к AI. Сократите его и запустите снова.',
    'Забагато тексту для одного запиту до AI. Скоротіть його та запустіть знову.',
  ],
  [
    'The data saved for this AI request is no longer valid. Start it again.',
    'Данные этого запроса к AI устарели. Запустите его заново.',
    'Дані цього запиту до AI застаріли. Запустіть його знову.',
  ],
  [
    'AI could not complete this request. Try again or continue by hand.',
    'AI не смог выполнить запрос. Попробуйте снова или продолжите вручную.',
    'AI не зміг виконати запит. Спробуйте знову або продовжте вручну.',
  ],
  [
    'Background work is stopped, so AI cannot start. Restart the app or continue by hand.',
    'Фоновая работа остановлена, поэтому AI не запустится. Перезапустите приложение или продолжите вручную.',
    'Фонову роботу зупинено, тому AI не запуститься. Перезапустіть застосунок або продовжте вручну.',
  ],
  [
    'AI is working. This can take a few minutes; you can leave this page.',
    'AI работает. Это может занять несколько минут; страницу можно закрыть.',
    'AI працює. Це може тривати кілька хвилин; сторінку можна закрити.',
  ],
  [
    'The first try did not work. AI will try again in a moment.',
    'С первого раза не получилось. AI сейчас попробует ещё раз.',
    'З першого разу не вийшло. AI зараз спробує ще раз.',
  ],
  [
    'Cancelled. Nothing was changed.',
    'Отменено. Ничего не изменилось.',
    'Скасовано. Нічого не змінено.',
  ],
  [
    'The text was too long for AI: it read {sent} of {total} characters, without the middle part. Check that part yourself.',
    'Текст слишком длинный для AI: прочитано {sent} из {total} символов, без средней части. Проверьте её сами.',
    'Текст задовгий для AI: прочитано {sent} із {total} символів, без середньої частини. Перевірте її самі.',
  ],
  ['Cancel', 'Отменить', 'Скасувати'],
  ['Try with {provider}', 'Попробовать через {provider}', 'Спробувати через {provider}'],
];
