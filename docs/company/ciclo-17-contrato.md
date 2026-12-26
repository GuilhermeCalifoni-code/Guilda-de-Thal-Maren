# Ciclo 17: contrato entre servidor e telas

Servidor em `supabase/migrations/20261226011359_guild_ciclo17_mestre.sql`, ainda não aplicado. Tudo desligado por padrão. A tela só oferece a ação com `useFeature(scope, "<interruptor>")`. Chamada: `guildRpc(ação, campos)`; erros vêm prontos para mostrar.

Cenários de teste: `c17_gm`, `c17_admin`, `c17_super_admin`, `c17_player` (interruptores ligados) e `c17_no_migration`.

| Ação | Interruptor | Quem | Campos |
|---|---|---|---|
| `mission_reschedule` | `reschedule` | mestre do contrato, ADM, Super ADM | `mission_id`, `starts_at`, `reason`, `expected_starts_at` |
| `reschedule_cancel` | nenhum | dono da reserva com `rescheduled_at` | `reservation_id`; devolve `refunded` |
| `reward_fix` | `reward_fix` | ADM, Super ADM | `reservation_id`, `peg`, `gold_cp`, `reason`, `expected_peg`, `expected_gold_cp` |
| `item_edit` | `item_edit` | ADM, Super ADM | `item_id`, `name`, `price_cp`, `expected_name`, `expected_price_cp` |

Os campos `expected_*` são obrigatórios: envie o valor exato que a tela leu. Motivo: 1 a 300 caracteres.

## Remarcar
- Colunas novas: `missions.rescheduled_at`, `rescheduled_from`, `reschedule_reason` (motivo inteiro; a mensagem corta em 300) e `reservations.rescheduled_at`.
- Reserva com `rescheduled_at`: mostre "Cancelar" até o início e use `reschedule_cancel`. O crédito volta sempre que foi gasto, mesmo o de outro mês. Hoje `canceledText` e `contractAction.ts` diriam o contrário. Não ofereça "Desistir".
- Contrato remarcado e depois cancelado, ou sessão que não aconteceu: o crédito gasto volta também quando era de outro mês, e a mensagem diz "Seu crédito foi devolvido." Sem remarcação, só volta o do mês corrente.
- O direito vale mesmo com `reschedule` desligado depois.
- Com inscritos, a edição comum continua recusada. Com `reschedule` ligado, ela também recusa mudar a data se houver fila.
- Erros: "Só o mestre do contrato e a administração remarcam" · "Este contrato já foi encerrado ou cancelado" · "A sessão já começou: não dá mais para remarcar" · "A data mudou enquanto você editava. Confira a atual e tente de novo." · "Informe a nova data" · "O contrato já está marcado para essa data" · "A nova data precisa ser daqui a pelo menos 24 horas" · "A nova data pode ser no máximo daqui a 1 ano" · "Informe o motivo, com até 300 caracteres" · "Este contrato tem inscritos ou gente na fila. Para mudar a data, use a remarcação, que avisa a todos."
- Erros ao cancelar: "Reserva não encontrada" · "Esta reserva não está mais ativa" · "Este contrato não foi remarcado depois da sua reserva: vale o prazo normal de cancelamento" · "A sessão já começou: não dá mais para cancelar" · em Desistir, "Este contrato foi remarcado: cancele a reserva, e o crédito volta".

## Mestre sem duas mesas (`gm_no_overlap`)
- Sem ação própria: criar, duplicar, editar e remarcar recusam com "Você já mestra X nesse horário (DD/MM/AAAA às HH:MM). Escolha outra data ou hora." Para a administração: "O mestre deste contrato já mestra X…".

## Corrigir recompensa
- O extrato ganha uma linha `ajuste`, com `reference_id` do contrato e `note` com o motivo. `ledgerTitle` ainda mostra só "Ajuste feito pela Guilda".
- Erros: "Você não pode corrigir a recompensa do próprio personagem" · "Só dá para corrigir a recompensa de contrato encerrado" · "Só quem esteve presente tem recompensa para corrigir" · "A recompensa mudou enquanto você editava. Confira o valor atual e tente de novo." · "O PEG deste contrato vai de 0 a N" · "O ouro vai de 0 a 1.000.000 PO" · "A recompensa já é essa" · "X já gastou parte desse ouro: tem A, e a correção tiraria B" · "A correção deixaria X com PEG negativo" · "X já está no nível N, que pede P PEG, e ficaria com Q. O nível não desce, então esta correção não pode ser feita."

## Item
- Compras mostram `purchase.item_name`, com o nome do item como reserva. A mochila continua com o nome atual.
- Erros: "Item não encontrado" · "O item mudou enquanto você editava. Confira os valores atuais e tente de novo." · "O item já tem esse nome e esse preço". Nome ou preço fora do limite: "Verifique os campos e valores informados."

## Conta criada pelo ADM
- Edge Function `guild-accounts`, ação `create`, só com `role: "player"`. Não tem interruptor: vale quando a função for publicada. Mostre só depois disso.
- As outras ações, inclusive `list`, respondem "Acesso exclusivo do Super ADM." ao ADM. Use `guild_member_list` para a lista. Outro cargo: "O ADM cria só contas de jogador."
- Mesma exigência de segundo fator do Super ADM, com as mesmas mensagens.
