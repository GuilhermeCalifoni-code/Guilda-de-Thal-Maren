import { useEffect, useRef, useState } from "react";
import type { Char, Credit } from "../../lib/types";
import { plural, money } from "../../lib/format";
import { Monogram } from "./index";
import { Link } from "react-router";
export function ActiveCharacter({
  char,
  chars,
  select,
  wallet,
  mode = "credits",
  unknown,
  walletUnknown,
}: {
  char?: Char;
  chars: Char[];
  select: (id: string) => void;
  wallet?: Credit;
  mode?: "credits" | "gold";
  /** Sem resposta do banco: nada de "nenhum personagem" nem de saldo zero. */
  unknown?: "loading" | "failed";
  walletUnknown?: "loading" | "failed";
}) {
  const [open, setOpen] = useState(false),
    ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const n = wallet?.balance ?? 0;
  const missing = !char && unknown;
  const detail =
    mode === "gold"
      ? char && "Bolsa: " + money(char.gold_cp)
      : wallet?.unlimited
        ? "Créditos ilimitados"
        : !wallet && walletUnknown
          ? walletUnknown === "failed" && "Créditos indisponíveis"
          : n + " " + plural(n, "crédito", "créditos");
  return (
    <div ref={ref} className="ln-active-character">
      <button
        type="button"
        aria-label="Personagem ativo"
        aria-expanded={open}
        className="ln-active-trigger"
        onClick={() => setOpen(!open)}
      >
        <Monogram name={char?.name || "?"} />
        <span>
          <strong>
            {char?.name ||
              (missing === "failed"
                ? "Personagens indisponíveis"
                : missing
                  ? "Consultando personagens…"
                  : "Nenhum personagem")}
          </strong>
          {detail && <small>{detail}</small>}
        </span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="ln-active-options">
          <strong>Personagem ativo</strong>
          {chars.map((c) => (
            <button
              type="button"
              key={c.id}
              aria-pressed={c.id === char?.id}
              onClick={() => {
                select(c.id);
                setOpen(false);
              }}
            >
              <Monogram name={c.name} />
              <span>
                {c.name}
                <small>
                  {c.class_name} · Nível {c.level}
                </small>
              </span>
            </button>
          ))}
          {missing && (
            <p>
              {missing === "failed"
                ? "Não foi possível consultar seus personagens."
                : "Consultando personagens…"}
            </p>
          )}
          {!chars.length && !missing && (
            <Link to="/personagens">Crie um personagem</Link>
          )}
        </div>
      )}
    </div>
  );
}
