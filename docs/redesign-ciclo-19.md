# Ciclo 19: ouro do mestre, Biblioteca do Super ADM e Mural de Boatos

V0.26.0. Pedido do Guilherme em 28/12/2026. Branch `claude/ciclo-19`, [pull request #27](https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren/pull/27).

## O que muda para quem usa

- **Mestre, ao encerrar:** PEG e ouro ficam sempre à mostra. Preencher o ouro ou o PEG de quem ainda não foi marcado já marca Presente. Se a pessoa está marcada como Ausente, o valor fica guardado, mas a tela avisa: "Ausente não recebe PEG nem ouro. Para dar a recompensa, marque Presente." Uma linha nova no topo explica isso. Antes do início, um aviso em destaque mostra a data em que o encerramento destrava (ex.: "Qua, 30 dez · 18h"), e o rascunho já pode ser preenchido.
- **Lançamento manual (ADM e Super ADM, não o mestre):** na Administração, o formulário "Lançamento manual de ouro e PEG" dá ou tira ouro (com centavos) e PEG de qualquer personagem, fora de sessão. Tem busca por nome, motivo obrigatório (3 a 500 caracteres) e uma confirmação com antes → depois. O dono recebe a mensagem com o motivo, e o extrato mostra "Lançamento manual da Guilda" com o motivo.
  - Ninguém lança no próprio personagem. Ouro e PEG nunca ficam negativos, e o nível não desce.
  - PEG somado funciona como na recompensa: se alcançar o próximo nível, o jogador recebe "pode evoluir" e evolui pela ficha.
- **Biblioteca:** só o Super ADM cria e edita verbetes. A ADM continua lendo tudo.
- **Mural de Boatos:** a página virou o quadro da taverna. Bilhetes de pergaminho pregados na madeira, levemente inclinados, com alfinete, o nome de quem contou e o carimbo "Confirmado" ou "Contestado" do Super ADM. O menu continua "Boatos".

## Banco

Migração escrita e **não aplicada**: `supabase/migrations/20261228180000_guild_ciclo19_ajustes.sql`. Só acrescenta.
- `private.guild_adjust` / `public.guild_adjust(a, b)`, ação `ledger_adjust`. Campos: `character_id`, `gold_cp` e `peg` (inteiros com sinal), `reason`, e opcionais `expected_gold_cp` e `expected_peg`. Segue a correção de recompensa do ciclo 17 (trava, `guild_ledger_reason('ajuste', null)`, motivo na linha do extrato, mensagem `reward`). Limites: ±1.000.000 PO e ±456 PEG por lançamento.
- Gatilho `guild_lore_writer` em `guild_lore`: com conta, só o Super ADM grava. Não recopia `guild_action` nem `guild_edit` (mesmo caminho do ciclo 17). Sem conta (migração, painel), não bloqueia.
- `public.guild_rumor_authors()`: id e nome de quem já contou boato.
- `private.guild_features` ganha `ledger_adjust` ligada: só marca a entrega para a tela. O servidor não consulta.
- Verificação: `supabase/tests/ciclo-19.sql` (8 blocos, termina em `rollback`). Rodou num Postgres 16 local, com todas as migrações do repositório (menos a do MFA) sobre uma imitação mínima do `auth` do Supabase: os 8 blocos passaram, e os scripts dos ciclos 6, 13, 14 e 17 continuaram passando. Falta rodar no banco real, dentro de transação desfeita, antes de aplicar.

Sem a migração, o site segue como hoje: o formulário de lançamento não aparece, os bilhetes ficam assinados por "um viajante da Guilda", e a ADM vê os botões de verbete sumirem, mas o servidor antigo ainda aceitaria se ela chamasse.

## Modo de teste

Cenários novos: `c19_admin`, `c19_super_admin` (personagens de outros jogadores para lançar) e `c19_no_migration`. O mock espelha as três regras do servidor.

## Verificação

- `npm run build`: passou (402 testes, `tsc` e build). Novo `tests/ciclo-19.test.mjs`.
- Corrigido um teste do ciclo 17 que falhava entre 18h e 21h UTC (a remarcação de teste batia com outra mesa do mock); agora usa 10h UTC.
- `scripts/check-ciclo-19.mjs`: mural em 360, 390 e 1440 (sem rolagem lateral, contraste 4,5:1 nos bilhetes, alvos de 44 px, teclado, carimbo, realce só sem `prefers-reduced-motion`), Biblioteca, lançamento manual em 360, 390 e 1440 e encerramento. Capturas em `shots/ciclo-19/` (390 e 1440).
- Também passaram: `check-ciclo-2`, `check-ciclo-4` e `check-ciclo-17-staff` (ajustados ao novo comportamento), `check-round-3-b`, `check-round-3-d` e `check-round-4-b`.
- VTT intocado. `check-ciclo-18-mapa` e `check-vtt-movimento` passaram.
- `src/features/usePortalFeature.tsx`: 237 linhas.

## Fora desta entrega

- Os outros pedidos da mesma mensagem (ficha mais automática, rolagem pela ficha, animação de dados, itens com uso infinito, separar usado e equipado, venda no mercado, raridades, música ambiente) ficam para os próximos ciclos.
- O foco dentro dos bilhetes usa contorno de tinta com halo de latão, porque o latão puro não aparece no papel.
