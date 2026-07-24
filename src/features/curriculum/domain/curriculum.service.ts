/**
 * Curriculum Import — Domain layer.
 *
 * Business logic for parsing simplified Markdown curriculum files (YAML
 * frontmatter + "# " lesson headings), validating them, and persisting them
 * as a lightweight book + nodes + chunk record (distinct from the full
 * ingestion pipeline).
 *
 * Migrated from `src/lib/curriculum.ts` + the inline DB writes that lived in
 * `src/app/api/curriculum/upload/route.ts`.
 */
import matter from "gray-matter";
import { revalidatePath } from "next/cache";
import { uuid } from "@/shared/util/util";
import type { ICurriculumService } from "../core/curriculum.interface";
import type {
    CurriculumFrontmatter,
    CurriculumLesson,
    ParsedCurriculum,
    ValidationResult,
    CurriculumUploadResult,
} from "../core/types";
import { CurriculumRepository, type SaveInput } from "../data/curriculum.repository";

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

export function splitLessons(body: string, unitId: string): CurriculumLesson[] {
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

/* ------------------------- Public service API ------------------------- */

export class CurriculumService implements ICurriculumService {
    constructor(private readonly repo: CurriculumRepository = new CurriculumRepository()) { }

    parse(markdown: string): ParsedCurriculum {
        return parseCurriculumMarkdown(markdown);
    }

    validate(input: ParsedCurriculum | string): ValidationResult {
        const parsed = typeof input === "string" ? this.parse(input) : input;
        return validateCurriculum(parsed);
    }

    async save(input: { filename: string; markdown: string }): Promise<CurriculumUploadResult> {
        const raw = input.markdown;
        const parsed = this.parse(raw);
        const validation = this.validate(parsed);
        if (!validation.ok) {
            // The API route surfaces validation errors separately; the service
            // throws so callers can decide how to present them.
            const err = new Error("الملف لا يطابق صيغة المنهج المعتمدة");
            (err as Error & { validation?: ValidationResult }).validation = validation;
            throw err;
        }

        const fm = parsed.frontmatter;
        const countryId = String(fm.country_id ?? "ye");
        const gradeId = String(fm.grade_id ?? "g12_sc");
        const bookId = String(fm.book_id ?? "book_default");
        const unitId = String(fm.unit_id ?? "unit_default");
        const unitTitle = String(fm.unit_title ?? "وحدة بدون عنوان");
        const unitOrder = Number(fm.unit_order ?? 0);
        const subjectSlug = String(fm.book_id ?? "default");

        const existingBook = await this.repo.findExistingBook({
            countryId,
            gradeId,
            subjectSlug,
            unitTitle,
        });

        const newBookId = existingBook?.id ?? uuid();
        const bookVersion = (existingBook?.version ?? 0) + 1;

        const saveInput: SaveInput = {
            fileName: input.filename,
            raw,
            parsed,
            countryId,
            gradeId,
            bookId,
            unitId,
            unitTitle,
            unitOrder,
            subjectSlug,
            warnings: validation.warnings,
        };

        if (!existingBook) {
            await this.repo.insertBook(saveInput, newBookId);
        } else {
            await this.repo.bumpBook(existingBook.id, saveInput, bookVersion);
        }

        await this.repo.replaceNodes(newBookId, saveInput, bookVersion);
        await this.repo.replaceChunk(newBookId, saveInput, bookVersion);

        revalidatePath("/books");
        revalidatePath(`/books/${newBookId}`);
        revalidatePath("/curriculum");

        return this.repo.buildResult(saveInput, newBookId, bookVersion);
    }
}