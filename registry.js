// Single list of commands: drives .menu, .اوامر and permissions. ready:false => hidden from menus (not built or not verified).
// scope: 'public' (anyone on the main bot), 'owner' (his own messages only). grantable: the owner may hand it out with .سماح.
const R = [];
const add = (cat, scope, name, desc, o = {}) => R.push({ cat, scope, name, desc, aliases: o.aliases || [], needs: o.needs || '', ready: o.ready !== false, grantable: !!o.grantable, usage: o.usage || '.' + name });
// games
[['اكس', 'إكس أو ضدي', '.اكس  ثم  .اكس 5'], ['سلوت', 'لفة حظ', '.سلوت'], ['دينو', 'اجري وتفادى', '.دينو  ثم  .دينو نط'], ['طائر', 'عدّي من الفتحة', '.طائر  ثم  .طائر 3'], ['سونيك', 'حلقات وفخاخ', '.سونيك  ثم  .سونيك 2'], ['بيانو', 'كرر النغمات', '.بيانو  ثم  .بيانو 2 4 1'], ['كويز', 'سؤال وإجابة', '.كويز  ثم  .كويز 2'], ['شطرنج', 'ضد الكمبيوتر', '.شطرنج'], ['بنج', 'بنج بونج', '.بنج'], ['اركيد', 'سباق سيارات', '.اركيد']].forEach(([n, d, u]) => add('games', 'public', n, d, { usage: u }));
add('games', 'public', 'العاب', 'قايمة الألعاب', { aliases: ['ألعاب'] });
add('games', 'public', 'تحدي', 'تحدي بالقرعة'); add('games', 'public', 'سؤال', 'سؤال يفتح نقاش');
add('games', 'public', 'خمن', 'خمن الرقم', { usage: '.خمن  ثم  .خمن 7' });
add('games', 'public', 'نقاطي', 'نقاطك'); add('games', 'public', 'متصدرين', 'ترتيب المتصدرين');
// basic
add('basic', 'owner', 'بوت', 'سلام', { grantable: true }); add('basic', 'owner', 'اوامر', 'القايمة', { grantable: true, aliases: ['أوامر'] });
add('basic', 'owner', 'هزار', 'إفيه', { grantable: true }); add('basic', 'owner', 'اختار', 'اختار', { grantable: true, usage: '.اختار شاي ولا قهوة' });
add('basic', 'owner', 'المطور', 'المطور', { grantable: true }); add('basic', 'owner', 'بروفايل', 'صورة البروفايل', { grantable: true }); add('basic', 'owner', 'عرض', 'عرض مرة واحدة (تجريبي)', { grantable: true });
add('basic', 'owner', 'وقت', 'الوقت بتوقيت القاهرة', { grantable: true }); add('basic', 'owner', 'تاريخ', 'تاريخ النهارده', { grantable: true });
add('basic', 'owner', 'طقس', 'طقس مدينة', { grantable: true, usage: '.طقس القاهرة' });
// group
[['طرد', 'اطرد حد'], ['اضافة', 'ضيف رقم'], ['ترقية', 'خلّيه أدمن'], ['تنزيل', 'شيل الأدمن'], ['قفل', 'قفل الجروب'], ['فتح', 'افتح الجروب'], ['تاج', 'منشن للكل'], ['لينك', 'لينك الجروب'], ['حذف', 'امسح رسالة'], ['اسم', 'غيّر الاسم'], ['وصف', 'غيّر الوصف'], ['تحذير', 'حذّر حد'], ['كتم', 'كتم/إلغاء كتم']].forEach(([n, d]) => add('group', 'owner', n, d));
// security
add('security', 'owner', 'تفعيل', 'شغّل ميزة', { usage: '.تفعيل رابط | سبام | فلود | كلمات | ترحيب | وداع | اشراف | صامتين | منشن [دقايق] | حماية' });
add('security', 'owner', 'تعطيل', 'اقفل ميزة', { usage: '.تعطيل رابط | سبام | فلود | كلمات | ترحيب | وداع | اشراف | صامتين | منشن | حماية' });
add('security', 'owner', 'منشن', 'منشن للي ماعملوش ريأكت على رسالة (رد عليها بـ .منشن)');
add('control', 'owner', 'مالك', 'إدارة المالكين (للأساسي بس)', { aliases: ['اضف_مالك', 'شيل_مالك', 'المالكين'], usage: '.اضف_مالك 01012345678  |  .شيل_مالك 01012345678  |  .المالكين' });
add('security', 'owner', 'الصامتين', 'مين ساكت 7 أيام في الجروب');
add('security', 'owner', 'نبه_الصامتين', 'منشن تحذير للصامتين');
add('security', 'owner', 'اعتماد_الصامتين', 'ابدأ تنبيه الصامتين تلقائي');
add('security', 'owner', 'طرد_الصامتين', 'اطرد اللي اتنبه وفضل ساكت');
add('security', 'owner', 'كلمات', 'الكلمات الممنوعة', { usage: '.كلمات اضف كلمة | حذف كلمة | قائمة' });
add('security', 'owner', 'ترحيب', 'نص الترحيب', { usage: '.ترحيب أهلا {name} في {group}' }); add('security', 'owner', 'وداع', 'نص الوداع', { usage: '.وداع مع السلامة {name}' });
// automation
add('automation', 'owner', 'تذكير', 'ذكرني', { usage: '.تذكير 30د اشرب مياه | .تذكير 21:30 ذاكر' });
add('automation', 'owner', 'جدولة', 'رسالة مجدولة للشات ده', { usage: '.جدولة 10د النص | .جدولة بكرة 09:00 النص' });
add('automation', 'owner', 'ردود', 'ردود تلقائية', { usage: '.ردود اضف كلمة | الرد  /  .ردود قائمة  /  .ردود حذف 2' });
add('automation', 'owner', 'تلقائي', 'تشغيل الردود في الشات', { usage: '.تلقائي تشغيل | ايقاف' });
add('automation', 'owner', 'مهام', 'المهام', { usage: '.مهام اضف نص | قائمة | تم 2 | حذف 2' });
add('automation', 'owner', 'تنبيهات', 'التذكيرات المنتظرة', { usage: '.تنبيهات  /  .تنبيهات الغاء 3' });
// media
add('media', 'owner', 'ملصق', 'صورة لملصق', { usage: 'رد على صورة بـ .ملصق' });
add('media', 'owner', 'صورة', 'ملصق لصورة', { usage: 'رد على ملصق بـ .صورة' });
add('media', 'owner', 'ضغط', 'صغّر حجم صورة', { usage: 'رد على صورة بـ .ضغط' });
// AI assistant: hidden from menus until an AI key is configured (flag 'ai')
const AI = { needs: 'ai' };
add('ai', 'owner', 'ai', 'اسأل الذكاء الاصطناعي', { ...AI, usage: '.ai سؤالك  (أو رد على رسالة بـ .ai)' });
add('ai', 'owner', 'اسأل', 'اسأل الذكاء الاصطناعي', { ...AI, usage: '.اسأل سؤالك' });
add('ai', 'owner', 'لخص', 'لخّص نص أو ملف', { ...AI, usage: 'رد على رسالة أو ملف PDF بـ .لخص' });
add('ai', 'owner', 'ترجم', 'ترجمة', { ...AI, usage: '.ترجم نص  /  .ترجم en نص  /  رد على رسالة بـ .ترجم' });
add('ai', 'owner', 'صحح', 'تصحيح لغوي', { ...AI, usage: '.صحح نص  /  رد على رسالة بـ .صحح' });
add('ai', 'owner', 'كود', 'مساعد برمجة', { ...AI, usage: '.كود سؤال برمجي' });
add('ai', 'owner', 'حلل', 'تحليل صورة أو PDF', { ...AI, usage: 'رد على صورة أو PDF بـ .حلل وسؤالك' });
add('ai', 'owner', 'شخصية', 'شخصية الذكاء الاصطناعي', { ...AI, usage: '.شخصية صاحب | مبرمج | مدرس | رسمي | مخصص نص' });
add('ai', 'owner', 'ذاكرة', 'ذاكرة المحادثة (اختيارية)', { ...AI, usage: '.ذاكرة تشغيل | ايقاف | مسح | عرض' });
add('ai', 'owner', 'نموذج', 'اختيار المزوّد والموديل', { ...AI, usage: '.نموذج  /  .نموذج gemini  /  .نموذج groq' });
add('ai', 'owner', 'تخيل', 'توليد صور (غير متاح)', { ready: false });
// system / control / install
add('system', 'owner', 'نسخة', 'نسخة احتياطية من إعداداتك'); add('system', 'owner', 'استرجاع', 'استرجاع نسخة احتياطية', { usage: 'رد على ملف النسخة بـ .استرجاع تأكيد' });
add('system', 'owner', 'حالة', 'حالة البوت'); add('system', 'owner', 'احصائيات', 'احصائيات'); add('system', 'owner', 'اعدادات', 'إعدادات الشات ده'); add('system', 'owner', 'السجل', 'آخر العمليات الحساسة');
add('system', 'owner', 'اعادة_تشغيل', 'إعادة تشغيل (متوقفة لحد ما اتأكد إن الاستضافة بترجّعه)', { ready: false });
add('basic', 'public', 'قسم', 'أقسام القايمة', { aliases: ['اقسام', 'أقسام'], usage: '.قسم 1' }); add('control', 'owner', 'شكل_القائمة', 'قديم أو جديد', { usage: '.شكل_القائمة قديم' }); add('control', 'owner', 'menu', 'المنيو', { aliases: ['منيو'], grantable: true }); add('control', 'owner', 'سماح', 'ادّي صلاحية'); add('control', 'owner', 'منع', 'شيل صلاحية'); add('control', 'owner', 'صلاحيات', 'الصلاحيات');
add('install', 'owner', 'تنصيب', 'نسخة ألعاب لصاحبك'); add('install', 'owner', 'الغاء', 'امسح نسخة'); add('install', 'owner', 'قائمة', 'النسخ المركّبة');

const norm = (s) => String(s || '').replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/^\./, '').trim().toLowerCase();
const byName = new Map(); R.forEach((c) => [c.name, ...c.aliases].forEach((n) => byName.set(norm(n), c)));
const find = (n) => byName.get(norm(n)) || null;
const flags = new Set();
const isReady = (c) => c.ready && (!c.needs || flags.has(c.needs));
module.exports = { REGISTRY: R, find, norm, ready: () => R.filter(isReady), isReady, setFlag: (f, on = true) => (on ? flags.add(f) : flags.delete(f)), hasFlag: (f) => flags.has(f) };
