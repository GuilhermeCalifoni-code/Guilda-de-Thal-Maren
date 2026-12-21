import { useState, type FormEvent, type ReactNode } from "react";
import { selectedRouteId } from "../app/routes";
import { useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Profile } from "../app/roles";
import { supabase } from "../lib/supabase";
import { Dialog } from "../components/portal";
import { guildRpc, invalidateAction } from "../lib/rpc";
import { usePortalData } from "../lib/queries";
export function usePortalFeature({
  page,
  uid,
  profile,
  navigate,
}: {
  page: string;
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [actionError, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("Todos"),
    [localSelected, setLocalSelected] = useState(""),
    [showForm, setShowForm] = useState(false),
    [editing, setEditing] = useState(""),
    [dialog, setDialog] = useState<{
      title: string;
      content: ReactNode;
      action?: () => void;
    } | null>(null);
  const router = useNavigate(),
    location = useLocation();
  const routeId = selectedRouteId(location.pathname);
  const urlSelected = page === "library";
  const base = "/biblioteca";
  const selected = urlSelected
    ? routeId ||
      (new URLSearchParams(location.search).get("fechado") === "1"
        ? "none"
        : "")
    : localSelected;
  const setSelected = (id: string) => {
    if (!urlSelected) return setLocalSelected(id);
    const path =
      id === "none"
        ? base + "?fechado=1"
        : id
          ? base + "/" + encodeURIComponent(id)
          : base;
    if (location.pathname + location.search !== path) router(path);
  };
  const setVtt = (value: { id: string; mode: "player" | "gm" }) =>
    router(
      "/mesa/" +
        encodeURIComponent(value.id) +
        (value.mode === "gm" ? "?modo=gm" : ""),
    );
  const ask = (title: string, content: ReactNode, action: () => void) =>
    setDialog({ title, content, action });
  const admin = profile.role === "admin" || profile.role === "super_admin",
    staff = admin || profile.role === "gm";
  const {
    data,
    loading,
    error: queryError,
    refresh,
  } = usePortalData(page, uid, profile.role);
  const error = actionError || queryError;
  const queryClient = useQueryClient();
  async function act(
    action: string,
    body: Record<string, unknown>,
    message = "Alteração registrada.",
    form?: HTMLFormElement,
  ) {
    if (busy || !supabase) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await guildRpc(action, body);
      form?.reset();
      setEditing("");
      setNotice(message);
      await invalidateAction(queryClient, uid, profile.role, action);
    } catch (e) {
      setError((e as Error).message || "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }
  function submit(
    e: FormEvent<HTMLFormElement>,
    action: string,
    make: (d: FormData) => Record<string, unknown>,
    message?: string,
  ) {
    e.preventDefault();
    try {
      void act(
        action,
        make(new FormData(e.currentTarget)),
        message,
        e.currentTarget,
      );
    } catch (err) {
      setError((err as Error).message);
    }
  }
  const open = data.missions.filter(
      (m) =>
        m.status === "open" && new Date(m.starts_at).getTime() > Date.now(),
    ),
    wallet = data.credits.find((c) => c.owner_id === uid),
    balance = wallet?.unlimited ? "Ilimitados" : (wallet?.balance ?? 0),
    match = (s: string) =>
      s.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"));
  const feedback = (
    <>
      {dialog && (
        <Dialog
          title={dialog.title}
          onClose={() => setDialog(null)}
          action={
            dialog.action
              ? () => {
                  const action = dialog.action;
                  setDialog(null);
                  action?.();
                }
              : undefined
          }
        >
          {dialog.content}
        </Dialog>
      )}
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {loading && (
        <p className="portal-loading" role="status">
          Consultando registros da Guilda…
        </p>
      )}
    </>
  );
  const guide = (
    title: string,
    body: ReactNode,
    action?: { label: string; page: string },
  ) => (
    <aside className="context-guide">
      <span className="guide-mark" aria-hidden="true">
        ◇
      </span>
      <div>
        <strong>{title}</strong>
        <p>{body}</p>
      </div>
      {action && (
        <button
          type="button"
          className="guide-link"
          onClick={() => navigate(action.page)}
        >
          {action.label} →
        </button>
      )}
    </aside>
  );
  const searchbox = (placeholder: string, options: string[]) => (
    <div className="portal-toolbar">
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="portal-tabs">
        {["Todos", ...options].map((o) => (
          <button
            key={o}
            className={filter === o ? "active" : ""}
            onClick={() => setFilter(o)}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
  return {
    data,
    loading,
    busy,
    error,
    notice,
    search,
    setSearch,
    filter,
    setFilter,
    selected,
    setSelected,
    showForm,
    setShowForm,
    editing,
    setEditing,
    dialog,
    setDialog,
    ask,
    admin,
    staff,
    refresh,
    act,
    submit,
    open,
    wallet,
    balance,
    match,
    feedback,
    guide,
    searchbox,
    setVtt,
    setError,
    setNotice,
  };
}
