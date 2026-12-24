# Estado e continuidade

Leia este arquivo depois do `CLAUDE.md` ao começar uma sessão. Atualizado em 24/12/2026.

## Onde estamos

- **Em produção:** V0.12.0, segundo o `CLAUDE.md`.
- **Rodada 4 (V0.13.0):** branch `redesign/rodada-4`, PR #3, aguardando teste e merge do Guilherme.
- **Ciclo 1 (V0.13.1):** branch `claude/beautiful-galileo-ucxc9d`, criada em cima da Rodada 4. O merge do PR #3 vem antes.
- **Migração `20261224150000_guild_ciclo1_mensagem_ouro_indices`:** escrita e testada em Postgres 16 descartável. **Não aplicada.** O front não depende dela.

## Quem faz o quê

Os perfis dos dez agentes estão em `.claude/agents/`. A sessão principal coordena. Pesquisa e auditoria só leem; `research-supervisor` confere antes da decisão; `qa-code-reviewer` testa antes do PR.

## Limites

Valem as regras do `CLAUDE.md`: merge e banco de produção são do Guilherme, sem dependência ou serviço novo, VTT intocado.

## Riscos abertos

- A renovação de login foi testada só no modo de teste, não com o Supabase real.
- No dia 1 de cada mês os jogadores ficam sem créditos até a administração lançar.
- Super ADM sem MFA depende só da senha.

## Próxima atividade

1. Decisões do Guilherme em `BACKLOG.md`, seção 2.
2. Depois do merge, os itens P1 da seção 3.

## Como rodar os checks de navegador

Os scripts usam o Playwright do projeto. Se ele não achar o navegador, informe o caminho pelo ambiente (`PLAYWRIGHT_BROWSERS_PATH`). Rode um check por vez: em paralelo já houve falhas intermitentes.
