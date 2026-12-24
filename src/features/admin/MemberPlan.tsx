import { useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { FormBox, Select } from "../../components/portal";
import { PLANS, subscriptionLabel } from "../../lib/account";
import { field, plural } from "../../lib/format";
import { useServerSupport, useSubscriptions } from "../../lib/queries";
import {
  dayValue,
  paidPlan,
  periodEnd,
  planEffect,
  planText,
  playersOnly,
  playersWithoutPlan,
  type PlanValue,
} from "../../lib/memberPlan";
import type { Credit, Member, Subscription } from "../../lib/types";

const SHOWN = 12;
export function MemberPlan({
  uid,
  role,
  members,
  credits,
  busy,
  onSave,
}: {
  uid: string;
  role: string;
  members: Member[];
  /** Lançamentos do mês; indefinido enquanto a consulta não responde. */
  credits: Credit[] | undefined;
  busy: boolean;
  onSave: (body: PlanValue & { owner_id: string }) => void;
}) {
  const subscriptions = useSubscriptions({ uid, role }),
    support = useServerSupport({ uid, role }).data;
  const [ownerId, setOwnerId] = useState(""),
    [draft, setDraft] = useState<
      (PlanValue & { owner: Member; before: PlanValue }) | null
    >(null);
  const all = subscriptions.data ?? [],
    players = playersOnly(members),
    without = subscriptions.isSuccess ? playersWithoutPlan(members, all) : [];
  const owner = players.find((m) => m.id === ownerId) ?? players[0],
    stored = all.find((x) => x.owner_id === owner?.id);
  const current: PlanValue = {
    plan: paidPlan(stored),
    status: stored?.status ?? "active",
    current_period_end: stored?.current_period_end ?? null,
  };
  return (
    <>
      <FormBox
        title="Plano do jogador"
        submit="Salvar plano"
        busy={busy}
        blocked={
          subscriptions.isError
            ? "Não foi possível consultar os planos. Recarregue a página."
            : !subscriptions.isSuccess
              ? "Consultando os planos…"
              : !credits
                ? "Consultando os créditos do mês…"
                : !owner
                  ? "Nenhum jogador disponível."
                  : undefined
        }
        onSubmit={(e) => {
          e.preventDefault();
          if (!owner) return;
          const d = new FormData(e.currentTarget);
          setOwnerId(owner.id);
          setDraft({
            owner,
            before: current,
            plan: (field(d, "plan") || null) as Subscription["plan"],
            status: field(d, "status") as Subscription["status"],
            current_period_end: periodEnd(
              field(d, "period_end"),
              current.current_period_end,
            ),
          });
        }}
      >
        {without.length > 0 && (
          <div className="ln-without-plan">
            <p id="without-plan">
              <strong>
                {without.length}{" "}
                {plural(
                  without.length,
                  "jogador sem plano",
                  "jogadores sem plano",
                )}
              </strong>
            </p>
            <div role="group" aria-labelledby="without-plan">
              {without.slice(0, SHOWN).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="small-action"
                  aria-pressed={m.id === owner?.id}
                  onClick={() => setOwnerId(m.id)}
                >
                  {m.display_name}
                </button>
              ))}
            </div>
            {without.length > SHOWN && (
              <p>Os demais estão marcados na lista abaixo.</p>
            )}
          </div>
        )}
        <label>
          Jogador
          <Select
            name="plan_owner"
            value={owner?.id ?? ""}
            onChange={setOwnerId}
            options={players.map((m) => [
              m.id,
              m.display_name +
                (without.some((w) => w.id === m.id) ? " · sem plano" : ""),
            ])}
          />
        </label>
        {subscriptions.isSuccess && owner && (
          <>
            <p className="ln-staff-note">
              Situação atual: <strong>{planText(current)}</strong>.
            </p>
            {/* Outro jogador ou outro valor gravado: os campos recomeçam dele. */}
            <div
              className="portal-form-grid"
              key={owner.id + ":" + stored?.updated_at}
            >
              <label>
                Plano
                <Select
                  name="plan"
                  required={false}
                  defaultValue={current.plan ?? ""}
                  options={[
                    ["", "Sem plano"],
                    ...Object.entries(PLANS).map(
                      ([id, p]): [string, string] => [
                        id,
                        p.name +
                          " · " +
                          (p.credits === null
                            ? "créditos ilimitados"
                            : p.credits + " créditos"),
                      ],
                    ),
                  ]}
                />
              </label>
              <label>
                Situação
                <Select
                  name="status"
                  defaultValue={current.status}
                  options={(["active", "past_due", "canceled"] as const).map(
                    (status) => [status, subscriptionLabel(status)],
                  )}
                />
              </label>
              <label>
                Vencimento (opcional)
                <input
                  type="date"
                  name="period_end"
                  min="2020-01-01"
                  max="2099-12-31"
                  defaultValue={dayValue(current.current_period_end)}
                />
              </label>
            </div>
          </>
        )}
        <p className="ln-staff-note">
          {support === "missing"
            ? "O servidor ainda não gera créditos pelo plano: defina o saldo do mês à mão."
            : "O crédito do mês sai do plano ativo e dentro do vencimento. Trocar de plano vale no mês seguinte, se o crédito deste mês já foi lançado."}{" "}
          Mestres e administração têm o Lendário de cortesia e não aparecem
          aqui.
        </p>
      </FormBox>
      {draft && (
        <ConfirmDialog
          title={"Plano de " + draft.owner.display_name}
          confirm="Confirmar plano"
          onClose={() => setDraft(null)}
          onConfirm={() => {
            setDraft(null);
            onSave({
              owner_id: draft.owner.id,
              plan: draft.plan,
              status: draft.status,
              current_period_end: draft.current_period_end,
            });
          }}
        >
          <p>
            De <strong>{planText(draft.before)}</strong> para{" "}
            <strong>{planText(draft)}</strong>.
          </p>
          <p>
            {planEffect(
              draft,
              !!credits?.some((c) => c.owner_id === draft.owner.id),
              support,
            )}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
