# Estado e continuidade

Leia este arquivo depois do `CLAUDE.md` ao começar uma sessão. Atualizado em 25/12/2026.

## Onde estamos

- **Site em produção:** V0.15.0, o mural (PR #8, merge `d80bd5c`), com a publicação confirmada pela Vercel.
- **Banco em produção:** migrações dos ciclos 1 a 5. A do mural foi aplicada em 25/12/2026, com o ok do Guilherme, na versão `20261225002948`: 16 funções conferidas como idênticas ao arquivo, sem acesso anônimo, dados preservados e punição por faltas desligada (limite nulo). Jogador sem PV na ficha não reserva até preencher.
- **Edge Function `guild-accounts`:** versão do ciclo 4 publicada em 24/12/2026.
- **Falta registrar:** o plano do jogador na Administração. Sem plano não há crédito automático.

| Entrega | Branch | Estado | Migração (não aplicada) |
|---|---|---|---|
| V0.16.0, economia | `claude/ciclo-6` (`daf220d`) | pronta, em teste independente | `20261227120000` |
| V0.17.0, personagem | `claude/ciclo-7` (`3df924b`) | pronta, na fila do teste | `20261228120000`, **antes do site** |
| Ciclo 8, melhorias do jogador | `claude/ciclo-8` | servidor das desligadas pronto; telas em construção | `20261229120000` |

- **Ciclo 8, o que vai ligado:** "Como funciona", primeiros passos, "Já joguei", agenda e textos da reserva.
- **À parte:** `20261225120000_guild_ciclo4_mfa_super_adm` (MFA obrigatório). Só depois que todos os Super ADM cadastrarem o autenticador.

## Autorização em vigor

- O Guilherme deu ok para publicar no site o que está planejado para o jogador (mural, economia, personagem), depois do teste independente aprovar.
- Em 25/12/2026, autorizou publicar no site, sem perguntar, o que passar no teste independente, **por duas horas a partir de cerca de 00:15 UTC** (até cerca de 02:15 UTC). Depois disso, essa janela não vale.
- **Banco: cada migração pede o ok do Guilherme.**
- Não cobre: punição por faltas, MFA obrigatório antes de todos cadastrarem o autenticador, ligar função desligada, serviços ou custos novos e o que depende da chefia.

## Quem faz o quê

Os perfis dos onze agentes estão em `.claude/agents/`. A sessão principal coordena. Pesquisa e auditoria só leem; `research-supervisor` confere antes da decisão; `qa-code-reviewer` testa antes do PR; `project-chronicler` mantém o `CLAUDE.md` e esta pasta em dia.

## Limites

Valem as regras do `CLAUDE.md`: merge e banco de produção são do Guilherme, sem dependência ou serviço novo, VTT intocado. O Guilherme dispensou a pausa entre rodadas em 24/12/2026.

## Riscos abertos

- A renovação de login foi testada só no modo de teste, não com o Supabase real.
- Jogador sem plano registrado não recebe crédito automático.

## Próxima atividade

1. Terminar o teste independente da economia; depois, pull request e publicação.
2. Testar o personagem. As migrações `20261227120000` e `20261228120000` entram nessa ordem, com o ok do Guilherme, antes de publicar o site.
3. Terminar as telas do ciclo 8, testar e abrir o pull request.
4. Migração `20261229120000`, também com o ok do Guilherme.

## Como rodar os checks de navegador

Os scripts usam o Playwright do projeto. Se ele não achar o navegador, informe o caminho pelo ambiente (`PLAYWRIGHT_BROWSERS_PATH`). Rode um check por vez: em paralelo já houve falhas intermitentes.
