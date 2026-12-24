"""What an entry of Ramzi's dictionary says in its fixed words: which older book or survey names the village, under
which name, in which province; what the village was a part of before it stood alone; and to which markaz it was moved.

`read_entry(paragraphs, heading)` takes the paragraphs of one entry, each a list of [page, text of a line], and gives

    {"mentions": [{"w": "ibn-mammati", "ah": 588, "name": "...", "unit": "sharqiyya", "p": 162, "how": ...}],
     "original": {"name", "p", "found": true when Ramzi says that his research led him to it},
     "origin":   {"of": "...", "ah" or "ce": year, "p"},
     "made":     {"ce" or "ah": year, "p"}           made a village by a decision,
     "moves":    [{"from": markaz, "to": markaz, "ce": year, "p"}]}

A name or a province that the words do not give is left out. Nothing here looks at the meaning of a sentence: a
sentence that the patterns do not know gives nothing.
"""
from __future__ import annotations

import re

from ramzi import key, plain, ratio, similar

# ------------------------------------------------------------------------------------------------ the witnesses
# id, pattern on the text of `clean`. The order matters: the longer title first.
W = [
    ('ibn-duqmaq-qawanin', r'(?:الانتصار )?وقوانين (?:الدواوين|الد\w+)(?! لابن مماتى)'),
    ('ibn-mammati', r'[قف]وانين (?:الدواوين ل)?ابن مماتى|ق ا م\b'),
    ('mushtarak-irshad', r'مشترك تحفة الارشاد'),
    ('irshad', r'تحفة الارشاد|ن م د\b'),          # "ن م د": the copy of the same book in the Institute of Damietta (part 2, p. 56)
    ('tuhfa', r'(?:كتاب )?التحفة(?: السنية)?'),
    ('ibn-duqmaq', r'(?:كتاب )?الانتصار(?: لابن دقماق)?'),
    ('yaqut-mushtarak', r'(?:كتاب )?المشترك(?: وضعا)?(?: لياقوت)?'),
    ('yaqut-mujam', r'معجم البلدان(?: لياقوت)?'),
    ('idrisi', r'ن?زهة المشتاق(?: للادريسى)?'),
    ('ibn-hawqal', r'(?:كتاب )?(?:المسالك|المسالك والممالك) لابن حوقل'),
    ('ibn-khurradadhbih', r'(?:كتاب )?(?:المسالك|المسالك والممالك) لابن خرداذب[ةه]'),
    ('yaqubi', r'(?:كتاب )?البلدان لليعقوبى'),
    ('muqaddasi', r'(?:كتاب )?احسن التقاسيم(?: للمقدسى)?'),
    ('qudama', r'كتاب قدامه'),
    ('fayyum', r'(?:كتاب )?تاريخ الفيوم(?: وبلاده)?'),
    ('subh', r'(?:كتاب )?صبح الاعشى'),
    ('maqrizi', r'(?:كتاب )?الخطط المقريزية|(?:ذكرها )?المقريزى فى خططه'),
    ('mabahij', r'(?:كتاب )?مباهج الفكر'),
    ('waqf', r'(?:كتاب|حجة|كتب) (?:وقف|اوقاف) [^.:،]{3,60}?سنة (?P<y0>\d{3,4})'),
    ('tarabi', r'تربيع سنة (?P<y1>9\d\d)'),
    ('muqataat', r'دفتر المقاطعات(?: ?\( ?(?:اى )?الالتزامات ?\))?(?: المحرر)?(?: فى)?(?: سنة (?P<y2>1\d{3}))?'),
    ('ruznama', r'دفاتر الروزنامة(?: القديمة)?'),
    ('dalil', r'دليل سنة (?P<y3>12\d\d)'),
    ('wasf', r'(?:كتاب )?وصف مصر|خريطة الحملة(?: الفرنسية)?'),
    ('taj', r'تاج العروس'),
    ('tari', r'تاريع سنة (?P<y4>1[12]\d\d)'),
    ('khitat', r'الخطط التوفيقية'),
    ('table', r'جدول سنة (?P<y5>18\d\d)'),
    ('kashshaf', r'الكشاف'),
    # Other books and other years: what they say must not be given to the book before them. They are not witnesses here.
    ('other', r'قوانين الدواوين|(?:كتاب )?(?:النجوم الزاهرة|الطالع السعيد|نخبة الدهر|جنى الأزهار|تقويم البلدان|حسن المحاضرة|الضوء اللامع|السلوك|البيان والإعراب|أخبار مصر|تاريخ مصر)|'
              r'المصادر القبطية|كتاب (?:الخطط )?ل?القضاعى|كشف الأ[سب]\w+|جغرافي(?:ته|ة أميلينو)|قاموسه|كتب القبط|فك زمام|جد(?:و|ا)ل (?:وزارة )?(?:الداخلية|المالية)|(?:فى |من )(?:أول )?سنة 1[89]\d\d|(?:فى |من )سنة 1[12]\d\d'),
]
WITNESS = re.compile('|'.join(rf'(?P<w{i}>(?<![\u0621-\u064a])(?:[وفب]|وب)?(?:{p})(?![\u0621-\u064a]))' for i, (_, p) in enumerate(W)))
# The lists of a government: they name a village under its province, and one province stands for several of them.
LISTS = {'ibn-mammati', 'irshad', 'mushtarak-irshad', 'tuhfa', 'ibn-duqmaq', 'ibn-duqmaq-qawanin'}

# ------------------------------------------------------------------------------------------------ the provinces
# id, forms (after `key`): the provinces that the lists use. `schema/units.json` has their names and what they were.
UNITS = {
    'sharqiyya': ['الشرقية'], 'murtahiyya': ['المرتاحية'], 'daqahliyya-murtahiyya': ['الدقهلية والمرتاحية', 'المرتاحية والدقهلية'],
    'daqahliyya': ['الدقهلية'], 'gharbiyya': ['الغربية'], 'manufiyya': ['المنوفية', 'منوف'], 'buhayra': ['البحيرة'],
    'jazirat-bani-nasr': ['جزيرة بنى نصر', 'جزيرة بني نصر'], 'jazirat-qusaniyya': ['جزيرة قوسنيا', 'جزيرة قويسنا', 'جزيرة قوسينا', 'جزيرة قوسينيا'],
    'hawf-ramsis': ['حوف رمسيس'], 'kufur-shasia': ['الكفور الشاسعة'], 'samannudiyya': ['السمنودية'], 'danjawiyya': ['الدنجاوية'],
    'fuwwa': ['فوة', 'فوة والمزاحمتين', 'المزاحمتين'], 'nastarawiyya': ['نستراوة', 'النستراوية'], 'rashid': ['رشيد'],
    'qalyubiyya': ['القليوبية'], 'dawahi-al-qahira': ['ضواحى القاهرة', 'ضواحى مصر'], 'dawahi-al-iskandariyya': ['ضواحى الإسكندرية', 'ضواحى ثغر الإسكندرية'],
    'dawahi-dumyat': ['ضواحى دمياط', 'ضواحى ثغر دمياط'], 'abwaniyya': ['الأبوانية'], 'jiziyya': ['الجيزية', 'الجيزة'], 'itfihiyya': ['الإطفيحية', 'الأطفيحية'],
    'busiriyya': ['البوصيرية'], 'bahnasawiyya': ['البهنساوية', 'البهنسا'], 'fayyumiyya': ['الفيومية', 'الفيوم'],
    'ashmunayn': ['الأشمونين', 'الأشمونيين'], 'manfalutiyya': ['المنفلوطية', 'منفلوط'], 'asyutiyya': ['الأسيوطية', 'السيوطية', 'أسيوط'],
    'ikhmimiyya': ['الإخميمية', 'الأخميمية', 'أخميم'], 'qusiyya': ['القوصية', 'قوص'], 'jirja': ['جرجا', 'دجرجا'], 'wahat': ['الواحات'],
    'sunhuriyya': ['السنهورية'],
}
FORMS = sorted(((key(f), uid) for uid, fs in UNITS.items() for f in fs), key=lambda x: -len(x[0]))


def unit_of(words: str) -> tuple[str, bool] | None:
    """(unit, exact) for the first words after "in the province of". A letter that the scan lost is forgiven in a
    long name, because the provinces are a closed list."""
    parts = words.split()
    for n in (4, 3, 2, 1):
        if len(parts) < n:
            continue
        k = key(' '.join(parts[:n]))
        for form, uid in FORMS:
            if k == form:
                return uid, True
    best: tuple[float, str] | None = None
    for n in (3, 2, 1):
        if len(parts) < n:
            continue
        k = key(' '.join(parts[:n]))
        if len(k) < 6:
            continue
        for form, uid in FORMS:
            s = ratio(k, form)
            if s >= 0.84 and (best is None or s > best[0]):
                best = (s, uid)
    return (best[1], False) if best else None


# --------------------------------------------------------------------------------------------------- the text

def clean(line: str) -> str:
    """One shape for the fixed words: the alef without its sign, "باسم" and "تاريع" as they should be read. Names keep
    their letters but for the alef: a name is compared by `key` and shown from the text of the page."""
    t = plain(line)
    t = t.replace('“', '"').replace('”', '"').replace('«', '"').replace('»', '"').replace(',', '،').replace('٬', '،').replace('٫', '،')
    t = re.sub(r'(?<![\u0621-\u064a])([وب]*)في(?![\u0621-\u064a])', r'\1فى', t)
    t = re.sub(r'(?<=[\u0621-\u064a]{2}[رزدذوا])(و(?:فى|ورد|وردت|هى|هو)) ', r' \1 ', t)
    t = re.sub(r'\bب[إأا]?ر?[اإأ]?س[ما]*ها ال[حخج]ال\w*', 'باسمها الحالى', t)
    t = re.sub(r'\bب[إأا]?ر?[اإأ]?سمه ال[حخج]ال\w*', 'باسمه الحالى', t)
    t = re.sub(r'\bب[إأ]س[مي]\b', 'باسم', t)
    t = re.sub(r'\bبرسم(ها|ه)\b', r'باسم\1', t)
    t = re.sub(r'\bبأسم(ها|ه)?\b|\bبإسم(ها|ه)?\b', lambda m: 'باسم' + (m.group(1) or m.group(2) or ''), t)
    t = re.sub(r'\b(و?)[إأا]سم(ها|ه)\b', r'\1اسم\2', t)
    t = re.sub(r'\bت[اأ]ر[يبتن][عغخ]ع? سنة', 'تاريع سنة', t)
    t = re.sub(r'\bتر[بي]ي?[عغ] سنة', 'تربيع سنة', t)
    t = re.sub(r'[قف][ومم][اا]?ن?[ينب]*ن? [اأإ]بن م[\u0621-\u064a]{2,6}\b', 'قوانين ابن مماتى', t)
    t = re.sub(r'\b[تن][حخج]ف[ةه] ال[إأا]رشا[\u0621-\u064a]*', 'تحفة الارشاد', t)
    t = re.sub(r'\bال[تنث][حخج]ف[ةه]\b', 'التحفة', t)
    t = re.sub(r'\bال[إا]نتصار\b', 'الانتصار', t)
    t = re.sub(r'\bأحسن التقاسيم\b', 'احسن التقاسيم', t)
    t = re.sub(r'\bال[إأا]در[يى]س[يى]\b', 'الادريسى', t)
    t = re.sub(r'\bصبح الأعشى\b', 'صبح الاعشى', t)
    t = re.sub(r'\bأوقاف\b', 'اوقاف', t)
    t = re.sub(r'\bت[أإ]ريخ\b', 'تاريخ', t)
    t = re.sub(r'\bورد ت\b|\bوردث\b', 'وردت', t)
    t = re.sub(r'\bوردت بة\b', 'وردت به', t)
    t = re.sub(r'\bال[خحج]طط التوفيقي[ةه]\b', 'الخطط التوفيقية', t)
    t = re.sub(r'\bال[خحج]طط المقريزي[ةه]\b', 'الخطط المقريزية', t)
    t = re.sub(r'\b[أا]عمال\b', 'اعمال', t)
    t = re.sub(r'\bالأعمال\b', 'الاعمال', t)
    t = re.sub(r'سنة(\d)', r'سنة \1', t)
    # The sign for "of the Hijra" (ه) is read as 5, the full stop as 0, and both may land before the year.
    t = re.sub(r'سنة [05٥ .]{1,4}(1[012]\d\d)(?!\d)', r'سنة \1 ه', t)
    t = re.sub(r'سنة [0 .]{1,3}(1[89]\d\d)(?!\d)', r'سنة \1', t)
    t = re.sub(r'(\d{3,4}) ?ه ?[0٠]?(?=[\s.،:)]|$)', r'\1 ه', t)
    t = re.sub(r'(\d{3,4}) ?[ه5] ?[0٠.](?=\s|$)', r'\1 ه .', t)
    return re.sub(r'\s+', ' ', t).strip()


# Words that end a name.
STOP = ('من تم وفى فى وهى وهو هى هو ثم بولاية باعمال بأعمال بمركز بمديرية نسبة لان لأن لأنها لأنه كما قال وقال مع ضمن بكورة '
        'ومن وذلك بدليل وقد وكانت كانت حيث بدلا بين قرية ناحية وأصبحت والصواب وصوابه وصوابها وصحته محرفة محرفا مصحفة مشوهة المذكور المذكورة ويقال '
        'وتعرف ويعرف وعرفت الذى التى بالقرب بجوار تمييزا على الى إلى عند أو وورد ووردت وردت ورد وما ومعها ومعه وأن وإن وأقول وبالبحث '
        'لمجاورتها لمجاورته لوقوعها لوقوعه بسبب ولأن وفيه وفيها وبه وبها وكان كان فقد وهذا وهذه هذه هذا بأنها بأنه أنها أنه '
        'وأنها وأنه ولم لم وإنى وأما أما وأصلها أصلها قاعدة وقاعدتها بالوجه بإقليم باقليم لغاية بحذف باضافة بإضافة وحذف مضافا بغير '
        'للدلالة بتقديم بزيادة بلفظ بفتح بضم بكسر بالفتح بالضم وبذلك أى اى عن منذ حتى لا ولا يوجد وتقع واقعة الواقعة وقيل '
        'موضع بليدة ضيعة كورة بلدة مدينة والظاهر والأصل بهذا وبهذا وغيرت وحرف حرف فصلت فصل ففصلت سنة وسنة الخ وهما وهم المجاورة المنسوبة وتنسب وينسب نقلا وتبين باسمها باسمه '
        'وتسمى تسمى ويسمى الآن اليوم وبين تابعة قديمة بالغربية بالشرقية بالبحيرة بالمنوفية وتابعة '
        'باسم فوردت وذكر ذكرها ذكره واسمه واسمها وهواسمها وهواسمه المعروف المعروفة فقط بخط بقسم بصيغة بتشديد بالتحريك بيائين بأراضى بزمام تبع فأصبح فأصبحت '
        'بالنسبة وحدها وصارت فصارت بالأعمال بالاعمال بالفاقوسية بالطندتاوية بالسمنودية بالبهنساوية بالدقهلية بالقليوبية بالجيزية بزراعة ومساكنها '
        'أن سميت كلمة الروك مالية له لها تاج العروس تكونت القبطى فقال تكلمنا عنها ذكر إليه توابعها الاسم الزمام السابق الحكم ناحيتى الوجهة المالية رقم أيضا قرار '
        'القرية الارشاد للقدسى محسرفا وعرف والعامة أشهر وتحفة الحالى الأصلى مركز شرقى غربى قديما المفردة طاء بالحالى بالحالية بسقوط الالتزامات وغير غيرت').split()
STOPS = {key(w) for w in STOP}
# Words that the scan glued to the name, and remarks on its letters.
GLUED = re.compile(r'(?<=[\u0621-\u064a]{3})(?:ويقال|وتعرف|ويعرف|ووردت|ووردفى|وردت|وتسمى|ويسمى)$')
REMARK = re.compile(r'^(?:ل[ت]?م[يـ]*[يز]+\S*|تم[يـ]*ز\S*|بال(?:جمع|مفرد|إفراد|تثنية|تعريف|تصغير|إضافة|اضافة|نون|تاء|ياء|سين|صاد|باء|دال|راء|حاء|خاء|جيم|ألف|هاء|واو|لام|ميم)\S*|'
                    r'ل(?:شهرت|كثرت?|متاخمت|انخفاض|ارتفاع|موقع|تمييز|تمبيز|اشتهار)\S*|وا?ستمر\S*|وبقي\S*|وسما\S*|ويسمي\S*|وهوكوم|'
                    r'ب(?:ألف|ياء|واو|نون|تاء|هاء|لام|ميم|سين|صاد|دال|راء|حاء|خاء|جيم|باء|ثاء|شين|طاء|عين|غين|فاء|قاف|كاف|ذال|زاى)|لقرب\S*|لوقوع\S*|لوجود\S*)$')
CHANGED = re.compile(r'(?:^|\s)و?(?:قسم|قسمت|ألغي|ألغيت|ألغى|أضيف|أضيفت|اضيف|اضيفت|فصل|فصلت|ضمت|ضم|ضمن ناحية|مشتركة|مع ناحية|ناحيتين|ناحية واحدة|من توابع)(?=\s)')
STRETCHED = {'منيسة': 'منية', 'منيسه': 'منية', 'محلسة': 'محلة', 'كفسر': 'كفر', 'كفسور': 'كفور', 'جزيسرة': 'جزيرة', 'منشيسة': 'منشية', 'عزبسة': 'عزبة', 'نزلسة': 'نزلة'}
NOT_FIRST = {key(w) for w in ('مختلفة آخر أخرى واحد واحدة كذا ناحية قرية بلدة مدينة نواحى طبع غير تغير ألحقت الحقت'.split())}


def name_in(text: str, at: int) -> tuple[str, int]:
    """The name that begins at `at`: the words up to a stop word or a mark, five at the most."""
    m = re.compile(r'[\s:"(]*(?:(?:قديما|ياسم)[\s:،]+)?').match(text, at)
    at = m.end()
    words = []
    while len(words) < 6:
        m = re.compile(r'([\u0621-\u064a]+)( ?)').match(text, at)
        if not m:
            break
        w = m.group(1)
        glued = GLUED.search(w)
        if glued:
            words.append(w[:glued.start()])
            break
        if not words:
            w = re.sub(r'^(?:وهو|وهى)(?=[\u0621-\u064a]{3})', '', w)
        if REMARK.match(w):
            break
        # The print stretches a word with a stroke, which is read as a seen: "منيسة" for "منية".
        w = STRETCHED.get(w, w)
        if key(w) in STOPS and not (words and key(w) in {'مع'}) and not (w == 'الروك' and words and words[-1] in ('كفر', 'منشاة') and not re.match(r' ?(?:الناصرى|الصلاحى|الحسامى)', text[m.end() - 1:])):
            break
        if w == 'المستجدة' and text.startswith(' من ', m.end() - 1):      # "newly watered from the canal"
            break
        words.append(w)
        at = m.end()
        if not m.group(2):
            break
    if not words or len(words) > 5 or key(words[0]) in NOT_FIRST or len(key(' '.join(words))) < 2:
        return '', at
    return ' '.join(words), at


def wid_early(g: dict) -> bool:
    """True for a witness before the surveys of the nineteenth century. "It came by this name in the survey of 1228"
    speaks of the later name, not of the original one."""
    return all(w['w'] not in ('tari', 'dalil', 'khitat', 'table', 'kashshaf', 'ruznama', 'muqataat') for w in g['ws'])


def w0(g: dict) -> str:
    return g['ws'][0]['w']


def year_after(text: str, at: int, span: int = 60) -> tuple[dict, str] | None:
    """The first year in the next words: a year of the Hijra (800 to 1300) or of the common era (1801 to 1945)."""
    m = re.compile(r'(?:تاريع |تربيع )?سنة (\d{4}|[89]\d\d)').search(text, at, at + span)
    if not m:
        return None
    y = int(m.group(1))
    if 1801 <= y <= 1945:
        return {'ce': y}, m.group(0)
    if 800 <= y <= 1300:
        return {'ah': y}, m.group(0)
    return None


MOTHER = re.compile(r'(?:(?:من|كفور|توابع) )?(?:(?:تو[اي]*بي?[عح]|الكفور (?:القديمة )?التابعة|كانت? تابعة?|أصل(?:ها|ه) من كفور|من كفور) (?:من |إلى |الى )?(?:أراضى |اراضى |زمام )?|(?:أصل(?:ها|ه) من )(?:أراضى |زمام ))'
                    r'(?:ل(?=ناحية |قرية ))?(?:نا[حجخ]ي\S{1,2} |قرية |بلدة |مدينة )?(?:قديمة (?:كانت )?(?:تسمى |اسمها )?)?')
# "There was an old village called X": what follows tells of X, whose land or whose neighbour this village is.
GONE = re.compile(r'^و?كان(?:ت)? يوجد')
DENIES = re.compile(r'(?:^| )(?:و?لم (?:ترد|يرد|تذكر|يذكر|أجد|اجد|نجد)|و?عدم ورود\S*|و?لا (?:ترد|يرد)|و?سقطت?|و?خلت)(?= |$)')
FURTHER = re.compile(r'(?:^|[\s،])(?:و?قال|و?أما|و?اما|و?أقول|فلا|و?تميزت?|و?عرفت?|و?ذكر\S*|و?كان\S*|ولذلك|ومن هذا|ومنه\S*|و?سمي\S*|و?يقول|و?تقع|و?لأن\S*|نسبة)(?=[\s:،])')
OTHER = re.compile(r'^(?:و?أما|و?اما|و?يوجد|و?كان(?:ت)? يوجد|وهناك|و?ذكر المقريزى قرية)')
# From these words to the end of the paragraph the book speaks of another village: "another village called X", "its land
# was part of an old village called X", "that the town X is named".
ANOTHER = re.compile(r'(?:قرية|ناحية|بلدة|مدينة|قرى) (?:قديمة )?[أا]خرى(?= )|(?:تابعة|تتبع) ل(?:قرية|ناحية|بلدة) قديمة|(?:أن|إن) (?:قرية |مدينة |ناحية )?(?P<other>[\u0621-\u064a]{4,}) وردت?(?= )')
# A name of today, a name in the mouth of the people, and the name of a later time do not come from the book before them.
LATER = re.compile(r'(?:(?:تعرف|تسمى|يعرف|يسمى|المعروفة?) (?:اليوم |الآن )[، ]*|العامة |(?:والظاهر|ف?اشتهرت?|[فو]عرفت?|[فو]سميت?)(?= )[^،.]{0,70}?)$')


# "Then its name was corrupted to B, and by it it came in the survey of 933": from here on "it" is B.
RENAMED = re.compile(r'(?:حرف|حرفت|غير|غيرت|تغير|اختصر|اختصرت|صحف|استبدل|أبدل|عدل|قلب)(?: هذا)?(?: الاسم| اسم(?:ها|ه))?(?: [\u0621-\u064a]+){0,2}? (?:إلى|الى) (?:أن صارت? )?')
BY_IT = re.compile(r'ورد(?:ت)? به(?:ذا الاسم)? (?:كذلك |أيضا )?(?:فى )?$')
# "It came by it with X, under the name of the two Y": the register has the two villages in one line.
BY_IT_WITH = re.compile(r'^[\s،.]*و?ورد(?:ت)? به مع [^.،]{3,60}? باسم منيتى? [^.،]{3,60} (?:فى )?$')
# "Its original name is A, it came in Ibn Mammati and in the Tuhfa": the first books after the name have the name.
AFTER = re.compile(r'^[\s،.:")]*(?:كما |و)?وردت? (?:كذلك |أيضا )?(?:فى )?$')
NAMING = re.compile(r'اسم|عرفت? |[تي]عرف|سميت? |يقال |[تي]سمى|حرف|صواب|صار|أصبح|غير|تغير|اختصر|والظاهر|لأن|نسبة|وكانت?|وهى|وهو|أما|بدليل|يستفاد|مذكور')


def read_entry(paragraphs: list, heading: str) -> dict:
    out: dict = {'mentions': [], 'moves': []}
    paras = []
    for p in paragraphs:
        text, spots = '', []
        for page, line in p:
            t = clean(line)
            if not t:
                continue
            spots.append((len(text), page))
            text += t + ' '
        if text:
            paras.append((text, spots))

    def page_at(spots: list, at: int) -> int:
        return max((s for s in spots if s[0] <= at), key=lambda s: s[0], default=spots[0])[1]

    # The original name, when the entry states one.
    orig, orig_at = '', (0, 0)
    for i, (text, spots) in enumerate(paras[:3]):
        m = re.search(r'(?:اسمها|اسمه) (?:العربى )?(?:الأصلى|القديم|الأصل)(?: هو)? |(?:قرية|ناحية|بلدة) قديمة (?:كانت )?تسمى |كانت تسمى (?:قديما )?|كان يسمى (?:قديما )?', text)
        if not m or OTHER.match(text):
            continue
        n, end = name_in(text, m.end())
        # "It is the one that was called X" tells of this village; "near Y, which was called X" of Y.
        whose = re.search(r'(?:التى|الذى) $', text[:m.start()]) and not re.search(r'(?:ه[ىو]|ذاتها|نفسها|ذاته|نفسه) (?:التى|الذى) $', text[:m.start()])
        if whose or re.match(r'[^.]{0,30}\b(?:وهذا|وهو) (?:خطأ|غلط|غير صحيح)', text[end:]):
            continue
        if n and len(key(n)) > 2 and key(n) != key(heading) and not re.search(r'توابع|أطلال|اطلال|بجوار|بالقرب|وأما|فصلت? من|يقولون|تابعة ل|أخرى', text[max(0, m.start() - 60):m.start()]):
            before = text[max(0, m.start() - 70):m.start()]
            out['original'] = {'name': n, 'p': page_at(spots, m.start())}
            if re.search(r'(?:دلنى|دل|دلت|تبين|وبالبحث|يوجد)', before):
                out['original']['found'] = True
            orig, orig_at = n, (i, end)
            break

    seen: set = set()
    last_tari = None
    direct: bool | None = None         # True while the books that are named still speak of the original name
    gone = next((i for i, (text, _) in enumerate(paras) if GONE.match(text)), len(paras))
    if gone == 0:
        out['gone'] = True
    for i, (text, spots) in enumerate(paras[:gone]):
        if OTHER.match(text):
            continue
        for x in ANOTHER.finditer(text):
            if not x.group('other') or max(similar(x.group('other'), heading), similar(x.group('other'), orig) if orig else 0) < 0.6 and x.group('other') not in heading and not re.match(r'اسم|هذ|القرية|الناحية|ورد', x.group('other')):
                text = text[:x.start()]
                break
        for sent in re.finditer(r'[^.]+(?:\.|$)', text):
            s, base = sent.group(0), sent.start()
            deny = DENIES.search(s)
            groups: list[dict] = []
            if deny and direct:
                direct = False
            for m in WITNESS.finditer(s):
                if deny and m.start() > deny.start():
                    break
                k = next(j for j in range(len(W)) if m.group(f'w{j}') is not None)
                wid = W[k][0]
                year = next((int(v) for n, v in m.groupdict().items() if n.startswith('y') and v), None)
                if wid == 'tari':
                    last_tari = year
                gap = s[groups[-1]['end']:m.start()] if groups else ''
                one = {'w': wid, 'year': year, 'at': base + m.start()}
                if groups and re.fullmatch(r'[\s،]*(?:ه )?[\s،]*(?:و ?(?:فى )?|ثم فى |كذلك فى |وكذلك فى )?', gap):
                    groups[-1]['ws'].append(one)
                    groups[-1]['end'] = m.end()
                else:
                    groups.append({'ws': [one], 'start': m.start(), 'end': m.end()})
            for n, g in enumerate(groups):
                stop = groups[n + 1]['start'] if n + 1 < len(groups) else len(s)
                tail = s[g['end']:stop]
                head = s[max(groups[n - 1]['end'] if n else 0, g['start'] - 60):g['start']]
                g['name'], g['how'] = '', ''
                g['unit'] = None
                u = re.search(r'(?:من|ضمن|فى|ب)? ?(?:نواحى )?(?:اعمال|الاعمال|باعمال|بالاعمال|بولاية|ولاية|بكورة|بإقليم|باقليم)(?: ال?ولاية)? ((?:\S+ ?){1,4})', tail)
                if u is None:
                    u = re.search(r'(?:^|[\s،])(?:من|ب)(?: )?((?:ضواحى|الشرقية|الغربية|البحيرة|المنوفية|المرتاحية|الدقهلية|القليوبية|البوصيرية|البهنساوية|الجيزية|جزيرة (?:بنى نصر|قو)\S*)(?: \S+){0,2})', tail)
                if u is None:                          # "of the province" in letters that the scan spoilt
                    u = next((x for x in re.finditer(r'(?:^|\s)من \S{4,8} ((?:\S+ ?){1,4})', tail) if (unit_of(re.sub(r'[،.:]', ' ', x.group(1))) or ('', False))[1]), None)
                # The province stands close to its book. After another statement ("he says", "it was marked as") it is a story.
                if u is not None and not FURTHER.search(tail[:u.start()]):
                    got = unit_of(re.sub(r'[،.:]', ' ', u.group(1)))
                    # "On the outskirts of Misr" in Yaqut says where a town lies, not its province.
                    # Nor is a bank of the Nile in the geographers, or the "eastern" of two villages of one name.
                    side = got and got[0] in ('sharqiyya', 'gharbiyya') and (w0(g) in ('idrisi', 'ibn-hawqal') or not wid_early(g) and re.search(r'(?:الشرقي|الغربي)', heading))
                    if got and not side and not (got[0].startswith('dawahi') and w0(g).startswith('yaqut')):
                        g['unit'], g['sure'] = got
                stop_u = u.start() if u is not None else len(tail)
                part = tail[:stop_u]
                changed = CHANGED.search(part)
                if changed:
                    part = part[:changed.start()]
                part = re.split(r'\s(?:و?وردت? )?ف[ىي] نسخ', part)[0]
                bad = (re.search(r'مح\S?[رز][فق]|مص\S?حف|تحريف|تصحيف|مشوه|خطأ|غلط|صواب|بغير نقط|بدون نقط|عند النقل|بسقوط|ناقص', part) is not None
                       or re.search(r'(?:مح\S?[رز][فق]|مص\S?حف|مشوه)\S* (?:أيضا |كذلك )?(?:و?فى )?$', head) is not None)
                # The words between the original name and this book, and the name that the village took in them.
                between = text[orig_at[1]:base + g['start']] if orig and i == orig_at[0] and base + g['start'] >= orig_at[1] else ''
                change = list(RENAMED.finditer(between))[-1:]
                renamed = name_in(between, change[0].end())[0] if change else ''
                if change and not renamed or NAMING.search(between[between.rfind(renamed) + len(renamed):]) and renamed:
                    renamed = '?'
                if between and direct is None:
                    direct = bool(AFTER.match(between) or BY_IT_WITH.match(between) or BY_IT.search(between) and not NAMING.search(between))
                first = bool(between) and direct is True and not NAMING.search(between)
                if re.search(r'باسم(?:ها|ه) الحالى', part) or re.search(r'باسم(?:ها|ه) الحالى[^،.]*$', head[-30:]):
                    g['name'], g['how'] = heading, 'present'
                else:
                    m = re.search(r'باسم ', part)
                    paren = re.match(r'[\s،]*(?:ه )?\(\s*([^()]{2,30}?)\s*\)', part)
                    if paren and not re.search(r'\d|طبع|ص |لتزامات', paren.group(1)) and max(similar(paren.group(1), heading), similar(paren.group(1), orig) if orig else 0) >= 0.5:
                        g['name'], g['how'] = name_in(paren.group(1), 0)[0], 'stated'
                    elif m and re.search(r'(?:حوض|عزبة|كفر|ترعة|جزيرة|قسم|مركز|محطة|جبل|أخرى|اخرى|أحواض\S*|أرض|غيط|دير|كنيسة|وقف) (?:تعرف |يعرف )?$', part[:m.start()] or ''):
                        g['how'] = 'unread'                # another thing that bears the name: a field, a hamlet
                        g['unit'] = None
                    elif m and LATER.search(part[:m.start()]):
                        g['how'] = 'unread'
                    elif m:
                        g['name'] = name_in(part, m.end())[0]
                        if w0(g) == 'taj':                 # "like sabur": how the word is spoken
                            g['name'] = re.split(r'(?<=.) (?=ك(?!فر|فور|وم|نيس|رم|يم|بير|برى|مش)\S)', g['name'])[0]
                        g['how'] = 'stated'
                        if re.search(r'(?:قرية|ناحية|بلدة|مدينة) $', part[:m.start()]):
                            g['found'] = True
                    elif renamed and renamed != '?' and BY_IT.search(between):
                        g['name'], g['how'] = renamed, 'stated'
                    elif orig and not renamed and wid_early(g) and i == orig_at[0] and (BY_IT_WITH.match(between) or not re.search(r'باسم |عرفت? |سميت? |يقال |تسمى |(?:إلى|الى) ', between) and BY_IT.search(between)):
                        g['name'], g['how'] = orig, 'original'
                    else:
                        lead = re.match(r'[\s،]*(?:\d+ ?)?(?:ه )?[\s،:]*(?:قال )?', part)
                        bare = name_in(part, lead.end())[0]
                        if w0(g) == 'taj':
                            bare = re.split(r'(?<=.) (?=ك(?!فر|فور|وم|نيس|رم|يم|بير|برى|مش)\S)', bare)[0]
                        if bare and max(similar(bare, heading), similar(bare, orig) if orig else 0,
                                        1.0 if set(bare.split()) & {w for w in (heading + ' ' + orig).split() if len(w) > 3} else 0) >= 0.6:
                            g['name'], g['how'] = bare, 'stated'
                        elif bare:
                            g['how'] = 'unread'
                        else:
                            g['how'] = 'changed' if changed else 'silent'
                            if re.match(r'[\s،]*(?:قرية|ناحية|بلدة) \S', part):      # "and in the Tuhfa the village of X"
                                direct = first = False
                            if first and not changed and wid_early(g):
                                g['name'], g['how'] = orig, 'original'
                g['bad'] = bad
                if between and (g['how'] not in ('original', 'silent') or bad or NAMING.search(tail)):
                    direct = False
            # A province that closes a chain of lists stands for the lists before it in the sentence.
            for n in range(len(groups) - 2, -1, -1):
                g, nxt = groups[n], groups[n + 1]
                if g['unit'] is None and nxt['unit'] is not None and all(w['w'] in LISTS for w in g['ws']) and any(w['w'] in LISTS for w in nxt['ws']):
                    g['unit'], g['sure'], g['chain'] = nxt['unit'], nxt.get('sure', True), True
            for g in groups:
                for w in g['ws']:
                    k = (w['w'], w['year'])
                    if k in seen or w['w'] == 'other':
                        continue
                    seen.add(k)
                    r = {'w': w['w'], 'p': page_at(spots, w['at']), 'how': g['how']}
                    if w['year']:
                        r['ah' if w['year'] < 1400 else 'ce'] = w['year']
                    if g['name'] and not g['bad']:
                        r['name'] = g['name']
                    if g['bad']:
                        r['bad'] = True
                    if g.get('found'):
                        r['found'] = True
                    if g['unit'] and w['w'] not in ('taj',):
                        r['unit'] = g['unit']
                        if not g.get('sure', True):
                            r['unit_ocr'] = True
                        if g.get('chain'):
                            r['chain'] = True
                    out['mentions'].append(r)

    # Where a new village came from.
    for text, spots in paras[:3]:
        m = MOTHER.search(text)
        if m and 'origin' not in out and not OTHER.match(text):
            n, end = name_in(text, m.end())
            f = re.search(r'(?:^|\s|و)فصل(?:ت|نا)?(?: (?:عن|من|هى|هذه|هذا|بزمام|فى|بقرار|أيضا|نهائيا)\S*| *$)', text[end:end + 160])
            own = re.search(r'أصل|كان', m.group(0)) or re.search(r'(?:أصل|كان|تابع)\S* ?\S* ?$', text[max(0, m.start() - 22):m.start()])
            if n and f and own:
                at = end + f.end()
                o = {'of': n, 'p': page_at(spots, m.start())}
                # The year stands with the word "separated"; what comes after "and in", "then" or "from" is another event.
                near = re.split(r' (?:ومن|وفى|ثم|كما|بدليل|ووردت?|وردت?|وعرفت?|ألغي\S*|أضيف\S*|وأضيف\S*|حيث|لأن|وبذلك|وهى|وهو) ', text[at:at + 110])[0]
                before = re.search(r'(?:تاريع |تربيع )?سنة (\d{3,4})(?: ه)?[\s،-]*(?:صدر قرار \S{0,8} ?)?$', text[max(0, at - 60):end + f.start() + 1])
                if re.search(r'العهد العثم|العصر العثم|الحكم العثم', near):
                    o['era'] = 'ottoman'
                else:
                    y = year_after(near + ' ', 0, 120) or (year_after(before.group(0) + ' ', 0, 60) if before else None)
                    if y:
                        o.update(y[0])
                # "One of the dependencies of X under the name Y": Y is an older name of this village.
                was = re.match(r'[\s،(]*(?:باسم|وتسمى|وكانت تسمى|وكان يسمى|تسمى|وتعرف باسم) ', text[end:end + 40])
                if was:
                    n, _ = name_in(text, end + was.end())
                    if n:
                        out['was'] = {'name': n, 'p': page_at(spots, m.start())}
                if re.search(r'^(?:\S+ )?من الوجهة الإدارية', near):
                    o['by'] = 'administration'
                out['origin'] = o
        m = re.search(r'(?:^|\s)[تنف]كون(?:ت)?(?: هذه الناحية| هذا الكفر)? (?:من )?(?:الوجهة الإدارية |الوجهتين الإدارية والمالية )?', text)
        born = m and re.sub(r'[،.:•\s]+', ' ', text[:m.start()]).strip() in ('', 'ناحية', 'هى ناحية إدارية', 'هى ناحية', 'ناحية إدارية', 'هذه الناحية', 'هذا الكفر',
                                                                         'ناحية حديثة', 'هى من النواحى التى', 'هو من النواحى التى')
        # "It was formed in the survey of 1273, by its separation from the land of X."
        cut = re.search(r'وذلك بفصل(?:ها|ه) (?:بزمام خاص )?(?:من|عن) (?:زمام |أراضى |اراضى )?(?:ناحية )?', text[m.end():m.end() + 90]) if born else None
        if cut and 'origin' not in out:
            n, _ = name_in(text, m.end() + cut.end())
            y = year_after(text[m.end():m.end() + cut.start()] + ' ', 0, 90)
            if n:
                out['origin'] = {'of': n, 'p': page_at(spots, m.start()), **(y[0] if y else {'era': 'ottoman'} if 'العهد العثم' in text[m.end():m.end() + cut.start()] else {})}
        if born and 'made' not in out:
            y = year_after(re.split(r' (?:وفى|ومن|ثم|ألغي\S*) ', text[m.end():m.end() + 90])[0] + ' ', 0, 100)
            if y:
                out['made'] = {**y[0], 'p': page_at(spots, m.start())}
                if 'الوجهة الإدارية' in m.group(0):
                    out['made']['by'] = 'administration'

    # From one markaz to another.
    for text, spots in paras:
        for m in re.finditer(r'تابعة? (?:إلى |الى |ل)مركز ([\u0621-\u064a ]{2,24}?)[\s،]*(?:فلما أنش\S+|ولما أنش\S+|وفى|ثم|فلما)', text):
            rest = text[m.end() - 6:m.end() + 230]
            t = re.search(r'(?:[أا]لحقت? (?:به|بمركز ([\u0621-\u064a ]{2,20}?))|ب?[إا]لحاق(?:ها|ه) بمركز ([\u0621-\u064a ]{2,20}?)|بنقل(?:ها|ه) (?:إلى|الى) مركز ([\u0621-\u064a ]{2,20}?))(?: لقر| لأ|[\s]*[،.]|$)', rest)
            new = re.search(r'أنش\S+ مركز ([\u0621-\u064a ]{2,24}?) (?:فى )?سنة', rest)
            y = year_after(rest, 0, 200)
            to = (next((g for g in t.groups() if g), '') if t else '') or (new.group(1) if new else '')
            if t and to and y and 'ce' in y[0]:
                out['moves'].append({'from': m.group(1).strip(), 'to': to.strip(), 'ce': y[0]['ce'], 'p': page_at(spots, m.start())})
    if not out['moves']:
        del out['moves']
    return out
