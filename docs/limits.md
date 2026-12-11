# Лимиты нашей конфигурации

Составлено 12.12.2026 по документации Supabase и Vercel. Цифры могут меняться, поэтому каждая строка со ссылкой; перед запуском сверяйтесь с панелью.

Наша конфигурация: Next.js на **Vercel Hobby**, база и вход на **Supabase Free**. Браузер и сервер сайта обращаются к Supabase по HTTPS (PostgREST и Auth), а не напрямую к базе. Вход: Google и письмо. SMS-провайдер SMSC используется только в блоке телефона.

| Лимит | Значение | Касается основного сценария? | Источник |
|---|---|---|---|
| **Письма для входа (встроенная почта Supabase)** | 2 письма в час на весь проект, на любом тарифе; с собственной почтой (SMTP) 30 в час | **Да.** Каждый новый человек, входящий «по письму», тратит одно. Мы уже упирались 30.11 и 11.12 | [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits) |
| Обновление токена входа | 1800 запросов в час, пачками до 30 | Да: каждая страница проверяет сессию | [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits) |
| Соединения с базой | Free (Nano): 60 соединений, 200 клиентов пулера, размер пула по умолчанию 15 | Косвенно: PostgREST держит пул | [Compute and Disk](https://supabase.com/docs/guides/platform/compute-and-disk) |
| **Пауза проекта** | Free-проект приостанавливается через неделю без обращений | **Да.** Случилось 11.12.2026 | [Pricing](https://supabase.com/pricing) |
| Размер базы | 500 МБ | Нет, у нас килобайты | [Pricing](https://supabase.com/pricing) |
| Вызовы функций Vercel | Hobby: первый 1 000 000 в месяц | Да: каждая страница и `/api/health` | [Hobby plan](https://vercel.com/docs/plans/hobby) |
| Длительность функции | Hobby с Fluid: до 300 с (старые проекты до апреля 2025: до 60 с) | Нет, запросы короткие | [Functions limits](https://vercel.com/docs/functions/limitations) |
| Параллельность функций | Растёт автоматически, жёсткого числа для Hobby в документации нет | Да: именно это проверяет нагрузочный тест | [Functions limits](https://vercel.com/docs/functions/limitations) |
| Трафик | Hobby: 100 ГБ быстрой передачи данных | Нет | [Hobby plan](https://vercel.com/docs/plans/hobby) |
| Защита превью | Превью закрыты входом Vercel; для скриптов есть заголовок `x-vercel-protection-bypass` с секретом | Да для нагрузочного теста | [Bypass for automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) |
| Внешняя частота: SMSC (SMS), Google (вход) | Ограничения провайдеров | Только телефон; вход Google на нашем объёме не упрётся | не проверено, в сценарии не участвуют |

Важно для нагрузочного теста: превью и рабочий сайт используют **одну базу и один проект Supabase**, поэтому тест под нагрузкой нагружает и их общие лимиты (Auth, пул). Запускать только тогда, когда живых пользователей нет.
