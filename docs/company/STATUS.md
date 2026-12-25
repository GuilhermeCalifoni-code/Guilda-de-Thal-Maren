# Estado e continuidade

Leia este arquivo depois do `CLAUDE.md` ao começar uma sessão. Atualizado em 25/12/2026.

## Onde estamos

- **Site:** V0.20.0, promoções do mercado desligadas, aprovada no segundo teste independente. Antes, V0.19.0, conversa do contrato e suporte desligados (PR #18, merge `9dbd2de`), e V0.18.0, jornada do jogador (PR #14).
- **Mensagens e promoções no banco:** `20261225152206` e `20261225152412` aplicadas em 25/12/2026, cada uma com o ok do Guilherme. Texto idêntico ao arquivo, sem acesso anônimo nem leitura direta das tabelas, dados existentes intactos. Interruptores `contract_chat`, `support` e `promotions` desligados.
- **Antes:** V0.17.1, movimento imediato no mapa da mesa (PR #13, merge `d11749b`), também aprovada no segundo teste e confirmada pela Vercel; V0.17.0, personagem (PR #12).
- **Banco em produção:** migrações dos ciclos 1 a 10. A do ciclo 8, das funções do jogador, foi aplicada em 25/12/2026, com o ok do Guilherme, na versão `20261225134935` (antes `20261229120000`): texto idêntico ao arquivo, sem acesso anônimo, ninguém grava direto, fichas, reservas e contratos intactos. No mesmo dia, o Guilherme mandou ligar sete funções: `cancel_24h`, `session_info`, `no_overlap`, `party`, `item_use`, `hp_no_review` e `purchase_refund`. Desligados: `late_withdraw`, `terms` e a punição por faltas. O cancelamento agora vai até 24 horas antes. Jogador sem PV na ficha não reserva até preencher.
- **Edge Function `guild-accounts`:** versão do ciclo 4 publicada em 24/12/2026.
- **Falta registrar:** o plano do jogador na Administração. Sem plano não há crédito automático.

- **Custo da mesa mais rápida (estimativa):** até cerca de 140 MB de tráfego por pessoa em 4 h, contra cerca de 32 MB antes. O tempo real do Supabase é uma opção que depende do Guilherme.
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
- Sem prova no site real: mesa com duas pessoas, criação de personagem e o `.ics` num aplicativo de agenda.

## Próxima atividade

1. Provar no site real os três pontos de "Riscos abertos".
2. Guilherme decide se liga a conversa (antes, definir denúncia), o suporte e as promoções.
3. Conversar sobre a parte do mestre.

## Como rodar os checks de navegador

Os scripts usam o Playwright do projeto. Se ele não achar o navegador, informe o caminho pelo ambiente (`PLAYWRIGHT_BROWSERS_PATH`). Rode um check por vez: em paralelo já houve falhas intermitentes.
