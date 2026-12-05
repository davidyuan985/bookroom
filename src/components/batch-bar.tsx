"use client";
import { useState } from "react";
import { CheckSquare, Download, X } from "lucide-react";
import { Resource, sizeText } from "@/lib/models";
import { ErrorBox } from "./ui";

export function useBatchSelection(items: Resource[]) {
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  function toggleMode() {
    setSelectMode((v) => {
      if (v) setSelectedIds([]);
      return !v;
    });
  }

  function toggleItem(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function selectPage() {
    const pageIds = items.map((r) => r.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of pageIds) next.add(id);
      return [...next].slice(0, 40);
    });
  }

  function clearSelection() {
    setSelectedIds([]);
  }

  return {
    selectMode,
    selectedIds,
    toggleMode,
    toggleItem,
    selectPage,
    clearSelection,
  };
}

export function BatchDownloadBar({
  items,
  selectMode,
  selectedIds,
  onToggleMode,
  onSelectPage,
  onClear,
}: {
  items: Resource[];
  selectMode: boolean;
  selectedIds: string[];
  onToggleMode: () => void;
  onSelectPage: () => void;
  onClear: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const selectedItems = items.filter((r) => selectedIds.includes(r.id));
  const totalBytes = selectedItems.reduce((sum, r) => sum + (r.totalSize || r.fileSize || 0), 0);

  async function handleBatchDownload() {
    if (!selectedIds.length || downloading) return;
    setDownloading(true);
    setError("");
    try {
      const res = await fetch("/api/resources/batch-download", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ resourceIds: selectedIds }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || `打包下载失败（${res.status}）`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `书房资料打包-${selectedIds.length}份.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="batch-bar-wrap">
      <div className="batch-bar">
        <button
          type="button"
          className={`button ${selectMode ? "" : "secondary"}`}
          onClick={onToggleMode}
        >
          <CheckSquare size={15} />
          {selectMode ? "退出批量" : "批量下载"}
        </button>
        {selectMode && (
          <>
            <button type="button" className="button secondary" onClick={onSelectPage}>
              全选本页
            </button>
            {selectedIds.length > 0 && (
              <button type="button" className="button secondary" onClick={onClear}>
                <X size={14} />
                清空
              </button>
            )}
            <span className="batch-summary">
              已选 <strong>{selectedIds.length}</strong>/40 份
              {totalBytes > 0 ? ` · 约 ${sizeText(totalBytes)}` : ""}
            </span>
            <button
              type="button"
              className="button"
              disabled={selectedIds.length === 0 || downloading}
              onClick={handleBatchDownload}
            >
              <Download size={15} />
              {downloading ? "正在打包 ZIP…" : "打包下载 (.zip)"}
            </button>
          </>
        )}
      </div>
      <ErrorBox message={error} />
    </div>
  );
}
