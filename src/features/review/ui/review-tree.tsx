"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/shared/ui/ui";
import type { NodeType } from "@/shared/util/domain";
import { NODE_TYPE_LABELS_AR } from "@/shared/util/domain";

export interface TreeNodeDTO {
  id: string;
  type: NodeType;
  typeLabel: string;
  title: string;
  content: string;
  rawBefore: string;
  pageNumber: number | null;
  order: number;
  parentId: string | null;
  path: string;
  tags: string[];
  needsReEmbedding: boolean;
}

export default function ReviewTree({ bookId, nodes }: { bookId: string; nodes: TreeNodeDTO[] }) {
  const byParent = useMemo(() => {
    const m = new Map<string | null, TreeNodeDTO[]>();
    for (const n of nodes) {
      const k = n.parentId;
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(n);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.order - b.order);
    return m;
  }, [nodes]);

  const roots = byParent.get(null) ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(roots[0]?.id ?? null);
  const selected = nodes.find((n) => n.id === selectedId) ?? null;
  const children = selected ? byParent.get(selected.id) ?? [] : [];

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {/* Tree pane */}
      <div className="max-h-[560px] overflow-auto rounded-xl border border-slate-200 bg-slate-50/50 p-2">
        {roots.map((n) => (
          <TreeBranch
            key={n.id}
            node={n}
            byParent={byParent}
            depth={0}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        ))}
      </div>

      {/* Detail / edit / before-after pane */}
      <div className="rounded-xl border border-slate-200 p-4">
        {!selected ? (
          <p className="py-10 text-center text-sm text-slate-400">اختر عقدة من الشجرة.</p>
        ) : (
          <NodeEditor bookId={bookId} node={selected} children={children} />
        )}
      </div>
    </div>
  );
}

function TreeBranch({
  node,
  byParent,
  depth,
  selectedId,
  onSelect,
}: {
  node: TreeNodeDTO;
  byParent: Map<string | null, TreeNodeDTO[]>;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const kids = byParent.get(node.id) ?? [];
  const [open, setOpen] = useState(depth < 1);
  const isSel = selectedId === node.id;
  return (
    <div>
      <div
        className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm transition ${
          isSel ? "bg-blue-100 text-blue-900" : "hover:bg-white"
        }`}
        style={{ paddingInlineStart: `${depth * 14 + 8}px` }}
        onClick={() => onSelect(node.id)}
      >
        {kids.length > 0 ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
            }}
            className="w-4 text-xs text-slate-400"
          >
            {open ? "▾" : "▸"}
          </button>
        ) : (
          <span className="w-4 text-center text-slate-300">•</span>
        )}
        <span className="truncate font-medium text-slate-700">{node.title}</span>
        {node.needsReEmbedding ? <Badge tone="violet">عدِّل · re-embed</Badge> : null}
      </div>
      {open && kids.length > 0 ? (
        <div>
          {kids.map((k) => (
            <TreeBranch
              key={k.id}
              node={k}
              byParent={byParent}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function NodeEditor({
  bookId,
  node,
  children: kids,
}: {
  bookId: string;
  node: TreeNodeDTO;
  children: TreeNodeDTO[];
}) {
  const [title, setTitle] = useState(node.title);
  const [content, setContent] = useState(node.content);
  const [type, setType] = useState<NodeType>(node.type);
  const [pageNumber, setPageNumber] = useState<string>(node.pageNumber?.toString() ?? "");
  const [tab, setTab] = useState<"after" | "before">("after");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [diff, setDiff] = useState(false);

  const changed = title !== node.title || content !== node.content || type !== node.type;

  async function save() {
    setSaving(true);
    setSaved(false);
    await fetch(`/api/books/${bookId}/node`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nodeId: node.id,
        patch: {
          title,
          content,
          type,
          pageNumber: pageNumber === "" ? null : Number(pageNumber),
        },
      }),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Badge tone="slate">{node.typeLabel}</Badge>
        <span className="text-[11px] text-slate-400">{node.path}</span>
      </div>

      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-500">العنوان</span>
        <input
          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">النوع</span>
          <select
            className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
            value={type}
            onChange={(e) => setType(e.target.value as NodeType)}
          >
            {Object.entries(NODE_TYPE_LABELS_AR).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">رقم الصفحة</span>
          <input
            className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
            value={pageNumber}
            onChange={(e) => setPageNumber(e.target.value)}
            inputMode="numeric"
          />
        </label>
      </div>

      {/* Before / After comparison */}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500">المحتوى</span>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1 text-[11px] text-slate-400">
              <input type="checkbox" checked={diff} onChange={(e) => setDiff(e.target.checked)} />
              إبراز الفرق
            </label>
            <div className="flex overflow-hidden rounded-lg border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setTab("after")}
                className={`px-2 py-1 ${tab === "after" ? "bg-slate-900 text-white" : "bg-white text-slate-500"}`}
              >
                الناتج المهيكل
              </button>
              <button
                type="button"
                onClick={() => setTab("before")}
                className={`px-2 py-1 ${tab === "before" ? "bg-slate-900 text-white" : "bg-white text-slate-500"}`}
              >
                Markdown الخام
              </button>
            </div>
          </div>
        </div>
        {tab === "after" ? (
          <textarea
            className="h-40 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs leading-relaxed"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        ) : (
          <pre className="h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-xs leading-relaxed text-slate-600">
            {node.rawBefore}
          </pre>
        )}
        {diff && tab === "after" && changed ? (
          <p className="mt-1 text-[11px] text-amber-600">
            ● المحتوى تغيّر عن النسخة الأصلية — سيُعلَّم needsReEmbedding=true عند الحفظ.
          </p>
        ) : null}
      </div>

      {node.tags.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {node.tags.map((t) => (
            <Badge key={t} tone="blue">{t}</Badge>
          ))}
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!changed || saving}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
        >
          {saving ? "جارٍ الحفظ…" : "حفظ التعديل"}
        </button>
        {saved ? <span className="text-xs text-emerald-600">✓ تم الحفظ</span> : null}
        {kids.length > 0 ? (
          <span className="text-[11px] text-slate-400">{kids.length} عقدة فرعية</span>
        ) : null}
      </div>
    </div>
  );
}
