# Estado e continuidade

Leia este arquivo depois do `CLAUDE.md` ao começar uma sessão. Atualizado em 24/12/2026.

## Onde estamos

- **Site em produção:** V0.13.3. Os PRs #3, #4, #5 e #6 entraram na `main` em 24/12/2026, com autorização do Guilherme.
- **Migração do ciclo 1** (`20261224163140_guild_ciclo1_mensagem_ouro_indices`): aplicada em 24/12/2026.
- **Migração do ciclo 2** (`20261224180000_guild_ciclo2_gravacao_concorrente`): **não aplicada**. A aplicação foi recusada duas vezes na tela de permissão. Sem ela, não há aviso de saldo ou estoque alterado por outra pessoa, e a conta suspensa ainda muda o próprio nome.
- **Migração do ciclo 3** (`20261224210000_guild_ciclo3_auditoria_cargo`) e **Edge Function `guild-accounts`:** não aplicada e não publicada. Sem elas, não há cargo antigo e novo no registro nem trava do último Super ADM.
- **Ciclo 4 (V0.14.0):** branch `claude/ciclo-4`. Merge autorizado pelo Guilherme em 24/12/2026, depois do teste independente. Migrações `20261224230000` e `20261224233000` **não aplicadas**; a segunda só depois que todos os Super ADM cadastrarem o autenticador.

## Quem faz o quê

Os perfis dos dez agentes estão em `.claude/agents/`. A sessão principal coordena. Pesquisa e auditoria só leem; `research-supervisor` confere antes da decisão; `qa-code-reviewer` testa antes do PR.

## Limites

Valem as regras do `CLAUDE.md`: merge e banco de produção são do Guilherme, sem dependência ou serviço novo, VTT intocado. O Guilherme dispensou a pausa entre rodadas em 24/12/2026.

## Riscos abertos

- A renovação de login foi testada só no modo de teste, não com o Supabase real.
- No dia 1 de cada mês os jogadores ficam sem créditos até a administração lançar.
- Super ADM sem MFA depende só da senha.

## Próxima atividade

1. Decisões do Guilherme em `BACKLOG.md`, seção 2.
2. Depois do merge, os itens P1 da seção 3.

## Como rodar os checks de navegador

Os scripts usam o Playwright do projeto. Se ele não achar o navegador, informe o caminho pelo ambiente (`PLAYWRIGHT_BROWSERS_PATH`). Rode um check por vez: em paralelo já houve falhas intermitentes.
