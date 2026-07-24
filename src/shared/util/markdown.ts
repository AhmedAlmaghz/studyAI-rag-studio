import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkFrontmatter from "remark-frontmatter";
import { toString } from "mdast-util-to-string";
import matter from "gray-matter";
import type { Root, Heading, Content, Paragraph, List, Code } from "mdast";

/**
 * Stage A — Structural parsing (pure, deterministic, ZERO API cost).
 * We use remark/mdast to turn Markdown into a heading tree (H1..H4) WITH line
 * numbers, so the LLM in Stage B never has to rediscover the skeleton.
 */

export interface RawSection {
    /** Heading depth 1..4 (or 0 for the document body before the first heading). */
    depth: number;
    title: string;
    /** Raw markdown body belonging to this section (children text). */
    body: string;
    /** Inclusive source line range (for the before/after review). */
    lineStart: number;
    lineEnd: number;
    /** Child sections nested under this one. */
    children: RawSection[];
}

export interface FrontMatter {
    page?: number;
    unit?: string;
    lesson?: string;
    [k: string]: unknown;
}

export interface ParsedDocument {
    frontmatter: FrontMatter;
    sections: RawSection[];
    totalLines: number;
}

type NodeWithPosition = { position?: { start: { line: number }; end: { line: number } } };

function lineOf(node: NodeWithPosition | undefined, fallback: number): number {
    return node?.position?.start.line ?? fallback;
}
function endLineOf(node: NodeWithPosition | undefined, fallback: number): number {
    return node?.position?.end.line ?? fallback;
}

function bodyText(children: Content[]): string {
    const parts: string[] = [];
    for (const child of children) {
        if (child.type === "heading") continue;
        parts.push(nodeToMarkdown(child));
    }
    return parts.join("\n\n").trim();
}

/** Tiny serializer — keeps list items, code, and paragraphs as readable text. */
function nodeToMarkdown(node: Content): string {
    switch (node.type) {
        case "paragraph":
        case "heading":
            return toString(node as Paragraph | Heading);
        case "list":
            return (node as List).children
                .map((item, i) => {
                    const t = toString(item).trim();
                    return (node as List).ordered ? `${i + 1}. ${t}` : `- ${t}`;
                })
                .join("\n");
        case "code":
            return (node as Code).value;
        case "blockquote":
            return toString(node);
        case "table":
            return toString(node);
        default:
            return toString(node as Content);
    }
}

/** Recursively fold headings into a tree, grouping following siblings under each heading. */
function buildTree(
    nodes: Content[],
    minDepth: number,
    docEndLine: number,
): RawSection[] {
    const sections: RawSection[] = [];
    let i = 0;
    while (i < nodes.length) {
        const node = nodes[i];
        if (node.type !== "heading" || node.depth < minDepth || node.depth > 4) {
            i++;
            continue;
        }
        const heading = node as Heading;
        const depth = heading.depth;
        const start = lineOf(heading, 1);
        const title = toString(heading).trim() || "(بدون عنوان)";

        // Collect the body nodes until the next heading of equal-or-shallower depth.
        const bodyNodes: Content[] = [];
        let j = i + 1;
        while (j < nodes.length) {
            const n = nodes[j];
            if (n.type === "heading" && (n as Heading).depth <= depth) break;
            bodyNodes.push(n);
            j++;
        }
        const end = endLineOf(nodes[j - 1] ?? heading, docEndLine);

        // Recurse for deeper headings found inside the body.
        const children = buildTree(bodyNodes, depth + 1, end);

        sections.push({
            depth,
            title,
            body: bodyText(bodyNodes),
            lineStart: start,
            lineEnd: end,
            children,
        });
        i = j;
    }
    return sections;
}

export function parseMarkdown(raw: string): ParsedDocument {
    const lines = raw.split(/\r?\n/);
    const totalLines = lines.length;

    const { data: fmData, content } = matter(raw);
    const frontmatter: FrontMatter = {};
    if (fmData && typeof fmData === "object") {
        if (typeof fmData.page === "number") frontmatter.page = fmData.page;
        if (typeof fmData.unit === "string") frontmatter.unit = fmData.unit;
        if (typeof fmData.lesson === "string") frontmatter.lesson = fmData.lesson;
        for (const [k, v] of Object.entries(fmData)) frontmatter[k] = v;
    }

    const tree = unified().use(remarkParse).use(remarkFrontmatter).parse(content) as Root;

    const sections = buildTree(tree.children as Content[], 1, totalLines);
    return { frontmatter, sections, totalLines };
}

/** Flatten the nested section tree (depth-first, preserving order). */
export function flattenSections(sections: RawSection[]): RawSection[] {
    const out: RawSection[] = [];
    const walk = (list: RawSection[]) => {
        for (const s of list) {
            out.push(s);
            walk(s.children);
        }
    };
    walk(sections);
    return out;
}

/** Extract an explicit page number mentioned in text ("صفحة 12", "ص 5", "page 7"). */
export function extractPageNumber(text: string): number | null {
    const patterns = [
        /صفحة\s*(\d{1,4})/i,
        /ص\s*\.?\s*(\d{1,4})/,
        /page\s*(\d{1,4})/i,
        /p\s*\.?\s*(\d{1,4})/i,
    ];
    for (const re of patterns) {
        const m = text.match(re);
        if (m) return Number(m[1]);
    }
    return null;
}