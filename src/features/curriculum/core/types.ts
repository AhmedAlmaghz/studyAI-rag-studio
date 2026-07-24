/**
 * Curriculum Import — Core types.
 *
 * Pure type definitions for the simplified curriculum Markdown import
 * feature. No runtime logic, no I/O.
 */

/** YAML frontmatter at the top of a curriculum Markdown file. */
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

/** A single lesson parsed from a "# " heading block. */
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

/** The full parsed curriculum document. */
export interface ParsedCurriculum {
    frontmatter: CurriculumFrontmatter;
    lessons: CurriculumLesson[];
    totalLines: number;
}

/** Validation outcome for a parsed curriculum document. */
export interface ValidationResult {
    ok: boolean;
    errors: string[];
    warnings: string[];
}

/** Result returned by `ICurriculumService.save()`. */
export interface CurriculumUploadResult {
    ok: boolean;
    fileName: string;
    bookId: string;
    unitId: string;
    unitTitle: string;
    lessonsCount: number;
    version: number;
    warnings: string[];
}