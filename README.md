# 𝑱𝑶𝑶 𝑩𝑶𝑻

Personal WhatsApp bot for one owner (Baileys). Replies in friendly Egyptian Arabic. No secrets are stored in this repo: configuration comes from environment variables (see index.js).

## Who can do what
- **Owner** (his own number, his own messages): everything.
- **Everyone else**: the games only. The owner can grant or revoke per number and per command: `.سماح` `.منع` `.صلاحيات`.
- **Friend copies** (`.تنصيب`, max 30): games only. No owner powers, no admin, no install commands.
- Owner-only and never grantable: install, grant, group admin, AI, backup. Crash/attack/mass-DM commands do not exist and will not be added.

## Commands
Type `.menu` for the menu (image cards, numbered text fallback). `.اوامر` lists the same from one registry (`registry.js`), so the menu never shows a command that is not ready.
- Games (everyone), all in plain chat text and emoji (no buttons or special message types): .اكس .سلوت .دينو .طائر .سونيك .بيانو .كويز .العاب .تحدي .سؤال .خمن .نقاطي .متصدرين
- Basic: .بوت .اوامر .هزار .اختار .المطور .بروفايل .عرض .وقت .تاريخ .طقس
- Group (owner, bot must be admin): .طرد .اضافة .ترقية .تنزيل .قفل .فتح .تاج .لينك .حذف .اسم .وصف .تحذير .كتم
- Protection: .تفعيل/.تعطيل (رابط سبام فلود كلمات ترحيب وداع حماية) .كلمات .ترحيب .وداع
- Automation: .تذكير .جدولة .ردود .تلقائي .مهام .تنبيهات (Cairo time)
- Media: .ملصق .صورة .ضغط
- System: .حالة .احصائيات .اعدادات .السجل .نسخة .استرجاع
- AI (hidden until a key is set): .ai/.اسأل .لخص .ترجم .صحح .كود .حلل .شخصية .ذاكرة .نموذج

## AI
Set `GEMINI_API_KEY` (free key from Google AI Studio) and/or `GROQ_API_KEY`. With no key the AI commands are hidden and do nothing. Limits: about 10 calls a minute, replies are chunked, images/PDF up to 5 MB (Gemini only). Free-tier quotas are Google's/Groq's. Text you send to the AI goes to that provider. Memory is off by default and per chat (`.ذاكرة تشغيل`, keeps the last 10 exchanges, `.ذاكرة مسح`). There is no image generation and no auto-reply to normal chat.

## Environment
Required: `DATABASE_URL` (Postgres, stores the session and settings), `PGSSL`, `PAIR_NUMBER` (digits, for pairing), `RESET_TOKEN`.
Optional: `OWNER_NUMBER` (digits; a second owner number, e.g. the owner's main number when the bot runs on another number. Messages from it are treated as owner messages; unset = owner is the bot account only), `GAMES_MODE` (chat), `MENU_BANNER`, `MENU_LINK`, `MAX_FRIENDS`, `MEM_LIMIT_MB`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `AI_MODEL`, `GROQ_MODEL`.
Never commit these. Set them in the host's settings.

## Run
`npm ci && npm test && npm start` (Node 20+). First start without a linked session and with `PAIR_NUMBER` set prints a pairing code in the logs; enter it in WhatsApp > Linked devices > Link with phone number. The code lasts about 2 minutes.

## Deploy (Hostless)
Push to `main`; the host builds from Git (about 3-7 minutes) and each push redeploys. Push the root files last. Check the logs for `connection open`.

## Backup / restore
`.نسخة` sends `joo-bot-backup.json` to your own chat: replies, reminders, tasks, points, per-chat settings. It never contains the WhatsApp session, auth keys, DB URL or API keys. To restore, reply to the file with `.استرجاع تأكيد` (replaces current settings). The session itself lives in Postgres; to start over, set a new `RESET_TOKEN`.

## Layout
`index.js` sessions and dispatch · `registry.js` command list · `access.js` permissions · `aicmds.js`/`ai.js` AI + backup · `ownercmds.js` owner commands · `groupadmin.js` · `inbound.js` protection/welcome · `games*.js` · `menu*.js` · `store.js` settings · `scheduler.js` reminders · `dbauth.js` session store.

## Limitations
- Only tested offline (logic tests). Live behaviour of WhatsApp features must be checked after pairing.
- Interactive buttons and view-once media are not relied on.
- WhatsApp can limit or ban numbers that behave like bots; the bot stays low-volume and has no bulk sending.
- `.اعادة_تشغيل` is hidden until restart behaviour on the host is verified.
