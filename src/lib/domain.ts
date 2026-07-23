/**
 * Canonical enums & lookup tables for the whole app.
 * Using fixed enums here prevents the "السعودية" vs "سعودية" duplication
 * problem called out in the spec — the UI only ever offers these exact ids.
 */

/* ----------------------------- Node taxonomy ----------------------------- */
export const NODE_TYPES = [
  "country",
  "grade",
  "book",
  "unit",
  "lesson",
  "section",
  "exercise",
  "activity",
  "tip",
  "illustration",
  "definition",
  "example",
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

/* -------------- Chunk section type (coarser than node type) -------------- */
export const SECTION_TYPES = [
  "explanation",
  "exercise",
  "activity",
  "tip",
  "illustration",
  "definition",
  "example",
  "summary",
  "intro",
  "other",
] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

/* ------------------------------- Book state ------------------------------ */
export const BOOK_STATUSES = [
  "processing",
  "needs_review",
  "published",
  "failed",
  "needs_reembedding",
  "draft",
] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

export const STATUS_LABELS_AR: Record<BookStatus, string> = {
  processing: "قيد المعالجة",
  needs_review: "بانتظار المراجعة",
  published: "منشور",
  failed: "فشل",
  needs_reembedding: "يحتاج إعادة تضمين جزئية",
  draft: "مسودة",
};

/* ------------------------- Pipeline stages (A–E) ------------------------- */
export const STAGE_NAMES = [
  "parse",
  "enrich",
  "build",
  "embed",
  "validate",
  "save",
] as const;
export type StageName = (typeof STAGE_NAMES)[number];

export const STAGE_LABELS_AR: Record<StageName, string> = {
  parse: "التفكيك الأولي",
  enrich: "الإثراء الدلالي",
  build: "بناء الشجرة والمقاطع",
  embed: "توليد المتجهات",
  validate: "التحقق الصارم",
  save: "الحفظ",
};

/* ------------------------------- Catalogs -------------------------------- */
export interface CatalogItem {
  id: string;
  label: string;
}

export const COUNTRIES: CatalogItem[] = [
  { id: "sa", label: "السعودية" },
  { id: "ae", label: "الإمارات" },
  { id: "eg", label: "مصر" },
  { id: "kw", label: "الكويت" },
  { id: "qa", label: "قطر" },
  { id: "bh", label: "البحرين" },
  { id: "om", label: "عُمان" },
  { id: "jo", label: "الأردن" },
  { id: "iq", label: "العراق" },
  { id: "ye", label: "اليمن" },
  { id: "ps", label: "فلسطين" },
  { id: "lb", label: "لبنان" },
  { id: "sy", label: "سوريا" },
  { id: "sd", label: "السودان" },
  { id: "ly", label: "ليبيا" },
  { id: "tn", label: "تونس" },
  { id: "dz", label: "الجزائر" },
  { id: "ma", label: "المغرب" },
  { id: "mr", label: "موريتانيا" },
];

export const GRADES: CatalogItem[] = [
  { id: "g1", label: "الصف الأول" },
  { id: "g2", label: "الصف الثاني" },
  { id: "g3", label: "الصف الثالث" },
  { id: "g4", label: "الصف الرابع" },
  { id: "g5", label: "الصف الخامس" },
  { id: "g6", label: "الصف السادس" },
  { id: "g7", label: "الصف السابع" },
  { id: "g8", label: "الصف الثامن" },
  { id: "g9", label: "الصف التاسع" },
  { id: "g10", label: "الصف العاشر" },
  { id: "g11_sc", label: "الصف الحادي عشر - علمي" },
  { id: "g11_lit", label: "الصف الحادي عشر - ادبي" },
  { id: "g12_sc", label: "الصف الثاني عشر - علمي" },
  { id: "g12_lit", label: "الصف الثاني عشر - ادبي" },
];

export const SUBJECTS: CatalogItem[] = [
  { id: "math", label: "الرياضيات" },
  { id: "science", label: "العلوم" },
  { id: "arabic", label: "اللغة العربية" },
  { id: "english", label: "اللغة الإنجليزية" },
  { id: "islamic", label: "التربية الإسلامية" },
  { id: "social", label: "الاجتماعيات" },
  { id: "physics", label: "الفيزياء" },
  { id: "chemistry", label: "الكيمياء" },
  { id: "biology", label: "الأحياء" },
  { id: "geology", label: "علوم الأرض" },
  { id: "history", label: "التاريخ" },
  { id: "geography", label: "الجغرافيا" },
  { id: "computer", label: "الحاسب الآلي" },
];

export const NODE_TYPE_LABELS_AR: Record<NodeType, string> = {
  country: "دولة",
  grade: "صف",
  book: "كتاب",
  unit: "وحدة",
  lesson: "درس",
  section: "محور",
  exercise: "تمرين",
  activity: "نشاط",
  tip: "نصيحة",
  illustration: "وسيلة إيضاح",
  definition: "تعريف",
  example: "مثال",
};

/** Coarse node-type -> retrieval section-type mapping. */
export function nodeTypeToSectionType(t: NodeType): SectionType {
  switch (t) {
    case "exercise":
      return "exercise";
    case "activity":
      return "activity";
    case "tip":
      return "tip";
    case "illustration":
      return "illustration";
    case "definition":
      return "definition";
    case "example":
      return "example";
    case "lesson":
    case "section":
    case "unit":
      return "explanation";
    default:
      return "other";
  }
}
