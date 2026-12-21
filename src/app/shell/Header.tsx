import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { canLeaveDraft } from "../../lib/draftGuard";
import { plural } from "../../lib/format";
import { useNotifications } from "../../lib/queries";
import type { Notice } from "../../lib/types";
import { paths } from "../routes";
import { rank, roleNames, sections, type Profile } from "../roles";
import { ShellIcon } from "./Icon";

const mainIds = [
  "home",
  "missions",
  "characters",
  "market",
  "library",
  "rumors",
  "archive",
];
export function Header({
  uid,
  profile,
  onSecurity,
  onLogout,
  logoutBusy,
  logoutError,
}: {
  uid: string;
  profile: Profile;
  onSecurity: () => void;
  onLogout: () => void;
  logoutBusy: boolean;
  logoutError: string;
}) {
  const [menu, setMenu] = useState<"navigation" | "avatar" | null>(null);
  const root = useRef<HTMLElement>(null);
  const location = useLocation();
  const notices = useNotifications({ uid, role: profile.role });
  const unread = ((notices.data || []) as Notice[]).filter(
    (n) => !n.read_at,
  ).length;
  const destinations = mainIds.map((id) =>
    sections.find((section) => section.id === id)!,
  );
  const management = sections.filter(
    (section) => section.min !== undefined && rank[profile.role] >= section.min,
  );
  const initials =
    profile.display_name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "A";
  useEffect(() => {
    setMenu(null);
  }, [location.pathname]);
  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setMenu(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(null);
        root.current
          ?.querySelector<HTMLButtonElement>(
            menu === "avatar" ? ".ln-avatar" : ".ln-menu-toggle",
          )
          ?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  const list = (mobile = false) =>
    destinations.map((section) => (
      <NavLink
        key={section.id}
        to={paths[section.id]}
        end={section.id === "home"}
        onClick={() => {
          setMenu(null);
          window.scrollTo({ top: 0, behavior: "instant" });
        }}
      >
        {mobile && <ShellIcon name={section.id} size={20} />}
        <span>{section.label}</span>
      </NavLink>
    ));
  return (
    <header ref={root} className="ln-header">
      <Link className="ln-brand" aria-label="Salão" to="/">
        <img
          src="/assets/guild-mark.webp"
          alt="Guilda de Thal’Maren"
          height={48}
        />
      </Link>
      <nav className="ln-nav" aria-label="Navegação principal">
        {list()}
      </nav>
      <div className="ln-header-actions">
        <button
          className="ln-round ln-menu-toggle"
          type="button"
          aria-label="Abrir navegação"
          aria-expanded={menu === "navigation"}
          aria-controls="ln-navigation-menu"
          onClick={() => setMenu(menu === "navigation" ? null : "navigation")}
        >
          <ShellIcon name="menu" />
        </button>
        <NavLink
          className="ln-round ln-message"
          to="/mensagens"
          aria-label={
            "Mensagens" +
            (unread
              ? `, ${unread} ${plural(unread, "não lida", "não lidas")}`
              : "")
          }
          title="Mensagens"
        >
          <ShellIcon name="notifications" />
          {unread > 0 && (
            <span className="ln-unread">{unread > 99 ? "99+" : unread}</span>
          )}
        </NavLink>
        <button
          className="ln-round ln-avatar"
          aria-label="Menu da conta"
          aria-expanded={menu === "avatar"}
          aria-controls="ln-avatar-menu"
          onClick={() => setMenu(menu === "avatar" ? null : "avatar")}
        >
          {initials}
        </button>
      </div>
      {menu === "navigation" && (
        <nav
          id="ln-navigation-menu"
          className="ln-popup ln-nav-menu"
          aria-label="Navegação principal"
        >
          {list(true)}
        </nav>
      )}
      {menu === "avatar" && (
        <div id="ln-avatar-menu" className="ln-popup ln-avatar-menu">
          <div className="ln-account-name">
            <strong>{profile.display_name}</strong>
            <span>{roleNames[profile.role]}</span>
          </div>
          <button
            onClick={() => {
              setMenu(null);
              onSecurity();
            }}
          >
            <ShellIcon name="shield" size={20} /> Segurança da conta
          </button>
          {management.map((section) => (
            <NavLink
              key={section.id}
              to={paths[section.id]}
              onClick={() => setMenu(null)}
            >
              {section.label}
            </NavLink>
          ))}
          <button
            onClick={() => {
              if (canLeaveDraft()) onLogout();
            }}
            disabled={logoutBusy}
          >
            <ShellIcon name="logout" size={20} />{" "}
            {logoutBusy ? "Saindo…" : "Sair"}
          </button>
          {logoutError && <p role="alert">{logoutError}</p>}
        </div>
      )}
    </header>
  );
}
