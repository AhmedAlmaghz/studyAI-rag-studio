/**
 * Curriculum (Markdown) service (Phase 9).
 *
 * Mirrors the Kotlin `SyllabusMarkdownImporter` from the QA reference
 * conversation. The expected Markdown shape is:
 *
 * ---
 * country_id: "ye"
 * grade_id: "g12_sc"
 * book_id: "book_phy_p1"
 * unit_id: "u_phy_01"
 * unit_title: "..."
 * unit_order: 1
 * ---
 *
 * # الدرس الأول: ...
 * - **صفحة:** 12
 * - **الكود:** `les_...`
 * - **الكلمات المفتاحية:** `...`
 *
 * ## ...
 *
 * ---
 *
 * # الدرس الثاني: ...
 */
import matter from "gray-matter";

export interface CurriculumFrontmatter {
    country_id?: string;
    country_name?: string;
    grade_id?: string;
    grade_name?: string;
    book_id?: string;
    book_name?: string;
    unit_id?: string;
    unit_title?: string;
    unit_order?: number;
    [k: string]: unknown;
}

export interface CurriculumLesson {
    /** Auto-generated stable id (unitId_l_index). */
    id: string;
    /** Lesson title taken from the "# " heading. */
    title: string;
    /** Page number extracted from "- **صفحة:** 12" line if present. */
    pageNumber: number;
    /** Code from "- **الكود:** `xxx`" if present. */
    code?: string;
    /** Tags from "- **الكلمات المفتاحية:**" if present. */
    keywords: string[];
    /** Raw markdown body for this lesson (heading + content). */
    rawMarkdown: string;
    /** 1-based lesson index within the unit. */
    orderIndex: number;
    /** Inclusive source line range in the original file. */
    sourceLineStart: number;
    sourceLineEnd: number;
}

export interface ParsedCurriculum {
    frontmatter: CurriculumFrontmatter;
    lessons: CurriculumLesson[];
    totalLines: number;
}

/* ----------------------- Frontmatter parsing ----------------------- */

export function parseFrontmatter(raw: string): {
    frontmatter: CurriculumFrontmatter;
    body: string;
} {
    const { data, content } = matter(raw);
    const fm: CurriculumFrontmatter = {};
    if (data && typeof data === "object") {
        for (const [k, v] of Object.entries(data)) fm[k] = v;
    }
    return { frontmatter: fm, body: content };
}

/* ----------------------- Lesson splitting ----------------------- */

const LESSON_HEADING = /^#\s+(.+?)\s*$/m;

export function splitLessons(
    body: string,
    unitId: string,
): CurriculumLesson[] {
    // Find every "# " heading that starts a new lesson.
    const lines = body.split(/\r?\n/);
    const headingLines: number[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (/^#\s+\S/.test(lines[i])) headingLines.push(i);
    }
    if (headingLines.length === 0) return [];

    const lessons: CurriculumLesson[] = [];
    for (let i = 0; i < headingLines.length; i++) {
        const startLine = headingLines[i];
        const endLine = i + 1 < headingLines.length ? headingLines[i + 1] - 1 : lines.length - 1;
        const block = lines.slice(startLine, endLine + 1).join("\n").trimEnd();
        if (!block) continue;
        const title = lines[startLine].replace(/^#\s+/, "").trim();
        const lesson: CurriculumLesson = {
            id: `${unitId}_l_${i + 1}`,
            title,
            pageNumber: i + 1,
            rawMarkdown: block,
            keywords: [],
            orderIndex: i + 1,
            sourceLineStart: startLine + 1, // 1-based for the UI
            sourceLineEnd: endLine + 1,
        };

        // Extract page number from the meta lines.
        const pageMatch = block.match(/-\s*\*\*صفحة:\*\*\s*(\d+)/);
        if (pageMatch) lesson.pageNumber = Number(pageMatch[1]);

        // Extract lesson code if present.
        const codeMatch = block.match(/-\s*\*\*الكود:\*\*\s*`([^`]+)`/);
        if (codeMatch) lesson.code = codeMatch[1];

        // Extract keywords (backticks separated by commas).
        const kwMatch = block.match(/-\s*\*\*الكلمات المفتاحية:\*\*\s*`([^`]+)`/);
        if (kwMatch) {
            lesson.keywords = kwMatch[1]
                .split(/[,\s]+/)
                .map((s) => s.trim())
                .filter(Boolean);
        }

        lessons.push(lesson);
    }
    return lessons;
}

/* ----------------------- Top-level parser ----------------------- */

export function parseCurriculumMarkdown(raw: string): ParsedCurriculum {
    const lines = raw.split(/\r?\n/);
    const { frontmatter, body } = parseFrontmatter(raw);
    const unitId = String(frontmatter.unit_id ?? "unit_default");
    const lessons = splitLessons(body, unitId);
    return { frontmatter, lessons, totalLines: lines.length };
}

/* ----------------------- Validation ----------------------- */

export interface ValidationResult {
    ok: boolean;
    errors: string[];
    warnings: string[];
}

export function validateCurriculum(parsed: ParsedCurriculum): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!parsed.frontmatter.country_id)
        errors.push("country_id مفقود في الترويسة (YAML frontmatter)");
    if (!parsed.frontmatter.grade_id)
        errors.push("grade_id مفقود في الترويسة (YAML frontmatter)");
    if (!parsed.frontmatter.book_id)
        errors.push("book_id مفقود في الترويسة (YAML frontmatter)");
    if (!parsed.frontmatter.unit_id)
        errors.push("unit_id مفقود في الترويسة (YAML frontmatter)");
    if (!parsed.frontmatter.unit_title)
        errors.push("unit_title مفقود في الترويسة (YAML frontmatter)");

    if (parsed.lessons.length === 0) {
        errors.push("لا توجد دروس في الملف (تأكد من وجود عناوين # على الأقل)");
    }

    // Warn if any lesson is missing a page number.
    for (const l of parsed.lessons) {
        if (!l.pageNumber || l.pageNumber < 1) {
            warnings.push(`الدرس "${l.title}" يفتقر إلى رقم صفحة صحيح`);
        }
    }

    return { ok: errors.length === 0, errors, warnings };
}
