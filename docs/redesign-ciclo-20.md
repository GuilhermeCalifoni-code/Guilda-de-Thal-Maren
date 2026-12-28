# Ciclo 20 — Mochila: equipado, consumível e descarte (V0.31.0)

## O que muda para quem joga

- A mochila da ficha tem três partes, separadas por linha:
  - **Equipado:** o que está no corpo, com o que cada item dá ("+5 para acertar · 1d8+3 cortante") e a conta da CA ("CA 18 = Cota de malha 16 + Escudo 2"), além dos avisos (desvantagem em Furtividade, Força exigida, arma de duas mãos com escudo).
  - **Na mochila:** o que está guardado. "Usar" só aparece em consumível; armas, armaduras e itens mágicos têm "Equipar"; tudo pode ser descartado.
  - **Usados:** o que foi gasto e o que foi descartado.
- **Uso infinito:** armadura, espada e afins não se gastam mais. Só consumível tem "Usar".
- **Uma armadura e um escudo por vez.** Armas, sem limite.
- **Sintonia:** item que pede sintonia mostra "Sintonizar", até 3 por personagem ("1 de 3 sintonizados"). Sem sintonia, o bônus mágico não conta.
- **Descartar:** confirmação com "O item some da mochila e o ouro não volta." Sai primeiro uma unidade guardada.
- **CA da ficha:** com algo equipado, a CA sai da conta do equipamento, com o detalhe embaixo.
- **Mercado:** raridade, marca de item mágico e o efeito do item no detalhe.

## O que muda para a administração

- "Regras de uso de um item": consumível, mágico, pede sintonia, raridade e o efeito no corpo (armadura, escudo ou arma, bônus mágico e bônus em perícias), com listas e caixas de marcar, sem JSON.
- Virar consumível ou trocar o tipo (armadura, escudo, arma) tira o item de quem o estava usando. Tirar a sintonia desfaz as sintonias.
- Item novo já nasce com as regras da categoria, e armas e armaduras do SRD 5.1 ganham o efeito pelo nome.

## Banco

Migração `20261228190000_guild_ciclo20_mochila.sql`, escrita e **não aplicada**. Entrega o interruptor `gear` ligado, com o ok do Guilherme.

- `guild_items`: `consumable`, `rarity`, `magic`, `attunement`, `effects`. Preenchimento: consumível pela categoria, mágico pela categoria (incomum), efeitos do SRD só quando o nome não deixa dúvida e a categoria bate. O preenchido passa pela mesma validação das edições.
- `guild_inventory`: `equipped` e `attuned`, com restrição e um gatilho que só encolhe. Compra, devolução e uso continuam iguais.
- `guild_item_exits`: descartes (e, depois, vendas). Lê o dono, ADM e Super ADM.
- `public.guild_gear` (nova) → `private.guild_gear`: `equip`, `unequip`, `attune`, `unattune`, `discard`, `item_rules_edit`.
- `public.guild_player` passa a chamar `private.guild_player_gate`, que recusa "item_use" em item que não se gasta e repassa o resto para `private.guild_player`, sem mudá-la. A migração confere antes se a função pública ainda é a que só repassa.
- `private.guild_stats_compute`: a mesma conta de `src/lib/stats.ts`.

Guardas: recusa se faltar o ciclo 8 ou a coluna `detail` do ciclo 17, se já tiver sido aplicada, ou se `public.guild_player` não for a esperada.

Verificação: `supabase/tests/ciclo-20.sql` e `supabase/tests/stats-vectors.sql` (gerado de `tests/vectors/stats.json` por `scripts/vectors-sql.mjs`). Os dois rodaram num Postgres 16 local com todas as migrações do repositório (menos a do MFA, que não está em produção) e passaram. Os scripts antigos foram repetidos nesse banco; `ciclo-8.sql` ganhou `gear` na lista de interruptores que ignora, como os ciclos anteriores fizeram.

## Fora do ciclo

- Proficiência: todo ataque conta proficiência. As listas por classe vêm no ciclo 22.
- Venda no mercado: a tabela de saídas já aceita "venda"; a regra fica para o ciclo do mercado.
- O mestre não vê a mochila dos inscritos (leitura só do dono), então a CA calculada só aparece para o jogador.

## Conferência

- `npm run build`: passou (406 testes).
- `scripts/check-ciclo-20.mjs`: ficha sem rolagem horizontal em 360, 390 e 1440; seções, CA e avisos; equipar, guardar e sintonizar pelo teclado; descarte com confirmação; banco sem a migração; administração em 360, 390 e 1440.
- VTT intocado. Checklist de `check-stage-a.mjs` (reserva, movimento, régua, zoom, rolagens, chat, dano e cura, ficha, condições, foco) e `check-ciclo-18-mapa.mjs`: tudo certo.
- `usePortalFeature.tsx`: 237 linhas.
- Acerto à parte: `tests/ciclo-17-mestre.test.mjs` falhava conforme a hora do dia (a nova data batia com outra mesa do mestre às 21h UTC). A remarcação do teste agora é às 9h UTC.
