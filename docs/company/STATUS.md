# Estado e continuidade

Leia este arquivo depois do `CLAUDE.md` ao começar uma sessão. Atualizado em 28/12/2026.

## Onde estamos

- **Site:** V0.25.0 (PR #26), arrastar o boneco e marcar no mapa da mesa. Antes, V0.24.0 (PR #25, merge `6247134`), as cinco regras do mestre e da administração. Antes, V0.23.0 (PR #24), o mestre vê os inscritos com a ficha antes da sessão, e Boatos, Crônicas, Biblioteca, editor e próxima mesa ficaram sem caixas. Antes, V0.22.1 (PR #23), telas menos quadradas (ficha, Salão no celular e Perfil), só aparência, com teste independente aprovado. Antes, V0.22.0 (PR #22, merge `724aab7`), com os testes independentes aprovados: última revisão do jogador e conversa com denúncia. Antes, V0.21.0, primeira etapa do mestre (PR #21).
- **Banco, aplicado em 25/12/2026:** `20261225183423` (denúncia) e `20261225183703` (avisos e limites de 10 boatos e 10 personagens por conta em 24 horas).
- **Banco, aplicado em 26/12/2026:** `20261226004539` (compra repetida, devolução pelo encerramento real e aviso de vaga com choque de horário), lida e aprovada pelo Guilherme; texto idêntico ao arquivo e dados intactos.
- **Banco, aplicado em 26/12/2026:** `20261226011359` (ciclo 17), idêntico ao arquivo e com os dados intactos.
- **Banco, aplicado em 26/12/2026:** `20261226022241` (ciclo 18, marcações da mesa), idêntico ao arquivo e com os dados intactos.
- **Banco, escrito e não aplicado:** `20261225120000_guild_ciclo4_mfa_super_adm` só entra depois que todos os Super ADM cadastrarem o autenticador.
- **Ciclo 19 (V0.26.0), em pull request, escrito e não aplicado:** `20261228180000_guild_ciclo19_ajustes` (lançamento manual de ouro e PEG, Biblioteca só do Super ADM e autores do Mural de Boatos). Relatório em `docs/redesign-ciclo-19.md`; verificação em `supabase/tests/ciclo-19.sql`.
- **Interruptores:** as sete funções do ciclo 8, `promotions` e `support` estão ligados. `chat_complaints` e `contract_chat` foram ligados em 25/12/2026, às 18h59 UTC. `reschedule`, `reward_fix`, `gm_no_overlap` e `item_edit` foram ligados em 26/12/2026, à 01h18 UTC, com o site já publicado. Desligados: `late_withdraw`, `terms` e a punição por faltas.
- **Edge Function `guild-accounts`:** versão do ciclo 17 (versão 4) publicada em 26/12/2026: o ADM cria só conta de jogador. Ainda não usada com conta real de ADM.
- **Falta registrar:** o plano do jogador na Administração. Sem plano não há crédito automático.
- **Custo da mesa mais rápida (estimativa):** até cerca de 140 MB de tráfego por pessoa em 4 h, contra cerca de 32 MB antes. O tempo real do Supabase é uma opção que depende do Guilherme.

## Autorização em vigor

- Informado pela coordenação em 25/12/2026: o Guilherme decidiu que o que está planejado é publicado sem pedir autorização a cada entrega, e já ligado. Ver `DECISIONS.md`. As regras 1 e 2 do `CLAUDE.md` ainda têm o texto antigo, até ele confirmar a redação.
- Continua desligada a desistência depois do prazo sem devolver o crédito, em debate.
- Pedido recusado na tela não se insiste.
- Continuam dependendo dele: custo novo, exclusão de dados, regulamento sem texto final, punição por faltas e limite de fichas.

## Quem faz o quê

Os perfis dos onze agentes estão em `.claude/agents/`. A sessão principal coordena. Pesquisa e auditoria só leem; `research-supervisor` confere antes da decisão; `qa-code-reviewer` testa antes do PR; `project-chronicler` mantém o `CLAUDE.md` e esta pasta em dia.

## Limites

Valem as regras do `CLAUDE.md`: sem dependência ou serviço novo e VTT intocado. O Guilherme dispensou a pausa entre rodadas em 24/12/2026.

## Riscos abertos

- A renovação de login foi testada só no modo de teste, não com o Supabase real.
- Jogador sem plano registrado não recebe crédito automático.
- Hora errada no aparelho esconde contratos.
- Personagens, fila e mochila são limitados a 1.000 linhas.
- Para atender denúncia, são necessários pelo menos dois ADMs ativos.
- O arraste foi testado no Chromium, com mouse e toque simulado. Falta provar em iPhone, Android e Firefox.
- Sem prova no site real, que depende de gente: mesa com duas pessoas, criação de personagem e o `.ics` num aplicativo de agenda.

## Próxima atividade

1. Histórico da administração, com ação, autor e alvo.
2. Separar o `MasterScreen` e trocar o CSS antigo da staff, por tela.

## Como rodar os checks de navegador

Os scripts usam o Playwright do projeto. Se ele não achar o navegador, informe o caminho pelo ambiente (`PLAYWRIGHT_BROWSERS_PATH`). Rode um check por vez: em paralelo já houve falhas intermitentes.
