# Estado e continuidade

Leia este arquivo depois do `CLAUDE.md` ao começar uma sessão. Atualizado em 25/12/2026.

## Onde estamos

- **Site em produção:** V0.16.0, economia (PR #10, merge `d6a7fd3`), aprovada no teste independente e com a publicação confirmada pela Vercel.
- **Banco em produção:** migrações dos ciclos 1 a 6. A da economia foi aplicada em 25/12/2026, com o ok do Guilherme, na versão `20261225124603` (antes `20261227120000`): 6 funções conferidas como iguais ao arquivo, sem acesso anônimo, ninguém grava direto, saldos intactos, devolução de compra e punição por faltas desligadas. Jogador sem PV na ficha não reserva até preencher.
- **Edge Function `guild-accounts`:** versão do ciclo 4 publicada em 24/12/2026.
- **Falta registrar:** o plano do jogador na Administração. Sem plano não há crédito automático.

| Entrega | Branch | Estado | Migração (não aplicada) |
|---|---|---|---|
| V0.17.0, personagem | `claude/ciclo-7` (`dc18685`) | corrigida, em novo teste independente | `20261228120000`, **antes do site** |
| V0.18.0, jornada do jogador | `claude/ciclo-8` (`aad2b27`) | telas e servidor prontos, aguardando teste independente | `20261229120000` |

- **V0.17.0:** o primeiro teste independente reprovou porque a evolução podia somar PV duas vezes. Corrigido (`b5bcd6f`), com testes que reproduzem o erro.
- **V0.18.0, o que vai ligado:** "Como funciona", primeiros passos, "Já joguei", agenda e textos da reserva. Lista completa no `CHANGELOG.md` da branch.
- **À parte:** `20261225120000_guild_ciclo4_mfa_super_adm` (MFA obrigatório). Só depois que todos os Super ADM cadastrarem o autenticador.

## Autorização em vigor

- O Guilherme deu ok para publicar no site o que está planejado para o jogador (mural, economia, personagem), depois do teste independente aprovar.
- Em 25/12/2026, renovou a autorização de publicar no site, sem perguntar, o que passar no teste independente, **por duas horas a partir de cerca de 12:44 UTC** (até cerca de 14:44 UTC). Depois disso, essa janela não vale.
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

1. Terminar o novo teste da V0.17.0. Aprovada: aplicar `20261228120000`, com o ok do Guilherme, e só depois publicar o site.
2. Testar a V0.18.0 e abrir o pull request.
3. Migração `20261229120000`, depois da `20261228120000` e também com o ok do Guilherme.

## Como rodar os checks de navegador

Os scripts usam o Playwright do projeto. Se ele não achar o navegador, informe o caminho pelo ambiente (`PLAYWRIGHT_BROWSERS_PATH`). Rode um check por vez: em paralelo já houve falhas intermitentes.
