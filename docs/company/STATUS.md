# Estado e continuidade

Leia este arquivo depois do `CLAUDE.md` ao começar uma sessão. Atualizado em 25/12/2026.

## Onde estamos

- **Site em produção:** V0.17.0, personagem (PR #12, merge `4845ec7`), aprovada no terceiro teste independente.
- **Banco em produção:** migrações dos ciclos 1 a 7. A do personagem foi aplicada em 25/12/2026, com o ok do Guilherme, na versão `20261225131122` (antes `20261228120000`): 8 funções conferidas como iguais ao arquivo, sem acesso anônimo, fichas intactas, punição por faltas e devolução de compra desligadas. Jogador sem PV na ficha não reserva até preencher.
- **Edge Function `guild-accounts`:** versão do ciclo 4 publicada em 24/12/2026.
- **Falta registrar:** o plano do jogador na Administração. Sem plano não há crédito automático.

| Entrega | Branch | Estado | Migração (não aplicada) |
|---|---|---|---|
| V0.17.1, movimento no mapa da mesa | `claude/vtt-movimento` (`1094a5d`) | corrigida, em novo teste independente | nenhuma informada |
| V0.18.0, jornada do jogador | `claude/ciclo-8` (`eaf7f5d`) | em teste independente | `20261229120000` |

- **Movimento no mapa:** o boneco anda na hora do clique e a mesa relê a cada 1 a 2 s, no lugar de 5. A branch saiu como V0.16.1 e será renumerada para V0.17.1. O primeiro teste reprovou.
- **Custo da releitura mais rápida (estimativa):** até cerca de 140 MB de tráfego por pessoa em 4 h, contra cerca de 32 MB antes. O tempo real do Supabase é uma opção que depende do Guilherme.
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

Valem as regras do `CLAUDE.md`: merge e banco de produção são do Guilherme, sem dependência ou serviço novo, VTT intocado (exceção atual: só a demora no movimento do boneco). O Guilherme dispensou a pausa entre rodadas em 24/12/2026.

## Riscos abertos

- A renovação de login foi testada só no modo de teste, não com o Supabase real.
- Jogador sem plano registrado não recebe crédito automático.

## Próxima atividade

1. Terminar o teste da correção do mapa, renumerar para V0.17.1, rodar o checklist do VTT e abrir o pull request.
2. Terminar o teste da V0.18.0 e abrir o pull request.
3. Migração `20261229120000`, com o ok do Guilherme.

## Como rodar os checks de navegador

Os scripts usam o Playwright do projeto. Se ele não achar o navegador, informe o caminho pelo ambiente (`PLAYWRIGHT_BROWSERS_PATH`). Rode um check por vez: em paralelo já houve falhas intermitentes.
