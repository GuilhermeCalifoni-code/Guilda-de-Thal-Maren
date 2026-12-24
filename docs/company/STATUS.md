# Estado e continuidade

Leia este arquivo depois do `CLAUDE.md` ao começar uma sessão. Atualizado em 24/12/2026.

## Onde estamos

- **Site em produção:** V0.14.0 (PRs #3 a #7 na `main`).
- **Banco em produção:** migrações dos ciclos 1 a 4 aplicadas em 24/12/2026, com autorização do Guilherme, e conferidas contra o repositório.
- **Edge Function `guild-accounts`:** versão do ciclo 4 publicada em 24/12/2026.
- **Falta aplicar:** só `20261225120000_guild_ciclo4_mfa_super_adm` (MFA obrigatório). Ela se recusa a entrar enquanto nenhum Super ADM tiver autenticador, e em 24/12/2026 nenhum tinha.
- **Falta registrar:** o plano do jogador na Administração. Sem plano não há crédito automático.

## Autorização em vigor

Em 24/12/2026 o Guilherme deu ok antecipado para publicar e aplicar no banco o que está planejado para o jogador: mural, economia e personagem, sempre depois do teste independente aprovar. Não cobre: punição por faltas, MFA obrigatório antes de todos cadastrarem o autenticador, serviços ou custos novos e o que depende da chefia.

## Quem faz o quê

Os perfis dos dez agentes estão em `.claude/agents/`. A sessão principal coordena. Pesquisa e auditoria só leem; `research-supervisor` confere antes da decisão; `qa-code-reviewer` testa antes do PR.

## Limites

Valem as regras do `CLAUDE.md`: merge e banco de produção são do Guilherme, sem dependência ou serviço novo, VTT intocado. O Guilherme dispensou a pausa entre rodadas em 24/12/2026.

## Riscos abertos

- A renovação de login foi testada só no modo de teste, não com o Supabase real.
- Jogador sem plano registrado não recebe crédito automático.
- Super ADM sem MFA depende só da senha.

## Próxima atividade

1. Decisões do Guilherme em `BACKLOG.md`, seção 2.
2. Depois do merge, os itens P1 da seção 3.

## Como rodar os checks de navegador

Os scripts usam o Playwright do projeto. Se ele não achar o navegador, informe o caminho pelo ambiente (`PLAYWRIGHT_BROWSERS_PATH`). Rode um check por vez: em paralelo já houve falhas intermitentes.
