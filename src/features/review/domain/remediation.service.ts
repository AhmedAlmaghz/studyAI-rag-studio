/**
 * Review — Remediation diagnostic engine.
 *
 * Pure function over stored book data: takes validation findings +
 * nodes + chunks, returns a list of `RemediationItem` (location,
 * instructions, and — where safe — a proposed auto-fix).
 *
 * The implementation is migrated from `src/lib/remediation.ts` with
 * the same algorithms. The split into a feature service lets the
 * review UI resolve it through the DI container while keeping the
 * `applyRemediation` write path in the review service.
 */
import type { ContentNode, ValidationFinding } from "@/shared/util/schemas";
import type { LiteChunk } from "@/shared/storage/types";
import type { RemediationItem, AutoFixKind } from "../core/types";
import type { IRemediationService } from "../core/remediation.interface";

function linesOf(node: ContentNode | undefined): string | null {
    if (!node || node.sourceLineStart == null || node.sourceLineEnd == null) return null;
    return `الأسطر ${node.sourceLineStart}–${node.sourceLineEnd}`;
}

function locForChunk(
    chunk: LiteChunk | undefined,
    nodeById: Map<string, ContentNode>,
): RemediationItem["location"] {
    if (!chunk) return { nodeTitle: null, nodePath: null, sourceLines: null, preview: null };
    const node = nodeById.get(chunk.sourceNodeId);
    return {
        nodeTitle: node?.title ?? null,
        nodePath: node?.path ?? null,
        sourceLines: linesOf(node),
        preview: (chunk.text ?? "").slice(0, 180),
    };
}

function diagnoseOne(
    f: ValidationFinding,
    nodeById: Map<string, ContentNode>,
    chunkById: Map<string, LiteChunk>,
): RemediationItem {
    const base: RemediationItem = {
        key: `${f.code}-${f.nodeId ?? f.chunkId ?? Math.random().toString(36).slice(2, 7)}`,
        code: f.code,
        level: f.level,
        title: "",
        diagnosis: f.message,
        instructions: "",
        location: { nodeTitle: null, nodePath: null, sourceLines: null, preview: null },
        autoFix: null,
    };

    if (f.code === "ORPHAN_NODE" && f.nodeId) {
        const node = nodeById.get(f.nodeId);
        const fallbackParent = null; // attach to book root
        base.title = "عقدة يتيمة (مرجع أصل غير صحيح)";
        base.diagnosis = `العقدة «${node?.title ?? "?"}» تشير إلى أصل (parentId) غير موجود في الشجرة.`;
        base.instructions = "اربطها بعقدة أصل موجودة، أو اجعلها عقدة جذرية تحت الكتاب مباشرة.";
        base.location = {
            nodeTitle: node?.title ?? null,
            nodePath: node?.path ?? null,
            sourceLines: linesOf(node),
            preview: (node?.content ?? "").slice(0, 180) || null,
        };
        base.autoFix = {
            kind: "relink_orphan",
            label: "ربط بالجذر تلقائياً",
            consequence:
                "سيُعاد ضبط الأصل إلى جذر الكتاب (parentId = null) فتصبح العقدة مستوىً أعلى. " +
                "راجع موقعها يدوياً بعد ذلك إن لزم.",
            payload: { nodeId: f.nodeId, newParentId: fallbackParent },
        };
        return base;
    }

    if (f.code === "PAGE_ORDER" && f.nodeId) {
        const node = nodeById.get(f.nodeId);
        base.title = "تراجع في ترقيم الصفحات";
        base.diagnosis = f.message;
        base.instructions =
            "تأكد أن أرقام الصفحات تصاعدية داخل الكتاب. عدّل الرقم من لوحة المراجعة إن كان خطأً مطبعياً.";
        base.location = {
            nodeTitle: node?.title ?? null,
            nodePath: node?.path ?? null,
            sourceLines: linesOf(node),
            preview: null,
        };
        base.autoFix = {
            kind: "accept",
            label: "قبول كتحذير",
            consequence: "ترقيم الصفحات تحذير غير حاجب؛ سيُعلَّم كمقبول ولا يمنع النشر.",
            payload: {},
        };
        return base;
    }

    if (f.code === "EMBEDDING_DIM" && f.chunkId) {
        const chunk = chunkById.get(f.chunkId);
        base.title = "بُعد متجه خاطئ";
        base.diagnosis = f.message;
        base.instructions = "أعد توليد متجهات هذا المقطع (يجب أن يكون 1536). استخدم زر «إعادة تضمين المعلّقة».";
        base.location = locForChunk(chunk, nodeById);
        return base;
    }

    if (f.code === "NODE_SCHEMA" || f.code === "CHUNK_SCHEMA") {
        base.title = "بيانات لا تطابق المخطط (Zod)";
        base.diagnosis = f.message;
        base.instructions =
            "راجع الحقل المذكور في الرسالة وعدّله من لوحة المراجعة ليتوافق مع المخطط المطلوب.";
        base.location = f.nodeId
            ? (() => {
                const node = nodeById.get(f.nodeId);
                return {
                    nodeTitle: node?.title ?? null,
                    nodePath: node?.path ?? null,
                    sourceLines: linesOf(node),
                    preview: (node?.content ?? "").slice(0, 180) || null,
                };
            })()
            : f.chunkId
                ? locForChunk(chunkById.get(f.chunkId), nodeById)
                : base.location;
        return base;
    }

    // fallback — generic error/warning with no auto-fix.
    base.title = f.code || "تنبيه";
    base.instructions = "راجع البيانات في لوحة المراجعة وعالج المشكلة يدوياً.";
    return base;
}

export class RemediationService implements IRemediationService {
    diagnose(
        findings: ValidationFinding[],
        nodes: ContentNode[],
        chunks: LiteChunk[],
    ): RemediationItem[] {
        const nodeById = new Map(nodes.map((n) => [n.id, n]));
        const chunkById = new Map(chunks.map((c) => [c.chunkId, c]));
        const items: RemediationItem[] = [];

        // 1) DUPLICATE content — recompute from chunks so we group all copies of the
        //    same text into ONE actionable item (the raw finding fires per copy).
        const byHash = new Map<string, LiteChunk[]>();
        for (const c of chunks) {
            const arr = byHash.get(c.contentHash);
            if (arr) arr.push(c);
            else byHash.set(c.contentHash, [c]);
        }
        for (const [hash, group] of byHash) {
            if (group.length < 2) continue;
            const keep = group[0];
            const remove = group.slice(1);
            const node = nodeById.get(keep.sourceNodeId);
            items.push({
                key: `dup-${hash.slice(0, 10)}`,
                code: "DUPLICATE_HASH",
                level: "error",
                title: `محتوى مكرر (${group.length} مقاطع متطابقة تماماً)`,
                diagnosis:
                    `توجد ${group.length} مقاطع بنصٍّ مطابق تماماً (نفس contentHash). هذا يضخّم فهرس المتجهات ` +
                    `ويعيد محرك البحث نفس النتيجة عدّة مرات، ويهدر مساحة والتكلفة.`,
                instructions:
                    "إن كان التكرار مقصوداً (نفس التمرين في موقعين مختلفين) فعدّل إحدى النسخ لتمييزها. " +
                    "أو استخدم الإصلاح التلقائي لإبقاء نسخة واحدة وحذف الباقي — وهو آمن لأن المحتوى متطابق حرفياً.",
                location: locForChunk(keep, nodeById),
                autoFix: {
                    kind: "dedupe_chunks",
                    label: "إزالة التكرار تلقائياً",
                    consequence:
                        `سيُحذف ${remove.length} مقطع مكرر (المحتوى متطابق تماماً، فلا فقد لأي معلومة). ` +
                        `تبقى نسخة واحدة. سيُعاد التحقق فوراً، وإن لم تبقَ أخطاء أخرى يُفتح زر النشر.`,
                    payload: {
                        keepChunkId: keep.chunkId,
                        removeChunkIds: remove.map((c) => c.chunkId),
                    },
                },
            });
            void node;
        }

        // 2) remaining findings (skip DUPLICATE_HASH — handled above)
        for (const f of findings) {
            if (f.code === "DUPLICATE_HASH") continue;
            items.push(diagnoseOne(f, nodeById, chunkById));
        }
        return items;
    }
}

export { AutoFixKind };
