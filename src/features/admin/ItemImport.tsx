import { useEffect, useState } from "react";
import { Select } from "../../components/portal";
import { effectText } from "../../lib/gear";
import { rarities, rarityLabel } from "../../lib/itemEffects";
import { coinField, coins } from "../../lib/manage";
import { money } from "../../lib/format";
import type { SrdCatalogItem } from "../../lib/srd/catalog";
import type { Item } from "../../lib/types";
import { useManageAction } from "../../lib/useManageAction";
import { ManageForm } from "../master/ManageForm";

type Catalog = typeof import("../../lib/srd/catalog");
const SHOWN = 12;

/**
 * Importar do SRD 5.1 (ciclo 21): busca no catálogo que vem com o site, mostra o efeito e
 * importa com o preço e o estoque escolhidos. O servidor confere tudo de novo.
 */
export function ItemImport({
  uid,
  role,
  items,
}: {
  uid: string;
  role: string;
  items: Item[];
}) {
  const { busy, error, setError, run } = useManageAction(uid, role);
  const [srd, setSrd] = useState<Catalog | null>(null),
    [failed, setFailed] = useState(false),
    [query, setQuery] = useState(""),
    [chosen, setChosen] = useState(""),
    [baseId, setBaseId] = useState(""),
    [price, setPrice] = useState(""),
    [stock, setStock] = useState("5"),
    [rarity, setRarity] = useState("");
  // Sob demanda: o catálogo não pesa na entrada do site.
  const load = () => {
    setFailed(false);
    import("../../lib/srd/catalog").then(setSrd).catch(() => setFailed(true));
  };
  useEffect(load, []);
  const inCatalog = (id: string) => items.find((i) => i.srd_id === id);
  if (!srd)
    return (
      <section className="portal-form ln-manage" aria-labelledby="ln-import">
        <h3 id="ln-import">Importar do SRD</h3>
        {failed ? (
          <p role="alert" className="ln-staff-alert">
            Não foi possível carregar o catálogo do SRD.{" "}
            <button type="button" className="ln-text-button" onClick={load}>
              Tentar de novo
            </button>
          </p>
        ) : (
          <p className="ln-staff-note">Carregando o catálogo do SRD…</p>
        )}
      </section>
    );
  const found = srd.searchCatalog(query),
    entry = srd.srdCatalog.find((i) => i.srd_id === chosen),
    bases = entry?.base
      ? entry.base === "weapon"
        ? srd.srdWeaponBases
        : srd.srdArmorBases
      : [],
    base = bases.find((b) => b.srd_id === baseId) ?? bases[0],
    item: SrdCatalogItem | undefined =
      entry && (entry.base ? srd.withBase(entry, base.srd_id) : entry),
    already = item && inCatalog(item.srd_id);
  const pick = (next: SrdCatalogItem, nextBase = "") => {
    const b = next.base
      ? ((next.base === "weapon" ? srd.srdWeaponBases : srd.srdArmorBases).find(
          (x) => x.srd_id === nextBase,
        ) ??
        (next.base === "weapon" ? srd.srdWeaponBases : srd.srdArmorBases)[0])
      : undefined;
    const full = b ? srd.withBase(next, b.srd_id) : next;
    setChosen(next.srd_id);
    setBaseId(b?.srd_id ?? "");
    setPrice(coinField(full.price_cp));
    setRarity(full.rarity);
    setError("");
  };
  return (
    <ManageForm
      title="Importar do SRD"
      note={
        <>
          Itens do SRD 5.1 com nome em português, raridade, sintonia e efeito
          prontos. O preço sugerido segue o SRD no equipamento comum e a faixa
          da raridade nos itens mágicos; ajuste antes de importar.
        </>
      }
      submit={item ? "Importar " + item.name : "Importar"}
      busy={busy}
      error={error}
      onEdit={() => setError("")}
      onSubmit={() => {
        if (!item) return setError("Escolha um item do SRD.");
        if (already) return setError(already.name + " já está no catálogo");
        const cp = coins(price),
          units = Number(stock);
        if (cp === null || cp < 1 || cp > 100000000)
          return setError("O preço vai de 0,01 a 1.000.000 PO");
        if (!Number.isInteger(units) || units < 0 || units > 1000000)
          return setError("O estoque vai de 0 a 1.000.000");
        void run(
          "item_import",
          {
            srd_id: item.srd_id,
            name: item.name,
            description: item.description + " (" + item.name_en + ", SRD 5.1)",
            category: item.category,
            price_cp: cp,
            stock: units,
            rarity: rarity || item.rarity,
            consumable: item.consumable,
            magic: item.magic,
            attunement: item.attunement,
            effects: item.effects,
          },
          item.name + " entrou no catálogo.",
        );
      }}
    >
      <label>
        Buscar no SRD
        <input
          type="search"
          value={query}
          placeholder="Anel de proteção, poção, espada…"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <p className="ln-staff-note" aria-live="polite">
        {found.length === 1
          ? "1 item encontrado"
          : found.length + " itens encontrados"}
        {found.length > SHOWN ? `; mostrando os ${SHOWN} primeiros.` : "."}
      </p>
      <ul className="ln-import-list">
        {found.slice(0, SHOWN).map((i) => {
          const taken = !i.base && inCatalog(i.srd_id);
          return (
            <li key={i.srd_id}>
              <button
                type="button"
                className="ln-import-pick"
                aria-pressed={chosen === i.srd_id}
                onClick={() => pick(i)}
              >
                <strong>{i.name}</strong>
                <small lang="en">{i.name_en}</small>
                <small>
                  {[
                    i.category,
                    i.magic ? rarityLabel(i.rarity) : null,
                    i.attunement ? "pede sintonia" : null,
                    taken ? "já no catálogo" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </button>
            </li>
          );
        })}
      </ul>
      {item && (
        <div className="ln-import-detail" aria-live="polite">
          <h4>
            {item.name} <small lang="en">({item.name_en})</small>
          </h4>
          <p>
            {[
              item.category,
              rarityLabel(item.rarity),
              item.magic ? "mágico" : null,
              item.attunement ? "pede sintonia" : null,
              item.consumable ? "consumível" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p>{item.description}</p>
          {effectText(item.effects).map((line) => (
            <p key={line} className="ln-r3-item-effect">
              {line}
            </p>
          ))}
          {!effectText(item.effects).length && (
            <p className="ln-staff-note">
              Sem efeito na ficha: o mestre aplica na mesa.
            </p>
          )}
          {already && (
            <p role="status" className="ln-staff-alert">
              {already.name} já está no catálogo.
            </p>
          )}
        </div>
      )}
      {entry?.base && (
        <label>
          {entry.base === "weapon" ? "Arma de base" : "Armadura de base"}
          <Select
            name="srd_base"
            value={base.srd_id}
            onChange={(id) => pick(entry, id)}
            options={bases.map((b) => [b.srd_id, b.name])}
          />
        </label>
      )}
      {item && (
        <div className="portal-form-grid">
          <label>
            Preço (PO)
            <input
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
            <small>Sugerido: {money(item.price_cp)}</small>
          </label>
          <label>
            Estoque
            <input
              type="number"
              min={0}
              max={1000000}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              required
            />
          </label>
          <label>
            Raridade
            <Select
              name="srd_rarity"
              value={rarity || item.rarity}
              onChange={setRarity}
              options={rarities.map((r) => [r, rarityLabel(r)])}
            />
          </label>
        </div>
      )}
    </ManageForm>
  );
}
