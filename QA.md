---
title: "مساعد دراستي | Google AI Studio"
source: "https://aistudio.google.com/u/3/apps/2940cb8c-fb6a-4090-948e-174133bcbfdd?showPreview=true&showAssistant=true"
scraped_at: "2026-07-23T18:03:26.639Z"
---

Google AI Studio uses cookies from Google to deliver and enhance the quality of its services and to analyze traffic. [Learn more](https://policies.google.com/technologies/cookies?hl=en)

OK, got it

Skip to main content

[arrow_back Back to start](https://aistudio.google.com/u/3/apps)[arrow_back](https://aistudio.google.com/u/3/apps)

# مساعد دراستي

edit

arrow_split Remix  Share  Publish bug_reportsettings

 spark 

#  Gemini 

add

ايهما افضل ان اخزن المنهج في ملفات ماركداون أو في قاعدة بيانات RoomDB وخلي المعلم الذكي يستعلم منها ويبحث فيها عما يريد الطالب وبعدها يعالج النص ويظهره للطالب  
وكذلك للبحث

اشرح لي وفصل لي لكي أفهم انا اريد التخلص من تعدد مصادر البيانات اريد يكون القرار الأكيد واحد لمصدر البيانات

 Gemini 3.6 Flash  Ran for 25s 

 lightbulb  Thought for 3 seconds 

 chevron_right 

 description Read file

 chevron_right 

 lightbulb  Thought for 19 seconds 

 chevron_right 

**قاعدة بيانات RoomDB هي الخيار الأفضل والأنسب بلا منازع** لتكون **مصدر الحقيقة الوحيد (Single Source of Truth - SSOT)** لتخزين المنهج، وتغذية المعلم الذكي، والبحث النصي والدلالي داخل التطبيق أثناء التشغيل (Runtime).

ملفات **Markdown** ممتازة جداً ولكن في **مرحلة إعداد وتأليف المحتوى فقط (Authoring Phase)**، ثم يتم تحويلها وتس كينها داخل RoomDB لتصبح هي المصدر الوحيد والأكيد لكل عمليات التطبيق.

---

### مقارنة تفصيلية: لماذا RoomDB هي المصدر الأكيد الموحد؟

| وجه المقارنة | تخزين المنهج في ملفات Markdown | تخزين المنهج في قاعدة بيانات RoomDB |
| --- | --- | --- |
| هيكلة البيانات والعلاقات | نصوص منبسطة (Flat Files) لا تفهم العلاقات التراتبية (مادة ← صف ← كتاب ← وحدة ← درس ← فقرة) إلا بالتحليل النصي البطيء. | بيانات مهيكلة وتراتبية (Hierarchical)؛ تمكّن المعلم الذكي من الاستعلام بدقة: "هات الفقرة الثانية من درس الخلية في مادة الأحياء للصف الأول الثانوي". |
| أداء وقوة البحث | تطلب قراءة الملفات وتصفحها نصياً (Scan) في الذاكرة RAM، وهو بطيء ولا يدعم المرادفات أو الأخطاء الإملائية بكفاءة. | تدعم محرك FTS4/FTS5 المدمج (Full Text Search)، وهو محرك بحث فوري يسترجع النتائج في أقل من 1 ملي ثانية وبأقل استهلاك للموارد. |
| دقة استرجاع السياق للمعلم الذكي (RAG) | يضطر المعلم الذكي لقراءة ملف كامل أو أجزاء كبيرة، مما يزيد من تكلفة الـ Tokens ويزيد من احتمال تشتت الذكاء الاصطناعي. | استرجاع دقيق للفقرة ذات الصلة (Nodes/Chunks)؛ يتم تغذية الذكاء الاصطناعي فقط بالـ 200 كلمة التي تتحدث عن سؤال الطالب بدقة متناهية. |
| توحيد مصدر البيانات (SSOT) | صعوبة ربط نصوص Mkd بإنجاز الطالب، أو بنك الأسئلة، أو مفاهيم نقاط الضعف، فتضطر لإنشاء قواعد بيانات جانبية (تعدد مصادر). | مصدر واحد موحد يربط: <br>1. تصفح الطالب للدروس <br>2. استعلام المعلم الذكي <br>3. بنك الأسئلة والاختبارات <br>4. تتبع تقدم الطالب ونقاط الضعف. |
| التحديث والصيانة | عند تغيير درس يجب استبدال ملفات وبناء كود يعيد الفهرسة يدوياً. | تحديث صف أو جدول في RoomDB (أو مزامنة قاعدة البيانات من السيرفر) يحدث بسلاسة ودون مساس بباقي المكونات. |

---

### كيف يُحل RoomDB مشكلة "تعدد مصادر البيانات"؟

عند اعتماد **RoomDB** كمرجع أكيد واحد، تصبح بنيتك المعمارية كالآتي:

---

### المعمارية النموذجية الموصى بها (Pipeline)

للحصول على أفضل ما في العالمين (سهولة كتابة Markdown + قوة وأداء RoomDB):

 code Code

downloadcontent_copy

expand_less

```
[مرحلة إعداد المحتوى]              [مرحلة التشغيل - التطبيق]
   (Authoring)                       (Runtime - SSOT)
   
  ملفات Markdown           معالجة وتحويل         قاعدة بيانات RoomDB
 (يكتبها فريق المنهج)  ───────►  (Database Seed) ───────► (المصدر الأكيد والوحيد)
                                                            │
                                        ┌───────────────────┼───────────────────┐
                                        ▼                   ▼                   ▼
                                   واجهة الطالب        المعلم الذكي          محرك البحث
                                  (App Screens)        (AI Tutor RAG)       (FTS Search)
```

---

### دورة حياة استعلام المعلم الذكي من RoomDB خطوة بخطوة

---

### الخلاصة والتوصية

اعتمد **RoomDB** كقاعدة بيانات تشغيلية أساسية ومصدر حقيقة واحد ونهائي للمنهج داخل التطبيق. استخدم الجداول الهيكلية (Grade, Subject, Book, Unit, Lesson, LessonNode) بالإضافة إلى جدول البحث المدمج NodeFtsEntity لضمان أعلى أداء وأقل استهلاك للموارد والـ Tokens عند الاستعلام عبر المعلم الذكي.

طيب كيف اصمم ملفات الماركداون الذي فيه محتوى الكتاب لكي أقدمه للتطبيق ليقوم بتقسيمه حسب الجداول الهيكلية ويحفظها في قاعدة البيانات (لاني مش معقول سوف أدخل كل شيء إلى قاعدة البيانات يدوياً )

وكذلك بالنسبة لبنك الأسئلة سوف أقد اقدم ملفات فيها الآلف الأسئلة والاجوبة

 Gemini 3.6 Flash  Ran for 34s 

 lightbulb  Thought for 3 seconds 

 chevron_right 

 description Read file

 chevron_right 

 lightbulb  Thought for 28 seconds 

 chevron_right 

تصميم ملفات المناهج المكتوبة بـ **Markdown** والأسئلة المكتوبة بـ **JSON / Markdown** بأسلوب مهيكل وموحد يُمكن التطبيق من قراءتها، وتقسيمها، وإدخالها تلقائياً في قاعدة البيانات **RoomDB** عند تشغيل التطبيق (أو عند تحديث البيانات).

---

### أولاً: تصميم ملفات الماركداون للمنهج الدراسي (Textbook Markdown)

لكي يستطيع برنامج التحليل البرمجي في التطبيق (**Parser**) فهم الهيكل وتوزيع البيانات على الجداول (units, lessons, nodes)، نستخدم تقنية **YAML Frontmatter** في بداية كل ملف متبوعة بالعناوين القياسية (#, ##).

#### 📄 نموذج ملف ماركداون لوحدة دراسية (physics_unit1.md):

 code Markdown

downloadcontent_copy

expand_less

```
---
country_id: "ye"
country_name: "اليمن"
grade_id: "g12_sci"
grade_name: "الثالث الثانوي - علمي"
book_id: "book_phy_p1"
book_name: "الفيزياء - الجزء الأول"
unit_id: "u_phy_01"
unit_title: "الوحدة الأولى: الحركة الدائرية والتصادمات"
unit_order: 1
---

# الدرس الأول: كمية التحرك الزاوي (الزخم الزاوي)

- **صفحة:** 12
- **الكود:** `les_phy_u1_l1`
- **الكلمات المفتاحية:** `فيزياء`, `زخم_زاوي`, `قصور_ذاتي`

## المقدمة والشرح
تعتبر كمية التحرك الزاوي من المفاهيم الأساسية في دراسة حركة الأجسام الدوارة حول محور ثابت...

$$ L = I \cdot \omega $$

## القوانين والمفاهيم
- **قانون الزخم الزاوي:** حاصل ضرب لحظة القصور الذاتي $I$ في السرعة الزاوية $\omega$.
- **وحدة القياس:** $kg \cdot m^2 / s$ (كجم.م²/ث).

### مثال محلول (1)
أوجد الزخم الزاوي لقرص كتلته $2\text{ kg}$ ونصف قطره $0.5\text{ m}$ يدور بسرعة زاوية $10\text{ rad/s}$.

---

# الدرس الثاني: الحركة الدائرية المنتظمة والقوة الجاذبة المركزية

- **صفحة:** 18
- **الكود:** `les_phy_u1_l2`
- **الكلمات المفتاحية:** `حركة_دائرية`, `قوة_مركزية`

## مفهوم القوة الجاذبة المركزية
عندما يتحرك جسم في مسار دائري بسرعة ثابتة المقدار، يتغير اتجاه السرعة باستمرار مما يولد تسارعاً مركزياً...
```

---

### ثانياً: تصميم ملفات بنك الأسئلة الوزارية (Question Bank Files)

نظراً لأن بنك الأسئلة يحتوي على **آلاف الأسئلة**، فإن أفضل وأسرع صيغة لنقلها وتغذية التطبيق بها بدون أخطاء هي **ملفات JSON هيكلية** (أو JSON Lines) توضع في مجلد assets/questions/ داخل مشروع الأندرويد أو يُتم تحميلها كملف مضغوط من السيرفر.

#### 📄 نموذج ملف الأسئلة الوزارية (questions_physics_2024.json):

 code JSON

downloadcontent_copy

expand_less

```
{
  "subject_id": "subj_physics",
  "subject_name": "الفيزياء",
  "subject_code": "PHY",
  "sections": [
    {
      "id": "sec_phy_u1",
      "title": "الوحدة الأولى: الحركة الدائرية والتصادمات",
      "order_index": 1
    }
  ],
  "questions": [
    {
      "id": "q_phy_2024_001",
      "subject_id": "subj_physics",
      "section_id": "sec_phy_u1",
      "question_text": "يقاس الزخم الزاوي في النظام الدولي للوحدات بـ:",
      "options": [
        "كجم . م / ث",
        "كجم . م² / ث",
        "نيوتن . م",
        "جول . ث²"
      ],
      "correct_option_index": 1,
      "explanation": "الزخم الزاوي $L = I \\cdot \\omega$ وحدته $kg \\cdot m^2 / s$ بناءً على قانون القصور الذاتي والسرعة الزاوية.",
      "difficulty": "EASY",
      "year": 2024,
      "term_name": "الدور الأول",
      "is_ministerial": true,
      "tags": "وحدات_القياس,الزخم_الزاوي"
    },
    {
      "id": "q_phy_2024_002",
      "subject_id": "subj_physics",
      "section_id": "sec_phy_u1",
      "question_text": "إذا تضاعفت السرعة الزاوية لجسم يدور في مسار دائري مع ثبات نصف القطر، فإن القوة الجاذبة المركزية:",
      "options": [
        "تتضاعف مرتين",
        "تزداد إلى 4 أضعاف",
        "تقل إلى النصف",
        "تبقى ثابتة"
      ],
      "correct_option_index": 1,
      "explanation": "القوة الجاذبة المركزية تتناسب طردياً مع مربع السرعة الزاوية $F = m \\cdot \\omega^2 \\cdot r$، فعند مضاعفة $\\omega$ تزداد $F$ بمقدار $2^2 = 4$ أضعاف.",
      "difficulty": "MEDIUM",
      "year": 2024,
      "term_name": "الدور الأول",
      "is_ministerial": true,
      "tags": "الحركة_الدائرية,القوة_المركزية"
    }
  ]
}
```

---

### ثالثاً: كيف يقوم التطبيق بمعالجة وتقسيم البيانات وتخزينها تلقائياً؟

يتم كتابة ميزة استيراد آلية (**Syllabus & Question Bank Importer**) داخل التطبيق تعمل في الخلفية عبر SyllabusSyncWorker أو عند بدء التشغيل دون التأثير على سرعة الواجهة.

#### 1. آلية تقطيع واستخراج الماركداون في Kotlin:

 code Kotlin

downloadcontent_copy

expand_less

```
object SyllabusMarkdownImporter {

    fun parseAndInsert(content: String, db: AppDatabase) {
        // 1. استخراج الترويسة (Frontmatter)
        val frontmatterRegex = Regex("""^---\s*\n([\s\S]*?)\n---""", RegexOption.MULTILINE)
        val match = frontmatterRegex.find(content) ?: return
        
        val yamlLines = match.groupValues[1].lines()
        val metadata = yamlLines.mapNotNull { line ->
            val parts = line.split(":", limit = 2)
            if (parts.size == 2) parts[0].trim() to parts[1].trim().removeSurrounding("\"") else null
        }.toMap()

        val bookId = metadata["book_id"] ?: "book_default"
        val unitId = metadata["unit_id"] ?: "unit_default"
        val unitTitle = metadata["unit_title"] ?: "الوحدة الدراسية"

        // 2. تقطيع النص بناءً على عناوين الدروس (# الدرس)
        val bodyText = content.replace(frontmatterRegex, "").trim()
        val lessonBlocks = bodyText.split(Regex("""(?=\n#\s+)"""))

        val lessonsList = mutableListOf<LessonEntity>()
        val nodesList = mutableListOf<NodeEntity>()

        lessonBlocks.forEachIndexed { index, block ->
            if (block.isBlank()) return@forEachIndexed
            
            val lines = block.lines()
            val title = lines.firstOrNull { it.startsWith("# ") }?.removePrefix("# ")?.trim() ?: "درس ${index + 1}"
            val lessonId = "${unitId}_l_${index + 1}"
            
            val pageMatch = Regex("""-\s*\*\*صفحة:\*\*\s*(\d+)""").find(block)
            val pageNumber = pageMatch?.groupValues?.get(1)?.toIntOrNull() ?: (index + 1)

            lessonsList.add(
                LessonEntity(
                    id = lessonId,
                    unitId = unitId,
                    title = title,
                    content = block,
                    pageNumber = pageNumber,
                    orderIndex = index + 1
                )
            )

            nodesList.add(
                NodeEntity(
                    id = lessonId,
                    type = "lesson",
                    title = title,
                    content = block,
                    pageNumber = pageNumber,
                    orderIndex = index + 1,
                    parentId = unitId,
                    path = "$unitId/$lessonId",
                    version = 1,
                    bookId = bookId
                )
            )
        }

        // 3. حفظ البيانات في RoomDB داخل Transaction واحدة
        // db.nodeDao().insertAll(nodesList)
        // db.lessonDao().insertAll(lessonsList)
    }
}
```

#### 2. آلية استيراد آلاف الأسئلة دفعة واحدة بأعلى كفاءة (Bulk Transaction):

لكي يتم حفظ **10,000+ سؤال** خلال ثوانٍ معدودة دون تجميد الهاتف:

 code Kotlin

downloadcontent_copy

expand_less

```
suspend fun importQuestionsFromJson(jsonString: String, questionBankDao: QuestionBankDao) {
    withContext(Dispatchers.IO) {
        val json = Json { ignoreUnknownKeys = true }
        val parsedData = json.decodeFromString<QuestionBankJsonData>(jsonString)

        val subject = QuestionBankSubjectEntity(
            id = parsedData.subject_id,
            name = parsedData.subject_name,
            code = parsedData.subject_code,
            totalQuestionsCount = parsedData.questions.size
        )

        val sections = parsedData.sections.map { sec ->
            QuestionBankSectionEntity(
                id = sec.id,
                subjectId = parsedData.subject_id,
                title = sec.title,
                orderIndex = sec.order_index,
                questionsCount = parsedData.questions.count { it.section_id == sec.id }
            )
        }

        val questions = parsedData.questions.map { q ->
            QuestionBankItemEntity(
                id = q.id,
                subjectId = q.subject_id,
                sectionId = q.section_id,
                questionText = q.question_text,
                optionsJson = Json.encodeToString(q.options),
                correctOptionIndex = q.correct_option_index,
                explanation = q.explanation,
                difficulty = q.difficulty,
                year = q.year,
                termName = q.term_name,
                isMinisterial = q.is_ministerial,
                tags = q.tags
            )
        }

        // إدخال دفعة واحدة فائقة السرعة
        questionBankDao.importFullQuestionBank(
            subjects = listOf(subject),
            sections = sections,
            questions = questions
        )
    }
}
```

---

### رابعاً: الفوائد والمميزات لهذه الخطة

ايهما افضل ان اخزن المنهج في ملفات ماركداون أو في قاعدة بيانات RoomDB وخلي المعلم الذكي يستعلم منها ويبحث فيها عما يريد الطالب وبعدها يعالج النص ويظهره للطالب  
وكذلك للبحث

اشرح لي وفصل لي لكي أفهم انا اريد التخلص من تعدد مصادر البيانات اريد يكون القرار الأكيد واحد لمصدر البيانات

 summarize_auto Action history chevron_right 

 chevron_right 

**قاعدة بيانات RoomDB هي الخيار الأفضل والأنسب بلا منازع** لتكون **مصدر الحقيقة الوحيد (Single Source of Truth - SSOT)** لتخزين المنهج، وتغذية المعلم الذكي، والبحث النصي والدلالي داخل التطبيق أثناء التشغيل (Runtime).

ملفات **Markdown** ممتازة جداً ولكن في **مرحلة إعداد وتأليف المحتوى فقط (Authoring Phase)**، ثم يتم تحويلها وتس كينها داخل RoomDB لتصبح هي المصدر الوحيد والأكيد لكل عمليات التطبيق.

---

### مقارنة تفصيلية: لماذا RoomDB هي المصدر الأكيد الموحد؟

| وجه المقارنة | تخزين المنهج في ملفات Markdown | تخزين المنهج في قاعدة بيانات RoomDB |
| --- | --- | --- |
| هيكلة البيانات والعلاقات | نصوص منبسطة (Flat Files) لا تفهم العلاقات التراتبية (مادة ← صف ← كتاب ← وحدة ← درس ← فقرة) إلا بالتحليل النصي البطيء. | بيانات مهيكلة وتراتبية (Hierarchical)؛ تمكّن المعلم الذكي من الاستعلام بدقة: "هات الفقرة الثانية من درس الخلية في مادة الأحياء للصف الأول الثانوي". |
| أداء وقوة البحث | تطلب قراءة الملفات وتصفحها نصياً (Scan) في الذاكرة RAM، وهو بطيء ولا يدعم المرادفات أو الأخطاء الإملائية بكفاءة. | تدعم محرك FTS4/FTS5 المدمج (Full Text Search)، وهو محرك بحث فوري يسترجع النتائج في أقل من 1 ملي ثانية وبأقل استهلاك للموارد. |
| دقة استرجاع السياق للمعلم الذكي (RAG) | يضطر المعلم الذكي لقراءة ملف كامل أو أجزاء كبيرة، مما يزيد من تكلفة الـ Tokens ويزيد من احتمال تشتت الذكاء الاصطناعي. | استرجاع دقيق للفقرة ذات الصلة (Nodes/Chunks)؛ يتم تغذية الذكاء الاصطناعي فقط بالـ 200 كلمة التي تتحدث عن سؤال الطالب بدقة متناهية. |
| توحيد مصدر البيانات (SSOT) | صعوبة ربط نصوص Mkd بإنجاز الطالب، أو بنك الأسئلة، أو مفاهيم نقاط الضعف، فتضطر لإنشاء قواعد بيانات جانبية (تعدد مصادر). | مصدر واحد موحد يربط: <br>1. تصفح الطالب للدروس <br>2. استعلام المعلم الذكي <br>3. بنك الأسئلة والاختبارات <br>4. تتبع تقدم الطالب ونقاط الضعف. |
| التحديث والصيانة | عند تغيير درس يجب استبدال ملفات وبناء كود يعيد الفهرسة يدوياً. | تحديث صف أو جدول في RoomDB (أو مزامنة قاعدة البيانات من السيرفر) يحدث بسلاسة ودون مساس بباقي المكونات. |

---

### كيف يُحل RoomDB مشكلة "تعدد مصادر البيانات"؟

عند اعتماد **RoomDB** كمرجع أكيد واحد، تصبح بنيتك المعمارية كالآتي:

---

### المعمارية النموذجية الموصى بها (Pipeline)

للحصول على أفضل ما في العالمين (سهولة كتابة Markdown + قوة وأداء RoomDB):

 code Code

downloadcontent_copy

expand_less

```
[مرحلة إعداد المحتوى]              [مرحلة التشغيل - التطبيق]
   (Authoring)                       (Runtime - SSOT)
   
  ملفات Markdown           معالجة وتحويل         قاعدة بيانات RoomDB
 (يكتبها فريق المنهج)  ───────►  (Database Seed) ───────► (المصدر الأكيد والوحيد)
                                                            │
                                        ┌───────────────────┼───────────────────┐
                                        ▼                   ▼                   ▼
                                   واجهة الطالب        المعلم الذكي          محرك البحث
                                  (App Screens)        (AI Tutor RAG)       (FTS Search)
```

---

### دورة حياة استعلام المعلم الذكي من RoomDB خطوة بخطوة

---

### الخلاصة والتوصية

اعتمد **RoomDB** كقاعدة بيانات تشغيلية أساسية ومصدر حقيقة واحد ونهائي للمنهج داخل التطبيق. استخدم الجداول الهيكلية (Grade, Subject, Book, Unit, Lesson, LessonNode) بالإضافة إلى جدول البحث المدمج NodeFtsEntity لضمان أعلى أداء وأقل استهلاك للموارد والـ Tokens عند الاستعلام عبر المعلم الذكي.

طيب كيف اصمم ملفات الماركداون الذي فيه محتوى الكتاب لكي أقدمه للتطبيق ليقوم بتقسيمه حسب الجداول الهيكلية ويحفظها في قاعدة البيانات (لاني مش معقول سوف أدخل كل شيء إلى قاعدة البيانات يدوياً )

وكذلك بالنسبة لبنك الأسئلة سوف أقد اقدم ملفات فيها الآلف الأسئلة والاجوبة

 summarize_auto Action history chevron_right 

 chevron_right 

تصميم ملفات المناهج المكتوبة بـ **Markdown** والأسئلة المكتوبة بـ **JSON / Markdown** بأسلوب مهيكل وموحد يُمكن التطبيق من قراءتها، وتقسيمها، وإدخالها تلقائياً في قاعدة البيانات **RoomDB** عند تشغيل التطبيق (أو عند تحديث البيانات).

---

### أولاً: تصميم ملفات الماركداون للمنهج الدراسي (Textbook Markdown)

لكي يستطيع برنامج التحليل البرمجي في التطبيق (**Parser**) فهم الهيكل وتوزيع البيانات على الجداول (units, lessons, nodes)، نستخدم تقنية **YAML Frontmatter** في بداية كل ملف متبوعة بالعناوين القياسية (#, ##).

#### 📄 نموذج ملف ماركداون لوحدة دراسية (physics_unit1.md):

 code Markdown

downloadcontent_copy

expand_less

```
---
country_id: "ye"
country_name: "اليمن"
grade_id: "g12_sci"
grade_name: "الثالث الثانوي - علمي"
book_id: "book_phy_p1"
book_name: "الفيزياء - الجزء الأول"
unit_id: "u_phy_01"
unit_title: "الوحدة الأولى: الحركة الدائرية والتصادمات"
unit_order: 1
---

# الدرس الأول: كمية التحرك الزاوي (الزخم الزاوي)

- **صفحة:** 12
- **الكود:** `les_phy_u1_l1`
- **الكلمات المفتاحية:** `فيزياء`, `زخم_زاوي`, `قصور_ذاتي`

## المقدمة والشرح
تعتبر كمية التحرك الزاوي من المفاهيم الأساسية في دراسة حركة الأجسام الدوارة حول محور ثابت...

$$ L = I \cdot \omega $$

## القوانين والمفاهيم
- **قانون الزخم الزاوي:** حاصل ضرب لحظة القصور الذاتي $I$ في السرعة الزاوية $\omega$.
- **وحدة القياس:** $kg \cdot m^2 / s$ (كجم.م²/ث).

### مثال محلول (1)
أوجد الزخم الزاوي لقرص كتلته $2\text{ kg}$ ونصف قطره $0.5\text{ m}$ يدور بسرعة زاوية $10\text{ rad/s}$.

---

# الدرس الثاني: الحركة الدائرية المنتظمة والقوة الجاذبة المركزية

- **صفحة:** 18
- **الكود:** `les_phy_u1_l2`
- **الكلمات المفتاحية:** `حركة_دائرية`, `قوة_مركزية`

## مفهوم القوة الجاذبة المركزية
عندما يتحرك جسم في مسار دائري بسرعة ثابتة المقدار، يتغير اتجاه السرعة باستمرار مما يولد تسارعاً مركزياً...
```

---

### ثانياً: تصميم ملفات بنك الأسئلة الوزارية (Question Bank Files)

نظراً لأن بنك الأسئلة يحتوي على **آلاف الأسئلة**، فإن أفضل وأسرع صيغة لنقلها وتغذية التطبيق بها بدون أخطاء هي **ملفات JSON هيكلية** (أو JSON Lines) توضع في مجلد assets/questions/ داخل مشروع الأندرويد أو يُتم تحميلها كملف مضغوط من السيرفر.

#### 📄 نموذج ملف الأسئلة الوزارية (questions_physics_2024.json):

 code JSON

downloadcontent_copy

expand_less

```
{
  "subject_id": "subj_physics",
  "subject_name": "الفيزياء",
  "subject_code": "PHY",
  "sections": [
    {
      "id": "sec_phy_u1",
      "title": "الوحدة الأولى: الحركة الدائرية والتصادمات",
      "order_index": 1
    }
  ],
  "questions": [
    {
      "id": "q_phy_2024_001",
      "subject_id": "subj_physics",
      "section_id": "sec_phy_u1",
      "question_text": "يقاس الزخم الزاوي في النظام الدولي للوحدات بـ:",
      "options": [
        "كجم . م / ث",
        "كجم . م² / ث",
        "نيوتن . م",
        "جول . ث²"
      ],
      "correct_option_index": 1,
      "explanation": "الزخم الزاوي $L = I \\cdot \\omega$ وحدته $kg \\cdot m^2 / s$ بناءً على قانون القصور الذاتي والسرعة الزاوية.",
      "difficulty": "EASY",
      "year": 2024,
      "term_name": "الدور الأول",
      "is_ministerial": true,
      "tags": "وحدات_القياس,الزخم_الزاوي"
    },
    {
      "id": "q_phy_2024_002",
      "subject_id": "subj_physics",
      "section_id": "sec_phy_u1",
      "question_text": "إذا تضاعفت السرعة الزاوية لجسم يدور في مسار دائري مع ثبات نصف القطر، فإن القوة الجاذبة المركزية:",
      "options": [
        "تتضاعف مرتين",
        "تزداد إلى 4 أضعاف",
        "تقل إلى النصف",
        "تبقى ثابتة"
      ],
      "correct_option_index": 1,
      "explanation": "القوة الجاذبة المركزية تتناسب طردياً مع مربع السرعة الزاوية $F = m \\cdot \\omega^2 \\cdot r$، فعند مضاعفة $\\omega$ تزداد $F$ بمقدار $2^2 = 4$ أضعاف.",
      "difficulty": "MEDIUM",
      "year": 2024,
      "term_name": "الدور الأول",
      "is_ministerial": true,
      "tags": "الحركة_الدائرية,القوة_المركزية"
    }
  ]
}
```

---

### ثالثاً: كيف يقوم التطبيق بمعالجة وتقسيم البيانات وتخزينها تلقائياً؟

يتم كتابة ميزة استيراد آلية (**Syllabus & Question Bank Importer**) داخل التطبيق تعمل في الخلفية عبر SyllabusSyncWorker أو عند بدء التشغيل دون التأثير على سرعة الواجهة.

#### 1. آلية تقطيع واستخراج الماركداون في Kotlin:

 code Kotlin

downloadcontent_copy

expand_less

```
object SyllabusMarkdownImporter {

    fun parseAndInsert(content: String, db: AppDatabase) {
        // 1. استخراج الترويسة (Frontmatter)
        val frontmatterRegex = Regex("""^---\s*\n([\s\S]*?)\n---""", RegexOption.MULTILINE)
        val match = frontmatterRegex.find(content) ?: return
        
        val yamlLines = match.groupValues[1].lines()
        val metadata = yamlLines.mapNotNull { line ->
            val parts = line.split(":", limit = 2)
            if (parts.size == 2) parts[0].trim() to parts[1].trim().removeSurrounding("\"") else null
        }.toMap()

        val bookId = metadata["book_id"] ?: "book_default"
        val unitId = metadata["unit_id"] ?: "unit_default"
        val unitTitle = metadata["unit_title"] ?: "الوحدة الدراسية"

        // 2. تقطيع النص بناءً على عناوين الدروس (# الدرس)
        val bodyText = content.replace(frontmatterRegex, "").trim()
        val lessonBlocks = bodyText.split(Regex("""(?=\n#\s+)"""))

        val lessonsList = mutableListOf<LessonEntity>()
        val nodesList = mutableListOf<NodeEntity>()

        lessonBlocks.forEachIndexed { index, block ->
            if (block.isBlank()) return@forEachIndexed
            
            val lines = block.lines()
            val title = lines.firstOrNull { it.startsWith("# ") }?.removePrefix("# ")?.trim() ?: "درس ${index + 1}"
            val lessonId = "${unitId}_l_${index + 1}"
            
            val pageMatch = Regex("""-\s*\*\*صفحة:\*\*\s*(\d+)""").find(block)
            val pageNumber = pageMatch?.groupValues?.get(1)?.toIntOrNull() ?: (index + 1)

            lessonsList.add(
                LessonEntity(
                    id = lessonId,
                    unitId = unitId,
                    title = title,
                    content = block,
                    pageNumber = pageNumber,
                    orderIndex = index + 1
                )
            )

            nodesList.add(
                NodeEntity(
                    id = lessonId,
                    type = "lesson",
                    title = title,
                    content = block,
                    pageNumber = pageNumber,
                    orderIndex = index + 1,
                    parentId = unitId,
                    path = "$unitId/$lessonId",
                    version = 1,
                    bookId = bookId
                )
            )
        }

        // 3. حفظ البيانات في RoomDB داخل Transaction واحدة
        // db.nodeDao().insertAll(nodesList)
        // db.lessonDao().insertAll(lessonsList)
    }
}
```

#### 2. آلية استيراد آلاف الأسئلة دفعة واحدة بأعلى كفاءة (Bulk Transaction):

لكي يتم حفظ **10,000+ سؤال** خلال ثوانٍ معدودة دون تجميد الهاتف:

 code Kotlin

downloadcontent_copy

expand_less

```
suspend fun importQuestionsFromJson(jsonString: String, questionBankDao: QuestionBankDao) {
    withContext(Dispatchers.IO) {
        val json = Json { ignoreUnknownKeys = true }
        val parsedData = json.decodeFromString<QuestionBankJsonData>(jsonString)

        val subject = QuestionBankSubjectEntity(
            id = parsedData.subject_id,
            name = parsedData.subject_name,
            code = parsedData.subject_code,
            totalQuestionsCount = parsedData.questions.size
        )

        val sections = parsedData.sections.map { sec ->
            QuestionBankSectionEntity(
                id = sec.id,
                subjectId = parsedData.subject_id,
                title = sec.title,
                orderIndex = sec.order_index,
                questionsCount = parsedData.questions.count { it.section_id == sec.id }
            )
        }

        val questions = parsedData.questions.map { q ->
            QuestionBankItemEntity(
                id = q.id,
                subjectId = q.subject_id,
                sectionId = q.section_id,
                questionText = q.question_text,
                optionsJson = Json.encodeToString(q.options),
                correctOptionIndex = q.correct_option_index,
                explanation = q.explanation,
                difficulty = q.difficulty,
                year = q.year,
                termName = q.term_name,
                isMinisterial = q.is_ministerial,
                tags = q.tags
            )
        }

        // إدخال دفعة واحدة فائقة السرعة
        questionBankDao.importFullQuestionBank(
            subjects = listOf(subject),
            sections = sections,
            questions = questions
        )
    }
}
```

---

### رابعاً: الفوائد والمميزات لهذه الخطة

thumb_upthumb_down

 lightbulb_tips 

chevron_left

 spark  AI Features  إعداد Room Database  معالج استيراد Markdown  واجهة المعلم الذكي  إضافة مؤشر تقدم الاستيراد  هيكلة اختبارات المحاكاة 

chevron_right

close

mic

add_circle

 arrow_upward_alt 

 Preview  Code 

syncfullscreenmobile_arrow_downInstall

 File explorer searchadd_circlecollapse_all

No matching results

 folder  expand_more  app  more_vert  folder  expand_more  src  more_vert  folder  chevron_right  androidTest  more_vert  folder  chevron_right  java  more_vert  folder  chevron_right  com  more_vert  folder  chevron_right  example  more_vert  draft ExampleInstrumentedTest.kt more_vert  folder  expand_more  main  more_vert  folder  expand_more  java  more_vert  folder  expand_more  com  more_vert  folder  expand_more  example  more_vert  folder  expand_more  data  more_vert  draft AppDatabase.kt more_vert  draft Daos.kt more_vert  draft DatabaseClient.kt more_vert  draft Entities.kt more_vert  draft FtsEntity.kt more_vert  draft GeminiService.kt more_vert  draft NetworkClient.kt more_vert  draft QuestionBankDao.kt more_vert  draft QuestionBankEntities.kt more_vert  draft QuestionBankRepository.kt more_vert  draft RagApi.kt more_vert  draft Repositories.kt more_vert  draft StudentContextManager.kt more_vert  draft SyllabusSyncWorker.kt more_vert  draft YemeniCurriculum.kt more_vert  folder  chevron_right  domain  more_vert  draft SubjectClassifier.kt more_vert  draft UseCases.kt more_vert  folder  expand_more  ui  more_vert  folder  chevron_right  arabicmath  more_vert  draft ArabicMathText.kt more_vert  draft AST.kt more_vert  draft Parser.kt more_vert  draft Tokenizer.kt more_vert  folder  chevron_right  theme  more_vert  draft Color.kt more_vert  draft Theme.kt more_vert  draft Type.kt more_vert  draft ArabicMathJaxView.kt more_vert  draft ArabicMathPlayground.kt more_vert  draft InteractiveIllustrations.kt more_vert  draft MainScreen.kt more_vert  draft MathTextView.kt more_vert  draft SearchScreen.kt more_vert  draft WhiteboardDialog.kt more_vert  folder  expand_more  util  more_vert  draft StudyNotificationHelper.kt more_vert  folder  expand_more  viewmodel  more_vert  draft ViewModels.kt more_vert  draft MainActivity.kt more_vert  folder  chevron_right  res  more_vert  folder  chevron_right  drawable  more_vert  image app_icon_fg.jpg more_vert  code ic_launcher_background.xml more_vert  code ic_launcher_foreground.xml more_vert  folder  chevron_right  font  more_vert  draft amiri_bold.ttf more_vert  draft amiri_regular.ttf more_vert  folder  chevron_right  mipmap-anydpi-v26  more_vert  code ic_launcher_round.xml more_vert  code ic_launcher.xml more_vert  folder  chevron_right  mipmap-hdpi  more_vert  image ic_launcher_round.webp more_vert  image ic_launcher.webp more_vert  folder  chevron_right  mipmap-mdpi  more_vert  image ic_launcher_round.webp more_vert  image ic_launcher.webp more_vert  folder  chevron_right  mipmap-xhdpi  more_vert  image ic_launcher_round.webp more_vert  image ic_launcher.webp more_vert  folder  chevron_right  mipmap-xxhdpi  more_vert  image ic_launcher_round.webp more_vert  image ic_launcher.webp more_vert  folder  chevron_right  mipmap-xxxhdpi  more_vert  image ic_launcher_round.webp more_vert  image ic_launcher.webp more_vert  folder  chevron_right  values  more_vert  code colors.xml more_vert  code strings.xml more_vert  code themes.xml more_vert  folder  chevron_right  xml  more_vert  code backup_rules.xml more_vert  code data_extraction_rules.xml more_vert  code file_paths.xml more_vert  code AndroidManifest.xml more_vert  folder  chevron_right  test  more_vert  folder  chevron_right  java  more_vert  folder  chevron_right  com  more_vert  folder  chevron_right  example  more_vert  draft ExampleRobolectricTest.kt more_vert  draft ExampleUnitTest.kt more_vert  draft GreetingScreenshotTest.kt more_vert  folder  chevron_right  screenshots  more_vert  image greeting.png more_vert  draft .gitignore more_vert  draft build.gradle.kts more_vert  data_object google-services.json more_vert  draft proguard-rules.pro more_vert  folder  chevron_right  assets  more_vert  folder  chevron_right  .aistudio  more_vert  draft .gitignore more_vert  folder  chevron_right  gradle  more_vert  draft libs.versions.toml more_vert  folder  chevron_right  SDLC  more_vert  draft 01-PRD.md more_vert  draft 02-ARCHITECTURE.md more_vert  draft 03-CONTEXT-PACK.md more_vert  draft 04-SPEC-PLAN.md more_vert  draft 05-TESTS-AND-EVALS.md more_vert  draft 06-GUARDRAILS-AND-SECURITY.md more_vert  draft 07-DEPLOYMENT-AND-OBSERVABILITY.md more_vert  draft 08-ROADMAP-AND-MAINTENANCE.md more_vert  draft AGENTS.md more_vert  draft README.md more_vert  draft .env.example more_vert  draft .gitignore more_vert  draft build.gradle.kts more_vert  data_object google-services.json more_vert  draft gradle.properties more_vert  data_object metadata.json more_vert  draft patch2.txt more_vert  draft README.md more_vert  draft settings.gradle.kts more_vert  draft test.kt more_vert  draft TestFts.kt more_vert  draft testRegex.kt more_vert  draft  more_vert 

chevron_left

 draft README.md

close

 draft ViewModels.kt

close

 draft MainScreen.kt

close

 draft QuestionBankEntities.kt

close

 draft QuestionBankDao.kt

close

 draft QuestionBankRepository.kt

close

 draft AppDatabase.kt

close

 draft DatabaseClient.kt

close

 draft Entities.kt

close

 draft Repositories.kt

close

 draft StudentContextManager.kt

close

 draft GeminiService.kt

close

 code AndroidManifest.xml

close

 draft StudyNotificationHelper.kt

close

 draft Daos.kt

close

chevron_right

settings

1

p

 info 54

keyboard_arrow_up

Dismiss all

 info 54

keyboard_arrow_down

 Backend Log Starting build...  Reusing configuration cache.  > Task :app:preBuild UP-TO-DATE  > Task :app:preDebugBuild UP-TO-DATE  > Task :app:generateDebugAssets UP-TO-DATE  > Task :app:mergeDebugNativeDebugMetadata NO-SOURCE  > Task :app:generateDebugResources UP-TO-DATE  > Task :app:generateDebugBuildConfig UP-TO-DATE  > Task :app:processDebugGoogleServices UP-TO-DATE  > Task :app:packageDebugResources UP-TO-DATE  > Task :app:javaPreCompileDebug UP-TO-DATE  > Task :app:kspDebugKotlin UP-TO-DATE  > Task :app:desugarDebugFileDependencies UP-TO-DATE  > Task :app:checkDebugDuplicateClasses UP-TO-DATE  > Task :app:mergeDebugAssets UP-TO-DATE  > Task :app:checkDebugAarMetadata UP-TO-DATE  > Task :app:compressDebugAssets UP-TO-DATE  > Task :app:mapDebugSourceSetPaths UP-TO-DATE  > Task :app:mergeLibDexDebug UP-TO-DATE  > Task :app:createDebugCompatibleScreenManifests UP-TO-DATE  > Task :app:extractDeepLinksDebug UP-TO-DATE  > Task :app:processDebugMainManifest UP-TO-DATE  > Task :app:processDebugManifest UP-TO-DATE  > Task :app:processDebugManifestForPackage UP-TO-DATE  > Task :app:mergeExtDexDebug UP-TO-DATE  > Task :app:mergeDebugJniLibFolders UP-TO-DATE  > Task :app:validateSigningDebug UP-TO-DATE  > Task :app:writeDebugAppMetadata UP-TO-DATE  > Task :app:writeDebugSigningConfigVersions UP-TO-DATE  > Task :app:mergeDebugNativeLibs UP-TO-DATE  > Task :app:mergeDebugResources UP-TO-DATE  > Task :app:stripDebugDebugSymbols UP-TO-DATE  > Task :app:processDebugNavigationResources UP-TO-DATE  > Task :app:compileDebugNavigationResources UP-TO-DATE  > Task :app:parseDebugLocalResources UP-TO-DATE  > Task :app:generateDebugRFile UP-TO-DATE  > Task :app:compileDebugKotlin UP-TO-DATE  > Task :app:processDebugJavaRes UP-TO-DATE  > Task :app:compileDebugJavaWithJavac UP-TO-DATE  > Task :app:mergeDebugJavaResource UP-TO-DATE  > Task :app:processDebugResources UP-TO-DATE  > Task :app:dexBuilderDebug UP-TO-DATE  > Task :app:mergeProjectDexDebug UP-TO-DATE  > Task :app:packageDebug UP-TO-DATE  > Task :app:assembleDebug UP-TO-DATE  > Task :app:createDebugApkListingFileRedirect UP-TO-DATE   BUILD SUCCESSFUL in 1s  39 actionable tasks: 39 up-to-date  Configuration cache entry reused.  Backend Log Build successful.  Backend Log Environment variables updated. Dev server not running.  Backend Log CONNECTED SystemBuild Render End  Backend Log Starting build...  Backend Log Reusing configuration cache.  Backend Log > Task :app:preBuild UP-TO-DATE  Backend Log > Task :app:preDebugBuild UP-TO-DATE  Backend Log > Task :app:mergeDebugNativeDebugMetadata NO-SOURCE  Backend Log > Task :app:processDebugGoogleServices UP-TO-DATE  Backend Log > Task :app:generateDebugBuildConfig UP-TO-DATE  Backend Log > Task :app:generateDebugResources UP-TO-DATE  Backend Log > Task :app:packageDebugResources UP-TO-DATE  Backend Log > Task :app:generateDebugAssets UP-TO-DATE  Backend Log > Task :app:javaPreCompileDebug UP-TO-DATE  Backend Log > Task :app:kspDebugKotlin UP-TO-DATE  Backend Log > Task :app:desugarDebugFileDependencies UP-TO-DATE  Backend Log > Task :app:checkDebugDuplicateClasses UP-TO-DATE  Backend Log > Task :app:mergeDebugAssets UP-TO-DATE  Backend Log > Task :app:checkDebugAarMetadata UP-TO-DATE  Backend Log > Task :app:compressDebugAssets UP-TO-DATE  Backend Log > Task :app:mapDebugSourceSetPaths UP-TO-DATE  Backend Log > Task :app:mergeLibDexDebug UP-TO-DATE  Backend Log > Task :app:createDebugCompatibleScreenManifests UP-TO-DATE  Backend Log > Task :app:extractDeepLinksDebug UP-TO-DATE  Backend Log > Task :app:mergeExtDexDebug UP-TO-DATE  Backend Log > Task :app:mergeDebugJniLibFolders UP-TO-DATE  Backend Log > Task :app:processDebugMainManifest UP-TO-DATE  Backend Log > Task :app:processDebugManifest UP-TO-DATE  Backend Log > Task :app:mergeDebugNativeLibs UP-TO-DATE  Backend Log > Task :app:processDebugManifestForPackage UP-TO-DATE  Backend Log > Task :app:stripDebugDebugSymbols UP-TO-DATE  Backend Log > Task :app:validateSigningDebug UP-TO-DATE  Backend Log > Task :app:writeDebugAppMetadata UP-TO-DATE  Backend Log > Task :app:writeDebugSigningConfigVersions UP-TO-DATE  Backend Log > Task :app:mergeDebugResources UP-TO-DATE  Backend Log > Task :app:processDebugNavigationResources UP-TO-DATE  Backend Log > Task :app:compileDebugNavigationResources UP-TO-DATE  Backend Log > Task :app:parseDebugLocalResources UP-TO-DATE  Backend Log > Task :app:generateDebugRFile UP-TO-DATE  Backend Log > Task :app:compileDebugKotlin UP-TO-DATE  Backend Log > Task :app:processDebugJavaRes UP-TO-DATE  Backend Log > Task :app:compileDebugJavaWithJavac UP-TO-DATE  Backend Log > Task :app:processDebugResources UP-TO-DATE  Backend Log > Task :app:mergeDebugJavaResource UP-TO-DATE  Backend Log > Task :app:dexBuilderDebug UP-TO-DATE  Backend Log > Task :app:mergeProjectDexDebug UP-TO-DATE  Backend Log > Task :app:packageDebug UP-TO-DATE  Backend Log > Task :app:assembleDebug UP-TO-DATE  Backend Log > Task :app:createDebugApkListingFileRedirect UP-TO-DATE  Backend Log BUILD SUCCESSFUL in 1s  Backend Log 39 actionable tasks: 39 up-to-date  Backend Log Configuration cache entry reused.  Backend Log Build successful. 

Finished

Hide preview

Show code editor

Fullscreen

Add files from Google Drive

Insert files (text, images, audio, video) into your prompt.

Take a picture and insert it into your prompt.

Add files

Open editor settings

AI music generation with Lyria

Firestore & Auth with Firebase

Fast image generation & editing with Nano Banana 2

Real-time voice with the Gemini Live API

Turn images into cinematic video with Veo 3

Access real-time info with Search Grounding

Access real-time info with Maps Grounding

Studio-quality 4K images with Nano Banana Pro

The best Gemini model is chosen automatically

Context-aware chat powered by Gemini

Text-to-video generation with Veo 3

Choose exact image aspect ratios

Upload & understand images with Gemini 3.1 Pro

Lightning-fast responses with Gemini 3.1 Flash-Lite

Summarize & extract info from video with Gemini 3.1 Pro

Real-time audio transcription with Gemini 3.5 Flash

Extended reasoning for complex queries with Gemini 3.1 Pro

Close file

Send prompt

Suggestions

Download

Copy to clipboard

Collapse code snippet