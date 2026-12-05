"use client";
import { useMemo, useState } from "react";
import { Eye, EyeOff, Lock, Users, X } from "lucide-react";
import { useApi } from "@/lib/api";
import {
  type ScopedVisibility,
  type UserDirectoryItem,
  visibilityLabels,
} from "@/lib/models";
import { Field } from "./ui";

type Props = {
  visibility: ScopedVisibility;
  audienceIds: string[];
  onChange: (next: {
    visibility: ScopedVisibility;
    audienceIds: string[];
  }) => void;
  label?: string;
};

const OPTIONS: {
  value: ScopedVisibility;
  label: string;
  hint: string;
}[] = [
  { value: "MEMBERS", label: visibilityLabels.MEMBERS, hint: "所有已登录书房成员均可浏览与搜索" },
  { value: "PRIVATE", label: visibilityLabels.PRIVATE, hint: "仅你本人与管理员可见" },
  { value: "ALLOWLIST", label: visibilityLabels.ALLOWLIST, hint: "除本人和管理员外，只对勾选的同学开放" },
  { value: "DENYLIST", label: visibilityLabels.DENYLIST, hint: "除本人和管理员外，勾选的同学不可见" },
];

export function VisibilityPicker({
  visibility,
  audienceIds,
  onChange,
  label = "可见范围（选项 A）",
}: Props) {
  const [search, setSearch] = useState("");
  const needsDirectory = visibility === "ALLOWLIST" || visibility === "DENYLIST";
  const directory = useApi<{ items: UserDirectoryItem[] }>(
    needsDirectory ? `/users/directory?q=${encodeURIComponent(search.trim())}` : null,
  );
  const allUsers = useApi<{ items: UserDirectoryItem[] }>(
    needsDirectory ? "/users/directory" : null,
  );

  const selectedUsers = useMemo(() => {
    const map = new Map(
      [...(allUsers.data?.items ?? []), ...(directory.data?.items ?? [])].map(
        (u) => [u.id, u],
      ),
    );
    return audienceIds.map(
      (uid) =>
        map.get(uid) ?? {
          id: uid,
          username: "",
          nickname: uid.slice(0, 8),
          major: null,
          year: null,
        },
    );
  }, [audienceIds, allUsers.data, directory.data]);

  function toggleUser(uid: string) {
    const exists = audienceIds.includes(uid);
    onChange({
      visibility,
      audienceIds: exists
        ? audienceIds.filter((id) => id !== uid)
        : [...audienceIds, uid],
    });
  }

  return (
    <div className="visibility-picker">
      <Field label={label}>
        <div className="visibility-options">
          {OPTIONS.map((opt) => {
            const active = visibility === opt.value;
            const Icon =
              opt.value === "PRIVATE"
                ? Lock
                : opt.value === "ALLOWLIST"
                  ? Eye
                  : opt.value === "DENYLIST"
                    ? EyeOff
                    : Users;
            return (
              <button
                key={opt.value}
                type="button"
                className={`visibility-option ${active ? "active" : ""}`}
                onClick={() =>
                  onChange({
                    visibility: opt.value,
                    audienceIds:
                      opt.value === "ALLOWLIST" || opt.value === "DENYLIST"
                        ? audienceIds
                        : [],
                  })
                }
              >
                <Icon size={14} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </Field>
      <p className="muted visibility-hint">
        {OPTIONS.find((o) => o.value === visibility)?.hint}
      </p>

      {needsDirectory && (
        <div className="visibility-directory">
          <div className="visibility-chips">
            {selectedUsers.length ? (
              selectedUsers.map((u) => (
                <span key={u.id} className="tag selected-user-chip">
                  {u.nickname}
                  {u.username ? ` (@${u.username})` : ""}
                  <button
                    type="button"
                    aria-label={`移除 ${u.nickname}`}
                    onClick={() => toggleUser(u.id)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))
            ) : (
              <span className="muted">
                {visibility === "ALLOWLIST"
                  ? "尚未指定可见同学（当前仅自己和管理员可见）"
                  : "尚未指定屏蔽名单（当前所有成员可见）"}
              </span>
            )}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索同学昵称、账号或专业…"
          />
          <div className="visibility-user-list">
            {(directory.data?.items ?? []).map((u) => {
              const checked = audienceIds.includes(u.id);
              return (
                <label key={u.id} className="visibility-user-row">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleUser(u.id)}
                  />
                  <span>
                    <strong>{u.nickname}</strong>{" "}
                    <small className="muted">
                      @{u.username}
                      {u.major ? ` · ${u.major}` : ""}
                    </small>
                  </span>
                </label>
              );
            })}
            {directory.loading && <small className="muted">正在搜索成员…</small>}
          </div>
        </div>
      )}
    </div>
  );
}
