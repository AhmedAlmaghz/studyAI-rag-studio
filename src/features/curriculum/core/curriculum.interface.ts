import type {
    CurriculumFrontmatter,
    CurriculumLesson,
    CurriculumUploadResult,
    ParsedCurriculum,
    ValidationResult,
} from "./types";

/**
 * Public contract of the Curriculum Import feature.
 *
 * Other features may depend **only** on this interface, never on the concrete
 * `CurriculumService` implementation.
 */
export interface ICurriculumService {
    /** Parse a Markdown string into frontmatter + lessons. */
    parse(markdown: string): ParsedCurriculum;

    /** Validate a parsed curriculum document (or a raw Markdown string). */
    validate(input: ParsedCurriculum | string): ValidationResult;

    /** Persist a curriculum Markdown file as a book + nodes + chunk. */
    save(input: { filename: string; markdown: string }): Promise<CurriculumUploadResult>;
}