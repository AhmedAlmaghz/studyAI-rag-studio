// This file is a re-export shim. The actual implementation has been migrated to
// src/features/curriculum/. Import from the feature module directly in new code.
export {
  parseFrontmatter,
  splitLessons,
  parseCurriculumMarkdown,
  validateCurriculum,
  CurriculumService,
} from "@/features/curriculum/domain/curriculum.service";
export type {
  CurriculumFrontmatter,
  CurriculumLesson,
  ParsedCurriculum,
  ValidationResult,
  CurriculumUploadResult,
} from "@/features/curriculum/core/types";
export type { ICurriculumService } from "@/features/curriculum/core/curriculum.interface";
