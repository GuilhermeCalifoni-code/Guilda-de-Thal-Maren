import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { selectedRouteId } from "../app/routes";
import { useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Profile } from "../app/roles";
import { supabase } from "../lib/supabase";
import { peg } from "../lib/rules";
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
    [localChar, setLocalChar] = useState(""),
    [showForm, setShowForm] = useState(false),
    [editing, setEditing] = useState(""),
    [dialog, setDialog] = useState<{
      title: string;
      content: ReactNode;
      action?: () => void;
    } | null>(null),
    [difficultyFilter, setDifficultyFilter] = useState(""),
    [bandFilter, setBandFilter] = useState(""),
    [sheetTab, setSheetTab] = useState("combat"),
    [sheetEditing, setSheetEditing] = useState(false);
  const router = useNavigate(),
    location = useLocation();
  const routeId = selectedRouteId(location.pathname);
  const urlSelected = page === "missions" || page === "library";
  const base = page === "missions" ? "/contratos" : "/biblioteca";
  const selected = urlSelected
    ? routeId ||
      (new URLSearchParams(location.search).get("fechado") === "1"
        ? "none"
        : "")
    : localSelected;
  const selectedChar = page === "characters" ? routeId : localChar;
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
  const setSelectedChar = (id: string) => {
    if (page === "characters")
      router(id ? "/personagens/" + encodeURIComponent(id) : "/personagens");
    else setLocalChar(id);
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
      setSheetEditing(false);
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
  const chars = data.characters.filter((c) => c.owner_id === uid),
    char = chars.find((c) => c.id === selectedChar) || chars[0],
    mine = data.reservations.filter((r) => r.owner_id === uid),
    open = data.missions.filter(
      (m) =>
        m.status === "open" && new Date(m.starts_at).getTime() > Date.now(),
    ),
    wallet = data.credits.find((c) => c.owner_id === uid),
    balance = wallet?.unlimited ? "Ilimitados" : (wallet?.balance ?? 0),
    eligible = chars.filter((c) => c.level < 20 && c.peg >= peg[c.level]),
    myMissions = mine.filter((r) => r.status === "reserved"),
    charOptions = chars.map(
      (c) => [c.id, c.name + " · Nv. " + c.level] as [string, string],
    ),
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
  const picker = (
    <label>
      Personagem para esta ação
      <select
        disabled={!chars.length || loading}
        value={char?.id || ""}
        onChange={(e) => setSelectedChar(e.target.value)}
      >
        {chars.length ? (
          charOptions.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))
        ) : (
          <option value="">Crie um personagem primeiro</option>
        )}
      </select>
    </label>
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
  useEffect(() => {
    if (
      page === "missions" &&
      selected &&
      selected !== "none" &&
      window.matchMedia("(max-width:1100px)").matches
    ) {
      document.getElementById("opened-contract")?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    }
  }, [page, selected]);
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
    selectedChar,
    setSelectedChar,
    showForm,
    setShowForm,
    editing,
    setEditing,
    dialog,
    setDialog,
    difficultyFilter,
    setDifficultyFilter,
    bandFilter,
    setBandFilter,
    sheetTab,
    setSheetTab,
    sheetEditing,
    setSheetEditing,
    ask,
    admin,
    staff,
    refresh,
    act,
    submit,
    chars,
    char,
    mine,
    open,
    wallet,
    balance,
    eligible,
    myMissions,
    charOptions,
    match,
    feedback,
    picker,
    guide,
    searchbox,
    setVtt,
    setError,
    setNotice,
  };
}
